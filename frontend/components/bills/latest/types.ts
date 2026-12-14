/**
 * components/bills/latest/types.ts
 * ================================
 * Task 1.20B-B — Strictly typed contracts for the redesigned Seance
 * Latest Legislative Developments experience (/latest-bills).
 *
 * Mirrors backend Pydantic schemas in api/schemas.py:
 *   - LatestBillsResponse
 *   - LatestBillItem
 *   - LatestBillsMetrics
 *   - LatestBillsSourceHealth
 *   - SourceHealthSummaryItem
 *   - QuarantineItem / QuarantineListResponse
 */

export type OperationalSourceStatus =
  | "LIVE"
  | "DELAYED"
  | "DEGRADED"
  | "OFFLINE"
  | "UNVERIFIED";

export type PublicVerificationState =
  | "verified"
  | "partial"
  | "delayed"
  | "degraded"
  | "unavailable";

export type LatestEventCategory =
  | "NEWLY_INTRODUCED"
  | "NEWLY_DISCOVERED"
  | "RECENTLY_UPDATED"
  | "STATUS_CHANGED"
  | "GAZETTE_NOTIFIED";

export type LatestViewMode = "timeline" | "table" | "cards";

export type LatestJurisdictionFilter = "all" | "central" | "state";

export type LatestSortField =
  | "discovered_at"
  | "last_updated_at"
  | "introduction_date"
  | "title";

export interface SourceHealthSummaryItem {
  source_id: string;
  source_name: string;
  jurisdiction: string;
  state?: string | null;
  authority_name?: string | null;
  source_url: string;
  enabled: boolean;
  status: string;
  operational_status: OperationalSourceStatus;
  verification_status?: string;
  operational_detail?: string;
  polling_interval_hours?: number;
  freshness_threshold_hours?: number;
  last_checked_at?: string | null;
  last_success_at?: string | null;
  last_error_at?: string | null;
  has_error?: boolean;
  error_summary?: string | null;
  documents_discovered?: number;
  documents_processed?: number;
  documents_quarantined?: number;
  failed_count?: number;
}

export type SourceLookupMap = Record<string, SourceHealthSummaryItem>;

export interface LatestBillsSourceHealth {
  overall_status: OperationalSourceStatus;
  verification_status?: string;
  status_summary: string;
  last_successful_sync?: string | null;
  next_scheduled_check?: string | null;
  scheduler_active?: boolean;
  monitored_sources_count: number;
  total_configured_sources: number;
  planned_sources_count: number;
  live_sources_count: number;
  delayed_sources_count?: number;
  degraded_sources_count?: number;
  offline_sources_count?: number;
  unverified_sources_count?: number;
  sources: SourceHealthSummaryItem[];
}

export interface LatestBillChangeSnippet {
  event_type: string;
  field_name?: string | null;
  old_value?: unknown;
  new_value?: unknown;
  detected_at: string;
  source_id: string;
}

export interface LatestBillItem {
  record_id: string;
  canonical_bill_id: string;
  dossier_bill_id: string;
  title: string;
  short_title?: string | null;
  bill_number?: string | null;
  jurisdiction: string;
  state?: string | null;
  house?: string | null;
  ministry?: string | null;
  year?: number | null;
  document_type: string;
  legislative_status: string;
  live_status: string;
  event_category: LatestEventCategory | string;
  policy_domain?: string | null;
  summary?: string | null;
  language: string;
  introduction_date?: string | null;
  publication_date?: string | null;
  passage_date?: string | null;
  assent_date?: string | null;
  gazette_date?: string | null;
  effective_date?: string | null;
  discovered_at: string;
  last_updated_at: string;
  verified_at?: string | null;
  source_id: string;
  source_name: string;
  authority_name?: string | null;
  source_category: string;
  source_url?: string | null;
  document_url?: string | null;
  analytical_model_status: string;
  modeling_eligibility: string;
  modeling_eligibility_label: string;
  verification_status?: string;
  recognition_status?: string;
  recognition_confidence?: number;
  tags: string[];
  change_history_count: number;
  recent_changes: LatestBillChangeSnippet[];
}

export interface LatestBillsMetrics {
  total_discovered: number;
  matching_count: number;
  recently_discovered_7d: number;
  recently_discovered_30d: number;
  recently_updated_7d: number;
  central_count: number;
  state_count: number;
  quarantined_count?: number;
  available_states: string[];
  available_statuses: string[];
  available_ministries: string[];
  available_event_categories: string[];
}

export interface LatestBillsResponse {
  items: LatestBillItem[];
  total: number;
  page: number;
  limit: number;
  pages: number;
  metrics: LatestBillsMetrics;
  source_health: LatestBillsSourceHealth;
  generated_at: string;
}

export interface QuarantineItem {
  quarantine_id: string;
  source_id: string;
  title: string;
  jurisdiction: string;
  state?: string | null;
  source_url?: string | null;
  document_url?: string | null;
  recognition_status: string;
  reason: string;
  details: string;
  quarantined_at: string;
  last_seen_at: string;
  occurrences: number;
  review_status: string;
}

export interface QuarantineListResponse {
  items: QuarantineItem[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface LatestBillsQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  jurisdiction?: LatestJurisdictionFilter;
  state?: string;
  status?: string;
  event_category?: string;
  ministry?: string;
  date_from?: string;
  date_to?: string;
  sort_by?: LatestSortField;
  sort_order?: "asc" | "desc";
}

export interface LatestFiltersState {
  state: string;
  status: string;
  eventCategory: string;
  ministry: string;
  dateFrom: string;
  dateTo: string;
  sortBy: LatestSortField;
  sortOrder: "asc" | "desc";
}

export interface SyncLiveResponse {
  run_id: string;
  status: string;
  trigger: string;
  sources_checked: number;
  sources_succeeded: number;
  sources_failed: number;
  changes_detected: number;
}

export interface ViewerAccessProfile {
  /** Strictly derived from authenticated backend role (ADMIN / OWNER). Never modified by persona. */
  isAdmin: boolean;
  /** Strictly derived from authenticated backend role (ADMIN / OWNER / MEMBER / ANALYST). Never modified by persona. */
  canViewTechnicalProvenance: boolean;
  roleLabel: string;
}
