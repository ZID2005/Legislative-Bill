/**
 * app/live-discovery/LiveIntakeFeedContent.tsx
 * ============================================
 * Task 1.20B-D1-Phase-B — Admin-Only Live Intake Feed Route Content.
 *
 * Protected by the shared fail-closed AdminRouteGuard (backend-verified ADMIN or OWNER
 * via GET /api/v1/auth/me). Unauthorized visitors never mount operational intake components,
 * never trigger operational monitoring API calls, and receive zero sensitive operational DOM.
 *
 * For verified ADMIN and OWNER users, preserves the existing real-API-backed Live Intake Feed
 * experience (live source discovery, verification info, source health diagnostics, quarantine
 * audit queue) alongside a compact Mercury administrative operations strip bridging directly
 * to ingestion monitoring, processing history, detected changes, and scheduler operations
 * without creating a duplicate dashboard.
 */

"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { UserSession } from "@/lib/api/auth";
import { monitoringApi } from "@/lib/api/monitoring";
import { isApiError } from "@/lib/errors";
import { AdminRouteGuard } from "@/components/auth/AdminRouteGuard";
import LatestBillsContent from "@/app/latest-bills/LatestBillsContent";
import type {
  MonitoringOverview,
  MonitoringRunDetail,
  PaginatedResponse,
} from "@/types/api";

interface LiveKnowledgeStatsSummary {
  total_records?: number;
  quarantined_count?: number;
  central_count?: number;
  state_count?: number;
  duplicate_discoveries?: number;
}

