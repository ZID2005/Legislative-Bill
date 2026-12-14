/**
 * components/bills/latest/LatestIndicators.tsx
 * ============================================
 * Task 1.20B-B — Restrained Mercury Dual-Theme Indicators, Plain-Language
 * Progressive Source Transparency Helpers, and Date Separation Utilities.
 *
 * Design & Data-Integrity Principles:
 *   - Strictly separates official legislative dates (Introduction, Publication,
 *     Passage, Assent, Gazette) from Seance tracking timestamps.
 *   - Translates source telemetry into honest plain-language verification states
 *     (Verified, Partially Verified, Delayed, Degraded, Unavailable) for ordinary
 *     users without leaking TLS, SPA, or queue jargon.
 *   - Minimal chrome: crisp semantic dots and clean typography instead of noisy
 *     bordered badge stacks.
 */

"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type {
  LatestBillItem,
  LatestBillsSourceHealth,
  OperationalSourceStatus,
  PublicVerificationState,
  SourceHealthSummaryItem,
  SourceLookupMap,
} from "./types";

// ---------------------------------------------------------------------------
// 1. Date & Timestamp Formatters (Never Fabricates Missing Dates)
// ---------------------------------------------------------------------------

export function formatCalendarDate(iso?: string | null): string | null {
  if (!iso) return null;
  try {
    const clean = iso.length === 10 ? `${iso}T00:00:00Z` : iso;
    const d = new Date(clean);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return iso;
  }
}

export function formatTimestampIST(iso?: string | null): string {
  if (!iso) return "Not recorded";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return (
      d.toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      }) + " IST"
    );
  } catch {
    return iso;
  }
}

export function formatShortTimestampIST(iso?: string | null): string {
  if (!iso) return "Not yet verified";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return (
      d.toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      }) + " IST"
    );
  } catch {
    return iso;
  }
}

export function formatRelativeAge(iso?: string | null): string {
  if (!iso) return "Not recorded";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const diffMs = Date.now() - d.getTime();
    if (diffMs < 0) return formatCalendarDate(iso) || iso;
    const mins = Math.floor(diffMs / 60000);
    if (mins < 2) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 14) return `${days}d ago`;
    return formatCalendarDate(iso) || iso;
  } catch {
    return iso;
  }
}

export function getPrimaryOfficialDate(bill: LatestBillItem): {
  label: string;
  iso: string;
  formatted: string;
} | null {
  if (bill.introduction_date) {
    const formatted = formatCalendarDate(bill.introduction_date);
    if (formatted) return { label: "Introduced", iso: bill.introduction_date, formatted };
  }
  if (bill.publication_date) {
    const formatted = formatCalendarDate(bill.publication_date);
    if (formatted) return { label: "Published", iso: bill.publication_date, formatted };
  }
  if (bill.gazette_date) {
    const formatted = formatCalendarDate(bill.gazette_date);
    if (formatted) return { label: "Gazetted", iso: bill.gazette_date, formatted };
  }
  if (bill.passage_date) {
    const formatted = formatCalendarDate(bill.passage_date);
    if (formatted) return { label: "Passed", iso: bill.passage_date, formatted };
  }
  if (bill.assent_date) {
    const formatted = formatCalendarDate(bill.assent_date);
    if (formatted) return { label: "Assented", iso: bill.assent_date, formatted };
  }
  return null;
}

