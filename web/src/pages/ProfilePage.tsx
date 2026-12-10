import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { api } from "../lib/api";
import type { CollectionRequest, Profile, UserAnalytics } from "../lib/types";
import { formatDate, formatPrice } from "../lib/format";
import { Alert, ErrorMessage } from "../components/ui";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/widgets";
import { Modal } from "../components/Modal";
import { LiveLocationButton } from "../components/LiveLocationButton";

const ROLE_LABEL: Record<Profile["account_type"], string> = {
  generator: "Waste generator",
  partner: "Partner (buyer / recycler)",
  both: "Generator and partner",
  admin: "Administrator",
};

type Editable = Pick<Profile, "full_name" | "phone" | "organization_name" | "address" | "city" | "state" | "pincode">;
const FIELDS: { key: keyof Editable; label: string; type?: string; pattern?: string; hint?: string; wide?: boolean }[] = [
  { key: "full_name", label: "Full name" },
  { key: "phone", label: "Phone", type: "tel" },
  { key: "organization_name", label: "Organization (optional)", wide: true },
  { key: "address", label: "Address", wide: true },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "pincode", label: "PIN code", pattern: "\\d{6}", hint: "6 digits" },
];

export function ProfilePage() {
  const { session, profile, profileError, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState<Editable | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteError, setDeleteError] = useState<unknown>(null);
  const [deleting, setDeleting] = useState(false);
  const [activity, setActivity] = useState<UserAnalytics | null>(null);
  const [recentTx, setRecentTx] = useState<CollectionRequest[]>([]);

  useEffect(() => {
    api.getMyAnalytics().then(setActivity).catch(() => {});
    api.listRequests({ page_size: 5 }).then((r) => setRecentTx(r.items)).catch(() => {});
  }, []);

  useEffect(() => {
    if (profile) {
      const { full_name, phone, organization_name, address, city, state, pincode } = profile;
      setForm({ full_name, phone, organization_name, address, city, state, pincode });
    }
  }, [profile]);

  if (profileError) {
    return (
      <Alert>
        <div className="actions" style={{ justifyContent: "space-between", alignItems: "center", width: "100%" }}>
          <span>{profileError}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void refreshProfile()}>
            Retry
          </button>
        </div>
      </Alert>
    );
  }
  if (!profile || !form) return <div className="page-center muted">Loading…</div>;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    // Send only changed fields; empty strings become null (except the name).
    const changes: Partial<Profile> = {};
    for (const { key } of FIELDS) {
      const value = (form[key] ?? "").trim();
      const next = value === "" && key !== "full_name" ? null : value;
      if (next !== (profile[key] ?? null)) (changes as Record<string, string | null>)[key] = next;
    }
    try {
      if (Object.keys(changes).length) {
        await api.updateMyProfile(changes);
        await refreshProfile();
      }
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (deleteConfirm.trim() !== "DELETE") return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteMyAccount();
      try {
        await signOut();
      } catch {
        // Session may already be invalidated after user deletion
      }
      navigate("/", { replace: true });
    } catch (err) {
      setDeleteError(err);
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader title="Profile" subtitle="Your account details" />
      <div className="profile-layout">
        <aside className="card profile-card">
          <span className="avatar avatar-xl">{profile.full_name.charAt(0).toUpperCase()}</span>
          <h2>{profile.full_name}</h2>
          <span className="role-pill">{ROLE_LABEL[profile.account_type]}</span>
          <p className="muted small">{session?.user.email}</p>
          {profile.city && <p className="small"><Icon name="pin" size={14} /> {profile.city}{profile.state ? `, ${profile.state}` : ""}</p>}
          <ul className="row-list profile-links">
            <li><Link to="/my-listings"><span className="row-icon"><Icon name="listings" size={17} /></span><span className="row-main"><strong>My Listings</strong></span><Icon name="chevronRight" size={16} /></Link></li>
            <li><Link to="/requests"><span className="row-icon"><Icon name="requests" size={17} /></span><span className="row-main"><strong>My Requests</strong></span><Icon name="chevronRight" size={16} /></Link></li>
            <li><Link to="/settings"><span className="row-icon"><Icon name="settings" size={17} /></span><span className="row-main"><strong>Settings</strong></span><Icon name="chevronRight" size={16} /></Link></li>
          </ul>
        </aside>

        <div className="profile-main">
          <section className="card panel">
            <div className="panel-head">
              <h2>Personal details</h2>
              <LiveLocationButton
                label="Fill address via live location"
                onLocated={(res) => {
                  setError(null);
                  setSaved(false);
                  setForm((f) =>
                    f
                      ? {
                          ...f,
                          address: res.address || res.label,
                          city: res.city || f.city,
                          state: res.state || f.state,
                          pincode: res.pincode || f.pincode,
                        }
                      : f,
                  );
                }}
                onError={(msg) => setError(msg)}
              />
            </div>
            {saved && <Alert kind="success">Profile saved.</Alert>}
            <ErrorMessage error={error} />
            <form className="form form-grid" onSubmit={submit}>
              {FIELDS.map(({ key, label, type, pattern, hint, wide }) => (
                <label className={`field ${wide ? "span-2" : ""}`} key={key}>
                  <span>{label}</span>
                  <input type={type ?? "text"} pattern={pattern} required={key === "full_name"} value={form[key] ?? ""}
                    onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
                  {hint && <small className="muted">{hint}</small>}
                </label>
              ))}
              <div className="span-2">
                <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
              </div>
            </form>
          </section>

          <section className="card panel">
            <div className="panel-head">
              <h2>Activity &amp; Transaction History</h2>
              <Link to="/requests" className="link-more">Full history <Icon name="arrowRight" size={15} /></Link>
            </div>
            {activity && (
              <div className="tag-row">
                <span className="tag tag-lg">Listings: {activity.my_listings_total}</span>
                <span className="tag tag-lg">Purchases: {activity.purchases_total}</span>
                <span className="tag tag-lg">Sales: {activity.sales_total}</span>
                <span className="tag tag-lg">Recycled: {activity.waste_recycled_kg} kg</span>
              </div>
            )}
            {recentTx.length === 0 ? (
              <p className="muted small">No transactions yet. Buy or sell waste to see your transaction history here.</p>
            ) : (
              <ul className="row-list">
                {recentTx.map((tx) => (
                  <li key={tx.request_id}>
                    <Link to={`/requests?id=${tx.request_id}`}>
                      <span className="row-icon"><Icon name="truck" size={17} /></span>
                      <span className="row-main">
                        <strong>
                          {tx.role_in_request === "owner" ? "Sale" : "Purchase"}: {tx.material_name ?? "Listing"} ({tx.requested_quantity} {tx.unit ?? ""})
                        </strong>
                        <span className="muted small">{formatPrice(tx.offered_price)} · {formatDate(tx.updated_at)}</span>
                      </span>
                      <span className={`pill pill-${tx.request_status}`}>{tx.request_status}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card panel danger-card">
            <div className="panel-head">
              <div>
                <h2>Delete Account</h2>
                <p className="muted small">
                  Permanently remove your Waste2Wealth account, profile, waste listings, partner profile, and uploaded files.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  setDeleteConfirm("");
                  setDeleteError(null);
                  setDeleteOpen(true);
                }}
              >
                Delete account
              </button>
            </div>
          </section>
        </div>
      </div>

      <Modal open={deleteOpen} onClose={() => !deleting && setDeleteOpen(false)} title="Delete your account?">
        <form className="form" onSubmit={handleDeleteAccount}>
          <ErrorMessage error={deleteError} />
          <p className="muted small">
            This action cannot be undone. All of your listings, partner details, and uploaded documents will be
            permanently deleted. Active collection requests must be cancelled or completed first.
          </p>
          <label className="field">
            <span>Type <strong>DELETE</strong> to confirm</span>
            <input
              required
              pattern="DELETE"
              placeholder="DELETE"
              autoComplete="off"
              spellCheck={false}
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
            />
          </label>
          <div className="actions right-end">
            <button
              type="button"
              className="btn btn-ghost"
              autoFocus
              disabled={deleting}
              onClick={() => setDeleteOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-danger"
              disabled={deleting || deleteConfirm.trim() !== "DELETE"}
            >
              {deleting ? "Deleting…" : "Permanently Delete Account"}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
