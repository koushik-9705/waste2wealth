import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../auth/AuthProvider";
import type { Listing, MatchResult, PartnerListingMatch, Recommendation } from "../lib/types";
import { formatPrice, formatQuantity } from "../lib/format";
import { Icon } from "../components/Icon";
import { EmptyState, ErrorMessage } from "../components/ui";
import { PageHeader } from "../components/widgets";

export function MatchesPage() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<"listings" | "partner">(profile?.account_type === "partner" ? "partner" : "listings");
  const [listingMatches, setListingMatches] = useState<MatchResult[]>([]);
  const [partnerMatches, setPartnerMatches] = useState<PartnerListingMatch[]>([]);
  const [myListings, setMyListings] = useState<Listing[]>([]);
  const [selectedListingId, setSelectedListingId] = useState("");
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (profile?.account_type === "partner") setTab("partner");
  }, [profile?.account_type]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    if (tab === "listings") {
      Promise.all([
        api.getMyListingMatches(),
        api.myListings({ status: "active", page_size: 20 }),
      ])
        .then(([matchesRes, listingsRes]) => {
          if (cancelled) return;
          setListingMatches(matchesRes);
          setMyListings(listingsRes.items);
          if (listingsRes.items.length > 0 && !selectedListingId) {
            const firstId = listingsRes.items[0].listing_id;
            setSelectedListingId(firstId);
            api.getRecommendations(firstId).then((r) => !cancelled && setRecs(r)).catch(() => {});
          }
        })
        .catch((e) => !cancelled && setError(e))
        .finally(() => !cancelled && setLoading(false));
    } else {
      api.getMyPartnerMatches()
        .then((d) => !cancelled && setPartnerMatches(d))
        .catch((e) => !cancelled && setError(e))
        .finally(() => !cancelled && setLoading(false));
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const onSelectListing = (id: string) => {
    setSelectedListingId(id);
    if (id) api.getRecommendations(id).then(setRecs).catch(() => setRecs([]));
  };

  const generateAdvice = async () => {
    if (!selectedListingId) return;
    setAiBusy(true);
    setError(null);
    try {
      const created = await api.generateRecommendation(selectedListingId);
      setRecs((prev) => [created, ...prev]);
    } catch (e) {
      setError(e);
    } finally {
      setAiBusy(false);
    }
  };

  const best = listingMatches[0];
  const latestRec = recs[0];

  return (
    <>
      <PageHeader
                title="AI Recommendations & Smart Matches"
        subtitle="Reuse & recycling pathways plus compatible nearby industries and buyers scored by distance, material, and quantity"
      />

      {profile?.account_type === "both" && (
        <div className="seg-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "listings"} className={tab === "listings" ? "active" : ""} onClick={() => setTab("listings")}>
            Buyers &amp; Reuse for My Listings
          </button>
          <button type="button" role="tab" aria-selected={tab === "partner"} className={tab === "partner" ? "active" : ""} onClick={() => setTab("partner")}>
            Listings Matched to Me
          </button>
        </div>
      )}

      <ErrorMessage error={error} />

      {loading ? (
        <div className="page-center muted">Loading AI insights and matches…</div>
      ) : tab === "listings" ? (
        <>
          {myListings.length > 0 && (
            <section className="card panel">
              <div className="panel-head">
                <h2><Icon name="sparkles" size={18} /> AI Waste Utilization &amp; Reuse Suggestions</h2>
                <div className="actions">
                  <select
                    aria-label="Select listing for AI suggestions"
                    value={selectedListingId}
                    onChange={(e) => onSelectListing(e.target.value)}
                    style={{ width: "auto" }}
                  >
                    {myListings.map((l) => (
                      <option key={l.listing_id} value={l.listing_id}>
                        {l.material_name} ({l.quantity} {l.unit})
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-primary btn-sm" disabled={aiBusy || !selectedListingId} onClick={generateAdvice}>
                    {aiBusy ? "Generating…" : latestRec ? "Regenerate Suggestions" : "Generate AI Suggestions"}
                  </button>
                </div>
              </div>
              {latestRec ? (
                <div className="ai-advice">
                  <div className="card-row">
                    <strong>{latestRec.recommendation_type}</strong>
                    {latestRec.confidence_score && <span className="pill pill-verified">{latestRec.confidence_score}% confidence</span>}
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
                </div>
              ) : (
                <p className="muted small">Click &ldquo;Generate AI Suggestions&rdquo; to get tailored reuse, preparation, and recycling pathways for this listing.</p>
              )}
            </section>
          )}

          {listingMatches.length === 0 ? (
            <EmptyState title="No buyer matches yet">
              <p className="muted">Create an active waste listing so we can recommend potential buyers and recyclers.</p>
              <Link to="/listings/new" className="btn btn-primary">Sell Waste</Link>
            </EmptyState>
          ) : (
            <>
              {best && best.partner && (
                <div className="smart-banner">
                  <Icon name="sparkles" size={22} />
                  <div>
                    <strong>Top Potential Buyer Match</strong>
                    <span>
                      {Math.round(Number(best.match_score))}% match with {best.partner.organization_name}
                      {best.distance_km != null ? ` (${best.distance_km} km away)` : ""} for your{" "}
                      {best.listing_material ?? "listing"}!
                    </span>
                  </div>
                  {best.source && best.source !== "platform_partner" && best.partner.map_url ? (
                    <a href={best.partner.map_url} target="_blank" rel="noreferrer" className="btn btn-light btn-sm">
                      View on Maps <Icon name="arrowRight" size={15} />
                    </a>
                  ) : (
                    <Link to={`/partners/${best.partner_id}`} className="btn btn-light btn-sm">
                      View Partner <Icon name="arrowRight" size={15} />
                    </Link>
                  )}
                </div>
              )}

              <div className="match-list">
                {listingMatches.map((m) => {
                  const isExternalIndustry = Boolean(m.source && m.source !== "platform_partner");
                  return (
                  <article key={`${m.listing_id}-${m.partner_id}`} className="card match-card">
                    <span className="match-logo"><Icon name="recycle" size={34} /></span>
                    <div className="match-info">
                      <h3>
                        {m.partner?.organization_name ?? "Recycling Industry"}
                        {m.source === "community_added" ? (
                          <span className="tag">Local Added</span>
                        ) : m.source === "web_directory" ? (
                          <span className="verified"><Icon name="shield" size={14} /> Nearby Industry</span>
                        ) : m.partner?.verification_status === "verified" ? (
                          <span className="verified"><Icon name="shield" size={14} /> Verified</span>
                        ) : null}
                      </h3>
                      <p className="muted small">
                        For your listing: <strong>{m.listing_material}</strong> ({m.listing_quantity} {m.listing_unit})
                      </p>
                      <p className="small">
                        <Icon name="pin" size={14} /> {m.partner?.city}{m.partner?.state ? `, ${m.partner.state}` : ""}
                        {m.distance_km != null && <strong style={{ marginLeft: 6 }}>· {m.distance_km} km away</strong>}
                      </p>
                      <div className="tag-row">
                        {m.partner?.materials.slice(0, 4).map((t) => <span key={t} className="tag">{t}</span>)}
                      </div>
                      <p className="match-reason"><Icon name="sparkles" size={14} /> {m.match_reason}</p>
                    </div>
                    <div className="match-side">
                      <span className="score-ring" style={{ ["--p" as string]: Number(m.match_score) }}>
                        <span>{Math.round(Number(m.match_score))}%<small>Match</small></span>
                      </span>
                      <div className="match-actions">
                        {isExternalIndustry ? (
                          <>
                            {m.partner?.map_url && (
                              <a href={m.partner.map_url} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                                Map ↗
                              </a>
                            )}
                            {m.partner?.website && (
                              <a href={m.partner.website} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                                Website ↗
                              </a>
                            )}
                          </>
                        ) : (
                          <Link to={`/partners/${m.partner_id}`} className="btn btn-outline btn-sm">View Partner</Link>
                        )}
                        <Link to={`/listings/${m.listing_id}`} className="btn btn-primary btn-sm">View Listing</Link>
                      </div>
                    </div>
                  </article>
                  );
                })}
              </div>
            </>
          )}
        </>
      ) : partnerMatches.length === 0 ? (
        <EmptyState title="No matching listings for your profile">
          <p className="muted">Add accepted materials in your Partner Workspace to discover matching listings.</p>
          <Link to="/partners" className="btn btn-primary">Manage Partner Materials</Link>
        </EmptyState>
      ) : (
        <div className="match-list">
          {partnerMatches.map((m) => (
            <article key={m.listing_id} className="card match-card">
              <span className="match-logo"><Icon name={m.waste_category === "agricultural" ? "leaf" : "box"} size={34} /></span>
              <div className="match-info">
                <h3>{m.material_name}</h3>
                <p className="muted small">{formatQuantity(m.quantity, m.unit)} · {m.material_condition} · {formatPrice(m.expected_price)}</p>
                <p className="small"><Icon name="pin" size={14} /> {m.location}</p>
                <p className="match-reason"><Icon name="sparkles" size={14} /> {m.match_reason}</p>
              </div>
              <div className="match-side">
                <span className="score-ring" style={{ ["--p" as string]: m.match_score }}>
                  <span>{m.match_score}%<small>Match</small></span>
                </span>
                <div className="match-actions">
                  <Link to={`/listings/${m.listing_id}`} className="btn btn-primary btn-sm">Buy / Request</Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
