"""Authentication helper routes (app-sent signup email verification codes)."""

from fastapi import APIRouter

from app.schemas.common import ApiResponse, ok
from app.services.email_otp_service import (
    EmailCodeSendIn,
    EmailCodeVerifyIn,
    MagicTokenVerifyOut,
    SignupSendCodeIn,
    SignupSendCodeOut,
    SignupVerifyCodeIn,
    SignupVerifyCodeOut,
    send_auth_code,
    send_signup_code,
    verify_auth_code,
    verify_signup_code,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/signup/send-code", response_model=ApiResponse[SignupSendCodeOut])
def post_signup_send_code(body: SignupSendCodeIn) -> ApiResponse[SignupSendCodeOut]:
    res = send_signup_code(body)
    msg = (
        f"Verification code sent to {res.email}"
        if res.mode == "app_otp"
        else "Using Supabase email confirmation"
    )
    return ok(res, msg)


@router.post("/signup/verify-code", response_model=ApiResponse[SignupVerifyCodeOut])
def post_signup_verify_code(body: SignupVerifyCodeIn) -> ApiResponse[SignupVerifyCodeOut]:
    return ok(verify_signup_code(body), "Email verified")


@router.post("/signin/send-code", response_model=ApiResponse[SignupSendCodeOut])
def post_signin_send_code(body: EmailCodeSendIn) -> ApiResponse[SignupSendCodeOut]:
    res = send_auth_code("signin", body)
    msg = f"Sign-in code sent to {res.email}" if res.mode == "app_otp" else "Using Supabase sign-in email"
    return ok(res, msg)


@router.post("/signin/verify-code", response_model=ApiResponse[MagicTokenVerifyOut])
def post_signin_verify_code(body: EmailCodeVerifyIn) -> ApiResponse[MagicTokenVerifyOut]:
    return ok(verify_auth_code("signin", body), "Sign-in code verified")


@router.post("/recovery/send-code", response_model=ApiResponse[SignupSendCodeOut])
def post_recovery_send_code(body: EmailCodeSendIn) -> ApiResponse[SignupSendCodeOut]:
    res = send_auth_code("recovery", body)
    msg = f"Recovery code sent to {res.email}" if res.mode == "app_otp" else "Using Supabase recovery email"
    return ok(res, msg)


@router.post("/recovery/verify-code", response_model=ApiResponse[MagicTokenVerifyOut])
def post_recovery_verify_code(body: EmailCodeVerifyIn) -> ApiResponse[MagicTokenVerifyOut]:
    return ok(verify_auth_code("recovery", body), "Recovery code verified")
