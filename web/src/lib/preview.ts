/**
 * UI PREVIEW MODE (development only).
 *
 * Set VITE_UI_PREVIEW=true in web/.env.local to browse every screen without
 * Supabase keys or the backend: you are "signed in" as a demo user and calls
 * return demo data. Ignored in production builds.
 */
import type {
  AccountType,
  AdminDashboard,
  AdminVerificationItem,
  AppNotification,
  CollectionRequest,
  Listing,
  ListingFilters,
  ListingInput,
  MatchResult,
  NearbyIndustry,
  NearbyIndustryCreateInput,
  Page,
  Partner,
  PartnerFilters,
  PartnerListingMatch,
  PartnerMaterial,
  PartnerMaterialInput,
  PartnerOnboardingInput,
  PartnerVerification,
  Profile,
  PublicStats,
  Recommendation,
  RequestCreateInput,
  UserAnalytics,
} from "./types";
import { activitySeries, admin, analytics, demoListings, matches, partners } from "./demo";

export const isPreview = import.meta.env.DEV && import.meta.env.VITE_UI_PREVIEW === "true";

export const previewProfile: Profile = {
  user_id: "preview-user",
  full_name: "Keerthi Shree",
  phone: "+91 98765 43210",
  account_type: "both",
  organization_name: null,
  address: "Ward 12, Cowl Bazaar",
  city: "Ballari",
  state: "Karnataka",
  pincode: "583101",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

let store = [...demoListings];
const now = new Date().toISOString();

const previewPartners: Partner[] = partners.map((p, idx) => ({
  partner_id: p.id,
  profile_id: idx === 0 ? "preview-user" : `user-${p.id}`,
  partner_type: "recycler",
  organization_name: p.name,
  description: p.about,
  contact_person: "Operations Desk",
  contact_phone: "+91 98000 00000",
  contact_email: `${p.id}@example.com`,
  address: p.serviceArea,
  city: p.location.split(",")[0].trim(),
  state: p.location.split(",")[1]?.trim() || "India",
  pincode: "583101",
  verification_status: p.verified ? "verified" : "pending",
  is_accepting_materials: true,
  materials: p.materials.map((m, mi) => ({
    partner_material_id: `${p.id}-m-${mi}`,
    partner_id: p.id,
    material_name: m,
    waste_category: m.toLowerCase().includes("laptop") || m.toLowerCase().includes("phone") || m.toLowerCase().includes("circuit")
      ? "electronic"
      : "agricultural",
    minimum_quantity: "50",
    maximum_quantity: "5000",
    unit: "kg",
    created_at: now,
  })),
  is_own: idx === 0,
  created_at: now,
  updated_at: now,
}));

const previewRequests: CollectionRequest[] = [
  {
    request_id: "REQ-1042",
    listing_id: "d1",
    partner_id: "greencycle",
    requester_id: "user-greencycle",
    requested_quantity: "250",
    offered_price: "1250",
    collection_location: "Ballari, KA",
    proposed_collection_date: now,
    request_status: "scheduled",
    message: "Can pick up tomorrow morning.",
    created_at: now,
    updated_at: now,
    material_name: "Sugarcane Bagasse",
    waste_category: "agricultural",
    unit: "kg",
    listing_status: "reserved",
    listing_location: "Ballari, KA",
    owner_id: "preview-user",
    owner_name: "Keerthi Shree",
    partner_name: "GreenCycle Solutions",
    partner_city: "Ballari",
    role_in_request: "owner",
    contact_phone: "+91 98000 00000",
    contact_email: "greencycle@example.com",
    owner_phone: "+91 98765 43210",
    history: [
      { history_id: "h1", request_id: "REQ-1042", previous_status: null, new_status: "pending", changed_by: "user-greencycle", remarks: "Request created", changed_at: now },
      { history_id: "h2", request_id: "REQ-1042", previous_status: "pending", new_status: "accepted", changed_by: "preview-user", remarks: "Accepted", changed_at: now },
      { history_id: "h3", request_id: "REQ-1042", previous_status: "accepted", new_status: "scheduled", changed_by: "user-greencycle", remarks: "Morning slot", changed_at: now },
    ],
  },
];

function page<T>(items: T[], p = 1, size = 12): Page<T> {
  return { items: items.slice((p - 1) * size, p * size), page: p, page_size: size, total: items.length, total_pages: Math.max(1, Math.ceil(items.length / size)) };
}

function filter(items: Listing[], f: ListingFilters) {
  return items.filter((l) =>
    (!f.exclude_mine || !l.is_owner) &&
    (!f.category || l.waste_category === f.category) &&
    (!f.status || l.status === f.status) &&
    (!f.material || l.material_name.toLowerCase().includes(f.material.toLowerCase())) &&
    (!f.location || l.location.toLowerCase().includes(f.location.toLowerCase())) &&
    (!f.min_quantity || Number(l.quantity) >= Number(f.min_quantity)) &&
    (!f.max_quantity || Number(l.quantity) <= Number(f.max_quantity)) &&
    (!f.min_price || (l.expected_price !== null && Number(l.expected_price) >= Number(f.min_price))) &&
    (!f.max_price || (l.expected_price !== null && Number(l.expected_price) <= Number(f.max_price))));
}

const delay = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 120));

