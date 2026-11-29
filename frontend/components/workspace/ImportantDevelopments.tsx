/**
 * components/workspace/ImportantDevelopments.tsx
 * ==============================================
 * Section C — Primary Content: Important Legislative Developments.
 *
 * Principles:
 * - Makes actual legislative intelligence the focal point above the fold.
 * - Prioritizes & orders real backend bills based on selected persona without fabricating claims.
 * - Clearly distinguishes Central vs State jurisdiction, current stage, plain-language relevance,
 *   epistemic classification ([FACT] / [DERIVED] / [PREDICTION]), affected sectors/stakeholders,
 *   and last updated timestamp.
 * - Provides ONE clear primary action ("Understand this Bill") that opens the contextual Bill Drawer,
 *   plus progressive disclosure ("Show N more developments") so the list stays scannable.
 */

"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { CanonicalPersona } from "@/lib/onboarding/handoff";
import {
  WORKSPACE_PERSONA_VIEWS,
  formatLegislativeStage,
} from "@/lib/workspace/personaConfig";
import type {
  BillSummaryItem,
  PersonalizedDashboardResponse,
  WorkspaceEntityCard,
} from "@/types/api";
import { EpistemicBadge } from "@/components/ui/EpistemicBadge";
import { ScrollRevealItem } from "./ScrollRevealSection";
import { ChevronDownIcon, ShieldIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

export interface DevelopmentItem {
  billId: string;
  title: string;
  jurisdiction: "central" | "state";
  state?: string | null;
  stage: string;
  whyItMatters: string;
  epistemicLabel: "FACT" | "OBSERVED" | "DERIVED" | "PREDICTION";
  affectedTags: string[];
  updatedLabel: string;
  isWatched: boolean;
  isModelEligible: boolean;
  relevanceTier?: string;
}

export interface ImportantDevelopmentsProps {
  persona: CanonicalPersona;
  decisionIntel: PersonalizedDashboardResponse | null;
  watchedBills: WorkspaceEntityCard[];
  catalogBills: BillSummaryItem[];
  loading: boolean;
  onUnderstandBill: (billId: string, fallbackTitle?: string) => void;
}

function derivePlainExplanation(bill: BillSummaryItem, persona: CanonicalPersona): string {
  const sectors = (bill.economic_sectors || []).filter(
    (s) => s && s.toLowerCase() !== "other" && s.toLowerCase() !== "public administration"
  );
  const stakeholders = (bill.stakeholders || []).slice(0, 3);

  if (bill.summary && bill.summary.trim().length > 20) {
    const cleaned = bill.summary.trim();
    const looksLikeRawCitation =
      /^['"].*\((?:L\.A\.|Bill\s+No\.)/i.test(cleaned) ||
      /^\s*Bill\s+No\./i.test(cleaned);

    if (!looksLikeRawCitation) {
      // Match sentence boundary while ignoring abbreviations like L.A., No., Sec., Rs., Dr.
      const match = cleaned.match(/^(.{35,190}?(?<!\b(?:L\.A|No|Rs|Dr|Mr|Ms|Sec|Art|St|vs))\.)(?:\s|$)/);
      if (match && match[1]) {
        return match[1];
      }
      return cleaned.length > 175 ? `${cleaned.slice(0, 172).trimEnd()}...` : cleaned;
    }
  }

  const domain =
    bill.policy_domain && bill.policy_domain !== "Other / Unclassified"
      ? bill.policy_domain
      : null;

  if (persona === "GENERAL_PUBLIC" && stakeholders.length > 0) {
    return `May affect ${stakeholders.join(", ")}${domain ? ` under ${domain}` : ""}.`;
  }
  if (persona === "BUSINESS_OWNER" && sectors.length > 0) {
    return `Establishes statutory and compliance rules relevant to ${sectors.slice(0, 2).join(" and ")}.`;
  }
  if (persona === "INVESTOR" && sectors.length > 0) {
    return `Relevant to corporate exposure across ${sectors.slice(0, 2).join(" and ")}${
      bill.jurisdiction === "state" ? " (qualitative state statutory scope only)." : "."
    }`;
  }
  if (domain && sectors.length > 0) {
    return `Addresses ${domain.toLowerCase()} affecting ${sectors.slice(0, 2).join(" and ")}.`;
  }
  if (domain) {
    return `Addresses ${domain.toLowerCase()} statutory governance.`;
  }
  if (sectors.length > 0) {
    return `Covers regulatory provisions affecting ${sectors.slice(0, 2).join(" and ")}.`;
  }
  return bill.jurisdiction === "state"
    ? `State assembly legislative record${bill.state ? ` from ${bill.state}` : ""} — qualitative statutory intelligence.`
    : "Central Parliament legislative measure tracked in Seance's verified bill registry.";
}

function formatDateLabel(dateStr?: string | null): string {
  if (!dateStr) return "Verified record";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function ImportantDevelopments({
  persona,
  decisionIntel,
  watchedBills,
  catalogBills,
  loading,
  onUnderstandBill,
}: ImportantDevelopmentsProps) {
  const [jurisdictionFilter, setJurisdictionFilter] = useState<"ALL" | "CENTRAL" | "STATE">("ALL");
  const [expanded, setExpanded] = useState(false);

  const personaView = WORKSPACE_PERSONA_VIEWS[persona];

  const items = useMemo<DevelopmentItem[]>(() => {
    const byId = new Map<string, DevelopmentItem>();
    const catalogMap = new Map<string, BillSummaryItem>();
    for (const cb of catalogBills) {
      catalogMap.set(cb.bill_id, cb);
    }
    const watchedIdSet = new Set(watchedBills.map((w) => w.entity_id));

    // 1. Merge decisionIntel relevant bills (if backend returned portfolio/watchlist matches)
    const decisionBills = [
      ...(decisionIntel?.relevant_new_bills || []),
      ...(decisionIntel?.relevant_state_legislation || []),
    ];
    for (const db of decisionBills) {
      if (byId.has(db.bill_id)) continue;
      const isState = (db.jurisdiction || "").toLowerCase() === "state" || Boolean(db.state);
      const tags = [
        ...(db.affected_companies || []).slice(0, 2),
        ...(db.affected_sectors || []).slice(0, 2),
      ].slice(0, 3);
      byId.set(db.bill_id, {
        billId: db.bill_id,
        title: db.bill_title,
        jurisdiction: isState ? "state" : "central",
        state: db.state,
        stage: formatLegislativeStage(db.status),
        whyItMatters: db.primary_linkage_reason,
        epistemicLabel:
          !isState && db.prediction_availability ? "PREDICTION" : "DERIVED",
        affectedTags: tags,
        updatedLabel: formatDateLabel(db.latest_verified_update),
        isWatched: watchedIdSet.has(db.bill_id),
        isModelEligible: !isState && Boolean(db.prediction_availability),
        relevanceTier: db.relevance_tier,
      });
    }

    // 2. Merge user's actively watched bills (enriched with catalog metadata when present)
    for (const wb of watchedBills) {
      if (byId.has(wb.entity_id)) continue;
      const cat = catalogMap.get(wb.entity_id);
      const isState =
        (wb.jurisdiction || "").toLowerCase() === "state" ||
        Boolean(wb.state) ||
        cat?.jurisdiction === "state";
      const sectors = (cat?.economic_sectors || []).filter(
        (s) => s && s.toLowerCase() !== "other"
      );
      const ministry = wb.extra_metadata?.ministry as string | undefined;
      const tags = [
        ...(sectors.slice(0, 2)),
        ...(ministry ? [`Ministry of ${ministry}`] : []),
      ].slice(0, 3);

      const whyItMatters = cat
        ? derivePlainExplanation(cat, persona)
        : ministry
        ? `Tracked in '${wb.watchlist_name}' · ${ministry} governance and statutory scope.`
        : `Tracked in your '${wb.watchlist_name}' watchlist for legislative updates.`;

      byId.set(wb.entity_id, {
        billId: wb.entity_id,
        title: wb.entity_name || cat?.title || wb.entity_id,
        jurisdiction: isState ? "state" : "central",
        state: wb.state || cat?.state,
        stage: formatLegislativeStage((wb.extra_metadata?.status as string) || cat?.status),
        whyItMatters,
        epistemicLabel: "FACT",
        affectedTags: tags,
        updatedLabel: formatDateLabel(cat?.introduction_date || wb.last_activity_at),
        isWatched: true,
        isModelEligible: !isState && String(cat?.modeling_eligibility || "").toLowerCase() === "eligible",
      });
    }

    // 3. Merge live catalog bills so the workspace always presents real legislative intelligence
    for (const cb of catalogBills) {
      if (byId.has(cb.bill_id)) continue;
      const isState = (cb.jurisdiction || "").toLowerCase() === "state" || Boolean(cb.state);
      const tags =
        persona === "GENERAL_PUBLIC" && cb.stakeholders && cb.stakeholders.length > 0
          ? cb.stakeholders.slice(0, 3)
          : (cb.economic_sectors || [])
              .filter((s) => s && s.toLowerCase() !== "other" && s.toLowerCase() !== "public administration")
              .slice(0, 3);

      byId.set(cb.bill_id, {
        billId: cb.bill_id,
        title: cb.title,
        jurisdiction: isState ? "state" : "central",
        state: cb.state,
        stage: formatLegislativeStage(cb.status),
        whyItMatters: derivePlainExplanation(cb, persona),
        epistemicLabel: "FACT",
        affectedTags: tags,
        updatedLabel: formatDateLabel(cb.introduction_date),
        isWatched: watchedIdSet.has(cb.bill_id),
        isModelEligible: !isState && String(cb.modeling_eligibility || "").toLowerCase() === "eligible",
      });
    }

    // Persona-aware prioritization (ordering ONLY — zero data modification)
    const list = Array.from(byId.values());
    list.sort((a, b) => {
      const score = (it: DevelopmentItem) => {
        let s = 0;
        if (it.isWatched) s += 30;
        if (it.relevanceTier === "DIRECT") s += 25;
        if (persona === "INVESTOR") {
          if (it.jurisdiction === "central") s += 18;
          if (it.isModelEligible) s += 14;
        } else if (persona === "BUSINESS_OWNER") {
          if (it.jurisdiction === "state") s += 12;
          if (it.affectedTags.length > 0) s += 10;
        } else if (persona === "ANALYST_RESEARCHER") {
          if (it.isModelEligible) s += 10;
          if (it.affectedTags.length > 0) s += 8;
        } else if (persona === "GENERAL_PUBLIC") {
          if (it.stage === "Passed Both Houses" || it.stage === "Enacted Law") s += 10;
          if (it.jurisdiction === "central") s += 6;
        }
        return s;
      };
      return score(b) - score(a);
    });

    return list;
  }, [decisionIntel, watchedBills, catalogBills, persona]);

  const filteredItems = useMemo(() => {
    if (jurisdictionFilter === "ALL") return items;
    if (jurisdictionFilter === "CENTRAL") return items.filter((i) => i.jurisdiction === "central");
    return items.filter((i) => i.jurisdiction === "state");
  }, [items, jurisdictionFilter]);

  const INITIAL_VISIBLE = 4;
  const primaryItems = filteredItems.slice(0, INITIAL_VISIBLE);
  const extraItems = filteredItems.slice(INITIAL_VISIBLE);
  const hiddenCount = extraItems.length;

  const getStageDotClass = (stage: string) => {
    const s = stage.toLowerCase();
    if (s.includes("enacted") || s.includes("assented") || s.includes("passed both")) {
      return "bg-emerald-400";
    }
    if (s.includes("passed") || s.includes("committee")) {
      return "bg-[var(--ws-accent)]";
    }
    if (s.includes("lapsed") || s.includes("withdrawn")) {
      return "bg-rose-400";
    }
    return "bg-sky-400";
  };

  const renderDevelopmentRow = (
    item: DevelopmentItem,
    idx: number,
    staggerIdx: number,
    isReady: boolean
  ) => (
    <ScrollRevealItem
      as="article"
      key={item.billId}
      data-testid={`development-item-${idx}`}
      ready={isReady}
      delayMs={idx < 2 ? idx * 85 : Math.min(staggerIdx, 4) * 55}
      className="py-5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-start justify-between gap-4 group"
    >
      <div className="space-y-2.5 min-w-0 flex-1">
        {/* Metadata Line: Clear Central/State Jurisdiction · Scannable Stage · Epistemic */}
        <div className="ws-reveal-stage flex flex-wrap items-center gap-2 text-[12px]">
          <span
            className={cn(
              "inline-flex items-center px-2.5 py-0.5 rounded-md font-medium border",
              item.jurisdiction === "state"
                ? "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30"
                : "bg-[var(--ws-surface-elevated)] text-[var(--ws-text-primary)] border-[var(--ws-border-strong)]"
            )}
          >
            {item.jurisdiction === "state"
              ? `State · ${item.state || "Assembly"}`
              : "Central Legislation"}
          </span>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[var(--ws-canvas)] border border-[var(--ws-border)] font-medium text-[var(--ws-text-primary)]">
            <span
              aria-hidden="true"
              className={cn("w-1.5 h-1.5 rounded-full shrink-0", getStageDotClass(item.stage))}
            />
            <span>{item.stage}</span>
          </span>

          <EpistemicBadge
            type={item.epistemicLabel}
            size="sm"
            showBracket
            className="!text-[11px] !px-1.5 !py-0.5"
          />

          {item.isWatched && (
            <span className="text-[11.5px] font-medium px-2 py-0.5 rounded-md bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] border border-[var(--ws-accent-border)]">
              Watching
            </span>
          )}
        </div>

        {/* Bill Title — blur-to-sharp reveal */}
        <h3 className="ws-title-reveal text-[16px] sm:text-[16.5px] font-semibold text-[var(--ws-text-primary)] leading-[1.35]">
          <button
            type="button"
            onClick={() => onUnderstandBill(item.billId, item.title)}
            className="text-left hover:text-[var(--ws-accent-text)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)] rounded"
          >
            {item.title}
          </button>
        </h3>

        {/* Plain-language Why It Matters — follows title with short delay */}
        <p className="ws-desc-reveal text-[14px] sm:text-[14.5px] text-[var(--ws-text-secondary)] leading-[1.6] max-w-[74ch]">
          {item.whyItMatters}
        </p>

        {/* Affected Sectors / Eligibility / High-Contrast Updated Timestamp */}
        <div className="ws-desc-reveal flex flex-wrap items-center gap-2 pt-0.5 text-[12px] text-[var(--ws-text-muted)]">
          {item.affectedTags.map((tag) => (
            <span
              key={tag}
              className="px-2.5 py-0.5 rounded-md bg-[var(--ws-canvas)] border border-[var(--ws-border-subtle)] text-[var(--ws-text-secondary)]"
            >
              {tag}
            </span>
          ))}
          {item.jurisdiction === "state" && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-500/12 border border-amber-500/30 text-[12px] font-medium text-amber-700 dark:text-amber-300">
              <ShieldIcon size="xs" />
              <span>Qualitative only · State scope</span>
            </span>
          )}
          {item.jurisdiction === "central" && item.isModelEligible && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[12px] font-medium text-emerald-700 dark:text-emerald-300">
              Quant eligible
            </span>
          )}
          <span className="text-[12.5px] text-[var(--ws-text-muted)] font-tabular">
            Updated {item.updatedLabel}
          </span>
        </div>
      </div>

      {/* Single Clear Action */}
      <div className="flex sm:flex-col items-center sm:items-end gap-2.5 shrink-0 pt-1 sm:pt-0">
        <button
          type="button"
          onClick={() => onUnderstandBill(item.billId, item.title)}
          data-testid={`understand-bill-btn-${idx}`}
          className="inline-flex items-center justify-center h-9 px-3.5 rounded-lg border border-[var(--ws-border-strong)] bg-[var(--ws-surface-elevated)] hover:bg-[var(--ws-accent)] hover:border-[var(--ws-accent)] text-[var(--ws-text-primary)] hover:text-white text-[13px] font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
        >
          Understand this Bill
        </button>
        <Link
          href={`/bills/${item.billId}`}
          className="text-[12.5px] font-medium text-[var(--ws-text-muted)] hover:text-[var(--ws-accent-text)] transition-colors whitespace-nowrap"
        >
          Full dossier →
        </Link>
      </div>
    </ScrollRevealItem>
  );

  return (
    <section
      key={`dev-${persona}`}
      data-testid="important-developments-section"
      aria-label="Important legislative developments"
      className="ws-persona-swap rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 sm:p-6 space-y-5"
      style={{ boxShadow: "var(--ws-shadow-sm)" }}
    >
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-[var(--ws-border-subtle)]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[19px] sm:text-[21px] font-semibold tracking-tight text-[var(--ws-text-primary)] leading-snug">
              {personaView.developmentsHeading}
            </h2>
            <span className="text-[12px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] border border-[var(--ws-accent-border)]">
              {personaView.shortLabel} Focus
            </span>
          </div>
          <p className="text-[13.5px] sm:text-[14px] text-[var(--ws-text-muted)] leading-[1.55]">
            {personaView.developmentsSubtitle}
          </p>
        </div>

        {/* Restrained Jurisdiction Filter */}
        <div
          role="group"
          aria-label="Filter developments by jurisdiction"
          className="inline-flex items-center gap-1 p-1 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-canvas)] self-start shrink-0"
        >
          {(["ALL", "CENTRAL", "STATE"] as const).map((jx) => (
            <button
              key={jx}
              type="button"
              onClick={() => {
                setJurisdictionFilter(jx);
                setExpanded(false);
              }}
              className={cn(
                "px-3 py-1 text-[12.5px] font-medium rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]",
                jurisdictionFilter === jx
                  ? "bg-[var(--ws-surface-elevated)] text-[var(--ws-text-primary)] font-semibold"
                  : "text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)]"
              )}
            >
              {jx === "ALL" ? "All" : jx === "CENTRAL" ? "Central" : "State"}
            </button>
          ))}
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] p-[16px] animate-pulse space-y-2.5"
            >
              <div className="h-3.5 w-2/3 rounded bg-[var(--ws-surface-elevated)]" />
              <div className="h-3 w-5/6 rounded bg-[var(--ws-surface-elevated)]" />
              <div className="h-3 w-1/3 rounded bg-[var(--ws-surface-elevated)]" />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && filteredItems.length === 0 && (
        <div className="rounded-xl border border-dashed border-[var(--ws-border)] bg-[var(--ws-canvas)] p-7 text-center space-y-3">
          <p className="text-[15px] font-semibold text-[var(--ws-text-primary)]">
            No developments match this jurisdiction filter yet
          </p>
          <p className="text-[13.5px] text-[var(--ws-text-muted)] max-w-md mx-auto leading-relaxed">
            Explore the full Parliamentary and State bill directory to track legislation relevant to your work.
          </p>
          <Link
            href="/bills"
            className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-[var(--ws-accent)] hover:bg-[var(--ws-accent-hover)] text-white text-[13px] font-semibold transition-colors"
          >
            Browse All Bills
          </Link>
        </div>
      )}

      {/* Developments List + Smooth Expandable Additional Items */}
      {!loading && primaryItems.length > 0 && (
        <div>
          <div className="divide-y divide-[var(--ws-border-subtle)]">
            {primaryItems.map((item, idx) => renderDevelopmentRow(item, idx, idx, !loading))}
          </div>

          {extraItems.length > 0 && (
            <div className="ws-expand-grid" data-open={expanded}>
              <div className="ws-expand-inner">
                <div className="divide-y divide-[var(--ws-border-subtle)] border-t border-[var(--ws-border-subtle)]">
                  {extraItems.map((item, extraIdx) =>
                    renderDevelopmentRow(item, INITIAL_VISIBLE + extraIdx, extraIdx, expanded)
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Progressive Disclosure Footer */}
      {!loading && (hiddenCount > 0 || expanded) && (
        <div className="pt-3 border-t border-[var(--ws-border-subtle)] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            data-testid="toggle-more-developments-btn"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ws-accent-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)] rounded"
          >
            <span>
              {expanded
                ? "Show fewer developments"
                : `Show ${hiddenCount} more development${hiddenCount === 1 ? "" : "s"}`}
            </span>
            <ChevronDownIcon
              size="xs"
              className={cn("transition-transform duration-150", expanded && "rotate-180")}
            />
          </button>

          <Link
            href="/bills"
            className="text-[13px] font-medium text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)] transition-colors"
          >
            Browse all bills →
          </Link>
        </div>
      )}
    </section>
  );
}

export default ImportantDevelopments;
