import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { friendlyAuthError, supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { Alert } from "../components/ui";
import { BrandMark, Icon } from "../components/Icon";
import { EmailCodeConfirm } from "../components/EmailCodeConfirm";
import { LiveLocationButton } from "../components/LiveLocationButton";

/** Green illustrated side panel shared by the sign-in and sign-up pages. */
export function AuthAside({ title, text }: { title: string; text: string }) {
  return (
    <div className="auth-aside">
      <div className="brand brand-light"><BrandMark size={30} /><span>Waste2Wealth</span></div>
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
        <ul className="auth-points">
          <li><Icon name="check" size={16} strokeWidth={3} /> List waste in under 2 minutes</li>
          <li><Icon name="check" size={16} strokeWidth={3} /> Get matched with verified recyclers</li>
          <li><Icon name="check" size={16} strokeWidth={3} /> Track every pickup end to end</li>
        </ul>
      </div>
      <svg className="auth-art" viewBox="0 0 300 120" aria-hidden="true">
        <path d="M0 120 Q80 60 150 90 T300 70 V120Z" fill="rgba(255,255,255,.12)" />
        <path d="M0 120 Q100 90 190 105 T300 100 V120Z" fill="rgba(124,194,66,.35)" />
        <path d="M230 80c0-22 14-36 38-38-2 24-16 38-38 38z" fill="#7cc242" />
        <path d="M230 80c-4-18-18-28-36-28 2 18 16 28 36 28z" fill="#a5d86b" />
      </svg>
    </div>
  );
}

export function SignupPage() {
  const { session, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locNotice, setLocNotice] = useState<string | null>(null);
  const [checkCode, setCheckCode] = useState(false);
  const [otpProvider, setOtpProvider] = useState<"app_otp" | "supabase_otp">("supabase_otp");
  const [busy, setBusy] = useState(false);

  if (session) return <Navigate to="/dashboard" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setLocNotice(null);

    const cleanedPin = pincode.trim();
    if (cleanedPin && !/^\d{6}$/.test(cleanedPin)) {
      setBusy(false);
      return setError("PIN code must be 6 digits.");
    }

    const profileDetails = {
      full_name: fullName.trim(),
      phone: phone.trim() || undefined,
      organization_name: organizationName.trim() || undefined,
      address: address.trim() || undefined,
      city: city.trim() || undefined,
      state: stateName.trim() || undefined,
      pincode: cleanedPin || undefined,
    };

    // Profile metadata is synced on signup and populated into public.profiles by handle_new_user.
    try {
      const trimmedEmail = email.trim();
      const prep = await api
        .sendSignupCode({ ...profileDetails, email: trimmedEmail, password })
        .catch((err) => {
          // If backend returned a validation/conflict/delivery error, rethrow it; only fallback on network outage.
          if (err && typeof err === "object" && "status" in err && (err as { status: number }).status > 0) {
            throw err;
          }
          return { mode: "supabase_otp" as const, email: trimmedEmail, expires_in_seconds: 600 };
        });

      if (prep.mode === "app_otp") {
        setOtpProvider("app_otp");
        setCheckCode(true);
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: { data: profileDetails, emailRedirectTo: `${window.location.origin}/dashboard` },
      });
      if (error) return setError(friendlyAuthError(error.message));
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return setError(
          "An account with this email already exists, so no new confirmation code was sent. Sign in instead (or delete your existing account in Profile first if testing fresh signup).",
        );
      }
      setOtpProvider("supabase_otp");
      if (!data.session) setCheckCode(true); // email confirmation is enabled
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-split auth-split-wide card">
        <AuthAside title="Join the circular economy" text="Farmers, households and recyclers working together to turn waste into value." />
        <div className="auth-form">
          {checkCode ? (
            <EmailCodeConfirm
              email={email}
              provider={otpProvider}
              fullName={fullName}
              password={password}
              onVerified={async () => {
                await refreshProfile().catch(() => {});
                navigate("/dashboard", { replace: true });
              }}
              onBack={() => setCheckCode(false)}
            />
          ) : (
            <>
              <h1>Create your account</h1>
              <p className="muted small">Complete your profile details once — one account lets you both buy and sell waste.</p>
              {error && <Alert>{error}</Alert>}
              {locNotice && <Alert kind="success">{locNotice}</Alert>}
              <form className="form" method="POST" onSubmit={submit}>
                <div className="field-row">
                  <label className="field">
                    <span>Full name *</span>
                    <input
                      id="signup-name"
                      name="full_name"
                      required
                      minLength={2}
                      maxLength={120}
                      autoComplete="name"
                      placeholder="Your full name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>Phone number *</span>
                    <input
                      id="signup-phone"
                      name="phone"
                      type="tel"
                      required
                      minLength={7}
                      maxLength={20}
                      autoComplete="tel"
                      placeholder="e.g. 9876543210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </label>
                </div>

                <label className="field">
                  <span>Organization / Farm / Company (optional)</span>
                  <input
                    id="signup-org"
                    name="organization_name"
                    maxLength={200}
                    autoComplete="organization"
                    placeholder="e.g. Green Agro Farms or EcoScrap Traders"
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                  />
                </label>

                <div className="panel-head" style={{ marginTop: 4 }}>
                  <span className="small"><strong>Address &amp; Location</strong></span>
                  <LiveLocationButton
                    label="Use live location"
                    onLocated={(res) => {
                      if (res.address) setAddress(res.address);
                      if (res.city) setCity(res.city);
                      if (res.state) setStateName(res.state);
                      if (res.pincode) setPincode(res.pincode);
                      setLocNotice(`Detected location: ${res.label}`);
                    }}
                    onError={(msg) => setError(msg)}
                  />
                </div>

                <label className="field">
                  <span>Address *</span>
                  <input
                    id="signup-address"
                    name="address"
                    required
                    minLength={3}
                    maxLength={500}
                    autoComplete="street-address"
                    placeholder="House / street / village / area"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </label>

                <div className="field-row">
                  <label className="field">
                    <span>City / District *</span>
                    <input
                      id="signup-city"
                      name="city"
                      required
                      minLength={2}
                      maxLength={100}
                      autoComplete="address-level2"
                      placeholder="e.g. Ballari"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>State *</span>
                    <input
                      id="signup-state"
                      name="state"
                      required
                      minLength={2}
                      maxLength={100}
                      autoComplete="address-level1"
                      placeholder="e.g. Karnataka"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                    />
                  </label>
                </div>

                <div className="field-row">
                  <label className="field">
                    <span>PIN code (6 digits) *</span>
                    <input
                      id="signup-pincode"
                      name="pincode"
                      required
                      pattern="\d{6}"
                      inputMode="numeric"
                      maxLength={6}
                      autoComplete="postal-code"
                      placeholder="583101"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    />
                  </label>
                  <label className="field">
                    <span>Email *</span>
                    <input
                      id="signup-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      required
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                </div>

                <div className="field">
                  <label htmlFor="signup-password">Password *</label>
                  <span className="muted small">At least 8 characters</span>
                  <div className="pw-wrap">
                    <input
                      id="signup-password"
                      name="new-password"
                      type={showPw ? "text" : "password"}
                      autoComplete="new-password"
                      enterKeyHint="done"
                      required
                      minLength={8}
                      placeholder="Create a strong password"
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
                  {busy ? "Sending verification code…" : "Create account & Verify Email"}
                </button>
              </form>
              <p className="muted small center">Already have an account? <Link to="/login">Sign in</Link></p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
