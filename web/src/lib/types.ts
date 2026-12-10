export type AccountType = "generator" | "partner" | "both" | "admin";
export type WasteCategory = "agricultural" | "electronic";
export type ListingStatus = "active" | "reserved" | "completed" | "cancelled";
export type Unit = "kg" | "tonne" | "piece" | "litre";
export type SortBy = "newest" | "oldest" | "quantity_asc" | "quantity_desc" | "price_asc" | "price_desc";
export type PartnerType = "buyer" | "recycler" | "refurbisher" | "collection_agency" | "processor";
export type VerificationStatus = "pending" | "verified" | "rejected";
export type RequestStatus = "pending" | "accepted" | "rejected" | "scheduled" | "collected" | "completed" | "cancelled";

export interface Profile {
  user_id: string;
  full_name: string;
  phone: string | null;
  account_type: AccountType;
  organization_name: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  created_at: string;
  updated_at: string;
}

export interface ListingImage {
  path: string;
  url: string | null;
}

export interface Listing {
  listing_id: string;
  owner_id: string;
  owner_name?: string | null;
  owner_organization?: string | null;
  owner_city?: string | null;
  owner_phone?: string | null;
  waste_category: WasteCategory;
  material_name: string;
  description: string | null;
  quantity: string;
  unit: Unit;
  material_condition: string;
  location: string;
  latitude: string | null;
  longitude: string | null;
  expected_price: string | null;
  status: ListingStatus;
  images: ListingImage[];
  is_owner: boolean;
  created_at: string;
  updated_at: string;
}

export interface Page<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface ListingInput {
  waste_category: WasteCategory;
  material_name: string;
  description?: string | null;
  quantity: string;
  unit: Unit;
  material_condition: string;
  location: string;
  latitude?: string | null;
  longitude?: string | null;
  expected_price?: string | null;
}

export interface ListingFilters {
  category?: WasteCategory | "";
  material?: string;
  location?: string;
  status?: ListingStatus | "";
  min_quantity?: string;
  max_quantity?: string;
  min_price?: string;
  max_price?: string;
  exclude_mine?: boolean;
  sort_by?: SortBy;
  page?: number;
  page_size?: number;
}

export interface PartnerMaterial {
  partner_material_id: string;
  partner_id: string;
  material_name: string;
  waste_category: WasteCategory;
  minimum_quantity: string | null;
  maximum_quantity: string | null;
  unit: Unit;
  created_at: string;
}

export interface PartnerMaterialInput {
  material_name: string;
  waste_category: WasteCategory;
  minimum_quantity?: string | null;
  maximum_quantity?: string | null;
  unit: Unit;
}

export interface Partner {
  partner_id: string;
  profile_id: string;
  partner_type: PartnerType;
  organization_name: string;
  description: string | null;
  contact_person: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  address: string;
  city: string;
  state: string;
  pincode: string | null;
  verification_status: VerificationStatus;
  is_accepting_materials: boolean;
  materials: PartnerMaterial[];
  is_own: boolean;
  created_at: string;
  updated_at: string;
}

export interface PartnerOnboardingInput {
  partner_type: PartnerType;
  organization_name: string;
  description?: string | null;
  contact_person?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  address: string;
  city: string;
  state: string;
  pincode?: string | null;
  materials: PartnerMaterialInput[];
}

export interface PartnerFilters {
  partner_type?: PartnerType | "";
  city?: string;
  material?: string;
  category?: WasteCategory | "";
  accepting_only?: boolean;
  search?: string;
  page?: number;
  page_size?: number;
}

export interface NearbyIndustry {
  industry_id: string;
  organization_name: string;
  partner_type: PartnerType;
  waste_categories: WasteCategory[];
  materials: string[];
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  distance_km: number | null;
  match_score: number | null;
  match_reason: string | null;
  matching_factors: string[];
  contact_phone: string | null;
  website: string | null;
  map_url: string;
  source: "web_directory" | "community_added";
  source_note: string | null;
  description: string | null;
}

export interface NearbyIndustryCreateInput {
  organization_name: string;
  partner_type: PartnerType;
  waste_categories: WasteCategory[];
  materials: string[];
  city: string;
  state?: string;
  latitude?: number | null;
  longitude?: number | null;
  contact_phone?: string | null;
  website?: string | null;
  description?: string | null;
}

export interface NearbyIndustryFilters {
  location?: string;
  latitude?: number | null;
  longitude?: number | null;
  category?: WasteCategory | "";
  material?: string;
  limit?: number;
}

export interface PartnerVerification {
  verification_id: string;
  partner_id: string;
  document_type: string;
  document_reference: string;
  document_url: string | null;
  verification_status: VerificationStatus;
  submitted_at: string;
  verified_by: string | null;
  verified_at: string | null;
  rejection_reason: string | null;
}

