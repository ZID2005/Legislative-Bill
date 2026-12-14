/**
 * components/bills/directory/DirectorySearchAndFilters.tsx
 * ========================================================
 * Task 1.19 — Prominent Legislative Discovery Search & Real-Data Filter Popover.
 *
 * Exposes ONLY filters backed by real indexed records and existing
 * GET /api/v1/bills backend semantics:
 *   - Search (Act/Bill title, bill number, ministry, or identifier)
 *   - Legislative Status (passed_both, introduced, in_committee, draft)
 *   - Modeling Eligibility (ELIGIBLE, CONDITIONALLY_ELIGIBLE, NOT_ELIGIBLE)
 *   - State Assembly (Andhra Pradesh, Karnataka, Kerala, Telangana)
 *   - Exposure Availability (has_company_exposure: true | false)
 *   - Backend Sort Order (introduction_date, year, title)
 */

"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  CloseIcon,
  FilterIcon,
  SearchIcon,
  SpinnerIcon,
  ChevronDownIcon,
} from "@/components/ui/Icons";

export interface DirectoryFiltersState {
  status: string;
  modelingEligibility: string;
  state: string;
  hasExposure: string; // "" | "true" | "false"
  sortBy: "introduction_date" | "year" | "title";
  sortOrder: "asc" | "desc";
}

export const SUPPORTED_STATUS_OPTIONS = [
  { value: "", label: "All Legislative Stages" },
  { value: "passed_both", label: "Passed Both Houses" },
  { value: "introduced", label: "Introduced" },
  { value: "in_committee", label: "In Committee" },
  { value: "draft", label: "Draft" },
];

export const SUPPORTED_ELIGIBILITY_OPTIONS = [
  { value: "", label: "All Modeling Tiers" },
  { value: "ELIGIBLE", label: "Level 1 · Market Modelled" },
  {
    value: "CONDITIONALLY_ELIGIBLE",
    label: "Level 2 · State Statutory (Conditional)",
  },
  { value: "NOT_ELIGIBLE", label: "Level 2 · Statutory Intelligence Only" },
];

export const SUPPORTED_STATE_OPTIONS = [
  { value: "", label: "All Covered States" },
  { value: "Andhra Pradesh", label: "Andhra Pradesh" },
  { value: "Karnataka", label: "Karnataka" },
  { value: "Kerala", label: "Kerala" },
  { value: "Telangana", label: "Telangana" },
];

export const SUPPORTED_EXPOSURE_OPTIONS = [
  { value: "", label: "All Exposure Levels" },
  { value: "true", label: "With Corporate Exposures" },
  { value: "false", label: "Zero Mapped Exposures" },
];

export const SUPPORTED_SORT_OPTIONS = [
  { value: "introduction_date:desc", label: "Newest Introduced" },
  { value: "year:desc", label: "Year (Newest First)" },
  { value: "year:asc", label: "Year (Oldest First)" },
  { value: "title:asc", label: "Title (A–Z)" },
  { value: "title:desc", label: "Title (Z–A)" },
];

export interface DirectorySearchAndFiltersProps {
  searchInput: string;
  onSearchInputChange: (val: string) => void;
  onSearchClear: () => void;
  onSearchCommitImmediate: () => void;
  filters: DirectoryFiltersState;
  onFilterChange: (patch: Partial<DirectoryFiltersState>) => void;
  isRefreshing: boolean;
}

