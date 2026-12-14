/**
 * app/latest-bills/LatestBillsContent.tsx
 * =======================================
 * Task 1.20B-B — Redesigned Seance Latest Legislative Developments Experience.
 *
 * 100% backed by live FastAPI discovery & dossier endpoints:
 *   - GET /api/v1/monitoring/latest-bills
 *   - GET /api/v1/bills/{id}/dossier (with graceful plain-language + changes fallback)
 *   - GET /api/v1/auth/me (strictly read-only RBAC role resolution; never weakened)
 *   - GET /api/v1/monitoring/quarantine (strictly gated to verified ADMIN/OWNER)
 *   - /api/v1/watchlists (via WatchlistModal)
 *
 * Non-negotiable invariants preserved:
 *   - Zero fabricated or hardcoded legislative developments or timestamps
 *   - Zero unauthenticated privileged calls (never invokes POST /sync-live here)
 *   - Ordinary users never see low-level TLS, connector, or queue diagnostics
 *   - Persona selection changes reading framing ONLY; never alters auth or model eligibility
 *   - Strict Central quantitative vs State qualitative firewall (State predictions = 0)
 *   - Full Mercury Dark (#171721/#1e1e2a/#272735/#5266eb) & Seance Light parity
 */

"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { isApiError } from "@/lib/errors";
import { monitoringApi } from "@/lib/api/monitoring";
import { authApi, type UserSession } from "@/lib/api/auth";
import {
  isVerifiedAdminSession,
  isVerifiedAuthenticatedSession,
  onAuthSessionChange,
} from "@/lib/auth/session";
import type { BillSummaryItem } from "@/types/api";
import {
  getOnboardingHandoff,
  type CanonicalPersona,
} from "@/lib/onboarding/handoff";
import {
  getStoredWorkspacePersona,
  setStoredWorkspacePersona,
} from "@/lib/workspace/personaConfig";
import { WatchlistModal } from "@/components/bills/WatchlistModal";
import { LatestBillsHeader } from "@/components/bills/latest/LatestBillsHeader";
import { SourceHealthMonitor } from "@/components/bills/latest/SourceHealthMonitor";
import { LatestDiscoveryControls } from "@/components/bills/latest/LatestDiscoveryControls";
import { LatestTimelineView } from "@/components/bills/latest/LatestTimelineView";
import { LatestTableView } from "@/components/bills/latest/LatestTableView";
import { LatestCardsView } from "@/components/bills/latest/LatestCardsView";
import {
  LatestBillDetailDrawer,
  type DrawerTab,
} from "@/components/bills/latest/LatestBillDetailDrawer";
import {
  LatestEmptyState,
  LatestErrorState,
  LatestLoadingSkeleton,
  LatestPagination,
  LatestPartialOutageNotice,
  LatestQuarantineModal,
} from "@/components/bills/latest/LatestSupportViews";
import type {
  LatestBillItem,
  LatestBillsResponse,
  LatestFiltersState,
  LatestJurisdictionFilter,
  LatestSortField,
  LatestViewMode,
  QuarantineItem,
  SourceLookupMap,
  ViewerAccessProfile,
} from "@/components/bills/latest/types";
import { cn } from "@/lib/utils";

const PAGE_LIMIT = 20;
const SEARCH_DEBOUNCE_MS = 220;

const DEFAULT_VIEWER_ACCESS: ViewerAccessProfile = {
  isAdmin: false,
  canViewTechnicalProvenance: false,
  roleLabel: "Reader",
};

function normalizeJurisdiction(raw: string | null | undefined): LatestJurisdictionFilter {
  const lower = (raw || "").trim().toLowerCase();
  if (lower === "central" || lower === "state") return lower;
  return "all";
}

function normalizeView(raw: string | null | undefined): LatestViewMode {
  const lower = (raw || "").trim().toLowerCase();
  if (lower === "table" || lower === "cards") return lower;
  return "timeline";
}

function normalizeSortBy(raw: string | null | undefined): LatestSortField {
  if (
    raw === "discovered_at" ||
    raw === "last_updated_at" ||
    raw === "introduction_date" ||
    raw === "title"
  ) {
    return raw;
  }
  return "introduction_date";
}

