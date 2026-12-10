import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { PageHeader } from "../components/widgets";
import { Icon } from "../components/Icon";

const PREFS = [
  { key: "email", label: "Notify me when a partner sends a collection request", def: true },
  { key: "match", label: "Notify me about new smart matches for my listings", def: true },
  { key: "digest", label: "Weekly impact summary", def: false },
];

export function SettingsPage() {
  const { profile } = useAuth();
  const storageKey = `w2w_prefs_${profile?.user_id ?? "default"}`;
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore storage errors
    }
    return Object.fromEntries(PREFS.map((p) => [p.key, p.def]));
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs, storageKey]);

  return (
    <div className="narrow-wide">
      <PageHeader title="Settings" subtitle="Notification preferences and account" />
      <section className="card panel">
        <h2>Notifications</h2>
        <p className="muted small">Preferences are saved on this browser for your account; in-app activity updates appear in the bell menu.</p>
        <ul className="toggle-list">
          {PREFS.map((p) => (
            <li key={p.key}>
              <span>{p.label}</span>
              <button
                type="button"
                role="switch"
                aria-checked={prefs[p.key]}
                aria-label={p.label}
                className={`switch ${prefs[p.key] ? "on" : ""}`}
                onClick={() => setPrefs({ ...prefs, [p.key]: !prefs[p.key] })}
              >
                <i />
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="card panel">
        <h2>Account</h2>
        <ul className="row-list">
          <li>
            <Link to="/profile">
              <span className="row-icon"><Icon name="profile" size={18} /></span>
              <span className="row-main"><strong>Edit profile</strong><span className="muted small">Name, phone, address</span></span>
              <Icon name="chevronRight" size={16} />
            </Link>
          </li>
          <li>
            <Link to="/partners">
              <span className="row-icon"><Icon name="partners" size={18} /></span>
              <span className="row-main"><strong>Partner workspace</strong><span className="muted small">Accepted materials and verification status</span></span>
              <Icon name="chevronRight" size={16} />
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}