export function getLatestAvailableUpdate(bill: LatestBillItem): {
  label: string;
  formatted: string;
  tooltip: string;
} {
  // Prefer the latest official legislative progression if newer than introduction
  if (bill.gazette_date) {
    const f = formatCalendarDate(bill.gazette_date);
    if (f) {
      return {
        label: "Gazetted",
        formatted: f,
        tooltip: `Official Gazette notification on ${f}`,
      };
    }
  }
  if (bill.assent_date) {
    const f = formatCalendarDate(bill.assent_date);
    if (f) {
      return {
        label: "Assented",
        formatted: f,
        tooltip: `Official Presidential/Gubernatorial assent on ${f}`,
      };
    }
  }
  if (bill.passage_date && bill.passage_date !== bill.introduction_date) {
    const f = formatCalendarDate(bill.passage_date);
    if (f) {
      return {
        label: "Passed",
        formatted: f,
        tooltip: `Passed by legislature on ${f}`,
      };
    }
  }
  if (bill.last_updated_at && bill.discovered_at && bill.last_updated_at !== bill.discovered_at) {
    return {
      label: "Updated",
      formatted: formatCalendarDate(bill.last_updated_at) || formatRelativeAge(bill.last_updated_at),
      tooltip: `Last substantive update recorded: ${formatTimestampIST(bill.last_updated_at)}`,
    };
  }
  return {
    label: "Tracked",
    formatted: formatCalendarDate(bill.discovered_at) || formatRelativeAge(bill.discovered_at),
    tooltip: `First tracked by Seance: ${formatTimestampIST(bill.discovered_at)}`,
  };
}

export function formatLanguageLabel(code?: string | null): string | null {
  if (!code || code.toLowerCase() === "en") return null;
  switch (code.toLowerCase()) {
    case "kn":
      return "Kannada";
    case "ml":
      return "Malayalam";
    case "te":
      return "Telugu";
    case "hi":
      return "Hindi";
    default:
      return code.toUpperCase();
  }
}

export function formatHouseLabel(house?: string | null): string | null {
  if (!house) return null;
  const trimmed = house.trim();
  if (!trimmed) return null;
  const norm = trimmed.toLowerCase().replace(/[\s-]+/g, "_");
  if (norm === "vidhan_sabha") return "Legislative Assembly";
  if (norm === "vidhan_parishad") return "Legislative Council";
  if (norm === "lok_sabha") return "Lok Sabha";
  if (norm === "rajya_sabha") return "Rajya Sabha";
  return trimmed;
}

export function formatMinistryLabel(ministry?: string | null): string | null {
  if (!ministry) return null;
  const trimmed = ministry.trim().replace(/^Ministry of\s+/i, "");
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === "medium small and medium enterprises (msme)") {
    return "Ministry of Micro, Small and Medium Enterprises (MSME)";
  }
  return `Ministry of ${trimmed}`;
}

export interface LegislativeInstrumentInfo {
  label: string;
  shortLabel: string;
  category:
    | "bill"
    | "amendment"
    | "constitutional_amendment"
    | "ordinance"
    | "act_gazette"
    | "rule"
    | "regulation";
  description: string;
}

/**
 * Clearly distinguishes a Bill, Amendment Bill, Constitutional Amendment Bill,
 * Executive Ordinance, Enacted Act / Gazette Notification, Rule, and Regulation
 * using real record metadata (never invents missing classification).
 */
export function classifyLegislativeInstrument(
  bill: Pick<
    LatestBillItem,
    "document_type" | "legislative_status" | "gazette_date" | "assent_date" | "event_category"
  >
): LegislativeInstrumentInfo {
  const dt = (bill.document_type || "").toUpperCase();
  const st = (bill.legislative_status || "").toLowerCase().replace(/[\s-]+/g, "_");
  const ev = (bill.event_category || "").toUpperCase();

  if (dt === "ORDINANCE" || st === "ordinance_in_force") {
    return {
      label: "Executive Ordinance",
      shortLabel: "Ordinance",
      category: "ordinance",
      description:
        "Temporary executive law promulgated when the legislature is not in session; must be replaced by an Act within six weeks of reassembly or it lapses.",
    };
  }
  if (dt === "RULE") {
    return {
      label: "Subordinate Rule",
      shortLabel: "Rule",
      category: "rule",
      description:
        "Delegated executive rule framed under an existing statute rather than primary parliamentary legislation.",
    };
  }
  if (dt === "REGULATION") {
    return {
      label: "Regulation",
      shortLabel: "Regulation",
      category: "regulation",
      description:
        "Statutory regulation issued by an authorized regulatory authority under parent legislation.",
    };
  }
  if (
    dt === "GAZETTE_NOTIFICATION" ||
    dt === "ACT" ||
    st === "notified" ||
    st === "enacted" ||
    ev === "GAZETTE_NOTIFIED" ||
    Boolean(bill.gazette_date)
  ) {
    const isAmendment = dt === "AMENDMENT_BILL";
    return {
      label: isAmendment ? "Enacted Amendment · Gazette Notification" : "Enacted Act · Gazette Notification",
      shortLabel: isAmendment ? "Gazette Notified Amendment" : "Gazette Notified Act",
      category: "act_gazette",
      description:
        "Legislature-approved measure published in the Official Gazette as enacted law.",
    };
  }
  if (dt === "CONSTITUTION_AMENDMENT_BILL") {
    return {
      label: "Constitutional Amendment Bill",
      shortLabel: "Constitutional Amendment",
      category: "constitutional_amendment",
      description:
        "Proposed amendment to the Constitution of India requiring special parliamentary majorities (and state ratification where applicable).",
    };
  }
  if (dt === "AMENDMENT_BILL") {
    return {
      label: "Amendment Bill",
      shortLabel: "Amendment Bill",
      category: "amendment",
      description:
        "Proposed legislative bill seeking to modify provisions of an existing Act.",
    };
  }
  return {
    label: "Legislative Bill",
    shortLabel: "Bill",
    category: "bill",
    description:
      "Proposed primary legislation introduced or published for legislative consideration.",
  };
}

