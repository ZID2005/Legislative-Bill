/**
 * components/bills/directory/DirectoryCardsView.tsx
 * =================================================
 * Task 1.19 — Redesigned Legislative Cards Presentation.
 *
 * Responsive layout:
 *   - 3 columns on desktop (xl: 1280px+)
 *   - 2 columns on medium/tablet screens (md: 768px+)
 *   - 1 column on mobile (< 768px)
 *
 * Each card displays:
 *   - Jurisdiction (Central vs State + State name) & current status
 *   - Full bill title (no cramped truncation)
 *   - Bill number / canonical identifier & year
 *   - Concise summary excerpt when available
 *   - Modeling eligibility (L1 / L2 with accessible tooltip)
 *   - Exposure count when available (never implies exposure when 0)
 *   - Polished View Dossier action
 */

"use client";

import React from "react";
import Link from "next/link";
import type { BillSummaryItem } from "@/types/api";
import { cn } from "@/lib/utils";
import {
  DirectoryDossierAction,
  DirectoryJurisdictionIndicator,
  DirectoryModelingTier,
  DirectorySecondaryMeta,
  DirectoryStatusPill,
} from "./DirectoryIndicators";

export interface DirectoryCardsViewProps {
  items: BillSummaryItem[];
  navigatingBillId: string | null;
  onNavigateBill: (billId: string) => void;
  isRefreshing: boolean;
}

export function DirectoryCardsView({
  items,
  navigatingBillId,
  onNavigateBill,
  isRefreshing,
}: DirectoryCardsViewProps) {
  return (
    <div
      role="list"
      aria-label="Legislative enactments card grid"
      className={cn(
        "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-[16px] transition-opacity duration-200",
        isRefreshing && "opacity-70"
      )}
    >
      {items.map((bill, idx) => {
        const exposures = bill.company_exposure_count ?? 0;
        const staggerIdx = Math.min(idx, 6);

        return (
          <article
            key={bill.bill_id}
            role="listitem"
            style={{ "--bd-idx": staggerIdx } as React.CSSProperties}
            className="bd-card bd-card-enter group/card relative flex flex-col rounded-[12px] p-[18px] sm:p-[20px]"
          >
            {/* Top Row: Jurisdiction + Legislative Stage */}
            <div className="flex items-center justify-between gap-[8px] flex-wrap mb-[12px]">
              <DirectoryJurisdictionIndicator
                jurisdiction={bill.jurisdiction}
                state={bill.state}
              />
              <DirectoryStatusPill status={bill.status} />
            </div>

            {/* Full Legislative Title */}
            <h2 className="text-[15px] sm:text-[15.5px] font-semibold leading-[1.4] tracking-[-0.01em] text-[var(--bd-text-primary)]">
              <Link
                href={`/bills/${bill.bill_id}`}
                onClick={() => onNavigateBill(bill.bill_id)}
                className="hover:text-[var(--bd-cobalt-text)] transition-colors duration-180 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)] rounded-[4px]"
              >
                {bill.title}
              </Link>
            </h2>

            {/* Bill Number / Identifier, Year & Category Label */}
            <DirectorySecondaryMeta bill={bill} className="mt-[7px]" />

            {/* Concise Statutory Summary Excerpt */}
            {bill.summary && (
              <p className="mt-[10px] text-[12.5px] leading-[1.55] text-[var(--bd-text-secondary)] line-clamp-2">
                {bill.summary}
              </p>
            )}

            {/* Footer: Modeling Eligibility, Exposure Count (when > 0), and View Dossier */}
            <div className="mt-auto pt-[14px] mt-[14px] border-t border-[var(--bd-border-subtle)] flex items-center justify-between gap-[10px] flex-wrap">
              <div className="flex items-center gap-[8px] flex-wrap">
                <DirectoryModelingTier
                  jurisdiction={bill.jurisdiction}
                  modelingEligibility={bill.modeling_eligibility}
                  tooltipAlign="left"
                />

                {exposures > 0 && (
                  <span
                    title={`${exposures} verified corporate exposure${
                      exposures === 1 ? "" : "s"
                    }`}
                    style={{
                      backgroundColor: "var(--bd-surface-elevated)",
                      borderColor: "var(--bd-border)",
                      color: "var(--bd-text-secondary)",
                    }}
                    className="inline-flex items-center h-[25px] px-[8px] rounded-[6px] border font-mono text-[11.5px] font-medium tabular-nums whitespace-nowrap"
                  >
                    {new Intl.NumberFormat("en-IN").format(exposures)}{" "}
                    {exposures === 1 ? "Exposure" : "Exposures"}
                  </span>
                )}
              </div>

              <DirectoryDossierAction
                billId={bill.bill_id}
                billTitle={bill.title}
                isNavigating={navigatingBillId === bill.bill_id}
                onNavigate={onNavigateBill}
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}
