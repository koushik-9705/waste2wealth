import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { friendlyAuthError, supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { Alert } from "../components/ui";
import { AuthAside } from "./SignupPage";

export function ResetPasswordPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) return setError(friendlyAuthError(error.message));
      setDone(true);
      setTimeout(() => navigate("/dashboard", { replace: true }), 1400);
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-split card">
        <AuthAside title="Set a new password" text="Choose a strong password for your Waste2Wealth account." />
        <div className="auth-form">
          <h1>Reset password</h1>
          {done ? (
            <Alert kind="success">Password updated! Redirecting you to your dashboard…</Alert>
          ) : !session ? (
            <>
              <Alert kind="info">
                Open the password reset link from your email, or use the recovery code flow on the Sign In page.
              </Alert>
              <Link to="/login" className="btn btn-primary btn-block">Back to Sign in</Link>
            </>
          ) : (
            <>
              {error && <Alert>{error}</Alert>}
              <form className="form" method="POST" onSubmit={submit}>
                <div className="field">
                  <label htmlFor="reset-password">New password</label>
                  <span className="muted small">At least 8 characters</span>
                  <div className="pw-wrap">
                    <input
                      id="reset-password"
                      name="new-password"
                      type={showPw ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      placeholder="Enter new password"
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
                  {busy ? "Updating…" : "Update Password"}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