export interface LegalForceInfo {
  status: "proposal" | "passed_awaiting_assent" | "ordinance_in_force" | "in_law" | "inactive";
  shortLabel: string;
  plainAnswer: string;
}

/**
 * Directly answers "Has it become law, or is it still a proposal?" in plain language
 * strictly from verified legislative_status, document_type, and official dates.
 */
export function resolveLegalForceState(
  bill: Pick<
    LatestBillItem,
    "document_type" | "legislative_status" | "gazette_date" | "assent_date"
  >
): LegalForceInfo {
  const dt = (bill.document_type || "").toUpperCase();
  const st = (bill.legislative_status || "").toLowerCase().replace(/[\s-]+/g, "_");

  if (dt === "ORDINANCE" || st === "ordinance_in_force") {
    return {
      status: "ordinance_in_force",
      shortLabel: "Temporary law (Ordinance in force)",
      plainAnswer:
        "This is an Executive Ordinance currently in temporary legal force. It is not a permanent Act until Parliament passes a replacement Bill.",
    };
  }
  if (st === "notified" || st === "enacted" || Boolean(bill.gazette_date)) {
    return {
      status: "in_law",
      shortLabel: "Enacted law (Gazette Notified)",
      plainAnswer:
        "Yes — this measure has been enacted and published in the Official Gazette. Check the official text for exact commencement dates and subordinate rules.",
    };
  }
  if (st === "assented" || Boolean(bill.assent_date)) {
    return {
      status: "in_law",
      shortLabel: "Assented · Awaiting Gazette commencement",
      plainAnswer:
        "This measure has received constitutional assent. Confirm Official Gazette notification for the exact date provisions take effect.",
    };
  }
  if (st.includes("passed")) {
    return {
      status: "passed_awaiting_assent",
      shortLabel: "Passed by House · Not yet notified law",
      plainAnswer:
        "Not yet confirmed in force — it has been passed by the legislature, but constitutional assent and Official Gazette notification are not yet recorded.",
    };
  }
  if (st === "withdrawn" || st === "lapsed") {
    return {
      status: "inactive",
      shortLabel: "Withdrawn / Lapsed · Not in force",
      plainAnswer:
        "No — this measure was withdrawn or has lapsed and does not take legal effect.",
    };
  }
  return {
    status: "proposal",
    shortLabel: "Still a proposal · Not yet law",
    plainAnswer:
      "No — this is still a legislative proposal and has not become law. It may be debated, amended, referred to committee, or never enacted.",
  };
}

export function isJointDelimitationSummary(bill: Pick<LatestBillItem, "canonical_bill_id" | "summary">): boolean {
  const id = (bill.canonical_bill_id || "").toLowerCase();
  const sum = (bill.summary || "").toLowerCase();
  return (
    sum.startsWith("the constitution provides that seats in lok sabha must be allocated") &&
    (id.includes("delimitation") || id.includes("union-territories-laws-amendment-second-bill-2026"))
  );
}

