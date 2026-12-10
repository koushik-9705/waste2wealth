import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { UserAnalytics } from "../lib/types";
import { ErrorMessage } from "../components/ui";
import { BarChart, PageHeader, StatCard } from "../components/widgets";

export function AnalyticsPage() {
  const [data, setData] = useState<UserAnalytics | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api.getMyAnalytics().then(setData).catch(setError);
  }, []);

  if (error) return <ErrorMessage error={error} />;
  if (!data) return <div className="page-center muted">Loading analytics…</div>;

  const total = data.by_material.reduce((s, m) => s + m.value, 0) || 1;
  const colors = ["#1f7a4d", "#7cc242", "#2e9e4f", "#a5d86b", "#3aa0d8"];

  return (
    <>
      <PageHeader title="Analytics" subtitle="Your real-time recycling volume and environmental impact" />
      <div className="stat-grid">
        <StatCard label="My Listings" value={String(data.my_listings_total)} icon="leaf" />
        <StatCard label="Completed Pickups" value={String(data.completed_requests)} icon="handshake" />
        <StatCard label="Waste Recycled" value={`${data.waste_recycled_kg} kg`} icon="recycle" />
        <StatCard label="CO₂ Saved" value={`${data.co2_saved_kg} kg`} icon="globe" />
      </div>
      <div className="two-col wide-left">
        <section className="card panel">
          <div className="panel-head"><h2>Waste recycled per month (kg)</h2></div>
          <BarChart
            labels={data.monthly.map((m) => m.label)}
            series={[{ name: "Recycled (kg)", values: data.monthly.map((m) => m.recycled_kg), color: "#2e9e4f" }]}
          />
        </section>
        <section className="card panel">
          <div className="panel-head"><h2>Material mix</h2></div>
          {data.by_material.length === 0 ? (
            <p className="muted small">Create listings or complete pickups to see your material breakdown.</p>
          ) : (
            <ul className="share-list">
              {data.by_material.map((m, i) => (
                <li key={m.label}>
                  <span>{m.label}</span>
                  <span className="share-bar"><i style={{ width: `${(m.value / total) * 100}%`, background: colors[i % colors.length] }} /></span>
                  <strong>{Math.round((m.value / total) * 100)}%</strong>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