export interface RequestHistory {
  history_id: string;
  request_id: string;
  previous_status: RequestStatus | null;
  new_status: RequestStatus;
  changed_by: string | null;
  remarks: string | null;
  changed_at: string;
}

export interface CollectionRequest {
  request_id: string;
  listing_id: string;
  partner_id: string;
  requester_id: string;
  requested_quantity: string;
  offered_price: string | null;
  collection_location: string;
  proposed_collection_date: string | null;
  request_status: RequestStatus;
  message: string | null;
  created_at: string;
  updated_at: string;
  material_name: string | null;
  waste_category: WasteCategory | null;
  unit: Unit | null;
  listing_status: ListingStatus | null;
  listing_location: string | null;
  owner_id: string | null;
  owner_name: string | null;
  partner_name: string | null;
  partner_city: string | null;
  role_in_request: "owner" | "partner" | "admin";
  contact_phone: string | null;
  contact_email: string | null;
  owner_phone: string | null;
  history: RequestHistory[];
}

export interface RequestCreateInput {
  listing_id: string;
  requested_quantity: string;
  offered_price?: string | null;
  collection_location: string;
  proposed_collection_date?: string | null;
  contact_phone?: string | null;
  message?: string | null;
}

export interface MatchPartnerSummary {
  partner_id: string;
  organization_name: string;
  partner_type: PartnerType;
  description: string | null;
  city: string;
  state: string;
  verification_status: VerificationStatus;
  is_accepting_materials: boolean;
  materials: string[];
  distance_km?: number | null;
  source?: "platform_partner" | "web_directory" | "community_added";
  website?: string | null;
  map_url?: string | null;
  contact_phone?: string | null;
}

export interface MatchResult {
  match_id: string | null;
  listing_id: string;
  listing_material: string | null;
  listing_quantity: string | null;
  listing_unit: Unit | null;
  listing_location: string | null;
  partner_id: string;
  match_score: string;
  match_reason: string;
  matching_factors: Record<string, unknown>;
  is_recommended: boolean;
  distance_km?: number | null;
  source?: "platform_partner" | "web_directory" | "community_added";
  partner: MatchPartnerSummary | null;
  created_at: string | null;
}

export interface PartnerListingMatch {
  listing_id: string;
  material_name: string;
  waste_category: WasteCategory;
  quantity: string;
  unit: Unit;
  material_condition: string;
  location: string;
  expected_price: string | null;
  match_score: number;
  match_reason: string;
}

export interface Recommendation {
  recommendation_id: string;
  listing_id: string;
  recommendation_type: string;
  recommendation_text: string;
  confidence_score: string | null;
  ai_details: {
    applications?: { title: string; description: string }[];
    preparation_tips?: string[];
    provider?: string;
    model?: string | null;
    disclaimer?: string;
  };
  sources: { source_id: string; title: string; source_type: string; source_url: string | null }[];
  created_at: string;
}

export interface UserAnalytics {
  my_listings_total: number;
  active_listings: number;
  requests_total: number;
  completed_requests: number;
  purchases_total: number;
  completed_purchases: number;
  sales_total: number;
  completed_sales: number;
  waste_recycled_kg: number;
  co2_saved_kg: number;
  monthly: { label: string; listings: number; requests: number; recycled_kg: number }[];
  by_material: { label: string; value: number }[];
}

export interface PublicStats {
  active_listings: number;
  verified_partners: number;
  cities_covered: number;
  recycled_kg: number;
  featured_partners: {
    partner_id: string;
    organization_name: string;
    partner_type: PartnerType;
    description: string | null;
    city: string;
    state: string;
  }[];
}

export interface AppNotification {
  id: string;
  kind: "request" | "verification" | "listing";
  title: string;
  detail: string;
  link: string;
  created_at: string;
}

export interface AdminVerificationItem {
  verification_id: string;
  partner_id: string;
  organization_name: string;
  partner_type: PartnerType;
  city: string;
  state: string;
  document_type: string;
  document_reference: string;
  document_url: string | null;
  verification_status: VerificationStatus;
  submitted_at: string;
  verified_at: string | null;
  rejection_reason: string | null;
}

export interface AdminDashboard {
  total_users: number;
  total_listings: number;
  total_partners: number;
  pending_verifications: number;
  flagged_listings: number;
  total_requests: number;
  waste_recycled_kg: number;
  growth: { label: string; users: number; listings: number }[];
  verification_queue: AdminVerificationItem[];
  recent_users: { user_id: string; full_name: string; account_type: AccountType; city: string; created_at: string }[];
}