export function formatStatusLabel(status?: string | null): string {
  if (!status) return "Recorded";
  const norm = status.toLowerCase().replace(/[\s-]+/g, "_").trim();
  const map: Record<string, string> = {
    introduced: "Introduced",
    pending: "Pending",
    in_committee: "In Committee",
    referred_committee: "In Committee",
    published: "Published",
    passed: "Passed",
    passed_lok_sabha: "Passed Lok Sabha",
    passed_rajya_sabha: "Passed Rajya Sabha",
    passed_both: "Passed Both Houses",
    assented: "Assented",
    notified: "Gazette Notified",
    enacted: "Enacted",
    ordinance_in_force: "Ordinance in Force",
    withdrawn: "Withdrawn",
    lapsed: "Lapsed",
    discovered: "Recorded",
  };
  if (map[norm]) return map[norm];
  return status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Cleans scraper-truncated summaries at a graceful word boundary without inventing text.
 * Returns null if no genuine summary exists so UI can render an honest fallback.
 */
export function cleanSummarySnippet(summary?: string | null, maxChars = 220): string | null {
  if (!summary) return null;
  const normalized = summary
    .replace(/\s+/g, " ")
    .replace(/\[\d+\]/g, "")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
  if (!normalized || normalized.length < 12) return null;

  if (normalized.length <= maxChars) {
    // If scraper stopped mid-word (no terminal punctuation and ends with short dangling word), trim cleanly
    if (!/[.!?।]$/.test(normalized) && normalized.length > 80) {
      const cut = normalized.replace(/\s+\S*$/, "").trim();
      return cut ? `${cut}…` : normalized;
    }
    return normalized;
  }

  const slice = normalized.slice(0, maxChars);
  const lastSentence = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("; "));
  if (lastSentence >= maxChars * 0.55) {
    return slice.slice(0, lastSentence + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(" ");
  return `${(lastSpace > 40 ? slice.slice(0, lastSpace) : slice).trim()}…`;
}

export function cleanPolicyDomain(domain?: string | null): string | null {
  if (!domain) return null;
  const trimmed = domain.trim();
  const lower = trimmed.toLowerCase();
  if (
    !trimmed ||
    lower === "other / unclassified" ||
    lower === "unclassified" ||
    lower === "unknown"
  ) {
    return null;
  }
  return trimmed;
}

export function cleanSourceLabel(bill: LatestBillItem): string {
  if (bill.authority_name && bill.authority_name.trim()) {
    return bill.authority_name.trim();
  }
  if (bill.source_name && bill.source_name.trim()) {
    return bill.source_name.trim();
  }
  return bill.jurisdiction === "central"
    ? "Parliament of India"
    : `${bill.state || "State"} Legislature`;
}

// ---------------------------------------------------------------------------
// 2. Progressive Source Transparency Helpers (Plain-Language for Ordinary Users)
// ---------------------------------------------------------------------------

export function mapOperationalToPublicState(
  status?: OperationalSourceStatus | string | null
): PublicVerificationState {
  switch ((status || "").toUpperCase()) {
    case "LIVE":
      return "verified";
    case "DELAYED":
      return "delayed";
    case "DEGRADED":
      return "degraded";
    case "OFFLINE":
    case "UNVERIFIED":
    default:
      return "unavailable";
  }
}

export function resolveOverallPublicState(
  sourceHealth?: LatestBillsSourceHealth | null
): {
  state: PublicVerificationState;
  label: string;
  shortDescription: string;
} {
  if (!sourceHealth) {
    return {
      state: "unavailable",
      label: "Checking",
      shortDescription: "Checking source verification status.",
    };
  }

  const overall = sourceHealth.overall_status;
  if (overall === "LIVE") {
    return {
      state: "verified",
      label: "Verified",
      shortDescription: "All active legislative portals verified within their current refresh window.",
    };
  }
  if (overall === "DEGRADED") {
    if (sourceHealth.live_sources_count > 0) {
      return {
        state: "partial",
        label: "Partially Verified",
        shortDescription:
          "Official records are available; some regional or parliamentary portals currently have degraded verification.",
      };
    }
    return {
      state: "degraded",
      label: "Degraded",
      shortDescription:
        "Official records are shown from the latest available capture; source verification is currently degraded.",
    };
  }
  if (overall === "DELAYED") {
    return {
      state: "delayed",
      label: "Delayed Refresh",
      shortDescription:
        "Official records are verified from the most recent check; a scheduled refresh is pending.",
    };
  }
  return {
    state: "unavailable",
    label: "Unavailable",
    shortDescription:
      "Live verification across official portals is currently unavailable. Existing verified records remain accessible.",
  };
}

export function resolveBillVerification(
  bill: LatestBillItem,
  sourceMap?: SourceLookupMap
): {
  state: PublicVerificationState;
  label: string;
  tooltip: string;
} {
  const src = sourceMap?.[bill.source_id];
  if (src) {
    const state = mapOperationalToPublicState(src.operational_status);
    switch (state) {
      case "verified":
        return {
          state,
          label: "Verified",
          tooltip: `Verified from ${src.source_name}. Last checked ${formatShortTimestampIST(src.last_success_at)}.`,
        };
      case "delayed":
        return {
          state,
          label: "Delayed",
          tooltip: `Recorded from ${src.source_name}; scheduled freshness refresh is pending (last verified ${formatShortTimestampIST(src.last_success_at)}).`,
        };
      case "degraded":
        return {
          state,
          label: "Degraded",
          tooltip: `Recorded from ${src.source_name}. Official portal verification is currently degraded; review the official source directly for final confirmation.`,
        };
      default:
        return {
          state: "unavailable",
          label: "Unverified",
          tooltip: `Source verification for ${src.source_name} is currently unavailable.`,
        };
    }
  }

  if (bill.live_status === "VERIFIED") {
    return {
      state: "verified",
      label: "Verified",
      tooltip: `Record attributed to ${cleanSourceLabel(bill)}.`,
    };
  }
  return {
    state: "unavailable",
    label: "Unverified",
    tooltip: "Verification status could not be confirmed from the official source.",
  };
}

/**
 * Plain-language coverage & limitation note for ordinary users.
 * Deliberately strips raw TLS certificate errors, SPA scrape notes, and queue diagnostics.
 */
export function getPlainLanguageSourceNote(source: SourceHealthSummaryItem): string {
  if (!source.enabled) {
    return "Coverage planned — not yet monitored or verified.";
  }

  const id = source.source_id.toLowerCase();
  const status = source.operational_status;

  if (id === "central_prs") {
    return status === "DELAYED"
      ? "Tracks Parliament bills, summaries, and official bill texts via PRS Legislative Research. Scheduled refresh pending."
      : "Tracks Parliament bills, summaries, and official bill texts via PRS Legislative Research.";
  }
  if (id === "central_lok_sabha" || id === "central_rajya_sabha") {
    return "Official Parliament portal reference; bill entries are currently cross-referenced through PRS BillTrack.";
  }
  if (id === "state_andhra_pradesh") {
    return "Tracks Andhra Pradesh Assembly bills. Official listing omits introduction dates; source verification is degraded.";
  }
  if (id === "state_karnataka") {
    return "Tracks Karnataka Assembly bills (published in Kannada). Source verification is currently degraded.";
  }
  if (id === "state_kerala") {
    return "Tracks published and passed bills from the 16th Kerala Legislative Assembly.";
  }
  if (id === "state_telangana") {
    return "Tracks bills and gazette-notified enactments from the Telangana State Legislature.";
  }

  if (status === "LIVE") {
    return "Official legislative records verified on the latest check.";
  }
  if (status === "DELAYED") {
    return "Official records available; next verification refresh is pending.";
  }
  if (status === "DEGRADED") {
    return "Official records available with degraded portal verification.";
  }
  return "Official portal currently unavailable for live verification.";
}

export function getBillCoverageLimitations(bill: LatestBillItem, source?: SourceHealthSummaryItem): string[] {
  const notes: string[] = [];
  const srcId = (bill.source_id || "").toLowerCase();

  if (srcId === "central_prs") {
    notes.push("Central parliamentary bills are tracked via PRS Legislative Research; official Lok Sabha/Rajya Sabha bill numbers may be omitted on PRS summaries.");
  }
  if (srcId === "state_andhra_pradesh") {
    notes.push("The Andhra Pradesh Assembly listing does not publish introduction or passage dates; Seance never fabricates missing dates.");
  }
  if (srcId === "state_karnataka") {
    notes.push("Titles are published in Kannada on the official Karnataka Legislative Assembly portal; English domain classification may be limited.");
  }
  if (source?.operational_status === "DEGRADED") {
    notes.push("Source verification for this portal is currently degraded. Always confirm final legal text using the official link.");
  } else if (source?.operational_status === "DELAYED") {
    notes.push("This source is awaiting its next scheduled freshness refresh; recent changes since the last verified timestamp may not yet appear.");
  }
  if (bill.jurisdiction.toLowerCase() === "state") {
    notes.push("State Assembly bills provide qualitative legislative intelligence only; quantitative stock return predictions are never generated for State bills.");
  } else {
    notes.push("Newly tracked Central legislative developments belong to the Live Knowledge Layer and are kept separate from frozen quantitative prediction models.");
  }

  return notes;
}

// ---------------------------------------------------------------------------
// 3. Restrained Visual Indicators (Minimal Borders, High Typographic Clarity)
// ---------------------------------------------------------------------------

const PUBLIC_STATE_STYLES: Record<
  PublicVerificationState,
  { label: string; dot: string; text: string; bg: string; border: string }
> = {
  verified: {
    label: "Verified",
    dot: "var(--lb-health-live-dot)",
    text: "var(--lb-health-live-text)",
    bg: "var(--lb-health-live-bg)",
    border: "var(--lb-health-live-border)",
  },
  partial: {
    label: "Partially Verified",
    dot: "var(--lb-health-delayed-dot)",
    text: "var(--lb-health-delayed-text)",
    bg: "var(--lb-health-delayed-bg)",
    border: "var(--lb-health-delayed-border)",
  },
  delayed: {
    label: "Delayed",
    dot: "var(--lb-health-delayed-dot)",
    text: "var(--lb-health-delayed-text)",
    bg: "var(--lb-health-delayed-bg)",
    border: "var(--lb-health-delayed-border)",
  },
  degraded: {
    label: "Degraded",
    dot: "var(--lb-health-degraded-dot)",
    text: "var(--lb-health-degraded-text)",
    bg: "var(--lb-health-degraded-bg)",
    border: "var(--lb-health-degraded-border)",
  },
  unavailable: {
    label: "Unavailable",
    dot: "var(--lb-health-unverified-dot)",
    text: "var(--lb-health-unverified-text)",
    bg: "var(--lb-health-unverified-bg)",
    border: "var(--lb-health-unverified-border)",
  },
};

export function PublicVerificationBadge({
  state,
  label,
  minimal = false,
  tooltip,
  className,
}: {
  state: PublicVerificationState;
  label?: string;
  minimal?: boolean;
  tooltip?: string;
  className?: string;
}) {
  const meta = PUBLIC_STATE_STYLES[state] || PUBLIC_STATE_STYLES.unavailable;
  const displayLabel = label || meta.label;

  if (minimal) {
    return (
      <span
        data-verification-state={state}
        title={tooltip}
        style={{ color: meta.text }}
        className={cn(
          "inline-flex items-center gap-[5px] text-[12px] font-medium whitespace-nowrap select-none",
          className
        )}
      >
        <span
          aria-hidden="true"
          style={{ backgroundColor: meta.dot }}
          className="inline-block h-[6px] w-[6px] rounded-full shrink-0"
        />
        <span>{displayLabel}</span>
      </span>
    );
  }

  return (
    <span
      data-verification-state={state}
      title={tooltip}
      style={{
        backgroundColor: meta.bg,
        borderColor: meta.border,
        color: meta.text,
      }}
      className={cn(
        "lb-status-pill inline-flex items-center gap-[6px] h-[24px] px-[9px] rounded-full border text-[11.5px] font-medium whitespace-nowrap select-none",
        className
      )}
    >
      <span
        aria-hidden="true"
        style={{ backgroundColor: meta.dot }}
        className="inline-block h-[6px] w-[6px] rounded-full shrink-0"
      />
      <span>{displayLabel}</span>
    </span>
  );
}

/**
 * Quiet editorial jurisdiction tag — clean typographic marker, zero box clutter.
 */
export function EditorialJurisdictionLabel({
  jurisdiction,
  state,
  className,
}: {
  jurisdiction: string;
  state?: string | null;
  className?: string;
}) {
  const isCentral = jurisdiction.toLowerCase() === "central";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-[6px] text-[12px] font-semibold tracking-[0.01em] whitespace-nowrap",
        className
      )}
      style={{
        color: isCentral ? "var(--lb-cobalt-text)" : "var(--bd-state-text)",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          backgroundColor: isCentral ? "var(--lb-cobalt)" : "var(--bd-state-dot)",
        }}
        className={cn(
          "inline-block shrink-0",
          isCentral ? "h-[6px] w-[6px] rounded-[2px]" : "h-[6px] w-[6px] rounded-full"
        )}
      />
      <span>{isCentral ? "Central Parliament" : state ? `State · ${state}` : "State Assembly"}</span>
    </span>
  );
}

