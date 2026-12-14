/**
 * components/bills/latest/LatestDiscoveryControls.tsx
 * ===================================================
 * Task 1.20B-B — Legislative Discovery Controls (Search, Jurisdiction,
 * Direct Status Filter, Date Filtering, Sorting, View Switcher & Reset).
 *
 * Every filter and facet option maps strictly to live backend data returned
 * by GET /api/v1/monitoring/latest-bills. Zero unbacked or cosmetic filters.
 */

"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CloseIcon, SpinnerIcon } from "@/components/ui/Icons";
import type {
  LatestBillsMetrics,
  LatestFiltersState,
  LatestJurisdictionFilter,
  LatestSortField,
  LatestViewMode,
} from "./types";
import { formatEventCategoryLabel, formatStatusLabel } from "./LatestIndicators";

export interface LatestDiscoveryControlsProps {
  jurisdiction: LatestJurisdictionFilter;
  onJurisdictionChange: (next: LatestJurisdictionFilter) => void;
  viewMode: LatestViewMode;
  onViewModeChange: (next: LatestViewMode) => void;
  searchInput: string;
  onSearchInputChange: (next: string) => void;
  filters: LatestFiltersState;
  onFiltersChange: (next: LatestFiltersState) => void;
  onResetAll: () => void;
  metrics?: LatestBillsMetrics | null;
  matchingTotal: number;
  isFetching?: boolean;
}

const JURISDICTION_SEGMENTS: Array<{
  value: LatestJurisdictionFilter;
  label: string;
  shortLabel: string;
}> = [
  { value: "all", label: "All Legislation", shortLabel: "All" },
  { value: "central", label: "Central Parliament", shortLabel: "Central" },
  { value: "state", label: "State Assemblies", shortLabel: "State" },
];

const SORT_OPTIONS: Array<{
  value: `${LatestSortField}:${"asc" | "desc"}`;
  label: string;
}> = [
  { value: "introduction_date:desc", label: "Latest Activity" },
  { value: "last_updated_at:desc", label: "Recently Updated" },
  { value: "discovered_at:desc", label: "Newest Tracked" },
  { value: "title:asc", label: "Title (A–Z)" },
];

const EVENT_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "All Activity Types" },
  { value: "NEWLY_INTRODUCED", label: "Newly Introduced" },
  { value: "NEWLY_DISCOVERED", label: "Newly Tracked" },
  { value: "RECENTLY_UPDATED", label: "Recently Updated" },
  { value: "STATUS_CHANGED", label: "Status Changed" },
  { value: "GAZETTE_NOTIFIED", label: "Gazette Notified" },
];

