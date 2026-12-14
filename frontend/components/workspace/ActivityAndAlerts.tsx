/**
 * components/workspace/ActivityAndAlerts.tsx
 * ==========================================
 * Section E — Recent Activity & Alerts Compact Timeline.
 *
 * Implements:
 * - Clean vertical timeline combining workspace activity and personalized change feed
 * - 5 intuitive filters: All, Legislative updates, Company exposure, Alerts, Monitoring activity
 * - Clear explanation per item: what happened, when, why it matters, and available action
 * - Alert acknowledgement action preserving existing alertsApi behavior
 * - Calm empty state without redundant alert counters
 */

"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import type {
  PersonalizedChangeFeedItem,
  WorkspaceActivityItem,
} from "@/types/api";
import { EpistemicBadge } from "@/components/ui/EpistemicBadge";
import { CheckIcon, ChevronDownIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

export type ActivityTimelineFilter =
  | "ALL"
  | "LEGISLATIVE"
  | "COMPANY"
  | "ALERTS"
  | "MONITORING";

export interface ActivityAndAlertsProps {
  activity: WorkspaceActivityItem[];
  changeFeed: PersonalizedChangeFeedItem[];
  loading: boolean;
  onOpenBillDrawer: (billId: string, title?: string) => void;
  onAcknowledgeAlert?: (alertEventId: string) => Promise<void>;
}

interface TimelineEntry {
  id: string;
  category: Exclude<ActivityTimelineFilter, "ALL">;
  title: string;
  summary: string;
  entityName: string;
  entityType: string;
  entityId: string;
  epistemicStatus: string;
  timestamp: string;
  deepLink: string;
  isAlert: boolean;
  alertEventId?: string;
}

function formatRelativeDate(ts?: string | null): string {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function ActivityAndAlerts({
  activity,
  changeFeed,
  loading,
  onOpenBillDrawer,
  onAcknowledgeAlert,
}: ActivityAndAlertsProps) {
  const [filter, setFilter] = useState<ActivityTimelineFilter>("ALL");
  const [filterChangeCount, setFilterChangeCount] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [acknowledgedIds, setAcknowledgedIds] = useState<Set<string>>(new Set());

  const entries = useMemo<TimelineEntry[]>(() => {
    const map = new Map<string, TimelineEntry>();

    for (const item of activity) {
      const isAlert = item.activity_id.startsWith("alert_");
      const isMonitoring = item.activity_id.startsWith("mon_");
      const entUpper = (item.entity_type || "").toUpperCase();
      let category: TimelineEntry["category"] = "LEGISLATIVE";
      if (isAlert) category = "ALERTS";
      else if (isMonitoring) category = "MONITORING";
      else if (entUpper === "COMPANY") category = "COMPANY";

      map.set(item.activity_id, {
        id: item.activity_id,
        category,
        title: item.title,
        summary: item.summary,
        entityName: item.entity_name,
        entityType: entUpper,
        entityId: item.entity_id,
        epistemicStatus: item.epistemic_status || "OBSERVED",
        timestamp: item.timestamp,
        deepLink: item.deep_link || "/alerts",
        isAlert,
        alertEventId: isAlert ? item.activity_id.replace(/^alert_/, "") : undefined,
      });
    }

    for (const ch of changeFeed) {
      const key = `cf_${ch.event_id}`;
      if (map.has(key)) continue;
      map.set(key, {
        id: key,
        category: "LEGISLATIVE",
        title: ch.bill_title,
        summary: ch.relevance_reason || `${ch.event_type.replace(/_/g, " ")} detected`,
        entityName: ch.bill_title,
        entityType: "BILL",
        entityId: ch.bill_id,
        epistemicStatus: ch.epistemic_status || "FACT",
        timestamp: ch.detected_at,
        deepLink: ch.deep_link || `/bills/${ch.bill_id}`,
        isAlert: false,
      });
    }

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
    );
  }, [activity, changeFeed]);

  const filtered = useMemo(() => {
    if (filter === "ALL") return entries;
    if (filter === "LEGISLATIVE") {
      return entries.filter((e) => e.category === "LEGISLATIVE" || e.entityType === "BILL");
    }
    if (filter === "COMPANY") {
      return entries.filter((e) => e.category === "COMPANY" || e.entityType === "COMPANY");
    }
    if (filter === "ALERTS") {
      return entries.filter((e) => e.isAlert);
    }
    if (filter === "MONITORING") {
      return entries.filter((e) => e.category === "MONITORING");
    }
    return entries;
  }, [entries, filter]);

  const INITIAL_COUNT = 5;
  const visible = showAll ? filtered : filtered.slice(0, INITIAL_COUNT);
  const remaining = Math.max(0, filtered.length - INITIAL_COUNT);

  const filterOptions: Array<{ id: ActivityTimelineFilter; label: string }> = [
    { id: "ALL", label: "All" },
    { id: "LEGISLATIVE", label: "Legislative updates" },
    { id: "COMPANY", label: "Company exposure" },
    { id: "ALERTS", label: "Alerts" },
    { id: "MONITORING", label: "Monitoring" },
  ];

  const handleAck = async (entry: TimelineEntry) => {
    if (!entry.alertEventId || !onAcknowledgeAlert) return;
    setAcknowledgedIds((prev) => new Set(prev).add(entry.id));
    try {
      await onAcknowledgeAlert(entry.alertEventId);
    } catch {
      // Revert optimistic mark on failure
      setAcknowledgedIds((prev) => {
        const next = new Set(prev);
        next.delete(entry.id);
        return next;
      });
    }
  };

  return (
    <section
      data-testid="activity-alerts-section"
      aria-label="Recent Activity and Alerts"
      className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-4"
      style={{ boxShadow: "var(--ws-shadow-sm)" }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-3.5 border-b border-[var(--ws-border-subtle)]">
        <div>
          <h2 className="text-[18px] sm:text-[19px] font-semibold tracking-tight text-[var(--ws-text-primary)] leading-snug">
            Recent Activity &amp; Alerts
          </h2>
          <p className="text-[13px] text-[var(--ws-text-muted)] mt-0.5 leading-relaxed">
            Updates across your bills, companies, and alerts
          </p>
        </div>
        <Link
          href="/alerts"
          className="text-[12.5px] font-medium text-[var(--ws-accent-text)] hover:underline shrink-0 pt-0.5"
        >
          Alerts Center
        </Link>
      </div>

      {/* Filter Pills */}
      <div
        role="tablist"
        aria-label="Filter recent activity"
        className="flex flex-wrap items-center gap-1.5"
      >
        {filterOptions.map((opt) => {
          const isActive = filter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                if (opt.id !== filter) {
                  setFilterChangeCount((c) => c + 1);
                }
                setFilter(opt.id);
                setShowAll(false);
              }}
              className={cn(
                "px-2.5 py-1 rounded-lg text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]",
                isActive
                  ? "bg-[var(--ws-accent)] text-white font-semibold"
                  : "bg-[var(--ws-canvas)] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] border border-[var(--ws-border-subtle)]"
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Loading */}
      {loading && (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="h-20 rounded-xl bg-[var(--ws-canvas)] border border-[var(--ws-border-subtle)] animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Calm Empty State */}
      {!loading && filtered.length === 0 && (
        <div
          key={`empty-${filter}-${filterChangeCount}`}
          data-testid="activity-empty-state"
          className={cn(
            filterChangeCount > 0 ? "ws-tab-panel" : "ws-reveal-item",
            "rounded-xl border border-dashed border-[var(--ws-border)] bg-[var(--ws-canvas)] p-6 text-center space-y-2.5"
          )}
        >
          <p className="text-[15px] font-semibold text-[var(--ws-text-primary)]">
            All caught up
          </p>
          <p className="text-[13px] text-[var(--ws-text-muted)] leading-relaxed">
            No recent updates match this filter. Status shifts and risk alerts for your watched entities will appear here automatically.
          </p>
          <div className="pt-1 flex items-center justify-center gap-3">
            <Link
              href="/latest-bills"
              className="text-[13px] font-medium text-[var(--ws-accent-text)] hover:underline"
            >
              Explore latest developments →
            </Link>
          </div>
        </div>
      )}

      {/* Compact Timeline */}
      {!loading && visible.length > 0 && (
        <ol
          key={`timeline-${filter}-${filterChangeCount}`}
          data-testid="activity-timeline-list"
          className="ws-persona-swap ws-timeline-rail relative space-y-3.5 pl-[18px] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-[var(--ws-border-strong)]"
        >
          {visible.map((entry, idx) => {
            const isAcked = acknowledgedIds.has(entry.id);
            const isBillLink =
              entry.entityType === "BILL" && Boolean(entry.entityId);

            return (
              <li
                key={entry.id}
                data-testid={`activity-timeline-item-${idx}`}
                style={{ ["--stagger-index" as string]: Math.min(idx, 5) }}
                className={cn(
                  filterChangeCount > 0 ? "ws-filter-item-enter" : "ws-reveal-item",
                  "relative"
                )}
              >
                {/* Timeline dot */}
                <span
                  aria-hidden="true"
                  style={{ ["--stagger-index" as string]: Math.min(idx, 5) }}
                  className={cn(
                    "ws-timeline-dot absolute -left-[18px] top-2 w-2.5 h-2.5 rounded-full border-2 border-[var(--ws-surface)]",
                    entry.isAlert ? "bg-rose-500" : "bg-[var(--ws-accent)]"
                  )}
                />

                <div className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] p-4 space-y-2 hover:border-[var(--ws-border-strong)] transition-colors">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <EpistemicBadge
                        type={entry.epistemicStatus}
                        size="sm"
                        showBracket
                        className="!text-[11px] !px-1.5 !py-0.5"
                      />
                      <span className="text-[12px] font-medium text-[var(--ws-text-secondary)] truncate">
                        {entry.entityName}
                      </span>
                    </div>
                    <time className="text-[12px] text-[var(--ws-text-muted)] font-tabular shrink-0">
                      {formatRelativeDate(entry.timestamp)}
                    </time>
                  </div>

                  <p className="text-[14px] font-semibold text-[var(--ws-text-primary)] leading-snug">
                    {entry.title}
                  </p>
                  <p className="text-[13px] text-[var(--ws-text-secondary)] leading-relaxed">
                    {entry.summary}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--ws-border-subtle)]">
                    {entry.isAlert && onAcknowledgeAlert ? (
                      <button
                        type="button"
                        disabled={isAcked}
                        onClick={() => handleAck(entry)}
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)] disabled:text-emerald-500 transition-colors"
                      >
                        <CheckIcon size="xs" />
                        <span>{isAcked ? "Acknowledged" : "Mark read"}</span>
                      </button>
                    ) : (
                      <span className="text-[12px] text-[var(--ws-text-muted)] capitalize">
                        {entry.category.toLowerCase()}
                      </span>
                    )}

                    {isBillLink ? (
                      <button
                        type="button"
                        onClick={() => onOpenBillDrawer(entry.entityId, entry.entityName)}
                        className="text-[12.5px] font-medium text-[var(--ws-accent-text)] hover:underline"
                      >
                        Inspect →
                      </button>
                    ) : (
                      <Link
                        href={entry.deepLink}
                        className="text-[12.5px] font-medium text-[var(--ws-accent-text)] hover:underline"
                      >
                        View Details →
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {/* Expand older activity */}
      {!loading && (remaining > 0 || showAll) && (
        <div className="pt-2 border-t border-[var(--ws-border-subtle)]">
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--ws-accent-text)] hover:underline"
          >
            <span>{showAll ? "Show fewer updates" : `Show ${remaining} older update${remaining === 1 ? "" : "s"}`}</span>
            <ChevronDownIcon
              size="xs"
              className={cn("transition-transform duration-150", showAll && "rotate-180")}
            />
          </button>
        </div>
      )}
    </section>
  );
}

export default ActivityAndAlerts;