function formatRunTimestamp(iso?: string | null): string {
  if (!iso) return "No recorded runs";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function AuthorizedLiveIntakeFeed({
  user,
  onAuthFailure,
}: {
  user: UserSession;
  onAuthFailure: (statusCode: 401 | 403) => void;
}) {
  const [overview, setOverview] = useState<MonitoringOverview | null>(null);
  const [latestRun, setLatestRun] = useState<MonitoringRunDetail | null>(null);
  const [knowledgeStats, setKnowledgeStats] =
    useState<LiveKnowledgeStatsSummary | null>(null);

  useEffect(() => {
    let cancelled = false;

    const handleErr = (err: unknown) => {
      if (isApiError(err) && (err.status === 401 || err.status === 403)) {
        onAuthFailure(err.status);
      }
    };

    if (typeof monitoringApi.getOverview === "function") {
      Promise.resolve(monitoringApi.getOverview())
        .then((res: MonitoringOverview) => {
          if (!cancelled && res) setOverview(res);
        })
        .catch(handleErr);
    }

    if (typeof monitoringApi.getRuns === "function") {
      Promise.resolve(monitoringApi.getRuns({ page: 1, limit: 1 }))
        .then(
          (res: PaginatedResponse<MonitoringRunDetail> | MonitoringRunDetail[]) => {
            if (cancelled || !res) return;
            const first = Array.isArray(res) ? res[0] : res.items?.[0];
            if (first) setLatestRun(first);
          }
        )
        .catch(handleErr);
    }

    if (typeof monitoringApi.getLiveKnowledgeStats === "function") {
      Promise.resolve(monitoringApi.getLiveKnowledgeStats())
        .then((res: LiveKnowledgeStatsSummary) => {
          if (!cancelled && res) setKnowledgeStats(res);
        })
        .catch(handleErr);
    }

    return () => {
      cancelled = true;
    };
  }, [onAuthFailure]);

  const roleBadge = String(user.role || "ADMIN").toUpperCase();

  const adminOperationalContext = useMemo(
    () => ({
      user,
      onAuthFailure,
      topSlot: ({
        openQuarantine,
        toggleSourceDiagnostics,
        quarantinedCount,
        sourceHealthExpanded,
      }: {
        openQuarantine: () => void;
        toggleSourceDiagnostics: () => void;
        quarantinedCount: number;
        sourceHealthExpanded: boolean;
      }) => {
        const effectiveQuarantineCount = Math.max(
          quarantinedCount,
          knowledgeStats?.quarantined_count ?? 0
        );
        const enabledSources = overview?.enabled_sources;
        const totalSources = overview?.total_sources;
        const totalLiveRecords = knowledgeStats?.total_records;

        return (
          <section
            data-testid="live-intake-admin-banner"
            aria-label="Administrator Live Intake Operations"
            className="lb-surface rounded-[14px] border border-[var(--lb-cobalt-border)] p-[16px] sm:p-[20px] space-y-[14px]"
          >
            {/* Header Row */}
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-[12px]">
              <div className="space-y-[4px]">
                <div className="flex flex-wrap items-center gap-[8px]">
                  <span className="inline-flex items-center gap-[6px] px-[8px] py-[2.5px] rounded-[6px] bg-[var(--lb-cobalt-soft,rgba(82,102,235,0.14))] border border-[var(--lb-cobalt-border)] text-[10.5px] font-mono font-semibold uppercase tracking-wider text-[var(--lb-cobalt-text)]">
                    <span
                      aria-hidden="true"
                      className="h-[6px] w-[6px] rounded-full bg-[var(--lb-cobalt)]"
                    />
                    Admin Operational Tool · {roleBadge}
                  </span>
                  <span className="text-[11px] font-mono text-[var(--lb-text-muted)]">
                    Backend-verified session · Live Intake Feed
                  </span>
                </div>
                <h2 className="lb-display text-[17px] sm:text-[18px] font-semibold tracking-[-0.015em] text-[var(--lb-text-primary)]">
                  Live Intake Feed — Ingestion, Verification &amp; Quarantine Operations
                </h2>
              </div>

              {/* Direct Operational Controls */}
              <div className="flex flex-wrap items-center gap-[8px]">
                <button
                  type="button"
                  onClick={toggleSourceDiagnostics}
                  data-testid="live-intake-source-health-btn"
                  className="inline-flex items-center gap-[6px] h-[32px] px-[12px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] hover:border-[var(--lb-cobalt-border)] text-[12px] font-medium text-[var(--lb-text-primary)] transition-colors cursor-pointer"
                >
                  <span>
                    {sourceHealthExpanded
                      ? "Hide Source Diagnostics"
                      : "Source Health Diagnostics"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={openQuarantine}
                  data-testid="live-intake-quarantine-btn"
                  className="inline-flex items-center gap-[6px] h-[32px] px-[12px] rounded-[8px] border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/15 text-[12px] font-medium text-amber-600 dark:text-amber-300 transition-colors cursor-pointer"
                >
                  <span>Quarantine Queue</span>
                  <span className="font-mono tabular-nums text-[11px] px-[5px] py-[1px] rounded bg-amber-500/15">
                    {effectiveQuarantineCount}
                  </span>
                </button>
                <Link
                  href="/monitoring"
                  className="inline-flex items-center gap-[6px] h-[32px] px-[12px] rounded-[8px] bg-[#5266eb] hover:bg-[#4356db] text-[12px] font-semibold text-white transition-colors"
                >
                  <span>Monitoring Operations →</span>
                </Link>
              </div>
            </div>

            {/* Compact Operational Telemetry Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-[10px] pt-[12px] border-t border-[var(--lb-border-subtle)] text-[12px]">
              <div className="rounded-[9px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] px-[12px] py-[10px]">
                <p className="text-[10.5px] font-mono uppercase tracking-wider text-[var(--lb-text-muted)]">
                  Ingestion Sources
                </p>
                <p className="mt-[3px] text-[14px] font-mono font-semibold text-[var(--lb-text-primary)] tabular-nums">
                  {typeof enabledSources === "number" &&
                  typeof totalSources === "number"
                    ? `${enabledSources} / ${totalSources} active`
                    : "Verified Registry"}
                </p>
              </div>

              <div className="rounded-[9px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] px-[12px] py-[10px]">
                <p className="text-[10.5px] font-mono uppercase tracking-wider text-[var(--lb-text-muted)]">
                  Live Knowledge Layer
                </p>
                <p className="mt-[3px] text-[14px] font-mono font-semibold text-[var(--lb-text-primary)] tabular-nums">
                  {typeof totalLiveRecords === "number"
                    ? `${totalLiveRecords} records · KNOWLEDGE_ONLY`
                    : "KNOWLEDGE_ONLY · 0 Predictions"}
                </p>
              </div>

              <div className="rounded-[9px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] px-[12px] py-[10px]">
                <p className="text-[10.5px] font-mono uppercase tracking-wider text-[var(--lb-text-muted)]">
                  Quarantine Audit
                </p>
                <p className="mt-[3px] text-[14px] font-mono font-semibold text-[var(--lb-text-primary)] tabular-nums">
                  {effectiveQuarantineCount} quarantined{" "}
                  {effectiveQuarantineCount === 1 ? "item" : "items"}
                </p>
              </div>

              <div className="rounded-[9px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] px-[12px] py-[10px]">
                <p className="text-[10.5px] font-mono uppercase tracking-wider text-[var(--lb-text-muted)]">
                  Latest Processing Run
                </p>
                <p className="mt-[3px] text-[13px] font-mono font-semibold text-[var(--lb-text-primary)] truncate">
                  {latestRun
                    ? `${latestRun.status} · ${formatRunTimestamp(
                        latestRun.completed_at || latestRun.started_at
                      )}`
                    : "View Processing History"}
                </p>
              </div>
            </div>

            {/* Deep Links to Existing Monitoring Center Tabs (Zero Duplication) */}
            <nav
              aria-label="Administrative monitoring workflows"
              className="flex flex-wrap items-center gap-x-[16px] gap-y-[6px] pt-[2px] text-[12px] text-[var(--lb-text-muted)]"
            >
              <span className="text-[10.5px] font-mono uppercase tracking-wider text-[var(--lb-text-faint,var(--lb-text-muted))]">
                Admin Workflows:
              </span>
              <Link
                href="/monitoring?tab=sources"
                className="text-[var(--lb-cobalt-text)] hover:underline font-medium"
              >
                Source Registry
              </Link>
              <Link
                href="/monitoring?tab=history"
                className="text-[var(--lb-cobalt-text)] hover:underline font-medium"
              >
                Processing History
              </Link>
              <Link
                href="/monitoring?tab=changes"
                className="text-[var(--lb-cobalt-text)] hover:underline font-medium"
              >
                Detected Changes
              </Link>
              <Link
                href="/monitoring?tab=discovery"
                className="text-[var(--lb-cobalt-text)] hover:underline font-medium"
              >
                Discovery Events
              </Link>
              <Link
                href="/monitoring?tab=scheduler"
                className="text-[var(--lb-cobalt-text)] hover:underline font-medium"
              >
                Scheduler &amp; Manual Check
              </Link>
            </nav>
          </section>
        );
      },
    }),
    [user, onAuthFailure, overview, latestRun, knowledgeStats, roleBadge]
  );

  return (
    <div data-testid="live-intake-authorized-root">
      <LatestBillsContent adminOperationalContext={adminOperationalContext} />
    </div>
  );
}

export function LiveIntakeFeedContent() {
  return (
    <AdminRouteGuard
      fallbackRoute="/live-discovery"
      resourceName="Live Intake Feed"
      resourceDescription="Live Intake Feed is an administrative operational interface requiring a backend-verified ADMIN or OWNER session. Redirecting to sign in…"
      testIdPrefix="live-intake"
    >
      {({ user, onAuthFailure }) => (
        <AuthorizedLiveIntakeFeed user={user} onAuthFailure={onAuthFailure} />
      )}
    </AdminRouteGuard>
  );
}

export default LiveIntakeFeedContent;
