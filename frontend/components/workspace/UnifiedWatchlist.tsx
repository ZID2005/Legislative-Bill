/**
 * components/workspace/UnifiedWatchlist.tsx
 * =========================================
 * Section D — My Watchlist (Unified Bills, Companies, Industries, States).
 *
 * Task 1.17-W Refinements:
 * - Adaptive balanced grid eliminating awkward trailing holes:
 *   - 1 item -> 1 column
 *   - 2 or 4 items -> 2 balanced columns on tablet & desktop (zero partial row)
 *   - 3 or 5+ items -> 3 balanced columns on desktop, 2 on tablet, 1 on mobile
 * - Consistent equal-height vertical card architecture with aligned bottom action bars.
 * - Upgraded readable typography, clearer Central/State jurisdiction & eligibility labels,
 *   and reduced uppercase clutter.
 * - Staggered scroll-triggered reveal + smooth tab-switch & inline remove confirmation feedback.
 * - Strictly preserves Intelligence Company Firewall labeling (Quant Eligible vs Qualitative Intel Only)
 *   and all existing watchlist APIs and data.
 */

"use client";

import React, { useState } from "react";
import Link from "next/link";
import type {
  WatchlistResponse,
  WorkspaceEntityCard,
  WorkspaceGroupedActivityResponse,
} from "@/types/api";
import type { WatchlistTabKey } from "./PersonalizedOverview";
import { formatLegislativeStage } from "@/lib/workspace/personaConfig";
import { CloseIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

export interface UnifiedWatchlistProps {
  grouped: WorkspaceGroupedActivityResponse | null;
  watchlists: WatchlistResponse[];
  activeTab: WatchlistTabKey;
  onTabChange: (tab: WatchlistTabKey) => void;
  loading: boolean;
  onOpenBillDrawer: (billId: string, title?: string) => void;
  onOpenAddDrawer: () => void;
  onRemoveItem: (watchlistId: string, entityId: string, itemId?: string) => Promise<void>;
}

function getAdaptiveGridClass(count: number): string {
  if (count <= 1) return "grid-cols-1";
  if (count === 2 || count === 4) return "grid-cols-1 md:grid-cols-2";
  // 3 items -> 3 balanced columns on desktop; 5+ -> 3 balanced columns on desktop, 2 on tablet, 1 on mobile
  return "grid-cols-1 md:grid-cols-2 lg:grid-cols-3";
}

export function UnifiedWatchlist({
  grouped,
  watchlists,
  activeTab,
  onTabChange,
  loading,
  onOpenBillDrawer,
  onOpenAddDrawer,
  onRemoveItem,
}: UnifiedWatchlistProps) {
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);

  // Resolve watchlist item_id from full watchlists payload when removing
  const findItemId = (watchlistId: string, entityId: string): string | undefined => {
    const wl = watchlists.find((w) => w.watchlist_id === watchlistId);
    const matched = wl?.items?.find(
      (it) => it.entity_id.toLowerCase() === entityId.toLowerCase()
    );
    return matched?.item_id;
  };

  const handleConfirmRemove = async (card: WorkspaceEntityCard) => {
    const key = `${card.watchlist_id}:${card.entity_id}`;
    setRemovingKey(key);
    try {
      const itemId = findItemId(card.watchlist_id, card.entity_id);
      await onRemoveItem(card.watchlist_id, card.entity_id, itemId);
    } finally {
      setRemovingKey(null);
      setConfirmKey(null);
    }
  };

  const tabs: Array<{ key: WatchlistTabKey; label: string; count: number }> = [
    { key: "bills", label: "Bills", count: grouped?.bills.length ?? 0 },
    { key: "companies", label: "Companies", count: grouped?.companies.length ?? 0 },
    { key: "industries", label: "Industries", count: grouped?.industries.length ?? 0 },
    { key: "jurisdictions", label: "States", count: grouped?.jurisdictions.length ?? 0 },
  ];

  const currentItems: WorkspaceEntityCard[] =
    activeTab === "bills"
      ? grouped?.bills || []
      : activeTab === "companies"
      ? grouped?.companies || []
      : activeTab === "industries"
      ? grouped?.industries || []
      : grouped?.jurisdictions || [];

  const emptyConfig: Record<
    WatchlistTabKey,
    { title: string; body: string; ctaLabel: string; href: string }
  > = {
    bills: {
      title: "No bills in your watchlist",
      body: "Track Central Parliament bills or State assembly enactments to follow stage updates and statutory changes.",
      ctaLabel: "Browse Bills",
      href: "/bills",
    },
    companies: {
      title: "No companies in your watchlist",
      body: "Watch Indian companies to monitor regulatory exposure and isolate quantitative vs qualitative coverage.",
      ctaLabel: "Explore Companies",
      href: "/companies",
    },
    industries: {
      title: "No industries in your watchlist",
      body: "Monitor key economic sectors such as Banking, Telecom, Energy, and Pharmaceuticals for policy shifts.",
      ctaLabel: "Explore Industries",
      href: "/industries",
    },
    jurisdictions: {
      title: "No states in your watchlist",
      body: "Follow Andhra Pradesh, Karnataka, Kerala, or Telangana legislative assemblies for regional compliance.",
      ctaLabel: "Explore States",
      href: "/states",
    },
  };

  return (
    <section
      id="workspace-watchlist"
      data-testid="unified-watchlist-section"
      aria-label="My Watchlist"
      className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 sm:p-6 space-y-5"
      style={{ boxShadow: "var(--ws-shadow-sm)" }}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[var(--ws-border-subtle)]">
        <div>
          <span className="text-[12.5px] font-medium text-[var(--ws-text-muted)] block">
            Monitored Entities
          </span>
          <h2 className="text-[19px] sm:text-[21px] font-semibold tracking-tight text-[var(--ws-text-primary)] flex items-center gap-2 mt-0.5 leading-snug">
            <span>My Watchlist</span>
            <span className="text-[13.5px] font-normal font-tabular text-[var(--ws-text-muted)]">
              ({grouped?.total_watched ?? 0})
            </span>
          </h2>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenAddDrawer}
            data-testid="watchlist-add-item-btn"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[var(--ws-surface-elevated)] hover:bg-[var(--ws-accent)] text-[var(--ws-text-primary)] hover:text-white border border-[var(--ws-border)] hover:border-[var(--ws-accent)] text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
          >
            <span aria-hidden="true">+</span>
            <span>Add Item</span>
          </button>
          <Link
            href="/watchlists"
            className="inline-flex items-center h-9 px-3.5 rounded-lg border border-[var(--ws-border)] hover:border-[var(--ws-border-strong)] bg-transparent hover:bg-[var(--ws-surface-hover)] text-[13px] font-medium text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] transition-colors"
          >
            Manage
          </Link>
        </div>
      </div>

      {/* Category Tabs — 2x2 grid on mobile (zero horizontal scroll), single row on tablet/desktop */}
      <div
        role="group"
        aria-label="Watchlist categories"
        className="grid grid-cols-2 sm:flex items-center gap-1 p-1 rounded-xl border border-[var(--ws-border)] bg-[var(--ws-canvas)]"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                if (tab.key !== activeTab) {
                  setTabSwitchCount((c) => c + 1);
                }
                onTabChange(tab.key);
                setConfirmKey(null);
              }}
              className={cn(
                "sm:flex-1 px-3 py-2 rounded-lg text-[13px] font-medium transition-all whitespace-nowrap text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]",
                active
                  ? "bg-[var(--ws-accent)] text-white font-semibold shadow-xs"
                  : "text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)]"
              )}
            >
              {tab.label} ({tab.count})
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div key={`${activeTab}-${tabSwitchCount}`} className="ws-tab-panel">
        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[156px] rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] animate-pulse"
              />
            ))}
          </div>
        )}

        {!loading && currentItems.length === 0 && (
          <div className="rounded-xl border border-dashed border-[var(--ws-border)] bg-[var(--ws-canvas)] p-8 text-center space-y-3">
            <h3 className="text-[15.5px] font-semibold text-[var(--ws-text-primary)]">
              {emptyConfig[activeTab].title}
            </h3>
            <p className="text-[13.5px] text-[var(--ws-text-muted)] max-w-md mx-auto leading-relaxed">
              {emptyConfig[activeTab].body}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onOpenAddDrawer}
                className="h-9 px-4 rounded-lg bg-[var(--ws-accent)] hover:bg-[var(--ws-accent-hover)] text-white text-[13px] font-semibold transition-colors"
              >
                Add to Watchlist
              </button>
              <Link
                href={emptyConfig[activeTab].href}
                className="inline-flex items-center h-9 px-4 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] hover:bg-[var(--ws-surface-hover)] text-[13px] font-medium text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] transition-colors"
              >
                {emptyConfig[activeTab].ctaLabel} →
              </Link>
            </div>
          </div>
        )}

        {!loading && currentItems.length > 0 && (
          <ul
            data-testid="watchlist-cards-grid"
            data-item-count={currentItems.length}
            className={cn(
              "grid gap-4 sm:gap-5 items-stretch",
              getAdaptiveGridClass(currentItems.length)
            )}
          >
            {currentItems.map((item, idx) => {
              const rowKey = `${item.watchlist_id}:${item.entity_id}`;
              const isConfirming = confirmKey === rowKey;
              const isRemoving = removingKey === rowKey;
              const canRemove = Boolean(findItemId(item.watchlist_id, item.entity_id));
              const isState = item.jurisdiction === "state" || Boolean(item.state);
              const billStage =
                activeTab === "bills" && item.extra_metadata?.status
                  ? formatLegislativeStage(String(item.extra_metadata.status))
                  : null;

              return (
                <li
                  key={rowKey}
                  data-testid={`watchlist-card-${idx}`}
                  style={{ ["--stagger-index" as string]: Math.min(idx, 8) }}
                  className={cn(
                    tabSwitchCount > 0 ? "ws-tab-card-enter" : "ws-reveal-item",
                    "rounded-xl border bg-[var(--ws-canvas)] p-4 sm:p-5 flex flex-col justify-between gap-4 h-full transition-all duration-200",
                    isConfirming
                      ? "border-rose-500/50 bg-rose-500/[0.05]"
                      : "border-[var(--ws-border)] hover:border-[var(--ws-border-strong)] hover:bg-[var(--ws-surface-hover)]/35"
                  )}
                >
                  {/* Top Metadata + Title */}
                  <div className="space-y-3 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-[12px]">
                        {activeTab === "bills" && (
                          <span
                            className={cn(
                              "inline-flex items-center px-2.5 py-0.5 rounded-md font-medium border",
                              isState
                                ? "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30"
                                : "bg-[var(--ws-surface-elevated)] text-[var(--ws-text-primary)] border-[var(--ws-border-strong)]"
                            )}
                          >
                            {isState
                              ? `State · ${item.state || "Assembly"}`
                              : "Central"}
                          </span>
                        )}

                        {activeTab === "companies" && (
                          <>
                            <span
                              className={cn(
                                "inline-flex items-center px-2.5 py-0.5 rounded-md font-medium border",
                                item.extra_metadata?.is_quant_eligible
                                  ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                  : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                              )}
                            >
                              {item.extra_metadata?.is_quant_eligible
                                ? "Quant Eligible"
                                : "Qualitative Intel Only"}
                            </span>
                            {item.extra_metadata?.sector && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[var(--ws-surface-elevated)] text-[var(--ws-text-secondary)] border border-[var(--ws-border)]">
                                {item.extra_metadata.sector}
                              </span>
                            )}
                          </>
                        )}

                        {activeTab === "industries" && (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md font-medium bg-[var(--ws-surface-elevated)] text-[var(--ws-text-secondary)] border border-[var(--ws-border)]">
                            Industry Sector
                          </span>
                        )}

                        {activeTab === "jurisdictions" && (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md font-medium bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30 border">
                            State Assembly
                          </span>
                        )}
                      </div>

                      {item.alert_count > 0 && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-500/14 text-rose-600 dark:text-rose-300 border border-rose-500/25 text-[11.5px] font-semibold font-tabular shrink-0">
                          {item.alert_count} alert{item.alert_count === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>

                    {/* Entity / Bill Title */}
                    <h3
                      className="text-[15.5px] sm:text-[16px] font-semibold text-[var(--ws-text-primary)] leading-snug line-clamp-2"
                      title={item.entity_name || item.entity_id}
                    >
                      {activeTab === "bills" ? (
                        <button
                          type="button"
                          onClick={() => onOpenBillDrawer(item.entity_id, item.entity_name)}
                          className="text-left hover:text-[var(--ws-accent-text)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)] rounded"
                        >
                          {item.entity_name || item.entity_id}
                        </button>
                      ) : (
                        <Link
                          href={item.deep_link}
                          className="hover:text-[var(--ws-accent-text)] transition-colors"
                        >
                          {item.entity_name || item.entity_id}
                        </Link>
                      )}
                    </h3>

                    {/* Watchlist Category + Optional Stage */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[var(--ws-text-muted)]">
                      <span className="truncate">{item.watchlist_name}</span>
                      {billStage && (
                        <>
                          <span aria-hidden="true" className="text-[var(--ws-border-strong)]">·</span>
                          <span className="text-[var(--ws-text-secondary)] font-medium">
                            {billStage}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Aligned Bottom Action Bar */}
                  <div className="pt-3.5 border-t border-[var(--ws-border-subtle)] flex items-center justify-between gap-2">
                    {isConfirming ? (
                      <div className="ws-inline-confirm-enter w-full flex items-center justify-between gap-2 rounded-lg bg-[var(--ws-surface)] border border-rose-500/40 px-3 py-1.5">
                        <span className="text-[12.5px] font-medium text-[var(--ws-text-secondary)]">
                          Remove from watchlist?
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isRemoving}
                            onClick={() => handleConfirmRemove(item)}
                            data-testid={`confirm-remove-${item.entity_id}`}
                            className="h-7 px-2.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[12px] font-semibold transition-colors disabled:opacity-50"
                          >
                            {isRemoving ? "..." : "Yes"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmKey(null)}
                            className="h-7 px-2 rounded-md text-[12px] font-medium text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)] transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {activeTab === "bills" ? (
                          <button
                            type="button"
                            onClick={() => onOpenBillDrawer(item.entity_id, item.entity_name)}
                            className="flex-1 h-9 px-3.5 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] hover:bg-[var(--ws-surface-hover)] hover:border-[var(--ws-border-strong)] text-[13px] font-medium text-[var(--ws-text-primary)] transition-colors whitespace-nowrap text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
                          >
                            View Details
                          </button>
                        ) : (
                          <Link
                            href={item.deep_link}
                            className="flex-1 inline-flex items-center justify-center h-9 px-3.5 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] hover:bg-[var(--ws-surface-hover)] hover:border-[var(--ws-border-strong)] text-[13px] font-medium text-[var(--ws-text-primary)] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
                          >
                            View Details
                          </Link>
                        )}

                        {canRemove && (
                          <button
                            type="button"
                            onClick={() => setConfirmKey(rowKey)}
                            aria-label={`Remove ${item.entity_name || item.entity_id} from watchlist`}
                            title="Remove from watchlist"
                            data-testid={`remove-watchlist-item-${item.entity_id}`}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[var(--ws-border-subtle)] bg-transparent hover:border-rose-500/35 text-[var(--ws-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
                          >
                            <CloseIcon size={14} />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

export default UnifiedWatchlist;
