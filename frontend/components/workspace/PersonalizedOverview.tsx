/**
 * components/workspace/PersonalizedOverview.tsx
 * =============================================
 * Section B — Personalized Overview Metric Strip & First-Time Empty State.
 *
 * Design principles:
 * - Compact, spacious summary bar showing only relevant, meaningful metrics for the persona.
 * - Avoids padding the layout with meaningless zero cards.
 * - Clicking a metric navigates to its existing detailed destination or focuses the watchlist tab.
 * - If the user has zero monitored entities, alerts, and notifications, renders a calm,
 *   actionable empty-state onboarding card to add a first bill or company.
 */

"use client";

import React from "react";
import Link from "next/link";
import type { CanonicalPersona } from "@/lib/onboarding/handoff";
import { WORKSPACE_PERSONA_VIEWS } from "@/lib/workspace/personaConfig";
import type {
  WorkspaceGroupedActivityResponse,
  WorkspaceSummaryResponse,
} from "@/types/api";
import { cn } from "@/lib/utils";

export type WatchlistTabKey = "bills" | "companies" | "industries" | "jurisdictions";

export interface PersonalizedOverviewProps {
  persona: CanonicalPersona;
  summary: WorkspaceSummaryResponse | null;
  grouped: WorkspaceGroupedActivityResponse | null;
  loading: boolean;
  onSelectWatchlistTab: (tab: WatchlistTabKey) => void;
  onOpenWatchlistDrawer: () => void;
  onOpenGuidance: () => void;
  onOpenNotifications: () => void;
}

interface MetricDefinition {
  id: "bills" | "companies" | "alerts" | "notifications" | "changes" | "industries";
  label: string;
  sublabel: string;
  value: number;
  accentClass: string;
  href?: string;
  onClick?: () => void;
}

