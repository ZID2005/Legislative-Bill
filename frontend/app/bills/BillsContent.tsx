/**
 * app/bills/BillsContent.tsx
 * ==========================
 * Task 1.19 — Seance Legislative Directory Redesign.
 *
 * Preserves 100% of authoritative legislative records, API contracts,
 * statutory firewalls, sorting, pagination, search, table/cards views,
 * and dossier navigation while elevating visual hierarchy, typography,
 * responsive layout, and dual-theme (Mercury Dark + Seance Light) parity.
 */

"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { billsApi } from "@/lib/api/bills";
import type { BillSummaryItem, PaginatedResponse } from "@/types/api";
import { ErrorState } from "@/components/ui/Skeleton";
import { DirectoryHeader } from "@/components/bills/directory/DirectoryHeader";
import {
  JurisdictionSegmentedNav,
  type JurisdictionSegmentValue,
} from "@/components/bills/directory/JurisdictionSegmentedNav";
import {
  DirectorySearchAndFilters,
  type DirectoryFiltersState,
} from "@/components/bills/directory/DirectorySearchAndFilters";
import {
  DirectoryTableView,
  type TableSortColumn,
} from "@/components/bills/directory/DirectoryTableView";
import { DirectoryCardsView } from "@/components/bills/directory/DirectoryCardsView";
import {
  DirectoryEmptyState,
  DirectoryLoadingSkeleton,
  DirectoryPagination,
  DirectoryStateBoundaryNotice,
} from "@/components/bills/directory/DirectorySupportViews";

const LIMIT = 25;
const SEARCH_DEBOUNCE_MS = 180;

function normalizeJurisdiction(raw: string | null | undefined): JurisdictionSegmentValue {
  if (!raw) return "";
  const lower = raw.trim().toLowerCase();
  if (lower === "central" || lower === "state") return lower;
  return "";
}

function normalizeSortBy(
  raw: string | null | undefined
): DirectoryFiltersState["sortBy"] {
  if (raw === "year" || raw === "title" || raw === "introduction_date") {
    return raw;
  }
  return "introduction_date";
}

function normalizeSortOrder(
  raw: string | null | undefined
): DirectoryFiltersState["sortOrder"] {
  return raw === "asc" ? "asc" : "desc";
}