export function DirectorySearchAndFilters({
  searchInput,
  onSearchInputChange,
  onSearchClear,
  onSearchCommitImmediate,
  filters,
  onFilterChange,
  isRefreshing,
}: DirectorySearchAndFiltersProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();

  // Keyboard "/" shortcut focuses search when not inside an input/textarea/select
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          (active as HTMLElement).isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, []);

  // Close filter popover on Escape or outside click
  useEffect(() => {
    if (!popoverOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPopoverOpen(false);
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        setPopoverOpen(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [popoverOpen]);

  const secondaryFilterCount =
    (filters.status ? 1 : 0) +
    (filters.modelingEligibility ? 1 : 0) +
    (filters.state ? 1 : 0) +
    (filters.hasExposure ? 1 : 0);

  const sortCombined = `${filters.sortBy}:${filters.sortOrder}`;

  return (
    <div>
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-[10px]">
        {/* Prominent Search Discovery Control */}
        <div className="bd-search-shell relative w-full md:flex-1 min-w-0 flex items-center h-[44px] min-h-[44px] rounded-[10px]">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[14px] inline-flex items-center text-[var(--bd-text-muted)]"
          >
            <SearchIcon size={16} />
          </span>

          <input
            ref={inputRef}
            id="bills-search"
            type="search"
            value={searchInput}
            onChange={(e) => onSearchInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onSearchCommitImmediate();
              } else if (e.key === "Escape" && searchInput) {
                e.preventDefault();
                onSearchClear();
              }
            }}
            placeholder="Search by Act or Bill title, bill number, ministry, or identifier..."
            aria-label="Search legislative enactments by title, bill number, ministry, or identifier"
            className="w-full h-full bg-transparent pl-[40px] pr-[88px] text-[14px] text-[var(--bd-text-primary)] placeholder:text-[var(--bd-text-muted)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />

          <div className="absolute right-[10px] flex items-center gap-[6px]">
            {isRefreshing && (
              <span
                role="status"
                aria-label="Updating legislative results"
                className="inline-flex items-center text-[var(--bd-cobalt-text)]"
              >
                <SpinnerIcon size={14} />
              </span>
            )}

            {searchInput ? (
              <button
                type="button"
                onClick={() => {
                  onSearchClear();
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="inline-flex items-center gap-[4px] h-[26px] px-[8px] rounded-[6px] bg-[var(--bd-surface-elevated)] border border-[var(--bd-border)] text-[11.5px] font-medium text-[var(--bd-text-secondary)] hover:text-[var(--bd-text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]"
              >
                <CloseIcon size={11} />
                <span>Clear</span>
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="hidden sm:inline-flex items-center justify-center h-[22px] min-w-[22px] px-[6px] rounded-[5px] border border-[var(--bd-border)] bg-[var(--bd-surface-elevated)] font-mono text-[11px] text-[var(--bd-text-muted)] select-none"
              >
                /
              </kbd>
            )}
          </div>
        </div>

        {/* Secondary Discovery Controls: Sort + Filter Popover */}
        <div className="flex items-center gap-[10px] shrink-0">
          {/* Sort Selector */}
          <div className="relative flex-1 sm:flex-initial">
            <label htmlFor="bills-sort-select" className="sr-only">
              Sort legislative records
            </label>
            <select
              id="bills-sort-select"
              value={sortCombined}
              onChange={(e) => {
                const [sb, so] = e.target.value.split(":") as [
                  DirectoryFiltersState["sortBy"],
                  DirectoryFiltersState["sortOrder"],
                ];
                onFilterChange({ sortBy: sb, sortOrder: so });
              }}
              style={{
                backgroundColor: "var(--bd-input-bg)",
                borderColor: "var(--bd-border)",
                color: "var(--bd-text-primary)",
              }}
              className="w-full sm:w-auto appearance-none h-[44px] pl-[14px] pr-[34px] rounded-[10px] border text-[13px] font-medium cursor-pointer transition-colors hover:border-[var(--bd-border-strong)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]"
            >
              {SUPPORTED_SORT_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  style={{
                    backgroundColor: "var(--bd-surface)",
                    color: "var(--bd-text-primary)",
                  }}
                >
                  {opt.label}
                </option>
              ))}
            </select>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-[12px] top-1/2 -translate-y-1/2 text-[var(--bd-text-muted)]"
            >
              <ChevronDownIcon size={14} />
            </span>
          </div>

          {/* Filter Popover Trigger & Dialog */}
          <div ref={popoverRef} className="relative">
            <button
              type="button"
              onClick={() => setPopoverOpen((prev) => !prev)}
              aria-expanded={popoverOpen}
              aria-controls={popoverId}
              aria-haspopup="dialog"
              style={{
                backgroundColor:
                  secondaryFilterCount > 0
                    ? "var(--bd-cobalt-soft)"
                    : "var(--bd-input-bg)",
                borderColor:
                  secondaryFilterCount > 0
                    ? "var(--bd-cobalt-border)"
                    : "var(--bd-border)",
              }}
              className={cn(
                "inline-flex items-center gap-[8px] h-[44px] px-[14px] rounded-[10px] border text-[13px] font-medium whitespace-nowrap cursor-pointer transition-all duration-200",
                "hover:border-[var(--bd-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]",
                secondaryFilterCount > 0
                  ? "text-[var(--bd-cobalt-text)] font-semibold"
                  : "text-[var(--bd-text-primary)]"
              )}
            >
              <FilterIcon size={14} />
              <span>Filters</span>
              {secondaryFilterCount > 0 && (
                <span
                  style={{ backgroundColor: "var(--bd-cobalt)" }}
                  className="inline-flex items-center justify-center h-[19px] min-w-[19px] px-[5px] rounded-full font-mono text-[11px] font-semibold text-white tabular-nums"
                >
                  {secondaryFilterCount}
                </span>
              )}
            </button>

            {popoverOpen && (
              <div
                id={popoverId}
                role="dialog"
                aria-label="Filter legislative directory"
                className="bd-popover bd-popover-enter absolute right-0 top-full mt-[8px] z-40 w-[308px] sm:w-[348px] rounded-[12px] p-[16px]"
              >
                <div className="flex items-center justify-between pb-[12px] border-b border-[var(--bd-border-subtle)]">
                  <div>
                    <h2 className="text-[13.5px] font-semibold text-[var(--bd-text-primary)]">
                      Refine Legislative Index
                    </h2>
                    <p className="text-[11.5px] text-[var(--bd-text-muted)] mt-[1px]">
                      Filter by verified stage, state, tier, or exposure
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPopoverOpen(false)}
                    aria-label="Close filter panel"
                    className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[6px] text-[var(--bd-text-muted)] hover:text-[var(--bd-text-primary)] hover:bg-[var(--bd-surface-elevated)] transition-colors cursor-pointer"
                  >
                    <CloseIcon size={14} />
                  </button>
                </div>

                <div className="mt-[14px] space-y-[12px]">
                  {/* Legislative Status */}
                  <div>
                    <label
                      htmlFor="bd-filter-status"
                      className="block text-[11.5px] font-semibold text-[var(--bd-text-secondary)] mb-[5px]"
                    >
                      Legislative Status
                    </label>
                    <select
                      id="bd-filter-status"
                      value={filters.status}
                      onChange={(e) =>
                        onFilterChange({ status: e.target.value })
                      }
                      style={{
                        backgroundColor: "var(--bd-surface-elevated)",
                        borderColor: "var(--bd-border)",
                        color: "var(--bd-text-primary)",
                      }}
                      className="w-full h-[38px] px-[10px] rounded-[8px] border text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]"
                    >
                      {SUPPORTED_STATUS_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Modeling Eligibility */}
                  <div>
                    <label
                      htmlFor="bd-filter-eligibility"
                      className="block text-[11.5px] font-semibold text-[var(--bd-text-secondary)] mb-[5px]"
                    >
                      Modeling Eligibility
                    </label>
                    <select
                      id="bd-filter-eligibility"
                      value={filters.modelingEligibility}
                      onChange={(e) =>
                        onFilterChange({ modelingEligibility: e.target.value })
                      }
                      style={{
                        backgroundColor: "var(--bd-surface-elevated)",
                        borderColor: "var(--bd-border)",
                        color: "var(--bd-text-primary)",
                      }}
                      className="w-full h-[38px] px-[10px] rounded-[8px] border text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]"
                    >
                      {SUPPORTED_ELIGIBILITY_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* State Assembly */}
                  <div>
                    <label
                      htmlFor="bd-filter-state"
                      className="block text-[11.5px] font-semibold text-[var(--bd-text-secondary)] mb-[5px]"
                    >
                      State Assembly
                    </label>
                    <select
                      id="bd-filter-state"
                      value={filters.state}
                      onChange={(e) =>
                        onFilterChange({ state: e.target.value })
                      }
                      style={{
                        backgroundColor: "var(--bd-surface-elevated)",
                        borderColor: "var(--bd-border)",
                        color: "var(--bd-text-primary)",
                      }}
                      className="w-full h-[38px] px-[10px] rounded-[8px] border text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]"
                    >
                      {SUPPORTED_STATE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Corporate Exposure Availability */}
                  <div>
                    <label
                      htmlFor="bd-filter-exposure"
                      className="block text-[11.5px] font-semibold text-[var(--bd-text-secondary)] mb-[5px]"
                    >
                      Corporate Exposure
                    </label>
                    <select
                      id="bd-filter-exposure"
                      value={filters.hasExposure}
                      onChange={(e) =>
                        onFilterChange({ hasExposure: e.target.value })
                      }
                      style={{
                        backgroundColor: "var(--bd-surface-elevated)",
                        borderColor: "var(--bd-border)",
                        color: "var(--bd-text-primary)",
                      }}
                      className="w-full h-[38px] px-[10px] rounded-[8px] border text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]"
                    >
                      {SUPPORTED_EXPOSURE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-[16px] pt-[12px] border-t border-[var(--bd-border-subtle)] flex items-center justify-between gap-[8px]">
                  <button
                    type="button"
                    disabled={secondaryFilterCount === 0}
                    onClick={() =>
                      onFilterChange({
                        status: "",
                        modelingEligibility: "",
                        state: "",
                        hasExposure: "",
                      })
                    }
                    className={cn(
                      "text-[12px] font-medium transition-colors",
                      secondaryFilterCount > 0
                        ? "text-[var(--bd-text-secondary)] hover:text-[var(--bd-text-primary)] cursor-pointer"
                        : "text-[var(--bd-text-muted)] opacity-45 cursor-not-allowed"
                    )}
                  >
                    Reset filters
                  </button>

                  <button
                    type="button"
                    onClick={() => setPopoverOpen(false)}
                    style={{
                      backgroundColor: "var(--bd-cobalt)",
                      boxShadow: "var(--bd-shadow-cobalt)",
                    }}
                    className="inline-flex items-center justify-center h-[32px] px-[14px] rounded-[7px] text-[12.5px] font-semibold text-white cursor-pointer hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
