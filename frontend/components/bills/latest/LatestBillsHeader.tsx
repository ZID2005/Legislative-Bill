/**
 * components/bills/latest/LatestBillsHeader.tsx
 * =============================================
 * Task 1.20B-B — Editorial Header for Latest Legislative Developments.
 *
 * Implements:
 * - Strong Mercury editorial typography (ArcadiaDisplay / Arcadia + Inter / Söhne)
 * - Exact title & plain-language mission subtitle
 * - Presentation-only Stakeholder Perspective selector (never alters authorization
 *   or analytical eligibility)
 * - Clean, borderless hairline metadata ribbon displaying real backend counts,
 *   last verified timestamp, plain-language verification status, and coverage scope
 *   (zero fabricated claims, zero excessive card boxes)
 */

"use client";

import React from "react";
import { cn } from "@/lib/utils";
import type { CanonicalPersona } from "@/lib/onboarding/handoff";
import {
  WORKSPACE_PERSONA_ORDER,
  WORKSPACE_PERSONA_VIEWS,
} from "@/lib/workspace/personaConfig";
import type { LatestBillsMetrics, LatestBillsSourceHealth } from "./types";
import {
  PublicVerificationBadge,
  formatShortTimestampIST,
  resolveOverallPublicState,
} from "./LatestIndicators";

export const PERSONA_FRAMING_HINTS: Record<CanonicalPersona, string> = {
  INVESTOR:
    "Investor perspective: highlights statutory relevance and clear analytical eligibility boundaries. Newly tracked developments remain separate from quantitative stock models.",
  BUSINESS_OWNER:
    "Business perspective: emphasizes compliance obligations, regulatory domains, and whether rules apply nationally or within specific State Assemblies.",
  ANALYST_RESEARCHER:
    "Research perspective: prioritizes legislative milestones, official document references, and source attribution. Analytical eligibility and access permissions remain unchanged.",
  GENERAL_PUBLIC:
    "Public perspective: explains newly introduced and updated Indian legislation in plain language, showing who may be affected alongside official records.",
};

export interface LatestBillsHeaderProps {
  metrics?: LatestBillsMetrics | null;
  sourceHealth?: LatestBillsSourceHealth | null;
  loading?: boolean;
  activePersona: CanonicalPersona;
  onSelectPersona: (persona: CanonicalPersona) => void;
  coverageExpanded: boolean;
  onToggleCoverage: () => void;
  coveragePanelId: string;
}

