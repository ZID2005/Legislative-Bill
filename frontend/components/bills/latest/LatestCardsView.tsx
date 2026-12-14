/**
 * components/bills/latest/LatestCardsView.tsx
 * ===========================================
 * Task 1.20B-B — Responsive 3/2/1-Column Mercury Editorial Cards View.
 *
 * Restraint & Clarity:
 * - Zero cluttered badge stacks
 * - Full essential bill title legibility (never overly truncated)
 * - Separated official introduction/publication date & latest update
 * - Honest plain-language source verification indicator
 * - Direct Bill Briefing drawer trigger & Full Dossier deep link
 */

"use client";

import React from "react";
import Link from "next/link";
import type { LatestBillItem, SourceLookupMap } from "./types";
import {
  EditorialInstrumentTag,
  EditorialJurisdictionLabel,
  EditorialStatusLabel,
  ModelingEligibilityBadge,
  PublicVerificationBadge,
  cleanPolicyDomain,
  cleanSourceLabel,
  cleanSummarySnippet,
  formatHouseLabel,
  formatLanguageLabel,
  getLatestAvailableUpdate,
  getPrimaryOfficialDate,
  resolveBillVerification,
} from "./LatestIndicators";

export interface LatestCardsViewProps {
  items: LatestBillItem[];
  sourceMap?: SourceLookupMap;
  onInspectBill: (bill: LatestBillItem) => void;
  onAddToWatchlist: (bill: LatestBillItem) => void;
}

