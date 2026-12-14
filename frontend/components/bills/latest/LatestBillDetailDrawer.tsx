/**
 * components/bills/latest/LatestBillDetailDrawer.tsx
 * ==================================================
 * Task 1.20B-B — Enriched Slide-Over Bill Detail Briefing Experience.
 *
 * Delivers Section 3.D & 3.E requirements directly on click from Latest
 * Legislative Developments (with deep link to /bills/[id]):
 *   1. Overview & Impact:
 *      - Plain-language overview (never presents unconfirmed info as confirmed)
 *      - Key provisions & obligations where supported
 *      - Affected sectors/industries & 4-stakeholder perspectives
 *      - Available impact intelligence (strict Central quantitative vs State
 *        qualitative firewall — zero stock predictions for State bills or
 *        KNOWLEDGE_ONLY records)
 *   2. Legislative Timeline:
 *      - Animated milestone progression rail showing confirmed vs unconfirmed stages
 *      - Verified chronological milestone events & substantive changes
 *   3. Sources & Provenance (Progressive Transparency):
 *      - Ordinary users: Official source, last verified time, plain-language
 *        verification state, separated official dates, PDF/portal references,
 *        and relevant coverage limitations.
 *      - Authorized roles (backend-verified, never unlocked by persona): optional
 *        collapsed technical provenance panel.
 */

"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { billsApi } from "@/lib/api/bills";
import { CloseIcon } from "@/components/ui/Icons";
import type { CanonicalPersona } from "@/lib/onboarding/handoff";
import type {
  LatestBillItem,
  SourceHealthSummaryItem,
  SourceLookupMap,
  ViewerAccessProfile,
} from "./types";
import {
  EditorialInstrumentTag,
  EditorialJurisdictionLabel,
  EditorialStatusLabel,
  PublicVerificationBadge,
  classifyLegislativeInstrument,
  cleanPolicyDomain,
  cleanSourceLabel,
  cleanSummarySnippet,
  formatCalendarDate,
  formatHouseLabel,
  formatLanguageLabel,
  formatMinistryLabel,
  formatShortTimestampIST,
  formatTimestampIST,
  getBillCoverageLimitations,
  isJointDelimitationSummary,
  resolveBillVerification,
  resolveLegalForceState,
} from "./LatestIndicators";

export type DrawerTab = "overview" | "timeline" | "provenance";

export interface LatestBillDetailDrawerProps {
  bill: LatestBillItem | null;
  initialTab?: DrawerTab;
  activePersona: CanonicalPersona;
  sourceMap?: SourceLookupMap;
  viewerAccess: ViewerAccessProfile;
  onClose: () => void;
  onAddToWatchlist: (bill: LatestBillItem) => void;
}

interface PlainLanguagePayload {
  what_is_this_bill?: string;
  what_does_it_change?: string;
  who_could_be_affected?: string;
  why_could_it_matter_economically?: string;
  why_it_could_matter_economically?: string;
  what_is_still_unknown?: string;
  epistemic_level?: string;
  epistemic_notice?: string;
}

interface LinkedCompanyExposurePayload {
  company_id?: string;
  company_name?: string;
  sector?: string;
  exposure_type?: string;
  is_quant_eligible?: boolean;
  has_market_predictions?: boolean;
}

interface SectorExposurePayload {
  sector: string;
  industries?: string[];
  relevance?: string;
  business_activities?: string[];
  exposure_type?: string;
  transmission_channel?: string;
}

interface StakeholderViewPayload {
  persona?: string;
  persona_title?: string;
  fact?: string;
  interpretation?: string;
  prediction?: string;
  caveats?: string;
}

interface TimelineEventPayload {
  event_id?: string;
  stage?: string;
  stage_label?: string;
  date?: string | null;
  source_authority?: string | null;
  description?: string | null;
  chamber?: string | null;
  document_url?: string | null;
  verified?: boolean;
}

interface DossierDocumentPayload {
  document_id?: string;
  title?: string;
  url?: string | null;
  format?: string;
  source_authority?: string;
  retrieval_status?: string;
}

interface EnrichedDossierPayload {
  model_status?: string;
  model_status_label?: string;
  model_status_description?: string;
  prediction_available?: boolean;
  content?: {
    executive_summary?: string | null;
    plain_language?: PlainLanguagePayload | null;
    key_provisions?: string[];
    obligations?: string[];
    affected_activities?: string[];
  };
  impact_context?: {
    affected_sectors?: string[];
    affected_industries?: string[];
    company_exposure_count?: number;
    listed_company_exposure_count?: number;
  };
  sector_exposures?: SectorExposurePayload[];
  company_exposures?: LinkedCompanyExposurePayload[];
  stakeholder_views?: Record<string, StakeholderViewPayload>;
  timeline?: TimelineEventPayload[];
  documents?: DossierDocumentPayload[];
  provenance?: {
    official_source?: string;
    source_authority?: string;
    source_url?: string | null;
    document_url?: string | null;
    discovered_at?: string | null;
    verified_at?: string | null;
    last_updated_at?: string | null;
    data_quality?: string | null;
    provenance_map?: Record<string, string>;
  };
  change_summary?: {
    has_changes?: boolean;
    total_changes?: number;
    summary_text?: string;
    separation_notice?: string;
    document_changes?: Array<{
      document_url?: string;
      detected_at?: string;
      change_type?: string;
      notes?: string;
    }>;
    legislative_changes?: Array<{
      field_name?: string;
      old_value?: string | null;
      new_value?: string | null;
      detected_at?: string;
      change_type?: string;
      description?: string;
    }>;
  };
}

const STAKEHOLDER_MAP: Record<CanonicalPersona, { key: string; label: string }> = {
  INVESTOR: { key: "INVESTOR", label: "Investor" },
  BUSINESS_OWNER: { key: "BUSINESS_OWNER", label: "Business Owner" },
  ANALYST_RESEARCHER: { key: "RESEARCHER", label: "Analyst / Researcher" },
  GENERAL_PUBLIC: { key: "COMMON_CITIZEN", label: "General Public" },
};

const STAKEHOLDER_ORDER: CanonicalPersona[] = [
  "INVESTOR",
  "BUSINESS_OWNER",
  "ANALYST_RESEARCHER",
  "GENERAL_PUBLIC",
];

interface MilestoneStep {
  id: string;
  label: string;
  date: string | null;
  confirmed: boolean;
  fallbackLabel: string;
}

