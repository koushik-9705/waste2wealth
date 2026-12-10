import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../auth/AuthProvider";
import type { Listing, MatchResult, Partner, Recommendation } from "../lib/types";
import { categoryLabel, formatDate, formatPrice, formatQuantity, pricePerUnit } from "../lib/format";
import { ImagePicker, MAX_IMAGES } from "../components/ImagePicker";
import { Alert, ErrorMessage, StatusBadge } from "../components/ui";
import { Icon } from "../components/Icon";
import { MaterialArt } from "../components/widgets";
import { Modal } from "../components/Modal";
import { LiveLocationButton } from "../components/LiveLocationButton";
import { PhoneActions } from "../components/PhoneActions";

export function ListingDetailPage() {
  const { profile } = useAuth();
  const { id } = useParams<{ id: string }>();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const [listing, setListing] = useState<Listing | null>(null);
  const [myPartner, setMyPartner] = useState<Partner | null>(null);
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(
    search.get("created") ? "Listing Created Successfully! Your listing is now live and visible to verified buyers." : null,
  );
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [matchBusy, setMatchBusy] = useState(false);
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [active, setActive] = useState(0);

  // Request pickup modal state
  const [reqOpen, setReqOpen] = useState(false);
  const [reqQty, setReqQty] = useState("");
  const [reqPrice, setReqPrice] = useState("");
  const [reqLocation, setReqLocation] = useState("");
  const [reqDate, setReqDate] = useState("");
  const [reqPhone, setReqPhone] = useState(profile?.phone ?? "");
  const [reqMessage, setReqMessage] = useState("");
  const [reqCreatedId, setReqCreatedId] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.phone) setReqPhone((v) => v || profile.phone || "");
  }, [profile?.phone]);

  // Report listing modal state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("Misleading material or quantity");
  const [reportDetails, setReportDetails] = useState("");
  const [reported, setReported] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    api.getListing(id).then((l) => {
      if (cancelled) return;
      setListing(l);
      setReqQty(l.quantity);
      setReqPrice(l.expected_price ?? "");
      setReqLocation(l.location);
      api.getRecommendations(l.listing_id).then((r) => !cancelled && setRecs(r)).catch(() => {});
      if (l.is_owner && l.status === "active") {
        api.getListingMatches(l.listing_id).then((m) => !cancelled && setMatches(m)).catch(() => {});
      }
    }).catch((e) => !cancelled && setError(e));

    api.getMyPartner().then((p) => !cancelled && setMyPartner(p)).catch(() => !cancelled && setMyPartner(null));
    return () => { cancelled = true; };
  }, [id]);

  if (error) return <><ErrorMessage error={error} /><Link to="/listings">← Back to listings</Link></>;
  if (!listing) return <div className="page-center muted">Loading…</div>;

  const run = async (fn: () => Promise<Listing | null>, message: string) => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const updated = await fn();
      if (updated) setListing(updated);
      setNotice(message);
    } catch (e) {
      setActionError(e);
    } finally {
      setBusy(false);
    }
  };

  const generateAdvice = async () => {
    setAiBusy(true);
    setActionError(null);
    try {
      const created = await api.generateRecommendation(listing.listing_id);
      setRecs((prev) => [created, ...prev]);
      setNotice("AI reuse recommendation generated.");
    } catch (e) {
      setActionError(e);
    } finally {
      setAiBusy(false);
    }
  };

  const refreshMatches = async () => {
    setMatchBusy(true);
    setActionError(null);
    try {
      const next = await api.refreshListingMatches(listing.listing_id);
      setMatches(next);
      setNotice("Partner matches refreshed.");
    } catch (e) {
      setActionError(e);
    } finally {
      setMatchBusy(false);
    }
  };

  const submitRequest = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setActionError(null);
    try {
      const created = await api.createRequest({
        listing_id: listing.listing_id,
        requested_quantity: reqQty,
        offered_price: reqPrice.trim() ? reqPrice.trim() : null,
        collection_location: reqLocation.trim(),
        proposed_collection_date: reqDate ? new Date(reqDate).toISOString() : null,
        contact_phone: reqPhone.trim() ? reqPhone.trim() : null,
        message: reqMessage.trim() ? reqMessage.trim() : null,
      });
      setReqCreatedId(created.request_id);
      setReqOpen(false);
      setNotice("Pickup request sent! Track it anytime under Collection Requests.");
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  };

  const images = listing.images.filter((i) => i.url);
  const owner = listing.is_owner;
  const perUnit = pricePerUnit(listing);
  const latestRec = recs[0];
  const sellerLabel = listing.owner_organization || listing.owner_name;

  return (
    <div className="detail">
      <Link to={owner ? "/my-listings" : "/listings"} className="back-link">
        <Icon name="arrowLeft" size={16} /> Back to {owner ? "my listings" : "listings"}
      </Link>

      {notice && <Alert kind="success">{notice}</Alert>}
      <ErrorMessage error={actionError} />

      <div className="detail-grid">
        <div>
          <div className="gallery card">
            {images.length ? (
              <img src={images[Math.min(active, images.length - 1)].url!} alt={listing.material_name} />
            ) : (
              <MaterialArt material={listing.material_name} category={listing.waste_category} />
            )}
          </div>
          {(images.length > 1 || (owner && images.length > 0)) && (
            <div className="thumbs">
              {images.map((img, i) => (
                <div key={img.path} className="thumb-item">
                  <button type="button" className={`thumb ${i === active ? "selected" : ""}`} onClick={() => setActive(i)}>
                    <img src={img.url!} alt={`${listing.material_name} photo ${i + 1}`} />
                  </button>
                  {owner && listing.status === "active" && (
                    <button
                      type="button"
                      className="thumb-remove"
                      aria-label={`Delete photo ${i + 1}`}
                      onClick={() => {
                        void run(() => api.removeImage(listing.listing_id, img.path), "Photo removed.");
                        setActive(0);
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="detail-info">
          <div className="card-row">
            <span className={`lc-tag lc-tag-${listing.waste_category} static`}>{categoryLabel[listing.waste_category]}</span>
            <StatusBadge status={listing.status} />
          </div>
          <h1>{listing.material_name}</h1>
          <p className="price">
            {perUnit ?? formatPrice(listing.expected_price)}
            {perUnit && <span className="muted small"> · {formatPrice(listing.expected_price)} total</span>}
          </p>
          <dl className="facts card">
            <dt>Quantity</dt><dd>{formatQuantity(listing.quantity, listing.unit)}</dd>
            <dt>Condition</dt><dd>{listing.material_condition}</dd>
            <dt>Location</dt>
            <dd>
              {listing.location}{" "}
              {listing.latitude && listing.longitude && (
                <a
                  href={`https://www.openstreetmap.org/?mlat=${listing.latitude}&mlon=${listing.longitude}#map=15/${listing.latitude}/${listing.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="small"
                >
                  (View on map ↗)
                </a>
              )}
            </dd>
            {sellerLabel && <><dt>Listed by</dt><dd>{sellerLabel}{listing.owner_city ? ` (${listing.owner_city})` : ""}</dd></>}
            {listing.owner_phone && (
              <>
                <dt>Seller phone</dt>
                <dd><a href={`tel:${listing.owner_phone}`}>{listing.owner_phone}</a></dd>
              </>
            )}
            <dt>Listed</dt><dd>{formatDate(listing.created_at)}</dd>
          </dl>
          {listing.description && <p className="description">{listing.description}</p>}

          {owner ? (
            <div className="owner-panel card">
              <h3>Manage this listing</h3>
              {listing.status === "active" && (
                <>
                  <ImagePicker files={newFiles} onChange={setNewFiles} remaining={MAX_IMAGES - listing.images.length} />
                  {newFiles.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => run(async () => {
                        const l = await api.uploadImages(listing.listing_id, newFiles);
                        setNewFiles([]);
                        return l;
                      }, "Photos uploaded.")}
                    >
                      Upload {newFiles.length} photo{newFiles.length === 1 ? "" : "s"}
                    </button>
                  )}
                </>
              )}
              <div className="actions">
                {listing.status === "active" && (
                  <Link className="btn btn-outline btn-sm" to={`/listings/${listing.listing_id}/edit`}>Edit details</Link>
                )}
                {listing.status === "active" && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={busy}
                    onClick={() => run(() => api.updateListing(listing.listing_id, { status: "cancelled" }), "Listing cancelled - it's hidden from others.")}
                  >
                    Cancel listing
                  </button>
                )}
                {listing.status === "cancelled" && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={busy}
                    onClick={() => run(() => api.updateListing(listing.listing_id, { status: "active" }), "Listing is active again.")}
                  >
                    Reopen listing
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm("Delete this listing permanently? This cannot be undone.")) return;
                    setBusy(true);
                    try {
                      await api.deleteListing(listing.listing_id);
                      navigate("/my-listings", { replace: true });
                    } catch (e) {
                      setActionError(e);
                      setBusy(false);
                    }
                  }}
                >
                  Delete
                </button>
              </div>
              {(listing.status === "reserved" || listing.status === "completed") && (
                <p className="muted small">
                  This listing is {listing.status} through a collection request.{" "}
                  <Link to="/requests">Manage in Requests</Link>
                </p>
              )}
            </div>
          ) : (
            <div className="card request-box">
              <div className="panel-head">
                <h3>Buy or Request Collection</h3>
                {!reported && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReportOpen(true)}>
                    <Icon name="flag" size={14} /> Report
                  </button>
                )}
              </div>
              {reqCreatedId ? (
                <Alert kind="success">
                  Purchase / collection request sent! <Link to={`/requests?id=${reqCreatedId}`}>Track status →</Link>
                </Alert>
              ) : listing.status !== "active" ? (
                <p className="muted small">This listing is currently {listing.status} and not accepting new requests.</p>
              ) : (
                <>
                  <p className="muted small">
                    {myPartner?.verification_status === "verified"
                      ? `Requesting as verified partner (${myPartner.organization_name}).`
                      : "Send a purchase & collection request directly to the seller with your offered price and pickup window."}
                  </p>
                  <button type="button" className="btn btn-primary btn-block" onClick={() => setReqOpen(true)}>
                    <Icon name="truck" size={17} /> Send Purchase / Collection Request
                  </button>
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border, #e5e7eb)" }}>
                    <strong className="small" style={{ display: "block", marginBottom: 6 }}>
                      Contact Seller Directly
                    </strong>
                    <PhoneActions
                      phone={listing.owner_phone}
                      label="Call Seller"
                      whatsappText={`Hi ${sellerLabel ?? "there"}, I saw your Waste2Wealth listing for ${listing.material_name} (${listing.quantity} ${listing.unit}) in ${listing.location}.`}
                      emptyText="Seller has not added a phone number yet — send a purchase request above."
                    />
                  </div>
                </>
              )}
              {reported && <p className="muted small">Thanks — this listing has been flagged for admin review.</p>}
            </div>
          )}
        </div>
      </div>

      {owner && (
        <section className="card panel">
          <div className="panel-head">
            <h2><Icon name="sparkles" size={18} /> AI Reuse &amp; Valorization Advisor</h2>
            <button type="button" className="btn btn-soft btn-sm" disabled={aiBusy} onClick={generateAdvice}>
              {aiBusy ? "Generating…" : latestRec ? "Regenerate Advice" : "Generate AI Advice"}
            </button>
          </div>
          {latestRec ? (
            <div className="ai-advice">
              <div className="card-row">
                <strong>{latestRec.recommendation_type}</strong>
                {latestRec.confidence_score && <span className="pill pill-verified">{latestRec.confidence_score}% confidence</span>}
                {latestRec.ai_details?.provider && latestRec.ai_details.provider !== "knowledge_fallback" && (
                  <span className="tag">AI Generated</span>
                )}
              </div>
              <p>{latestRec.recommendation_text}</p>
              {latestRec.ai_details?.applications && latestRec.ai_details.applications.length > 0 && (
                <div className="ai-grid">
                  {latestRec.ai_details.applications.map((a) => (
                    <div key={a.title} className="ai-card">
                      <strong>{a.title}</strong>
                      <p className="muted small">{a.description}</p>
                    </div>
                  ))}
                </div>
              )}
              {latestRec.ai_details?.preparation_tips && latestRec.ai_details.preparation_tips.length > 0 && (
                <div>
                  <strong className="small">Preparation tips:</strong>
                  <ul className="ai-tips">
                    {latestRec.ai_details.preparation_tips.map((t) => <li key={t} className="small muted">{t}</li>)}
                  </ul>
                </div>
              )}
              {latestRec.sources.length > 0 && (
                <div className="tag-row">
                  {latestRec.sources.map((s) => (
                    <span key={s.source_id} className="tag">{s.title}</span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="muted small">
              Get tailored reuse pathways, preparation tips, and value-recovery options for {listing.material_name}.
            </p>
          )}
        </section>
      )}

      {owner && listing.status === "active" && (
        <section className="card panel">
          <div className="panel-head">
            <h2><Icon name="handshake" size={18} /> Matched Nearby Recycling Industries</h2>
            <div className="actions">
              <button type="button" className="btn btn-outline btn-sm" disabled={matchBusy} onClick={refreshMatches}>
                {matchBusy ? "Refreshing…" : "Refresh matches"}
              </button>
              <Link to="/partners" className="link-more">Explore nearby <Icon name="arrowRight" size={15} /></Link>
            </div>
          </div>
          {matches.length === 0 ? (
            <p className="muted small">No nearby industries matched yet. Try refreshing matches or adding a local industry in Partners.</p>
          ) : (
            <div className="match-mini">
              {matches.slice(0, 6).map((m) => {
                const isExternalIndustry = Boolean(m.source && m.source !== "platform_partner");
                const inner = (
                  <>
                    <span className="score-ring sm" style={{ ["--p" as string]: Number(m.match_score) }}>
                      <span>{Math.round(Number(m.match_score))}%</span>
                    </span>
                    <span>
                      <strong>{m.partner?.organization_name ?? "Recycling Industry"}</strong>
                      <span className="muted small">
                        {m.partner?.city}{m.distance_km != null ? ` (${m.distance_km} km)` : ""} — {m.match_reason}
                      </span>
                    </span>
                  </>
                );
                if (isExternalIndustry && m.partner?.map_url) {
                  return (
                    <a key={m.partner_id} href={m.partner.map_url} target="_blank" rel="noreferrer" className="match-mini-item">
                      {inner}
                    </a>
                  );
                }
                return (
                  <Link key={m.partner_id} to={`/partners/${m.partner_id}`} className="match-mini-item">
                    {inner}
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}

      <Modal open={reqOpen} onClose={() => setReqOpen(false)} title={`Request pickup: ${listing.material_name}`}>
        <form className="form" onSubmit={submitRequest}>
          <ErrorMessage error={actionError} />
          <div className="field-row">
            <label className="field">
              <span>Requested quantity ({listing.unit}) *</span>
              <input
                required
                type="number"
                min="0.01"
                max={listing.quantity}
                step="0.01"
                autoFocus
                value={reqQty}
                onChange={(e) => setReqQty(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Offered total price (₹, optional)</span>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="Optional offer"
                value={reqPrice}
                onChange={(e) => setReqPrice(e.target.value)}
              />
            </label>
          </div>
          <label className="field">
            <span>Pickup location *</span>
            <div className="input-group-geo">
              <input required minLength={2} maxLength={300} value={reqLocation} onChange={(e) => setReqLocation(e.target.value)} />
              <LiveLocationButton
                onLocated={(res) => setReqLocation(res.label)}
                onError={(msg) => setActionError(msg)}
              />
            </div>
          </label>
          <div className="field-row">
            <label className="field">
              <span>Your phone number *</span>
              <input
                required
                type="tel"
                maxLength={20}
                placeholder="e.g. 9876543210"
                value={reqPhone}
                onChange={(e) => setReqPhone(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Proposed collection date &amp; time (optional)</span>
              <input type="datetime-local" value={reqDate} onChange={(e) => setReqDate(e.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>Message to seller (optional)</span>
            <textarea
              rows={3}
              maxLength={1000}
              placeholder="Transport details, packaging requirements, or preferred slot…"
              value={reqMessage}
              onChange={(e) => setReqMessage(e.target.value)}
            />
          </label>
          <div className="actions right-end">
            <button type="button" className="btn btn-ghost" onClick={() => setReqOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Sending…" : "Send Request"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title="Report this listing">
        <form
          className="form"
          onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            setBusy(true);
            setActionError(null);
            try {
              await api.reportListing(listing.listing_id, reportReason, reportDetails.trim() || undefined);
              setReported(true);
              setReportOpen(false);
              setNotice("Listing reported to administrators.");
            } catch (err) {
              setActionError(err);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field">
            <span>Reason *</span>
            <select value={reportReason} onChange={(e) => setReportReason(e.target.value)}>
              <option value="Misleading material or quantity">Misleading material or quantity</option>
              <option value="Prohibited or hazardous waste">Prohibited or hazardous waste</option>
              <option value="Spam or duplicate listing">Spam or duplicate listing</option>
              <option value="Suspicious pricing or scam">Suspicious pricing or scam</option>
            </select>
          </label>
          <label className="field">
            <span>Details (optional)</span>
            <textarea rows={3} maxLength={1000} placeholder="Share any helpful context for moderators…" value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} />
          </label>
          <div className="actions right-end">
            <button type="button" className="btn btn-ghost" autoFocus onClick={() => setReportOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-danger" disabled={busy}>{busy ? "Submitting…" : "Submit Report"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
