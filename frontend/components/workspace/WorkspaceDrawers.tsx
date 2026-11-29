/**
 * components/workspace/WorkspaceDrawers.tsx
 * =========================================
 * Contextual Slide-Over Drawers for the Redesigned Legislative Workspace (Task 1.17):
 * 1. BillDetailDrawer — Plain-language breakdown + provisions + statutory scope + provenance
 * 2. AdvancedAnalyticsDrawer — Event-study CAR horizons, anticipation diagnostics, methodology & firewalls
 * 3. WatchlistManagerDrawer — Search & add real bills/companies, create watchlists
 * 4. NotificationsDrawer — In-app alerts & notifications with mark-read / archive actions
 * 5. GuidanceDrawer — Relocated Platform Discovery Guide & Persona Orientation
 */

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ContextDrawer } from "@/components/ui/ContextDrawer";
import { EpistemicBadge } from "@/components/ui/EpistemicBadge";
import { FirstRunGuidance } from "@/components/workspace/FirstRunGuidance";
import { PersonalizedPersonaHero } from "@/components/workspace/PersonalizedPersonaHero";
import { TermHelpPopover } from "@/components/workspace/TermHelpPopover";
import { billsApi } from "@/lib/api/bills";
import { companiesApi } from "@/lib/api/companies";
import { watchlistsApi } from "@/lib/api/watchlists";
import { alertsApi } from "@/lib/api/alerts";
import { notificationsApi } from "@/lib/api/notifications";
import type { OnboardingHandoffData } from "@/lib/onboarding/handoff";
import {
  formatAnticipationStatus,
  formatLegislativeStage,
  formatRiskCategory,
} from "@/lib/workspace/personaConfig";
import type {
  AlertEventResponse,
  BillSummaryItem,
  CompanySummaryItem,
  NotificationResponse,
  WatchlistResponse,
  WorkspaceAnalyticsItem,
} from "@/types/api";
import {
  CheckIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  ShieldIcon,
} from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// 1. Bill Detail Slide-Over Drawer
// ---------------------------------------------------------------------------

export interface BillDetailDrawerProps {
  billId: string | null;
  fallbackTitle?: string;
  onClose: () => void;
}