/**
 * Quiet editorial instrument marker — distinguishes Bill, Amendment Bill,
 * Constitutional Amendment, Ordinance, Act / Gazette Notification, Rule, Regulation.
 */
export function EditorialInstrumentTag({
  bill,
  compact = false,
  className,
}: {
  bill: Pick<
    LatestBillItem,
    "document_type" | "legislative_status" | "gazette_date" | "assent_date" | "event_category"
  >;
  compact?: boolean;
  className?: string;
}) {
  const info = classifyLegislativeInstrument(bill);
  return (
    <span
      data-testid="instrument-type-label"
      data-instrument-category={info.category}
      title={info.description}
      className={cn(
        "inline-flex items-center text-[11.5px] font-medium text-[var(--lb-text-secondary)] whitespace-nowrap",
        className
      )}
    >
      {compact ? info.shortLabel : info.label}
    </span>
  );
}

/**
 * Quiet legislative status label — crisp semantic dot + human-readable stage.
 */
export function EditorialStatusLabel({
  status,
  className,
}: {
  status?: string | null;
  className?: string;
}) {
  const norm = (status || "").toLowerCase().replace(/[\s-]+/g, "_").trim();
  const label = formatStatusLabel(status);

  let dot = "var(--bd-status-muted-dot)";
  let text = "var(--lb-text-secondary)";

  if (["passed", "passed_both", "passed_lok_sabha", "passed_rajya_sabha", "assented", "enacted", "notified"].includes(norm)) {
    dot = "var(--bd-status-passed-dot)";
    text = "var(--bd-status-passed-text)";
  } else if (["introduced", "published", "ordinance_in_force"].includes(norm)) {
    dot = "var(--bd-status-intro-dot)";
    text = "var(--bd-status-intro-text)";
  } else if (["pending", "in_committee", "referred_committee", "under_review", "tabled"].includes(norm)) {
    dot = "var(--bd-status-pending-dot)";
    text = "var(--bd-status-pending-text)";
  }

  return (
    <span
      title={`Legislative status: ${label}`}
      style={{ color: text }}
      className={cn(
        "inline-flex items-center gap-[5.5px] text-[12px] font-medium whitespace-nowrap select-none",
        className
      )}
    >
      <span
        aria-hidden="true"
        style={{ backgroundColor: dot }}
        className="inline-block h-[6px] w-[6px] rounded-full shrink-0"
      />
      <span>{label}</span>
    </span>
  );
}

