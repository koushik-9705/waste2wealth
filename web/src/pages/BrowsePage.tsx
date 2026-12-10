import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import type { Listing, Page, SortBy, WasteCategory } from "../lib/types";
import { ListingCard } from "../components/ListingCard";
import { EmptyState, ErrorMessage, Pagination } from "../components/ui";
import { Icon } from "../components/Icon";
import { LiveLocationButton } from "../components/LiveLocationButton";

const SORTS: { value: SortBy; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "quantity_desc", label: "Largest quantity" },
  { value: "quantity_asc", label: "Smallest quantity" },
  { value: "price_asc", label: "Lowest price" },
  { value: "price_desc", label: "Highest price" },
];

const CHIPS: { label: string; category?: WasteCategory; material?: string }[] = [
  { label: "All" },
  { label: "Agricultural", category: "agricultural" },
  { label: "E-waste", category: "electronic" },
  { label: "Paddy Straw", material: "paddy straw" },
  { label: "Rice Husk", material: "rice husk" },
  { label: "Laptops", material: "laptop" },
  { label: "Circuit Boards", material: "circuit board" },
];

export function BrowsePage() {
  const [params, setParams] = useSearchParams();
  const category = (params.get("category") ?? "") as WasteCategory | "";
  const material = params.get("material") ?? "";
  const location = params.get("location") ?? "";
  const minQty = params.get("min_quantity") ?? "";
  const maxQty = params.get("max_quantity") ?? "";
  const minPrice = params.get("min_price") ?? "";
  const maxPrice = params.get("max_price") ?? "";
  const excludeMine = params.get("exclude_mine") === "1";
  const sortBy = (params.get("sort_by") ?? "newest") as SortBy;
  const page = Number(params.get("page") ?? 1) || 1;

  const [data, setData] = useState<Page<Listing> | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [showFilters, setShowFilters] = useState(
    Boolean(location || minQty || maxQty || minPrice || maxPrice || excludeMine),
  );
  const [locationInput, setLocationInput] = useState(location);
  const [minQtyInput, setMinQtyInput] = useState(minQty);
  const [maxQtyInput, setMaxQtyInput] = useState(maxQty);
  const [minPriceInput, setMinPriceInput] = useState(minPrice);
  const [maxPriceInput, setMaxPriceInput] = useState(maxPrice);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .browseListings({
        category,
        material,
        location,
        min_quantity: minQty || undefined,
        max_quantity: maxQty || undefined,
        min_price: minPrice || undefined,
        max_price: maxPrice || undefined,
        exclude_mine: excludeMine,
        sort_by: sortBy,
        page,
        page_size: 12,
        status: "active",
      })
      .then((d) => !cancelled && (setData(d), setError(null)))
      .catch((e) => !cancelled && setError(e))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [category, material, location, minQty, maxQty, minPrice, maxPrice, excludeMine, sortBy, page]);

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
    if (!("page" in changes)) next.delete("page");
    setParams(next);
  };

  const activeChip = CHIPS.find((c) =>
    (c.category ?? "") === category && (c.material ?? "") === material.toLowerCase()) ?? null;

  return (
    <>
      <section className="browse-banner">
        <div>
          <h1>Waste Marketplace</h1>
          <p>Discover agricultural and electronic waste available from sellers</p>
        </div>
        <svg viewBox="0 0 260 120" aria-hidden="true" className="banner-art">
          <rect x="20" y="58" width="70" height="50" rx="4" fill="#c99a5b" /><rect x="20" y="58" width="70" height="12" fill="#b3864b" />
          <rect x="70" y="30" width="80" height="60" rx="4" fill="#d9ae72" /><rect x="70" y="30" width="80" height="14" fill="#c4975d" />
          <rect x="140" y="62" width="64" height="46" rx="4" fill="#bf8f52" /><rect x="140" y="62" width="64" height="11" fill="#a97c45" />
          <path d="M205 40c0-16 10-26 28-28-2 18-12 28-28 28z" fill="#7cc242" />
        </svg>
      </section>

      <div className="chip-bar">
        <div className="chips" role="toolbar" aria-label="Filter by type">
          {CHIPS.map((c) => (
            <button
              key={c.label}
              type="button"
              className={`chip-btn ${activeChip?.label === c.label ? "active" : ""}`}
              onClick={() => update({ category: c.category ?? "", material: c.material ?? "" })}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="actions">
          <LiveLocationButton
            label="Near my location"
            active={Boolean(location)}
            onLocated={(res) => {
              const city = res.city || res.label.split(",")[0].trim();
              setLocationInput(city);
              update({ location: city });
            }}
            onError={(msg) => setError(msg)}
          />
          <button
            type="button"
            className={`chip-btn ${excludeMine ? "active" : ""}`}
            onClick={() => update({ exclude_mine: excludeMine ? "" : "1" })}
          >
            Others&apos; listings only
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}>
            Filters <Icon name="chevronDown" size={15} />
          </button>
        </div>
      </div>

      {showFilters && (
        <form
          className="filter-panel card filter-grid-wide"
          onSubmit={(e) => {
            e.preventDefault();
            update({
              location: locationInput.trim(),
              min_quantity: minQtyInput.trim(),
              max_quantity: maxQtyInput.trim(),
              min_price: minPriceInput.trim(),
              max_price: maxPriceInput.trim(),
            });
          }}
        >
          <label className="field">
            <span>Location</span>
            <input placeholder="e.g. Ballari, Guntur" value={locationInput} onChange={(e) => setLocationInput(e.target.value)} />
          </label>
          <label className="field">
            <span>Min quantity</span>
            <input type="number" min="0" step="0.01" placeholder="e.g. 50" value={minQtyInput} onChange={(e) => setMinQtyInput(e.target.value)} />
          </label>
          <label className="field">
            <span>Max quantity</span>
            <input type="number" min="0" step="0.01" placeholder="e.g. 1000" value={maxQtyInput} onChange={(e) => setMaxQtyInput(e.target.value)} />
          </label>
          <label className="field">
            <span>Min price (₹)</span>
            <input type="number" min="0" step="1" placeholder="0" value={minPriceInput} onChange={(e) => setMinPriceInput(e.target.value)} />
          </label>
          <label className="field">
            <span>Max price (₹)</span>
            <input type="number" min="0" step="1" placeholder="10000" value={maxPriceInput} onChange={(e) => setMaxPriceInput(e.target.value)} />
          </label>
          <label className="field">
            <span>Sort by</span>
            <select value={sortBy} onChange={(e) => update({ sort_by: e.target.value })}>
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <div className="filter-actions">
            <button className="btn btn-primary btn-sm" type="submit">Apply filters</button>
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              onClick={() => {
                setLocationInput("");
                setMinQtyInput("");
                setMaxQtyInput("");
                setMinPriceInput("");
                setMaxPriceInput("");
                setParams({});
              }}
            >
              Clear all
            </button>
          </div>
        </form>
      )}

      {material && !activeChip && <p className="muted small">Showing results for “{material}”</p>}
      <ErrorMessage error={error} />
      {loading && !data ? (
        <div className="grid">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton-card" />)}</div>
      ) : data && data.items.length === 0 ? (
        <EmptyState title="No listings found">
          <p className="muted">Try adjusting your category, location, quantity, or price filters.</p>
        </EmptyState>
      ) : data ? (
        <>
          <p className="muted small">{data.total} listing{data.total === 1 ? "" : "s"}</p>
          <div className={`grid ${loading ? "is-loading" : ""}`}>
            {data.items.map((l) => <ListingCard key={l.listing_id} listing={l} />)}
          </div>
          <Pagination page={data.page} totalPages={data.total_pages} onChange={(p) => update({ page: String(p) })} />
        </>
      ) : null}
    </>
  );
}
