import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { friendlyAuthError, supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { Alert } from "../components/ui";
import { EmailCodeConfirm } from "../components/EmailCodeConfirm";
import { AuthAside } from "./SignupPage";

export function LoginPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/dashboard";
  const [authTab, setAuthTab] = useState<"password" | "code">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [confirmMode, setConfirmMode] = useState<"signup" | "signin" | null>(null);
  const [confirmProvider, setConfirmProvider] = useState<"app_otp" | "supabase_otp">("supabase_otp");
  const [forgotOpen, setForgotOpen] = useState(false);
  const [recoverySent, setRecoverySent] = useState(false);
  const [recoveryProvider, setRecoveryProvider] = useState<"app_otp" | "supabase_otp">("supabase_otp");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [busy, setBusy] = useState(false);

  if (session) return <Navigate to={from} replace />;

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    setNeedsConfirm(false);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        if (error.message === "Email not confirmed") {
          setNeedsConfirm(true);
        }
        return setError(friendlyAuthError(error.message));
      }
    } catch (err) {
      return setError(friendlyAuthError(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
    navigate(from, { replace: true });
  };

  const submitCodeRequest = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const trimmedEmail = email.trim();
      const prep = await api.sendSigninCode(trimmedEmail).catch((err) => {
        if (err && typeof err === "object" && "status" in err && (err as { status: number }).status > 0) {
          throw err;
        }
        return { mode: "supabase_otp" as const, email: trimmedEmail, expires_in_seconds: 600 };
      });
      if (prep.mode === "app_otp") {
        setConfirmProvider("app_otp");
        setConfirmMode("signin");
        return;
      }

      const { error } = await supabase.auth.signInWithOtp({
        email: trimmedEmail,
        options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/dashboard` },
      });
      if (error) return setError(friendlyAuthError(error.message));
      setConfirmProvider("supabase_otp");
      setConfirmMode("signin");
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  const submitRecoveryEmail = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const trimmedEmail = email.trim();
      const prep = await api.sendRecoveryCode(trimmedEmail).catch((err) => {
        if (err && typeof err === "object" && "status" in err && (err as { status: number }).status > 0) {
          throw err;
        }
        return { mode: "supabase_otp" as const, email: trimmedEmail, expires_in_seconds: 600 };
      });
      if (prep.mode === "app_otp") {
        setRecoveryProvider("app_otp");
        setRecoverySent(true);
        setNotice(`A 6-digit password reset code was sent to ${trimmedEmail}.`);
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) return setError(friendlyAuthError(error.message));
      setRecoveryProvider("supabase_otp");
      setRecoverySent(true);
      setNotice(`Password reset instructions sent to ${trimmedEmail}.`);
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  const verifyRecoveryCode = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (recoveryProvider === "app_otp") {
        const verified = await api.verifyRecoveryCode(email.trim(), recoveryCode.trim());
        const { error } = await supabase.auth.verifyOtp({
          token_hash: verified.token_hash,
          type: "recovery",
        });
        if (error) return setError(friendlyAuthError(error.message));
        navigate("/reset-password", { replace: true });
        return;
      }

      const { error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: recoveryCode.trim(),
        type: "recovery",
      });
      if (error) return setError(friendlyAuthError(error.message));
      navigate("/reset-password", { replace: true });
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-split card">
        <AuthAside title="Welcome back!" text="Sign in with one unified account to buy, sell, and recycle waste." />
        <div className="auth-form">
          {confirmMode ? (
            <EmailCodeConfirm
              email={email}
              mode={confirmMode}
              provider={confirmProvider}
              password={password}
              onVerified={() => navigate(from, { replace: true })}
              onBack={() => setConfirmMode(null)}
            />
          ) : forgotOpen ? (
            <>
              <h1>Recover password</h1>
              <p className="muted small">Enter your email to receive a reset link or recovery code.</p>
              {notice && <Alert kind="success">{notice}</Alert>}
              {error && <Alert>{error}</Alert>}
              {!recoverySent ? (
                <form className="form" method="POST" onSubmit={submitRecoveryEmail}>
                  <label className="field">
                    <span>Email</span>
                    <input
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      required
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                  <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                    {busy ? "Sending…" : "Send Reset Email"}
                  </button>
                </form>
              ) : (
                <form className="form" method="POST" onSubmit={verifyRecoveryCode}>
                  <label className="field">
                    <span>Or enter recovery code (if included in email)</span>
                    <input
                      type="text"
                      className="otp-input"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="\d{6,8}"
                      maxLength={8}
                      placeholder="000000"
                      required
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value.replace(/\D/g, "").slice(0, 8))}
                    />
                  </label>
                  <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                    {busy ? "Verifying…" : "Verify & Reset Password"}
                  </button>
                </form>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => { setForgotOpen(false); setRecoverySent(false); setError(null); setNotice(null); }}
              >
                ← Back to sign in
              </button>
            </>
          ) : (
            <>
              <h1>Sign in</h1>
              <div className="seg-tabs" role="tablist" aria-label="Sign-in method">
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === "password"}
                  className={authTab === "password" ? "active" : ""}
                  onClick={() => { setAuthTab("password"); setError(null); }}
                >
                  Password
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === "code"}
                  className={authTab === "code" ? "active" : ""}
                  onClick={() => { setAuthTab("code"); setError(null); }}
                >
                  Email Code
                </button>
              </div>
              {error && <Alert>{error}</Alert>}
              {needsConfirm && email.trim() && (
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const prep = await api
                        .sendSignupCode({ email: email.trim(), password: password || undefined })
                        .catch(() => ({ mode: "supabase_otp" as const, email: email.trim(), expires_in_seconds: 600 }));
                      setConfirmProvider(prep.mode);
                    } finally {
                      setBusy(false);
                    }
                    setConfirmMode("signup");
                  }}
                >
                  Enter confirmation code / Resend code
                </button>
              )}

              {authTab === "password" ? (
                <form className="form" method="POST" onSubmit={submitPassword}>
                  <label className="field">
                    <span>Email</span>
                    <input
                      id="login-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      enterKeyHint="next"
                      required
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                  <div className="field">
                    <div className="panel-head">
                      <label htmlFor="login-password">Password</label>
                      <button
                        type="button"
                        className="link-more"
                        style={{ background: "none", border: 0, cursor: "pointer", padding: 0 }}
                        onClick={() => { setForgotOpen(true); setError(null); }}
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="pw-wrap">
                      <input
                        id="login-password"
                        name="password"
                        type={showPw ? "text" : "password"}
                        autoComplete="current-password"
                        enterKeyHint="done"
                        required
                        placeholder="Your password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm pw-toggle"
                        aria-pressed={showPw}
                        onClick={() => setShowPw((s) => !s)}
                      >
                        {showPw ? "Hide" : "Show"}
                      </button>
                    </div>
                  </div>
                  <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                    {busy ? "Signing in…" : "Sign in"}
                  </button>
                </form>
              ) : (
                <form className="form" method="POST" onSubmit={submitCodeRequest}>
                  <p className="muted small" style={{ margin: 0 }}>
                    Receive a one-time verification code to sign in without typing your password.
                  </p>
                  <label className="field">
                    <span>Email</span>
                    <input
                      id="login-otp-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      enterKeyHint="done"
                      required
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                  <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                    {busy ? "Sending code…" : "Send sign-in code"}
                  </button>
                </form>
              )}

              <p className="muted small center">No account yet? <Link to="/signup">Create one</Link></p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
