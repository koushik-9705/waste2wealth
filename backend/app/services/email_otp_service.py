"""App-managed 6-digit email verification codes for new signups.

When outbound SMTP or Resend credentials are configured in backend/.env,
Waste2Wealth sends a branded 6-digit verification code directly to every new
user's inbox (avoiding Supabase's 2 emails/hour built-in mailer cap), verifies
the code against a salted SHA-256 hash stored in SQLite, and marks the
Supabase account confirmed via the Admin API.

When no outbound mailer is configured yet, `send_signup_code` signals
`mode="supabase_otp"` so the frontend cleanly falls back to Supabase Auth's
native signup confirmation flow.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
import smtplib
import sqlite3
import time
from email.message import EmailMessage
from pathlib import Path
from typing import Any, Literal

import httpx
from pydantic import BaseModel, ConfigDict, Field

from app.core.config import BACKEND_DIR, Settings, get_settings
from app.core.exceptions import AppError, ConflictError
from app.integrations.supabase.client import admin_client

DEFAULT_OTP_DB_PATH = BACKEND_DIR / "data" / "signup_otps.db"
OTP_TTL_SECONDS = 600
MAX_OTP_ATTEMPTS = 5
EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class SignupSendCodeIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=254, pattern=EMAIL_PATTERN)
    password: str | None = Field(default=None, min_length=8, max_length=128)
    phone: str | None = Field(default=None, max_length=20)
    organization_name: str | None = Field(default=None, max_length=200)
    address: str | None = Field(default=None, max_length=500)
    city: str | None = Field(default=None, max_length=100)
    state: str | None = Field(default=None, max_length=100)
    pincode: str | None = Field(default=None, pattern=r"^\d{6}$")


class SignupSendCodeOut(BaseModel):
    mode: Literal["app_otp", "supabase_otp"]
    email: str
    expires_in_seconds: int = OTP_TTL_SECONDS


class SignupVerifyCodeIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: str = Field(min_length=5, max_length=254, pattern=EMAIL_PATTERN)
    code: str = Field(pattern=r"^\d{6}$")


class SignupVerifyCodeOut(BaseModel):
    verified: bool
    email: str


class EmailCodeSendIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: str = Field(min_length=5, max_length=254, pattern=EMAIL_PATTERN)


class EmailCodeVerifyIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: str = Field(min_length=5, max_length=254, pattern=EMAIL_PATTERN)
    code: str = Field(pattern=r"^\d{6}$")


class MagicTokenVerifyOut(BaseModel):
    verified: bool
    email: str
    token_hash: str
    verification_type: Literal["magiclink", "recovery"]


def _ensure_db(db_path: Path | None = None) -> Path:
    resolved = db_path or DEFAULT_OTP_DB_PATH
    resolved.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(resolved) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS signup_otps (
                email TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                full_name TEXT,
                salt TEXT NOT NULL,
                code_hash TEXT NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                expires_at REAL NOT NULL,
                created_at REAL NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS auth_otps (
                email TEXT NOT NULL,
                purpose TEXT NOT NULL,
                user_id TEXT NOT NULL,
                salt TEXT NOT NULL,
                code_hash TEXT NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                expires_at REAL NOT NULL,
                created_at REAL NOT NULL,
                PRIMARY KEY (email, purpose)
            )
            """
        )
    return resolved


def _hash_code(salt: str, code: str) -> str:
    return hashlib.sha256(f"{salt}:{code}".encode("utf-8")).hexdigest()


def _build_email_bodies(full_name: str | None, code: str, purpose: Literal["signup", "signin", "recovery"] = "signup") -> tuple[str, str, str]:
    greeting_name = full_name.strip() if full_name and full_name.strip() else "there"
    if purpose == "signin":
        title = "Sign in to Waste2Wealth"
        action_line = "enter the 6-digit verification code below to sign in to your account:"
        subject = f"{code} is your Waste2Wealth sign-in code"
    elif purpose == "recovery":
        title = "Reset your Waste2Wealth password"
        action_line = "enter the 6-digit verification code below to reset your password:"
        subject = f"{code} is your Waste2Wealth password reset code"
    else:
        title = "Verify your Waste2Wealth email"
        action_line = "enter the 6-digit verification code below to finish creating your account:"
        subject = f"{code} is your Waste2Wealth verification code"

    text = (
        f"Hi {greeting_name},\n\n"
        f"Please {action_line}\n\n"
        f"{code}\n\n"
        f"This code expires in 10 minutes.\n\n"
        f"If you did not request this, you can safely ignore this email.\n"
        f"— Waste2Wealth"
    )
    html = f"""
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#111827;border:1px solid #e5e7eb;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#14532d;">{title}</h2>
      <p style="margin:0 0 16px;color:#374151;">Hi {greeting_name}, {action_line}</p>
      <div style="font-size:32px;font-weight:700;letter-spacing:8px;padding:16px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;text-align:center;color:#14532d;">
        {code}
      </div>
      <p style="margin:16px 0 0;font-size:13px;color:#6b7280;">This code expires in 10 minutes. If you didn&rsquo;t request this code, ignore this email.</p>
    </div>
    """.strip()
    return subject, text, html