// Keep legacy helper exports used by admin diagnostics or secondary helpers cleanly typed
const HEALTH_META: Record<
  OperationalSourceStatus,
  { label: string; bg: string; border: string; text: string; dot: string }
> = {
  LIVE: {
    label: "Live",
    bg: "var(--lb-health-live-bg)",
    border: "var(--lb-health-live-border)",
    text: "var(--lb-health-live-text)",
    dot: "var(--lb-health-live-dot)",
  },
  DELAYED: {
    label: "Delayed",
    bg: "var(--lb-health-delayed-bg)",
    border: "var(--lb-health-delayed-border)",
    text: "var(--lb-health-delayed-text)",
    dot: "var(--lb-health-delayed-dot)",
  },
  DEGRADED: {
    label: "Degraded",
    bg: "var(--lb-health-degraded-bg)",
    border: "var(--lb-health-degraded-border)",
    text: "var(--lb-health-degraded-text)",
    dot: "var(--lb-health-degraded-dot)",
  },
  OFFLINE: {
    label: "Offline",
    bg: "var(--lb-health-offline-bg)",
    border: "var(--lb-health-offline-border)",
    text: "var(--lb-health-offline-text)",
    dot: "var(--lb-health-offline-dot)",
  },
  UNVERIFIED: {
    label: "Unverified",
    bg: "var(--lb-health-unverified-bg)",
    border: "var(--lb-health-unverified-border)",
    text: "var(--lb-health-unverified-text)",
    dot: "var(--lb-health-unverified-dot)",
  },
};