export const previewApi = {
  sendSignupCode: (input: {
    full_name?: string;
    email: string;
    password?: string;
    phone?: string;
    organization_name?: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
  }) =>
    delay({ mode: "app_otp" as const, email: input.email, expires_in_seconds: 600 }),
  verifySignupCode: (input: { email: string; code: string }) =>
    delay({ verified: true, email: input.email }),
  sendSigninCode: (email: string) =>
    delay({ mode: "app_otp" as const, email, expires_in_seconds: 600 }),
  verifySigninCode: (email: string) =>
    delay({ verified: true, email, token_hash: "demo-hash", verification_type: "magiclink" as const }),
  sendRecoveryCode: (email: string) =>
    delay({ mode: "app_otp" as const, email, expires_in_seconds: 600 }),
  verifyRecoveryCode: (email: string) =>
    delay({ verified: true, email, token_hash: "demo-hash", verification_type: "recovery" as const }),
  getMyProfile: () => delay(previewProfile),
  updateMyProfile: (c: Partial<Profile>) => delay(Object.assign(previewProfile, c)),
  deleteMyAccount: () => delay(null),
  browseListings: (f: ListingFilters) => delay(page(filter(store, f), f.page, f.page_size)),
  myListings: (f: ListingFilters) => delay(page(filter(store.filter((l) => l.is_owner), f), f.page, f.page_size)),
  getListing: (id: string) => {
    const l = store.find((x) => x.listing_id === id);
    return l ? delay(l) : Promise.reject(new Error("Listing not found"));
  },
  createListing: (input: ListingInput) => {
    const l: Listing = {
      ...store[0], ...input, listing_id: `p${Date.now()}`, owner_id: "preview-user", is_owner: true, status: "active",
      description: input.description ?? null, expected_price: input.expected_price ?? null,
      latitude: input.latitude ?? null, longitude: input.longitude ?? null, images: [],
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    store = [l, ...store];
    return delay(l);
  },
  updateListing: (id: string, changes: Partial<ListingInput> & { status?: "active" | "cancelled" }) => {
    store = store.map((l) => (l.listing_id === id ? { ...l, ...changes } as Listing : l));
    return previewApi.getListing(id);
  },
  deleteListing: (id: string) => { store = store.filter((l) => l.listing_id !== id); return delay(null); },
  uploadImages: (id: string, _files: File[]) => previewApi.getListing(id),
  removeImage: (id: string, _path: string) => previewApi.getListing(id),
  reportListing: () => delay({}),

  listPartners: (_f: PartnerFilters = {}) => delay(page(previewPartners)),
  getPartner: (id: string) => delay(previewPartners.find((p) => p.partner_id === id) ?? previewPartners[0]),
  onboardPartner: (_input: PartnerOnboardingInput) => delay(previewPartners[0]),
  getMyPartner: () => delay(previewPartners[0]),
  updateMyPartner: (changes: Partial<Partner>) => delay({ ...previewPartners[0], ...changes }),
  addPartnerMaterial: (input: PartnerMaterialInput): Promise<PartnerMaterial> =>
    delay({ ...input, partner_material_id: `pm-${Date.now()}`, partner_id: "greencycle", minimum_quantity: input.minimum_quantity ?? null, maximum_quantity: input.maximum_quantity ?? null, created_at: now }),
  // Nearby industry discovery (demo fallback)
  getNearbyIndustries: (): Promise<NearbyIndustry[]> =>
    delay([
      {
        industry_id: "web:binbag-ballari-hub",
        organization_name: "Binbag Recycling Services (North KA Pickup)",
        partner_type: "recycler",
        waste_categories: ["electronic"],
        materials: ["Old Laptops", "Mobile Phones", "Cables & Chargers", "Printers"],
        city: "Ballari",
        state: "Karnataka",
        latitude: 15.1394,
        longitude: 76.9214,
        distance_km: 1.2,
        match_score: 92,
        match_reason: "Very close (1.2 km away); Handles electronic waste",
        matching_factors: ["Very close (1.2 km away)", "Web-verified recycling facility"],
        contact_phone: null,
        website: "https://www.binbag.in",
        map_url: "https://www.google.com/maps/search/?api=1&query=Binbag+Recycling+Ballari",
        source: "web_directory",
        source_note: "Regional e-waste aggregator & CPCB channelization partner",
        description: "Doorstep institutional & consumer e-waste pickup in Ballari & Koppal.",
      },
    ]),
  addNearbyIndustry: (input: NearbyIndustryCreateInput): Promise<NearbyIndustry> =>
    delay({
      industry_id: `local:${Date.now()}`,
      organization_name: input.organization_name,
      partner_type: input.partner_type,
      waste_categories: input.waste_categories,
      materials: input.materials,
      city: input.city,
      state: input.state ?? "",
      latitude: input.latitude ?? 15.1394,
      longitude: input.longitude ?? 76.9214,
      distance_km: 0,
      match_score: 95,
      match_reason: `Added locally in ${input.city}`,
      matching_factors: ["Community-added local industry"],
      contact_phone: input.contact_phone ?? null,
      website: input.website ?? null,
      map_url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(input.organization_name + " " + input.city)}`,
      source: "community_added",
      source_note: "Community-added local recycling facility",
      description: input.description ?? null,
    }),

  deletePartnerMaterial: (_id: string) => delay(null),
  listMyVerifications: (): Promise<PartnerVerification[]> => delay([]),
  submitVerification: (documentType: string): Promise<PartnerVerification> =>
    delay({ verification_id: `v-${Date.now()}`, partner_id: "greencycle", document_type: documentType, document_reference: "demo.pdf", document_url: null, verification_status: "pending", submitted_at: now, verified_by: null, verified_at: null, rejection_reason: null }),

  createRequest: (input: RequestCreateInput) => delay({ ...previewRequests[0], ...input, request_id: `req-${Date.now()}`, request_status: "pending" as const }),
  listRequests: () => delay(page(previewRequests)),
  getRequest: (id: string) => delay(previewRequests.find((r) => r.request_id === id) ?? previewRequests[0]),
  acceptRequest: (id: string) => delay({ ...previewRequests[0], request_id: id, request_status: "accepted" as const }),
  rejectRequest: (id: string) => delay({ ...previewRequests[0], request_id: id, request_status: "rejected" as const }),
  scheduleRequest: (id: string, date: string) => delay({ ...previewRequests[0], request_id: id, proposed_collection_date: date, request_status: "scheduled" as const }),
  markCollected: (id: string) => delay({ ...previewRequests[0], request_id: id, request_status: "collected" as const }),
  completeRequest: (id: string) => delay({ ...previewRequests[0], request_id: id, request_status: "completed" as const }),
  cancelRequest: (id: string) => delay({ ...previewRequests[0], request_id: id, request_status: "cancelled" as const }),

  getListingMatches: (listingId: string): Promise<MatchResult[]> =>
    delay(matches.map((m, i) => ({
      match_id: `m-${i}`, listing_id: listingId, listing_material: "Sugarcane Bagasse", listing_quantity: "800", listing_unit: "kg", listing_location: "Ballari, KA",
      partner_id: m.partnerId, match_score: String(m.score), match_reason: m.reason, matching_factors: {}, is_recommended: m.score >= 75,
      partner: { partner_id: m.partnerId, organization_name: partners.find((p) => p.id === m.partnerId)?.name ?? "Partner", partner_type: "recycler", description: null, city: "Ballari", state: "Karnataka", verification_status: "verified", is_accepting_materials: true, materials: [] },
      created_at: now,
    }))),
  refreshListingMatches: (listingId: string) => previewApi.getListingMatches(listingId),
  getMyListingMatches: () => previewApi.getListingMatches("d1"),
  getMyPartnerMatches: (): Promise<PartnerListingMatch[]> => delay([]),
  getRecommendations: (_listingId: string): Promise<Recommendation[]> => delay([]),
  generateRecommendation: (listingId: string): Promise<Recommendation> => delay({
    recommendation_id: `rec-${Date.now()}`, listing_id: listingId, recommendation_type: "Agricultural Residue Valorization",
    recommendation_text: "Dry residue can be converted into biomass briquettes or compost feedstock.",
    confidence_score: "84", ai_details: { applications: [{ title: "Biomass Briquettes", description: "Press into fuel pellets for industrial boilers." }], preparation_tips: ["Keep dry before pickup."], provider: "knowledge_fallback" },
    sources: [], created_at: now,
  }),

  getPublicStats: (): Promise<PublicStats> => delay({
    active_listings: store.length, verified_partners: 3, cities_covered: 4, recycled_kg: 1250,
    featured_partners: previewPartners.slice(0, 3).map((p) => ({ partner_id: p.partner_id, organization_name: p.organization_name, partner_type: p.partner_type, description: p.description, city: p.city, state: p.state })),
  }),
  getMyAnalytics: (): Promise<UserAnalytics> => delay({
    my_listings_total: 4, active_listings: 2, requests_total: 3, completed_requests: 1,
    purchases_total: 2, completed_purchases: 1, sales_total: 1, completed_sales: 0,
    waste_recycled_kg: 125, co2_saved_kg: 312,
    monthly: activitySeries.labels.map((label, i) => ({ label, listings: activitySeries.listings[i], requests: activitySeries.requests[i], recycled_kg: analytics.monthlyRecycled.values[i] })),
    by_material: analytics.byMaterial,
  }),
  getNotifications: (): Promise<AppNotification[]> => delay([
    { id: "n1", kind: "request", title: "Request Scheduled", detail: "Sugarcane Bagasse · 250 units", link: "/requests?id=REQ-1042", created_at: now },
  ]),

  adminDashboard: (): Promise<AdminDashboard> => delay({
    total_users: 12, total_listings: 8, total_partners: 4, pending_verifications: 1, flagged_listings: 0, total_requests: 4, waste_recycled_kg: 420,
    growth: admin.growth.labels.map((label, i) => ({ label, users: Math.round(admin.growth.users[i]), listings: Math.round(admin.growth.listings[i]) })),
    verification_queue: [],
    recent_users: admin.recentUsers.map((u, i) => ({ user_id: `u-${i}`, full_name: u.name, account_type: "generator", city: u.city, created_at: now })),
  }),
  adminUsers: () => delay([]),
  adminUpdateUserRole: (_u: string, _r: AccountType) => delay({}),
  adminListings: () => delay([]),
  adminUpdateListingStatus: (_l: string, _s: "active" | "cancelled") => delay({}),
  adminPartners: () => delay([]),
  adminVerifications: (): Promise<AdminVerificationItem[]> => delay([]),
  adminApproveVerification: (_v: string) => delay({}),
  adminRejectVerification: (_v: string, _r: string) => delay({}),
  adminRequests: () => delay([]),
  adminFlagged: () => delay([]),
  adminResolveFlagged: () => delay({}),
  downloadAdminReport: async () => {},
};