export function LatestCardsView({
  items,
  sourceMap,
  onInspectBill,
  onAddToWatchlist,
}: LatestCardsViewProps) {
  return (
    <div
      role="region"
      aria-label="Recent legislative developments cards"
      className="lb-view-swap grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-[14px]"
    >
      {items.map((bill, idx) => {
        const officialDate = getPrimaryOfficialDate(bill);
        const latestUpdate = getLatestAvailableUpdate(bill);
        const verification = resolveBillVerification(bill, sourceMap);
        const summaryText = cleanSummarySnippet(bill.summary, 155);
        const domain = cleanPolicyDomain(bill.policy_domain);
        const langLabel = formatLanguageLabel(bill.language);
        const houseLabel = formatHouseLabel(bill.house);
        const sourceLabel = cleanSourceLabel(bill);

        return (
          <article
            key={bill.record_id}
            data-testid="latest-development-card"
            style={{ "--lb-idx": Math.min(idx, 10) } as React.CSSProperties}
            className="lb-card lb-stagger-item rounded-[12px] p-[20px] flex flex-col justify-between gap-[16px]"
          >
            {/* Top Content */}
            <div className="space-y-[10px]">
              {/* Jurisdiction & Status Line */}
              <div className="flex flex-wrap items-center justify-between gap-[8px]">
                <EditorialJurisdictionLabel
                  jurisdiction={bill.jurisdiction}
                  state={bill.state}
                />
                <EditorialStatusLabel status={bill.legislative_status} />
              </div>

              {/* Official Title */}
              <h2 className="lb-display text-[16.5px] font-semibold tracking-[-0.014em] leading-[1.35] text-[var(--lb-text-primary)]">
                <button
                  type="button"
                  onClick={() => onInspectBill(bill)}
                  className="text-left hover:text-[var(--lb-cobalt-text)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:underline"
                >
                  {bill.title}
                </button>
              </h2>

              {/* Reference & Policy Area */}
              <div className="flex flex-wrap items-center gap-x-[8px] gap-y-[3px] text-[12px] text-[var(--lb-text-muted)]">
                <EditorialInstrumentTag bill={bill} compact />
                {bill.bill_number ? (
                  <span className="font-mono font-medium text-[var(--lb-text-secondary)] tabular-nums">
                    · {bill.bill_number}
                  </span>
                ) : bill.year ? (
                  <span className="font-mono font-medium text-[var(--lb-text-secondary)] tabular-nums">
                    · {bill.year}
                  </span>
                ) : null}
                {houseLabel && <span>· {houseLabel}</span>}
                {langLabel && <span>· {langLabel}</span>}
              </div>

              {/* Concise Plain-Language Description */}
              {summaryText ? (
                <p className="text-[13px] leading-[1.58] text-[var(--lb-text-secondary)]">
                  {summaryText}
                </p>
              ) : (
                <p className="text-[12.5px] leading-[1.55] text-[var(--lb-text-muted)]">
                  Recorded by {sourceLabel}
                  {domain ? ` · ${domain}` : ""}. Open briefing for plain-language overview.
                </p>
              )}
            </div>

            {/* Footer: Dates, Provenance & Actions */}
            <div className="space-y-[12px] pt-[12px] border-t border-[var(--lb-border-subtle)]">
              <div className="grid grid-cols-2 gap-[10px] text-[12px]">
                <div>
                  <span className="block text-[11px] text-[var(--lb-text-muted)]">
                    {officialDate ? officialDate.label : "Official Date"}
                  </span>
                  <span
                    className={
                      officialDate
                        ? "font-mono font-medium text-[var(--lb-text-primary)] tabular-nums"
                        : "text-[var(--lb-text-slate)]"
                    }
                  >
                    {officialDate ? officialDate.formatted : "Not published"}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[var(--lb-text-muted)]">
                    {latestUpdate.label}
                  </span>
                  <span
                    title={latestUpdate.tooltip}
                    className="font-mono text-[var(--lb-text-secondary)] tabular-nums"
                  >
                    {latestUpdate.formatted}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-[8px] text-[12px]">
                <div className="flex items-center gap-[8px] min-w-0">
                  <PublicVerificationBadge
                    state={verification.state}
                    label={verification.label}
                    tooltip={verification.tooltip}
                    minimal
                  />
                  <span aria-hidden="true" className="text-[var(--lb-text-slate)]">
                    ·
                  </span>
                  <span
                    className="text-[var(--lb-text-muted)] truncate"
                    title={sourceLabel}
                  >
                    {sourceLabel}
                  </span>
                </div>

                {bill.source_url && (
                  <a
                    href={bill.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-[3px] font-medium text-[var(--lb-cobalt-text)] hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>Official Source</span>
                    <svg
                      width={11}
                      height={11}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      aria-hidden="true"
                    >
                      <path d="M7 17 17 7" />
                      <path d="M7 7h10v10" />
                    </svg>
                  </a>
                )}
              </div>

              <ModelingEligibilityBadge
                jurisdiction={bill.jurisdiction}
                label={bill.modeling_eligibility_label}
                compact
              />

              <div className="flex items-center gap-[7px]">
                <button
                  type="button"
                  onClick={() => onInspectBill(bill)}
                  className="flex-1 inline-flex items-center justify-center h-[34px] px-[12px] rounded-[8px] bg-[var(--lb-cobalt)] hover:bg-[var(--lb-cobalt-hover)] text-white text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  Bill Briefing
                </button>
                <Link
                  href={`/bills/${bill.dossier_bill_id}`}
                  className="inline-flex items-center justify-center h-[34px] px-[11px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[12px] font-medium text-[var(--lb-text-primary)] hover:border-[var(--lb-cobalt-border)] hover:text-[var(--lb-cobalt-text)] transition-colors whitespace-nowrap"
                >
                  Dossier →
                </Link>
                <button
                  type="button"
                  onClick={() => onAddToWatchlist(bill)}
                  aria-label={`Add ${bill.title} to watchlist`}
                  title="Add to Watchlist"
                  className="inline-flex items-center justify-center h-[34px] w-[34px] rounded-[8px] border border-[var(--lb-border)] bg-transparent text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] hover:border-[var(--lb-border-strong)] transition-colors cursor-pointer shrink-0"
                >
                  <svg
                    width={13.5}
                    height={13.5}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  >
                    <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                  </svg>
                </button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