def send_email_message(
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
    settings: Settings,
) -> None:
    """Deliver email via Resend HTTP API or SMTP."""
    from_email = (settings.smtp_from_email or settings.smtp_user).strip()
    from_header = f"{settings.smtp_from_name.strip() or 'Waste2Wealth'} <{from_email}>"

    if settings.resend_api_key.strip():
        resp = httpx.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": f"Bearer {settings.resend_api_key.strip()}",
                "Content-Type": "application/json",
            },
            json={
                "from": from_header,
                "to": [to_email],
                "subject": subject,
                "text": text_body,
                "html": html_body,
            },
            timeout=10.0,
        )
        if resp.status_code >= 400:
            raise AppError(
                status_code=502,
                code="EMAIL_DELIVERY_FAILED",
                message="Could not deliver verification email via Resend. Check RESEND_API_KEY and sender domain.",
            )
        return

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = from_header
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    host = settings.smtp_host.strip()
    port = int(settings.smtp_port)
    user = settings.smtp_user.strip()
    password = settings.smtp_password.strip()

    try:
        if port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=12) as server:
                server.login(user, password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=12) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(user, password)
                server.send_message(msg)
    except Exception as exc:
        raise AppError(
            status_code=502,
            code="EMAIL_DELIVERY_FAILED",
            message=f"Could not send verification email ({exc}). Check SMTP settings in backend/.env.",
        ) from exc


def _find_user_by_email(adm: Any, email_lower: str) -> Any | None:
    page = 1
    while page <= 10:
        users = adm.auth.admin.list_users(page=page, per_page=200)
        if not users:
            break
        for user in users:
            if (getattr(user, "email", None) or "").strip().lower() == email_lower:
                return user
        if len(users) < 200:
            break
        page += 1
    return None


