/**
 * components/bills/latest/LatestTableView.tsx
 * ===========================================
 * Task 1.20B-B — Clean Mercury Editorial Table View (Desktop) +
 * Stacked Compact Rows (Mobile) for Latest Legislative Developments.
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
  cleanSourceLabel,
  formatHouseLabel,
  formatLanguageLabel,
  formatMinistryLabel,
  getLatestAvailableUpdate,
  getPrimaryOfficialDate,
  resolveBillVerification,
} from "./LatestIndicators";

export interface LatestTableViewProps {
  items: LatestBillItem[];
  sourceMap?: SourceLookupMap;
  onInspectBill: (bill: LatestBillItem) => void;
  onAddToWatchlist: (bill: LatestBillItem) => void;
}

export function LatestTableView({
  items,
  sourceMap,
  onInspectBill,
  onAddToWatchlist,
}: LatestTableViewProps) {
  return (
    <div className="lb-view-swap lb-surface rounded-[12px] overflow-hidden">
      {/* Desktop Institutional Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[var(--lb-border)] bg-[var(--lb-surface-subtle)] text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--lb-text-muted)]">
              <th className="py-[12px] pl-[20px] pr-[12px] min-w-[300px]">
                Bill &amp; Scope
              </th>
              <th className="py-[12px] px-[12px] min-w-[155px]">Jurisdiction</th>
              <th className="py-[12px] px-[12px] min-w-[120px]">Status</th>
              <th className="py-[12px] px-[12px] min-w-[125px]">Official Date</th>
              <th className="py-[12px] px-[12px] min-w-[175px]">Source &amp; Verification</th>
              <th className="py-[12px] pl-[12px] pr-[20px] text-right min-w-[175px]">
                Details
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--lb-border-subtle)]">
            {items.map((bill, idx) => {
              const officialDate = getPrimaryOfficialDate(bill);
              const latestUpdate = getLatestAvailableUpdate(bill);
              const verification = resolveBillVerification(bill, sourceMap);
              const langLabel = formatLanguageLabel(bill.language);
              const houseLabel = formatHouseLabel(bill.house);
              const ministryLabel = formatMinistryLabel(bill.ministry);
              const sourceLabel = cleanSourceLabel(bill);

              return (
                <tr
                  key={bill.record_id}
                  style={{ "--lb-idx": Math.min(idx, 10) } as React.CSSProperties}
                  className="lb-table-row lb-stagger-item align-top"
                >
                  {/* Title & Scope */}
                  <td className="py-[15px] pl-[20px] pr-[12px]">
                    <div className="space-y-[5px]">
                      <button
                        type="button"
                        onClick={() => onInspectBill(bill)}
                        className="lb-display block text-left text-[14.5px] font-semibold leading-[1.35] text-[var(--lb-text-primary)] hover:text-[var(--lb-cobalt-text)] transition-colors cursor-pointer"
                      >
                        {bill.title}
                      </button>

                      <div className="flex flex-wrap items-center gap-x-[8px] gap-y-[3px] text-[12px] text-[var(--lb-text-muted)]">
                        <EditorialInstrumentTag bill={bill} compact />
                        {bill.bill_number && (
                          <span className="font-mono text-[var(--lb-text-secondary)] tabular-nums">
                            · {bill.bill_number}
                          </span>
                        )}
                        {ministryLabel && <span>· {ministryLabel}</span>}
                        {langLabel && <span>· {langLabel}</span>}
                        <ModelingEligibilityBadge
                          jurisdiction={bill.jurisdiction}
                          label={bill.modeling_eligibility_label}
                          compact
                        />
                      </div>
                    </div>
                  </td>

                  {/* Jurisdiction */}
                  <td className="py-[15px] px-[12px]">
                    <div className="space-y-[3px]">
                      <EditorialJurisdictionLabel
                        jurisdiction={bill.jurisdiction}
                        state={bill.state}
                      />
                      {houseLabel && (
                        <p className="text-[11.5px] text-[var(--lb-text-muted)]">
                          {houseLabel}
                        </p>
                      )}
                    </div>
                  </td>

                  {/* Legislative Status */}
                  <td className="py-[15px] px-[12px]">
                    <EditorialStatusLabel status={bill.legislative_status} />
                  </td>

                  {/* Official Legislative Date & Update */}
                  <td className="py-[15px] px-[12px] text-[12px]">
                    <div className="space-y-[3px]">
                      {officialDate ? (
                        <>
                          <p className="font-mono font-medium text-[var(--lb-text-primary)] tabular-nums whitespace-nowrap">
                            {officialDate.formatted}
                          </p>
                          <p className="text-[11px] text-[var(--lb-text-muted)]">
                            {officialDate.label}
                          </p>
                        </>
                      ) : (
                        <span className="text-[var(--lb-text-slate)]">Not published</span>
                      )}
                      <p
                        title={latestUpdate.tooltip}
                        className="text-[11px] text-[var(--lb-text-muted)] tabular-nums whitespace-nowrap"
                      >
                        {latestUpdate.label} {latestUpdate.formatted}
                      </p>
                    </div>
                  </td>

                  {/* Source & Verification */}
                  <td className="py-[15px] px-[12px] text-[12px]">
                    <div className="space-y-[4px] max-w-[205px]">
                      <PublicVerificationBadge
                        state={verification.state}
                        label={verification.label}
                        tooltip={verification.tooltip}
                        minimal
                      />
                      <p
                        className="text-[12px] text-[var(--lb-text-secondary)] truncate"
                        title={sourceLabel}
                      >
                        {sourceLabel}
                      </p>
                      {bill.source_url && (
                        <a
                          href={bill.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-[3px] text-[11.5px] font-medium text-[var(--lb-cobalt-text)] hover:underline whitespace-nowrap"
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
                  </td>

                  {/* Actions */}
                  <td className="py-[15px] pl-[12px] pr-[20px]">
                    <div className="flex items-center justify-end gap-[6px]">
                      <button
                        type="button"
                        onClick={() => onInspectBill(bill)}
                        className="inline-flex items-center h-[30px] px-[10px] rounded-[7px] bg-[var(--lb-cobalt)] hover:bg-[var(--lb-cobalt-hover)] text-white text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Briefing
                      </button>
                      <Link
                        href={`/bills/${bill.dossier_bill_id}`}
                        className="inline-flex items-center h-[30px] px-[10px] rounded-[7px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[11.5px] font-medium text-[var(--lb-text-primary)] hover:border-[var(--lb-cobalt-border)] hover:text-[var(--lb-cobalt-text)] transition-colors whitespace-nowrap"
                      >
                        Dossier
                      </Link>
                      <button
                        type="button"
                        onClick={() => onAddToWatchlist(bill)}
                        title="Add to Watchlist"
                        aria-label={`Add ${bill.title} to watchlist`}
                        className="inline-flex items-center justify-center h-[30px] w-[30px] rounded-[7px] border border-[var(--lb-border)] bg-transparent text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] hover:border-[var(--lb-border-strong)] transition-colors cursor-pointer"
                      >
                        <svg
                          width={13}
                          height={13}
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
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Adapted Stacked Rows (< md) */}
      <div className="md:hidden divide-y divide-[var(--lb-border-subtle)]">
        {items.map((bill) => {
          const officialDate = getPrimaryOfficialDate(bill);
          const verification = resolveBillVerification(bill, sourceMap);
          const sourceLabel = cleanSourceLabel(bill);

          return (
            <div key={bill.record_id} className="p-[16px] space-y-[10px]">
              <div className="flex flex-wrap items-center justify-between gap-[8px]">
                <EditorialJurisdictionLabel
                  jurisdiction={bill.jurisdiction}
                  state={bill.state}
                />
                <EditorialStatusLabel status={bill.legislative_status} />
              </div>

              <button
                type="button"
                onClick={() => onInspectBill(bill)}
                className="lb-display block text-left text-[15px] font-semibold leading-snug text-[var(--lb-text-primary)]"
              >
                {bill.title}
              </button>

              <div className="flex flex-wrap items-center gap-x-[12px] gap-y-[4px] text-[12px] text-[var(--lb-text-muted)]">
                <span>
                  {officialDate ? `${officialDate.label}: ` : "Date: "}
                  <strong className="font-mono text-[var(--lb-text-primary)] font-medium">
                    {officialDate ? officialDate.formatted : "Not published"}
                  </strong>
                </span>
                <PublicVerificationBadge
                  state={verification.state}
                  label={verification.label}
                  minimal
                />
                <span className="truncate">{sourceLabel}</span>
              </div>

              <div className="flex flex-wrap items-center gap-[8px] pt-[2px]">
                <button
                  type="button"
                  onClick={() => onInspectBill(bill)}
                  className="inline-flex items-center h-[32px] px-[12px] rounded-[7px] bg-[var(--lb-cobalt)] text-white text-[12px] font-medium"
                >
                  Bill Briefing
                </button>
                <Link
                  href={`/bills/${bill.dossier_bill_id}`}
                  className="inline-flex items-center h-[32px] px-[11px] rounded-[7px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[12px] font-medium text-[var(--lb-text-primary)]"
                >
                  Full Dossier
                </Link>
                <button
                  type="button"
                  onClick={() => onAddToWatchlist(bill)}
                  className="inline-flex items-center h-[32px] px-[10px] rounded-[7px] border border-[var(--lb-border)] text-[12px] font-medium text-[var(--lb-text-secondary)]"
                >
                  Watchlist
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