function computeRelativeDateISO(daysAgo: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function computeCurrentYearStartISO(): string {
  const year = new Date().getUTCFullYear();
  return `${year}-01-01`;
}

export function LatestDiscoveryControls({
  jurisdiction,
  onJurisdictionChange,
  viewMode,
  onViewModeChange,
  searchInput,
  onSearchInputChange,
  filters,
  onFiltersChange,
  onResetAll,
  metrics,
  matchingTotal,
  isFetching = false,
}: LatestDiscoveryControlsProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const popoverId = useId();
  const segmentRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // "/" keyboard shortcut to focus search, Escape closes popover
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && popoverOpen) {
        setPopoverOpen(false);
        return;
      }
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, [popoverOpen]);

  // Dismiss filters popover on click-outside
  useEffect(() => {
    if (!popoverOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [popoverOpen]);

  // Count filters inside the popover (State, Event Category, Ministry, Date range)
  const popoverFilterCount = [
    filters.state,
    filters.eventCategory,
    filters.ministry,
    filters.dateFrom,
    filters.dateTo,
  ].filter(Boolean).length;

  const hasAnyActiveFilter =
    popoverFilterCount > 0 ||
    Boolean(filters.status) ||
    jurisdiction !== "all" ||
    Boolean(searchInput.trim());

  const activeSegmentIndex = Math.max(
    0,
    JURISDICTION_SEGMENTS.findIndex((s) => s.value === jurisdiction)
  );

  const handleSegmentKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % JURISDICTION_SEGMENTS.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + JURISDICTION_SEGMENTS.length) % JURISDICTION_SEGMENTS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = JURISDICTION_SEGMENTS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      onJurisdictionChange(JURISDICTION_SEGMENTS[nextIdx].value);
      segmentRefs.current[nextIdx]?.focus();
    }
  };

  const getSegmentCount = (val: LatestJurisdictionFilter): number | null => {
    if (!metrics) return null;
    if (val === "all") return metrics.total_discovered;
    if (val === "central") return metrics.central_count;
    return metrics.state_count;
  };

  const currentSortKey: `${LatestSortField}:${"asc" | "desc"}` = `${filters.sortBy}:${filters.sortOrder}`;

  const availableStates = metrics?.available_states || [];
  const availableStatuses = metrics?.available_statuses || [];
  const availableMinistries = metrics?.available_ministries || [];

  return (
    <section
      aria-label="Legislative discovery controls"
      className="lb-controls-enter space-y-[12px]"
    >
      {/* Row 1: Jurisdiction Segmented Nav + Count & View Switcher */}
      <div className="flex flex-col gap-[12px] lg:flex-row lg:items-center lg:justify-between">
        {/* Jurisdiction Segmented Control */}
        <div
          role="tablist"
          aria-label="Filter by jurisdiction"
          className="relative inline-grid grid-cols-3 p-[3.5px] rounded-[10px] border border-[var(--lb-border)] bg-[var(--lb-surface)] w-full lg:w-auto lg:min-w-[468px]"
        >
          {/* Sliding Cobalt Indicator */}
          <span
            aria-hidden="true"
            style={{
              width: "calc((100% - 7px) / 3)",
              transform: `translate3d(${activeSegmentIndex * 100}%, 0, 0)`,
            }}
            className="pointer-events-none absolute top-[3.5px] bottom-[3.5px] left-[3.5px] rounded-[7px] bg-[var(--lb-cobalt)] shadow-[var(--bd-shadow-cobalt)] transition-transform duration-200 ease-out"
          />

          {JURISDICTION_SEGMENTS.map((seg, idx) => {
            const active = seg.value === jurisdiction;
            const count = getSegmentCount(seg.value);
            return (
              <button
                key={seg.value}
                ref={(el) => {
                  segmentRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => onJurisdictionChange(seg.value)}
                onKeyDown={(e) => handleSegmentKeyDown(e, idx)}
                className={cn(
                  "relative z-10 inline-flex items-center justify-center gap-[6px] h-[34px] px-[10px] rounded-[7px] text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lb-cobalt)]",
                  active
                    ? "text-white"
                    : "text-[var(--lb-text-secondary)] hover:text-[var(--lb-text-primary)]"
                )}
              >
                <span className="hidden sm:inline">{seg.label}</span>
                <span className="sm:hidden">{seg.shortLabel}</span>
                {count !== null && (
                  <span
                    className={cn(
                      "font-mono text-[11px] px-[5px] py-[1px] rounded-[4px] tabular-nums",
                      active
                        ? "bg-white/20 text-white"
                        : "bg-[var(--lb-surface-elevated)] text-[var(--lb-text-muted)]"
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right: Matching Count + View Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between md:justify-end gap-[12px]">
          <span
            aria-live="polite"
            className="text-[12.5px] text-[var(--lb-text-muted)] tabular-nums"
          >
            Showing{" "}
            <strong className="font-mono font-semibold text-[var(--lb-text-primary)]">
              {matchingTotal}
            </strong>{" "}
            {matchingTotal === 1 ? "development" : "developments"}
          </span>

          <div
            role="group"
            aria-label="Choose presentation layout"
            className="inline-flex items-center p-[3px] rounded-[9px] border border-[var(--lb-border)] bg-[var(--lb-surface)]"
          >
            {(
              [
                {
                  id: "timeline" as LatestViewMode,
                  label: "Timeline",
                  icon: (
                    <svg
                      width={13.5}
                      height={13.5}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.85}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="6" cy="6" r="2.2" />
                      <circle cx="6" cy="18" r="2.2" />
                      <path d="M6 8.5v7" />
                      <path d="M12 6h8" />
                      <path d="M12 12h8" />
                      <path d="M12 18h6" />
                    </svg>
                  ),
                },
                {
                  id: "cards" as LatestViewMode,
                  label: "Cards",
                  icon: (
                    <svg
                      width={13.5}
                      height={13.5}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.85}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect x="3" y="4" width="7.5" height="7" rx="1.5" />
                      <rect x="13.5" y="4" width="7.5" height="7" rx="1.5" />
                      <rect x="3" y="13.5" width="7.5" height="6.5" rx="1.5" />
                      <rect x="13.5" y="13.5" width="7.5" height="6.5" rx="1.5" />
                    </svg>
                  ),
                },
                {
                  id: "table" as LatestViewMode,
                  label: "Table",
                  icon: (
                    <svg
                      width={13.5}
                      height={13.5}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.85}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <path d="M3 10h18" />
                      <path d="M9 10v10" />
                    </svg>
                  ),
                },
              ]
            ).map((opt) => {
              const active = viewMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onViewModeChange(opt.id)}
                  className={cn(
                    "inline-flex items-center gap-[5.5px] h-[29px] px-[10px] rounded-[6px] text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lb-cobalt)]",
                    active
                      ? "bg-[var(--lb-surface-elevated)] text-[var(--lb-text-primary)] shadow-2xs"
                      : "text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)]"
                  )}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Row 2: Search Input + Direct Status Filter + Sort + More Filters Popover */}
      <div className="flex flex-col gap-[10px] lg:flex-row lg:items-center">
        {/* Search Input */}
        <div className="bd-search-shell relative flex-1 flex items-center h-[42px] rounded-[10px] px-[12px] min-w-0">
          <svg
            width={15.5}
            height={15.5}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="text-[var(--lb-text-muted)] shrink-0 mr-[10px]"
          >
            <circle cx="11" cy="11" r="7.5" />
            <path d="m21 21-4.35-4.35" />
          </svg>

          <input
            ref={searchInputRef}
            type="search"
            value={searchInput}
            onChange={(e) => onSearchInputChange(e.target.value)}
            placeholder="Search by bill title, keyword, bill number, state, or ministry…"
            aria-label="Search latest legislative bills"
            className="w-full min-w-0 bg-transparent text-[13.5px] text-[var(--lb-text-primary)] placeholder:text-[var(--lb-text-muted)] focus:outline-none"
          />

          <div className="flex items-center gap-[6px] ml-[8px] shrink-0">
            {isFetching && (
              <SpinnerIcon size={14} className="text-[var(--lb-cobalt-text)]" />
            )}
            {searchInput ? (
              <button
                type="button"
                onClick={() => onSearchInputChange("")}
                aria-label="Clear search query"
                className="inline-flex h-[24px] w-[24px] items-center justify-center rounded-[6px] text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] hover:bg-[var(--lb-surface-elevated)] transition-colors cursor-pointer"
              >
                <CloseIcon size={12} />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="hidden sm:inline-flex items-center justify-center h-[21px] min-w-[21px] px-[5px] rounded-[5px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] font-mono text-[11px] text-[var(--lb-text-muted)]"
              >
                /
              </kbd>
            )}
          </div>
        </div>

        {/* Status Select + Sort Select + Date & Facet Filters Popover */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-[8px] shrink-0">
          {/* Direct Status Filter */}
          <div className="min-w-0">
            <label className="sr-only" htmlFor="latest-bills-status-quick">
              Filter by legislative status
            </label>
            <select
              id="latest-bills-status-quick"
              value={filters.status}
              onChange={(e) =>
                onFiltersChange({ ...filters, status: e.target.value })
              }
              className="w-full sm:w-auto h-[42px] px-[11px] rounded-[10px] border border-[var(--lb-border)] bg-[var(--lb-surface)] text-[12.5px] font-medium text-[var(--lb-text-primary)] hover:border-[var(--lb-border-strong)] focus:outline-none focus:border-[var(--lb-cobalt)] transition-colors cursor-pointer"
            >
              <option value="">All Statuses</option>
              {availableStatuses.map((st) => (
                <option key={st} value={st}>
                  {formatStatusLabel(st)}
                </option>
              ))}
            </select>
          </div>

          {/* Sort Select */}
          <div className="min-w-0">
            <label className="sr-only" htmlFor="latest-bills-sort">
              Sort legislative developments
            </label>
            <select
              id="latest-bills-sort"
              value={currentSortKey}
              onChange={(e) => {
                const [field, order] = e.target.value.split(":") as [
                  LatestSortField,
                  "asc" | "desc",
                ];
                onFiltersChange({ ...filters, sortBy: field, sortOrder: order });
              }}
              className="w-full sm:w-auto h-[42px] px-[11px] rounded-[10px] border border-[var(--lb-border)] bg-[var(--lb-surface)] text-[12.5px] font-medium text-[var(--lb-text-primary)] hover:border-[var(--lb-border-strong)] focus:outline-none focus:border-[var(--lb-cobalt)] transition-colors cursor-pointer"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Sort: {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* More Filters (Date, State, Ministry, Activity Type) */}
          <div ref={popoverRef} className="relative col-span-2 sm:col-span-1">
            <button
              type="button"
              onClick={() => setPopoverOpen((prev) => !prev)}
              aria-expanded={popoverOpen}
              aria-controls={popoverId}
              className={cn(
                "w-full sm:w-auto inline-flex items-center justify-center gap-[7px] h-[42px] px-[14px] rounded-[10px] border text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lb-cobalt)]",
                popoverFilterCount > 0 || popoverOpen
                  ? "border-[var(--lb-cobalt-border)] bg-[var(--lb-cobalt-soft)] text-[var(--lb-cobalt-text)]"
                  : "border-[var(--lb-border)] bg-[var(--lb-surface)] text-[var(--lb-text-primary)] hover:border-[var(--lb-border-strong)]"
              )}
            >
              <svg
                width={13.5}
                height={13.5}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
              <span>Filters &amp; Dates</span>
              {popoverFilterCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-[5px] rounded-full bg-[var(--lb-cobalt)] text-white font-mono text-[10.5px] font-semibold">
                  {popoverFilterCount}
                </span>
              )}
            </button>

            {popoverOpen && (
              <div
                id={popoverId}
                role="dialog"
                aria-label="Filter latest legislative developments"
                className="bd-popover bd-popover-enter absolute right-0 top-full mt-[8px] z-40 w-[min(368px,calc(100vw-32px))] max-h-[min(540px,68vh)] overflow-y-auto rounded-[12px] p-[16px] space-y-[14px]"
              >
                <div className="flex items-center justify-between pb-[10px] border-b border-[var(--lb-border-subtle)]">
                  <span className="text-[13px] font-semibold text-[var(--lb-text-primary)]">
                    Refine Developments
                  </span>
                  <button
                    type="button"
                    onClick={() => setPopoverOpen(false)}
                    aria-label="Close filters popover"
                    className="inline-flex h-[24px] w-[24px] items-center justify-center rounded-[6px] text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] hover:bg-[var(--lb-surface-elevated)] cursor-pointer"
                  >
                    <CloseIcon size={12} />
                  </button>
                </div>

                {/* Date Window Presets + Custom Dates */}
                <div className="space-y-[8px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11.5px] font-medium text-[var(--lb-text-muted)]">
                      Date Range
                    </span>
                    {(filters.dateFrom || filters.dateTo) && (
                      <button
                        type="button"
                        onClick={() =>
                          onFiltersChange({ ...filters, dateFrom: "", dateTo: "" })
                        }
                        className="text-[11px] font-medium text-[var(--lb-cobalt-text)] hover:underline cursor-pointer"
                      >
                        Clear dates
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-[6px]">
                    {[
                      { label: "Last 30d", from: computeRelativeDateISO(30) },
                      { label: "Last 90d", from: computeRelativeDateISO(90) },
                      { label: "This year", from: computeCurrentYearStartISO() },
                    ].map((preset) => {
                      const active = filters.dateFrom === preset.from && !filters.dateTo;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            onFiltersChange({
                              ...filters,
                              dateFrom: active ? "" : preset.from,
                              dateTo: "",
                            })
                          }
                          className={cn(
                            "h-[26px] px-[9px] rounded-[6px] border text-[11.5px] font-medium transition-colors cursor-pointer",
                            active
                              ? "border-[var(--lb-cobalt-border)] bg-[var(--lb-cobalt-soft)] text-[var(--lb-cobalt-text)]"
                              : "border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[var(--lb-text-secondary)] hover:text-[var(--lb-text-primary)]"
                          )}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-[10px]">
                    <div className="space-y-[4px]">
                      <label
                        htmlFor="lb-filter-date-from"
                        className="block text-[11px] text-[var(--lb-text-muted)]"
                      >
                        From Date
                      </label>
                      <input
                        id="lb-filter-date-from"
                        type="date"
                        value={filters.dateFrom}
                        onChange={(e) =>
                          onFiltersChange({ ...filters, dateFrom: e.target.value })
                        }
                        className="w-full h-[35px] px-[8px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[12px] text-[var(--lb-text-primary)] focus:outline-none focus:border-[var(--lb-cobalt)]"
                      />
                    </div>
                    <div className="space-y-[4px]">
                      <label
                        htmlFor="lb-filter-date-to"
                        className="block text-[11px] text-[var(--lb-text-muted)]"
                      >
                        To Date
                      </label>
                      <input
                        id="lb-filter-date-to"
                        type="date"
                        value={filters.dateTo}
                        onChange={(e) =>
                          onFiltersChange({ ...filters, dateTo: e.target.value })
                        }
                        className="w-full h-[35px] px-[8px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[12px] text-[var(--lb-text-primary)] focus:outline-none focus:border-[var(--lb-cobalt)]"
                      />
                    </div>
                  </div>
                </div>

                {/* State Legislature */}
                {availableStates.length > 0 && jurisdiction !== "central" && (
                  <div className="space-y-[5px]">
                    <label
                      htmlFor="lb-filter-state"
                      className="block text-[11.5px] font-medium text-[var(--lb-text-muted)]"
                    >
                      State Legislature
                    </label>
                    <select
                      id="lb-filter-state"
                      value={filters.state}
                      onChange={(e) =>
                        onFiltersChange({ ...filters, state: e.target.value })
                      }
                      className="w-full h-[36px] px-[10px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[12.5px] text-[var(--lb-text-primary)] focus:outline-none focus:border-[var(--lb-cobalt)]"
                    >
                      <option value="">All Monitored States</option>
                      {availableStates.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Legislative Status (also mirrored inside popover for keyboard/dialog workflows) */}
                {availableStatuses.length > 0 && (
                  <div className="space-y-[5px]">
                    <label
                      htmlFor="lb-filter-status"
                      className="block text-[11.5px] font-medium text-[var(--lb-text-muted)]"
                    >
                      Legislative Status
                    </label>
                    <select
                      id="lb-filter-status"
                      value={filters.status}
                      onChange={(e) =>
                        onFiltersChange({ ...filters, status: e.target.value })
                      }
                      className="w-full h-[36px] px-[10px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[12.5px] text-[var(--lb-text-primary)] focus:outline-none focus:border-[var(--lb-cobalt)]"
                    >
                      <option value="">All Statuses</option>
                      {availableStatuses.map((st) => (
                        <option key={st} value={st}>
                          {formatStatusLabel(st)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Ministry / Department */}
                {availableMinistries.length > 0 && jurisdiction !== "state" && (
                  <div className="space-y-[5px]">
                    <label
                      htmlFor="lb-filter-ministry"
                      className="block text-[11.5px] font-medium text-[var(--lb-text-muted)]"
                    >
                      Ministry / Department
                    </label>
                    <select
                      id="lb-filter-ministry"
                      value={filters.ministry}
                      onChange={(e) =>
                        onFiltersChange({ ...filters, ministry: e.target.value })
                      }
                      className="w-full h-[36px] px-[10px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[12.5px] text-[var(--lb-text-primary)] focus:outline-none focus:border-[var(--lb-cobalt)]"
                    >
                      <option value="">All Ministries</option>
                      {availableMinistries.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Activity Type */}
                <div className="space-y-[5px]">
                  <label
                    htmlFor="lb-filter-event"
                    className="block text-[11.5px] font-medium text-[var(--lb-text-muted)]"
                  >
                    Activity Type
                  </label>
                  <select
                    id="lb-filter-event"
                    value={filters.eventCategory}
                    onChange={(e) =>
                      onFiltersChange({ ...filters, eventCategory: e.target.value })
                    }
                    className="w-full h-[36px] px-[10px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[12.5px] text-[var(--lb-text-primary)] focus:outline-none focus:border-[var(--lb-cobalt)]"
                  >
                    {EVENT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between pt-[10px] border-t border-[var(--lb-border-subtle)]">
                  <button
                    type="button"
                    onClick={() => {
                      onResetAll();
                      setPopoverOpen(false);
                    }}
                    className="text-[12px] font-medium text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] transition-colors cursor-pointer"
                  >
                    Reset all
                  </button>
                  <button
                    type="button"
                    onClick={() => setPopoverOpen(false)}
                    className="h-[32px] px-[14px] rounded-[7px] bg-[var(--lb-cobalt)] hover:bg-[var(--lb-cobalt-hover)] text-white text-[12px] font-medium transition-colors cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Subtle Filtering / Search Progress Hairline */}
      <div
        aria-hidden="true"
        className="relative h-[2px] w-full overflow-hidden rounded-full bg-transparent"
      >
        {isFetching && (
          <div className="lb-refresh-bar absolute inset-y-0 left-0 w-[35%] rounded-full bg-[var(--lb-cobalt)]" />
        )}
      </div>

      {/* Active Filter Chips & Clear Reset */}
      {hasAnyActiveFilter && (
        <div
          aria-label="Active filters"
          className="flex flex-wrap items-center gap-[8px]"
        >
          {jurisdiction !== "all" && (
            <FilterChip
              label={`Jurisdiction: ${jurisdiction === "central" ? "Central Parliament" : "State Assemblies"}`}
              onRemove={() => onJurisdictionChange("all")}
            />
          )}
          {filters.status && (
            <FilterChip
              label={`Status: ${formatStatusLabel(filters.status)}`}
              onRemove={() => onFiltersChange({ ...filters, status: "" })}
            />
          )}
          {filters.state && (
            <FilterChip
              label={`State: ${filters.state}`}
              onRemove={() => onFiltersChange({ ...filters, state: "" })}
            />
          )}
          {filters.ministry && (
            <FilterChip
              label={`Ministry: ${filters.ministry}`}
              onRemove={() => onFiltersChange({ ...filters, ministry: "" })}
            />
          )}
          {filters.eventCategory && (
            <FilterChip
              label={`Activity: ${formatEventCategoryLabel(filters.eventCategory)}`}
              onRemove={() => onFiltersChange({ ...filters, eventCategory: "" })}
            />
          )}
          {filters.dateFrom && (
            <FilterChip
              label={`From: ${filters.dateFrom}`}
              onRemove={() => onFiltersChange({ ...filters, dateFrom: "" })}
            />
          )}
          {filters.dateTo && (
            <FilterChip
              label={`To: ${filters.dateTo}`}
              onRemove={() => onFiltersChange({ ...filters, dateTo: "" })}
            />
          )}
          {searchInput.trim() && (
            <FilterChip
              label={`Search: "${searchInput.trim()}"`}
              onRemove={() => onSearchInputChange("")}
            />
          )}

          <button
            type="button"
            onClick={onResetAll}
            data-testid="clear-all-filters-btn"
            className="text-[12px] font-medium text-[var(--lb-cobalt-text)] hover:underline ml-[4px] cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      )}
    </section>
  );
}

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-[6px] h-[26px] pl-[10px] pr-[6px] rounded-full border border-[var(--lb-cobalt-border)] bg-[var(--lb-cobalt-soft)] text-[11.5px] font-medium text-[var(--lb-cobalt-text)]">
      <span>{label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label} filter`}
        className="inline-flex h-[16px] w-[16px] items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
      >
        <CloseIcon size={10} />
      </button>
    </span>
  );
}