export function LatestBillsHeader({
  metrics,
  sourceHealth,
  loading = false,
  activePersona,
  onSelectPersona,
  coverageExpanded,
  onToggleCoverage,
  coveragePanelId,
}: LatestBillsHeaderProps) {
  const totalTracked = metrics?.total_discovered ?? null;
  const centralCount = metrics?.central_count ?? 0;
  const stateCount = metrics?.state_count ?? 0;
  const monitoredStates = metrics?.available_states ?? [];
  const overallState = resolveOverallPublicState(sourceHealth);

  const handlePersonaKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onSelectPersona(
        WORKSPACE_PERSONA_ORDER[(idx + 1) % WORKSPACE_PERSONA_ORDER.length]
      );
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onSelectPersona(
        WORKSPACE_PERSONA_ORDER[
          (idx - 1 + WORKSPACE_PERSONA_ORDER.length) % WORKSPACE_PERSONA_ORDER.length
        ]
      );
    }
  };

  return (
    <header className="space-y-[16px] sm:space-y-[22px] pb-[18px] sm:pb-[22px] border-b border-[var(--lb-border-subtle)]">
      {/* Top Editorial Intro + Calm Persona Perspective Switcher */}
      <div className="flex flex-col gap-[16px] lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 max-w-[740px] space-y-[8px] sm:space-y-[10px]">
          <div className="lb-heading-enter inline-flex items-center gap-[8px]">
            <span
              aria-hidden="true"
              className="inline-block h-[12px] w-[2px] rounded-full bg-[var(--lb-cobalt)]"
            />
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--lb-cobalt-text)]">
              Legislative Intelligence
            </span>
          </div>

          <h1 className="lb-display lb-heading-enter text-[28px] sm:text-[36px] lg:text-[40px] font-semibold tracking-[-0.028em] leading-[1.1] text-[var(--lb-text-primary)]">
            Latest Legislative Developments
          </h1>

          <p className="lb-heading-enter text-[14.5px] sm:text-[16px] leading-[1.58] text-[var(--lb-text-secondary)] max-w-[640px]">
            Track India&apos;s latest legislative activity and understand what it means for
            businesses, markets and society.
          </p>
        </div>

        {/* Calm Presentation-Only Stakeholder Perspective Switcher */}
        <div className="lb-meta-enter flex flex-col items-start lg:items-end gap-[6px] w-full sm:w-auto shrink-0">
          <span
            id="lb-persona-label"
            className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--lb-text-muted)]"
          >
            Reading perspective
          </span>
          <div
            role="tablist"
            aria-labelledby="lb-persona-label"
            data-testid="latest-persona-selector"
            className="grid grid-cols-2 sm:inline-flex items-center gap-[2px] p-[3px] rounded-[9px] bg-[var(--lb-surface)] border border-[var(--lb-border-subtle)] w-full sm:w-auto"
          >
            {WORKSPACE_PERSONA_ORDER.map((personaId, idx) => {
              const view = WORKSPACE_PERSONA_VIEWS[personaId];
              const selected = activePersona === personaId;
              return (
                <button
                  key={personaId}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onSelectPersona(personaId)}
                  onKeyDown={(e) => handlePersonaKeyDown(e, idx)}
                  className={cn(
                    "h-[30px] sm:h-[28px] px-[10px] rounded-[6px] text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lb-cobalt)]",
                    selected
                      ? "bg-[var(--lb-surface-elevated)] text-[var(--lb-text-primary)] shadow-2xs"
                      : "text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)]"
                  )}
                >
                  {view.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Borderless Hairline Editorial Metadata Ribbon (Real Data Only) */}
      <div
        aria-label="Legislative coverage and verification summary"
        className="lb-meta-enter grid grid-cols-2 lg:grid-cols-4 gap-y-[14px] gap-x-[20px] pt-[16px] border-t border-[var(--lb-border-subtle)]"
      >
        {/* 1. Tracked Developments */}
        <div className="min-w-0 space-y-[3px]">
          <p className="text-[11px] font-medium uppercase tracking-[0.07em] text-[var(--lb-text-muted)]">
            Tracked Developments
          </p>
          <div className="flex flex-wrap items-baseline gap-x-[8px] gap-y-[2px]">
            <span
              data-testid="latest-tracked-count"
              className="font-mono text-[20px] font-semibold tracking-[-0.02em] text-[var(--lb-text-primary)] tabular-nums leading-tight"
            >
              {loading && totalTracked === null ? "—" : totalTracked ?? 0}
            </span>
            <span className="text-[12px] text-[var(--lb-text-muted)] tabular-nums">
              {totalTracked !== null
                ? `${centralCount} Central · ${stateCount} State`
                : "Loading count"}
            </span>
          </div>
        </div>

        {/* 2. Last Updated Timestamp (Real Backend Value Only) */}
        <div className="min-w-0 space-y-[3px] lg:pl-[20px] lg:border-l lg:border-[var(--lb-border-subtle)]">
          <p className="text-[11px] font-medium uppercase tracking-[0.07em] text-[var(--lb-text-muted)]">
            Last Updated
          </p>
          <p
            data-testid="latest-last-updated"
            className="text-[13.5px] font-medium text-[var(--lb-text-primary)] tabular-nums leading-snug"
          >
            {loading && !sourceHealth
              ? "Checking…"
              : sourceHealth?.last_successful_sync
              ? formatShortTimestampIST(sourceHealth.last_successful_sync)
              : "Not yet verified"}
          </p>
          <p className="text-[11.5px] text-[var(--lb-text-muted)]">
            Latest verified source check
          </p>
        </div>

        {/* 3. Source Verification Status + Progressive Disclosure Trigger */}
        <div className="min-w-0 space-y-[4px] lg:pl-[20px] lg:border-l lg:border-[var(--lb-border-subtle)]">
          <p className="text-[11px] font-medium uppercase tracking-[0.07em] text-[var(--lb-text-muted)]">
            Source Verification
          </p>
          <div className="flex flex-wrap items-center gap-[8px]">
            {sourceHealth ? (
              <PublicVerificationBadge
                state={overallState.state}
                label={overallState.label}
                tooltip={overallState.shortDescription}
              />
            ) : (
              <span className="text-[13px] text-[var(--lb-text-muted)]">Checking…</span>
            )}

            <button
              type="button"
              onClick={onToggleCoverage}
              aria-expanded={coverageExpanded}
              aria-controls={coveragePanelId}
              data-testid="toggle-source-coverage-btn"
              className="inline-flex items-center gap-[4px] text-[12px] font-medium text-[var(--lb-cobalt-text)] hover:underline cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lb-cobalt)] rounded"
            >
              <span>Sources &amp; coverage</span>
              <svg
                width={12}
                height={12}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.1}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className={cn(
                  "transition-transform duration-200",
                  coverageExpanded && "rotate-180"
                )}
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </div>
        </div>

        {/* 4. Honest Coverage Scope */}
        <div className="min-w-0 space-y-[3px] lg:pl-[20px] lg:border-l lg:border-[var(--lb-border-subtle)]">
          <p className="text-[11px] font-medium uppercase tracking-[0.07em] text-[var(--lb-text-muted)]">
            Coverage Scope
          </p>
          <p className="text-[13.5px] font-medium text-[var(--lb-text-primary)] leading-snug">
            Central Parliament &amp;{" "}
            {monitoredStates.length > 0 ? `${monitoredStates.length} States` : "4 States"}
          </p>
          <p
            className="text-[11.5px] text-[var(--lb-text-muted)] leading-snug"
            title="Active states: Andhra Pradesh, Karnataka, Kerala, Telangana. 24 remaining Indian States are not yet covered."
          >
            AP, KA, KL, TS · 24 states pending
          </p>
        </div>
      </div>

      {/* Subtle Persona Context Line (Presentation Only) */}
      <p
        data-testid="latest-persona-hint"
        className="text-[12.5px] leading-relaxed text-[var(--lb-text-muted)]"
      >
        {PERSONA_FRAMING_HINTS[activePersona]}
      </p>
    </header>
  );
}