function deriveViewerAccess(session: UserSession | null): ViewerAccessProfile {
  if (!isVerifiedAuthenticatedSession(session) || !session) {
    return DEFAULT_VIEWER_ACCESS;
  }
  const roleUpper = String(session.role || "").toUpperCase();
  const rolesUpper = Array.isArray(session.roles)
    ? session.roles.map((r: unknown) => String(r).toUpperCase())
    : [];

  const isAdmin = isVerifiedAdminSession(session);

  const canViewTechnicalProvenance = Boolean(
    isAdmin ||
      session.is_member ||
      roleUpper === "MEMBER" ||
      roleUpper === "ANALYST" ||
      rolesUpper.includes("MEMBER") ||
      rolesUpper.includes("ANALYST")
  );

  const roleLabel = isAdmin
    ? roleUpper === "OWNER"
      ? "Owner"
      : "Administrator"
    : canViewTechnicalProvenance
    ? "Authorized Analyst"
    : "Reader";

  return {
    isAdmin,
    canViewTechnicalProvenance,
    roleLabel,
  };
}

function toWatchlistSummary(bill: LatestBillItem): BillSummaryItem {
  return {
    bill_id: bill.dossier_bill_id,
    title: bill.title,
    short_title: bill.short_title || bill.title,
    bill_number: bill.bill_number || null,
    jurisdiction: bill.jurisdiction,
    state: bill.state || null,
    legislature:
      bill.authority_name ||
      (bill.jurisdiction === "central"
        ? "Parliament of India"
        : `${bill.state || "State"} Legislature`),
    house:
      bill.house ||
      (bill.jurisdiction === "central" ? "Parliament" : "Legislative Assembly"),
    year: bill.year || null,
    status: bill.legislative_status,
    policy_domain: bill.policy_domain || null,
    introduction_date: bill.introduction_date || null,
    assent_date: bill.assent_date || null,
    economic_sectors: bill.tags || [],
    secondary_sectors: [],
    stakeholders: [],
    summary: bill.summary || "",
    company_exposure_count: 0,
    listed_company_exposure_count: 0,
    market_relevance: "LOW",
    modeling_eligibility: bill.modeling_eligibility,
    data_sufficiency: "PARTIAL",
    source_url: bill.source_url || null,
    pdf_url: bill.document_url || null,
    data_quality: "VERIFIED",
  };
}

export interface LatestBillsAdminOperationalContext {
  user: UserSession;
  onAuthFailure: (statusCode: 401 | 403) => void;
  topSlot?: (actions: {
    openQuarantine: () => void;
    toggleSourceDiagnostics: () => void;
    quarantinedCount: number;
    sourceHealthExpanded: boolean;
  }) => React.ReactNode;
}

export interface LatestBillsContentProps {
  /** Provided ONLY by admin-guarded /live-discovery; omitted on public /latest-bills. */
  adminOperationalContext?: LatestBillsAdminOperationalContext;
}

