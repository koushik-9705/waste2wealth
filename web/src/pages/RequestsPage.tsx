import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import type { CollectionRequest, RequestStatus } from "../lib/types";
import { formatDate, formatPrice } from "../lib/format";
import { Icon } from "../components/Icon";
import { Alert, EmptyState, ErrorMessage } from "../components/ui";
import { PageHeader, Timeline } from "../components/widgets";
import { Modal } from "../components/Modal";
import { PhoneActions } from "../components/PhoneActions";

const TABS = [
  { key: "all", label: "Active" },
  { key: "incoming", label: "Incoming Sales (Selling)" },
  { key: "outgoing", label: "My Purchases (Buying)" },
  { key: "history", label: "Purchase & Sales History" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const STEP_ORDER: { status: RequestStatus; label: string }[] = [
  { status: "pending", label: "Request Submitted" },
  { status: "accepted", label: "Accepted by Seller" },
  { status: "scheduled", label: "Pickup Scheduled" },
  { status: "collected", label: "Waste Collected" },
  { status: "completed", label: "Completed" },
];

function buildSteps(req: CollectionRequest) {
  const byStatus = new Map(req.history.map((h) => [h.new_status, h.changed_at]));
  const terminal = req.request_status === "rejected" || req.request_status === "cancelled";
  if (terminal) {
    return req.history.map((h) => ({
      label: `${h.new_status.charAt(0).toUpperCase() + h.new_status.slice(1)}${h.remarks ? ` (${h.remarks})` : ""}`,
      at: formatDate(h.changed_at),
      done: true,
    }));
  }
  return STEP_ORDER.map((s) => {
    const at = byStatus.get(s.status);
    return { label: s.label, at: at ? formatDate(at) : null, done: Boolean(at) };
  });
}

export function RequestsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as TabKey) ?? "all";
  const [items, setItems] = useState<CollectionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Schedule modal state
  const [scheduleId, setScheduleId] = useState<string | null>(null);
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleRemarks, setScheduleRemarks] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const role = tab === "incoming" || tab === "outgoing" ? tab : "all";
      const res = await api.listRequests({ role, page_size: 50 });
      setItems(res.items);
      setError(null);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const filtered = items.filter((r) => {
    if (tab === "history") return ["completed", "rejected", "cancelled"].includes(r.request_status);
    if (tab === "all") return !["completed", "rejected", "cancelled"].includes(r.request_status);
    return true;
  });
  const selected = filtered.find((r) => r.request_id === params.get("id")) ?? items.find((r) => r.request_id === params.get("id")) ?? filtered[0] ?? null;

  const runAction = async (fn: () => Promise<CollectionRequest>, msg: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await fn();
      setItems((prev) => prev.map((x) => (x.request_id === updated.request_id ? updated : x)));
      setNotice(msg);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const submitSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!scheduleId || !scheduleDate) return;
    await runAction(
      () => api.scheduleRequest(scheduleId, new Date(scheduleDate).toISOString(), scheduleRemarks.trim() || undefined),
      "Collection pickup scheduled.",
    );
    setScheduleId(null);
    setScheduleRemarks("");
  };

  return (
    <>
      <PageHeader title="Purchases, Sales & Collection Tracking" subtitle="Send purchase offers, accept/reject buyer requests, and track pickups end to end" />

      <div className="seg-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={tab === t.key ? "active" : ""}
            onClick={() => setParams({ tab: t.key })}
          >
            {t.label}
          </button>
        ))}
      </div>

      {notice && <Alert kind="success">{notice}</Alert>}
      <ErrorMessage error={error} />

      {loading ? (
        <div className="page-center muted">Loading requests…</div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No collection requests here yet">
          <p className="muted">Browse the marketplace as a verified partner or wait for buyers to request your listings.</p>
          <Link to="/listings" className="btn btn-primary">Browse Marketplace</Link>
        </EmptyState>
      ) : (
        <div className="requests-layout">
          <ul className="card req-list">
            {filtered.map((r) => (
              <li key={r.request_id}>
                <button
                  type="button"
                  className={r.request_id === selected?.request_id ? "selected" : ""}
                  onClick={() => setParams({ tab, id: r.request_id })}
                >
                  <span className="row-icon"><Icon name="truck" size={18} /></span>
                  <span className="row-main">
                    <strong>{r.material_name ?? "Waste listing"} · {r.requested_quantity} {r.unit ?? ""}</strong>
                    <span className="muted small">
                      {r.role_in_request === "owner" ? `Sale to ${r.partner_name ?? "Buyer"}` : `Purchase from ${r.owner_name ?? "Seller"}`}
                    </span>
                  </span>
                  <span className={`pill pill-${r.request_status}`}>{r.request_status}</span>
                </button>
              </li>
            ))}
          </ul>

          {selected && (
            <section className="card track-card">
              <div className="track-head">
                <div>
                  <h2>{selected.material_name ?? "Collection Request"}</h2>
                  <p className="muted small">
                    {selected.requested_quantity} {selected.unit ?? ""} · Offered {formatPrice(selected.offered_price)} ·{" "}
                    <Link to={`/listings/${selected.listing_id}`}>View listing</Link>
                  </p>
                  <p className="muted small">
                    Partner: <strong>{selected.partner_name ?? "Partner"}</strong> ({selected.partner_city ?? selected.collection_location})
                    {selected.proposed_collection_date && ` · Scheduled: ${formatDate(selected.proposed_collection_date)}`}
                  </p>
                </div>
                <span className={`pill pill-${selected.request_status}`}>{selected.request_status}</span>
              </div>

              {selected.message && <p className="match-reason">{selected.message}</p>}

              <div className="track-body">
                <Timeline steps={buildSteps(selected)} />
                <TruckArt />
              </div>

              {!["rejected", "cancelled"].includes(selected.request_status) && (
                <div className="alert alert-info" style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}>
                  <strong>Direct Phone Contact</strong>
                  {selected.role_in_request === "owner" ? (
                    <>
                      <PhoneActions
                        phone={selected.contact_phone}
                        contactName={selected.partner_name ?? "Buyer"}
                        label="Call Buyer"
                        whatsappText={`Hi ${selected.partner_name ?? "there"}, regarding your Waste2Wealth request for ${selected.material_name ?? "waste"} (${selected.requested_quantity} ${selected.unit ?? ""}).`}
                        emptyText="Buyer has not added a phone number yet."
                      />
                      {selected.contact_email && (
                        <span className="small muted">Email: {selected.contact_email}</span>
                      )}
                    </>
                  ) : (
                    <PhoneActions
                      phone={selected.owner_phone}
                      contactName={selected.owner_name ?? "Seller"}
                      label="Call Seller"
                      whatsappText={`Hi ${selected.owner_name ?? "there"}, I sent a Waste2Wealth purchase request for ${selected.material_name ?? "your listing"} (${selected.requested_quantity} ${selected.unit ?? ""}).`}
                      emptyText="Seller has not added a phone number yet."
                    />
                  )}
                </div>
              )}

              <div className="actions">
                {selected.request_status === "pending" && selected.role_in_request === "owner" && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => runAction(() => api.acceptRequest(selected.request_id), "Request accepted! Now schedule a pickup.")}
                    >
                      Accept Request
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busy}
                      onClick={() => runAction(() => api.rejectRequest(selected.request_id), "Request rejected.")}
                    >
                      Reject
                    </button>
                  </>
                )}

                {selected.request_status === "pending" && selected.role_in_request === "partner" && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={busy}
                    onClick={() => runAction(() => api.cancelRequest(selected.request_id), "Request cancelled.")}
                  >
                    Cancel Request
                  </button>
                )}

                {selected.request_status === "accepted" && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => {
                        setScheduleId(selected.request_id);
                        setScheduleDate(selected.proposed_collection_date?.slice(0, 16) ?? "");
                      }}
                    >
                      <Icon name="calendar" size={15} /> Schedule Pickup
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busy}
                      onClick={() => runAction(() => api.cancelRequest(selected.request_id), "Request cancelled; listing is active again.")}
                    >
                      Cancel
                    </button>
                  </>
                )}

                {selected.request_status === "scheduled" && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => runAction(() => api.markCollected(selected.request_id), "Waste marked as collected.")}
                    >
                      Mark Collected
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busy}
                      onClick={() => runAction(() => api.cancelRequest(selected.request_id), "Request cancelled; listing is active again.")}
                    >
                      Cancel
                    </button>
                  </>
                )}

                {selected.request_status === "collected" && selected.role_in_request === "owner" && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={() => runAction(() => api.completeRequest(selected.request_id), "Collection confirmed & completed!")}
                  >
                    Confirm Completed
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      <Modal open={Boolean(scheduleId)} onClose={() => setScheduleId(null)} title="Schedule Collection Pickup">
        <form className="form" onSubmit={submitSchedule}>
          <label className="field">
            <span>Pickup date &amp; time *</span>
            <input required autoFocus type="datetime-local" value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} />
          </label>
          <label className="field">
            <span>Notes (optional)</span>
            <input placeholder="Gate instructions, vehicle type, contact timing..." value={scheduleRemarks} onChange={(e) => setScheduleRemarks(e.target.value)} />
          </label>
          <div className="actions right-end">
            <button type="button" className="btn btn-ghost" onClick={() => setScheduleId(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Confirm Schedule"}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}

function TruckArt() {
  return (
    <svg className="truck-art" viewBox="0 0 240 170" aria-hidden="true">
      <ellipse cx="120" cy="150" rx="110" ry="14" fill="#cfe9b6" />
      <path d="M30 120c0-30 14-52 30-60 4 26-8 48-30 60z" fill="#7cc242" />
      <path d="M200 118c0-34 10-58 26-66 4 30-8 54-26 66z" fill="#2e9e4f" />
      <rect x="40" y="70" width="110" height="62" rx="8" fill="#2e9e4f" />
      <path d="M150 88h34l20 24v20h-54z" fill="#1f7a4d" />
      <rect x="160" y="94" width="22" height="16" rx="3" fill="#dff2e3" />
      <g transform="translate(80 86)" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round">
        <path d="M-12 8l6-12 8 4M12 8l-6 10h-14M0-14l10 2 2 10" />
      </g>
      <circle cx="70" cy="136" r="13" fill="#263238" /><circle cx="70" cy="136" r="5" fill="#cfd8dc" />
      <circle cx="176" cy="136" r="13" fill="#263238" /><circle cx="176" cy="136" r="5" fill="#cfd8dc" />
    </svg>
  );
}
