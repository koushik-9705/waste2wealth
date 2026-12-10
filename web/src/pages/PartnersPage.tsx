import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../auth/AuthProvider";
import type {
  NearbyIndustry,
  Partner,
  PartnerMaterialInput,
  PartnerType,
  PartnerVerification,
  Unit,
  WasteCategory,
} from "../lib/types";
import { Icon } from "../components/Icon";
import { Alert, EmptyState, ErrorMessage } from "../components/ui";
import { PageHeader } from "../components/widgets";
import { Modal } from "../components/Modal";
import { LiveLocationButton } from "../components/LiveLocationButton";

const PARTNER_TYPES: { value: PartnerType; label: string }[] = [
  { value: "recycler", label: "Recycler" },
  { value: "buyer", label: "Buyer" },
  { value: "processor", label: "Processor" },
  { value: "refurbisher", label: "Refurbisher" },
  { value: "collection_agency", label: "Collection Agency" },
];

export function PartnersPage() {
  const { profile, refreshProfile } = useAuth();
  const [q, setQ] = useState("");
  const [locQuery, setLocQuery] = useState("");
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [cat, setCat] = useState<WasteCategory | "">("");
  const [nearby, setNearby] = useState<NearbyIndustry[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [myPartner, setMyPartner] = useState<Partner | null>(null);
  const [verifs, setVerifs] = useState<PartnerVerification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add Local Industry modal (no admin required)
  const [localOpen, setLocalOpen] = useState(false);
  const [localName, setLocalName] = useState("");
  const [localType, setLocalType] = useState<PartnerType>("recycler");
  const [localCat, setLocalCat] = useState<WasteCategory>("electronic");
  const [localMats, setLocalMats] = useState("Cables & Chargers, Mobile Phones, Old Laptops");
  const [localCity, setLocalCity] = useState("");
  const [localState, setLocalState] = useState("");
  const [localPhone, setLocalPhone] = useState("");
  const [localWebsite, setLocalWebsite] = useState("");
  const [localDesc, setLocalDesc] = useState("");
  const [localCoords, setLocalCoords] = useState<{ lat: number; lon: number } | null>(null);

  // Onboarding modal
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [orgName, setOrgName] = useState(profile?.organization_name ?? "");
  const [pType, setPType] = useState<PartnerType>("recycler");
  const [desc, setDesc] = useState("");
  const [cPerson, setCPerson] = useState(profile?.full_name ?? "");
  const [cPhone, setCPhone] = useState(profile?.phone ?? "");
  const [cEmail, setCEmail] = useState("");
  const [address, setAddress] = useState(profile?.address ?? "");
  const [city, setCity] = useState(profile?.city ?? "");
  const [stateName, setStateName] = useState(profile?.state ?? "");
  const [pincode, setPincode] = useState(profile?.pincode ?? "");
  const [firstMat, setFirstMat] = useState("Paddy Straw");
  const [firstCat, setFirstCat] = useState<WasteCategory>("agricultural");

  // Material + Verification + Edit Partner modals
  const [matOpen, setMatOpen] = useState(false);
  const [matForm, setMatForm] = useState<PartnerMaterialInput>({
    material_name: "", waste_category: "agricultural", minimum_quantity: "", maximum_quantity: "", unit: "kg",
  });
  const [verOpen, setVerOpen] = useState(false);
  const [docType, setDocType] = useState("GST Certificate");
  const [docRef, setDocRef] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    organization_name: "", contact_person: "", contact_phone: "", contact_email: "", address: "", city: "", state: "", description: "",
  });

  useEffect(() => {
    if (!profile) return;
    setOrgName((v) => v || profile.organization_name || "");
    setCPerson((v) => v || profile.full_name || "");
    setCPhone((v) => v || profile.phone || "");
    setAddress((v) => v || profile.address || "");
    setCity((v) => v || profile.city || "");
    setStateName((v) => v || profile.state || "");
    setPincode((v) => v || profile.pincode || "");
    const defaultLoc = [profile.city, profile.state].filter(Boolean).join(", ");
    if (defaultLoc) setLocQuery((v) => v || defaultLoc);
    if (profile.city) setLocalCity((v) => v || profile.city || "");
    if (profile.state) setLocalState((v) => v || profile.state || "");
  }, [profile]);

  const loadAll = async (overrideLoc?: string, overrideCoords?: { lat: number; lon: number } | null) => {
    setLoading(true);
    const activeLoc = overrideLoc ?? locQuery;
    const activeCoords = overrideCoords === undefined ? gpsCoords : overrideCoords;
    try {
      const [nearbyRes, pageRes, mine] = await Promise.all([
        api.getNearbyIndustries({
          location: activeLoc.trim() || undefined,
          latitude: activeCoords?.lat ?? undefined,
          longitude: activeCoords?.lon ?? undefined,
          category: cat || undefined,
          material: q.trim() || undefined,
          limit: 12,
        }),
        api.listPartners({ search: q.trim() || undefined, category: cat || undefined }).catch(() => ({ items: [], total: 0, page: 1, page_size: 20 })),
        api.getMyPartner().catch(() => null),
      ]);
      setNearby(nearbyRes);
      setPartners(pageRes.items);
      setMyPartner(mine);
      if (mine) {
        api.listMyVerifications().then(setVerifs).catch(() => {});
      }
      setError(null);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat]);

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    void loadAll();
  };

  const submitLocalIndustry = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const mats = localMats.split(",").map((s) => s.trim()).filter(Boolean);
      await api.addNearbyIndustry({
        organization_name: localName.trim(),
        partner_type: localType,
        waste_categories: [localCat],
        materials: mats.length > 0 ? mats : [localCat === "electronic" ? "E-waste" : "Agricultural residue"],
        city: localCity.trim(),
        state: localState.trim(),
        latitude: localCoords?.lat ?? null,
        longitude: localCoords?.lon ?? null,
        contact_phone: localPhone.trim() || null,
        website: localWebsite.trim() || null,
        description: localDesc.trim() || null,
      });
      setLocalOpen(false);
      setLocalName("");
      setLocalPhone("");
      setLocalWebsite("");
      setLocalDesc("");
      setNotice(`Added "${localName.trim()}" for ${localCity.trim()} — it is active immediately in Nearby Industries & Matching.`);
      await loadAll(localCity.trim(), localCoords);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const submitOnboarding = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api.onboardPartner({
        partner_type: pType,
        organization_name: orgName.trim(),
        description: desc.trim() || null,
        contact_person: cPerson.trim() || null,
        contact_phone: cPhone.trim() || null,
        contact_email: cEmail.trim() || null,
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pincode: pincode.trim() || null,
        materials: firstMat.trim()
          ? [{ material_name: firstMat.trim(), waste_category: firstCat, unit: "kg" }]
          : [],
      });
      setMyPartner(created);
      setOnboardOpen(false);
      setNotice("Partner profile created and active immediately!");
      await refreshProfile();
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const submitMaterial = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.addPartnerMaterial({
        ...matForm,
        material_name: matForm.material_name.trim(),
        minimum_quantity: matForm.minimum_quantity || null,
        maximum_quantity: matForm.maximum_quantity || null,
      });
      setMatForm({ material_name: "", waste_category: "agricultural", minimum_quantity: "", maximum_quantity: "", unit: "kg" });
      setMatOpen(false);
      setNotice("Accepted material added.");
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const submitVerification = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.submitVerification(docType.trim(), docFile, docRef.trim() || undefined);
      setDocFile(null);
      setDocRef("");
      setVerOpen(false);
      setNotice("Verification document submitted for admin review.");
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const toggleAccepting = async () => {
    if (!myPartner) return;
    setBusy(true);
    try {
      const updated = await api.updateMyPartner({ is_accepting_materials: !myPartner.is_accepting_materials });
      setMyPartner(updated);
      setNotice(updated.is_accepting_materials ? "You are now accepting new material requests." : "Paused incoming requests.");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Nearby Recycling Industries & Partners"
        subtitle="Real recycling industries near your location for selling waste — no admin listing needed"
        action={
          <div className="actions">
            <form className="search-input" onSubmit={submitSearch}>
              <Icon name="search" size={16} />
              <input placeholder="Filter material (e.g. Cables, Husk)..." value={q} onChange={(e) => setQ(e.target.value)} />
            </form>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setLocalOpen(true)}>
              <Icon name="plus" size={16} /> Add Local Industry
            </button>
            {!myPartner && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setOnboardOpen(true)}>
                <Icon name="plus" size={16} /> Register My Facility
              </button>
            )}
          </div>
        }
      />

      <div className="filter-bar card" style={{ marginBottom: 16 }}>
        <form className="actions" onSubmit={submitSearch} style={{ flex: 1, flexWrap: "wrap" }}>
          <label className="field" style={{ flex: "1 1 240px", margin: 0 }}>
            <input
              placeholder="Enter city or district (e.g. Ballari, Bengaluru, Hyderabad)"
              value={locQuery}
              onChange={(e) => {
                setLocQuery(e.target.value);
                setGpsCoords(null);
              }}
            />
          </label>
          <LiveLocationButton
            active={Boolean(gpsCoords)}
            label="Use live GPS"
            onLocated={(res) => {
              const coords = { lat: Number(res.latitude), lon: Number(res.longitude) };
              setLocQuery(res.label);
              setGpsCoords(coords);
              setNotice(`Showing recycling industries near ${res.label}`);
              void loadAll(res.label, coords);
            }}
            onError={(msg) => setNotice(msg)}
          />
          <button type="submit" className="btn btn-primary btn-sm">Find Nearby Industries</button>
        </form>
      </div>

      {notice && <Alert kind="success">{notice}</Alert>}
      <ErrorMessage error={error} />

      {myPartner && (
        <section className="card panel my-partner-panel">
          <div className="panel-head">
            <div>
              <h2>
                My Partner Workspace: {myPartner.organization_name}{" "}
                <span className={`pill pill-${myPartner.verification_status}`}>{myPartner.verification_status}</span>
              </h2>
              <p className="muted small">
                {myPartner.partner_type.replace("_", " ")} · {myPartner.city}, {myPartner.state} ·{" "}
                {myPartner.is_accepting_materials ? "Accepting materials" : "Paused"}
              </p>
            </div>
            <div className="actions">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setEditForm({
                    organization_name: myPartner.organization_name,
                    contact_person: myPartner.contact_person ?? "",
                    contact_phone: myPartner.contact_phone ?? "",
                    contact_email: myPartner.contact_email ?? "",
                    address: myPartner.address,
                    city: myPartner.city,
                    state: myPartner.state,
                    description: myPartner.description ?? "",
                  });
                  setEditOpen(true);
                }}
              >
                Edit Details
              </button>
              <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={toggleAccepting}>
                {myPartner.is_accepting_materials ? "Pause intake" : "Resume intake"}
              </button>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => setMatOpen(true)}>
                <Icon name="plus" size={15} /> Add Material
              </button>
              {myPartner.verification_status !== "verified" && (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setVerOpen(true)}>
                  Submit Verification Doc
                </button>
              )}
            </div>
          </div>

          <div className="tag-row">
            {myPartner.materials.length === 0 ? (
              <span className="muted small">No accepted materials added yet. Add materials so generators match with you.</span>
            ) : (
              myPartner.materials.map((m) => (
                <span key={m.partner_material_id} className="tag tag-lg">
                  {m.material_name} ({m.waste_category})
                  <button
                    type="button"
                    className="tag-x"
                    aria-label={`Remove ${m.material_name}`}
                    onClick={async () => {
                      await api.deletePartnerMaterial(m.partner_material_id);
                      await loadAll();
                    }}
                  >
                    ×
                  </button>
                </span>
              ))
            )}
          </div>

          {verifs.length > 0 && (
            <div className="small muted">
              Latest verification: <strong>{verifs[0].document_type}</strong> ({verifs[0].verification_status})
              {verifs[0].rejection_reason && ` — Reason: ${verifs[0].rejection_reason}`}
            </div>
          )}
        </section>
      )}

      <div className="chips" role="toolbar" aria-label="Filter by waste category">
        {(["", "agricultural", "electronic"] as const).map((c) => (
          <button
            key={c || "all"}
            type="button"
            className={`chip-btn ${cat === c ? "active" : ""}`}
            onClick={() => setCat(c)}
          >
            {c === "" ? "All Partners" : c === "agricultural" ? "Agricultural" : "E-waste"}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton-card" />)}</div>
      ) : (
        <>
          <section style={{ marginBottom: 28 }}>
            <div className="panel-head" style={{ marginBottom: 12 }}>
              <h2>
                <Icon name="pin" size={18} /> Nearby Recycling Industries ({nearby.length})
              </h2>
              <span className="muted small">
                {gpsCoords ? "Sorted by live GPS distance" : locQuery ? `Sorted by proximity to ${locQuery}` : "Web-verified & local community industries"}
              </span>
            </div>
            {nearby.length === 0 ? (
              <EmptyState title="No industries match these filters">
                <p className="muted">Try switching category or add a local recycling industry for your city.</p>
                <button type="button" className="btn btn-primary" onClick={() => setLocalOpen(true)}>Add Local Industry</button>
              </EmptyState>
            ) : (
              <div className="partner-grid">
                {nearby.map((ind) => (
                  <article key={ind.industry_id} className="card partner-card">
                    <div className="partner-cover"><Icon name="recycle" size={30} /></div>
                    <div className="partner-body">
                      <h3>
                        {ind.organization_name}
                        <span className="tag" style={{ marginLeft: 6 }}>
                          {ind.source === "community_added" ? "Local Added" : "Web Directory"}
                        </span>
                      </h3>
                      <p className="muted small">
                        {ind.partner_type.replace("_", " ")} ·{" "}
                        {ind.distance_km != null ? <strong>{ind.distance_km} km away</strong> : `${ind.city}${ind.state ? `, ${ind.state}` : ""}`}
                      </p>
                      <p className="small"><Icon name="pin" size={14} /> {ind.city}{ind.state ? `, ${ind.state}` : ""}</p>
                      {ind.description && <p className="muted small">{ind.description}</p>}
                      <div className="tag-row">
                        {ind.materials.slice(0, 4).map((m) => <span key={m} className="tag">{m}</span>)}
                      </div>
                      <div className="actions" style={{ marginTop: 10 }}>
                        <a href={ind.map_url} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                          View on Maps ↗
                        </a>
                        {ind.website && (
                          <a href={ind.website} target="_blank" rel="noreferrer" className="btn btn-soft btn-sm">
                            Website ↗
                          </a>
                        )}
                        {ind.contact_phone && (
                          <a href={`tel:${ind.contact_phone}`} className="btn btn-ghost btn-sm">
                            Call
                          </a>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {partners.length > 0 && (
            <section>
              <div className="panel-head" style={{ marginBottom: 12 }}>
                <h2><Icon name="partners" size={18} /> Registered Platform Partners ({partners.length})</h2>
              </div>
              <div className="partner-grid">
                {partners.map((p) => (
                  <Link key={p.partner_id} to={`/partners/${p.partner_id}`} className="card partner-card">
                    <div className="partner-cover"><Icon name="recycle" size={30} /></div>
                    <div className="partner-body">
                      <h3>
                        {p.organization_name}
                        {p.verification_status === "verified" && <Icon name="shield" size={15} className="verified-ic" />}
                      </h3>
                      <p className="muted small">{p.partner_type.replace("_", " ")} · {p.is_accepting_materials ? "Accepting" : "Paused"}</p>
                      {p.description && <p className="muted small">{p.description}</p>}
                      <p className="small"><Icon name="pin" size={14} /> {p.city}, {p.state}</p>
                      <div className="tag-row">
                        {p.materials.slice(0, 3).map((m) => <span key={m.partner_material_id} className="tag">{m.material_name}</span>)}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <Modal open={localOpen} onClose={() => setLocalOpen(false)} title="Add Local Recycling Industry">
        <form className="form" onSubmit={submitLocalIndustry}>
          <p className="muted small">Add any local recycler, scrap aggregator, or biomass buyer near your city. It goes live immediately for matching.</p>
          <div className="field-row">
            <label className="field">
              <span>Industry / Facility name *</span>
              <input required minLength={2} autoFocus placeholder="e.g. Ballari E-Scrap Recyclers" value={localName} onChange={(e) => setLocalName(e.target.value)} />
            </label>
            <label className="field">
              <span>Type</span>
              <select value={localType} onChange={(e) => setLocalType(e.target.value as PartnerType)}>
                {PARTNER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              <span>Waste category *</span>
              <select value={localCat} onChange={(e) => setLocalCat(e.target.value as WasteCategory)}>
                <option value="electronic">E-waste</option>
                <option value="agricultural">Agricultural</option>
              </select>
            </label>
            <label className="field">
              <span>Accepted materials (comma separated) *</span>
              <input required value={localMats} onChange={(e) => setLocalMats(e.target.value)} placeholder="e.g. Old Laptops, Cables, Rice Husk" />
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              <span>City / Town *</span>
              <input required minLength={2} value={localCity} onChange={(e) => setLocalCity(e.target.value)} />
            </label>
            <label className="field">
              <span>State</span>
              <input value={localState} onChange={(e) => setLocalState(e.target.value)} />
            </label>
          </div>
          <div className="actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="muted small">
              {localCoords ? `GPS pinned (${localCoords.lat.toFixed(3)}, ${localCoords.lon.toFixed(3)})` : "Optional: pin exact facility GPS"}
            </span>
            <LiveLocationButton
              active={Boolean(localCoords)}
              label="Pin current GPS"
              onLocated={(res) => {
                setLocalCoords({ lat: Number(res.latitude), lon: Number(res.longitude) });
                if (res.city) setLocalCity(res.city);
                if (res.state) setLocalState(res.state);
              }}
              onError={(msg) => setNotice(msg)}
            />
          </div>
          <div className="field-row">
            <label className="field">
              <span>Phone (optional)</span>
              <input type="tel" value={localPhone} onChange={(e) => setLocalPhone(e.target.value)} />
            </label>
            <label className="field">
              <span>Website (optional)</span>
              <input type="url" placeholder="https://..." value={localWebsite} onChange={(e) => setLocalWebsite(e.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>Notes / capabilities</span>
            <textarea rows={2} value={localDesc} onChange={(e) => setLocalDesc(e.target.value)} placeholder="e.g. Buys bulk PCBs and copper cables with doorstep pickup" />
          </label>
          <div className="actions right-end">
            <button type="button" className="btn btn-ghost" onClick={() => setLocalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Adding…" : "Add Industry Live"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={onboardOpen} onClose={() => setOnboardOpen(false)} title="Become a Recycling Partner">
        <form className="form" onSubmit={submitOnboarding}>
          <div className="field-row">
            <label className="field">
              <span>Organization name *</span>
              <input required minLength={2} maxLength={200} autoFocus value={orgName} onChange={(e) => setOrgName(e.target.value)} />
            </label>
            <label className="field">
              <span>Partner type *</span>
              <select value={pType} onChange={(e) => setPType(e.target.value as PartnerType)}>
                {PARTNER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              <span>Contact person</span>
              <input value={cPerson} onChange={(e) => setCPerson(e.target.value)} />
            </label>
            <label className="field">
              <span>Phone</span>
              <input type="tel" value={cPhone} onChange={(e) => setCPhone(e.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>Business email</span>
            <input type="email" value={cEmail} placeholder="ops@organization.in" onChange={(e) => setCEmail(e.target.value)} />
          </label>
          <label className="field">
            <span>Facility address *</span>
            <input required minLength={3} value={address} onChange={(e) => setAddress(e.target.value)} />
          </label>
          <div className="field-row">
            <label className="field">
              <span>City *</span>
              <input required minLength={2} value={city} onChange={(e) => setCity(e.target.value)} />
            </label>
            <label className="field">
              <span>State *</span>
              <input required minLength={2} value={stateName} onChange={(e) => setStateName(e.target.value)} />
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              <span>PIN code (6 digits)</span>
              <input pattern="\d{6}" inputMode="numeric" value={pincode} onChange={(e) => setPincode(e.target.value)} />
            </label>
            <label className="field">
              <span>Primary accepted material</span>
              <input value={firstMat} onChange={(e) => setFirstMat(e.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>Primary category</span>
            <select value={firstCat} onChange={(e) => setFirstCat(e.target.value as WasteCategory)}>
              <option value="agricultural">Agricultural residue</option>
              <option value="electronic">E-waste</option>
            </select>
          </label>
          <label className="field">
            <span>About your operations</span>
            <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </label>
          <div className="actions right-end">
            <button type="button" className="btn btn-ghost" onClick={() => setOnboardOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Submitting…" : "Register Partner"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={matOpen} onClose={() => setMatOpen(false)} title="Add Accepted Material">
        <form className="form" onSubmit={submitMaterial}>
          <label className="field">
            <span>Material name *</span>
            <input
              required
              minLength={2}
              autoFocus
              placeholder="e.g. Rice Husk, Circuit Boards"
              value={matForm.material_name}
              onChange={(e) => setMatForm({ ...matForm, material_name: e.target.value })}
            />
          </label>
          <div className="field-row">
            <label className="field">
              <span>Category</span>
              <select
                value={matForm.waste_category}
                onChange={(e) => setMatForm({ ...matForm, waste_category: e.target.value as WasteCategory })}
              >
                <option value="agricultural">Agricultural</option>
                <option value="electronic">E-waste</option>
              </select>
            </label>
            <label className="field">
              <span>Unit</span>
              <select value={matForm.unit} onChange={(e) => setMatForm({ ...matForm, unit: e.target.value as Unit })}>
                <option value="kg">kg</option>
                <option value="tonne">tonne</option>
                <option value="piece">piece</option>
                <option value="litre">litre</option>
              </select>
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              <span>Min quantity (optional)</span>
              <input type="number" min="0" step="0.01" value={matForm.minimum_quantity ?? ""} onChange={(e) => setMatForm({ ...matForm, minimum_quantity: e.target.value })} />
            </label>
            <label className="field">
              <span>Max quantity (optional)</span>
              <input type="number" min="0" step="0.01" value={matForm.maximum_quantity ?? ""} onChange={(e) => setMatForm({ ...matForm, maximum_quantity: e.target.value })} />
            </label>
          </div>
          <div className="actions right-end">
            <button type="button" className="btn btn-ghost" onClick={() => setMatOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Add Material"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={verOpen} onClose={() => setVerOpen(false)} title="Submit Verification Document">
        <form className="form" onSubmit={submitVerification}>
          <label className="field">
            <span>Document type *</span>
            <input required minLength={2} autoFocus value={docType} placeholder="e.g. GST Certificate, E-Waste Authorization" onChange={(e) => setDocType(e.target.value)} />
          </label>
          <label className="field">
            <span>Upload document (PDF, JPEG, PNG, max 10 MB)</span>
            <input type="file" accept=".pdf,image/jpeg,image/png" onChange={(e) => setDocFile(e.target.files?.[0] ?? null)} />
          </label>
          <label className="field">
            <span>Or document / registration number</span>
            <input value={docRef} placeholder="Optional if uploading a file" onChange={(e) => setDocRef(e.target.value)} />
          </label>
          <div className="actions right-end">
            <button type="button" className="btn btn-ghost" onClick={() => setVerOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Uploading…" : "Submit for Review"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Partner Details">
        <form
          className="form"
          onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              const updated = await api.updateMyPartner({
                organization_name: editForm.organization_name.trim(),
                contact_person: editForm.contact_person.trim() || null,
                contact_phone: editForm.contact_phone.trim() || null,
                contact_email: editForm.contact_email.trim() || null,
                address: editForm.address.trim(),
                city: editForm.city.trim(),
                state: editForm.state.trim(),
                description: editForm.description.trim() || null,
              });
              setMyPartner(updated);
              setEditOpen(false);
              setNotice("Partner profile updated.");
            } catch (err) {
              setError(err);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field">
            <span>Organization name *</span>
            <input required minLength={2} autoFocus value={editForm.organization_name} onChange={(e) => setEditForm({ ...editForm, organization_name: e.target.value })} />
          </label>
          <div className="field-row">
            <label className="field">
              <span>Contact person</span>
              <input value={editForm.contact_person} onChange={(e) => setEditForm({ ...editForm, contact_person: e.target.value })} />
            </label>
            <label className="field">
              <span>Phone</span>
              <input type="tel" value={editForm.contact_phone} onChange={(e) => setEditForm({ ...editForm, contact_phone: e.target.value })} />
            </label>
          </div>
          <label className="field">
            <span>Business email</span>
            <input type="email" value={editForm.contact_email} onChange={(e) => setEditForm({ ...editForm, contact_email: e.target.value })} />
          </label>
          <label className="field">
            <span>Address *</span>
            <input required minLength={3} value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} />
          </label>
          <div className="field-row">
            <label className="field">
              <span>City *</span>
              <input required minLength={2} value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} />
            </label>
            <label className="field">
              <span>State *</span>
              <input required minLength={2} value={editForm.state} onChange={(e) => setEditForm({ ...editForm, state: e.target.value })} />
            </label>
          </div>
          <label className="field">
            <span>Description</span>
            <textarea rows={2} value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} />
          </label>
          <div className="actions right-end">
            <button type="button" className="btn btn-ghost" onClick={() => setEditOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save Changes"}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export function PartnerDetailPage() {
  const { id } = useParams();
  const [partner, setPartner] = useState<Partner | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!id) return;
    api.getPartner(id).then(setPartner).catch(setError);
  }, [id]);

  if (error) return <><ErrorMessage error={error} /><Link to="/partners">← Back to Partners</Link></>;
  if (!partner) return <div className="page-center muted">Loading…</div>;

  return (
    <div className="partner-detail">
      <Link to="/partners" className="back-link"><Icon name="arrowLeft" size={16} /> Back to Partners</Link>
      <div className="card partner-hero">
        <svg viewBox="0 0 900 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="partner-hero-art">
          <rect width="900" height="220" fill="#d7eefb" />
          <path d="M0 160 Q200 120 450 150 T900 140 V220 H0Z" fill="#8cc97a" />
          <rect x="140" y="70" width="330" height="95" fill="#2e7d4f" /><path d="M130 72 L305 30 L480 72Z" fill="#1f6b42" />
          <rect x="500" y="95" width="230" height="70" fill="#3d8f5f" /><path d="M492 97 L615 62 L738 97Z" fill="#2a7a4d" />
          {[170, 230, 290, 350, 410].map((x) => <rect key={x} x={x} y="110" width="34" height="55" fill="#dfeee4" />)}
        </svg>
      </div>

      <div className="partner-detail-grid">
        <section className="card panel">
          <div className="pd-title">
            <span className="match-logo"><Icon name="recycle" size={30} /></span>
            <div>
              <h1>
                {partner.organization_name}{" "}
                <span className={`pill pill-${partner.verification_status}`}>{partner.verification_status}</span>
              </h1>
              <p className="muted small">
                {partner.partner_type.replace("_", " ")} · {partner.is_accepting_materials ? "Currently accepting materials" : "Intake paused"}
              </p>
            </div>
          </div>
          <h3>Accepted Materials</h3>
          <div className="tag-row">
            {partner.materials.length === 0 ? (
              <span className="muted small">No specific materials listed yet.</span>
            ) : (
              partner.materials.map((m) => (
                <span key={m.partner_material_id} className="tag tag-lg">
                  {m.material_name}
                  {m.minimum_quantity || m.maximum_quantity
                    ? ` (${m.minimum_quantity ?? "0"}–${m.maximum_quantity ?? "∞"} ${m.unit})`
                    : ""}
                </span>
              ))
            )}
          </div>
          <div className="pd-facts">
            <div><h3>Service Area</h3><p><Icon name="pin" size={15} /> {partner.address}, {partner.city}, {partner.state}</p></div>
            <div><h3>Contact Person</h3><p><Icon name="profile" size={15} /> {partner.contact_person || "Operations Team"}</p></div>
          </div>
        </section>
        <aside className="card panel pd-side">
          <Link to="/listings" className="btn btn-primary btn-block">Browse Active Waste Listings</Link>
          <Link to="/requests" className="btn btn-outline btn-block">View Collection Requests</Link>
          <h3>About Us</h3>
          <p className="muted small">{partner.description || "Verified recycling and waste processing partner on Waste2Wealth."}</p>
        </aside>
      </div>
    </div>
  );
}