export default function LatestBillsContent({
  adminOperationalContext,
}: LatestBillsContentProps = {}) {
  const router = useRouter();
  const pathname = usePathname() || "/latest-bills";
  const searchParams = useSearchParams();
  const coveragePanelId = useId();

  // Presentation-only stakeholder perspective (synced with Workspace; never affects auth/RBAC)
  const [activePersona, setActivePersona] = useState<CanonicalPersona>("INVESTOR");

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const stored = getStoredWorkspacePersona();
      if (stored) {
        setActivePersona(stored);
        return;
      }
      const handoff = getOnboardingHandoff();
      if (handoff?.canonicalPersona) {
        setActivePersona(handoff.canonicalPersona);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSelectPersona = useCallback((next: CanonicalPersona) => {
    setActivePersona(next);
    setStoredWorkspacePersona(next);
  }, []);

  // Backend-verified authorization profile (strictly read-only, completely decoupled from persona)
  const [viewerAccess, setViewerAccess] = useState<ViewerAccessProfile>(() =>
    adminOperationalContext
      ? deriveViewerAccess(adminOperationalContext.user)
      : DEFAULT_VIEWER_ACCESS
  );
  const [adminSourceHealth, setAdminSourceHealth] =
    useState<LatestBillsResponse["source_health"] | null>(null);
  const [adminQuarantinedCount, setAdminQuarantinedCount] = useState<number>(0);

  const effectiveViewerAccess = useMemo(
    () =>
      adminOperationalContext
        ? deriveViewerAccess(adminOperationalContext.user)
        : viewerAccess,
    [adminOperationalContext, viewerAccess]
  );

  useEffect(() => {
    if (adminOperationalContext) {
      return;
    }
    let cancelled = false;

    const loadViewerAccess = () => {
      authApi
        .getMe()
        .then((user) => {
          if (!cancelled) {
            setViewerAccess(deriveViewerAccess(user));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setViewerAccess(DEFAULT_VIEWER_ACCESS);
          }
        });
    };

    loadViewerAccess();
    const unsubscribe = onAuthSessionChange(loadViewerAccess);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [adminOperationalContext]);

  const onAdminAuthFailure = adminOperationalContext?.onAuthFailure;

  // Load admin-only operational source health & quarantine totals ONLY for verified ADMIN/OWNER
  useEffect(() => {
    if (!effectiveViewerAccess.isAdmin) {
      return;
    }
    let cancelled = false;
    if (typeof monitoringApi.getSourceHealth === "function") {
      Promise.resolve(monitoringApi.getSourceHealth())
        .then((sh) => {
          if (!cancelled && sh) setAdminSourceHealth(sh);
        })
        .catch((err: unknown) => {
          if (
            onAdminAuthFailure &&
            isApiError(err) &&
            (err.status === 401 || err.status === 403)
          ) {
            onAdminAuthFailure(err.status);
            return;
          }
          if (!cancelled) setAdminSourceHealth(null);
        });
    }
    if (typeof monitoringApi.getQuarantine === "function") {
      Promise.resolve(monitoringApi.getQuarantine({ page: 1, limit: 1 }))
        .then((q) => {
          if (!cancelled && typeof q?.total === "number") {
            setAdminQuarantinedCount(q.total);
          }
        })
        .catch((err: unknown) => {
          if (
            onAdminAuthFailure &&
            isApiError(err) &&
            (err.status === 401 || err.status === 403)
          ) {
            onAdminAuthFailure(err.status);
            return;
          }
          if (!cancelled) setAdminQuarantinedCount(0);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [effectiveViewerAccess.isAdmin, onAdminAuthFailure]);

  // Discovery filter & layout state synchronized with URL query parameters
  const [jurisdiction, setJurisdiction] = useState<LatestJurisdictionFilter>(() =>
    normalizeJurisdiction(searchParams?.get("jurisdiction"))
  );
  const [viewMode, setViewMode] = useState<LatestViewMode>(() =>
    normalizeView(searchParams?.get("view"))
  );
  const [searchInput, setSearchInput] = useState<string>(
    () => searchParams?.get("search") || searchParams?.get("q") || ""
  );
  const [appliedSearch, setAppliedSearch] = useState<string>(() =>
    (searchParams?.get("search") || searchParams?.get("q") || "").trim()
  );
  const [page, setPage] = useState<number>(() =>
    Math.max(1, parseInt(searchParams?.get("page") || "1", 10) || 1)
  );
  const [filters, setFilters] = useState<LatestFiltersState>(() => ({
    state: searchParams?.get("state") || "",
    status: searchParams?.get("status") || "",
    eventCategory: searchParams?.get("event") || "",
    ministry: searchParams?.get("ministry") || "",
    dateFrom: searchParams?.get("date_from") || "",
    dateTo: searchParams?.get("date_to") || "",
    sortBy: normalizeSortBy(searchParams?.get("sort_by")),
    sortOrder: searchParams?.get("sort_order") === "asc" ? "asc" : "desc",
  }));

  const [response, setResponse] = useState<LatestBillsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  // Progressive Source Transparency Disclosure (collapsed by default)
  const [coverageExpanded, setCoverageExpanded] = useState<boolean>(false);

  // Slide-over Bill Detail Experience
  const [drawerBill, setDrawerBill] = useState<LatestBillItem | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("overview");

  // Watchlist Modal
  const [watchlistBill, setWatchlistBill] = useState<BillSummaryItem | null>(null);

  // Admin-Only Quarantine Audit Queue Modal
  const [quarantineOpen, setQuarantineOpen] = useState<boolean>(false);
  const [quarantineItems, setQuarantineItems] = useState<QuarantineItem[]>([]);
  const [quarantineLoading, setQuarantineLoading] = useState<boolean>(false);

  const hasLoadedOnceRef = useRef(false);

  // Debounce search input cleanly
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedSearch) return;
    const timer = setTimeout(() => {
      setAppliedSearch(trimmed);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput, appliedSearch]);

  // Synchronize URL query parameters cleanly (non-blocking)
  useEffect(() => {
    const params = new URLSearchParams();
    if (jurisdiction !== "all") params.set("jurisdiction", jurisdiction);
    if (viewMode !== "timeline") params.set("view", viewMode);
    if (appliedSearch) params.set("search", appliedSearch);
    if (filters.state) params.set("state", filters.state);
    if (filters.status) params.set("status", filters.status);
    if (filters.eventCategory) params.set("event", filters.eventCategory);
    if (filters.ministry) params.set("ministry", filters.ministry);
    if (filters.dateFrom) params.set("date_from", filters.dateFrom);
    if (filters.dateTo) params.set("date_to", filters.dateTo);
    if (filters.sortBy !== "introduction_date") params.set("sort_by", filters.sortBy);
    if (filters.sortOrder !== "desc") params.set("sort_order", filters.sortOrder);
    if (page > 1) params.set("page", String(page));

    const qs = params.toString();
    const target = qs ? `${pathname}?${qs}` : pathname;
    router.replace(target, { scroll: false });
  }, [jurisdiction, viewMode, appliedSearch, filters, page, pathname, router]);

  // Fetch Latest Bills from production-backed FastAPI endpoint
  useEffect(() => {
    let cancelled = false;

    async function fetchLatest() {
      if (hasLoadedOnceRef.current) {
        setIsRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await monitoringApi.getLatestBills({
          page,
          limit: PAGE_LIMIT,
          jurisdiction,
          search: appliedSearch || undefined,
          state: filters.state || undefined,
          status: filters.status || undefined,
          event_category: filters.eventCategory || undefined,
          ministry: filters.ministry || undefined,
          date_from: filters.dateFrom || undefined,
          date_to: filters.dateTo || undefined,
          sort_by: filters.sortBy,
          sort_order: filters.sortOrder,
        });
        if (!cancelled) {
          setResponse(res);
          hasLoadedOnceRef.current = true;
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : null;
          setError(
            msg ||
              "Could not reach the Seance legislative discovery API. Please verify the service is available."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setIsRefreshing(false);
        }
      }
    }

    fetchLatest();
    return () => {
      cancelled = true;
    };
  }, [page, jurisdiction, appliedSearch, filters, reloadNonce]);

  const handleJurisdictionChange = useCallback((next: LatestJurisdictionFilter) => {
    setJurisdiction(next);
    setPage(1);
    if (next === "central") {
      setFilters((prev) => ({ ...prev, state: "" }));
    } else if (next === "state") {
      setFilters((prev) => ({ ...prev, ministry: "" }));
    }
  }, []);

  const handleFiltersChange = useCallback((next: LatestFiltersState) => {
    setFilters(next);
    setPage(1);
  }, []);

  const handleResetAll = useCallback(() => {
    setJurisdiction("all");
    setSearchInput("");
    setAppliedSearch("");
    setFilters({
      state: "",
      status: "",
      eventCategory: "",
      ministry: "",
      dateFrom: "",
      dateTo: "",
      sortBy: "introduction_date",
      sortOrder: "desc",
    });
    setPage(1);
  }, []);

  const handleOpenQuarantine = useCallback(async () => {
    if (!effectiveViewerAccess.isAdmin) return;
    setQuarantineOpen(true);
    setQuarantineLoading(true);
    try {
      const res = await monitoringApi.getQuarantine({ page: 1, limit: 50 });
      setQuarantineItems(res.items || []);
    } catch (err: unknown) {
      if (
        onAdminAuthFailure &&
        isApiError(err) &&
        (err.status === 401 || err.status === 403)
      ) {
        setQuarantineOpen(false);
        onAdminAuthFailure(err.status);
        return;
      }
      setQuarantineItems([]);
    } finally {
      setQuarantineLoading(false);
    }
  }, [effectiveViewerAccess.isAdmin, onAdminAuthFailure]);

  const handleInspectBill = useCallback((bill: LatestBillItem) => {
    setDrawerTab("overview");
    setDrawerBill(bill);
  }, []);

  const handleAddToWatchlist = useCallback((bill: LatestBillItem) => {
    setWatchlistBill(toWatchlistSummary(bill));
  }, []);

  const items = response?.items || [];
  const metrics = response?.metrics || null;
  const sourceHealth = response?.source_health || null;
  const totalMatching = response?.total ?? 0;
  const totalPages = response?.pages ?? 1;

  const sourceMap = useMemo<SourceLookupMap>(() => {
    const map: SourceLookupMap = {};
    for (const s of sourceHealth?.sources || []) {
      map[s.source_id] = s;
    }
    return map;
  }, [sourceHealth?.sources]);

  const hasActiveFilters = Boolean(
    appliedSearch ||
      jurisdiction !== "all" ||
      filters.state ||
      filters.status ||
      filters.eventCategory ||
      filters.ministry ||
      filters.dateFrom ||
      filters.dateTo
  );

  return (
    <div
      style={{ backgroundColor: "var(--lb-canvas)" }}
      className="lb-root -mt-[68px] pt-[92px] pb-[76px] min-h-screen transition-colors"
    >
      <div className="mx-auto w-full max-w-[1360px] px-[16px] sm:px-[24px] lg:px-[36px] space-y-[22px]">
        {/* Optional Admin Operational Strip (rendered ONLY inside admin-guarded /live-discovery) */}
        {effectiveViewerAccess.isAdmin &&
          adminOperationalContext?.topSlot?.({
            openQuarantine: handleOpenQuarantine,
            toggleSourceDiagnostics: () => setCoverageExpanded((prev) => !prev),
            quarantinedCount:
              adminQuarantinedCount || metrics?.quarantined_count || 0,
            sourceHealthExpanded: coverageExpanded,
          })}

        {/* 1. Editorial Header, Perspective Switcher & Hairline Coverage Ribbon */}
        <LatestBillsHeader
          metrics={metrics}
          sourceHealth={sourceHealth}
          loading={loading}
          activePersona={activePersona}
          onSelectPersona={handleSelectPersona}
          coverageExpanded={coverageExpanded}
          onToggleCoverage={() => setCoverageExpanded((prev) => !prev)}
          coveragePanelId={coveragePanelId}
        />

        {/* 2. Progressive Source Transparency & Coverage Disclosure (Expandable) */}
        <SourceHealthMonitor
          panelId={coveragePanelId}
          sourceHealth={sourceHealth}
          adminSourceHealth={effectiveViewerAccess.isAdmin ? adminSourceHealth : null}
          quarantinedCount={
            effectiveViewerAccess.isAdmin
              ? adminQuarantinedCount || metrics?.quarantined_count || 0
              : 0
          }
          expanded={coverageExpanded}
          onClose={() => setCoverageExpanded(false)}
          viewerAccess={effectiveViewerAccess}
          onOpenQuarantine={
            effectiveViewerAccess.isAdmin ? handleOpenQuarantine : undefined
          }
        />

        {/* 3. Unavailability Banner (Only when portals are OFFLINE / UNVERIFIED) */}
        {sourceHealth && !coverageExpanded && (
          <LatestPartialOutageNotice
            sourceHealth={sourceHealth}
            onInspectSources={() => setCoverageExpanded(true)}
          />
        )}

        {/* 4. Discovery Controls: Jurisdiction, Search, Status, Date Filters & Sort */}
        <LatestDiscoveryControls
          jurisdiction={jurisdiction}
          onJurisdictionChange={handleJurisdictionChange}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          filters={filters}
          onFiltersChange={handleFiltersChange}
          onResetAll={handleResetAll}
          metrics={metrics}
          matchingTotal={totalMatching}
          isFetching={isRefreshing}
        />

        {/* 5. Main Legislative Developments Feed */}
        <section
          aria-label="Latest legislative developments list"
          className={cn(
            "transition-opacity duration-200",
            isRefreshing && "opacity-65"
          )}
        >
          {loading ? (
            <LatestLoadingSkeleton viewMode={viewMode} />
          ) : error ? (
            <LatestErrorState
              message={error}
              onRetry={() => setReloadNonce((n) => n + 1)}
            />
          ) : items.length === 0 ? (
            <LatestEmptyState
              hasFilters={hasActiveFilters}
              onResetFilters={handleResetAll}
              sourceHealth={sourceHealth}
              onInspectSources={() => setCoverageExpanded(true)}
            />
          ) : (
            <div className="space-y-[22px]">
              {viewMode === "timeline" && (
                <LatestTimelineView
                  items={items}
                  sourceMap={sourceMap}
                  onInspectBill={handleInspectBill}
                  onAddToWatchlist={handleAddToWatchlist}
                />
              )}

              {viewMode === "cards" && (
                <LatestCardsView
                  items={items}
                  sourceMap={sourceMap}
                  onInspectBill={handleInspectBill}
                  onAddToWatchlist={handleAddToWatchlist}
                />
              )}

              {viewMode === "table" && (
                <LatestTableView
                  items={items}
                  sourceMap={sourceMap}
                  onInspectBill={handleInspectBill}
                  onAddToWatchlist={handleAddToWatchlist}
                />
              )}

              <LatestPagination
                page={page}
                pages={totalPages}
                total={totalMatching}
                limit={PAGE_LIMIT}
                onPageChange={(next) => {
                  setPage(next);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
            </div>
          )}
        </section>

        {/* 6. Concise Editorial Disclosure Footer */}
        <footer className="pt-[22px] border-t border-[var(--lb-border-subtle)] grid grid-cols-1 md:grid-cols-2 gap-[18px] text-[12px] leading-[1.65] text-[var(--lb-text-muted)]">
          <div>
            <p className="font-semibold text-[var(--lb-text-secondary)] mb-[4px]">
              Official Dates &amp; Source Attribution
            </p>
            <p>
              Introduction, publication, passage, assent, and gazette dates reflect official
              records published by Parliament or State Assemblies. Where an official portal omits
              a date, Seance marks it as unpublished rather than estimating it.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[var(--lb-text-secondary)] mb-[4px]">
              Analytical Scope &amp; National Coverage
            </p>
            <p>
              Developments on this page belong to Seance&apos;s Live Legislative Knowledge Layer
              and remain separate from frozen quantitative market models. State Assembly bills
              provide qualitative intelligence only (zero stock predictions). Active monitoring
              covers Central Parliament and 4 States (AP, KA, KL, TS); 24 remaining States are not
              yet connected.
            </p>
          </div>
        </footer>
      </div>

      {/* Enriched Slide-Over Bill Detail Experience */}
      <LatestBillDetailDrawer
        key={drawerBill ? `${drawerBill.record_id}-${drawerTab}` : "closed"}
        bill={drawerBill}
        initialTab={drawerTab}
        activePersona={activePersona}
        sourceMap={sourceMap}
        viewerAccess={effectiveViewerAccess}
        onClose={() => setDrawerBill(null)}
        onAddToWatchlist={handleAddToWatchlist}
      />

      {/* Watchlist Subscription Modal */}
      {watchlistBill && (
        <WatchlistModal
          isOpen={true}
          onClose={() => setWatchlistBill(null)}
          bill={watchlistBill}
        />
      )}

      {/* Administrator-Only Quarantine Audit Queue Modal */}
      {effectiveViewerAccess.isAdmin && (
        <LatestQuarantineModal
          isOpen={quarantineOpen}
          onClose={() => setQuarantineOpen(false)}
          items={quarantineItems}
          loading={quarantineLoading}
        />
      )}
    </div>
  );
}
