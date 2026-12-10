import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { api } from "../lib/api";
import type { PublicStats } from "../lib/types";
import { Icon } from "../components/Icon";
import { isPreview } from "../lib/preview";

const STEPS = [
  { n: 1, title: "List Your Material", text: "Post quantity, condition, photos, and expected price in under 2 minutes." },
  { n: 2, title: "Smart Matching & AI", text: "Match with compatible recyclers and get AI reuse & prep insights." },
  { n: 3, title: "Schedule Pickup", text: "Verify partner offers, lock a pickup slot, and exchange contacts safely." },
  { n: 4, title: "Track Impact", text: "Confirm collection completion and measure kg diverted & CO₂ saved." },
];

const AUDIENCE = [
  {
    name: "Farmers & FPOs",
    text: "Monetize paddy straw, rice husk, coconut coir, and sugarcane bagasse instead of burning residue.",
    icon: "leaf" as const,
  },
  {
    name: "E-Waste Generators",
    text: "Route discarded laptops, mobile phones, circuit boards, and printers to authorized dismantlers.",
    icon: "box" as const,
  },
  {
    name: "Recyclers & Processors",
    text: "Discover steady feedstock nearby, submit verification documents, and manage collection requests.",
    icon: "handshake" as const,
  },
];

const PLATFORM_PILLARS = [
  {
    title: "AI Reuse & Valorization Advisor",
    text: "Instant preparation tips and high-value reuse pathways powered by domain knowledge and LLMs.",
    icon: "sparkles" as const,
  },
  {
    title: "Deterministic Geo-Material Matching",
    text: "Scores partners across material compatibility, normalized quantity ranges, location, and verification.",
    icon: "analytics" as const,
  },
  {
    title: "Verified Chain of Custody",
    text: "Admin-verified recycling partners, private document storage, and full status history on every pickup.",
    icon: "shield" as const,
  },
];

