/**
 * components/bills/latest/LatestSupportViews.tsx
 * ==============================================
 * Task 1.20B-B — Shimmering Mercury Loading Skeletons, Honest Empty/Error States,
 * Pagination, and Administrator-Only Quarantine Audit Queue Modal.
 */

"use client";

import React, { useEffect } from "react";
import { CloseIcon, SpinnerIcon } from "@/components/ui/Icons";
import type {
  LatestBillsSourceHealth,
  LatestViewMode,
  QuarantineItem,
} from "./types";
import {
  PublicVerificationBadge,
  formatTimestampIST,
  resolveOverallPublicState,
} from "./LatestIndicators";

// ---------------------------------------------------------------------------
// 1. Loading Skeleton (Respects Active Layout Mode + Reduced Motion)
// ---------------------------------------------------------------------------

export function LatestLoadingSkeleton({ viewMode }: { viewMode: LatestViewMode }) {
  if (viewMode === "cards") {
    return (
      <div
        aria-busy="true"
        aria-label="Loading latest legislative developments"
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-[14px]"
      >
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="lb-surface rounded-[12px] p-[20px] space-y-[12px]">
            <div className="flex justify-between gap-[8px]">
              <div className="lb-skeleton-bar h-[16px] w-[120px] rounded" />
              <div className="lb-skeleton-bar h-[16px] w-[72px] rounded" />
            </div>
            <div className="lb-skeleton-bar h-[20px] w-full rounded" />
            <div className="lb-skeleton-bar h-[18px] w-4/5 rounded" />
            <div className="lb-skeleton-bar h-[36px] w-full rounded" />
            <div className="pt-[12px] border-t border-[var(--lb-border-subtle)] flex gap-[8px]">
              <div className="lb-skeleton-bar h-[34px] flex-1 rounded-[8px]" />
              <div className="lb-skeleton-bar h-[34px] w-[86px] rounded-[8px]" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (viewMode === "table") {
    return (
      <div
        aria-busy="true"
        aria-label="Loading latest legislative developments"
        className="lb-surface rounded-[12px] divide-y divide-[var(--lb-border-subtle)] overflow-hidden"
      >
        <div className="h-[42px] bg-[var(--lb-surface-subtle)]" />
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="px-[20px] py-[16px] flex items-center justify-between gap-[16px]">
            <div className="flex-1 space-y-[8px]">
              <div className="lb-skeleton-bar h-[18px] w-3/4 rounded" />
              <div className="lb-skeleton-bar h-[13px] w-2/5 rounded" />
            </div>
            <div className="hidden sm:block lb-skeleton-bar h-[16px] w-[110px] rounded" />
            <div className="hidden md:block lb-skeleton-bar h-[16px] w-[96px] rounded" />
            <div className="lb-skeleton-bar h-[30px] w-[140px] rounded-[7px]" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      aria-busy="true"
      aria-label="Loading latest legislative developments"
      className="relative pl-[20px] sm:pl-[28px] space-y-[14px]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-[6px] sm:left-[10px] top-[18px] bottom-[18px] w-[1.5px] bg-[var(--lb-rail)]"
      />
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="lb-surface rounded-[12px] px-[20px] py-[18px] space-y-[12px]">
          <div className="flex flex-wrap items-center justify-between gap-[8px]">
            <div className="lb-skeleton-bar h-[16px] w-[200px] rounded" />
            <div className="lb-skeleton-bar h-[16px] w-[130px] rounded" />
          </div>
          <div className="lb-skeleton-bar h-[22px] w-3/4 rounded" />
          <div className="lb-skeleton-bar h-[34px] w-11/12 rounded" />
          <div className="pt-[12px] border-t border-[var(--lb-border-subtle)] flex items-center justify-between gap-[12px]">
            <div className="lb-skeleton-bar h-[15px] w-[260px] max-w-full rounded" />
            <div className="flex gap-[8px]">
              <div className="lb-skeleton-bar h-[32px] w-[104px] rounded-[8px]" />
              <div className="lb-skeleton-bar h-[32px] w-[100px] rounded-[8px]" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Honest Unavailability Banner (Shown Only When Sources Are Offline/Unverified)
// ---------------------------------------------------------------------------

export function LatestPartialOutageNotice({
  sourceHealth,
  onInspectSources,
}: {
  sourceHealth: LatestBillsSourceHealth;
  onInspectSources: () => void;
}) {
  if (
    sourceHealth.overall_status !== "OFFLINE" &&
    sourceHealth.overall_status !== "UNVERIFIED"
  ) {
    return null;
  }

  const overall = resolveOverallPublicState(sourceHealth);

  return (
    <div
      role="status"
      style={{
        backgroundColor: "var(--lb-health-offline-bg)",
        borderColor: "var(--lb-health-offline-border)",
      }}
      className="rounded-[10px] border px-[16px] py-[12px] flex flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-wrap items-center gap-[10px] text-[12.5px]">
        <PublicVerificationBadge state={overall.state} label={overall.label} />
        <span className="text-[var(--lb-text-primary)] font-medium">
          {overall.shortDescription}
        </span>
      </div>

      <button
        type="button"
        onClick={onInspectSources}
        className="text-[12px] font-semibold text-[var(--lb-cobalt-text)] hover:underline whitespace-nowrap self-start sm:self-center cursor-pointer"
      >
        View coverage details →
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Honest Empty State (Filtered vs Zero-Discovery)
// ---------------------------------------------------------------------------

export function LatestEmptyState({
  hasFilters,
  onResetFilters,
  sourceHealth,
  onInspectSources,
}: {
  hasFilters: boolean;
  onResetFilters: () => void;
  sourceHealth?: LatestBillsSourceHealth | null;
  onInspectSources?: () => void;
}) {
  const overall = resolveOverallPublicState(sourceHealth);

  return (
    <div
      data-testid="latest-empty-state"
      className="lb-surface rounded-[12px] px-[24px] py-[48px] text-center space-y-[14px]"
    >
      <div className="mx-auto inline-flex h-[42px] w-[42px] items-center justify-center rounded-[10px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[var(--lb-text-muted)]">
        <svg
          width={20}
          height={20}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7.5" />
          <path d="m21 21-4.35-4.35" />
        </svg>
      </div>

      {hasFilters ? (
        <>
          <h3 className="lb-display text-[17px] font-semibold text-[var(--lb-text-primary)]">
            No legislative developments match your current filters
          </h3>
          <p className="mx-auto max-w-[470px] text-[13.5px] leading-relaxed text-[var(--lb-text-secondary)]">
            Try clearing your search terms, adjusting the date window, or switching back to
            All Legislation to view all tracked Central and State developments.
          </p>
          <div className="pt-[4px]">
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center justify-center h-[36px] px-[16px] rounded-[8px] bg-[var(--lb-cobalt)] hover:bg-[var(--lb-cobalt-hover)] text-white text-[12.5px] font-medium transition-colors cursor-pointer"
            >
              Reset All Filters
            </button>
          </div>
        </>
      ) : (
        <>
          <h3 className="lb-display text-[17px] font-semibold text-[var(--lb-text-primary)]">
            No recent legislative developments available right now
          </h3>
          <p className="mx-auto max-w-[520px] text-[13.5px] leading-relaxed text-[var(--lb-text-secondary)]">
            {overall.shortDescription} Seance only publishes verified developments retrieved from
            monitored official legislative sources and never displays placeholder records.
          </p>
          {onInspectSources && (
            <div className="pt-[4px]">
              <button
                type="button"
                onClick={onInspectSources}
                className="inline-flex items-center justify-center h-[36px] px-[16px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] hover:border-[var(--lb-cobalt-border)] text-[12.5px] font-medium text-[var(--lb-text-primary)] transition-colors cursor-pointer"
              >
                View Official Sources &amp; Coverage
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Error State (Failed Backend Fetch)
// ---------------------------------------------------------------------------

export function LatestErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      data-testid="latest-error-state"
      className="lb-surface rounded-[12px] px-[24px] py-[44px] text-center space-y-[12px]"
    >
      <div className="mx-auto inline-flex h-[42px] w-[42px] items-center justify-center rounded-[10px] border border-[var(--lb-health-offline-border)] bg-[var(--lb-health-offline-bg)] text-[var(--lb-health-offline-text)]">
        <svg
          width={20}
          height={20}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
          aria-hidden="true"
        >
          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      </div>
      <h3 className="lb-display text-[17px] font-semibold text-[var(--lb-text-primary)]">
        Unable to load Latest Legislative Developments
      </h3>
      <p className="mx-auto max-w-[460px] text-[13.5px] text-[var(--lb-text-secondary)] leading-relaxed">
        {message}
      </p>
      <div className="pt-[4px]">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center justify-center h-[36px] px-[16px] rounded-[8px] bg-[var(--lb-cobalt)] hover:bg-[var(--lb-cobalt-hover)] text-white text-[12.5px] font-medium transition-colors cursor-pointer"
        >
          Retry Connection
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Administrator-Only Quarantine Audit Queue Modal
// ---------------------------------------------------------------------------

export function LatestQuarantineModal({
  isOpen,
  onClose,
  items,
  loading,
}: {
  isOpen: boolean;
  onClose: () => void;
  items: QuarantineItem[];
  loading: boolean;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lb-quarantine-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-[16px]"
    >
      <div
        onClick={onClose}
        style={{ backgroundColor: "var(--lb-drawer-backdrop)" }}
        className="lb-backdrop-enter fixed inset-0 backdrop-blur-[3px]"
      />

      <div
        style={{
          backgroundColor: "var(--lb-surface)",
          borderColor: "var(--lb-border-strong)",
          boxShadow: "var(--lb-shadow-popover)",
        }}
        className="relative z-10 w-full max-w-[680px] max-h-[82vh] flex flex-col rounded-[14px] border overflow-hidden"
      >
        <div className="px-[20px] py-[16px] border-b border-[var(--lb-border-subtle)] flex items-start justify-between gap-[12px]">
          <div>
            <h2
              id="lb-quarantine-title"
              className="lb-display text-[16px] font-semibold text-[var(--lb-text-primary)]"
            >
              Quarantine Audit Queue ({items.length})
            </h2>
            <p className="mt-[3px] text-[12.5px] text-[var(--lb-text-secondary)]">
              Non-bill subordinate Rules, unknown jurisdictions, or uncertain documents retained
              for administrator audit rather than shown in the legislative feed.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review queue"
            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] cursor-pointer shrink-0"
          >
            <CloseIcon size={13} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-[18px] space-y-[10px]">
          {loading ? (
            <div className="flex items-center gap-[8px] py-[24px] justify-center text-[13px] text-[var(--lb-text-muted)]">
              <SpinnerIcon size={15} />
              <span>Loading quarantined records…</span>
            </div>
          ) : items.length === 0 ? (
            <p className="py-[24px] text-center text-[13px] text-[var(--lb-text-muted)]">
              No quarantined documents currently recorded.
            </p>
          ) : (
            items.map((q) => (
              <div
                key={q.quarantine_id}
                className="rounded-[10px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-elevated)]/45 p-[13px] space-y-[6px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-[8px]">
                  <span className="font-mono text-[11px] font-semibold text-[var(--lb-health-delayed-text)]">
                    {q.reason}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--lb-text-muted)]">
                    Seen {q.occurrences}× · {formatTimestampIST(q.last_seen_at)}
                  </span>
                </div>

                <p className="text-[13.5px] font-semibold text-[var(--lb-text-primary)]">
                  {q.title || "(Untitled document)"}
                </p>

                {q.details && (
                  <p className="text-[12px] text-[var(--lb-text-secondary)] leading-relaxed">
                    {q.details}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-[8px] pt-[2px] text-[11.5px] text-[var(--lb-text-muted)]">
                  <span>
                    Source: <strong className="text-[var(--lb-text-secondary)]">{q.source_id || "Unknown"}</strong> ·
                    Jurisdiction: <strong className="text-[var(--lb-text-secondary)]">{q.jurisdiction}</strong>
                  </span>
                  {q.source_url && (
                    <a
                      href={q.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[var(--lb-cobalt-text)] hover:underline"
                    >
                      Inspect Source ↗
                    </a>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Clean Tabular Pagination
// ---------------------------------------------------------------------------

export function LatestPagination({
  page,
  pages,
  total,
  limit,
  onPageChange,
}: {
  page: number;
  pages: number;
  total: number;
  limit: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (pages <= 1) return null;

  const start = (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);

  return (
    <nav
      aria-label="Latest bills pagination"
      className="flex flex-col gap-[10px] sm:flex-row sm:items-center sm:justify-between pt-[16px] border-t border-[var(--lb-border-subtle)]"
    >
      <p className="text-[12.5px] text-[var(--lb-text-muted)] tabular-nums">
        Showing{" "}
        <strong className="font-mono text-[var(--lb-text-primary)]">
          {start}–{end}
        </strong>{" "}
        of <strong className="font-mono text-[var(--lb-text-primary)]">{total}</strong>{" "}
        tracked developments
      </p>

      <div className="flex items-center gap-[8px]">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="inline-flex items-center h-[34px] px-[12px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface)] text-[12.5px] font-medium text-[var(--lb-text-primary)] hover:border-[var(--lb-border-strong)] hover:bg-[var(--lb-surface-elevated)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          ← Previous
        </button>

        <span className="px-[8px] font-mono text-[12px] text-[var(--lb-text-secondary)] tabular-nums">
          Page {page} of {pages}
        </span>

        <button
          type="button"
          onClick={() => onPageChange(Math.min(pages, page + 1))}
          disabled={page >= pages}
          className="inline-flex items-center h-[34px] px-[12px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface)] text-[12.5px] font-medium text-[var(--lb-text-primary)] hover:border-[var(--lb-border-strong)] hover:bg-[var(--lb-surface-elevated)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          Next →
        </button>
      </div>
    </nav>
  );
}