export function BillDetailDrawer({
  billId,
  fallbackTitle,
  onClose,
}: BillDetailDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [billDetail, setBillDetail] = useState<any>(null);
  const [plainLang, setPlainLang] = useState<any>(null);
  const [showTechnical, setShowTechnical] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!billId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setShowTechnical(false);

    Promise.all([
      billsApi.getBill(billId).catch(() => null),
      billsApi.getBillPlainLanguage(billId).catch(() => null),
    ])
      .then(([detail, plain]) => {
        if (cancelled) return;
        setBillDetail(detail);
        setPlainLang(plain?.plain_language || plain || null);
        if (!detail && !plain) {
          setError("Could not load bill details right now. You can open the full dossier directly.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [billId]);

  const bill = billDetail?.bill || billDetail || null;
  const title = bill?.title || fallbackTitle || billId || "Legislative Bill";
  const isState =
    (bill?.jurisdiction || "").toLowerCase() === "state" || Boolean(bill?.state);
  const sectors: string[] = (bill?.economic_sectors || []).filter(
    (s: string) => s && s.toLowerCase() !== "other"
  );
  const stakeholders: string[] = bill?.stakeholders || [];

  return (
    <ContextDrawer
      open={Boolean(billId)}
      onClose={onClose}
      title={title}
      subtitle={
        bill
          ? `${isState ? `State legislation · ${bill.state || "State"}` : "Central Parliament"} · ${formatLegislativeStage(bill.status)}`
          : "Plain-language legislative overview"
      }
      badge={<EpistemicBadge type="FACT" size="xs" showBracket />}
      width="max-w-xl"
      footer={
        billId ? (
          <div className="w-full flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-lg border border-[var(--ws-border)] text-xs font-medium text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)]"
            >
              Close
            </button>
            <Link
              href={`/bills/${billId}`}
              data-testid="drawer-open-full-dossier-link"
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[var(--ws-accent)] hover:bg-[var(--ws-accent-hover)] text-white text-xs font-semibold transition-colors"
            >
              <span>Open Full Dossier</span>
              <ExternalLinkIcon size="xs" />
            </Link>
          </div>
        ) : undefined
      }
    >
      {loading && (
        <div className="space-y-4 animate-pulse">
          <div className="h-24 rounded-xl bg-[var(--ws-canvas)]" />
          <div className="h-28 rounded-xl bg-[var(--ws-canvas)]" />
          <div className="h-20 rounded-xl bg-[var(--ws-canvas)]" />
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {!loading && !error && (
        <div data-testid="bill-detail-drawer-content" className="space-y-5">
          {/* State Statutory Firewall Banner */}
          {isState && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2.5">
              <ShieldIcon size="sm" className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">State Statutory Intelligence Only</p>
                <p className="mt-0.5 text-[11px] leading-relaxed opacity-90">
                  State legislative records are analyzed qualitatively for compliance and statutory exposure. State stock-price predictions remain strictly 0.
                </p>
              </div>
            </div>
          )}

          {/* Plain-Language Overview */}
          <div className="space-y-3">
            <h3 className="text-[13px] font-semibold text-[var(--ws-text-muted)]">
              Plain-Language Summary
            </h3>

            {plainLang?.what_is_this_bill ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] p-4 space-y-1.5">
                  <span className="text-[13.5px] font-semibold text-[var(--ws-text-primary)] block">
                    What is this bill?
                  </span>
                  <p className="text-[13.5px] text-[var(--ws-text-secondary)] leading-[1.6]">
                    {String(plainLang.what_is_this_bill).replace(/^The\s+The\s+/i, "The ")}
                  </p>
                </div>

                {plainLang.what_does_it_change && (
                  <div className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] p-4 space-y-1.5">
                    <span className="text-[13.5px] font-semibold text-[var(--ws-text-primary)] block">
                      What does it change?
                    </span>
                    <p className="text-[13.5px] text-[var(--ws-text-secondary)] leading-[1.6]">
                      {plainLang.what_does_it_change}
                    </p>
                  </div>
                )}

                {plainLang.who_could_be_affected && (
                  <div className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] p-4 space-y-1.5">
                    <span className="text-[13.5px] font-semibold text-[var(--ws-text-primary)] block">
                      Who could be affected?
                    </span>
                    <p className="text-[13.5px] text-[var(--ws-text-secondary)] leading-[1.6]">
                      {plainLang.who_could_be_affected}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] p-4">
                <p className="text-[13.5px] text-[var(--ws-text-secondary)] leading-[1.6]">
                  {bill?.summary ||
                    "Verified statutory measure in Seance's legislative repository. Open the full dossier to read clauses, official documents, and corporate exposures."}
                </p>
              </div>
            )}
          </div>

          {/* Affected Sectors & Stakeholders */}
          {(sectors.length > 0 || stakeholders.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {sectors.length > 0 && (
                <div className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] p-3.5 space-y-2">
                  <span className="text-[11px] font-semibold text-[var(--ws-text-muted)] block">
                    Affected Sectors
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {sectors.slice(0, 5).map((s) => (
                      <span
                        key={s}
                        className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--ws-surface)] border border-[var(--ws-border)] text-[var(--ws-text-secondary)]"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {stakeholders.length > 0 && (
                <div className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] p-3.5 space-y-2">
                  <span className="text-[11px] font-semibold text-[var(--ws-text-muted)] block">
                    Stakeholder Groups
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {stakeholders.slice(0, 5).map((st) => (
                      <span
                        key={st}
                        className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--ws-surface)] border border-[var(--ws-border)] text-[var(--ws-text-secondary)]"
                      >
                        {st}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Expandable Technical Metadata & Provenance */}
          <div className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTechnical((prev) => !prev)}
              aria-expanded={showTechnical}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-medium text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)] transition-colors"
            >
              <span>Technical Metadata &amp; Official Provenance</span>
              <ChevronDownIcon
                size="xs"
                className={cn("transition-transform duration-150", showTechnical && "rotate-180")}
              />
            </button>
            <div className="ws-expand-grid" data-open={showTechnical}>
              <div className="ws-expand-inner">
                <div className="px-4 pb-4 pt-1 border-t border-[var(--ws-border-subtle)] space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--ws-text-muted)]">Bill Number</span>
                    <span className="font-mono text-[var(--ws-text-primary)]">
                      {bill?.bill_number || "Recorded in registry"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--ws-text-muted)]">Legislature</span>
                    <span className="text-[var(--ws-text-primary)]">
                      {bill?.legislature || (isState ? `${bill?.state || "State"} Assembly` : "Parliament of India")}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--ws-text-muted)]">Introduction Date</span>
                    <span className="font-mono text-[var(--ws-text-primary)]">
                      {bill?.introduction_date || "Verified"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--ws-text-muted)]">Model Eligibility</span>
                    <span className="text-[var(--ws-text-primary)]">
                      {isState
                        ? "Not eligible (State statutory firewall)"
                        : bill?.modeling_eligibility || "Central corpus"}
                    </span>
                  </div>
                  {bill?.source_url && (
                    <div className="pt-2">
                      <a
                        href={bill.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ws-accent-text)] hover:underline"
                      >
                        <span>View official legislative source</span>
                        <ExternalLinkIcon size="xs" />
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </ContextDrawer>
  );
}

// ---------------------------------------------------------------------------
// 2. Advanced Analytics Slide-Over Drawer
// ---------------------------------------------------------------------------

export interface AdvancedAnalyticsDrawerProps {
  item: WorkspaceAnalyticsItem | null;
  onClose: () => void;
}

export function AdvancedAnalyticsDrawer({
  item,
  onClose,
}: AdvancedAnalyticsDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [predictions, setPredictions] = useState<any[]>([]);
  const [anticipation, setAnticipation] = useState<any[]>([]);
  const [showMethodology, setShowMethodology] = useState(false);

  const isFirewalled = Boolean(
    item?.is_state_firewall_active || item?.is_intelligence_firewall_active
  );

  useEffect(() => {
    if (!item || isFirewalled) {
      setPredictions([]);
      setAnticipation([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setPredictions([]);
    setAnticipation([]);
    setShowMethodology(false);

    const predPromise =
      item.entity_type === "COMPANY"
        ? companiesApi.getCompanyPredictions(item.entity_id).catch(() => null)
        : billsApi.getBillPredictions(item.entity_id).catch(() => null);

    const antPromise =
      item.entity_type === "COMPANY"
        ? companiesApi.getCompanyAnticipation(item.entity_id).catch(() => null)
        : billsApi.getBillAnticipation(item.entity_id).catch(() => null);

    predPromise
      .then((predRes) => {
        if (cancelled) return;
        setPredictions(predRes?.predictions || predRes?.items || []);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    antPromise.then((antRes) => {
      if (cancelled) return;
      setAnticipation(antRes?.scores || antRes?.items || []);
    });

    return () => {
      cancelled = true;
    };
  }, [item, isFirewalled]);

  const entityHref =
    item?.entity_type === "COMPANY"
      ? `/companies/${item.entity_id}`
      : `/bills/${item?.entity_id}`;

  return (
    <ContextDrawer
      open={Boolean(item)}
      onClose={onClose}
      title={item?.entity_name || "Detailed Risk & Anticipation Analysis"}
      subtitle={
        item
          ? `${item.entity_type === "COMPANY" ? "Corporate Security" : "Legislative Measure"} · ${item.entity_id}`
          : undefined
      }
      badge={item ? <EpistemicBadge type={item.epistemic_label} size="xs" showBracket /> : undefined}
      width="max-w-2xl"
      footer={
        item ? (
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-xs">
              <Link href="/risk" className="text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)]">
                Risk Matrix
              </Link>
              <Link href="/anticipation" className="text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)]">
                Anticipation Hub
              </Link>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={entityHref}
                className="h-9 px-3.5 inline-flex items-center rounded-lg border border-[var(--ws-border)] text-xs font-medium text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)]"
              >
                Open Entity Page
              </Link>
              {!isFirewalled && (
                <Link
                  href="/predictions"
                  className="h-9 px-4 inline-flex items-center rounded-lg bg-[var(--ws-accent)] hover:bg-[var(--ws-accent-hover)] text-white text-xs font-semibold"
                >
                  Open Predictions Engine →
                </Link>
              )}
            </div>
          </div>
        ) : undefined
      }
    >
      {item && (
        <div data-testid="advanced-analytics-drawer-content" className="space-y-5">
          {/* Firewall Notice if State or Intel-Only */}
          {item.is_state_firewall_active && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-2 text-xs text-amber-700 dark:text-amber-300">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldIcon size="sm" />
                <span>State Prediction Firewall Enforced</span>
              </div>
              <p className="leading-relaxed">
                {item.firewall_note ||
                  "State legislation is restricted to qualitative statutory intelligence. Stock-price predictions and CAR event studies are permanently 0 for State bills."}
              </p>
            </div>
          )}

          {item.is_intelligence_firewall_active && (
            <div className="rounded-xl border border-[var(--ws-border-strong)] bg-[var(--ws-canvas)] p-4 space-y-2 text-xs text-[var(--ws-text-secondary)]">
              <div className="flex items-center gap-2 font-semibold text-[var(--ws-text-primary)]">
                <ShieldIcon size="sm" />
                <span>Intelligence-Only Entity Isolation</span>
              </div>
              <p className="leading-relaxed">
                {item.firewall_note ||
                  "This company is monitored for qualitative statutory exposure only and is excluded from quantitative equity prediction models."}
              </p>
            </div>
          )}

          {/* Eligible Central Quantitative Diagnostics */}
          {!isFirewalled && (
            <>
              {/* High-Level Diagnostics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-canvas)] p-3.5 space-y-1">
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ws-text-muted)]">
                    <span>Risk Classification</span>
                    <TermHelpPopover termKey="statutory_exposure" />
                  </span>
                  <p className="text-sm font-semibold text-[var(--ws-text-primary)]">
                    {formatRiskCategory(item.risk_level)}
                  </p>
                  {item.risk_score !== null && item.risk_score !== undefined && (
                    <span className="text-[11px] font-tabular text-[var(--ws-text-muted)]">
                      Score: {item.risk_score.toFixed(3)}
                    </span>
                  )}
                </div>

                <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-canvas)] p-3.5 space-y-1">
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ws-text-muted)]">
                    <span>Anticipation Status</span>
                    <TermHelpPopover termKey="anticipation_bias" />
                  </span>
                  <p className="text-sm font-semibold text-[var(--ws-text-primary)]">
                    {formatAnticipationStatus(item.anticipation_tier)}
                  </p>
                  {item.anticipation_score !== null && item.anticipation_score !== undefined && (
                    <span className="text-[11px] font-tabular text-[var(--ws-text-muted)]">
                      Diffusion Index: {item.anticipation_score.toFixed(3)}
                    </span>
                  )}
                </div>

                <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-canvas)] p-3.5 space-y-1">
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ws-text-muted)]">
                    <span>Event-Study Model</span>
                    <TermHelpPopover termKey="car" align="right" />
                  </span>
                  <p className="text-sm font-semibold text-[var(--ws-text-primary)]">
                    {item.prediction_record?.direction || item.prediction_record?.status || "Indexed"}
                  </p>
                  {item.prediction_record?.confidence && (
                    <span className="text-[11px] font-medium text-[var(--ws-accent-text)]">
                      Confidence: {item.prediction_record.confidence}
                    </span>
                  )}
                </div>
              </div>

              {/* Event-Study Windows & CAR Predictions */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-text-muted)] flex items-center gap-1.5">
                    <span>Event-Study Windows &amp; CAR Signals</span>
                    <TermHelpPopover termKey="confidence_interval" />
                  </h3>
                  <EpistemicBadge type="PREDICTION" size="xs" showBracket />
                </div>

                {loading ? (
                  <div className="h-28 rounded-xl bg-[var(--ws-canvas)] animate-pulse" />
                ) : predictions.length > 0 ? (
                  <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-canvas)] overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="border-b border-[var(--ws-border-subtle)] text-[10px] uppercase tracking-wider text-[var(--ws-text-faint)]">
                        <tr>
                          <th className="py-2.5 px-3">Window</th>
                          <th className="py-2.5 px-3">Direction</th>
                          <th className="py-2.5 px-3">Confidence</th>
                          <th className="py-2.5 px-3">Impact</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--ws-border-subtle)]">
                        {predictions.slice(0, 6).map((p: any, i: number) => (
                          <tr key={p.prediction_id || i}>
                            <td className="py-2 px-3 font-mono text-[var(--ws-text-primary)]">
                              {p.event_window || "[-5,+5]"}
                            </td>
                            <td className="py-2 px-3 font-semibold text-[var(--ws-text-primary)]">
                              {p.predicted_direction || "NEUTRAL"}
                            </td>
                            <td className="py-2 px-3 font-tabular text-[var(--ws-accent-text)]">
                              {p.predicted_confidence || "—"}
                              {typeof p.confidence_score === "number"
                                ? ` (${(p.confidence_score * 100).toFixed(0)}%)`
                                : ""}
                            </td>
                            <td className="py-2 px-3 text-[var(--ws-text-secondary)]">
                              {p.predicted_impact_strength || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] p-4 text-xs text-[var(--ws-text-muted)]">
                    Horizon-level CAR estimates are available in the full Predictions Engine for verified Central bill-company pairs.
                  </div>
                )}
              </div>

              {/* Anticipation Bias Diagnostics */}
              {anticipation.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-text-muted)]">
                      Pre-Event Anticipation Diagnostics
                    </h3>
                    <EpistemicBadge type="DERIVED" size="xs" showBracket />
                  </div>
                  <div className="space-y-2">
                    {anticipation.slice(0, 3).map((a: any, i: number) => (
                      <div
                        key={i}
                        className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] p-3.5 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[var(--ws-text-primary)] truncate">
                            {a.bill_title || a.bill_id || a.company_name}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--ws-accent-text)] shrink-0">
                            {formatAnticipationStatus(a.classification)}
                          </span>
                        </div>
                        {a.decision_reason && (
                          <p className="text-[11px] text-[var(--ws-text-muted)] leading-relaxed">
                            {a.decision_reason}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Expandable Statistical Methodology & Epistemic Provenance */}
          <div className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowMethodology((prev) => !prev)}
              aria-expanded={showMethodology}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-medium text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)] transition-colors"
            >
              <span>Statistical Methodology &amp; Prediction Provenance</span>
              <ChevronDownIcon
                size="xs"
                className={cn("transition-transform duration-150", showMethodology && "rotate-180")}
              />
            </button>
            <div className="ws-expand-grid" data-open={showMethodology}>
              <div className="ws-expand-inner">
                <div className="px-4 pb-4 pt-2 border-t border-[var(--ws-border-subtle)] space-y-2.5 text-xs text-[var(--ws-text-secondary)] leading-relaxed">
                  <p>
                    Quantitative market-impact outputs consume frozen Central Parliament event-study models (20 production Central bills × 47 quantitative listed equities across 5 authoritative windows).
                  </p>
                  <p>
                    Observed market data ([OBSERVED]), derived risk and anticipation diagnostics ([DERIVED]), and model projections ([PREDICTION]) are strictly separated. State legislation and intelligence-only entities carry zero stock-price predictions.
                  </p>
                  <p className="text-[11px] text-[var(--ws-text-muted)] italic">
                    Non-advisory research notice: Seance provides decision-intelligence evidence only and does not offer investment, trading, or legal recommendations.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </ContextDrawer>
  );
}

// ---------------------------------------------------------------------------
// 3. Watchlist Manager Slide-Over Drawer
// ---------------------------------------------------------------------------

export interface WatchlistManagerDrawerProps {
  open: boolean;
  onClose: () => void;
  watchlists: WatchlistResponse[];
  catalogBills: BillSummaryItem[];
  onUpdated: () => Promise<void>;
}

export function WatchlistManagerDrawer({
  open,
  onClose,
  watchlists,
  catalogBills,
  onUpdated,
}: WatchlistManagerDrawerProps) {
  const [tab, setTab] = useState<"bills" | "companies">("bills");
  const [selectedWatchlistId, setSelectedWatchlistId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [companies, setCompanies] = useState<CompanySummaryItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (!selectedWatchlistId && watchlists.length > 0) {
      setSelectedWatchlistId(watchlists[0].watchlist_id);
    }
    setStatusMessage(null);
    companiesApi
      .listCompanies({ limit: 25 })
      .then((res) => setCompanies(res.items || []))
      .catch(() => {});
  }, [open, watchlists, selectedWatchlistId]);

  const ensureWatchlistId = async (): Promise<string> => {
    if (selectedWatchlistId) return selectedWatchlistId;
    if (watchlists.length > 0) return watchlists[0].watchlist_id;
    const created = await watchlistsApi.createWatchlist({
      name: "My Legislative Watchlist",
      description: "Primary bills and companies tracked in Seance",
      is_default: true,
    });
    setSelectedWatchlistId(created.watchlist_id);
    return created.watchlist_id;
  };

  const handleAddEntity = async (
    entityType: "BILL" | "COMPANY",
    entityId: string,
    displayName: string
  ) => {
    setBusyId(entityId);
    setStatusMessage(null);
    try {
      const wlId = await ensureWatchlistId();
      await watchlistsApi.addItem(wlId, {
        entity_type: entityType.toLowerCase(),
        entity_id: entityId,
        display_name: displayName,
      });
      setStatusMessage(`Added "${displayName}" to your watchlist.`);
      await onUpdated();
    } catch {
      setStatusMessage("Unable to add item right now. It may already be tracked.");
    } finally {
      setBusyId(null);
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredBills = catalogBills.filter(
    (b) => !q || b.title.toLowerCase().includes(q) || (b.state || "").toLowerCase().includes(q)
  );
  const filteredCompanies = companies.filter(
    (c) =>
      !q ||
      c.company_name.toLowerCase().includes(q) ||
      (c.sector || "").toLowerCase().includes(q)
  );

  return (
    <ContextDrawer
      open={open}
      onClose={onClose}
      title="Add to Watchlist"
      subtitle="Track Central bills, State assemblies, or monitored companies"
      width="max-w-lg"
      footer={
        <div className="w-full flex items-center justify-between gap-2">
          <Link
            href="/watchlists"
            className="text-xs font-medium text-[var(--ws-accent-text)] hover:underline"
          >
            Open Full Watchlist Manager →
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[var(--ws-border)] text-xs font-medium text-[var(--ws-text-primary)]"
          >
            Done
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {watchlists.length > 0 && (
          <div className="space-y-1.5">
            <label htmlFor="target-watchlist-select" className="text-xs font-medium text-[var(--ws-text-secondary)]">
              Target Watchlist
            </label>
            <select
              id="target-watchlist-select"
              value={selectedWatchlistId}
              onChange={(e) => setSelectedWatchlistId(e.target.value)}
              className="w-full h-9 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-canvas)] px-3 text-xs text-[var(--ws-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--ws-accent)]"
            >
              {watchlists.map((wl) => (
                <option key={wl.watchlist_id} value={wl.watchlist_id}>
                  {wl.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center gap-1 p-1 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-canvas)]">
          <button
            type="button"
            onClick={() => setTab("bills")}
            className={cn(
              "flex-1 py-1.5 rounded-md text-xs font-medium transition-colors",
              tab === "bills"
                ? "bg-[var(--ws-accent)] text-white font-semibold"
                : "text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)]"
            )}
          >
            Bills
          </button>
          <button
            type="button"
            onClick={() => setTab("companies")}
            className={cn(
              "flex-1 py-1.5 rounded-md text-xs font-medium transition-colors",
              tab === "companies"
                ? "bg-[var(--ws-accent)] text-white font-semibold"
                : "text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)]"
            )}
          >
            Companies
          </button>
        </div>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={tab === "bills" ? "Filter bills by title or state..." : "Filter companies by name or sector..."}
          aria-label="Filter items to watch"
          className="w-full h-9 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-canvas)] px-3 text-xs text-[var(--ws-text-primary)] placeholder-[var(--ws-text-faint)] focus:outline-none focus:ring-2 focus:ring-[var(--ws-accent)]"
        />

        {statusMessage && (
          <div className="rounded-lg border border-[var(--ws-accent-border)] bg-[var(--ws-accent-soft)] px-3 py-2 text-xs text-[var(--ws-accent-text)]">
            {statusMessage}
          </div>
        )}

        <div className="space-y-2">
          {tab === "bills" &&
            filteredBills.slice(0, 12).map((b) => (
              <div
                key={b.bill_id}
                className="p-3 rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--ws-text-primary)] truncate">
                    {b.title}
                  </p>
                  <span className="text-[11px] text-[var(--ws-text-muted)]">
                    {b.state ? `State · ${b.state}` : "Central"} · {formatLegislativeStage(b.status)}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busyId === b.bill_id}
                  onClick={() => handleAddEntity("BILL", b.bill_id, b.title)}
                  className="h-7 px-2.5 rounded-md bg-[var(--ws-surface-elevated)] hover:bg-[var(--ws-accent)] text-[var(--ws-text-primary)] hover:text-white text-[11px] font-medium transition-colors shrink-0 disabled:opacity-50"
                >
                  {busyId === b.bill_id ? "..." : "+ Watch"}
                </button>
              </div>
            ))}

          {tab === "companies" &&
            filteredCompanies.slice(0, 12).map((c) => {
              const id = c.isin || c.company_id;
              return (
                <div
                  key={id}
                  className="p-3 rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--ws-text-primary)] truncate">
                      {c.company_name}
                    </p>
                    <span className="text-[11px] text-[var(--ws-text-muted)]">
                      {c.sector || "Monitored sector"} ·{" "}
                      {c.universe_type === "QUANTITATIVE" ? "Quant Eligible" : "Qualitative Intel"}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === id}
                    onClick={() => handleAddEntity("COMPANY", id, c.company_name)}
                    className="h-7 px-2.5 rounded-md bg-[var(--ws-surface-elevated)] hover:bg-[var(--ws-accent)] text-[var(--ws-text-primary)] hover:text-white text-[11px] font-medium transition-colors shrink-0 disabled:opacity-50"
                  >
                    {busyId === id ? "..." : "+ Watch"}
                  </button>
                </div>
              );
            })}
        </div>
      </div>
    </ContextDrawer>
  );
}

// ---------------------------------------------------------------------------
// 4. Unified Notifications & Alerts Slide-Over Drawer
// ---------------------------------------------------------------------------

export interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  onUpdated?: () => void;
}

export function NotificationsDrawer({
  open,
  onClose,
  onUpdated,
}: NotificationsDrawerProps) {
  const [tab, setTab] = useState<"notifications" | "alerts">("notifications");
  const [loading, setLoading] = useState(false);
  const [notifications, setNotifications] = useState<NotificationResponse[]>([]);
  const [alerts, setAlerts] = useState<AlertEventResponse[]>([]);

  const loadItems = async () => {
    setLoading(true);
    try {
      const [notifRes, alertRes] = await Promise.all([
        notificationsApi.listNotifications({ limit: 15, is_archived: false }).catch(() => ({ items: [] })),
        alertsApi.listAlerts({ limit: 15, is_archived: false }).catch(() => ({ items: [] })),
      ]);
      setNotifications(notifRes.items || []);
      setAlerts(alertRes.items || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) loadItems();
  }, [open]);

  const handleMarkAllRead = async () => {
    if (tab === "notifications") {
      await notificationsApi.markAllAsRead().catch(() => {});
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } else {
      await alertsApi.markAllAsRead().catch(() => {});
      setAlerts((prev) => prev.map((a) => ({ ...a, is_read: true })));
    }
    onUpdated?.();
  };

  return (
    <ContextDrawer
      open={open}
      onClose={onClose}
      title="Notifications & Alerts"
      subtitle="Unified inbox for watchlist alerts and legislative delivery updates"
      width="max-w-lg"
      footer={
        <div className="w-full flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3">
            <Link href="/notifications" className="text-[var(--ws-accent-text)] hover:underline">
              Notification Center
            </Link>
            <Link href="/alerts" className="text-[var(--ws-accent-text)] hover:underline">
              Alerts Center
            </Link>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-[34px] px-3.5 rounded-lg border border-[var(--ws-border)] text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)] transition-colors"
          >
            Close
          </button>
        </div>
      }
    >
      <div data-testid="notifications-drawer-content" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-canvas)]">
            <button
              type="button"
              onClick={() => setTab("notifications")}
              className={cn(
                "px-3 py-1 rounded-md text-xs font-medium transition-colors",
                tab === "notifications"
                  ? "bg-[var(--ws-accent)] text-white font-semibold"
                  : "text-[var(--ws-text-secondary)]"
              )}
            >
              Notifications ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("alerts")}
              className={cn(
                "px-3 py-1 rounded-md text-xs font-medium transition-colors",
                tab === "alerts"
                  ? "bg-[var(--ws-accent)] text-white font-semibold"
                  : "text-[var(--ws-text-secondary)]"
              )}
            >
              Alerts ({alerts.length})
            </button>
          </div>

          <button
            type="button"
            onClick={handleMarkAllRead}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ws-accent-text)] hover:underline"
          >
            <CheckIcon size="xs" />
            <span>Mark all read</span>
          </button>
        </div>

        {loading && (
          <div className="space-y-2.5 animate-pulse">
            <div className="h-16 rounded-xl bg-[var(--ws-canvas)]" />
            <div className="h-16 rounded-xl bg-[var(--ws-canvas)]" />
          </div>
        )}

        {!loading && tab === "notifications" && (
          notifications.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--ws-border)] bg-[var(--ws-canvas)] p-7 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--ws-text-primary)]">No notifications</p>
              <p className="text-xs text-[var(--ws-text-muted)]">
                You are completely up to date. Manage delivery channels anytime in Settings.
              </p>
              <Link href="/settings" className="inline-block text-xs font-medium text-[var(--ws-accent-text)] hover:underline pt-1">
                Delivery Settings →
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => (
                <div
                  key={n.notification_id}
                  className="p-3.5 rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--ws-text-primary)]">{n.title}</span>
                    {!n.is_read && (
                      <button
                        type="button"
                        onClick={async () => {
                          await notificationsApi.markAsRead(n.notification_id).catch(() => {});
                          setNotifications((prev) =>
                            prev.map((x) =>
                              x.notification_id === n.notification_id ? { ...x, is_read: true } : x
                            )
                          );
                          onUpdated?.();
                        }}
                        className="text-[11px] text-[var(--ws-accent-text)] hover:underline shrink-0"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[var(--ws-text-muted)] leading-relaxed">{n.message}</p>
                </div>
              ))}
            </div>
          )
        )}

        {!loading && tab === "alerts" && (
          alerts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--ws-border)] bg-[var(--ws-canvas)] p-7 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--ws-text-primary)]">No active alerts</p>
              <p className="text-xs text-[var(--ws-text-muted)]">
                Configure threshold rules on any watchlist to receive alerts when bills advance or corporate exposure shifts.
              </p>
              <Link href="/watchlists" className="inline-block text-xs font-medium text-[var(--ws-accent-text)] hover:underline pt-1">
                Configure Alert Rules →
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {alerts.map((a) => (
                <div
                  key={a.alert_event_id}
                  className="p-3.5 rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--ws-text-primary)]">{a.title}</span>
                    {!a.is_read && (
                      <button
                        type="button"
                        onClick={async () => {
                          await alertsApi.markAsRead(a.alert_event_id).catch(() => {});
                          setAlerts((prev) =>
                            prev.map((x) =>
                              x.alert_event_id === a.alert_event_id ? { ...x, is_read: true } : x
                            )
                          );
                          onUpdated?.();
                        }}
                        className="text-[11px] text-[var(--ws-accent-text)] hover:underline shrink-0"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[var(--ws-text-muted)] leading-relaxed">{a.summary}</p>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </ContextDrawer>
  );
}

// ---------------------------------------------------------------------------
// 5. Contextual Guidance & Persona Setup Drawer (Relocates FirstRunGuidance & PersonalizedPersonaHero)
// ---------------------------------------------------------------------------

export interface GuidanceDrawerProps {
  open: boolean;
  initialTab: "guide" | "persona";
  handoff: OnboardingHandoffData;
  onClose: () => void;
}

export function GuidanceDrawer({
  open,
  initialTab,
  handoff,
  onClose,
}: GuidanceDrawerProps) {
  const [tab, setTab] = useState<"guide" | "persona">(initialTab);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  return (
    <ContextDrawer
      open={open}
      onClose={onClose}
      title={tab === "guide" ? "Platform Discovery Guide" : "Persona Setup & Workflows"}
      subtitle="Contextual orientation — accessible anytime without cluttering your workspace"
      width="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-1 p-1 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-canvas)] w-fit">
          <button
            type="button"
            onClick={() => setTab("guide")}
            className={cn(
              "px-3 py-1 rounded-md text-xs font-medium transition-colors",
              tab === "guide"
                ? "bg-[var(--ws-accent)] text-white font-semibold"
                : "text-[var(--ws-text-secondary)]"
            )}
          >
            Discovery Tour
          </button>
          <button
            type="button"
            onClick={() => setTab("persona")}
            className={cn(
              "px-3 py-1 rounded-md text-xs font-medium transition-colors",
              tab === "persona"
                ? "bg-[var(--ws-accent)] text-white font-semibold"
                : "text-[var(--ws-text-secondary)]"
            )}
          >
            Onboarding Setup
          </button>
        </div>

        {tab === "guide" ? (
          <FirstRunGuidance onDismiss={onClose} />
        ) : (
          <PersonalizedPersonaHero handoff={handoff} onReopenGuidance={() => setTab("guide")} />
        )}
      </div>
    </ContextDrawer>
  );
}
