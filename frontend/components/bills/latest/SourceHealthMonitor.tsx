/**
 * components/bills/latest/SourceHealthMonitor.tsx
 * ===============================================
 * Task 1.20B-B — Progressive Source Transparency & Coverage Disclosure.
 *
 * Replaces the noisy DevOps Source Health card for ordinary users:
 *   - Collapsed by default so legislative developments stay above the fold.
 *   - Ordinary users see ONLY calm, plain-language source verification:
 *     official source, last verified timestamp, verified/delayed/degraded/unavailable
 *     state, official portal links, and honest coverage limitations.
 *   - NEVER exposes raw TLS certificate errors, SPA scrape jargon, queue counters,
 *     or unauthenticated sync triggers to ordinary users.
 *   - Authorized Administrators (verified strictly via backend RBAC role ADMIN/OWNER,
 *     NEVER unlocked by persona selection) may opt into a read-only Administrator
 *     Diagnostics disclosure with quarantine audit review and link to /monitoring.
 */

"use client";

import React, { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type {
  LatestBillsSourceHealth,
  SourceHealthSummaryItem,
  ViewerAccessProfile,
} from "./types";
import {
  OperationalStatusBadge,
  PublicVerificationBadge,
  formatShortTimestampIST,
  getPlainLanguageSourceNote,
  mapOperationalToPublicState,
  resolveOverallPublicState,
} from "./LatestIndicators";

export interface SourceHealthMonitorProps {
  panelId: string;
  sourceHealth?: LatestBillsSourceHealth | null;
  adminSourceHealth?: LatestBillsSourceHealth | null;
  quarantinedCount?: number;
  expanded: boolean;
  onClose: () => void;
  viewerAccess: ViewerAccessProfile;
  onOpenQuarantine?: () => void;
}

function PublicSourceRow({ source }: { source: SourceHealthSummaryItem }) {
  const publicState = mapOperationalToPublicState(source.operational_status);
  const note = getPlainLanguageSourceNote(source);

  return (
    <div className="flex flex-col gap-[8px] sm:flex-row sm:items-start sm:justify-between py-[12px] border-b border-[var(--lb-border-subtle)] last:border-b-0">
      <div className="min-w-0 flex-1 space-y-[4px]">
        <div className="flex flex-wrap items-center gap-[8px]">
          <span className="text-[13.5px] font-semibold text-[var(--lb-text-primary)] leading-snug">
            {source.source_name}
          </span>
          <span className="text-[11.5px] text-[var(--lb-text-muted)]">
            {source.jurisdiction === "central"
              ? "Central Parliament"
              : source.state || "State Assembly"}
          </span>
        </div>

        <p className="text-[12.5px] text-[var(--lb-text-secondary)] leading-relaxed">
          {note}
        </p>

        <div className="flex flex-wrap items-center gap-x-[14px] gap-y-[4px] pt-[2px] text-[12px] text-[var(--lb-text-muted)]">
          <PublicVerificationBadge state={publicState} minimal />
          <span aria-hidden="true" className="text-[var(--lb-text-slate)]">
            ·
          </span>
          <span>
            Last verified:{" "}
            <span className="font-mono text-[var(--lb-text-secondary)] tabular-nums">
              {source.last_success_at
                ? formatShortTimestampIST(source.last_success_at)
                : "Unavailable"}
            </span>
          </span>
        </div>
      </div>

      {source.source_url && (
        <a
          href={source.source_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-[4px] text-[12px] font-medium text-[var(--lb-cobalt-text)] hover:underline whitespace-nowrap shrink-0 self-start sm:mt-[2px]"
        >
          <span>Official Portal</span>
          <svg
            width={11.5}
            height={11.5}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M7 17 17 7" />
            <path d="M7 7h10v10" />
          </svg>
        </a>
      )}
    </div>
  );
}

export function SourceHealthMonitor({
  panelId,
  sourceHealth,
  adminSourceHealth,
  quarantinedCount = 0,
  expanded,
  onClose,
  viewerAccess,
  onOpenQuarantine,
}: SourceHealthMonitorProps) {
  const [adminDiagOpen, setAdminDiagOpen] = useState(false);

  if (!sourceHealth) {
    return null;
  }

  const activeSources = sourceHealth.sources.filter((s) => s.enabled);
  const adminActiveSources = (adminSourceHealth?.sources ?? sourceHealth.sources).filter(
    (s) => s.enabled
  );
  const plannedSources = sourceHealth.sources.filter((s) => !s.enabled);
  const overall = resolveOverallPublicState(sourceHealth);

  return (
    <section
      id={panelId}
      aria-label="Official source verification and coverage limitations"
      data-open={expanded ? "true" : "false"}
      aria-hidden={!expanded}
      className="lb-expand-grid"
    >
      <div className="lb-expand-inner">
        <div className="lb-surface rounded-[14px] p-[18px] sm:p-[24px] space-y-[20px]">
          {/* Header Row */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-[12px] pb-[14px] border-b border-[var(--lb-border-subtle)]">
            <div className="space-y-[5px] max-w-[740px]">
              <div className="flex flex-wrap items-center gap-[10px]">
                <h2 className="lb-display text-[17px] font-semibold tracking-[-0.015em] text-[var(--lb-text-primary)]">
                  Official Sources &amp; Coverage Disclosure
                </h2>
                <PublicVerificationBadge
                  state={overall.state}
                  label={overall.label}
                />
              </div>
              <p className="text-[13px] leading-relaxed text-[var(--lb-text-secondary)]">
                {overall.shortDescription}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="text-[12px] font-medium text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] transition-colors cursor-pointer self-start shrink-0"
            >
              Hide details
            </button>
          </div>

          {/* Active Official Sources — Plain Language for All Readers */}
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--lb-text-muted)] mb-[6px]">
              Monitored Official Sources ({activeSources.length})
            </h3>
            <div className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-[28px]">
              {activeSources.map((src) => (
                <PublicSourceRow key={src.source_id} source={src} />
              ))}
            </div>
          </div>

          {/* Honest National Coverage Limitations */}
          <div className="pt-[14px] border-t border-[var(--lb-border-subtle)] grid grid-cols-1 lg:grid-cols-2 gap-[16px] text-[12.5px] leading-[1.6] text-[var(--lb-text-secondary)]">
            <div className="space-y-[4px]">
              <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--lb-text-muted)]">
                Coverage Limitations
              </h3>
              <p>
                Seance currently tracks Central Parliament legislation and 4 State Assemblies
                (Andhra Pradesh, Karnataka, Kerala, and Telangana).{" "}
                {plannedSources.length > 0 && (
                  <>
                    Planned states ({plannedSources.map((s) => s.state || s.source_name).join(", ")})
                    and 19 additional Indian States are not yet connected and are never reported as
                    verified.{" "}
                  </>
                )}
                Separate State eGazette-only ordinances are not yet ingested.
              </p>
            </div>

            <div className="space-y-[4px]">
              <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--lb-text-muted)]">
                Verification &amp; Analytical Integrity
              </h3>
              <p>
                Official legislative dates (Introduction, Publication, Passage, Assent, Gazette)
                are always separated from tracking timestamps, and missing portal dates are never
                invented. Newly discovered bills stay strictly separate from frozen quantitative
                stock models, and State bills carry qualitative intelligence only (zero stock
                predictions).
              </p>
            </div>
          </div>

          {/* Authorized Administrator-Only Technical Provenance & Operations Link */}
          {viewerAccess.isAdmin && (
            <div
              data-testid="admin-technical-diagnostics"
              className="pt-[14px] border-t border-[var(--lb-border-subtle)] space-y-[12px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-[10px]">
                <button
                  type="button"
                  onClick={() => setAdminDiagOpen((prev) => !prev)}
                  aria-expanded={adminDiagOpen}
                  className="inline-flex items-center gap-[6px] text-[12px] font-medium text-[var(--lb-text-secondary)] hover:text-[var(--lb-text-primary)] cursor-pointer"
                >
                  <span>Administrator Technical Telemetry ({viewerAccess.roleLabel})</span>
                  <svg
                    width={12}
                    height={12}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    aria-hidden="true"
                    className={cn(
                      "transition-transform duration-200",
                      adminDiagOpen && "rotate-180"
                    )}
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>

                <div className="flex flex-wrap items-center gap-[10px]">
                  {quarantinedCount > 0 && onOpenQuarantine && (
                    <button
                      type="button"
                      onClick={onOpenQuarantine}
                      className="text-[12px] font-medium text-[var(--lb-health-delayed-text)] hover:underline cursor-pointer"
                    >
                      Quarantine Audit Queue ({quarantinedCount})
                    </button>
                  )}
                  <Link
                    href="/monitoring"
                    className="text-[12px] font-medium text-[var(--lb-cobalt-text)] hover:underline"
                  >
                    Open Monitoring Operations →
                  </Link>
                </div>
              </div>

              {adminDiagOpen && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-[10px]">
                  {adminActiveSources.map((src) => (
                    <div
                      key={src.source_id}
                      className="rounded-[9px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] p-[12px] space-y-[5px] text-[12px]"
                    >
                      <div className="flex items-center justify-between gap-[8px]">
                        <span className="font-mono font-semibold text-[var(--lb-text-primary)]">
                          {src.source_id}
                        </span>
                        <OperationalStatusBadge status={src.operational_status} size="sm" />
                      </div>
                      {src.operational_detail && (
                        <p className="text-[var(--lb-text-secondary)] leading-relaxed">
                          {src.operational_detail}
                        </p>
                      )}
                      <p className="font-mono text-[11px] text-[var(--lb-text-muted)] tabular-nums">
                        Window: {src.freshness_threshold_hours ?? "—"}h · Checked rows:{" "}
                        {src.documents_discovered ?? 0} · Quarantined: {src.documents_quarantined ?? 0}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export const SourceCoverageDisclosure = SourceHealthMonitor;
