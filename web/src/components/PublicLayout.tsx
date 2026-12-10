import { useState, type FormEvent } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { BrandMark, Icon } from "./Icon";

/** Top navigation for the public pages (landing, login, signup). */
export function PublicLayout() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    setSearchOpen(false);
    navigate(session ? `/listings${q ? `?material=${encodeURIComponent(q)}` : ""}` : "/signup");
  };

  return (
    <div className="public">
      <header className="pub-nav">
        <Link to="/" className="brand">
          <BrandMark size={30} />
          <span>Waste2Wealth</span>
        </Link>

        <nav className={`pub-links ${mobileNavOpen ? "open" : ""}`} aria-label="Main">
          <NavLink to="/" end onClick={() => setMobileNavOpen(false)}>Home</NavLink>
          <a href="/#how" onClick={() => setMobileNavOpen(false)}>How It Works</a>
          <a href="/#platform" onClick={() => setMobileNavOpen(false)}>Platform</a>
          <a href="/#marketplace" onClick={() => setMobileNavOpen(false)}>Materials</a>
          <a href="/#partners" onClick={() => setMobileNavOpen(false)}>Partners</a>
        </nav>

        <div className="pub-actions">
          {searchOpen ? (
            <form className="pub-search-form" onSubmit={onSearch}>
              <input
                type="search"
                autoFocus
                placeholder="Search rice husk, laptops..."
                aria-label="Search waste materials"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button type="button" className="icon-btn" aria-label="Close search" onClick={() => setSearchOpen(false)}>
                <Icon name="x" size={16} />
              </button>
            </form>
          ) : (
            <button type="button" className="icon-btn" aria-label="Search marketplace" onClick={() => setSearchOpen(true)}>
              <Icon name="search" size={18} />
            </button>
          )}
          {session ? (
            <Link to="/dashboard" className="btn btn-primary btn-sm">Dashboard</Link>
          ) : (
            <>
              <Link to="/login" className="btn btn-outline btn-sm">Sign in</Link>
              <Link to="/signup" className="btn btn-primary btn-sm">Get Started</Link>
            </>
          )}
          <button
            type="button"
            className="icon-btn pub-menu-btn"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen((o) => !o)}
          >
            <Icon name={mobileNavOpen ? "x" : "dashboard"} size={18} />
          </button>
        </div>
      </header>
      <Outlet />
      <footer className="pub-footer">
        <div className="pub-footer-inner">
          <div>
            <div className="brand"><BrandMark size={24} /><span>Waste2Wealth</span></div>
            <p className="muted small" style={{ marginTop: ".35rem" }}>
              Connecting agricultural &amp; e-waste generators with verified recyclers across India.
            </p>
          </div>
          <div className="pub-footer-links small">
            <a href="/#how">How It Works</a>
            <a href="/#platform">AI &amp; Matching</a>
            <Link to="/login">Sign in</Link>
            <Link to="/signup">Register</Link>
          </div>
          <p className="muted small">© {new Date().getFullYear()} Waste2Wealth. Circular Economy Platform.</p>
        </div>
      </footer>
    </div>
  );
}