export function OperationalStatusBadge({
  status,
  size = "md",
  className,
}: {
  status: OperationalSourceStatus | string;
  size?: "sm" | "md";
  className?: string;
}) {
  const key = (status?.toUpperCase() || "UNVERIFIED") as OperationalSourceStatus;
  const meta = HEALTH_META[key] || HEALTH_META.UNVERIFIED;

  return (
    <span
      data-operational-status={key}
      style={{
        backgroundColor: meta.bg,
        borderColor: meta.border,
        color: meta.text,
      }}
      className={cn(
        "lb-status-pill inline-flex items-center gap-[5px] rounded-full border font-semibold uppercase tracking-[0.05em] whitespace-nowrap select-none",
        size === "sm" ? "h-[21px] px-[8px] text-[10px]" : "h-[24px] px-[9px] text-[10.5px]",
        className
      )}
    >
      <span
        aria-hidden="true"
        style={{ backgroundColor: meta.dot }}
        className="inline-block h-[5.5px] w-[5.5px] rounded-full shrink-0"
      />
      <span>{meta.label}</span>
    </span>
  );
}

const EVENT_CATEGORY_LABELS: Record<string, string> = {
  NEWLY_INTRODUCED: "Newly Introduced",
  NEWLY_DISCOVERED: "Newly Tracked",
  RECENTLY_UPDATED: "Recently Updated",
  STATUS_CHANGED: "Status Changed",
  GAZETTE_NOTIFIED: "Gazette Notified",
};

