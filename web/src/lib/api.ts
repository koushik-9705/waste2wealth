/**
 * Client for the Waste2Wealth FastAPI backend.
 * Attaches the Supabase access token and unwraps the {success, message, data|error} envelope.
 */
import { supabase } from "./supabase";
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
  NearbyIndustryFilters,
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
  RequestStatus,
  UserAnalytics,
} from "./types";
import { isPreview, previewApi } from "./preview";

const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "http://127.0.0.1:8000/api/v1";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
    public details?: { field: string; message: string }[],
  ) {
    super(message);
  }
}

async function authHeaders(extra?: HeadersInit, isForm = false): Promise<Headers> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const headers = new Headers(extra);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (!isForm && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return headers;
}

async function request<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const isForm = init.body instanceof FormData;
  const headers = await authHeaders(init.headers, isForm || !init.body);

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(
      `Cannot reach the backend at ${BASE_URL}. Start it (uvicorn app.main:app --port 8000 in backend/) ` +
        `and check VITE_API_BASE_URL in web/.env.`,
      0,
      "NETWORK_ERROR",
    );
  }

  if (res.status === 401 && !retried) {
    const { data } = await supabase.auth.refreshSession().catch(() => ({ data: { session: null } }));
    if (data.session?.access_token) {
      return request<T>(path, init, true);
    }
  }

  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    throw new ApiError(
      body?.message ?? `Request failed (${res.status})`,
      res.status,
      body?.error?.code ?? "UNKNOWN",
      body?.error?.details,
    );
  }
  return body.data as T;
}

function query(params: Record<string, string | number | boolean | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "" && v !== false) q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