export default function BillsContent() {
  const router = useRouter();
  const pathname = usePathname() || "/bills";
  const searchParams = useSearchParams();

  // Safely read initial URL query parameters (resilient in isolated unit tests)
  const initialQuery =
    searchParams?.get("q") ?? searchParams?.get("search") ?? "";
  const initialJurisdiction = normalizeJurisdiction(
    searchParams?.get("jurisdiction")
  );
  const initialView =
    searchParams?.get("view") === "cards" || searchParams?.get("view") === "grid"
      ? "grid"
      : "table";
  const initialPage = Math.max(
    1,
    parseInt(searchParams?.get("page") || "1", 10) || 1
  );

  const [jurisdiction, setJurisdiction] =
    useState<JurisdictionSegmentValue>(initialJurisdiction);
  const [searchInput, setSearchInput] = useState<string>(initialQuery);
  const [appliedSearch, setAppliedSearch] = useState<string>(
    initialQuery.trim()
  );
  const [viewMode, setViewMode] = useState<"table" | "grid">(initialView);
  const [page, setPage] = useState<number>(initialPage);

  const [filters, setFilters] = useState<DirectoryFiltersState>({
    status: searchParams?.get("status") ?? "",
    modelingEligibility: searchParams?.get("modeling_eligibility") ?? "",
    state: searchParams?.get("state") ?? "",
    hasExposure: searchParams?.get("has_company_exposure") ?? "",
    sortBy: normalizeSortBy(searchParams?.get("sort_by")),
    sortOrder: normalizeSortOrder(searchParams?.get("sort_order")),
  });

  const [tableSortColumn, setTableSortColumn] =
    useState<TableSortColumn>(null);
  const [tableSortDirection, setTableSortDirection] = useState<"asc" | "desc">(
    "desc"
  );

  const [data, setData] = useState<PaginatedResponse<BillSummaryItem> | null>(
    null
  );
  const [totalIndexed, setTotalIndexed] = useState<number | null>(null);
  const [resolvedKey, setResolvedKey] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [navigatingBillId, setNavigatingBillId] = useState<string | null>(null);

  const lastSyncedQueryRef = useRef<string>(searchParams?.toString() ?? "");

  // Respond to external browser Back / Forward URL changes
  const serializedSearchParams = searchParams?.toString() ?? "";
  useEffect(() => {
    if (serializedSearchParams === lastSyncedQueryRef.current) return;
    lastSyncedQueryRef.current = serializedSearchParams;

    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const sp = new URLSearchParams(serializedSearchParams);
      const nextQ = sp.get("q") ?? sp.get("search") ?? "";
      setJurisdiction(normalizeJurisdiction(sp.get("jurisdiction")));
      setSearchInput(nextQ);
      setAppliedSearch(nextQ.trim());
      setViewMode(
        sp.get("view") === "cards" || sp.get("view") === "grid"
          ? "grid"
          : "table"
      );
      setPage(Math.max(1, parseInt(sp.get("page") || "1", 10) || 1));
      setFilters({
        status: sp.get("status") ?? "",
        modelingEligibility: sp.get("modeling_eligibility") ?? "",
        state: sp.get("state") ?? "",
        hasExposure: sp.get("has_company_exposure") ?? "",
        sortBy: normalizeSortBy(sp.get("sort_by")),
        sortOrder: normalizeSortOrder(sp.get("sort_order")),
      });
    });

    return () => {
      cancelled = true;
    };
  }, [serializedSearchParams]);

  // Debounce search typing smoothly
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedSearch) return;
    const timer = setTimeout(() => {
      setAppliedSearch(trimmed);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput, appliedSearch]);

  // Synchronize active directory state to URL query parameters
  useEffect(() => {
    if (!router?.replace) return;
    const params = new URLSearchParams();
    if (jurisdiction) params.set("jurisdiction", jurisdiction);
    if (appliedSearch) params.set("q", appliedSearch);
    if (filters.status) params.set("status", filters.status);
    if (filters.modelingEligibility) {
      params.set("modeling_eligibility", filters.modelingEligibility);
    }
    if (filters.state) params.set("state", filters.state);
    if (filters.hasExposure) {
      params.set("has_company_exposure", filters.hasExposure);
    }
    if (filters.sortBy !== "introduction_date") {
      params.set("sort_by", filters.sortBy);
    }
    if (filters.sortOrder !== "desc") {
      params.set("sort_order", filters.sortOrder);
    }
    if (viewMode === "grid") {
      params.set("view", "cards");
    }
    if (page > 1) {
      params.set("page", String(page));
    }

    const qs = params.toString();
    if (qs !== lastSyncedQueryRef.current) {
      lastSyncedQueryRef.current = qs;
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
  }, [
    jurisdiction,
    appliedSearch,
    filters,
    viewMode,
    page,
    pathname,
    router,
  ]);

  const isFiltered = Boolean(
    jurisdiction ||
      appliedSearch ||
      filters.status ||
      filters.modelingEligibility ||
      filters.state ||
      filters.hasExposure
  );

  // Fetch authoritative unfiltered total once if user landed directly on a filtered URL
  useEffect(() => {
    if (!isFiltered || totalIndexed !== null) return;
    let cancelled = false;
    billsApi
      .listBills({ page: 1, limit: 1 })
      .then((res) => {
        if (!cancelled && typeof res?.total === "number") {
          setTotalIndexed(res.total);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isFiltered, totalIndexed]);

  const currentRequestKey = useMemo(
    () =>
      JSON.stringify({
        page,
        appliedSearch,
        jurisdiction,
        filters,
        retryNonce,
      }),
    [page, appliedSearch, jurisdiction, filters, retryNonce]
  );

  const loading = resolvedKey !== currentRequestKey;

  // Main legislative directory query
  useEffect(() => {
    let cancelled = false;

    const requestParams: Record<string, string | number | boolean | undefined> =
      {
        page,
        limit: LIMIT,
        search: appliedSearch || undefined,
        jurisdiction: jurisdiction || undefined,
        status: filters.status || undefined,
        modeling_eligibility: filters.modelingEligibility || undefined,
        state: filters.state || undefined,
        has_company_exposure:
          filters.hasExposure === "true"
            ? true
            : filters.hasExposure === "false"
            ? false
            : undefined,
      };

    if (
      filters.sortBy !== "introduction_date" ||
      filters.sortOrder !== "desc"
    ) {
      requestParams.sort_by = filters.sortBy;
      requestParams.sort_order = filters.sortOrder;
    }

    billsApi
      .listBills(requestParams)
      .then((res) => {
        if (cancelled) return;
        setError(null);
        setData(res);
        setResolvedKey(currentRequestKey);
        if (!isFiltered && typeof res?.total === "number") {
          setTotalIndexed(res.total);
        }
      })
      .catch((err: { userMessage?: string } | null) => {
        if (cancelled) return;
        setError(err?.userMessage ?? "Failed to load bills directory.");
        setResolvedKey(currentRequestKey);
      });

    return () => {
      cancelled = true;
    };
  }, [
    currentRequestKey,
    page,
    appliedSearch,
    jurisdiction,
    filters,
    isFiltered,
  ]);

  const handleJurisdictionChange = useCallback(
    (next: JurisdictionSegmentValue) => {
      setJurisdiction(next);
      setPage(1);
      // Clear specific state filter if switching to Central Parliament
      if (next === "central" && filters.state) {
        setFilters((prev) => ({ ...prev, state: "" }));
      }
    },
    [filters.state]
  );

  const handleFilterChange = useCallback(
    (patch: Partial<DirectoryFiltersState>) => {
      setFilters((prev) => ({ ...prev, ...patch }));
      setPage(1);
      if (patch.sortBy || patch.sortOrder) {
        setTableSortColumn(null);
      }
      // If user picks a specific State while on Central Parliament, switch segment to State Assemblies
      if (patch.state && jurisdiction === "central") {
        setJurisdiction("state");
      }
    },
    [jurisdiction]
  );

  const handleSearchClear = useCallback(() => {
    setSearchInput("");
    setAppliedSearch("");
    setPage(1);
  }, []);

  const handleSearchCommitImmediate = useCallback(() => {
    setAppliedSearch(searchInput.trim());
    setPage(1);
  }, [searchInput]);

  const handleResetAll = useCallback(() => {
    setJurisdiction("");
    setSearchInput("");
    setAppliedSearch("");
    setFilters({
      status: "",
      modelingEligibility: "",
      state: "",
      hasExposure: "",
      sortBy: "introduction_date",
      sortOrder: "desc",
    });
    setTableSortColumn(null);
    setPage(1);
  }, []);

  const handleTableSortColumn = useCallback(
    (col: Exclude<TableSortColumn, null>) => {
      if (col === "title") {
        const nextOrder: "asc" | "desc" =
          filters.sortBy === "title" && filters.sortOrder === "asc"
            ? "desc"
            : "asc";
        setFilters((prev) => ({
          ...prev,
          sortBy: "title",
          sortOrder: nextOrder,
        }));
        setTableSortColumn("title");
        setTableSortDirection(nextOrder);
        setPage(1);
        return;
      }

      if (tableSortColumn === col) {
        setTableSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      } else {
        setTableSortColumn(col);
        setTableSortDirection("desc");
      }
    },
    [filters.sortBy, filters.sortOrder, tableSortColumn]
  );

  const handlePageChange = useCallback((nextPage: number) => {
    setPage(nextPage);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const isInitialLoading = loading && data === null;
  const isRefreshing =
    (loading && data !== null) || searchInput.trim() !== appliedSearch;

  const showStateBoundary = useMemo(
    () => jurisdiction === "state" || Boolean(filters.state),
    [jurisdiction, filters.state]
  );

  return (
    <div
      data-testid="bills-directory-page"
      style={{ backgroundColor: "var(--bd-canvas)" }}
      className="-mt-[68px] pt-[88px] pb-[64px] min-h-screen transition-colors duration-200"
    >
      <div className="mx-auto w-full max-w-[1440px] px-[16px] sm:px-[24px] lg:px-[32px] space-y-[20px]">
        {/* 1. Editorial Header */}
        <DirectoryHeader
          totalIndexed={totalIndexed}
          filteredTotal={data ? data.total : null}
          isFiltered={isFiltered}
          loading={isInitialLoading}
        />

        {/* 2. Segmented Jurisdiction Navigation + Discovery Search & Filters */}
        <section
          aria-label="Legislative discovery controls"
          className="bd-controls-enter relative z-[15] space-y-[14px]"
        >
          <JurisdictionSegmentedNav
            value={jurisdiction}
            onChange={handleJurisdictionChange}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
          />

          <DirectorySearchAndFilters
            searchInput={searchInput}
            onSearchInputChange={setSearchInput}
            onSearchClear={handleSearchClear}
            onSearchCommitImmediate={handleSearchCommitImmediate}
            filters={filters}
            onFilterChange={handleFilterChange}
            isRefreshing={isRefreshing}
          />
        </section>

        {/* 3. State Statutory Boundary Notice when browsing State Assemblies */}
        {showStateBoundary && (
          <DirectoryStateBoundaryNotice
            activeState={filters.state || undefined}
          />
        )}

        {/* 4. Initial Loading Skeleton */}
        {isInitialLoading && <DirectoryLoadingSkeleton viewMode={viewMode} />}

        {/* 5. Error State */}
        {error && (
          <ErrorState
            error={error}
            onRetry={() => setRetryNonce((n) => n + 1)}
          />
        )}

        {/* 6. Empty State */}
        {!isInitialLoading && !error && data && data.items.length === 0 && (
          <DirectoryEmptyState
            searchQuery={appliedSearch}
            isFiltered={isFiltered}
            onReset={handleResetAll}
          />
        )}

        {/* 7. Directory Results (Table View or Cards View) + Pagination */}
        {!error && data && data.items.length > 0 && (
          <div className="space-y-[18px]">
            {viewMode === "table" ? (
              <DirectoryTableView
                items={data.items}
                sortColumn={tableSortColumn}
                sortDirection={tableSortDirection}
                onSortColumn={handleTableSortColumn}
                navigatingBillId={navigatingBillId}
                onNavigateBill={setNavigatingBillId}
                isRefreshing={isRefreshing}
              />
            ) : (
              <DirectoryCardsView
                items={data.items}
                navigatingBillId={navigatingBillId}
                onNavigateBill={setNavigatingBillId}
                isRefreshing={isRefreshing}
              />
            )}

            <DirectoryPagination
              page={data.page}
              pages={data.pages}
              total={data.total}
              limit={data.limit}
              onPageChange={handlePageChange}
            />
          </div>
        )}
      </div>
    </div>
  );
}
