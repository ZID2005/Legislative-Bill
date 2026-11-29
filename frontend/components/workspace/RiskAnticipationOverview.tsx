/**
 * components/workspace/RiskAnticipationOverview.tsx
 * =================================================
 * Section F — Risk & Anticipation Intelligence Overview (Refined in Task 1.17-W).
 *
 * Design principles:
 * - Surfaces top 3 most relevant findings initially in a balanced 3-column desktop grid,
 *   with smooth progressive disclosure for additional monitored items.
 * - Visualizes ONLY actual values from existing backend APIs:
 *   - Segmented Risk-level horizontal SVG gauge + smooth numeric reveal (only when real risk_score exists).
 *   - Anticipation diffusion indicator (only when real anticipation_score exists).
 *   - Subtle observed pre-event CAR [-30,-1] SVG event-study line chart + ±1σ dispersion band
 *     (only when real daily_car series exists from companiesApi.getCompanyAnticipation).
 *   - Directional Model Signal & animated Confidence-band meter (only when supported by real model data).
 * - Strictly enforces Central/State statutory firewall (0 State stock predictions; qualitative-only State cards)
 *   and Intelligence-only company isolation.
 * - Labels and supporting values settle smoothly AFTER indicators draw; zero continuous/infinite animations.
 */

"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { CanonicalPersona } from "@/lib/onboarding/handoff";
import {
  WORKSPACE_PERSONA_VIEWS,
  formatAnticipationStatus,
  formatRiskCategory,
} from "@/lib/workspace/personaConfig";
import type { WorkspaceAnalyticsItem } from "@/types/api";
import { EpistemicBadge } from "@/components/ui/EpistemicBadge";
import { TermHelpPopover } from "./TermHelpPopover";
import { AnimatedMetricValue } from "./ScrollRevealSection";
import { ChevronDownIcon, ShieldIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

/**
 * Factual supplementary metrics resolved strictly from existing unmodified
 * /api/v1/companies/{id}/anticipation and /api/v1/companies/{id}/predictions endpoints
 * for eligible Central quantitative companies ONLY.
 */
export interface CompanyAnalyticsEnrichment {
  matchedEventWindow?: string | null;
  modelConfidence?: number | null;
  anticipationTier?: string | null;
  anticipationScore?: number | null;
  preEventCarSeries?: number[];
  preEventCarEnd?: number | null;
  preEventVolatility?: number | null;
}

export interface RiskAnticipationOverviewProps {
  persona: CanonicalPersona;
  analytics: WorkspaceAnalyticsItem[];
  enrichmentByEntityId?: Record<string, CompanyAnalyticsEnrichment>;
  loading: boolean;
  onInspectItem: (item: WorkspaceAnalyticsItem) => void;
}

/**
 * Compute crisp SVG path & optional ±1σ dispersion polygon strictly from real observed daily_car values.
 */
function buildObservedCarGeometry(
  series: number[],
  volatility?: number | null
): {
  linePath: string;
  bandPath: string | null;
  zeroY: number;
  endX: number;
  endY: number;
} {
  const width = 220;
  const height = 46;
  const padX = 4;
  const padY = 6;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const sigma =
    typeof volatility === "number" && Number.isFinite(volatility) && volatility > 0
      ? volatility
      : 0;

  let minVal = 0;
  let maxVal = 0;
  for (const v of series) {
    if (v - sigma < minVal) minVal = v - sigma;
    if (v + sigma > maxVal) maxVal = v + sigma;
  }

  const span = Math.max(maxVal - minVal, 0.01);
  const toX = (i: number) =>
    series.length <= 1 ? padX : padX + (i / (series.length - 1)) * plotW;
  const toY = (v: number) =>
    padY + (1 - (v - minVal) / span) * plotH;

  const pts = series.map((v, i) => ({ x: toX(i), y: toY(v) }));
  const linePath = pts
    .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");

  let bandPath: string | null = null;
  if (sigma > 0) {
    const upper = series
      .map((v, i) => `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(v + sigma).toFixed(1)}`)
      .join(" ");
    const lower = series
      .slice()
      .reverse()
      .map((v, revIdx) => {
        const i = series.length - 1 - revIdx;
        return `L${toX(i).toFixed(1)},${toY(v - sigma).toFixed(1)}`;
      })
      .join(" ");
    bandPath = `${upper} ${lower} Z`;
  }

  const last = pts[pts.length - 1];
  return {
    linePath,
    bandPath,
    zeroY: toY(0),
    endX: last.x,
    endY: last.y,
  };
}

function formatDirectionLabel(dir?: string | null): string {
  if (!dir) return "Neutral";
  const upper = dir.toUpperCase();
  if (upper === "POSITIVE") return "Positive";
  if (upper === "NEGATIVE") return "Negative";
  if (upper === "NEUTRAL") return "Neutral";
  return dir.charAt(0).toUpperCase() + dir.slice(1).toLowerCase();
}

function formatConfidenceTier(conf?: string | null): string {
  if (!conf) return "";
  const upper = conf.toUpperCase();
  if (upper === "HIGH") return "High";
  if (upper === "MEDIUM") return "Medium";
  if (upper === "LOW") return "Low";
  return conf.charAt(0).toUpperCase() + conf.slice(1).toLowerCase();
}

export function RiskAnticipationOverview({
  persona,
  analytics,
  enrichmentByEntityId = {},
  loading,
  onInspectItem,
}: RiskAnticipationOverviewProps) {
  const [expanded, setExpanded] = useState(false);
  const personaView = WORKSPACE_PERSONA_VIEWS[persona];

  const prioritized = useMemo(() => {
    const list = [...analytics];
    list.sort((a, b) => {
      const rank = (it: WorkspaceAnalyticsItem) => {
        let s = 0;
        const hasCompanyPred =
          !it.is_state_firewall_active &&
          !it.is_intelligence_firewall_active &&
          Boolean(it.prediction_record?.direction);

        if (persona === "INVESTOR") {
          if (hasCompanyPred) s += 30;
          if (it.entity_type === "COMPANY" && !it.is_intelligence_firewall_active) s += 20;
          if (it.is_state_firewall_active) s += 12; // Keep statutory boundary visible
        } else if (persona === "BUSINESS_OWNER") {
          if (it.is_state_firewall_active) s += 28;
          if (it.entity_type === "BILL") s += 18;
          if (hasCompanyPred) s += 15;
        } else if (persona === "ANALYST_RESEARCHER") {
          if (hasCompanyPred) s += 25;
          if (it.is_state_firewall_active) s += 20;
          if (it.anticipation_score !== null && it.anticipation_score !== undefined) s += 10;
        } else {
          if (it.entity_type === "BILL") s += 22;
          if (it.is_state_firewall_active) s += 18;
          if (hasCompanyPred) s += 15;
        }
        return s;
      };
      return rank(b) - rank(a);
    });
    return list;
  }, [analytics, persona]);

  const INITIAL_VISIBLE = 3;
  const primaryCards = prioritized.slice(0, INITIAL_VISIBLE);
  const extraCards = prioritized.slice(INITIAL_VISIBLE);
  const remaining = extraCards.length;

  const isPlainLanguagePersona = persona === "GENERAL_PUBLIC" || persona === "BUSINESS_OWNER";

  const renderCard = (it: WorkspaceAnalyticsItem, idx: number, staggerIdx: number) => {
    const isFirewalled = it.is_state_firewall_active || it.is_intelligence_firewall_active;
    const isEligibleCentralCompany = !isFirewalled && it.entity_type === "COMPANY";
    const enrichment = isEligibleCentralCompany ? enrichmentByEntityId[it.entity_id] : undefined;

    const hasDirection = Boolean(it.prediction_record?.direction);
    const hasConfidence = Boolean(it.prediction_record?.confidence);
    const hasModelCoverage =
      !hasDirection &&
      Boolean(it.prediction_record?.model || it.prediction_record?.status);

    // Strictly factual backend values (never fabricated or randomly sampled)
    const hasRiskScore =
      !isFirewalled && typeof it.risk_score === "number" && Number.isFinite(it.risk_score);
    const riskPct = hasRiskScore
      ? Math.max(4, Math.min(100, Math.round(it.risk_score! * 100)))
      : null;

    const effectiveAntTier = !isFirewalled
      ? it.anticipation_tier || enrichment?.anticipationTier || null
      : null;
    const rawAntScore = !isFirewalled
      ? typeof it.anticipation_score === "number" && Number.isFinite(it.anticipation_score)
        ? it.anticipation_score
        : typeof enrichment?.anticipationScore === "number" &&
          Number.isFinite(enrichment.anticipationScore)
        ? enrichment.anticipationScore
        : null
      : null;
    const antPct =
      rawAntScore !== null ? Math.max(4, Math.min(100, Math.round(rawAntScore * 100))) : null;

    const modelConfidenceVal =
      !isFirewalled &&
      typeof enrichment?.modelConfidence === "number" &&
      Number.isFinite(enrichment.modelConfidence)
        ? enrichment.modelConfidence
        : null;
    const confidencePct =
      modelConfidenceVal !== null
        ? Math.max(5, Math.min(100, Math.round(modelConfidenceVal * 100)))
        : null;

    const carSeries =
      isEligibleCentralCompany &&
      enrichment?.preEventCarSeries &&
      enrichment.preEventCarSeries.length >= 4
        ? enrichment.preEventCarSeries
        : null;
    const carGeom = carSeries
      ? buildObservedCarGeometry(carSeries, enrichment?.preEventVolatility)
      : null;
    const carEndPct =
      typeof enrichment?.preEventCarEnd === "number" && Number.isFinite(enrichment.preEventCarEnd)
        ? enrichment.preEventCarEnd * 100
        : null;

    const riskUpper = (it.risk_level || "").toUpperCase();
    const riskStrokeColor = riskUpper.includes("HIGH")
      ? "#f43f5e"
      : riskUpper.includes("LOW")
      ? "#10b981"
      : "#6e7bf2";

    const directionUpper = (it.prediction_record?.direction || "").toUpperCase();
    const cardStagger = Math.min(staggerIdx, 5);

    const entityBadgeLabel = it.is_state_firewall_active
      ? "State Legislation · Qualitative Only"
      : it.is_intelligence_firewall_active
      ? "Corporate Intelligence · Qualitative Only"
      : it.entity_type === "COMPANY"
      ? "Listed Security · Quant Eligible"
      : "Central Legislation · Model Eligible";

    return (
      <article
        key={`${it.entity_type}-${it.entity_id}-${idx}`}
        data-testid={`risk-card-${idx}`}
        style={{
          ["--stagger-index" as string]: cardStagger,
          ["--card-stagger" as string]: cardStagger,
        }}
        className="ws-reveal-item rounded-xl border border-[var(--ws-border)] bg-[var(--ws-canvas)] p-5 flex flex-col justify-between gap-4 hover:border-[var(--ws-border-strong)] transition-colors h-full"
      >
        <div className="space-y-3.5">
          {/* Top Entity Scope & Epistemic Classification */}
          <div className="ws-reveal-stage flex flex-wrap items-center justify-between gap-2">
            <span
              className={cn(
                "text-[11.5px] font-medium px-2.5 py-0.5 rounded-md border",
                it.is_state_firewall_active
                  ? "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30"
                  : it.is_intelligence_firewall_active
                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                  : "bg-[var(--ws-surface-elevated)] text-[var(--ws-text-secondary)] border-[var(--ws-border)]"
              )}
            >
              {entityBadgeLabel}
            </span>
            <EpistemicBadge
              type={it.epistemic_label}
              size="sm"
              showBracket
              className="!text-[11px] !px-1.5 !py-0.5"
            />
          </div>

          {/* Entity Name */}
          <h3
            className="text-[16px] font-semibold text-[var(--ws-text-primary)] line-clamp-2 leading-[1.35]"
            title={it.entity_name}
          >
            {it.entity_name}
          </h3>

          {/* Mandatory State Prediction Firewall — Strictly Qualitative-Only Treatment */}
          {it.is_state_firewall_active && (
            <div
              data-testid="state-firewall-notice"
              className="rounded-xl border border-amber-500/35 bg-amber-500/[0.09] p-4 space-y-2.5"
            >
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-amber-700 dark:text-amber-300">
                <ShieldIcon size="sm" />
                <span>State Prediction Firewall Active</span>
              </div>
              <p className="text-[13px] leading-[1.55] text-amber-800 dark:text-amber-200/95">
                {it.firewall_note ||
                  "State stock predictions remain strictly 0. Qualitative statutory intelligence only."}
              </p>
              <p className="text-[12.5px] leading-[1.5] text-[var(--ws-text-secondary)]">
                Tracked qualitatively for assembly progression, compliance obligations, and regional sector exposure.
              </p>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11.5px] font-medium px-2 py-0.5 rounded-md bg-amber-500/14 border border-amber-500/30 text-amber-700 dark:text-amber-300">
                  Qualitative Statutory Scope
                </span>
                <span className="text-[11.5px] font-medium px-2 py-0.5 rounded-md bg-[var(--ws-surface)] border border-[var(--ws-border)] text-[var(--ws-text-secondary)]">
                  0 Stock Predictions
                </span>
              </div>
            </div>
          )}

          {/* Mandatory Intelligence Company Firewall — Strictly Qualitative-Only Isolation */}
          {it.is_intelligence_firewall_active && (
            <div
              data-testid="intel-firewall-notice"
              className="rounded-xl border border-[var(--ws-border-strong)] bg-[var(--ws-surface)] p-4 space-y-2"
            >
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--ws-text-primary)]">
                <ShieldIcon size="sm" />
                <span>Intelligence Company Firewall Active</span>
              </div>
              <p className="text-[13px] leading-[1.55] text-[var(--ws-text-secondary)]">
                {it.firewall_note ||
                  "Qualitative corporate intelligence only. Quantitative stock predictions excluded."}
              </p>
              <div className="pt-1">
                <span className="text-[11.5px] font-medium px-2 py-0.5 rounded-md bg-[var(--ws-canvas)] border border-[var(--ws-border)] text-[var(--ws-text-muted)]">
                  Qualitative Corporate Scope
                </span>
              </div>
            </div>
          )}

          {/* Eligible Central Quantitative & Analytical Visual Indicators */}
          {!isFirewalled && (
            <div className="space-y-3.5 pt-3 border-t border-[var(--ws-border-subtle)] text-[13px]">
              {/* 1. Risk Category + Segmented Scroll-Drawn Risk Gauge */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[12.5px] text-[var(--ws-text-muted)]">
                    <span>{isPlainLanguagePersona ? "Statutory Risk" : "Risk Category"}</span>
                    <TermHelpPopover termKey="statutory_exposure" align="left" />
                  </span>
                  <span className="ws-indicator-label inline-flex items-center gap-1.5 font-semibold text-[var(--ws-text-primary)]">
                    <span>{formatRiskCategory(it.risk_level)}</span>
                    {hasRiskScore && (
                      <AnimatedMetricValue
                        value={it.risk_score!}
                        decimals={2}
                        delayMs={220 + cardStagger * 85}
                        durationMs={640}
                        className="text-[12.5px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-[var(--ws-surface)] border border-[var(--ws-border)] text-[var(--ws-text-primary)]"
                      />
                    )}
                  </span>
                </div>

                {/* Horizontal Risk Scale Indicator — ONLY when real numeric risk_score exists */}
                {riskPct !== null && (
                  <div className="space-y-1">
                    <svg
                      viewBox="0 0 220 14"
                      className="w-full h-3.5 overflow-visible"
                      role="img"
                      aria-label={`Derived risk score ${it.risk_score!.toFixed(2)} out of 1.00 (${formatRiskCategory(it.risk_level)})`}
                      data-testid={`risk-svg-gauge-${idx}`}
                    >
                      {/* Base Track */}
                      <line
                        x1="2"
                        y1="7"
                        x2="218"
                        y2="7"
                        stroke="var(--ws-border)"
                        strokeWidth="5"
                        strokeLinecap="round"
                      />
                      {/* Subtle Band Dividers (Low / Moderate / High reference scale) */}
                      <line x1="74" y1="3" x2="74" y2="11" stroke="var(--ws-canvas)" strokeWidth="2" />
                      <line x1="146" y1="3" x2="146" y2="11" stroke="var(--ws-canvas)" strokeWidth="2" />
                      {/* Animated Factual Risk Fill */}
                      <line
                        x1="2"
                        y1="7"
                        x2="218"
                        y2="7"
                        pathLength={100}
                        stroke={riskStrokeColor}
                        strokeWidth="5"
                        strokeLinecap="round"
                        className="ws-svg-draw-path"
                        style={{ ["--svg-target-offset" as string]: 100 - riskPct }}
                      />
                      {/* Terminal Value Marker Dot */}
                      <circle
                        cx={2 + (216 * riskPct) / 100}
                        cy="7"
                        r="4"
                        fill={riskStrokeColor}
                        stroke="var(--ws-canvas)"
                        strokeWidth="1.75"
                        className="ws-gauge-dot"
                      />
                    </svg>
                    <div className="flex items-center justify-between text-[11px] text-[var(--ws-text-faint)]">
                      <span>Low</span>
                      <span>Moderate</span>
                      <span>High</span>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Anticipation Status + Diffusion Bar (only when real numeric score exists) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[12.5px] text-[var(--ws-text-muted)]">
                    <span>{isPlainLanguagePersona ? "Early Activity" : "Anticipation"}</span>
                    <TermHelpPopover termKey="anticipation_bias" align="left" />
                  </span>
                  <span className="ws-indicator-label inline-flex items-center gap-1.5 font-medium text-[var(--ws-text-secondary)] text-right">
                    <span>{formatAnticipationStatus(effectiveAntTier)}</span>
                    {rawAntScore !== null && (
                      <span className="text-[12px] font-mono tabular-nums text-sky-600 dark:text-sky-300">
                        {rawAntScore.toFixed(2)}
                      </span>
                    )}
                  </span>
                </div>

                {antPct !== null && (
                  <svg
                    viewBox="0 0 220 10"
                    className="w-full h-2.5 overflow-visible"
                    role="img"
                    aria-label={`Derived anticipation diffusion index ${rawAntScore!.toFixed(2)}`}
                    data-testid={`anticipation-svg-gauge-${idx}`}
                  >
                    <line
                      x1="2"
                      y1="5"
                      x2="218"
                      y2="5"
                      stroke="var(--ws-border-subtle)"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                    <line
                      x1="2"
                      y1="5"
                      x2="218"
                      y2="5"
                      pathLength={100}
                      stroke="#38bdf8"
                      strokeWidth="4"
                      strokeLinecap="round"
                      className="ws-svg-draw-path"
                      style={{ ["--svg-target-offset" as string]: 100 - antPct }}
                    />
                    <circle
                      cx={2 + (216 * antPct) / 100}
                      cy="5"
                      r="3.25"
                      fill="#38bdf8"
                      stroke="var(--ws-canvas)"
                      strokeWidth="1.5"
                      className="ws-gauge-dot"
                    />
                  </svg>
                )}
              </div>

              {/* 3. Subtle Observed Pre-Event CAR Event-Study Line Chart (real 30-day series only) */}
              {carGeom && (
                <div
                  data-testid={`risk-car-chart-${idx}`}
                  className="rounded-lg border border-[var(--ws-border-subtle)] bg-[var(--ws-surface)]/75 px-3 py-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="text-[var(--ws-text-muted)]">
                      Observed pre-event CAR [-30,-1]
                    </span>
                    {carEndPct !== null && (
                      <span
                        className={cn(
                          "ws-indicator-label font-mono tabular-nums font-semibold",
                          carEndPct >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        )}
                      >
                        {carEndPct >= 0 ? "+" : ""}
                        {carEndPct.toFixed(2)}%
                      </span>
                    )}
                  </div>
                  <svg
                    viewBox="0 0 220 46"
                    className="w-full h-[46px] overflow-visible"
                    role="img"
                    aria-label={`Observed pre-event cumulative abnormal return trajectory across 30 trading days ending at ${
                      carEndPct !== null ? `${carEndPct.toFixed(2)}%` : "recorded level"
                    }`}
                  >
                    {/* Zero reference baseline */}
                    <line
                      x1="4"
                      y1={carGeom.zeroY}
                      x2="216"
                      y2={carGeom.zeroY}
                      stroke="var(--ws-border-strong)"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                    {/* Subtle ±1σ Observed Dispersion Band (revealed after curve draws) */}
                    {carGeom.bandPath && (
                      <path
                        d={carGeom.bandPath}
                        fill="rgba(110, 123, 242, 0.14)"
                        className="ws-confidence-band"
                      />
                    )}
                    {/* Observed CAR Curve Drawing Left-to-Right */}
                    <path
                      d={carGeom.linePath}
                      fill="none"
                      stroke={carEndPct !== null && carEndPct >= 0 ? "#10b981" : "#818cf8"}
                      strokeWidth="1.85"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      pathLength={100}
                      className="ws-svg-draw-line"
                    />
                    {/* Terminal Observed Point */}
                    <circle
                      cx={carGeom.endX}
                      cy={carGeom.endY}
                      r="3"
                      fill={carEndPct !== null && carEndPct >= 0 ? "#10b981" : "#818cf8"}
                      stroke="var(--ws-surface)"
                      strokeWidth="1.25"
                      className="ws-gauge-dot"
                    />
                  </svg>
                </div>
              )}

              {/* 4. Model Signal & Confidence Band (when supported by actual model data) */}
              {hasDirection && (
                <div className="rounded-lg bg-[var(--ws-surface)] border border-[var(--ws-border-subtle)] p-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <span className="text-[11.5px] font-medium text-[var(--ws-text-muted)] block">
                        {isPlainLanguagePersona ? "Model Direction" : "Model Signal"}
                      </span>
                      <div className="ws-indicator-label flex flex-wrap items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "inline-flex items-center justify-center w-5 h-5 rounded-md text-[11px] font-bold shrink-0",
                            directionUpper === "POSITIVE"
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : directionUpper === "NEGATIVE"
                              ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                              : "bg-[var(--ws-surface-elevated)] text-[var(--ws-text-secondary)]"
                          )}
                        >
                          {directionUpper === "POSITIVE"
                            ? "↑"
                            : directionUpper === "NEGATIVE"
                            ? "↓"
                            : "→"}
                        </span>
                        <span
                          className={cn(
                            "text-[13.5px] font-semibold whitespace-nowrap",
                            directionUpper === "POSITIVE"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : directionUpper === "NEGATIVE"
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-[var(--ws-text-primary)]"
                          )}
                        >
                          {formatDirectionLabel(it.prediction_record?.direction)}
                        </span>
                        {enrichment?.matchedEventWindow && (
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[var(--ws-canvas)] border border-[var(--ws-border-subtle)] text-[var(--ws-text-muted)] whitespace-nowrap">
                            Window {enrichment.matchedEventWindow}
                          </span>
                        )}
                      </div>
                    </div>

                    {hasConfidence && (
                      <div className="text-right space-y-0.5 shrink-0">
                        <span className="text-[11.5px] font-medium text-[var(--ws-text-muted)] block">
                          Confidence
                        </span>
                        <span className="ws-indicator-label inline-flex items-center gap-1 text-[13.5px] font-semibold text-[var(--ws-accent-text)]">
                          <span>{formatConfidenceTier(it.prediction_record?.confidence)}</span>
                          {confidencePct !== null && (
                            <span className="text-[12px] font-mono tabular-nums text-[var(--ws-text-secondary)]">
                              ({confidencePct}%)
                            </span>
                          )}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Animated Confidence Band Bar — ONLY when real numeric model_confidence exists */}
                  {confidencePct !== null && (
                    <svg
                      viewBox="0 0 220 8"
                      className="w-full h-2 overflow-visible"
                      role="img"
                      aria-label={`Model confidence ${confidencePct}%`}
                      data-testid={`confidence-svg-bar-${idx}`}
                    >
                      <line
                        x1="2"
                        y1="4"
                        x2="218"
                        y2="4"
                        stroke="var(--ws-border)"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                      />
                      <line
                        x1="2"
                        y1="4"
                        x2="218"
                        y2="4"
                        pathLength={100}
                        stroke="var(--ws-accent)"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        className="ws-svg-draw-path"
                        style={{ ["--svg-target-offset" as string]: 100 - confidencePct }}
                      />
                    </svg>
                  )}
                </div>
              )}

              {/* Central Bill Model Coverage Status (when categorical without company-level direction) */}
              {hasModelCoverage && (
                <div className="ws-indicator-label rounded-lg bg-[var(--ws-surface)] border border-[var(--ws-border-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="text-[var(--ws-text-muted)]">Central Model</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ws-text-primary)]">
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"
                    />
                    <span>
                      {it.prediction_record?.model
                        ? `${it.prediction_record.model} · ${it.prediction_record?.status || "Indexed"}`
                        : it.prediction_record?.status || "Indexed"}
                    </span>
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Inspect Details Action */}
        <button
          type="button"
          onClick={() => onInspectItem(it)}
          data-testid={`inspect-analytics-btn-${idx}`}
          className="w-full h-9 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] hover:bg-[var(--ws-surface-hover)] hover:border-[var(--ws-border-strong)] text-[13px] font-medium text-[var(--ws-text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
        >
          {isFirewalled ? "View Statutory Scope" : "Inspect Detailed Analysis"}
        </button>
      </article>
    );
  };

  return (
    <section
      key={`risk-${persona}`}
      data-testid="risk-anticipation-section"
      aria-label="Risk and Anticipation Intelligence"
      className="ws-persona-swap rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 sm:p-6 space-y-5"
      style={{ boxShadow: "var(--ws-shadow-sm)" }}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-[var(--ws-border-subtle)]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[19px] sm:text-[21px] font-semibold tracking-tight text-[var(--ws-text-primary)] leading-snug">
              Risk &amp; Anticipation Intelligence
            </h2>
            <TermHelpPopover termKey="model_eligibility" label="Eligibility" align="left" />
          </div>
          <p className="text-[13.5px] sm:text-[14px] text-[var(--ws-text-muted)] leading-[1.55]">
            {personaView.riskSubtitle}
          </p>
        </div>

        <Link
          href="/predictions"
          data-testid="view-advanced-analytics-link"
          className="inline-flex items-center justify-center h-9 px-4 rounded-lg border border-[var(--ws-border-strong)] bg-[var(--ws-surface-elevated)] hover:bg-[var(--ws-surface-hover)] text-[13px] font-medium text-[var(--ws-text-primary)] transition-colors whitespace-nowrap self-start shrink-0"
        >
          View Advanced Analytics →
        </Link>
      </div>

      {/* Loading */}
      {loading && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-56 rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && prioritized.length === 0 && (
        <div className="rounded-xl border border-dashed border-[var(--ws-border)] bg-[var(--ws-canvas)] p-7 text-center space-y-2.5">
          <p className="text-[15px] font-semibold text-[var(--ws-text-primary)]">
            No risk or anticipation signals to display yet
          </p>
          <p className="text-[13.5px] text-[var(--ws-text-muted)] max-w-md mx-auto leading-relaxed">
            Watch Central bills or eligible listed securities to view statutory risk ratings, anticipation checks, and frozen model outputs here.
          </p>
          <Link
            href="/predictions"
            className="inline-flex items-center text-[13px] font-medium text-[var(--ws-accent-text)] hover:underline"
          >
            Explore Central Predictions →
          </Link>
        </div>
      )}

      {/* Full-Width Analytical Grid + Smooth Expandable Additional Items */}
      {!loading && primaryCards.length > 0 && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch">
            {primaryCards.map((it, idx) => renderCard(it, idx, idx))}
          </div>

          {extraCards.length > 0 && (
            <div className="ws-expand-grid" data-open={expanded}>
              <div className="ws-expand-inner">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 pt-1 items-stretch">
                  {extraCards.map((it, extraIdx) =>
                    renderCard(it, INITIAL_VISIBLE + extraIdx, extraIdx)
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Expandable toggle + Governance Footer */}
      <div className="pt-3 border-t border-[var(--ws-border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[12.5px] text-[var(--ws-text-muted)]">
        <div className="flex items-center gap-3">
          {(remaining > 0 || expanded) && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              data-testid="toggle-more-analytics-btn"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--ws-accent-text)] hover:underline"
            >
              <span>
                {expanded
                  ? "Show top findings only"
                  : `Show ${remaining} more monitored item${remaining === 1 ? "" : "s"}`}
              </span>
              <ChevronDownIcon
                size="xs"
                className={cn("transition-transform duration-150", expanded && "rotate-180")}
              />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span>Decision support only · Not investment advice</span>
          <TermHelpPopover termKey="epistemic_status" align="right" />
        </div>
      </div>
    </section>
  );
}

export default RiskAnticipationOverview;