function buildMilestoneSteps(bill: LatestBillItem): {
  steps: MilestoneStep[];
  completedCount: number;
  progressPercent: number;
  isOrdinance: boolean;
} {
  const docType = (bill.document_type || "").toUpperCase();
  const status = (bill.legislative_status || "").toLowerCase().replace(/[\s-]+/g, "_");
  const isOrdinance = docType === "ORDINANCE" || status === "ordinance_in_force";

  if (isOrdinance) {
    const isInForce = status === "ordinance_in_force" || docType === "ORDINANCE";
    const isReplaced = status === "enacted" || status === "notified" || Boolean(bill.assent_date);
    const isLapsed = status === "lapsed" || status === "withdrawn";
    const steps: MilestoneStep[] = [
      {
        id: "promulgated",
        label: "Promulgated",
        date: formatCalendarDate(bill.gazette_date || bill.effective_date || bill.introduction_date),
        confirmed: isInForce || isReplaced || isLapsed,
        fallbackLabel: "Date not published",
      },
      {
        id: "in_force",
        label: "In Force (Temp.)",
        date: formatCalendarDate(bill.effective_date),
        confirmed: isInForce || isReplaced,
        fallbackLabel: isInForce ? "Active now" : "Pending",
      },
      {
        id: "parliament_review",
        label: "House Review",
        date: formatCalendarDate(bill.passage_date),
        confirmed: isReplaced,
        fallbackLabel: "Within 6 wks",
      },
      {
        id: "replacement_act",
        label: isLapsed ? "Lapsed" : "Act / Lapse",
        date: formatCalendarDate(bill.assent_date),
        confirmed: isReplaced || isLapsed,
        fallbackLabel: "Pending",
      },
    ];
    let highestIdx = -1;
    steps.forEach((s, i) => {
      if (s.confirmed) highestIdx = i;
    });
    const progressPercent =
      highestIdx <= 0 ? (highestIdx === 0 ? 18 : 0) : Math.round((highestIdx / (steps.length - 1)) * 100);
    return { steps, completedCount: highestIdx + 1, progressPercent, isOrdinance: true };
  }

  const isNotified =
    Boolean(bill.gazette_date) || status === "notified" || status === "enacted";
  const isAssented = Boolean(bill.assent_date) || status === "assented" || isNotified;
  const isPassed =
    Boolean(bill.passage_date) ||
    status.includes("passed") ||
    isAssented;
  const isIntroduced =
    Boolean(bill.introduction_date) ||
    status === "introduced" ||
    status === "pending" ||
    status === "in_committee" ||
    isPassed;
  const hasPubDate = Boolean(bill.publication_date);
  const isPublished = hasPubDate || status === "published";

  const steps: MilestoneStep[] = [
    {
      id: "published",
      label: "Published",
      date: formatCalendarDate(bill.publication_date),
      confirmed: isPublished,
      fallbackLabel: isIntroduced ? "Not listed" : "Pending",
    },
    {
      id: "introduced",
      label: "Introduced",
      date: formatCalendarDate(bill.introduction_date),
      confirmed: isIntroduced,
      fallbackLabel: isIntroduced ? "Date unpublished" : "Pending",
    },
    {
      id: "passed",
      label: "Passed",
      date: formatCalendarDate(bill.passage_date),
      confirmed: isPassed,
      fallbackLabel: isPassed ? "Date unpublished" : "Pending",
    },
    {
      id: "assented",
      label: "Assented",
      date: formatCalendarDate(bill.assent_date),
      confirmed: isAssented,
      fallbackLabel: isAssented ? "Date unpublished" : "Pending",
    },
    {
      id: "gazetted",
      label: "Gazetted",
      date: formatCalendarDate(bill.gazette_date),
      confirmed: isNotified,
      fallbackLabel: isNotified ? "Date unpublished" : "Pending",
    },
  ];

  let highestIdx = -1;
  steps.forEach((s, i) => {
    if (s.confirmed) highestIdx = i;
  });

  const completedCount = highestIdx + 1;
  const progressPercent =
    highestIdx <= 0 ? (highestIdx === 0 ? 12 : 0) : Math.round((highestIdx / (steps.length - 1)) * 100);

  return { steps, completedCount, progressPercent, isOrdinance: false };
}

