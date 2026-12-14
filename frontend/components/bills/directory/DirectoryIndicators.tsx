/**
 * components/bills/directory/DirectoryIndicators.tsx
 * ==================================================
 * Task 1.19 — Restrained, Dual-Theme Semantic Indicators & Actions
 * for the Seance Bills Directory (/bills).
 *
 * Uses CSS custom properties (--bd-*) exclusively so Dark (Mercury)
 * and Light (Seance Daytime) themes adapt automatically without
 * component-level theme branching.
 */

"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import type { BillSummaryItem } from "@/types/api";
import { cn, getCapabilityLevel, type CapabilityLevel } from "@/lib/utils";
import { CloseIcon, InfoIcon, SpinnerIcon } from "@/components/ui/Icons";

// ---------------------------------------------------------------------------
// 1. Legislative Status Formatting & Restrained Indicator
// ---------------------------------------------------------------------------

export type StatusTone = "passed" | "intro" | "pending" | "muted";

export interface FormattedBillStatus {
  label: string;
  shortLabel: string;
  tone: StatusTone;
}

export function formatBillStatus(status?: string | null): FormattedBillStatus {
  if (!status) {
    return { label: "Recorded", shortLabel: "Recorded", tone: "muted" };
  }

  const normalized = status.toLowerCase().replace(/[\s-]+/g, "_").trim();

  switch (normalized) {
    case "passed_both":
      return {
        label: "Passed Both Houses",
        shortLabel: "Passed",
        tone: "passed",
      };
    case "passed":
      return { label: "Passed", shortLabel: "Passed", tone: "passed" };
    case "passed_lok_sabha":
      return {
        label: "Passed Lok Sabha",
        shortLabel: "Passed LS",
        tone: "passed",
      };
    case "passed_rajya_sabha":
      return {
        label: "Passed Rajya Sabha",
        shortLabel: "Passed RS",
        tone: "passed",
      };
    case "assented":
      return { label: "Assented", shortLabel: "Assented", tone: "passed" };
    case "enacted":
      return { label: "Enacted", shortLabel: "Enacted", tone: "passed" };
    case "active":
      return { label: "Active", shortLabel: "Active", tone: "passed" };
    case "introduced":
      return { label: "Introduced", shortLabel: "Introduced", tone: "intro" };
    case "in_committee":
    case "referred_committee":
      return {
        label: "In Committee",
        shortLabel: "Committee",
        tone: "pending",
      };
    case "pending":
    case "under_review":
      return { label: "Pending", shortLabel: "Pending", tone: "pending" };
    case "tabled":
      return { label: "Tabled", shortLabel: "Tabled", tone: "pending" };
    case "draft":
      return { label: "Draft", shortLabel: "Draft", tone: "muted" };
    case "lapsed":
      return { label: "Lapsed", shortLabel: "Lapsed", tone: "muted" };
    case "withdrawn":
      return { label: "Withdrawn", shortLabel: "Withdrawn", tone: "muted" };
    default: {
      const human = status
        .replace(/_/g, " ")
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
      return { label: human, shortLabel: human, tone: "muted" };
    }
  }
}

const STATUS_TONE_STYLES: Record<
  StatusTone,
  { pill: React.CSSProperties; dot: React.CSSProperties }
> = {
  passed: {
    pill: {
      backgroundColor: "var(--bd-status-passed-bg)",
      borderColor: "var(--bd-status-passed-border)",
      color: "var(--bd-status-passed-text)",
    },
    dot: { backgroundColor: "var(--bd-status-passed-dot)" },
  },
  intro: {
    pill: {
      backgroundColor: "var(--bd-status-intro-bg)",
      borderColor: "var(--bd-status-intro-border)",
      color: "var(--bd-status-intro-text)",
    },
    dot: { backgroundColor: "var(--bd-status-intro-dot)" },
  },
  pending: {
    pill: {
      backgroundColor: "var(--bd-status-pending-bg)",
      borderColor: "var(--bd-status-pending-border)",
      color: "var(--bd-status-pending-text)",
    },
    dot: { backgroundColor: "var(--bd-status-pending-dot)" },
  },
  muted: {
    pill: {
      backgroundColor: "var(--bd-status-muted-bg)",
      borderColor: "var(--bd-status-muted-border)",
      color: "var(--bd-status-muted-text)",
    },
    dot: { backgroundColor: "var(--bd-status-muted-dot)" },
  },
};

