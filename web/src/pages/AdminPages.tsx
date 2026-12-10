import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import type { AccountType, AdminDashboard, AdminVerificationItem } from "../lib/types";
import { formatDate, formatQuantity } from "../lib/format";
import { Icon } from "../components/Icon";
import { Alert, ErrorMessage } from "../components/ui";
import { BarChart, PageHeader, StatCard } from "../components/widgets";
import { Modal } from "../components/Modal";

export function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reviewItem, setReviewItem] = useState<AdminVerificationItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    api.adminDashboard().then(setData).catch(setError);
  };

  useEffect(() => {
    load();
  }, []);

  if (error) return <ErrorMessage error={error} />;
  if (!data) return <div className="page-center muted">Loading admin console…</div>;

  const approve = async (id: string) => {
    setBusy(true);
    try {
      await api.adminApproveVerification(id);
      setReviewItem(null);
      setNotice("Partner verified.");
      load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const reject = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewItem) return;
    setBusy(true);
    try {
      await api.adminRejectVerification(reviewItem.verification_id, rejectReason.trim());
      setReviewItem(null);
      setRejectReason("");
      setNotice("Verification rejected.");
      load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Admin Dashboard" subtitle="Live platform metrics, moderation, and partner verification" />
      {notice && <Alert kind="success">{notice}</Alert>}
      <div className="stat-grid">
        <StatCard label="Total Users" value={String(data.total_users)} icon="users" />
        <StatCard label="Listings" value={String(data.total_listings)} icon="listings" />
        <StatCard label="Requests" value={String(data.total_requests)} icon="requests" />
        <StatCard label="Reported Open" value={String(data.flagged_listings)} icon="flag" />
      </div>

      <div className="two-col wide-left">
        <section className="card panel">
          <div className="panel-head"><h2>Monthly Growth (Last 6 Months)</h2></div>
          <BarChart
            labels={data.growth.map((g) => g.label)}
            series={[
              { name: "Users", values: data.growth.map((g) => g.users), color: "#1f7a4d" },
              { name: "Listings", values: data.growth.map((g) => g.listings), color: "#a5d86b" },
            ]}
          />
        </section>

        <section className="card panel">
          <div className="panel-head">
            <h2>Verification Queue ({data.pending_verifications})</h2>
            <Link to="/admin/partners" className="link-more">View All <Icon name="arrowRight" size={15} /></Link>
          </div>
          {data.verification_queue.length === 0 ? (
            <p className="muted small">No pending partner verification submissions.</p>
          ) : (
            <ul className="queue">
              {data.verification_queue.map((q) => (
                <li key={q.verification_id}>
                  <span className="row-icon warn"><Icon name="shield" size={17} /></span>
                  <span className="row-main">
                    <strong>{q.organization_name}</strong>
                    <span className="muted small">{q.document_type} · {q.city}</span>
                  </span>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => setReviewItem(q)}>Review</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card panel">
        <div className="panel-head">
          <h2 id="recent-users-cap">Recent sign-ups</h2>
          <Link to="/admin/users" className="link-more">All users <Icon name="arrowRight" size={15} /></Link>
        </div>
        <div tabIndex={0} role="region" aria-labelledby="recent-users-cap" className="table-wrapper">
          <table className="table" style={{ ["--label-2" as string]: '"Role"', ["--label-3" as string]: '"City"', ["--label-4" as string]: '"Joined"' }}>
            <thead><tr><th>Name</th><th>Role</th><th>City</th><th>Joined</th></tr></thead>
            <tbody>
              {data.recent_users.map((u) => (
                <tr key={u.user_id}>
                  <th>{u.full_name}</th>
                  <td>{u.account_type}</td>
                  <td>{u.city}</td>
                  <td className="muted">{formatDate(u.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={Boolean(reviewItem)} onClose={() => setReviewItem(null)} title={`Verify: ${reviewItem?.organization_name ?? ""}`}>
        {reviewItem && (
          <div className="form">
            <p className="small"><strong>Document:</strong> {reviewItem.document_type}</p>
            {reviewItem.document_url ? (
              <a href={reviewItem.document_url} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                Open Uploaded Document ↗
              </a>
            ) : (
              <p className="muted small">Reference: {reviewItem.document_reference}</p>
            )}
            <div className="actions">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => approve(reviewItem.verification_id)}>
                Approve Partner
              </button>
            </div>
            <form className="form" onSubmit={reject}>
              <label className="field">
                <span>Rejection reason (if rejecting)</span>
                <input required minLength={3} placeholder="Explain why document was rejected" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
              </label>
              <button type="submit" className="btn btn-danger btn-sm" disabled={busy}>Reject Submission</button>
            </form>
          </div>
        )}
      </Modal>
    </>
  );
}

export function AdminSectionPage() {
  const { section = "users" } = useParams();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [verifs, setVerifs] = useState<AdminVerificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<AdminVerificationItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      if (section === "users") setRows(await api.adminUsers());
      else if (section === "listings") setRows(await api.adminListings());
      else if (section === "flagged") setRows(await api.adminFlagged());
      else if (section === "partners") setVerifs(await api.adminVerifications());
      else if (section === "requests") setRows(await api.adminRequests());
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  const titles: Record<string, [string, string]> = {
    users: ["Users", "Manage account roles across generators, partners, and admins"],
    listings: ["Listings", "Moderate waste listings"],
    flagged: ["Reported Listings", "Review flagged listings and take moderation action"],
    partners: ["Partner Verifications", "Inspect documents and approve or reject partners"],
    requests: ["Collection Requests", "Monitor platform collection activity"],
    reports: ["Reports", "Download live CSV exports"],
  };
  const [title, subtitle] = titles[section] ?? titles.users;

  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      {notice && <Alert kind="success">{notice}</Alert>}
      <ErrorMessage error={error} />

      <section className="card panel">
        {section === "reports" ? (
          <div className="actions">
            {[
              { id: "listings", label: "Download Listings CSV" },
              { id: "verifications", label: "Download Verifications CSV" },
              { id: "requests", label: "Download Collection Requests CSV" },
            ].map((rep) => (
              <button
                key={rep.id}
                type="button"
                className="btn btn-outline"
                onClick={() => api.downloadAdminReport(rep.id).catch(setError)}
              >
                {rep.label}
              </button>
            ))}
          </div>
        ) : loading ? (
          <p className="muted">Loading…</p>
        ) : section === "partners" ? (
          <div tabIndex={0} role="region" aria-label="Partner verifications table" className="table-wrapper">
            <table className="table" style={{ ["--label-2" as string]: '"City"', ["--label-3" as string]: '"Document"', ["--label-4" as string]: '"Status"' }}>
              <thead><tr><th>Organization</th><th>City</th><th>Document</th><th>Status</th><th /></tr></thead>
              <tbody>
                {verifs.map((v) => (
                  <tr key={v.verification_id}>
                    <th>{v.organization_name}</th>
                    <td>{v.city}</td>
                    <td>
                      {v.document_url ? (
                        <a href={v.document_url} target="_blank" rel="noreferrer">{v.document_type} ↗</a>
                      ) : (
                        `${v.document_type} (${v.document_reference})`
                      )}
                    </td>
                    <td><span className={`pill pill-${v.verification_status}`}>{v.verification_status}</span></td>
                    <td className="right actions">
                      {v.verification_status !== "verified" && (
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          onClick={async () => {
                            await api.adminApproveVerification(v.verification_id);
                            setNotice(`${v.organization_name} verified.`);
                            await load();
                          }}
                        >
                          Approve
                        </button>
                      )}
                      {v.verification_status === "pending" && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => {
                            setRejectReason("");
                            setRejecting(v);
                          }}
                        >
                          Reject
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : section === "users" ? (
          <div tabIndex={0} role="region" aria-label="Users table" className="table-wrapper">
            <table className="table" style={{ ["--label-2" as string]: '"City"', ["--label-3" as string]: '"Role"', ["--label-4" as string]: '"Joined"' }}>
              <thead><tr><th>Name</th><th>City</th><th>Role</th><th>Joined</th></tr></thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={String(u.user_id)}>
                    <th>{String(u.full_name)}</th>
                    <td>{String(u.city ?? "—")}</td>
                    <td>
                      <select
                        aria-label={`Role for ${String(u.full_name)}`}
                        value={String(u.account_type)}
                        onChange={async (e) => {
                          const nextRole = e.target.value as AccountType;
                          await api.adminUpdateUserRole(String(u.user_id), nextRole);
                          setNotice(`Updated ${String(u.full_name)} to ${nextRole}.`);
                          await load();
                        }}
                      >
                        <option value="generator">generator</option>
                        <option value="partner">partner</option>
                        <option value="both">both</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td className="muted">{formatDate(String(u.created_at))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : section === "listings" ? (
          <div tabIndex={0} role="region" aria-label="Listings moderation table" className="table-wrapper">
            <table className="table" style={{ ["--label-2" as string]: '"Quantity"', ["--label-3" as string]: '"Location"', ["--label-4" as string]: '"Status"' }}>
              <thead><tr><th>Material</th><th>Quantity</th><th>Location</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={String(l.listing_id)}>
                    <th><Link to={`/listings/${String(l.listing_id)}`}>{String(l.material_name)}</Link></th>
                    <td>{formatQuantity(String(l.quantity), String(l.unit))}</td>
                    <td>{String(l.location)}</td>
                    <td><span className={`pill pill-${String(l.status)}`}>{String(l.status)}</span></td>
                    <td className="right">
                      {["active", "cancelled"].includes(String(l.status)) && (
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          onClick={async () => {
                            const next = l.status === "active" ? "cancelled" : "active";
                            await api.adminUpdateListingStatus(String(l.listing_id), next);
                            setNotice(`Listing set to ${next}.`);
                            await load();
                          }}
                        >
                          {l.status === "active" ? "Hide / Cancel" : "Restore"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : section === "flagged" ? (
          rows.length === 0 ? (
            <p className="muted small">No reported listings.</p>
          ) : (
            <div tabIndex={0} role="region" aria-label="Reported listings table" className="table-wrapper">
              <table className="table" style={{ ["--label-2" as string]: '"Reason"', ["--label-3" as string]: '"Reporter"', ["--label-4" as string]: '"Status"' }}>
                <thead><tr><th>Listing</th><th>Reason</th><th>Reporter</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={String(r.report_id)}>
                      <th><Link to={`/listings/${String(r.listing_id)}`}>{String(r.material_name)}</Link></th>
                      <td>{String(r.reason)}{r.details ? ` — ${String(r.details)}` : ""}</td>
                      <td>{String(r.reporter_name)}</td>
                      <td><span className={`pill pill-${r.status === "open" ? "pending" : "accepted"}`}>{String(r.status)}</span></td>
                      <td className="right actions">
                        {r.status === "open" && (
                          <>
                            <button
                              type="button"
                              className="btn btn-soft btn-sm"
                              onClick={async () => {
                                await api.adminResolveFlagged(String(r.report_id), "dismiss");
                                setNotice("Report dismissed.");
                                await load();
                              }}
                            >
                              Dismiss
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={async () => {
                                await api.adminResolveFlagged(String(r.report_id), "cancel_listing");
                                setNotice("Listing hidden/cancelled and report closed.");
                                await load();
                              }}
                            >
                              Hide Listing
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div tabIndex={0} role="region" aria-label="Requests table" className="table-wrapper">
            <table className="table" style={{ ["--label-2" as string]: '"Quantity"', ["--label-3" as string]: '"Partner"', ["--label-4" as string]: '"Status"' }}>
              <thead><tr><th>Material</th><th>Quantity</th><th>Partner</th><th>Status</th><th>Updated</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={String(r.request_id)}>
                    <th>{String(r.material_name)}</th>
                    <td>{String(r.requested_quantity)} {String(r.unit ?? "")}</td>
                    <td>{String(r.partner_name)}</td>
                    <td><span className={`pill pill-${String(r.request_status)}`}>{String(r.request_status)}</span></td>
                    <td className="muted">{formatDate(String(r.updated_at))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={Boolean(rejecting)} onClose={() => setRejecting(null)} title={`Reject: ${rejecting?.organization_name ?? ""}`}>
        <form
          className="form"
          onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            if (!rejecting) return;
            setBusy(true);
            try {
              await api.adminRejectVerification(rejecting.verification_id, rejectReason.trim());
              setNotice(`${rejecting.organization_name} rejected.`);
              setRejecting(null);
              await load();
            } catch (err) {
              setError(err);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field">
            <span>Rejection reason *</span>
            <input
              required
              autoFocus
              minLength={3}
              maxLength={500}
              placeholder="Explain what needs to be corrected or re-uploaded"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
          </label>
          <div className="actions right-end">
            <button type="button" className="btn btn-ghost" onClick={() => setRejecting(null)}>Cancel</button>
            <button type="submit" className="btn btn-danger" disabled={busy}>{busy ? "Rejecting…" : "Confirm Reject"}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