export function formatEventCategoryLabel(category?: string | null): string {
  const key = (category || "NEWLY_DISCOVERED").toUpperCase();
  return EVENT_CATEGORY_LABELS[key] || "Legislative Update";
}

export function ModelingEligibilityBadge({
  jurisdiction,
  label,
  compact = false,
  className,
}: {
  jurisdiction: string;
  label?: string | null;
  compact?: boolean;
  className?: string;
}) {
  const isState = jurisdiction.toLowerCase() === "state";
  const display = compact
    ? isState
      ? "Qualitative Intelligence"
      : "Live Knowledge"
    : label ||
      (isState
        ? "State Assembly · Qualitative Intelligence Only"
        : "Central Live Discovery · Not in Prediction Model");

  return (
    <span
      title={
        isState
          ? "State Assembly legislation provides qualitative statutory intelligence only; quantitative stock predictions remain strictly 0."
          : "Live legislative discovery record kept strictly isolated from the frozen quantitative prediction baseline."
      }
      className={cn(
        "inline-flex items-center gap-[5px] text-[11.5px] font-medium text-[var(--lb-text-muted)] whitespace-nowrap",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="inline-block h-[5px] w-[5px] rounded-full bg-[var(--lb-text-slate)]"
      />
      <span>{display}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// 4. Scroll Reveal Wrapper (IntersectionObserver, Safe Under Reduced Motion)
// ---------------------------------------------------------------------------

export function ScrollRevealBlock({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [revealed, setRevealed] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setRevealed(true);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) {
      setRevealed(true);
      return;
    }
    setRevealed(false);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: 0.06, rootMargin: "0px 0px -20px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-revealed={revealed ? "true" : "false"}
      className={cn("lb-scroll-reveal", className)}
    >
      {children}
    </div>
  );
}