const realApi = {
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
    request<{ mode: "app_otp" | "supabase_otp"; email: string; expires_in_seconds: number }>("/auth/signup/send-code", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  verifySignupCode: (input: { email: string; code: string }) =>
    request<{ verified: boolean; email: string }>("/auth/signup/verify-code", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  sendSigninCode: (email: string) =>
    request<{ mode: "app_otp" | "supabase_otp"; email: string; expires_in_seconds: number }>("/auth/signin/send-code", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  verifySigninCode: (email: string, code: string) =>
    request<{ verified: boolean; email: string; token_hash: string; verification_type: "magiclink" | "recovery" }>(
      "/auth/signin/verify-code",
      { method: "POST", body: JSON.stringify({ email, code }) },
    ),
  sendRecoveryCode: (email: string) =>
    request<{ mode: "app_otp" | "supabase_otp"; email: string; expires_in_seconds: number }>("/auth/recovery/send-code", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  verifyRecoveryCode: (email: string, code: string) =>
    request<{ verified: boolean; email: string; token_hash: string; verification_type: "magiclink" | "recovery" }>(
      "/auth/recovery/verify-code",
      { method: "POST", body: JSON.stringify({ email, code }) },
    ),

  getMyProfile: () => request<Profile>("/profiles/me"),
  updateMyProfile: (changes: Partial<Profile>) =>
    request<Profile>("/profiles/me", { method: "PATCH", body: JSON.stringify(changes) }),
  deleteMyAccount: () => request<null>("/profiles/me", { method: "DELETE" }),

  browseListings: (f: ListingFilters) => request<Page<Listing>>(`/listings${query({ ...f })}`),
  myListings: (f: ListingFilters) => request<Page<Listing>>(`/listings/mine${query({ ...f })}`),
  getListing: (id: string) => request<Listing>(`/listings/${id}`),
  createListing: (input: ListingInput) =>
    request<Listing>("/listings", { method: "POST", body: JSON.stringify(input) }),
  updateListing: (id: string, changes: Partial<ListingInput> & { status?: "active" | "cancelled" }) =>
    request<Listing>(`/listings/${id}`, { method: "PATCH", body: JSON.stringify(changes) }),
  deleteListing: (id: string) => request<null>(`/listings/${id}`, { method: "DELETE" }),
  uploadImages: (id: string, files: File[]) => {
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    return request<Listing>(`/listings/${id}/images`, { method: "POST", body: form });
  },
  removeImage: (id: string, path: string) =>
    request<Listing>(`/listings/${id}/images${query({ path })}`, { method: "DELETE" }),
  reportListing: (id: string, reason: string, details?: string) =>
    request<Record<string, unknown>>(`/listings/${id}/report`, {
      method: "POST",
      body: JSON.stringify({ reason, details: details || null }),
    }),

  // Partners & nearby industries
  getNearbyIndustries: (f: NearbyIndustryFilters = {}) =>
    request<NearbyIndustry[]>(`/partners/nearby${query({ ...f })}`),
  addNearbyIndustry: (input: NearbyIndustryCreateInput) =>
    request<NearbyIndustry>("/partners/nearby", { method: "POST", body: JSON.stringify(input) }),
  listPartners: (f: PartnerFilters = {}) => request<Page<Partner>>(`/partners${query({ ...f })}`),
  getPartner: (id: string) => request<Partner>(`/partners/${id}`),
  onboardPartner: (input: PartnerOnboardingInput) =>
    request<Partner>("/partners/onboarding", { method: "POST", body: JSON.stringify(input) }),
  getMyPartner: () => request<Partner>("/partners/me"),
  updateMyPartner: (changes: Partial<Partner>) =>
    request<Partner>("/partners/me", { method: "PATCH", body: JSON.stringify(changes) }),
  addPartnerMaterial: (input: PartnerMaterialInput) =>
    request<PartnerMaterial>("/partners/me/materials", { method: "POST", body: JSON.stringify(input) }),
  deletePartnerMaterial: (materialId: string) =>
    request<null>(`/partners/me/materials/${materialId}`, { method: "DELETE" }),
  listMyVerifications: () => request<PartnerVerification[]>("/partners/me/verifications"),
  submitVerification: (documentType: string, file: File | null, documentReference?: string) => {
    const form = new FormData();
    form.append("document_type", documentType);
    if (documentReference) form.append("document_reference", documentReference);
    if (file) form.append("file", file);
    return request<PartnerVerification>("/partners/me/verifications", { method: "POST", body: form });
  },

  // Collection requests
  createRequest: (input: RequestCreateInput) =>
    request<CollectionRequest>("/requests", { method: "POST", body: JSON.stringify(input) }),
  listRequests: (f: { role?: "all" | "incoming" | "outgoing"; status?: RequestStatus | ""; listing_id?: string; page?: number; page_size?: number } = {}) =>
    request<Page<CollectionRequest>>(`/requests${query({ ...f })}`),
  getRequest: (id: string) => request<CollectionRequest>(`/requests/${id}`),
  acceptRequest: (id: string, remarks?: string) =>
    request<CollectionRequest>(`/requests/${id}/accept`, { method: "POST", body: JSON.stringify({ remarks: remarks || null }) }),
  rejectRequest: (id: string, remarks?: string) =>
    request<CollectionRequest>(`/requests/${id}/reject`, { method: "POST", body: JSON.stringify({ remarks: remarks || null }) }),
  scheduleRequest: (id: string, collection_date: string, remarks?: string) =>
    request<CollectionRequest>(`/requests/${id}/schedule`, {
      method: "POST",
      body: JSON.stringify({ collection_date, remarks: remarks || null }),
    }),
  markCollected: (id: string, remarks?: string) =>
    request<CollectionRequest>(`/requests/${id}/mark-collected`, { method: "POST", body: JSON.stringify({ remarks: remarks || null }) }),
  completeRequest: (id: string, remarks?: string) =>
    request<CollectionRequest>(`/requests/${id}/complete`, { method: "POST", body: JSON.stringify({ remarks: remarks || null }) }),
  cancelRequest: (id: string, remarks?: string) =>
    request<CollectionRequest>(`/requests/${id}/cancel`, { method: "POST", body: JSON.stringify({ remarks: remarks || null }) }),

  // Matching & AI
  getListingMatches: (listingId: string) => request<MatchResult[]>(`/listings/${listingId}/matches`),
  refreshListingMatches: (listingId: string) =>
    request<MatchResult[]>(`/listings/${listingId}/matches/refresh`, { method: "POST" }),
  getMyListingMatches: () => request<MatchResult[]>("/matches/mine"),
  getMyPartnerMatches: () => request<PartnerListingMatch[]>("/partners/me/matches"),
  getRecommendations: (listingId: string) => request<Recommendation[]>(`/listings/${listingId}/recommendations`),
  generateRecommendation: (listingId: string) =>
    request<Recommendation>(`/listings/${listingId}/recommendations/generate`, { method: "POST" }),

  // Analytics & notifications
  getPublicStats: () => request<PublicStats>("/analytics/public"),
  getMyAnalytics: () => request<UserAnalytics>("/analytics/me"),
  getNotifications: () => request<AppNotification[]>("/notifications"),

  // Admin
  adminDashboard: () => request<AdminDashboard>("/admin/dashboard"),
  adminUsers: () => request<Record<string, unknown>[]>("/admin/users"),
  adminUpdateUserRole: (userId: string, account_type: AccountType) =>
    request<Record<string, unknown>>(`/admin/users/${userId}/role`, {
      method: "PATCH",
      body: JSON.stringify({ account_type }),
    }),
  adminListings: () => request<Record<string, unknown>[]>("/admin/listings"),
  adminUpdateListingStatus: (listingId: string, status: "active" | "cancelled") =>
    request<Record<string, unknown>>(`/admin/listings/${listingId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  adminPartners: () => request<Record<string, unknown>[]>("/admin/partners"),
  adminVerifications: (status?: string) =>
    request<AdminVerificationItem[]>(`/admin/verifications${query({ status })}`),
  adminApproveVerification: (verificationId: string) =>
    request<Record<string, unknown>>(`/admin/verifications/${verificationId}/approve`, { method: "POST" }),
  adminRejectVerification: (verificationId: string, reason: string) =>
    request<Record<string, unknown>>(`/admin/verifications/${verificationId}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  adminRequests: () => request<Record<string, unknown>[]>("/admin/requests"),
  adminFlagged: () => request<Record<string, unknown>[]>("/admin/flagged"),
  adminResolveFlagged: (reportId: string, action: "dismiss" | "cancel_listing") =>
    request<Record<string, unknown>>(`/admin/flagged/${reportId}/resolve`, {
      method: "POST",
      body: JSON.stringify({ action }),
    }),
  downloadAdminReport: async (reportType: string) => {
    const headers = await authHeaders(undefined, true);
    const res = await fetch(`${BASE_URL}/admin/reports/${reportType}`, { headers });
    if (!res.ok) throw new ApiError(`Failed to download report (${res.status})`, res.status, "REPORT_ERROR");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${reportType}-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },
};

/** In UI preview mode (dev only) every call returns demo data instead of hitting the backend. */
export const api: typeof realApi = isPreview ? previewApi : realApi;