def send_signup_code(
    data: SignupSendCodeIn,
    *,
    db_path: Path | None = None,
    settings: Settings | None = None,
) -> SignupSendCodeOut:
    """Send a 6-digit verification code to a new signup's inbox when mailer is configured."""
    cfg = settings or get_settings()
    email_lower = str(data.email).strip().lower()

    if not cfg.has_app_mailer or not cfg.supabase_service_role_key.strip():
        return SignupSendCodeOut(mode="supabase_otp", email=email_lower)

    adm = admin_client()
    profile_meta: dict[str, Any] = {}
    for field_name in ("full_name", "phone", "organization_name", "address", "city", "state", "pincode"):
        val = getattr(data, field_name)
        if val is not None and str(val).strip():
            profile_meta[field_name] = str(val).strip()

    existing = _find_user_by_email(adm, email_lower)
    if existing is not None:
        if getattr(existing, "email_confirmed_at", None) is not None:
            raise ConflictError("An account with this email already exists. Sign in instead.")
        user_id = str(existing.id)
        attrs: dict[str, Any] = {}
        if data.password:
            attrs["password"] = data.password
        if profile_meta:
            attrs["user_metadata"] = profile_meta
        if attrs:
            adm.auth.admin.update_user_by_id(user_id, attrs)  # type: ignore[arg-type]
        if profile_meta:
            try:
                adm.table("profiles").update(profile_meta).eq("user_id", user_id).execute()
            except Exception:
                pass
    else:
        if not data.password or not data.full_name:
            raise AppError(
                status_code=400,
                code="SIGNUP_DETAILS_REQUIRED",
                message="Full name and password are required to create a new account.",
            )
        created = adm.auth.admin.create_user(
            {
                "email": email_lower,
                "password": data.password,
                "email_confirm": False,
                "user_metadata": profile_meta,
            }
        )
        user_id = str(created.user.id)
        if profile_meta:
            try:
                adm.table("profiles").update(profile_meta).eq("user_id", user_id).execute()
            except Exception:
                pass

    code = f"{100000 + secrets.randbelow(900000)}"
    salt = secrets.token_hex(16)
    code_hash = _hash_code(salt, code)
    now = time.time()
    resolved = _ensure_db(db_path)

    with sqlite3.connect(resolved) as conn:
        conn.execute(
            """
            INSERT INTO signup_otps (email, user_id, full_name, salt, code_hash, attempts, expires_at, created_at)
            VALUES (?, ?, ?, ?, ?, 0, ?, ?)
            ON CONFLICT(email) DO UPDATE SET
                user_id = excluded.user_id,
                full_name = COALESCE(excluded.full_name, signup_otps.full_name),
                salt = excluded.salt,
                code_hash = excluded.code_hash,
                attempts = 0,
                expires_at = excluded.expires_at,
                created_at = excluded.created_at
            """,
            (
                email_lower,
                user_id,
                data.full_name.strip() if data.full_name else None,
                salt,
                code_hash,
                now + OTP_TTL_SECONDS,
                now,
            ),
        )

    subject, text_body, html_body = _build_email_bodies(data.full_name, code)
    try:
        send_email_message(email_lower, subject, text_body, html_body, cfg)
    except Exception:
        with sqlite3.connect(resolved) as conn:
            conn.execute("DELETE FROM signup_otps WHERE email = ?", (email_lower,))
        raise

    return SignupSendCodeOut(mode="app_otp", email=email_lower, expires_in_seconds=OTP_TTL_SECONDS)


def verify_signup_code(
    data: SignupVerifyCodeIn,
    *,
    db_path: Path | None = None,
) -> SignupVerifyCodeOut:
    """Verify a 6-digit signup code and confirm the user's Supabase account."""
    email_lower = str(data.email).strip().lower()
    resolved = _ensure_db(db_path)

    with sqlite3.connect(resolved) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute(
            "SELECT email, user_id, salt, code_hash, attempts, expires_at FROM signup_otps WHERE email = ?",
            (email_lower,),
        ).fetchone()

        if row is None:
            raise AppError(
                status_code=400,
                code="OTP_NOT_FOUND",
                message="No active verification code for this email. Click Resend code to get a new one.",
            )

        if time.time() > float(row["expires_at"]):
            conn.execute("DELETE FROM signup_otps WHERE email = ?", (email_lower,))
            raise AppError(
                status_code=400,
                code="OTP_EXPIRED",
                message="That verification code has expired. Click Resend code to get a new one.",
            )

        if int(row["attempts"]) >= MAX_OTP_ATTEMPTS:
            conn.execute("DELETE FROM signup_otps WHERE email = ?", (email_lower,))
            raise AppError(
                status_code=429,
                code="OTP_TOO_MANY_ATTEMPTS",
                message="Too many wrong attempts. Click Resend code to request a new verification code.",
            )

        expected = str(row["code_hash"])
        actual = _hash_code(str(row["salt"]), data.code.strip())
        if not hmac.compare_digest(expected, actual):
            conn.execute(
                "UPDATE signup_otps SET attempts = attempts + 1 WHERE email = ?",
                (email_lower,),
            )
            raise AppError(
                status_code=400,
                code="INVALID_OTP",
                message="Incorrect verification code. Please check your email and try again.",
            )

        user_id = str(row["user_id"])
        conn.execute("DELETE FROM signup_otps WHERE email = ?", (email_lower,))

    admin_client().auth.admin.update_user_by_id(user_id, {"email_confirm": True})
    return SignupVerifyCodeOut(verified=True, email=email_lower)


