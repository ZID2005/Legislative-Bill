/**
 * components/bills/latest/LatestTimelineView.tsx
 * ==============================================
 * Task 1.20B-B — Flagship Mercury Editorial Chronological Timeline View.
 *
 * Designed for clarity and calm authority:
 * - Animated editorial vertical timeline rail & staggered milestone nodes
 * - Clean typographic hierarchy (ArcadiaDisplay title, plain-language summary,
 *   restrained jurisdiction/status/verification dots — zero badge clutter)
 * - Strictly separates official introduction/publication/gazette dates from
 *   latest available update timestamps
 * - Clicking a development opens the rich Bill Detail Briefing Drawer or jumps
 *   directly to the full Bill Dossier (/bills/[id])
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
  ScrollRevealBlock,
  cleanPolicyDomain,
  cleanSourceLabel,
  cleanSummarySnippet,
  formatHouseLabel,
  formatLanguageLabel,
  formatMinistryLabel,
  getLatestAvailableUpdate,
  getPrimaryOfficialDate,
  isJointDelimitationSummary,
  resolveBillVerification,
} from "./LatestIndicators";

export interface LatestTimelineViewProps {
  items: LatestBillItem[];
  sourceMap?: SourceLookupMap;
  onInspectBill: (bill: LatestBillItem) => void;
  onAddToWatchlist: (bill: LatestBillItem) => void;
}

function getTimelineNodeColor(bill: LatestBillItem): string {
  const status = (bill.legislative_status || "").toLowerCase();
  if (["notified", "enacted", "assented", "passed"].includes(status)) {
    return "var(--lb-health-live-dot)";
  }
  if (bill.jurisdiction.toLowerCase() === "central") {
    return "var(--lb-cobalt)";
  }
  return "var(--bd-state-dot)";
}

export function LatestTimelineView({
  items,
  sourceMap,
  onInspectBill,
  onAddToWatchlist,
}: LatestTimelineViewProps) {
  return (
    <div
      role="region"
      aria-label="Recent legislative developments timeline"
      className="lb-view-swap relative pl-[20px] sm:pl-[28px]"
    >
      {/* Animated Vertical Editorial Timeline Rail */}
      <div
        aria-hidden="true"
        data-testid="timeline-rail"
        className="lb-rail-draw pointer-events-none absolute left-[6px] sm:left-[10px] top-[18px] bottom-[18px] w-[1.5px] bg-[var(--lb-rail)]"
      />

      <ol className="space-y-[14px]">
        {items.map((bill, idx) => {
          const officialDate = getPrimaryOfficialDate(bill);
          const latestUpdate = getLatestAvailableUpdate(bill);
          const verification = resolveBillVerification(bill, sourceMap);
          const summaryText = cleanSummarySnippet(bill.summary, 240);
          const domain = cleanPolicyDomain(bill.policy_domain);
          const langLabel = formatLanguageLabel(bill.language);
          const sourceLabel = cleanSourceLabel(bill);
          const nodeColor = getTimelineNodeColor(bill);
          const houseLabel = formatHouseLabel(bill.house);
          const ministryLabel = formatMinistryLabel(bill.ministry);
          const jointDelimitation = isJointDelimitationSummary(bill);

          const billRefParts: string[] = [];
          if (bill.bill_number) billRefParts.push(bill.bill_number);
          else if (bill.year) billRefParts.push(String(bill.year));
          if (houseLabel) billRefParts.push(houseLabel);
          if (ministryLabel) billRefParts.push(ministryLabel);

          return (
            <li
              key={bill.record_id}
              style={{ "--lb-idx": Math.min(idx, 10) } as React.CSSProperties}
              className="lb-stagger-item relative"
            >
              {/* Animated Timeline Node */}
              <span
                aria-hidden="true"
                style={
                  {
                    "--lb-idx": Math.min(idx, 10),
                    backgroundColor: nodeColor,
                    boxShadow: "0 0 0 4px var(--lb-canvas)",
                  } as React.CSSProperties
                }
                className="lb-node-pop absolute -left-[18.5px] sm:-left-[22.5px] top-[24px] h-[9.5px] w-[9.5px] rounded-full"
              />

              <ScrollRevealBlock>
                <article
                  data-testid="latest-development-card"
                  className="lb-card rounded-[12px] px-[18px] py-[18px] sm:px-[24px] sm:py-[20px] space-y-[12px]"
                >
                  {/* Top Meta Row: Jurisdiction · Bill Ref · Status & Source Verification */}
                  <div className="flex flex-wrap items-center justify-between gap-x-[14px] gap-y-[6px]">
                    <div className="flex flex-wrap items-center gap-x-[10px] gap-y-[4px] min-w-0">
                      <EditorialJurisdictionLabel
                        jurisdiction={bill.jurisdiction}
                        state={bill.state}
                      />

                      <span aria-hidden="true" className="text-[var(--lb-text-slate)]">
                        ·
                      </span>

                      <EditorialInstrumentTag bill={bill} compact />

                      {billRefParts.length > 0 && (
                        <>
                          <span aria-hidden="true" className="text-[var(--lb-text-slate)]">
                            ·
                          </span>
                          <span className="text-[12px] text-[var(--lb-text-muted)]">
                            {billRefParts.map((part, pIdx) => (
                              <React.Fragment key={`${part}-${pIdx}`}>
                                {pIdx > 0 && (
                                  <span
                                    aria-hidden="true"
                                    className="mx-[6px] text-[var(--lb-text-slate)]"
                                  >
                                    ·
                                  </span>
                                )}
                                <span
                                  className={
                                    pIdx === 0 && (bill.bill_number || bill.year)
                                      ? "font-mono text-[var(--lb-text-secondary)] tabular-nums"
                                      : undefined
                                  }
                                >
                                  {part}
                                </span>
                              </React.Fragment>
                            ))}
                          </span>
                        </>
                      )}

                      {langLabel && (
                        <>
                          <span aria-hidden="true" className="text-[var(--lb-text-slate)]">
                            ·
                          </span>
                          <span className="text-[11.5px] font-medium text-[var(--lb-text-muted)]">
                            {langLabel}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-[12px] gap-y-[4px] shrink-0">
                      <EditorialStatusLabel status={bill.legislative_status} />
                      <span aria-hidden="true" className="text-[var(--lb-text-slate)]">
                        ·
                      </span>
                      <PublicVerificationBadge
                        state={verification.state}
                        label={verification.label}
                        tooltip={verification.tooltip}
                        minimal
                      />
                    </div>
                  </div>

                  {/* Primary Editorial Title & Concise Summary */}
                  <div className="space-y-[7px]">
                    <h2 className="lb-display text-[17.5px] sm:text-[19px] font-semibold tracking-[-0.016em] leading-[1.32] text-[var(--lb-text-primary)]">
                      <button
                        type="button"
                        onClick={() => onInspectBill(bill)}
                        className="text-left hover:text-[var(--lb-cobalt-text)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:underline"
                      >
                        {bill.title}
                      </button>
                    </h2>

                    {summaryText ? (
                      <div className="space-y-[4px] max-w-[880px]">
                        <p className="text-[13.5px] leading-[1.6] text-[var(--lb-text-secondary)]">
                          {summaryText}
                        </p>
                        {jointDelimitation && (
                          <p className="text-[11.5px] text-[var(--lb-text-muted)]">
                            Note: Shared parliamentary overview published by PRS covering the three
                            November 2026 Delimitation bills.
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-[13px] leading-[1.55] text-[var(--lb-text-muted)] max-w-[880px]">
                        {langLabel
                          ? `Official ${langLabel}-language record from ${sourceLabel}. English summary and clause extraction are not yet available — open briefing for official text link.`
                          : `Official legislative record from ${sourceLabel}${
                              domain ? ` in ${domain}` : ""
                            }. Open briefing for legal force, milestones, and official text.`}
                      </p>
                    )}

                    {domain && (
                      <p className="text-[12px] text-[var(--lb-text-muted)]">
                        Policy area:{" "}
                        <span className="text-[var(--lb-text-secondary)] font-medium">
                          {domain}
                        </span>
                      </p>
                    )}
                  </div>

                  {/* Hairline Footer: Official Date · Latest Update · Source Attribution · Actions */}
                  <div className="pt-[12px] border-t border-[var(--lb-border-subtle)] flex flex-col gap-[12px] lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-wrap items-center gap-x-[14px] gap-y-[6px] text-[12px] text-[var(--lb-text-muted)]">
                      {/* Official Introduction / Publication Date */}
                      <span className="inline-flex items-center gap-[5px]">
                        <span>{officialDate ? officialDate.label : "Official date"}</span>
                        <span
                          className={
                            officialDate
                              ? "font-mono font-medium text-[var(--lb-text-primary)] tabular-nums"
                              : "text-[var(--lb-text-slate)]"
                          }
                        >
                          {officialDate ? officialDate.formatted : "Not published by portal"}
                        </span>
                      </span>

                      <span aria-hidden="true" className="text-[var(--lb-text-slate)]">
                        ·
                      </span>

                      {/* Latest Available Update */}
                      <span
                        title={latestUpdate.tooltip}
                        className="inline-flex items-center gap-[5px]"
                      >
                        <span>{latestUpdate.label}</span>
                        <span className="font-mono text-[var(--lb-text-secondary)] tabular-nums">
                          {latestUpdate.formatted}
                        </span>
                      </span>

                      <span aria-hidden="true" className="text-[var(--lb-text-slate)]">
                        ·
                      </span>

                      {/* Source Attribution */}
                      <span className="inline-flex items-center gap-[6px]">
                        <span>Source:</span>
                        <span className="font-medium text-[var(--lb-text-secondary)]">
                          {sourceLabel}
                        </span>
                        {bill.source_url && (
                          <a
                            href={bill.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open official source for ${bill.title}`}
                            className="inline-flex items-center gap-[3px] font-medium text-[var(--lb-cobalt-text)] hover:underline whitespace-nowrap"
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
                      </span>

                      <span aria-hidden="true" className="hidden sm:inline text-[var(--lb-text-slate)]">
                        ·
                      </span>

                      <ModelingEligibilityBadge
                        jurisdiction={bill.jurisdiction}
                        label={bill.modeling_eligibility_label}
                        compact
                      />
                    </div>

                    {/* Calm Action Cluster */}
                    <div className="flex flex-wrap items-center gap-[8px] shrink-0">
                      <button
                        type="button"
                        onClick={() => onInspectBill(bill)}
                        data-testid="inspect-bill-btn"
                        className="inline-flex items-center gap-[6px] h-[33px] px-[13px] rounded-[8px] bg-[var(--lb-cobalt)] hover:bg-[var(--lb-cobalt-hover)] text-white text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lb-cobalt)]"
                      >
                        <span>Bill Briefing</span>
                      </button>

                      <Link
                        href={`/bills/${bill.dossier_bill_id}`}
                        className="inline-flex items-center gap-[5px] h-[33px] px-[12px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[12px] font-medium text-[var(--lb-text-primary)] hover:border-[var(--lb-cobalt-border)] hover:text-[var(--lb-cobalt-text)] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lb-cobalt)]"
                      >
                        <span>Full Dossier</span>
                        <svg
                          width={12}
                          height={12}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2}
                          aria-hidden="true"
                        >
                          <path d="M5 12h14" />
                          <path d="m13 6 6 6-6 6" />
                        </svg>
                      </Link>

                      <button
                        type="button"
                        onClick={() => onAddToWatchlist(bill)}
                        aria-label={`Add ${bill.title} to watchlist`}
                        title="Add to Watchlist"
                        className="inline-flex items-center justify-center h-[33px] w-[33px] rounded-[8px] border border-[var(--lb-border)] bg-transparent text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] hover:border-[var(--lb-border-strong)] hover:bg-[var(--lb-surface-elevated)] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lb-cobalt)]"
                      >
                        <svg
                          width={13.5}
                          height={13.5}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={1.9}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </article>
              </ScrollRevealBlock>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
