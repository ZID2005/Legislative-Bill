/**
 * components/bills/directory/DirectoryHeader.tsx
 * ==============================================
 * Task 1.19 — Polished Editorial Bills Directory Header.
 *
 * Implements:
 * - Eyebrow: LEGISLATIVE INTELLIGENCE
 * - Strong editorial heading: Bills Directory
 * - Clear supporting description
 * - Authoritative record count distinguishing filtered results from total indexed records
 * - Zero decorative epistemic/status badge clutter
 */

"use client";

import React from "react";

export interface DirectoryHeaderProps {
  totalIndexed: number | null;
  filteredTotal: number | null;
  isFiltered: boolean;
  loading: boolean;
}

export function DirectoryHeader({
  totalIndexed,
  filteredTotal,
  isFiltered,
  loading,
}: DirectoryHeaderProps) {
  const fmt = (n: number) => new Intl.NumberFormat("en-IN").format(n);

  const primaryCount = isFiltered ? filteredTotal : (totalIndexed ?? filteredTotal);

  return (
    <header className="bd-header-enter pb-[22px] border-b border-[var(--bd-border-subtle)]">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-[16px]">
        {/* Editorial Title & Supporting Copy */}
        <div className="max-w-[680px]">
          <div className="inline-flex items-center gap-[8px] mb-[10px]">
            <span
              aria-hidden="true"
              className="inline-block h-[12px] w-[2px] rounded-full bg-[var(--bd-cobalt)]"
            />
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--bd-cobalt-text)]">
              LEGISLATIVE INTELLIGENCE
            </span>
          </div>

          <h1 className="text-[28px] sm:text-[32px] lg:text-[34px] font-semibold tracking-[-0.025em] leading-[1.15] text-[var(--bd-text-primary)]">
            Bills Directory
          </h1>

          <p className="mt-[8px] text-[14px] sm:text-[15px] leading-[1.55] text-[var(--bd-text-secondary)]">
            Explore Central Parliamentary legislation and State Assembly enactments through one searchable legislative index.
          </p>
        </div>

        {/* Authoritative Record Count Readout */}
        <div
          aria-live="polite"
          className="flex items-center lg:items-end lg:flex-col justify-between sm:justify-start gap-[8px] lg:gap-[2px] pt-[8px] lg:pt-0 border-t lg:border-t-0 border-[var(--bd-border-subtle)] shrink-0"
        >
          {primaryCount !== null ? (
            <>
              <div className="flex items-baseline gap-[8px]">
                <span
                  data-testid="directory-primary-count"
                  className="font-mono text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] tabular-nums leading-none text-[var(--bd-text-primary)]"
                >
                  {fmt(primaryCount)}
                </span>
                <span className="text-[12.5px] font-medium text-[var(--bd-text-secondary)]">
                  {isFiltered
                    ? primaryCount === 1
                      ? "Matching Enactment"
                      : "Matching Enactments"
                    : "Indexed Enactments"}
                </span>
              </div>

              <span
                data-testid="directory-secondary-count"
                className="text-[11.5px] font-mono tabular-nums text-[var(--bd-text-muted)]"
              >
                {isFiltered && totalIndexed !== null
                  ? `Showing filtered view of ${fmt(totalIndexed)} total indexed records`
                  : "Central Parliament & 4 State Assemblies"}
              </span>
            </>
          ) : loading ? (
            <div className="h-[40px] w-[180px] rounded-[8px] bg-[var(--bd-surface)] animate-pulse" />
          ) : null}
        </div>
      </div>
    </header>
  );
}