export function LatestBillDetailDrawer({
  bill,
  initialTab = "overview",
  activePersona,
  sourceMap,
  viewerAccess,
  onClose,
  onAddToWatchlist,
}: LatestBillDetailDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>(initialTab);
  const [selectedStakeholder, setSelectedStakeholder] =
    useState<CanonicalPersona>(activePersona);
  const [dossier, setDossier] = useState<EnrichedDossierPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [techProvenanceOpen, setTechProvenanceOpen] = useState(false);

  // Escape key closes drawer
  useEffect(() => {
    if (!bill) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [bill, onClose]);

  // Fetch full enriched dossier (with graceful fallback to plain-language + changes)
  useEffect(() => {
    if (!bill) return;
    let cancelled = false;

    async function loadDossier(targetId: string) {
      setLoading(true);
      setLoadError(null);
      setDossier(null);

      try {
        try {
          const res = await billsApi.getBillDossier(targetId);
          if (!cancelled && res && typeof res === "object") {
            setDossier(res as EnrichedDossierPayload);
            return;
          }
        } catch {
          // Fallback cleanly to plain-language + changes endpoints
        }

        const [plRes, chRes] = await Promise.allSettled([
          billsApi.getBillPlainLanguage(targetId),
          billsApi.getBillChanges(targetId),
        ]);
        if (cancelled) return;

        const pl = plRes.status === "fulfilled" ? (plRes.value as PlainLanguagePayload) : null;
        const ch = chRes.status === "fulfilled" ? chRes.value : null;

        if (pl || ch) {
          setDossier({
            content: { plain_language: pl },
            change_summary: ch,
          });
        } else {
          setLoadError(
            "Extended briefing details could not be loaded right now. Official record metadata and source references remain available below."
          );
        }
      } catch {
        if (!cancelled) {
          setLoadError("Extended briefing details could not be loaded right now.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadDossier(bill.dossier_bill_id);
    return () => {
      cancelled = true;
    };
  }, [bill]);

  // Separate official legislative milestones from Seance tracking & update records
  const { officialTimelineEvents, trackingTimelineEvents } = useMemo(() => {
    const raw = dossier?.timeline || [];
    const seen = new Set<string>();
    const official: TimelineEventPayload[] = [];
    const tracking: TimelineEventPayload[] = [];
    for (const ev of raw) {
      const stageUpper = (ev.stage || "").toUpperCase();
      const key = `${stageUpper}|${ev.date || ""}|${ev.stage_label || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (stageUpper === "DISCOVERED" || stageUpper === "UPDATED") {
        tracking.push(ev);
      } else {
        official.push(ev);
      }
    }
    return { officialTimelineEvents: official, trackingTimelineEvents: tracking };
  }, [dossier?.timeline]);

  // Official reference links deduplicated cleanly
  const officialDocuments = useMemo(() => {
    if (!bill) return [];
    const labelForSource = cleanSourceLabel(bill);
    const docs: Array<{ label: string; url: string; format: string }> = [];
    const seen = new Set<string>();
    for (const d of dossier?.documents || []) {
      if (d.url && !seen.has(d.url)) {
        seen.add(d.url);
        docs.push({
          label: d.title || (d.format === "PDF" ? "Official Bill Text (PDF)" : "Official Source Page"),
          url: d.url,
          format: d.format || "LINK",
        });
      }
    }
    if (bill.document_url && !seen.has(bill.document_url)) {
      seen.add(bill.document_url);
      docs.push({
        label: "Official Bill Text (PDF)",
        url: bill.document_url,
        format: "PDF",
      });
    }
    if (bill.source_url && !seen.has(bill.source_url)) {
      seen.add(bill.source_url);
      docs.push({
        label: `Official Listing · ${labelForSource}`,
        url: bill.source_url,
        format: "PORTAL",
      });
    }
    return docs;
  }, [dossier?.documents, bill]);

  if (!bill) return null;

  const isState = bill.jurisdiction.toLowerCase() === "state";
  const sourceObj: SourceHealthSummaryItem | undefined = sourceMap?.[bill.source_id];
  const verification = resolveBillVerification(bill, sourceMap);
  const sourceLabel = cleanSourceLabel(bill);
  const domain = cleanPolicyDomain(bill.policy_domain);
  const houseLabel = formatHouseLabel(bill.house);
  const ministryLabel = formatMinistryLabel(bill.ministry);
  const langLabel = formatLanguageLabel(bill.language);
  const instrumentInfo = classifyLegislativeInstrument(bill);
  const legalForce = resolveLegalForceState(bill);
  const jointDelimitation = isJointDelimitationSummary(bill);
  const coverageNotes = getBillCoverageLimitations(bill, sourceObj);
  const { steps, progressPercent, isOrdinance } = buildMilestoneSteps(bill);

  const plainLanguage = dossier?.content?.plain_language || null;
  const economicContextText =
    plainLanguage?.why_could_it_matter_economically ||
    plainLanguage?.why_it_could_matter_economically ||
    null;
  const keyProvisions = dossier?.content?.key_provisions || [];
  const obligations = dossier?.content?.obligations || [];
  const sectorExposures = (dossier?.sector_exposures || []).filter(
    (s) =>
      s.sector &&
      !["other / unclassified", "other/unclassified", "unclassified", "general", "general legislative"].includes(
        s.sector.trim().toLowerCase()
      )
  );
  const companyExposures = dossier?.company_exposures || [];
  const listedExposureCount =
    dossier?.impact_context?.listed_company_exposure_count ??
    companyExposures.filter((c) => c.is_quant_eligible).length;
  const intelligenceOnlyCompanies = companyExposures.filter((c) => !c.is_quant_eligible);
  const stakeholderViews = dossier?.stakeholder_views || null;
  const activeStakeholderKey = STAKEHOLDER_MAP[selectedStakeholder].key;
  const activeStakeholderView = stakeholderViews?.[activeStakeholderKey] || null;
  const changeSummary = dossier?.change_summary || null;

  // Strict Analytical Firewall: State bills and KNOWLEDGE_ONLY bills NEVER show stock predictions
  const predictionAvailable = Boolean(
    !isState &&
      bill.analytical_model_status !== "KNOWLEDGE_ONLY" &&
      dossier?.prediction_available === true
  );

  const officialDateRows: Array<{ label: string; value: string | null }> = [
    { label: "Introduction Date", value: formatCalendarDate(bill.introduction_date) },
    { label: "Publication Date", value: formatCalendarDate(bill.publication_date) },
    { label: "Passage Date", value: formatCalendarDate(bill.passage_date) },
    { label: "Assent Date", value: formatCalendarDate(bill.assent_date) },
    { label: "Gazette Notification", value: formatCalendarDate(bill.gazette_date) },
    { label: "Effective Date", value: formatCalendarDate(bill.effective_date) },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lb-drawer-title"
      data-testid="bill-detail-drawer"
      className="fixed inset-0 z-50 flex justify-end"
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{ backgroundColor: "var(--lb-drawer-backdrop)" }}
        className="lb-backdrop-enter fixed inset-0 backdrop-blur-[3px]"
      />

      {/* Slide-Over Panel */}
      <aside
        style={{
          backgroundColor: "var(--lb-surface)",
          borderColor: "var(--lb-border-strong)",
          boxShadow: "var(--lb-shadow-popover)",
        }}
        className="lb-drawer-enter lb-root relative z-10 flex flex-col w-full max-w-[660px] h-full border-l overflow-hidden"
      >
        {/* Header */}
        <div className="px-[22px] pt-[18px] pb-[14px] border-b border-[var(--lb-border-subtle)] space-y-[10px]">
          <div className="flex items-start justify-between gap-[12px]">
            <div className="flex flex-wrap items-center gap-x-[12px] gap-y-[6px]">
              <EditorialJurisdictionLabel
                jurisdiction={bill.jurisdiction}
                state={bill.state}
              />
              <span aria-hidden="true" className="text-[var(--lb-text-slate)]">
                ·
              </span>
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

            <button
              type="button"
              onClick={onClose}
              aria-label="Close bill detail drawer"
              className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)] text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] transition-colors cursor-pointer shrink-0"
            >
              <CloseIcon size={14} />
            </button>
          </div>

          <h2
            id="lb-drawer-title"
            className="lb-display text-[20px] sm:text-[22px] font-semibold tracking-[-0.02em] leading-[1.25] text-[var(--lb-text-primary)]"
          >
            {bill.title}
          </h2>

          <div className="flex flex-wrap items-center gap-x-[10px] gap-y-[4px] text-[12.5px] text-[var(--lb-text-muted)]">
            <EditorialInstrumentTag bill={bill} />
            {bill.bill_number && (
              <span className="font-mono font-medium text-[var(--lb-text-secondary)]">
                · {bill.bill_number}
              </span>
            )}
            {houseLabel && <span>· {houseLabel}</span>}
            {ministryLabel && <span>· {ministryLabel}</span>}
            {domain && (
              <span>
                · <span className="text-[var(--lb-text-secondary)]">{domain}</span>
              </span>
            )}
            {langLabel && <span>· {langLabel}</span>}
          </div>

          {/* Legal Force Strip: Immediate Answer to "Proposal vs Enacted Law" */}
          <p
            data-testid="legal-force-label"
            className="text-[12px] leading-snug text-[var(--lb-text-secondary)]"
          >
            <span className="font-semibold text-[var(--lb-text-primary)]">
              Legal status:
            </span>{" "}
            {legalForce.shortLabel}
          </p>

          {/* Drawer Tabs — Full Visibility on 375px Mobile and Desktop */}
          <div
            role="tablist"
            aria-label="Bill detail sections"
            className="grid grid-cols-3 sm:flex sm:items-center gap-[4px] pt-[6px]"
          >
            {(
              [
                { id: "overview" as DrawerTab, label: "Overview & Impact", shortLabel: "Overview" },
                { id: "timeline" as DrawerTab, label: "Legislative Timeline", shortLabel: "Timeline" },
                { id: "provenance" as DrawerTab, label: "Sources & Provenance", shortLabel: "Sources" },
              ]
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "h-[32px] px-[8px] sm:px-[12px] rounded-[7px] text-[12px] sm:text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap text-center",
                    active
                      ? "bg-[var(--lb-cobalt-soft)] text-[var(--lb-cobalt-text)] border border-[var(--lb-cobalt-border)]"
                      : "text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] hover:bg-[var(--lb-surface-elevated)] border border-transparent"
                  )}
                >
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-[22px] py-[20px] space-y-[20px]">
          {loading && (
            <div aria-busy="true" className="space-y-[12px]">
              <div className="lb-skeleton-bar h-[16px] w-[160px] rounded" />
              <div className="lb-skeleton-bar h-[64px] w-full rounded-[10px]" />
              <div className="lb-skeleton-bar h-[52px] w-full rounded-[10px]" />
            </div>
          )}

          {loadError && (
            <div className="rounded-[10px] border border-[var(--lb-health-delayed-border)] bg-[var(--lb-health-delayed-bg)] px-[14px] py-[11px] text-[12.5px] text-[var(--lb-health-delayed-text)]">
              {loadError}
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 1: OVERVIEW, PROVISIONS, INDUSTRIES, STAKEHOLDERS & IMPACT */}
          {/* ============================================================== */}
          {activeTab === "overview" && (
            <div className="space-y-[20px]">
              {/* Persona-Tailored Comprehension Lens (Presentation Framing Only) */}
              <section
                aria-label="Stakeholder comprehension briefing"
                data-testid="stakeholder-comprehension-card"
                className="rounded-[12px] border border-[var(--lb-border)] bg-[var(--lb-surface-subtle)] p-[14px] space-y-[11px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-[8px]">
                  <SectionLabel>
                    {STAKEHOLDER_MAP[selectedStakeholder].label} Briefing
                  </SectionLabel>
                  <div
                    role="group"
                    aria-label="Switch stakeholder briefing lens"
                    className="flex flex-wrap items-center gap-[3px]"
                  >
                    {STAKEHOLDER_ORDER.map((personaId) => {
                      const info = STAKEHOLDER_MAP[personaId];
                      const active = selectedStakeholder === personaId;
                      return (
                        <button
                          key={personaId}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelectedStakeholder(personaId)}
                          className={cn(
                            "h-[25px] px-[8px] rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer",
                            active
                              ? "bg-[var(--lb-cobalt-soft)] text-[var(--lb-cobalt-text)] border border-[var(--lb-cobalt-border)]"
                              : "text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] border border-transparent"
                          )}
                        >
                          {info.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {selectedStakeholder === "INVESTOR" && (
                  <dl className="space-y-[8px] text-[12.5px] leading-[1.58]">
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--lb-text-muted)]">
                        Exposed Sectors &amp; Listed Companies
                      </dt>
                      <dd className="text-[var(--lb-text-secondary)]">
                        {sectorExposures.length > 0
                          ? `Tagged policy sectors: ${sectorExposures.map((s) => s.sector).join(", ")}.`
                          : domain
                          ? `Tagged policy area: ${domain}.`
                          : "Sector classification is not yet confirmed from structured clauses."}{" "}
                        {listedExposureCount > 0
                          ? `${listedExposureCount} listed corporate exposure(s) mapped in the full dossier.`
                          : "No listed company exposures are confirmed yet for this newly tracked record."}
                        {intelligenceOnlyCompanies.length > 0 &&
                          ` (${intelligenceOnlyCompanies.length} intelligence-only company record(s) carry qualitative context only and never appear as stock predictions.)`}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--lb-text-muted)]">
                        Quantitative Market Impact &amp; Horizon
                      </dt>
                      <dd className="text-[var(--lb-text-secondary)]">
                        {predictionAvailable
                          ? "Eligible Central quantitative event-study horizons (T-1, T0, T+1, T+3, T+5) are available in the full Bill Dossier. Statistical outputs carry uncertainty and are never guaranteed outcomes."
                          : isState
                          ? "Not available (0 predictions). State Assembly legislation is strictly firewalled from quantitative stock models; event-study horizons (T-1 to T+5) apply only to eligible Central baseline bills."
                          : "Not available for this live discovery record (0 predictions). Seance's quantitative horizons (T-1, T0, T+1, T+3, T+5) operate strictly on the 20 vetted Central bills in the frozen analytical baseline."}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--lb-text-muted)]">
                        Anticipation, Uncertainty &amp; Scope Limits
                      </dt>
                      <dd className="text-[var(--lb-text-muted)]">
                        Official legislative milestones ({legalForce.shortLabel}) are distinct from
                        pre-legislative media discussion or market anticipation, which never confirm
                        passage or enactment. No Buy, Sell, Hold recommendations, target prices, or
                        guaranteed outcomes are provided.
                      </dd>
                    </div>
                  </dl>
                )}

                {selectedStakeholder === "BUSINESS_OWNER" && (
                  <dl className="space-y-[8px] text-[12.5px] leading-[1.58]">
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--lb-text-muted)]">
                        Legislative Status &amp; Legal Force
                      </dt>
                      <dd className="text-[var(--lb-text-secondary)]">
                        {legalForce.plainAnswer}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--lb-text-muted)]">
                        Potentially Affected Business Activities &amp; Obligations
                      </dt>
                      <dd className="text-[var(--lb-text-secondary)]">
                        {sectorExposures.length > 0
                          ? `Potentially relevant area: ${sectorExposures.map((s) => s.sector).join(", ")}. `
                          : domain
                          ? `Potentially relevant policy domain: ${domain}. `
                          : "Affected business sectors have not yet been formally classified. "}
                        {obligations.length > 0
                          ? `${obligations.length} statutory obligation(s) extracted below.`
                          : "No clause-level compliance obligations, fees, or deadlines have been extracted yet — verify specific applicability in the official PDF before operational changes."}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--lb-text-muted)]">
                        What Remains Uncertain
                      </dt>
                      <dd className="text-[var(--lb-text-muted)]">
                        {plainLanguage?.what_is_still_unknown ||
                          "Final enacted wording, commencement notification, and subordinate rules remain to be confirmed from official records."}
                      </dd>
                    </div>
                  </dl>
                )}

                {selectedStakeholder === "ANALYST_RESEARCHER" && (
                  <dl className="space-y-[8px] text-[12.5px] leading-[1.58]">
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--lb-text-muted)]">
                        Instrument Classification &amp; Source Traceability
                      </dt>
                      <dd className="text-[var(--lb-text-secondary)]">
                        Classified as <strong className="font-medium text-[var(--lb-text-primary)]">{instrumentInfo.label}</strong>{" "}
                        from {sourceLabel}
                        {bill.bill_number ? ` (${bill.bill_number})` : " (official bill number not published on source listing)"}.{" "}
                        {officialDocuments.length > 0
                          ? `${officialDocuments.length} official reference link(s) verifiable in Sources & Provenance.`
                          : "Verify primary text on the official legislative portal."}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--lb-text-muted)]">
                        Methodology, Provenance &amp; Limitations
                      </dt>
                      <dd className="text-[var(--lb-text-secondary)]">
                        Epistemic separation preserved: official portal dates and PDFs (Fact) are kept
                        separate from plain-language synthesis (Interpretation) and model scope (
                        {predictionAvailable
                          ? "Frozen Central Quantitative Model"
                          : isState
                          ? "State Qualitative Only · 0 Stock Predictions"
                          : "Live Knowledge Layer · 0 Stock Predictions"}
                        ). Official legislative milestones and monitoring change history are separated
                        in the Legislative Timeline tab.
                      </dd>
                    </div>
                  </dl>
                )}

                {selectedStakeholder === "GENERAL_PUBLIC" && (
                  <dl className="space-y-[8px] text-[12.5px] leading-[1.58]">
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--lb-text-muted)]">
                        Has This Become Law Yet?
                      </dt>
                      <dd className="text-[var(--lb-text-primary)] font-medium">
                        {legalForce.plainAnswer}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--lb-text-muted)]">
                        Practical Implications Supported by Evidence
                      </dt>
                      <dd className="text-[var(--lb-text-secondary)]">
                        {cleanSummarySnippet(bill.summary, 240)
                          ? cleanSummarySnippet(bill.summary, 240)
                          : langLabel
                          ? `The official bill title and text are published in ${langLabel} by ${sourceLabel}. Because English clause translation is not yet available, practical day-to-day impacts cannot be summarized automatically yet — inspect the linked official PDF directly.`
                          : `Structured clause-by-clause impacts have not yet been extracted for this ${instrumentInfo.shortLabel.toLowerCase()}. Practical effects on citizens depend on the final approved wording and official commencement notification.`}
                      </dd>
                    </div>
                  </dl>
                )}
              </section>

              {/* Plain-Language Overview */}
              <section aria-label="Plain-language overview" className="space-y-[12px]">
                <SectionLabel>Plain-Language Overview</SectionLabel>

                <div className="space-y-[12px] text-[13.5px] leading-[1.65] text-[var(--lb-text-secondary)]">
                  <p>
                    {cleanSummarySnippet(plainLanguage?.what_is_this_bill, 480) ||
                      cleanSummarySnippet(bill.summary, 480) ||
                      `${bill.title} is an official ${instrumentInfo.label.toLowerCase()} tracked from ${sourceLabel}.`}
                  </p>

                  {jointDelimitation && (
                    <div className="rounded-[9px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] px-[12px] py-[9px] text-[12px] leading-relaxed text-[var(--lb-text-muted)]">
                      <strong className="font-semibold text-[var(--lb-text-secondary)]">
                        Joint legislative package note:
                      </strong>{" "}
                      PRS BillTrack publishes a single shared overview covering the three November
                      2026 Delimitation bills introduced together. Consult the specific bill PDF in
                      Sources &amp; Provenance for clause-level text unique to this bill.
                    </div>
                  )}

                  {langLabel && !bill.summary && (
                    <div className="rounded-[9px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] px-[12px] py-[9px] text-[12px] leading-relaxed text-[var(--lb-text-muted)]">
                      <strong className="font-semibold text-[var(--lb-text-secondary)]">
                        Official language ({langLabel}):
                      </strong>{" "}
                      This measure is published in {langLabel} on {sourceLabel}. Seance preserves
                      the authentic official title rather than inventing an unverified translation.
                    </div>
                  )}

                  {plainLanguage?.what_does_it_change &&
                    !/other\s*\/\s*unclassified/i.test(plainLanguage.what_does_it_change) && (
                      <EditorialNoteBlock
                        heading="What it changes"
                        body={plainLanguage.what_does_it_change}
                      />
                    )}

                  {plainLanguage?.who_could_be_affected &&
                    !/other\s*\/\s*unclassified/i.test(plainLanguage.who_could_be_affected) && (
                      <EditorialNoteBlock
                        heading="Who could be affected"
                        body={plainLanguage.who_could_be_affected}
                      />
                    )}

                  {economicContextText &&
                    !/other\s*\/\s*unclassified/i.test(economicContextText) && (
                      <EditorialNoteBlock
                        heading="Economic & societal context"
                        body={economicContextText}
                      />
                    )}

                  {plainLanguage?.what_is_still_unknown && (
                    <EditorialNoteBlock
                      heading="What remains unconfirmed"
                      body={plainLanguage.what_is_still_unknown}
                      subtle
                    />
                  )}
                </div>
              </section>

              {/* Key Provisions */}
              <section
                aria-label="Key provisions"
                className="pt-[16px] border-t border-[var(--lb-border-subtle)] space-y-[10px]"
              >
                <SectionLabel>Key Provisions</SectionLabel>

                {keyProvisions.length > 0 || obligations.length > 0 ? (
                  <ul className="space-y-[8px] text-[13px] leading-[1.6] text-[var(--lb-text-secondary)]">
                    {[...keyProvisions, ...obligations].slice(0, 6).map((item, i) => (
                      <li key={i} className="flex items-start gap-[10px]">
                        <span
                          aria-hidden="true"
                          className="mt-[8px] h-[5px] w-[5px] rounded-full bg-[var(--lb-cobalt)] shrink-0"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] leading-[1.6] text-[var(--lb-text-muted)]">
                    Structured clause-by-clause provisions have not yet been extracted for this
                    newly tracked measure.{" "}
                    {bill.document_url ? (
                      <a
                        href={bill.document_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-[var(--lb-cobalt-text)] hover:underline"
                      >
                        Read the official bill text (PDF) ↗
                      </a>
                    ) : (
                      "Refer to the official source reference once full bill text is published."
                    )}
                  </p>
                )}
              </section>

              {/* Affected Industries & Stakeholders */}
              <section
                aria-label="Affected industries and stakeholders"
                className="pt-[16px] border-t border-[var(--lb-border-subtle)] space-y-[14px]"
              >
                <SectionLabel>Affected Industries &amp; Stakeholders</SectionLabel>

                {sectorExposures.length > 0 ? (
                  <div className="space-y-[10px]">
                    {sectorExposures.slice(0, 3).map((sec) => (
                      <div
                        key={sec.sector}
                        className="rounded-[10px] bg-[var(--lb-surface-subtle)] border border-[var(--lb-border-subtle)] p-[13px] space-y-[5px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-[8px]">
                          <span className="text-[13px] font-semibold text-[var(--lb-text-primary)]">
                            {sec.sector}
                          </span>
                          {sec.exposure_type && (
                            <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--lb-text-muted)]">
                              {sec.exposure_type} exposure
                            </span>
                          )}
                        </div>
                        {sec.transmission_channel && (
                          <p className="text-[12.5px] leading-relaxed text-[var(--lb-text-secondary)]">
                            {sec.transmission_channel}
                          </p>
                        )}
                        {sec.industries && sec.industries.length > 0 && (
                          <p className="text-[12px] text-[var(--lb-text-muted)]">
                            Related areas: {sec.industries.join(" · ")}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--lb-text-muted)] leading-relaxed">
                    {domain
                      ? `Categorized under ${domain}. Detailed sub-industry linkages will populate once statutory clause extraction completes.`
                      : "Industry and sector impact classification is not yet confirmed for this measure."}
                  </p>
                )}

                {/* 4-Stakeholder Perspective Selector (Grounded Views) */}
                {stakeholderViews && Object.keys(stakeholderViews).length > 0 && (
                  <div className="space-y-[10px] pt-[4px]">
                    <div className="flex flex-wrap items-center gap-[4px]">
                      {STAKEHOLDER_ORDER.map((personaId) => {
                        const info = STAKEHOLDER_MAP[personaId];
                        if (!stakeholderViews[info.key]) return null;
                        const active = selectedStakeholder === personaId;
                        return (
                          <button
                            key={personaId}
                            type="button"
                            onClick={() => setSelectedStakeholder(personaId)}
                            className={cn(
                              "h-[28px] px-[10px] rounded-[6px] text-[12px] font-medium transition-colors cursor-pointer",
                              active
                                ? "bg-[var(--lb-surface-elevated)] text-[var(--lb-text-primary)] border border-[var(--lb-border-strong)]"
                                : "text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] border border-transparent"
                            )}
                          >
                            {info.label}
                          </button>
                        );
                      })}
                    </div>

                    {activeStakeholderView && (
                      <div className="rounded-[10px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] p-[14px] space-y-[8px] text-[12.5px] leading-[1.6]">
                        {activeStakeholderView.fact &&
                          !/other\s*\/\s*unclassified/i.test(activeStakeholderView.fact) && (
                            <p className="text-[var(--lb-text-primary)] font-medium">
                              {activeStakeholderView.fact}
                            </p>
                          )}
                        {activeStakeholderView.interpretation &&
                          !/other\s*\/\s*unclassified/i.test(activeStakeholderView.interpretation) && (
                            <p className="text-[var(--lb-text-secondary)]">
                              {activeStakeholderView.interpretation}
                            </p>
                          )}
                        {activeStakeholderView.prediction && (
                          <p className="text-[12px] text-[var(--lb-text-secondary)]">
                            <span className="font-medium text-[var(--lb-text-primary)]">
                              Analytical scope:
                            </span>{" "}
                            {activeStakeholderView.prediction}
                          </p>
                        )}
                        {activeStakeholderView.caveats && (
                          <p className="text-[11.5px] text-[var(--lb-text-muted)]">
                            {activeStakeholderView.caveats}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Available Impact Intelligence & Analytical Firewall */}
              <section
                aria-label="Impact intelligence and analytical eligibility"
                data-testid="drawer-impact-intelligence"
                className="pt-[16px] border-t border-[var(--lb-border-subtle)] space-y-[8px]"
              >
                <SectionLabel>Available Impact Intelligence</SectionLabel>

                {isState ? (
                  <div className="rounded-[10px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] p-[14px] space-y-[6px]">
                    <p className="text-[13px] font-semibold text-[var(--lb-text-primary)]">
                      State Assembly Legislation · Qualitative Intelligence Only
                    </p>
                    <p className="text-[12.5px] leading-[1.6] text-[var(--lb-text-secondary)]">
                      This measure belongs to {bill.state || "a State Legislative Assembly"}.
                      Seance provides statutory overview, legislative milestones, and qualitative
                      policy context. Quantitative stock price predictions are never generated for
                      State bills or intelligence-only companies.
                    </p>
                    <p className="text-[11.5px] leading-[1.55] text-[var(--lb-text-muted)]">
                      Informational policy intelligence only — no Buy, Sell, Hold recommendations,
                      target prices, or guaranteed outcomes.
                    </p>
                  </div>
                ) : predictionAvailable ? (
                  <div className="rounded-[10px] border border-[var(--lb-cobalt-border)] bg-[var(--lb-cobalt-soft)] p-[14px] space-y-[6px]">
                    <p className="text-[13px] font-semibold text-[var(--lb-text-primary)]">
                      Central Parliament Quantitative Market Intelligence Available
                    </p>
                    <p className="text-[12.5px] leading-[1.6] text-[var(--lb-text-secondary)]">
                      Eligible Central Parliament event-study horizons (T-1, T0, T+1, T+3, T+5)
                      and listed corporate exposures are available in the full Bill Dossier.
                      Quantitative signals carry statistical uncertainty, are never guaranteed
                      outcomes, and do not constitute Buy/Sell/Hold advice.
                    </p>
                    <Link
                      href={`/bills/${bill.dossier_bill_id}?tab=predictions`}
                      className="inline-flex items-center gap-[5px] text-[12px] font-semibold text-[var(--lb-cobalt-text)] hover:underline pt-[2px]"
                    >
                      <span>View quantitative predictions →</span>
                    </Link>
                  </div>
                ) : (
                  <div className="rounded-[10px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] p-[14px] space-y-[6px]">
                    <p className="text-[13px] font-semibold text-[var(--lb-text-primary)]">
                      Central Live Discovery · Qualitative Knowledge Layer
                    </p>
                    <p className="text-[12.5px] leading-[1.6] text-[var(--lb-text-secondary)]">
                      Quantitative market predictions (event-study horizons T-1 through T+5) apply
                      only to vetted Central bills in Seance&apos;s frozen analytical baseline.
                      Newly discovered parliamentary developments provide verified legislative
                      tracking and plain-language context without unverified stock return
                      predictions.
                    </p>
                    <p className="text-[11.5px] leading-[1.55] text-[var(--lb-text-muted)]">
                      Early parliamentary tracking or pre-legislative media anticipation never
                      confirms enactment or guaranteed market outcomes. No Buy, Sell, Hold
                      recommendations or target prices are offered.
                    </p>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: ANIMATED LEGISLATIVE TIMELINE                           */}
          {/* ============================================================== */}
          {activeTab === "timeline" && (
            <div className="space-y-[22px]">
              {/* Animated Milestone Progression Track */}
              <section aria-label="Legislative progression milestones" className="space-y-[14px]">
                <SectionLabel>
                  {isOrdinance ? "Ordinance Lifecycle" : "Legislative Progression"}
                </SectionLabel>

                <div className="rounded-[12px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] p-[16px] space-y-[14px]">
                  {/* Animated Progress Bar */}
                  <div className="relative h-[4px] w-full rounded-full bg-[var(--lb-border)] overflow-hidden">
                    <div
                      data-testid="timeline-progress-bar"
                      style={{ width: `${Math.max(progressPercent, 8)}%` }}
                      className="lb-stage-progress h-full rounded-full bg-[var(--lb-cobalt)]"
                    />
                  </div>

                  {/* Milestone Steps */}
                  <ol
                    className={cn(
                      "grid gap-[6px]",
                      steps.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-5"
                    )}
                  >
                    {steps.map((step) => (
                      <li key={step.id} className="space-y-[4px]">
                        <div className="flex items-center gap-[5px]">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "inline-block h-[7px] w-[7px] rounded-full shrink-0",
                              step.confirmed
                                ? "bg-[var(--lb-cobalt)]"
                                : "bg-[var(--lb-border-strong)]"
                            )}
                          />
                          <span
                            className={cn(
                              "text-[11.5px] font-medium truncate",
                              step.confirmed
                                ? "text-[var(--lb-text-primary)]"
                                : "text-[var(--lb-text-muted)]"
                            )}
                          >
                            {step.label}
                          </span>
                        </div>
                        <p className="font-mono text-[10.5px] text-[var(--lb-text-muted)] tabular-nums">
                          {step.date || step.fallbackLabel}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>

              {/* Chronological Official Legislative Milestones */}
              <section aria-label="Official legislative milestones" className="space-y-[12px]">
                <SectionLabel>Official Legislative Milestones</SectionLabel>

                {officialTimelineEvents.length > 0 ? (
                  <ol className="relative pl-[18px] space-y-[12px]">
                    <div
                      aria-hidden="true"
                      className="lb-rail-draw pointer-events-none absolute left-[4px] top-[8px] bottom-[8px] w-[1.5px] bg-[var(--lb-rail)]"
                    />
                    {officialTimelineEvents.map((ev, idx) => (
                      <li
                        key={ev.event_id || `${ev.stage}-${idx}`}
                        style={{ "--lb-idx": Math.min(idx, 8) } as React.CSSProperties}
                        className="lb-stagger-item relative"
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            boxShadow: "0 0 0 3px var(--lb-surface)",
                          }}
                          className="absolute -left-[17.5px] top-[6px] h-[8px] w-[8px] rounded-full bg-[var(--lb-cobalt)]"
                        />
                        <div className="space-y-[3px]">
                          <div className="flex flex-wrap items-center justify-between gap-[8px]">
                            <span className="text-[13px] font-semibold text-[var(--lb-text-primary)]">
                              {ev.stage_label || (ev.stage || "Milestone").replace(/_/g, " ")}
                            </span>
                            <span className="font-mono text-[11.5px] text-[var(--lb-text-muted)] tabular-nums">
                              {formatCalendarDate(ev.date) || "Date not published"}
                            </span>
                          </div>
                          {ev.description && (
                            <p className="text-[12.5px] text-[var(--lb-text-secondary)] leading-relaxed">
                              {ev.description}
                            </p>
                          )}
                          {ev.source_authority && (
                            <p className="text-[11.5px] text-[var(--lb-text-muted)]">
                              Authority: {ev.source_authority}
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-[13px] text-[var(--lb-text-muted)] leading-relaxed">
                    No dated procedural stages have been published on {sourceLabel} yet. Seance
                    never estimates or fabricates missing official dates.
                  </p>
                )}

                {/* Official Milestones vs Pre-Legislative Anticipation Distinction */}
                <div className="rounded-[9px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] px-[12px] py-[10px] text-[12px] leading-relaxed text-[var(--lb-text-muted)]">
                  <strong className="font-semibold text-[var(--lb-text-secondary)]">
                    Official events vs. anticipation:
                  </strong>{" "}
                  Milestones above reflect formal legislative records only and are strictly
                  separated from earlier media discussion, policy drafts, or market speculation.
                  Pre-event discussion or bill introduction is never proof of eventual passage or
                  enactment.
                </div>
              </section>

              {/* Separated Seance Tracking & Version History */}
              <section
                aria-label="Seance tracking and version history"
                className="pt-[16px] border-t border-[var(--lb-border-subtle)] space-y-[10px]"
              >
                <SectionLabel>Tracking &amp; Version History</SectionLabel>

                <div className="rounded-[10px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] p-[13px] space-y-[8px] text-[12.5px]">
                  <div className="flex flex-wrap items-center justify-between gap-[8px]">
                    <span className="font-medium text-[var(--lb-text-primary)]">
                      First indexed by Seance
                    </span>
                    <span className="font-mono text-[11.5px] text-[var(--lb-text-secondary)] tabular-nums">
                      {formatShortTimestampIST(bill.discovered_at)}
                    </span>
                  </div>

                  {trackingTimelineEvents.filter((e) => (e.stage || "").toUpperCase() === "UPDATED")
                    .length > 0 ? (
                    <ul className="space-y-[6px] pt-[6px] border-t border-[var(--lb-border-subtle)] text-[12px] text-[var(--lb-text-secondary)]">
                      {trackingTimelineEvents
                        .filter((e) => (e.stage || "").toUpperCase() === "UPDATED")
                        .map((ev, idx) => (
                          <li key={ev.event_id || idx} className="flex items-start justify-between gap-[10px]">
                            <span>{ev.description || ev.stage_label}</span>
                            <span className="font-mono text-[11px] text-[var(--lb-text-muted)] shrink-0 tabular-nums">
                              {formatCalendarDate(ev.date) || "Recorded"}
                            </span>
                          </li>
                        ))}
                    </ul>
                  ) : (
                    <p className="text-[12px] text-[var(--lb-text-muted)] leading-relaxed">
                      No subsequent statutory status transitions or official PDF version hash
                      changes have been detected since initial indexing.
                    </p>
                  )}

                  {changeSummary?.separation_notice && (
                    <p className="text-[11px] text-[var(--lb-text-slate)] leading-relaxed pt-[4px] border-t border-[var(--lb-border-subtle)]">
                      {changeSummary.separation_notice}
                    </p>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: PROGRESSIVE SOURCE TRANSPARENCY & OFFICIAL REFERENCES   */}
          {/* ============================================================== */}
          {activeTab === "provenance" && (
            <div className="space-y-[20px]">
              {/* Plain-Language Source Verification Summary (For All Users) */}
              <section aria-label="Source verification summary" className="space-y-[10px]">
                <SectionLabel>Official Source &amp; Freshness</SectionLabel>

                <dl className="divide-y divide-[var(--lb-border-subtle)] rounded-[10px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] text-[12.5px]">
                  <div className="flex items-center justify-between gap-[12px] px-[14px] py-[10px]">
                    <dt className="text-[var(--lb-text-muted)]">Instrument Type</dt>
                    <dd className="font-medium text-[var(--lb-text-primary)] text-right">
                      {instrumentInfo.label}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-[12px] px-[14px] py-[10px]">
                    <dt className="text-[var(--lb-text-muted)]">Official Source</dt>
                    <dd className="font-medium text-[var(--lb-text-primary)] text-right">
                      {sourceLabel}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-[12px] px-[14px] py-[10px]">
                    <dt className="text-[var(--lb-text-muted)]">Verification Status</dt>
                    <dd>
                      <PublicVerificationBadge
                        state={verification.state}
                        label={verification.label}
                        tooltip={verification.tooltip}
                      />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-[12px] px-[14px] py-[10px]">
                    <dt className="text-[var(--lb-text-muted)]">Last Verified</dt>
                    <dd className="font-mono text-[var(--lb-text-primary)] tabular-nums text-right">
                      {formatShortTimestampIST(
                        sourceObj?.last_success_at || bill.verified_at || bill.last_updated_at
                      )}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-[12px] px-[14px] py-[10px]">
                    <dt className="text-[var(--lb-text-muted)]">Last Updated</dt>
                    <dd className="font-mono text-[var(--lb-text-secondary)] tabular-nums text-right">
                      {formatShortTimestampIST(bill.last_updated_at)}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Official References & Documents */}
              {officialDocuments.length > 0 && (
                <section aria-label="Official source references" className="space-y-[10px]">
                  <SectionLabel>Official References</SectionLabel>
                  <div className="space-y-[8px]">
                    {officialDocuments.map((doc) => (
                      <a
                        key={doc.url}
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-[12px] rounded-[9px] border border-[var(--lb-border)] bg-[var(--lb-surface-elevated)]/55 px-[14px] py-[11px] hover:border-[var(--lb-cobalt-border)] transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-[var(--lb-text-primary)] truncate">
                            {doc.label}
                          </p>
                          <p className="text-[11px] font-mono text-[var(--lb-text-muted)]">
                            {doc.format}
                          </p>
                        </div>
                        <span className="text-[12px] font-medium text-[var(--lb-cobalt-text)] whitespace-nowrap shrink-0">
                          Open ↗
                        </span>
                      </a>
                    ))}
                  </div>
                </section>
              )}

              {/* Official Legislative Dates */}
              <section aria-label="Official legislative dates" className="space-y-[10px]">
                <SectionLabel>Official Legislative Dates</SectionLabel>
                <dl className="divide-y divide-[var(--lb-border-subtle)] rounded-[10px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] text-[12.5px]">
                  {officialDateRows.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-[12px] px-[14px] py-[9px]"
                    >
                      <dt className="text-[var(--lb-text-muted)]">{row.label}</dt>
                      <dd
                        className={cn(
                          "font-mono text-right tabular-nums",
                          row.value
                            ? "font-medium text-[var(--lb-text-primary)]"
                            : "text-[var(--lb-text-slate)]"
                        )}
                      >
                        {row.value || "Not published by portal"}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>

              {/* Coverage Limitations */}
              <section aria-label="Coverage limitations" className="space-y-[8px]">
                <SectionLabel>Relevant Coverage Limitations</SectionLabel>
                <ul className="space-y-[7px] text-[12.5px] leading-[1.6] text-[var(--lb-text-secondary)]">
                  {coverageNotes.map((note, idx) => (
                    <li key={idx} className="flex items-start gap-[9px]">
                      <span
                        aria-hidden="true"
                        className="mt-[8px] h-[4.5px] w-[4.5px] rounded-full bg-[var(--lb-text-slate)] shrink-0"
                      />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              </section>

              {/* Detailed Technical Provenance — Strictly Gated to Backend-Verified Roles */}
              {viewerAccess.canViewTechnicalProvenance && (
                <section
                  aria-label="Detailed technical provenance"
                  data-testid="drawer-technical-provenance"
                  className="pt-[14px] border-t border-[var(--lb-border-subtle)] space-y-[10px]"
                >
                  <button
                    type="button"
                    onClick={() => setTechProvenanceOpen((prev) => !prev)}
                    aria-expanded={techProvenanceOpen}
                    className="inline-flex items-center gap-[6px] text-[12px] font-medium text-[var(--lb-text-muted)] hover:text-[var(--lb-text-primary)] cursor-pointer"
                  >
                    <span>Detailed technical provenance ({viewerAccess.roleLabel})</span>
                    <svg
                      width={12}
                      height={12}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      aria-hidden="true"
                      className={cn(
                        "transition-transform duration-200",
                        techProvenanceOpen && "rotate-180"
                      )}
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>

                  {techProvenanceOpen && (
                    <dl className="divide-y divide-[var(--lb-border-subtle)] rounded-[10px] border border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] text-[12px]">
                      <div className="flex items-center justify-between gap-[12px] px-[14px] py-[8px]">
                        <dt className="text-[var(--lb-text-muted)]">Canonical ID</dt>
                        <dd className="font-mono text-[11.5px] text-[var(--lb-text-secondary)] break-all text-right">
                          {bill.canonical_bill_id}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-[12px] px-[14px] py-[8px]">
                        <dt className="text-[var(--lb-text-muted)]">Source Identifier</dt>
                        <dd className="font-mono text-[var(--lb-text-secondary)]">
                          {bill.source_id} ({bill.source_category})
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-[12px] px-[14px] py-[8px]">
                        <dt className="text-[var(--lb-text-muted)]">Document Classification</dt>
                        <dd className="font-mono text-[var(--lb-text-secondary)]">
                          {bill.document_type}
                          {bill.recognition_status
                            ? ` · ${bill.recognition_status}`
                            : ""}
                          {typeof bill.recognition_confidence === "number"
                            ? ` (${Math.round(bill.recognition_confidence * 100)}%)`
                            : ""}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-[12px] px-[14px] py-[8px]">
                        <dt className="text-[var(--lb-text-muted)]">First Discovered</dt>
                        <dd className="font-mono text-[var(--lb-text-secondary)] tabular-nums">
                          {formatTimestampIST(bill.discovered_at)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-[12px] px-[14px] py-[8px]">
                        <dt className="text-[var(--lb-text-muted)]">Analytical Layer</dt>
                        <dd className="font-mono text-[var(--lb-text-secondary)]">
                          {bill.analytical_model_status} / {bill.modeling_eligibility}
                        </dd>
                      </div>
                    </dl>
                  )}
                </section>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-[22px] py-[14px] border-t border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)] flex flex-wrap items-center justify-between gap-[8px]">
          <button
            type="button"
            onClick={() => onAddToWatchlist(bill)}
            className="inline-flex items-center gap-[6px] h-[36px] px-[13px] rounded-[8px] border border-[var(--lb-border)] bg-[var(--lb-surface)] text-[12.5px] font-medium text-[var(--lb-text-primary)] hover:border-[var(--lb-border-strong)] cursor-pointer"
          >
            <span>Add to Watchlist</span>
          </button>

          <Link
            href={`/bills/${bill.dossier_bill_id}`}
            className="inline-flex items-center gap-[6px] h-[36px] px-[16px] rounded-[8px] bg-[var(--lb-cobalt)] hover:bg-[var(--lb-cobalt-hover)] text-white text-[12.5px] font-medium transition-colors"
          >
            <span>Open Full Bill Dossier</span>
            <svg
              width={13}
              height={13}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              aria-hidden="true"
            >
              <path d="M5 12h14" />
              <path d="m13 6 6 6-6 6" />
            </svg>
          </Link>
        </div>
      </aside>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--lb-text-muted)]">
      {children}
    </h3>
  );
}

function EditorialNoteBlock({
  heading,
  body,
  subtle = false,
}: {
  heading: string;
  body: string;
  subtle?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-[10px] border p-[13px] space-y-[4px]",
        subtle
          ? "border-[var(--lb-border-subtle)] bg-[var(--lb-surface-subtle)]/70"
          : "border-[var(--lb-border-subtle)] bg-[var(--lb-surface-elevated)]/35"
      )}
    >
      <h4 className="text-[12.5px] font-semibold text-[var(--lb-text-primary)]">{heading}</h4>
      <p className="text-[13px] leading-[1.6] text-[var(--lb-text-secondary)] whitespace-pre-line">
        {body}
      </p>
    </div>
  );
}
