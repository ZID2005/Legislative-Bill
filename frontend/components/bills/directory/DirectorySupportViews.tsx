/**
 * components/bills/directory/DirectorySupportViews.tsx
 * ====================================================
 * Task 1.19 — Pagination, Empty State, Loading Skeleton & State Statutory
 * Boundary Notice for the Seance Bills Directory (/bills).
 */

"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ShieldIcon,
} from "@/components/ui/Icons";
import { StatePredictionFirewall } from "@/components/firewalls/StatePredictionFirewall";

// ---------------------------------------------------------------------------
// 1. Directory Pagination
// ---------------------------------------------------------------------------

export interface DirectoryPaginationProps {
  page: number;
  pages: number;
  total: number;
  limit: number;
  onPageChange: (nextPage: number) => void;
}

export function DirectoryPagination({
  page,
  pages,
  total,
  limit,
  onPageChange,
}: DirectoryPaginationProps) {
  if (pages <= 1) return null;

  const fmt = (n: number) => new Intl.NumberFormat("en-IN").format(n);
  const start = (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);

  // Build visible page numbers (compact window around current page)
  const pageNumbers: number[] = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= 1) {
      pageNumbers.push(p);
    }
  }

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-[12px] pt-[8px] select-none">
      <p className="text-[12.5px] text-[var(--bd-text-muted)]">
        Showing{" "}
        <span className="font-mono font-semibold tabular-nums text-[var(--bd-text-primary)]">
          {fmt(start)}–{fmt(end)}
        </span>{" "}
        of{" "}
        <span className="font-mono font-semibold tabular-nums text-[var(--bd-text-primary)]">
          {fmt(total)}
        </span>{" "}
        enactments
      </p>

      <nav
        role="navigation"
        aria-label="Pagination"
        className="flex items-center gap-[6px] self-end sm:self-auto"
      >
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
          style={{
            backgroundColor: "var(--bd-surface)",
            borderColor: "var(--bd-border)",
          }}
          className={cn(
            "inline-flex items-center gap-[5px] h-[34px] px-[12px] rounded-[8px] border text-[12.5px] font-medium transition-all duration-150",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]",
            page <= 1
              ? "text-[var(--bd-text-slate)] opacity-45 cursor-not-allowed"
              : "text-[var(--bd-text-primary)] hover:border-[var(--bd-border-strong)] hover:bg-[var(--bd-surface-elevated)] cursor-pointer active:scale-[0.985]"
          )}
        >
          <ChevronLeftIcon size={13} />
          <span>Previous</span>
        </button>

        <div className="flex items-center gap-[4px]">
          {pageNumbers.map((p, idx) => {
            const prev = pageNumbers[idx - 1];
            const showEllipsis = prev !== undefined && p - prev > 1;
            const isCurrent = p === page;

            return (
              <React.Fragment key={p}>
                {showEllipsis && (
                  <span
                    aria-hidden="true"
                    className="px-[4px] font-mono text-[12px] text-[var(--bd-text-slate)]"
                  >
                    …
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onPageChange(p)}
                  aria-label={`Page ${p}`}
                  aria-current={isCurrent ? "page" : undefined}
                  style={
                    isCurrent
                      ? {
                          backgroundColor: "var(--bd-cobalt)",
                          borderColor: "var(--bd-cobalt)",
                          boxShadow: "var(--bd-shadow-cobalt)",
                        }
                      : {
                          backgroundColor: "var(--bd-surface)",
                          borderColor: "var(--bd-border)",
                        }
                  }
                  className={cn(
                    "inline-flex items-center justify-center h-[34px] min-w-[34px] px-[8px] rounded-[8px] border font-mono text-[12.5px] tabular-nums cursor-pointer transition-all duration-150",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]",
                    isCurrent
                      ? "text-white font-semibold"
                      : "text-[var(--bd-text-secondary)] hover:text-[var(--bd-text-primary)] hover:border-[var(--bd-border-strong)] hover:bg-[var(--bd-surface-elevated)]"
                  )}
                >
                  {p}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= pages}
          aria-label="Next page"
          style={{
            backgroundColor: "var(--bd-surface)",
            borderColor: "var(--bd-border)",
          }}
          className={cn(
            "inline-flex items-center gap-[5px] h-[34px] px-[12px] rounded-[8px] border text-[12.5px] font-medium transition-all duration-150",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]",
            page >= pages
              ? "text-[var(--bd-text-slate)] opacity-45 cursor-not-allowed"
              : "text-[var(--bd-text-primary)] hover:border-[var(--bd-border-strong)] hover:bg-[var(--bd-surface-elevated)] cursor-pointer active:scale-[0.985]"
          )}
        >
          <span>Next</span>
          <ChevronRightIcon size={13} />
        </button>
      </nav>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Useful Empty State
// ---------------------------------------------------------------------------

export function DirectoryEmptyState({
  searchQuery,
  isFiltered,
  onReset,
}: {
  searchQuery: string;
  isFiltered: boolean;
  onReset: () => void;
}) {
  return (
    <div
      role="status"
      className="bd-surface bd-content-enter rounded-[12px] px-[24px] py-[56px] text-center"
    >
      <div
        aria-hidden="true"
        style={{
          backgroundColor: "var(--bd-surface-elevated)",
          borderColor: "var(--bd-border)",
        }}
        className="mx-auto mb-[16px] flex h-[44px] w-[44px] items-center justify-center rounded-[10px] border text-[var(--bd-text-muted)]"
      >
        <svg
          width={20}
          height={20}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <line x1="9" y1="14" x2="15" y2="14" />
        </svg>
      </div>

      <h2 className="text-[16px] font-semibold text-[var(--bd-text-primary)]">
        No matching legislative enactments
      </h2>

      <p className="mx-auto mt-[6px] max-w-[440px] text-[13.5px] leading-[1.55] text-[var(--bd-text-secondary)]">
        {searchQuery
          ? `No Central or State bills matched "${searchQuery}" under the current directory filters.`
          : "No legislative records match the selected combination of jurisdiction and attributes."}
      </p>

      {isFiltered && (
        <button
          type="button"
          onClick={onReset}
          style={{
            backgroundColor: "var(--bd-cobalt)",
            boxShadow: "var(--bd-shadow-cobalt)",
          }}
          className="mt-[20px] inline-flex items-center justify-center h-[38px] px-[16px] rounded-[8px] text-[13px] font-semibold text-white cursor-pointer hover:opacity-95 active:scale-[0.985] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]"
        >
          Reset search &amp; filters
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Initial Loading Skeleton
// ---------------------------------------------------------------------------

export function DirectoryLoadingSkeleton({
  viewMode,
}: {
  viewMode: "table" | "grid";
}) {
  if (viewMode === "grid") {
    return (
      <div
        aria-label="Loading legislative cards"
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-[16px]"
      >
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="bd-surface rounded-[12px] p-[20px] space-y-[12px] animate-pulse"
          >
            <div className="flex justify-between">
              <div className="h-[22px] w-[110px] rounded-[6px] bg-[var(--bd-surface-elevated)]" />
              <div className="h-[22px] w-[88px] rounded-[6px] bg-[var(--bd-surface-elevated)]" />
            </div>
            <div className="h-[18px] w-11/12 rounded-[5px] bg-[var(--bd-surface-elevated)]" />
            <div className="h-[18px] w-3/4 rounded-[5px] bg-[var(--bd-surface-elevated)]" />
            <div className="h-[13px] w-[140px] rounded-[4px] bg-[var(--bd-surface-elevated)]" />
            <div className="pt-[12px] border-t border-[var(--bd-border-subtle)] flex justify-between items-center">
              <div className="h-[24px] w-[120px] rounded-[6px] bg-[var(--bd-surface-elevated)]" />
              <div className="h-[30px] w-[104px] rounded-[8px] bg-[var(--bd-surface-elevated)]" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      aria-label="Loading legislative table"
      className="bd-surface rounded-[12px] overflow-hidden"
    >
      <div
        style={{ backgroundColor: "var(--bd-surface-header)" }}
        className="h-[42px] border-b border-[var(--bd-border)] px-[20px] flex items-center justify-between"
      >
        <div className="h-[11px] w-[160px] rounded bg-[var(--bd-surface-elevated)] animate-pulse" />
        <div className="h-[11px] w-[260px] rounded bg-[var(--bd-surface-elevated)] animate-pulse hidden sm:block" />
      </div>
      <div className="divide-y divide-[var(--bd-border-subtle)]">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div
            key={idx}
            className="px-[20px] py-[16px] flex items-center justify-between gap-[16px] animate-pulse"
          >
            <div className="space-y-[6px] flex-1 max-w-[520px]">
              <div className="h-[15px] w-4/5 rounded bg-[var(--bd-surface-elevated)]" />
              <div className="h-[11px] w-[150px] rounded bg-[var(--bd-surface-elevated)]" />
            </div>
            <div className="hidden md:flex items-center gap-[20px]">
              <div className="h-[22px] w-[110px] rounded-[6px] bg-[var(--bd-surface-elevated)]" />
              <div className="h-[22px] w-[96px] rounded-[6px] bg-[var(--bd-surface-elevated)]" />
              <div className="h-[22px] w-[112px] rounded-[6px] bg-[var(--bd-surface-elevated)]" />
              <div className="h-[30px] w-[104px] rounded-[8px] bg-[var(--bd-surface-elevated)]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Restrained State Statutory Firewall Notice (with Expandable Full Details)
// ---------------------------------------------------------------------------

export function DirectoryStateBoundaryNotice({
  activeState,
}: {
  activeState?: string;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="space-y-[10px]">
      <div
        role="region"
        aria-label="State legislation modeling boundary"
        style={{
          backgroundColor: "var(--bd-surface)",
          borderColor: "var(--bd-border)",
        }}
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-[10px] rounded-[10px] border px-[14px] py-[10px]"
      >
        <div className="flex items-start sm:items-center gap-[10px] min-w-0">
          <span
            aria-hidden="true"
            style={{
              backgroundColor: "var(--bd-state-bg)",
              borderColor: "var(--bd-state-border)",
              color: "var(--bd-state-text)",
            }}
            className="mt-[2px] sm:mt-0 inline-flex h-[24px] w-[24px] items-center justify-center rounded-[6px] border shrink-0"
          >
            <ShieldIcon size={13} />
          </span>
          <p className="text-[12.5px] leading-snug text-[var(--bd-text-secondary)]">
            <span className="font-semibold text-[var(--bd-text-primary)]">
              {activeState ? `${activeState} Assembly` : "State Assemblies"} · Level 2 Statutory Intelligence
            </span>{" "}
            — Full bill texts, sector mechanisms, and corporate exposures are indexed; quantitative stock predictions remain strictly 0.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-[5px] self-start sm:self-auto text-[12px] font-medium text-[var(--bd-cobalt-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)] rounded-[4px] px-[4px] py-[2px]"
        >
          <span>{expanded ? "Hide boundary details" : "Boundary details"}</span>
          <ChevronDownIcon
            size={12}
            className={cn(
              "transition-transform duration-200",
              expanded && "rotate-180"
            )}
          />
        </button>
      </div>

      {expanded && (
        <div className="bd-popover-enter">
          <StatePredictionFirewall state={activeState || "State"} />
        </div>
      )}
    </div>
  );
}