export function DirectoryStatusPill({
  status,
  responsiveCompact = false,
  className,
}: {
  status: string;
  responsiveCompact?: boolean;
  className?: string;
}) {
  const formatted = formatBillStatus(status);
  const styles = STATUS_TONE_STYLES[formatted.tone];

  return (
    <span
      style={styles.pill}
      title={`Legislative Stage: ${formatted.label}`}
      className={cn(
        "inline-flex items-center gap-[6px] h-[25px] px-[8.5px] rounded-[6px] border text-[12px] font-medium leading-none whitespace-nowrap select-none",
        className
      )}
    >
      <span
        aria-hidden="true"
        style={styles.dot}
        className="inline-block h-[6px] w-[6px] rounded-full shrink-0"
      />
      {responsiveCompact && formatted.shortLabel !== formatted.label ? (
        <>
          <span className="hidden lg:inline">{formatted.label}</span>
          <span className="lg:hidden">{formatted.shortLabel}</span>
        </>
      ) : (
        <span>{formatted.label}</span>
      )}
    </span>
  );
}

// ---------------------------------------------------------------------------
// 2. Jurisdiction Indicator (Central vs State + State Name)
// ---------------------------------------------------------------------------

export function DirectoryJurisdictionIndicator({
  jurisdiction,
  state,
  responsiveCompact = false,
  className,
}: {
  jurisdiction: string;
  state?: string | null;
  responsiveCompact?: boolean;
  className?: string;
}) {
  const isCentral = jurisdiction?.toLowerCase() === "central";

  if (isCentral) {
    return (
      <div
        aria-label="Jurisdiction: Central Parliament"
        className={cn("inline-flex items-center gap-[7px]", className)}
      >
        <span
          style={{
            backgroundColor: "var(--bd-central-bg)",
            borderColor: "var(--bd-central-border)",
            color: "var(--bd-central-text)",
          }}
          className="inline-flex items-center gap-[5.5px] h-[24px] px-[8.5px] rounded-[6px] border text-[11.5px] font-semibold tracking-[0.01em] whitespace-nowrap"
        >
          <span
            aria-hidden="true"
            style={{ backgroundColor: "var(--bd-central-dot)" }}
            className="inline-block h-[6px] w-[6px] rounded-[2px] shrink-0"
          />
          {responsiveCompact ? (
            <>
              <span className="hidden lg:inline">Central Parliament</span>
              <span className="lg:hidden">Central</span>
            </>
          ) : (
            <span>Central Parliament</span>
          )}
        </span>
      </div>
    );
  }

  const stateLabel = state?.trim() || "State Assembly";

  return (
    <div
      aria-label={`Jurisdiction: State Assembly (${stateLabel})`}
      className={cn("inline-flex flex-wrap items-center gap-[6px]", className)}
    >
      <span
        style={{
          backgroundColor: "var(--bd-state-bg)",
          borderColor: "var(--bd-state-border)",
          color: "var(--bd-state-text)",
        }}
        className="inline-flex items-center gap-[5px] h-[23px] px-[7.5px] rounded-[5px] border text-[11px] font-semibold uppercase tracking-[0.04em] whitespace-nowrap"
      >
        <span
          aria-hidden="true"
          style={{ backgroundColor: "var(--bd-state-dot)" }}
          className="inline-block h-[5.5px] w-[5.5px] rounded-full shrink-0"
        />
        <span>State</span>
      </span>
      <span className="text-[13px] font-medium text-[var(--bd-text-primary)] leading-tight whitespace-nowrap">
        {stateLabel}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Secondary Metadata Formatter & High-Legibility Renderer
// ---------------------------------------------------------------------------

export function formatBillMetadata(bill: BillSummaryItem): {
  reference: string;
  isSlugFallback: boolean;
  year: string | null;
  domain: string | null;
} {
  const hasBillNumber = Boolean(bill.bill_number && bill.bill_number.trim());
  const reference = hasBillNumber ? bill.bill_number!.trim() : bill.bill_id;
  const year = bill.year ? String(bill.year) : null;
  const rawDomain = bill.policy_domain?.trim() || "";
  const isGenericDomain =
    !rawDomain ||
    rawDomain.toLowerCase() === "other / unclassified" ||
    rawDomain.toLowerCase() === "unclassified" ||
    rawDomain.toLowerCase() === "unknown";
  const domain = isGenericDomain ? null : rawDomain;

  return {
    reference,
    isSlugFallback: !hasBillNumber,
    year,
    domain,
  };
}

export function DirectorySecondaryMeta({
  bill,
  showCategoryOnMobile = true,
  className,
}: {
  bill: BillSummaryItem;
  showCategoryOnMobile?: boolean;
  className?: string;
}) {
  const meta = formatBillMetadata(bill);

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-[8px] gap-y-[4px] text-[12px] sm:text-[12.5px] leading-[1.4]",
        className
      )}
    >
      <span
        style={{ color: "var(--bd-meta-text)" }}
        className="font-mono font-medium tracking-[-0.005em] tabular-nums"
      >
        {meta.reference}
      </span>

      {meta.year && (
        <>
          <span aria-hidden="true" className="text-[var(--bd-text-slate)]">
            ·
          </span>
          <span
            style={{ color: "var(--bd-meta-text)" }}
            className="font-mono font-medium tabular-nums"
          >
            {meta.year}
          </span>
        </>
      )}

      {meta.domain && (
        <span
          style={{
            backgroundColor: "var(--bd-category-bg)",
            borderColor: "var(--bd-category-border)",
            color: "var(--bd-category-text)",
          }}
          className={cn(
            "items-center h-[21px] px-[7.5px] rounded-[5px] border text-[11.5px] font-medium leading-none truncate max-w-[230px]",
            showCategoryOnMobile ? "inline-flex" : "hidden lg:inline-flex"
          )}
        >
          {meta.domain}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Modeling Tier Indicator + Accessible Tooltip & Header Info Popover
// ---------------------------------------------------------------------------

const TIER_DETAILS: Record<
  CapabilityLevel,
  {
    code: string;
    label: string;
    compactLabel: string;
    heading: string;
    description: string;
  }
> = {
  1: {
    code: "L1",
    label: "Market Modelled",
    compactLabel: "Modelled",
    heading: "Level 1 · Market Modelled Legislation",
    description:
      "Eligible Central Parliamentary enactment evaluated across quantitative event-study horizons and listed corporate exposures.",
  },
  2: {
    code: "L2",
    label: "Statutory Intel",
    compactLabel: "Statutory",
    heading: "Level 2 · Statutory Intelligence Only",
    description:
      "Covered for full statutory provisions, sector mechanisms, and corporate exposures. Quantitative stock predictions remain strictly 0.",
  },
  3: {
    code: "L3",
    label: "Planned Scope",
    compactLabel: "Planned",
    heading: "Level 3 · Planned Coverage",
    description: "Scheduled roadmap jurisdiction not yet ingested into the active index.",
  },
};

export function DirectoryModelingTier({
  jurisdiction,
  modelingEligibility,
  responsiveCompact = false,
  tooltipAlign = "right",
  className,
}: {
  jurisdiction: string;
  modelingEligibility?: string | null;
  responsiveCompact?: boolean;
  tooltipAlign?: "left" | "right";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();
  const level = getCapabilityLevel(jurisdiction, modelingEligibility);
  const meta = TIER_DETAILS[level];
  const isL1 = level === 1;

  return (
    <div className={cn("relative inline-flex items-center", className)}>
      <button
        type="button"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
        aria-describedby={open ? tooltipId : undefined}
        aria-label={`Modeling tier ${meta.code}: ${meta.label}. ${meta.description}`}
        style={{
          backgroundColor: isL1 ? "var(--bd-l1-bg)" : "var(--bd-l2-bg)",
          borderColor: isL1 ? "var(--bd-l1-border)" : "var(--bd-l2-border)",
          color: isL1 ? "var(--bd-l1-text)" : "var(--bd-l2-text)",
        }}
        className="inline-flex items-center gap-[6px] h-[26px] pl-[5.5px] pr-[9.5px] rounded-[6px] border text-[12px] font-medium leading-none whitespace-nowrap cursor-help transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]"
      >
        <span
          style={{
            backgroundColor: isL1 ? "var(--bd-l1-key-bg)" : "var(--bd-l2-key-bg)",
          }}
          className="inline-flex items-center justify-center h-[18px] px-[5.5px] rounded-[4px] font-mono text-[11px] font-bold tracking-[0.02em]"
        >
          {meta.code}
        </span>
        {responsiveCompact ? (
          <>
            <span className="hidden lg:inline">{meta.label}</span>
            <span className="lg:hidden">{meta.compactLabel}</span>
          </>
        ) : (
          <span>{meta.label}</span>
        )}
      </button>

      {open && (
        <div
          id={tooltipId}
          role="tooltip"
          className={cn(
            "bd-popover bd-popover-enter pointer-events-none absolute bottom-full mb-[8px] z-40 w-[256px] rounded-[10px] p-[12px] text-left whitespace-normal",
            tooltipAlign === "right" ? "right-0" : "left-0"
          )}
        >
          <p className="text-[12px] font-semibold text-[var(--bd-text-primary)] leading-snug">
            {meta.heading}
          </p>
          <p className="mt-[4px] text-[11.5px] text-[var(--bd-text-secondary)] leading-relaxed">
            {meta.description}
          </p>
        </div>
      )}
    </div>
  );
}

export function ModelingTierInfoPopover({
  align = "right",
}: {
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const dialogId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-expanded={open}
        aria-controls={dialogId}
        aria-label="Explain L1 and L2 modeling tier classifications"
        title="Explain L1 and L2 modeling tier classifications"
        className="inline-flex h-[20px] w-[20px] items-center justify-center rounded-full text-[var(--bd-text-muted)] hover:text-[var(--bd-text-primary)] hover:bg-[var(--bd-surface-elevated)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]"
      >
        <InfoIcon size={13} />
      </button>

      {open && (
        <div
          id={dialogId}
          role="dialog"
          aria-label="Modeling tier classifications"
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "bd-popover bd-popover-enter absolute top-full mt-[8px] z-50 w-[300px] rounded-[12px] p-[16px] text-left font-normal normal-case tracking-normal",
            align === "right" ? "right-0" : "left-0"
          )}
        >
          <div className="flex items-center justify-between gap-[8px] pb-[10px] border-b border-[var(--bd-border-subtle)]">
            <span className="text-[12.5px] font-semibold text-[var(--bd-text-primary)]">
              Analytical Modeling Tiers
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close modeling tier explanation"
              className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[6px] text-[var(--bd-text-muted)] hover:text-[var(--bd-text-primary)] hover:bg-[var(--bd-surface-elevated)] transition-colors cursor-pointer"
            >
              <CloseIcon size={12} />
            </button>
          </div>

          <div className="mt-[12px] space-y-[10px]">
            <div className="rounded-[8px] border border-[var(--bd-border-subtle)] bg-[var(--bd-surface-elevated)]/45 p-[10px]">
              <div className="flex items-center gap-[6px]">
                <span
                  style={{
                    backgroundColor: "var(--bd-l1-key-bg)",
                    color: "var(--bd-l1-text)",
                  }}
                  className="inline-flex items-center px-[6px] py-[2px] rounded-[4px] font-mono text-[10.5px] font-bold"
                >
                  L1
                </span>
                <span className="text-[12px] font-semibold text-[var(--bd-text-primary)]">
                  Market Modelled
                </span>
              </div>
              <p className="mt-[4px] text-[11.5px] text-[var(--bd-text-secondary)] leading-relaxed">
                Eligible Central Parliamentary enactments evaluated in frozen event-study models across 47 listed securities.
              </p>
            </div>

            <div className="rounded-[8px] border border-[var(--bd-border-subtle)] bg-[var(--bd-surface-elevated)]/45 p-[10px]">
              <div className="flex items-center gap-[6px]">
                <span
                  style={{
                    backgroundColor: "var(--bd-l2-key-bg)",
                    color: "var(--bd-l2-text)",
                  }}
                  className="inline-flex items-center px-[6px] py-[2px] rounded-[4px] font-mono text-[10.5px] font-bold"
                >
                  L2
                </span>
                <span className="text-[12px] font-semibold text-[var(--bd-text-primary)]">
                  Statutory Intelligence
                </span>
              </div>
              <p className="mt-[4px] text-[11.5px] text-[var(--bd-text-secondary)] leading-relaxed">
                State Assembly bills and non-modelled Central records. Full legal dossier and exposure mapping available; stock predictions remain strictly 0.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Polished "View Dossier" Action Link
// ---------------------------------------------------------------------------

export function DirectoryDossierAction({
  billId,
  billTitle,
  isNavigating = false,
  onNavigate,
  fullWidth = false,
  className,
}: {
  billId: string;
  billTitle: string;
  isNavigating?: boolean;
  onNavigate?: (billId: string) => void;
  fullWidth?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={`/bills/${billId}`}
      onClick={() => onNavigate?.(billId)}
      aria-label={`View Dossier for ${billTitle}`}
      className={cn(
        "group/dossier inline-flex items-center justify-center gap-[6px] rounded-[8px] border font-medium whitespace-nowrap transition-all duration-200",
        "bg-[var(--bd-surface-elevated)] border-[var(--bd-border)] text-[var(--bd-text-primary)]",
        "hover:border-[var(--bd-cobalt-border)] hover:bg-[var(--bd-cobalt-soft)] hover:text-[var(--bd-cobalt-text)]",
        "active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]",
        fullWidth
          ? "w-full h-[38px] px-[14px] text-[12.5px]"
          : "h-[32px] px-[11px] text-[12px]",
        className
      )}
    >
      <span>View Dossier</span>
      {isNavigating ? (
        <SpinnerIcon size={12} className="text-[var(--bd-cobalt-text)]" />
      ) : (
        <svg
          width={13}
          height={13}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="text-[var(--bd-text-muted)] group-hover/dossier:text-[var(--bd-cobalt-text)] group-hover/dossier:translate-x-[2px] transition-all duration-200"
        >
          <path d="M5 12h14" />
          <path d="m13 6 6 6-6 6" />
        </svg>
      )}
    </Link>
  );
}
