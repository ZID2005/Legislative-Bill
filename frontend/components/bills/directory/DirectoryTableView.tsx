/**
 * components/bills/directory/DirectoryTableView.tsx
 * =================================================
 * Task 1.19 — Redesigned Bills Directory Table Presentation.
 *
 * Preserves all 6 core columns and deterministic sorting while eliminating
 * visual clutter, oversized multi-line badges, and unnecessary title truncation:
 *   1. Act / Enactment Title (with bill number/identifier & year metadata)
 *   2. Jurisdiction (Central vs State + State name)
 *   3. Status (restrained stage indicator)
 *   4. Exposures (right-aligned tabular numerals; muted 0)
 *   5. Modeling Tier (L1 / L2 with accessible tooltip & header info popover)
 *   6. Actions (polished View Dossier link)
 *
 * Adapts cleanly across Desktop (1920/1440/1280), Tablet (768), and Mobile (375)
 * with zero horizontal overflow.
 */

"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import type { BillSummaryItem } from "@/types/api";
import { cn, getCapabilityLevel } from "@/lib/utils";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "@/components/ui/Icons";
import {
  DirectoryDossierAction,
  DirectoryJurisdictionIndicator,
  DirectoryModelingTier,
  DirectorySecondaryMeta,
  DirectoryStatusPill,
  ModelingTierInfoPopover,
  formatBillStatus,
} from "./DirectoryIndicators";

export type TableSortColumn =
  | "title"
  | "jurisdiction"
  | "status"
  | "company_exposure_count"
  | "capability"
  | null;

export interface DirectoryTableViewProps {
  items: BillSummaryItem[];
  sortColumn: TableSortColumn;
  sortDirection: "asc" | "desc";
  onSortColumn: (col: Exclude<TableSortColumn, null>) => void;
  navigatingBillId: string | null;
  onNavigateBill: (billId: string) => void;
  isRefreshing: boolean;
}