def send_auth_code(
    purpose: Literal["signin", "recovery"],
    data: EmailCodeSendIn,
    *,
    db_path: Path | None = None,
    settings: Settings | None = None,
) -> SignupSendCodeOut:
    """Send a 6-digit OTP for passwordless sign-in or password recovery."""
    cfg = settings or get_settings()
    email_lower = str(data.email).strip().lower()

    if not cfg.has_app_mailer or not cfg.supabase_service_role_key.strip():
        return SignupSendCodeOut(mode="supabase_otp", email=email_lower)

    adm = admin_client()
    existing = _find_user_by_email(adm, email_lower)
    if existing is None or getattr(existing, "email_confirmed_at", None) is None:
        raise AppError(
            status_code=404,
            code="ACCOUNT_NOT_FOUND",
            message="No verified account found for this email. Create an account first.",
        )

    code = f"{100000 + secrets.randbelow(900000)}"
    salt = secrets.token_hex(16)
    code_hash = _hash_code(salt, code)
    now = time.time()
    resolved = _ensure_db(db_path)

    with sqlite3.connect(resolved) as conn:
        conn.execute(
            """
            INSERT INTO auth_otps (email, purpose, user_id, salt, code_hash, attempts, expires_at, created_at)
            VALUES (?, ?, ?, ?, ?, 0, ?, ?)
            ON CONFLICT(email, purpose) DO UPDATE SET
                user_id = excluded.user_id,
                salt = excluded.salt,
                code_hash = excluded.code_hash,
                attempts = 0,
                expires_at = excluded.expires_at,
                created_at = excluded.created_at
            """,
            (email_lower, purpose, str(existing.id), salt, code_hash, now + OTP_TTL_SECONDS, now),
        )

    meta = getattr(existing, "user_metadata", None) or {}
    subject, text_body, html_body = _build_email_bodies(meta.get("full_name"), code, purpose=purpose)
    try:
        send_email_message(email_lower, subject, text_body, html_body, cfg)
    except Exception:
        with sqlite3.connect(resolved) as conn:
            conn.execute("DELETE FROM auth_otps WHERE email = ? AND purpose = ?", (email_lower, purpose))
        raise

    return SignupSendCodeOut(mode="app_otp", email=email_lower, expires_in_seconds=OTP_TTL_SECONDS)


def verify_auth_code(
    purpose: Literal["signin", "recovery"],
    data: EmailCodeVerifyIn,
    *,
    db_path: Path | None = None,
) -> MagicTokenVerifyOut:
    """Verify a 6-digit sign-in/recovery code and mint a Supabase single-use token_hash."""
    email_lower = str(data.email).strip().lower()
    resolved = _ensure_db(db_path)

    with sqlite3.connect(resolved) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute(
            "SELECT salt, code_hash, attempts, expires_at FROM auth_otps WHERE email = ? AND purpose = ?",
            (email_lower, purpose),
        ).fetchone()

        if row is None:
            raise AppError(
                status_code=400,
                code="OTP_NOT_FOUND",
                message="No active verification code for this email. Request a new code.",
            )
        if time.time() > float(row["expires_at"]):
            conn.execute("DELETE FROM auth_otps WHERE email = ? AND purpose = ?", (email_lower, purpose))
            raise AppError(
                status_code=400,
                code="OTP_EXPIRED",
                message="That verification code has expired. Request a new code.",
            )
        if int(row["attempts"]) >= MAX_OTP_ATTEMPTS:
            conn.execute("DELETE FROM auth_otps WHERE email = ? AND purpose = ?", (email_lower, purpose))
            raise AppError(
                status_code=429,
                code="OTP_TOO_MANY_ATTEMPTS",
                message="Too many wrong attempts. Request a new verification code.",
            )

        actual = _hash_code(str(row["salt"]), data.code.strip())
        if not hmac.compare_digest(str(row["code_hash"]), actual):
            conn.execute(
                "UPDATE auth_otps SET attempts = attempts + 1 WHERE email = ? AND purpose = ?",
                (email_lower, purpose),
            )
            raise AppError(
                status_code=400,
                code="INVALID_OTP",
                message="Incorrect verification code. Please check your email and try again.",
            )

        conn.execute("DELETE FROM auth_otps WHERE email = ? AND purpose = ?", (email_lower, purpose))

    if purpose == "signin":
        link_type: Literal["magiclink", "recovery"] = "magiclink"
        generated = admin_client().auth.admin.generate_link({"type": "magiclink", "email": email_lower})
    else:
        link_type = "recovery"
        generated = admin_client().auth.admin.generate_link({"type": "recovery", "email": email_lower})
    return MagicTokenVerifyOut(
        verified=True,
        email=email_lower,
        token_hash=generated.properties.hashed_token,
        verification_type=link_type,
    )
