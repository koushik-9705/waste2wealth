import { useEffect, useId, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { friendlyAuthError, supabase } from "../lib/supabase";
import { Alert } from "./ui";

interface Props {
  email: string;
  mode?: "signup" | "signin";
  provider?: "app_otp" | "supabase_otp";
  fullName?: string;
  password?: string;
  onVerified: () => void;
  onBack?: () => void;
}

/**
 * Email OTP verification form following accessible single-input OTP best practices
 * (type="text", inputMode="numeric", autoComplete="one-time-code", hint above input).
 */
export function EmailCodeConfirm({
  email,
  mode = "signup",
  provider = "supabase_otp",
  fullName,
  password,
  onVerified,
  onBack,
}: Props) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(30);
  const inputId = useId();
  const hintId = useId();

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const resend = async () => {
    setResending(true);
    setError(null);
    setNotice(null);
    try {
      if (provider === "app_otp") {
        if (mode === "signin") {
          await api.sendSigninCode(email.trim());
        } else {
          await api.sendSignupCode({
            email: email.trim(),
            full_name: fullName?.trim() || undefined,
            password: password || undefined,
          });
        }
        setNotice(`A fresh 6-digit verification code was sent to ${email.trim()}.`);
        setCooldown(60);
        return;
      }

      const { error } =
        mode === "signin"
          ? await supabase.auth.signInWithOtp({
              email: email.trim(),
              options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/dashboard` },
            })
          : await supabase.auth.resend({
              type: "signup",
              email: email.trim(),
              options: { emailRedirectTo: `${window.location.origin}/login` },
            });
      if (error) {
        setError(friendlyAuthError(error.message));
      } else {
        setNotice(`A fresh confirmation code was sent to ${email.trim()}.`);
        setCooldown(60);
      }
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : String(err)));
    } finally {
      setResending(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = code.replace(/\s+/g, "");
    if (provider === "app_otp" ? !/^\d{6}$/.test(cleaned) : !/^\d{6,8}$/.test(cleaned)) {
      setError(
        provider === "app_otp"
          ? "Enter the 6-digit verification code from your email."
          : "Enter the 6 to 8-digit confirmation code from your email.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (provider === "app_otp") {
        if (mode === "signin") {
          const verified = await api.verifySigninCode(email.trim(), cleaned);
          const { error: verifyErr } = await supabase.auth.verifyOtp({
            token_hash: verified.token_hash,
            type: "magiclink",
          });
          if (verifyErr) {
            setError(friendlyAuthError(verifyErr.message));
            return;
          }
          onVerified();
          return;
        }
        await api.verifySignupCode({ email: email.trim(), code: cleaned });
        if (password) {
          const { error: signInErr } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
          if (signInErr) {
            setError(friendlyAuthError(signInErr.message));
            return;
          }
        }
        onVerified();
        return;
      }

      if (mode === "signup") {
        let { error } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: cleaned,
          type: "signup",
        });
        if (error) {
          const fallback = await supabase.auth.verifyOtp({
            email: email.trim(),
            token: cleaned,
            type: "email",
          });
          error = fallback.error;
        }
        if (error) {
          setError(friendlyAuthError(error.message));
          return;
        }
      } else {
        const { error } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: cleaned,
          type: "email",
        });
        if (error) {
          setError(friendlyAuthError(error.message));
          return;
        }
      }
      onVerified();
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="otp-panel">
      <h1>{mode === "signin" ? "Enter sign-in code" : "Confirm your email"}</h1>
      {notice && <Alert kind="success">{notice}</Alert>}
      {error && <Alert>{error}</Alert>}
      <form className="form" method="POST" onSubmit={submit}>
        <div className="field">
          <label htmlFor={inputId}>Verification code</label>
          <p id={hintId} className="muted small" style={{ margin: 0 }}>
            Enter the 6–8 digit code sent to <strong>{email}</strong>.
          </p>
          <input
            id={inputId}
            name="otp"
            type="text"
            className="otp-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6,8}"
            maxLength={8}
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="none"
            enterKeyHint="done"
            placeholder="000000"
            aria-describedby={hintId}
            autoFocus
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))}
          />
        </div>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Verifying…" : "Verify & Continue"}
        </button>
      </form>

      <div className="otp-actions">
        <button
          type="button"
          className="btn btn-outline btn-sm"
          disabled={resending || cooldown > 0}
          onClick={resend}
        >
          {resending ? "Sending…" : cooldown > 0 ? `Resend code (${cooldown}s)` : "Resend code"}
        </button>
        {onBack && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            Change email
          </button>
        )}
      </div>
      <p className="muted small">
        Didn&apos;t see the email? Check your Spam or Promotions folder, or click the confirmation link in the email if
        shown.
      </p>
    </div>
  );
}