export function DirectoryTableView({
  items,
  sortColumn,
  sortDirection,
  onSortColumn,
  navigatingBillId,
  onNavigateBill,
  isRefreshing,
}: DirectoryTableViewProps) {
  const sortedItems = useMemo(() => {
    if (!sortColumn) return items;

    return [...items].sort((a, b) => {
      let cmp = 0;
      switch (sortColumn) {
        case "title":
          cmp = a.title.localeCompare(b.title);
          break;
        case "jurisdiction": {
          const jA =
            a.jurisdiction?.toLowerCase() === "central"
              ? "0_Central"
              : `1_${a.state || "State"}`;
          const jB =
            b.jurisdiction?.toLowerCase() === "central"
              ? "0_Central"
              : `1_${b.state || "State"}`;
          cmp = jA.localeCompare(jB);
          break;
        }
        case "status":
          cmp = formatBillStatus(a.status).label.localeCompare(
            formatBillStatus(b.status).label
          );
          break;
        case "company_exposure_count":
          cmp =
            (a.company_exposure_count ?? 0) - (b.company_exposure_count ?? 0);
          break;
        case "capability": {
          const capA = getCapabilityLevel(
            a.jurisdiction,
            a.modeling_eligibility
          );
          const capB = getCapabilityLevel(
            b.jurisdiction,
            b.modeling_eligibility
          );
          cmp = capA - capB;
          break;
        }
      }
      if (cmp === 0) {
        cmp = a.title.localeCompare(b.title);
      }
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [items, sortColumn, sortDirection]);

  const getAriaSort = (
    col: Exclude<TableSortColumn, null>
  ): "ascending" | "descending" | "none" => {
    if (sortColumn !== col) return "none";
    return sortDirection === "asc" ? "ascending" : "descending";
  };

  const renderSortIcon = (col: Exclude<TableSortColumn, null>) => {
    if (sortColumn !== col) {
      return (
        <ArrowUpDownIcon
          size={12}
          className="text-[var(--bd-text-slate)] opacity-55 group-hover/th:opacity-100 transition-opacity"
        />
      );
    }
    return sortDirection === "asc" ? (
      <ArrowUpIcon size={12} className="text-[var(--bd-cobalt-text)]" />
    ) : (
      <ArrowDownIcon size={12} className="text-[var(--bd-cobalt-text)]" />
    );
  };

  return (
    <div
      className={cn(
        "bd-content-enter relative z-10 transition-opacity duration-200",
        isRefreshing && "opacity-70"
      )}
    >
      {/* Desktop & Tablet Institutional Table (md: 768px+) */}
      <div className="hidden md:block bd-surface rounded-[12px]">
        <table
          role="table"
          aria-label="Legislative enactments directory"
          className="w-full table-fixed border-collapse text-left"
        >
          <caption className="sr-only">
            Directory of Central Parliament and State Assembly legislative enactments
          </caption>
          <thead>
            <tr
              style={{
                backgroundColor: "var(--bd-surface-header)",
                borderBottomColor: "var(--bd-border)",
              }}
              className="sticky top-[12px] z-20 border-b text-[11.5px] font-semibold uppercase tracking-[0.065em] text-[var(--bd-text-secondary)]"
            >
              {/* 1. Act / Enactment Title */}
              <th
                scope="col"
                aria-sort={getAriaSort("title")}
                className="py-[12px] pl-[16px] lg:pl-[20px] pr-[10px] rounded-tl-[11px]"
              >
                <button
                  type="button"
                  onClick={() => onSortColumn("title")}
                  className="group/th inline-flex items-center gap-[6px] uppercase tracking-[0.07em] hover:text-[var(--bd-text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)] rounded-[4px]"
                >
                  <span>Act / Enactment Title</span>
                  {renderSortIcon("title")}
                </button>
              </th>

              {/* 2. Jurisdiction */}
              <th
                scope="col"
                aria-sort={getAriaSort("jurisdiction")}
                className="w-[126px] lg:w-[172px] py-[12px] px-[8px] lg:px-[12px]"
              >
                <button
                  type="button"
                  onClick={() => onSortColumn("jurisdiction")}
                  className="group/th inline-flex items-center gap-[5px] uppercase tracking-[0.07em] hover:text-[var(--bd-text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)] rounded-[4px]"
                >
                  <span>Jurisdiction</span>
                  {renderSortIcon("jurisdiction")}
                </button>
              </th>

              {/* 3. Status */}
              <th
                scope="col"
                aria-sort={getAriaSort("status")}
                className="w-[106px] lg:w-[168px] py-[12px] px-[8px] lg:px-[12px]"
              >
                <button
                  type="button"
                  onClick={() => onSortColumn("status")}
                  className="group/th inline-flex items-center gap-[5px] uppercase tracking-[0.065em] hover:text-[var(--bd-text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)] rounded-[4px]"
                >
                  <span>Status</span>
                  {renderSortIcon("status")}
                </button>
              </th>

              {/* 4. Exposures */}
              <th
                scope="col"
                aria-sort={getAriaSort("company_exposure_count")}
                className="w-[74px] lg:w-[104px] py-[12px] pl-[6px] pr-[12px] lg:px-[12px] text-right"
              >
                <button
                  type="button"
                  onClick={() => onSortColumn("company_exposure_count")}
                  className="group/th inline-flex items-center justify-end gap-[5px] uppercase tracking-[0.065em] hover:text-[var(--bd-text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)] rounded-[4px]"
                >
                  <span className="hidden lg:inline">Exposures</span>
                  <span className="lg:hidden">Exp.</span>
                  {renderSortIcon("company_exposure_count")}
                </button>
              </th>

              {/* 5. Modeling Tier + Info Popover */}
              <th
                scope="col"
                aria-sort={getAriaSort("capability")}
                className="w-[120px] lg:w-[172px] py-[12px] pl-[10px] pr-[8px] lg:px-[12px]"
              >
                <div className="inline-flex items-center gap-[5px]">
                  <button
                    type="button"
                    onClick={() => onSortColumn("capability")}
                    className="group/th inline-flex items-center gap-[5px] uppercase tracking-[0.07em] hover:text-[var(--bd-text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)] rounded-[4px]"
                  >
                    <span className="hidden lg:inline">Modeling Tier</span>
                    <span className="lg:hidden">Tier</span>
                    {renderSortIcon("capability")}
                  </button>
                  <ModelingTierInfoPopover align="right" />
                </div>
              </th>

              {/* 6. Actions */}
              <th
                scope="col"
                className="w-[126px] lg:w-[138px] py-[12px] pl-[8px] pr-[14px] lg:pr-[20px] text-right rounded-tr-[11px]"
              >
                <span>Actions</span>
              </th>
            </tr>
          </thead>

          <tbody>
            {sortedItems.map((bill, idx) => {
              const exposures = bill.company_exposure_count ?? 0;
              const isLast = idx === sortedItems.length - 1;
              const staggerIdx = Math.min(idx, 6);

              return (
                <tr
                  key={bill.bill_id}
                  style={
                    {
                      "--bd-idx": staggerIdx,
                      borderBottomColor: isLast
                        ? "transparent"
                        : "var(--bd-border-subtle)",
                    } as React.CSSProperties
                  }
                  className={cn(
                    "bd-table-row bd-item-stagger group/row",
                    !isLast && "border-b"
                  )}
                >
                  {/* 1. Title & Secondary Metadata */}
                  <td
                    className={cn(
                      "py-[14px] pl-[16px] lg:pl-[20px] pr-[12px] align-middle",
                      isLast && "rounded-bl-[11px]"
                    )}
                  >
                    <Link
                      href={`/bills/${bill.bill_id}`}
                      onClick={() => onNavigateBill(bill.bill_id)}
                      title={bill.title.length > 96 ? bill.title : undefined}
                      className="block text-[13.5px] lg:text-[14px] font-medium leading-[1.42] text-[var(--bd-text-primary)] group-hover/row:text-[var(--bd-cobalt-text)] transition-colors duration-180 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)] rounded-[4px]"
                    >
                      {bill.title}
                    </Link>

                    <DirectorySecondaryMeta
                      bill={bill}
                      showCategoryOnMobile={false}
                      className="mt-[5px]"
                    />
                  </td>

                  {/* 2. Jurisdiction */}
                  <td className="py-[14px] px-[8px] lg:px-[12px] align-middle">
                    <DirectoryJurisdictionIndicator
                      jurisdiction={bill.jurisdiction}
                      state={bill.state}
                      responsiveCompact
                    />
                  </td>

                  {/* 3. Status */}
                  <td className="py-[14px] px-[8px] lg:px-[12px] align-middle">
                    <DirectoryStatusPill
                      status={bill.status}
                      responsiveCompact
                    />
                  </td>

                  {/* 4. Exposures */}
                  <td className="py-[14px] pl-[6px] pr-[12px] lg:px-[12px] align-middle text-right">
                    {exposures > 0 ? (
                      <span
                        title={`${exposures} verified corporate exposure${
                          exposures === 1 ? "" : "s"
                        }`}
                        className="inline-flex items-center justify-end font-mono text-[13px] font-semibold tabular-nums text-[var(--bd-text-primary)]"
                      >
                        {new Intl.NumberFormat("en-IN").format(exposures)}
                      </span>
                    ) : (
                      <span
                        aria-label="0 corporate exposures"
                        className="inline-flex items-center justify-end font-mono text-[12.5px] tabular-nums text-[var(--bd-text-slate)] opacity-60"
                      >
                        0
                      </span>
                    )}
                  </td>

                  {/* 5. Modeling Tier */}
                  <td className="py-[14px] pl-[10px] pr-[8px] lg:px-[12px] align-middle">
                    <DirectoryModelingTier
                      jurisdiction={bill.jurisdiction}
                      modelingEligibility={bill.modeling_eligibility}
                      responsiveCompact
                      tooltipAlign="right"
                    />
                  </td>

                  {/* 6. Actions */}
                  <td
                    className={cn(
                      "py-[14px] pl-[8px] pr-[14px] lg:pr-[20px] align-middle text-right",
                      isLast && "rounded-br-[11px]"
                    )}
                  >
                    <DirectoryDossierAction
                      billId={bill.bill_id}
                      billTitle={bill.title}
                      isNavigating={navigatingBillId === bill.bill_id}
                      onNavigate={onNavigateBill}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Adapted Directory List (< 768px — Zero Horizontal Overflow) */}
      <div
        role="list"
        aria-label="Legislative enactments mobile list"
        className="md:hidden space-y-[12px]"
      >
        {sortedItems.map((bill, idx) => {
          const exposures = bill.company_exposure_count ?? 0;

          return (
            <div
              key={bill.bill_id}
              role="listitem"
              style={{ "--bd-idx": Math.min(idx, 6) } as React.CSSProperties}
              className="bd-card bd-card-enter rounded-[12px] p-[16px] space-y-[10px]"
            >
              <div className="flex items-center justify-between gap-[8px] flex-wrap">
                <DirectoryJurisdictionIndicator
                  jurisdiction={bill.jurisdiction}
                  state={bill.state}
                />
                <DirectoryStatusPill status={bill.status} />
              </div>

              <div>
                <Link
                  href={`/bills/${bill.bill_id}`}
                  onClick={() => onNavigateBill(bill.bill_id)}
                  className="block text-[14.5px] font-semibold leading-[1.4] text-[var(--bd-text-primary)] hover:text-[var(--bd-cobalt-text)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)] rounded-[4px]"
                >
                  {bill.title}
                </Link>

                <DirectorySecondaryMeta bill={bill} className="mt-[6px]" />
              </div>

              <div className="flex items-center justify-between gap-[8px] pt-[8px] border-t border-[var(--bd-border-subtle)]">
                <DirectoryModelingTier
                  jurisdiction={bill.jurisdiction}
                  modelingEligibility={bill.modeling_eligibility}
                  tooltipAlign="left"
                />
                {exposures > 0 ? (
                  <span className="font-mono text-[12px] font-medium tabular-nums text-[var(--bd-text-secondary)]">
                    {exposures} {exposures === 1 ? "Exposure" : "Exposures"}
                  </span>
                ) : (
                  <span className="font-mono text-[11.5px] tabular-nums text-[var(--bd-text-slate)]">
                    0 Exposures
                  </span>
                )}
              </div>

              <DirectoryDossierAction
                billId={bill.bill_id}
                billTitle={bill.title}
                isNavigating={navigatingBillId === bill.bill_id}
                onNavigate={onNavigateBill}
                fullWidth
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
