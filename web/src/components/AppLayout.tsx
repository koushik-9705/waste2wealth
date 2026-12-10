import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { canCreateListings, useAuth } from "../auth/AuthProvider";
import { api } from "../lib/api";
import type { AppNotification } from "../lib/types";
import { formatDate } from "../lib/format";
import { BrandMark, Icon, type IconName } from "./Icon";

type NavItem = { to: string; label: string; icon: IconName; end?: boolean };

const USER_NAV: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { to: "/listings", label: "Marketplace", icon: "box", end: true },
  { to: "/my-listings", label: "My Listings", icon: "listings" },
  { to: "/requests", label: "Purchases & Sales", icon: "requests" },
  { to: "/matches", label: "Matches", icon: "matches" },
  { to: "/partners", label: "Partners", icon: "partners" },
  { to: "/analytics", label: "Analytics", icon: "analytics" },
  { to: "/profile", label: "Profile", icon: "profile" },
  { to: "/settings", label: "Settings", icon: "settings" },
];

const ADMIN_NAV: NavItem[] = [
  { to: "/admin", label: "Dashboard", icon: "dashboard", end: true },
  { to: "/admin/users", label: "Users", icon: "users" },
  { to: "/admin/listings", label: "Listings", icon: "listings" },
  { to: "/admin/flagged", label: "Reported", icon: "flag" },
  { to: "/admin/partners", label: "Partners", icon: "partners" },
  { to: "/admin/requests", label: "Requests", icon: "requests" },
  { to: "/admin/reports", label: "Reports", icon: "report" },
  { to: "/settings", label: "Settings", icon: "settings" },
];

/** Signed-in shell: green sidebar + top bar. */
export function AppLayout({ variant = "user" }: { variant?: "user" | "admin" }) {
  const { session, profile, signOut } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState<AppNotification[]>([]);
  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const nav = variant === "admin" ? ADMIN_NAV : USER_NAV;
  const name = profile?.full_name ?? session?.user.email ?? "You";
  const first = name.split(" ")[0];
  const showCreate = variant === "user" && canCreateListings(profile);

  useEffect(() => {
    api.getNotifications().then(setNotifs).catch(() => setNotifs([]));
  }, [profile?.user_id]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
      if (!notifRef.current?.contains(e.target as Node)) setNotifOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link to={variant === "admin" ? "/admin" : "/dashboard"} className="brand brand-light">
          <BrandMark size={30} />
          <span>Waste2Wealth</span>
        </Link>
        <nav className="side-nav" aria-label={variant === "admin" ? "Admin" : "App"}>
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}>
              <Icon name={n.icon} size={18} />
              <span>{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="side-promo">
          <strong>{variant === "admin" ? "Together for a Greener Planet" : "Go Green Together"}</strong>
          <Icon name="leaf" size={18} />
          <svg className="side-promo-art" viewBox="0 0 120 60" aria-hidden="true">
            <path d="M0 60 Q30 30 60 45 T120 35 V60Z" fill="rgba(255,255,255,.12)" />
            <path d="M80 50c0-12 8-20 22-22-2 14-10 22-22 22z" fill="rgba(124,194,66,.55)" />
          </svg>
        </div>
      </aside>

      <div className="shell-main">
        <header className="appbar">
          <label className="appbar-search">
            <Icon name="search" size={17} />
            <input
              placeholder="Search for waste materials..."
              aria-label="Search for waste materials"
              onKeyDown={(e) => {
                if (e.key === "Enter") navigate(`/listings?material=${encodeURIComponent((e.target as HTMLInputElement).value.trim())}`);
              }}
            />
          </label>
          <div className="appbar-right">
            {showCreate && (
              <Link to="/listings/new" className="btn btn-primary btn-sm"><Icon name="plus" size={16} /> New listing</Link>
            )}
            <div className="user-menu" ref={notifRef}>
              <button
                type="button"
                className="icon-btn"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen((o) => !o);
                  if (!notifOpen) api.getNotifications().then(setNotifs).catch(() => {});
                }}
              >
                <Icon name="bell" size={19} />
                {notifs.length > 0 && <span className="dot" />}
              </button>
              {notifOpen && (
                <div className="menu notif-menu" role="region" aria-label="Notifications">
                  <strong className="small notif-head">Recent Activity</strong>
                  {notifs.length === 0 ? (
                    <span className="muted small notif-empty">No recent notifications yet.</span>
                  ) : (
                    notifs.map((n) => (
                      <Link key={n.id} to={n.link} onClick={() => setNotifOpen(false)} className="notif-item">
                        <strong>{n.title}</strong>
                        <span className="muted small">{n.detail}</span>
                        <span className="muted small">{formatDate(n.created_at)}</span>
                      </Link>
                    ))
                  )}
                </div>
              )}
            </div>
            <div className="user-menu" ref={menuRef}>
              <button type="button" className="user-chip" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen}>
                <span className="avatar">{first.charAt(0).toUpperCase()}</span>
                <span>{first}</span>
                <Icon name="chevronDown" size={15} />
              </button>
              {menuOpen && (
                <div className="menu" role="menu">
                  <Link to="/profile" role="menuitem" onClick={() => setMenuOpen(false)}><Icon name="profile" size={16} /> Profile</Link>
                  {variant === "admin" && (
                    <Link to="/dashboard" role="menuitem" onClick={() => setMenuOpen(false)}><Icon name="dashboard" size={16} /> User dashboard</Link>
                  )}
                  <button type="button" role="menuitem" onClick={async () => { await signOut(); navigate("/login"); }}>
                    <Icon name="logout" size={16} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