export function HomePage() {
  const { session, loading } = useAuth();
  const [stats, setStats] = useState<PublicStats | null>(null);

  useEffect(() => {
    api.getPublicStats().then(setStats).catch(() => {});
  }, []);

  if (loading) return <div className="page-center muted">Loading…</div>;
  if (session && !isPreview) return <Navigate to="/dashboard" replace />;

  const strip = [
    {
      value: stats && stats.active_listings > 0 ? `${stats.active_listings}` : "Live",
      label: "Active Listings",
      icon: "leaf" as const,
    },
    {
      value: stats && stats.recycled_kg > 0 ? `${stats.recycled_kg} kg` : "Agri + E-Waste",
      label: stats && stats.recycled_kg > 0 ? "Waste Recycled" : "Supported Streams",
      icon: "recycle" as const,
    },
    {
      value: stats && stats.verified_partners > 0 ? `${stats.verified_partners}` : "Verified",
      label: stats && stats.verified_partners > 0 ? "Verified Partners" : "Partner Onboarding",
      icon: "handshake" as const,
    },
    {
      value: stats && stats.cities_covered > 0 ? `${stats.cities_covered}` : "Pan-India",
      label: "Cities Active",
      icon: "globe" as const,
    },
  ];

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="hero-pill">
            <Icon name="sparkles" size={14} /> AI-Assisted Circular Economy Marketplace
          </span>
          <h1>Turn Waste<br /><span>Into Wealth</span></h1>
          <p className="hero-tag">Connect. Recycle. Grow a Greener Tomorrow.</p>
          <p className="hero-lead">
            The B2B &amp; farm-to-recycler platform helping agricultural producers and organizations turn residue and
            e-waste into verified revenue.
          </p>
          <div className="hero-actions">
            <Link to="/signup" className="btn btn-primary btn-lg">
              Start Trading Free <Icon name="arrowRight" size={18} />
            </Link>
            <a href="#how" className="btn btn-outline btn-lg">
              <Icon name="play" size={18} /> See How It Works
            </a>
          </div>
          <div className="hero-trust muted small">
            <span><Icon name="shield" size={14} /> Admin-verified recyclers</span>
            <span><Icon name="check" size={14} /> Free to list</span>
            <span><Icon name="truck" size={14} /> End-to-end pickup tracking</span>
          </div>
        </div>
        <HeroArt />
      </section>

      <section className="stats-strip" aria-label="Platform metrics">
        {strip.map((s) => (
          <div key={s.label} className="strip-item">
            <Icon name={s.icon} size={30} />
            <div><strong>{s.value}</strong><span>{s.label}</span></div>
          </div>
        ))}
      </section>

      <section className="how" id="how">
        <h2>How Waste2Wealth Works</h2>
        <p className="muted">Four structured steps from listing to verified recovery</p>
        <div className="how-steps">
          {STEPS.map((s, i) => (
            <div key={s.n} className="how-step">
              <span className="how-num">{s.n}</span>
              <strong>{s.title}</strong>
              <span className="muted small">{s.text}</span>
              {i < STEPS.length - 1 && <Icon name="arrowRight" size={18} className="how-arrow" />}
            </div>
          ))}
        </div>
      </section>

      <section className="landing-section" id="platform">
        <h2>Built for Real Circular Operations</h2>
        <div className="cat-grid">
          {PLATFORM_PILLARS.map((p) => (
            <div key={p.title} className="card cat-card">
              <span className="stat-icon"><Icon name={p.icon} size={24} /></span>
              <strong>{p.title}</strong>
              <p className="muted small">{p.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="landing-section" id="marketplace">
        <h2>Who Uses Waste2Wealth</h2>
        <div className="cat-grid">
          {AUDIENCE.map((c) => (
            <div key={c.name} className="card cat-card">
              <span className="stat-icon"><Icon name={c.icon} size={24} /></span>
              <strong>{c.name}</strong>
              <p className="muted small">{c.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="landing-section" id="partners">
        <h2>Verified Recycling Network</h2>
        {(stats?.featured_partners ?? []).length > 0 ? (
          <div className="cat-grid">
            {stats!.featured_partners.slice(0, 3).map((p) => (
              <div key={p.partner_id} className="card cat-card">
                <strong>{p.organization_name} <Icon name="shield" size={16} className="verified-ic" /></strong>
                <p className="muted small">{p.description || p.partner_type.replace("_", " ")}</p>
                <span className="small"><Icon name="pin" size={14} /> {p.city}, {p.state}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="card panel partner-cta-card">
            <div>
              <h3>Are you a recycler, refurbisher, or biomass processor?</h3>
              <p className="muted small">
                Create an account and complete partner onboarding in minutes to receive smart listing matches and
                submit pickup requests.
              </p>
            </div>
            <Link to="/signup" className="btn btn-outline">Join as a Partner</Link>
          </div>
        )}
        <div className="cta-band">
          <div>
            <h3>Ready to turn agricultural &amp; e-waste into value?</h3>
            <p>Create your free account and publish your first listing or partner profile today.</p>
          </div>
          <Link to="/signup" className="btn btn-light btn-lg">Get Started</Link>
        </div>
      </section>
    </>
  );
}

/** Hero illustration: recycling ring around a sapling held in hands, over green fields. */
function HeroArt() {
  return (
    <div className="hero-art" aria-hidden="true">
      <svg viewBox="0 0 420 340">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f2fbf4" /><stop offset="1" stopColor="#dff2e3" /></linearGradient>
          <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7cc242" /><stop offset="1" stopColor="#1f7a4d" /></linearGradient>
        </defs>
        <rect width="420" height="340" rx="24" fill="url(#sky)" />
        <path d="M0 250 Q110 205 210 235 T420 215 V340 H0Z" fill="#b9e09a" />
        <path d="M0 285 Q140 245 260 275 T420 265 V340 H0Z" fill="#7cc242" />
        <path d="M0 315 Q160 290 300 310 T420 305 V340 H0Z" fill="#4fa34a" />
        <g fill="none" stroke="url(#ring)" strokeWidth="22" strokeLinecap="round">
          <path d="M150 95 A95 95 0 0 1 300 110" />
          <path d="M318 150 A95 95 0 0 1 250 255" />
          <path d="M190 258 A95 95 0 0 1 122 140" />
        </g>
        <g fill="#1f7a4d">
          <path d="M300 92 l22 22 -30 8z" /><path d="M262 270 l-30 4 12-28z" /><path d="M112 150 l-6-30 26 16z" />
        </g>
        <ellipse cx="215" cy="230" rx="62" ry="16" fill="#6b4a2b" />
        <path d="M150 238c20 22 110 22 130 0l14 30c-40 26-118 26-158 0z" fill="#e7b98f" />
        <path d="M215 228v-58" stroke="#2e9e4f" strokeWidth="6" strokeLinecap="round" />
        <path d="M215 190c-30-2-46-20-46-44 26 0 44 16 46 44z" fill="#7cc242" />
        <path d="M215 175c26-4 42-24 40-50-28 2-42 22-40 50z" fill="#2e9e4f" />
        <path d="M342 60c0-14 10-24 26-26-2 16-12 26-26 26z" fill="#7cc242" />
        <path d="M60 80c2-12 12-20 26-20-2 14-12 22-26 20z" fill="#2e9e4f" />
      </svg>
    </div>
  );
}
