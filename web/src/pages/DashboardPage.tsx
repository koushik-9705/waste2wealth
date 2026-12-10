import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { canCreateListings, useAuth } from "../auth/AuthProvider";
import { api } from "../lib/api";
import type { AppNotification, CollectionRequest, Listing, UserAnalytics } from "../lib/types";
import { formatDate, formatQuantity } from "../lib/format";
import { Icon } from "../components/Icon";
import { LineChart, StatCard } from "../components/widgets";
import { StatusBadge } from "../components/ui";

export function DashboardPage() {
  const { profile } = useAuth();
  const [mine, setMine] = useState<{ total: number; items: Listing[] } | null>(null);
  const [reqs, setReqs] = useState<CollectionRequest[]>([]);
  const [notifs, setNotifs] = useState<AppNotification[]>([]);
  const [stats, setStats] = useState<UserAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.myListings({ page_size: 4 }).then((d) => setMine({ total: d.total, items: d.items })).catch(() => setMine(null)),
      api.listRequests({ page_size: 4 }).then((d) => setReqs(d.items)).catch(() => setReqs([])),
      api.getNotifications().then(setNotifs).catch(() => setNotifs([])),
      api.getMyAnalytics().then(setStats).catch(() => setStats(null)),
    ]).finally(() => setLoading(false));
  }, []);

  const first = (profile?.full_name ?? "there").split(" ")[0];
  const val = (v: string | number) => (loading && !stats ? "…" : String(v));
  const cards = [
    { key: "listings", label: "Active Listings", value: val(stats?.active_listings ?? mine?.total ?? 0), icon: "leaf" as const },
    { key: "purchases", label: "My Purchases", value: val(stats?.purchases_total ?? 0), icon: "box" as const },
    { key: "sales", label: "My Sales", value: val(stats?.sales_total ?? 0), icon: "handshake" as const },
    { key: "requests", label: "Collection Requests", value: val(stats?.requests_total ?? reqs.length), icon: "truck" as const },
  ];

  const labels = stats?.monthly.map((m) => m.label) ?? ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
  const listSeries = stats?.monthly.map((m) => m.listings) ?? [0, 0, 0, 0, 0, 0];
  const reqSeries = stats?.monthly.map((m) => m.requests) ?? [0, 0, 0, 0, 0, 0];

  return (
    <div className="dash">
      <div className="dash-top">
        <div className="welcome">
          <h1>Welcome Back, {first}!</h1>
          <p className="muted">Buy, sell, reuse, and recycle agricultural and electronic waste from one place <Icon name="leaf" size={16} className="leaf-ic" /></p>
        </div>
      </div>

      <section className="action-split" aria-label="Primary actions">
        <Link to="/listings" className="card action-hero action-buy">
          <span className="stat-icon"><Icon name="box" size={24} /></span>
          <div>
            <strong>Buy Waste</strong>
            <span className="muted small">Browse agricultural &amp; e-waste listings, filter by price/quantity, and send purchase requests.</span>
          </div>
          <Icon name="arrowRight" size={18} />
        </Link>
        {canCreateListings(profile) && (
          <Link to="/listings/new" className="card action-hero action-sell">
            <span className="stat-icon"><Icon name="plus" size={24} /></span>
            <div>
              <strong>Sell Waste</strong>
              <span className="muted small">List your agricultural residue or e-waste, upload photos, and get AI reuse &amp; buyer matches.</span>
            </div>
            <Icon name="arrowRight" size={18} />
          </Link>
        )}
      </section>

      <div className="dash-grid">
        <div className="dash-main">
          <div className="stat-grid">
            {cards.map((s) => <StatCard key={s.key} label={s.label} value={s.value} icon={s.icon} />)}
          </div>
          <section className="card panel">
            <div className="panel-head">
              <h2>Your Activity Overview (Last 6 Months)</h2>
            </div>
            <LineChart
              labels={labels}
              series={[
                { name: "Listings", values: listSeries, color: "#1f7a4d" },
                { name: "Requests", values: reqSeries, color: "#7cc242" },
              ]}
            />
          </section>
        </div>

        <aside className="impact-card">
          <h2>Your Impact</h2>
          <span>Verified &amp; Completed</span>
          <svg viewBox="0 0 160 160" className="impact-globe" aria-hidden="true">
            <circle cx="80" cy="80" r="60" fill="#3aa0d8" />
            <path d="M45 50c18-8 30 4 28 18s14 12 10 26-22 8-24 22c-12-8-24-36-14-66zM96 32c12 4 22 14 26 26-10 2-16-6-24-4s-10-14-2-22zM104 96c10-6 22-2 20 10-4 14-20 20-26 16 2-8-2-20 6-26z" fill="#7cc242" />
            <path d="M120 40c0-14 10-24 26-26-2 16-12 26-26 26z" fill="#2e9e4f" />
            <path d="M28 120c-2-12 6-22 20-24 0 14-8 24-20 24z" fill="#a5d86b" />
          </svg>
          <strong className="impact-value">{stats?.waste_recycled_kg ?? 0} kg</strong>
          <span>Waste Recycled</span>
          <span className="impact-co2"><Icon name="globe" size={14} /> {stats?.co2_saved_kg ?? 0} kg CO₂ Saved</span>
        </aside>
      </div>

      <div className="two-col">
        <section className="card panel">
          <div className="panel-head">
            <h2>My active listings</h2>
            <Link to="/my-listings" className="link-more">View all <Icon name="arrowRight" size={15} /></Link>
          </div>
          {mine && mine.items.length > 0 ? (
            <ul className="row-list">
              {mine.items.map((l) => (
                <li key={l.listing_id}>
                  <Link to={`/listings/${l.listing_id}`}>
                    <span className="row-icon"><Icon name={l.waste_category === "agricultural" ? "leaf" : "box"} size={18} /></span>
                    <span className="row-main">
                      <strong>{l.material_name}</strong>
                      <span className="muted small">{formatQuantity(l.quantity, l.unit)} · {l.location}</span>
                    </span>
                    <StatusBadge status={l.status} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-mini">
              <p className="muted">You haven't listed anything yet.</p>
              {canCreateListings(profile) && (
                <Link to="/listings/new" className="btn btn-primary btn-sm"><Icon name="plus" size={16} /> Sell Waste</Link>
              )}
            </div>
          )}
        </section>

        <section className="card panel">
          <div className="panel-head">
            <h2>Purchases, sales &amp; collection requests</h2>
            <Link to="/requests" className="link-more">Manage all <Icon name="arrowRight" size={15} /></Link>
          </div>
          {reqs.length > 0 ? (
            <ul className="row-list">
              {reqs.map((r) => (
                <li key={r.request_id}>
                  <Link to={`/requests?id=${r.request_id}`}>
                    <span className="row-icon"><Icon name="truck" size={18} /></span>
                    <span className="row-main">
                      <strong>{r.material_name ?? "Waste listing"} · {r.requested_quantity} {r.unit ?? ""}</strong>
                      <span className="muted small">
                        {r.role_in_request === "owner" ? "Sale" : "Purchase"} · {r.partner_name ?? r.collection_location}
                      </span>
                    </span>
                    <span className={`pill pill-${r.request_status}`}>{r.request_status}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-mini">
              <p className="muted">No purchase or collection requests yet.</p>
              <Link to="/listings" className="btn btn-outline btn-sm">Buy Waste</Link>
            </div>
          )}
        </section>
      </div>

      <section className="card panel">
        <div className="panel-head">
          <h2><Icon name="bell" size={18} /> Recent activity &amp; notifications</h2>
          <Link to="/matches" className="link-more">AI Matches <Icon name="arrowRight" size={15} /></Link>
        </div>
        {notifs.length === 0 ? (
          <p className="muted small">No recent activity updates yet. Listing updates, purchase offers, and verification alerts appear here.</p>
        ) : (
          <ul className="row-list">
            {notifs.slice(0, 5).map((n) => (
              <li key={n.id}>
                <Link to={n.link}>
                  <span className="row-icon"><Icon name={n.kind === "verification" ? "shield" : "truck"} size={17} /></span>
                  <span className="row-main">
                    <strong>{n.title}</strong>
                    <span className="muted small">{n.detail}</span>
                  </span>
                  <span className="muted small">{formatDate(n.created_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