export function PersonalizedOverview({
  persona,
  summary,
  grouped,
  loading,
  onSelectWatchlistTab,
  onOpenWatchlistDrawer,
  onOpenGuidance,
  onOpenNotifications,
}: PersonalizedOverviewProps) {
  const personaView = WORKSPACE_PERSONA_VIEWS[persona];

  // Harmonize watched counts faithfully from both summary and grouped watchlist endpoints
  const watchedBills = Math.max(summary?.watched_bills ?? 0, grouped?.bills.length ?? 0);
  const watchedCompanies = Math.max(summary?.watched_companies ?? 0, grouped?.companies.length ?? 0);
  const watchedIndustries = Math.max(summary?.watched_industries ?? 0, grouped?.industries.length ?? 0);
  const watchedStates = Math.max(
    summary?.watched_states ?? 0,
    summary?.watched_jurisdictions ?? 0,
    grouped?.jurisdictions.length ?? 0
  );
  const activeAlerts = summary?.active_alerts ?? 0;
  const unreadNotifications = summary?.unread_notifications ?? 0;
  const recentChanges = summary?.recent_changes_count ?? 0;

  const totalWatchedEntities = watchedBills + watchedCompanies + watchedIndustries + watchedStates;
  const isCompletelyEmpty =
    !loading && totalWatchedEntities === 0 && activeAlerts === 0 && unreadNotifications === 0 && recentChanges === 0;

  if (loading) {
    return (
      <section aria-label="Workspace overview loading" className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-[88px] rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 animate-pulse"
          >
            <div className="h-3 w-24 rounded bg-[var(--ws-surface-elevated)] mb-3" />
            <div className="h-6 w-12 rounded bg-[var(--ws-surface-elevated)]" />
          </div>
        ))}
      </section>
    );
  }

  // Actionable empty state when user has no monitored entities yet
  if (isCompletelyEmpty) {
    return (
      <section
        data-testid="workspace-empty-overview"
        aria-label="Start building your workspace"
        className="ws-persona-swap rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 sm:p-7 flex flex-col md:flex-row md:items-center md:justify-between gap-5"
        style={{ boxShadow: "var(--ws-shadow-sm)" }}
      >
        <div className="space-y-1.5 max-w-2xl">
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--ws-accent-text)]">
            Getting Started · {personaView.shortLabel} View
          </span>
          <h2 className="text-[18px] sm:text-[20px] font-semibold text-[var(--ws-text-primary)]">
            Start tracking bills or companies that matter to you
          </h2>
          <p className="text-[14px] sm:text-[14.5px] text-[var(--ws-text-secondary)] leading-relaxed">
            {personaView.emptyWorkspaceHint}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenWatchlistDrawer}
            data-testid="empty-add-first-entity-btn"
            className="h-9 px-4 rounded-lg bg-[var(--ws-accent)] hover:bg-[var(--ws-accent-hover)] text-white text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
          >
            Add First Bill or Company
          </button>
          <button
            type="button"
            onClick={onOpenGuidance}
            className="h-9 px-3.5 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-elevated)] hover:bg-[var(--ws-surface-hover)] text-[13px] font-medium text-[var(--ws-text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
          >
            Platform Guide
          </button>
        </div>
      </section>
    );
  }

  const allMetrics: Record<MetricDefinition["id"], MetricDefinition> = {
    bills: {
      id: "bills",
      label: "Bills Monitored",
      sublabel: "Central & State",
      value: watchedBills,
      accentClass: "bg-[var(--ws-accent)]",
      onClick: () => onSelectWatchlistTab("bills"),
    },
    companies: {
      id: "companies",
      label: "Companies Watched",
      sublabel: "Corporate exposure",
      value: watchedCompanies,
      accentClass: "bg-emerald-500",
      onClick: () => onSelectWatchlistTab("companies"),
    },
    alerts: {
      id: "alerts",
      label: "Active Alerts",
      sublabel: "Unread triggers",
      value: activeAlerts,
      accentClass: "bg-rose-500",
      href: "/alerts",
    },
    notifications: {
      id: "notifications",
      label: "Notifications",
      sublabel: "Require review",
      value: unreadNotifications,
      accentClass: "bg-amber-500",
      onClick: onOpenNotifications,
    },
    changes: {
      id: "changes",
      label: "Recent Changes",
      sublabel: "Last 7 days",
      value: recentChanges,
      accentClass: "bg-sky-500",
      href: "/live-discovery",
    },
    industries: {
      id: "industries",
      label: "Monitored Sectors",
      sublabel: "Tracked industries",
      value: watchedIndustries,
      accentClass: "bg-indigo-400",
      onClick: () => onSelectWatchlistTab("industries"),
    },
  };

  // Show only meaningful metrics (non-zero), ordered by the selected persona's priorities.
  // Never pad with empty zero tiles.
  const ordered = personaView.metricPriority
    .map((key) => allMetrics[key])
    .filter((m) => m.value > 0);

  // Always show at most 5 clean metrics in a single balanced strip
  const visibleMetrics = ordered.slice(0, 5);

  if (visibleMetrics.length === 0) return null;

  const gridColsClass =
    visibleMetrics.length === 1
      ? "grid-cols-1 sm:grid-cols-2"
      : visibleMetrics.length === 2
      ? "grid-cols-2"
      : visibleMetrics.length === 3
      ? "grid-cols-1 sm:grid-cols-3"
      : visibleMetrics.length === 4
      ? "grid-cols-2 lg:grid-cols-4"
      : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5";

  return (
    <section
      key={`overview-${persona}`}
      data-testid="workspace-overview-strip"
      aria-label="Workspace overview summary"
      className={cn(
        "grid divide-y sm:divide-y-0 sm:divide-x divide-[var(--ws-border-subtle)] rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] overflow-hidden",
        gridColsClass
      )}
      style={{ boxShadow: "var(--ws-shadow-sm)" }}
    >
      {visibleMetrics.map((metric, idx) => {
        const inner = (
          <div
            style={{ ["--stagger-index" as string]: idx }}
            className="ws-metric-reveal flex flex-col justify-between h-full px-5 py-[18px] text-left"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[var(--ws-text-secondary)]">
                {metric.label}
              </span>
              <span
                aria-hidden="true"
                className={cn("w-2.5 h-2.5 rounded-full opacity-85", metric.accentClass)}
              />
            </div>
            <div className="mt-2.5 flex items-baseline justify-between gap-2">
              <span className="text-[30px] leading-none font-semibold tracking-tight tabular-nums font-mono text-[var(--ws-text-primary)]">
                {metric.value}
              </span>
              <span className="text-[13px] text-[var(--ws-text-muted)] truncate">
                {metric.sublabel}
              </span>
            </div>
          </div>
        );

        if (metric.href) {
          return (
            <Link
              key={metric.id}
              href={metric.href}
              data-testid={`overview-metric-${metric.id}`}
              className="block hover:bg-[var(--ws-surface-hover)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ws-accent)]"
            >
              {inner}
            </Link>
          );
        }

        return (
          <button
            key={metric.id}
            type="button"
            onClick={metric.onClick}
            data-testid={`overview-metric-${metric.id}`}
            className="block w-full hover:bg-[var(--ws-surface-hover)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ws-accent)]"
          >
            {inner}
          </button>
        );
      })}
    </section>
  );
}

export default PersonalizedOverview;
