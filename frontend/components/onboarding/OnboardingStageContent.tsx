/**
 * components/onboarding/OnboardingStageContent.tsx
 * ================================================
 * TASK 1.18 — Tailored Full-Screen Compositions for All Eight Seance Onboarding Stages.
 *
 * Each stage adopts a composition suited to its content while sharing the Seance Mercury
 * palette (Onyx #171721, Graphite #1e1e2a, Obsidian #272735, Slate #70707d, Ash #c3c3cc,
 * Ivory #ededf3, Cobalt #5266eb), editorial typography, translucent surfaces, and coordinated
 * motion classes over the preserved full-viewport GhostFibers background.
 */

"use client";

import React from "react";
import { normalizePersona } from "@/lib/onboarding/handoff";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Shared Onboarding State & Static Catalog Metadata
// ---------------------------------------------------------------------------

export interface OnboardingState {
  step: number;
  maxStepReached: number;
  isCompleted?: boolean;
  completedAt?: string;
  orgName: string;
  industryFocus: string;
  teamSize: string;
  persona: string;
  selectedJurisdictions: string[];
  selectedBills: string[];
  digestFrequency: string;
  inAppAlerts: boolean;
  emailAlerts: boolean;
}

export interface VerifiedOrganizationInfo {
  tenantId?: string;
  name?: string;
  status?: string;
  planTier?: string;
  memberCount?: number;
}

export const STAGE_SHORT_TITLES = [
  "Welcome",
  "Organization Profile",
  "Analytical Persona",
  "Jurisdiction Coverage",
  "Starter Watchlist",
  "Alert Preferences",
  "Platform Overview",
  "Workspace Ready",
];

export const INDUSTRY_FOCUS_OPTIONS = [
  "Institutional Equity Research",
  "Macro Hedge Fund / Portfolio Strategy",
  "Corporate Regulatory Affairs",
  "Legal & Policy Advisory",
  "Risk & Compliance Management",
];

export const TEAM_SIZE_OPTIONS = ["1-5", "5-20", "20+"];

export interface PersonaOption {
  id: string;
  roleTitle: string;
  category: string;
  desc: string;
  focusHint: string;
  iconKey: "investor" | "business" | "analyst" | "public";
}

export const PERSONA_OPTIONS: PersonaOption[] = [
  {
    id: "Portfolio Manager",
    roleTitle: "Investor",
    category: "Portfolio Manager",
    desc: "Company exposure, legislative impact predictions, and anticipation intelligence.",
    focusHint: "Prioritizes portfolio exposure & Central event-study horizons",
    iconKey: "investor",
  },
  {
    id: "Regulatory Affairs Director",
    roleTitle: "Business Owner",
    category: "Regulatory Affairs Director",
    desc: "Relevant legislation, statutory obligations, and corporate exposure.",
    focusHint: "Prioritizes compliance timelines & State assembly enactments",
    iconKey: "business",
  },
  {
    id: "Equity Research Analyst",
    roleTitle: "Analyst / Researcher",
    category: "Equity Research Analyst",
    desc: "Bill dossiers, evidence, prediction analysis, and research workflows.",
    focusHint: "Prioritizes full statutory dossiers & empirical methodology",
    iconKey: "analyst",
  },
  {
    id: "General Counsel & Policy Head",
    roleTitle: "General Public",
    category: "Legal & Policy Head",
    desc: "Plain-language bill explanations, stakeholder impact, and legislative developments.",
    focusHint: "Prioritizes plain-language summaries & stakeholder perspectives",
    iconKey: "public",
  },
];

export interface JurisdictionOption {
  id: string;
  shortName: string;
  label: string;
  count: string;
  scope: string;
  featured?: boolean;
}

export const JURISDICTION_OPTIONS: JurisdictionOption[] = [
  {
    id: "CENTRAL",
    shortName: "Central Parliament",
    label: "Central Parliament of India",
    count: "20 Scanned Acts (22 Records)",
    scope: "Statutory & Quantitative",
    featured: true,
  },
  {
    id: "AP",
    shortName: "Andhra Pradesh",
    label: "Andhra Pradesh Assembly",
    count: "12 Acts Enacted",
    scope: "Statutory Coverage",
  },
  {
    id: "KA",
    shortName: "Karnataka",
    label: "Karnataka Legislature",
    count: "11 Acts Enacted",
    scope: "Statutory Coverage",
  },
  {
    id: "KL",
    shortName: "Kerala",
    label: "Kerala Assembly",
    count: "11 Acts Enacted",
    scope: "Statutory Coverage",
  },
  {
    id: "TS",
    shortName: "Telangana",
    label: "Telangana Legislature",
    count: "10 Acts Enacted",
    scope: "Statutory Coverage",
  },
];

export interface WatchlistBillOption {
  id: string;
  title: string;
  type: string;
  group: "CENTRAL" | "STATE";
  sector: string;
}

export const WATCHLIST_BILLS: WatchlistBillOption[] = [
  {
    id: "bill_01_telecom_2023",
    title: "Telecommunications Act 2023",
    type: "Central",
    group: "CENTRAL",
    sector: "Telecom & Satcom",
  },
  {
    id: "bill_02_dpdp_2023",
    title: "Digital Personal Data Protection Act 2023",
    type: "Central",
    group: "CENTRAL",
    sector: "Tech & Information",
  },
  {
    id: "bill_04_mines_minerals_2023",
    title: "Mines and Minerals Amendment 2023",
    type: "Central",
    group: "CENTRAL",
    sector: "Mining & Resources",
  },
  {
    id: "ts_act_2024_03",
    title: "Telangana Electricity Regulation Act 2024",
    type: "State (TS)",
    group: "STATE",
    sector: "Power & Utilities",
  },
  {
    id: "ka_act_2024_01",
    title: "Karnataka Gig Workers Welfare Act 2024",
    type: "State (KA)",
    group: "STATE",
    sector: "Labor & Platform",
  },
];

export const DIGEST_OPTIONS = [
  {
    id: "REAL_TIME",
    label: "Real-time",
    desc: "Immediate delivery as bill milestones and gazettes publish.",
  },
  {
    id: "DAILY",
    label: "Daily Digest",
    desc: "Consolidated morning brief of watchlist developments.",
  },
  {
    id: "WEEKLY",
    label: "Weekly Brief",
    desc: "Executive Friday synthesis across tracked jurisdictions.",
  },
];

// ---------------------------------------------------------------------------
// Minimal Institutional Geometric Icons (Zero Emojis)
// ---------------------------------------------------------------------------

function CheckIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 13l4 4L19 7" />
    </svg>
  );
}

function PersonaIcon({ kind }: { kind: PersonaOption["iconKey"] }) {
  switch (kind) {
    case "investor":
      return (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 3v18h18" />
          <path d="M7 15l4-4 3 3 6-7" />
          <path d="M16 7h4v4" />
        </svg>
      );
    case "business":
      return (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 21h18" />
          <path d="M5 21V7l7-4 7 4v14" />
          <path d="M9 21v-4h6v4" />
          <path d="M9 11h.01M15 11h.01" />
        </svg>
      );
    case "analyst":
      return (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="M8 13h8M8 17h5" />
        </svg>
      );
    case "public":
      return (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v18" />
          <path d="M5 7h14" />
          <path d="M5 7l-2.5 5a3 3 0 0 0 5 0L5 7Z" />
          <path d="M19 7l-2.5 5a3 3 0 0 0 5 0L19 7Z" />
          <path d="M8 21h8" />
        </svg>
      );
  }
}

function SurfaceIcon({ kind }: { kind: "command" | "explorer" | "predictions" | "ai" }) {
  switch (kind) {
    case "command":
      return (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "explorer":
      return (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.35-4.35" />
          <path d="M8 11h6" />
        </svg>
      );
    case "predictions":
      return (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 17l6-6 4 4 8-8" />
          <path d="M17 7h4v4" />
        </svg>
      );
    case "ai":
      return (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
          <path d="M19 17l.9 2.1L22 20l-2.1.9L19 23l-.9-2.1L16 20l2.1-.9L19 17z" />
        </svg>
      );
  }
}

// ---------------------------------------------------------------------------
// Props Interface
// ---------------------------------------------------------------------------

export interface OnboardingStageContentProps {
  step: number;
  state: OnboardingState;
  errorMsg: string | null;
  saving: boolean;
  verifiedOrg: VerifiedOrganizationInfo | null;
  onUpdateState: (patch: Partial<OnboardingState>) => void;
  onToggleJurisdiction: (code: string) => void;
  onSelectAllJurisdictions: () => void;
  onToggleBill: (id: string) => void;
  onReviewSetup: () => void;
  onEnterCommandCenter: () => void;
}

// ---------------------------------------------------------------------------
// Stage Views Component
// ---------------------------------------------------------------------------

export function OnboardingStageContent({
  step,
  state,
  errorMsg,
  saving,
  verifiedOrg,
  onUpdateState,
  onToggleJurisdiction,
  onSelectAllJurisdictions,
  onToggleBill,
  onReviewSetup,
  onEnterCommandCenter,
}: OnboardingStageContentProps) {
  const formatDigestLabel = (code: string) => {
    const match = DIGEST_OPTIONS.find((d) => d.id === code);
    return match ? match.label : code;
  };

  const formatPersonaSummary = (persona: string) => {
    const match = PERSONA_OPTIONS.find(
      (p) =>
        p.id === persona ||
        p.roleTitle === persona ||
        normalizePersona(p.id) === normalizePersona(persona)
    );
    return match ? `${match.roleTitle} · ${match.category}` : persona;
  };

  const formatJurisdictionShort = (code: string) => {
    const match = JURISDICTION_OPTIONS.find((j) => j.id === code);
    return match ? match.shortName : code;
  };

  const selectedBillObjects = WATCHLIST_BILLS.filter((b) =>
    state.selectedBills.includes(b.id)
  );

  // Validation Banner Helper
  const renderValidationBanner = () =>
    errorMsg ? (
      <div
        className="ob-error-enter mb-5 px-[16px] py-3 rounded-xl bg-rose-950/65 border border-rose-500/35 text-rose-200 text-[13px] flex items-center gap-2.5 backdrop-blur-md"
        role="alert"
        aria-live="polite"
        data-testid="onboarding-validation-error"
      >
        <svg
          className="w-[16px] h-[16px] text-rose-400 flex-shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v4M12 16h.01" strokeLinecap="round" />
        </svg>
        <span>{errorMsg}</span>
      </div>
    ) : null;

  // =========================================================================
  // STAGE 01 — WELCOME & PLATFORM INTRODUCTION (Open Full-Screen Editorial)
  // =========================================================================
  if (step === 1) {
    const pillars = [
      {
        title: "Econometric Event Studies",
        metric: "47 NSE/BSE Securities · 5 Horizons",
        desc: "Pre-computed historical market impact across liquid Indian equities grounded in primary Parliamentary records.",
        icon: <SurfaceIcon kind="predictions" />,
      },
      {
        title: "State Statutory Intelligence",
        metric: "AP, KA, KL & TS · 44 Enacted Acts",
        desc: "Comprehensive sub-national legislation governed by strict zero-stock-prediction statutory firewall enforcement.",
        icon: <PersonaIcon kind="business" />,
      },
      {
        title: "Grounded Legislative Dossiers",
        metric: "20 Central Acts · 4,700 Predictions",
        desc: "Section-level provisions, corporate exposure networks, and provenance-backed analysis in one institutional workspace.",
        icon: <PersonaIcon kind="analyst" />,
      },
    ];

    return (
      <section
        className="w-full max-w-4xl mx-auto flex flex-col items-center text-center"
        data-testid="onboarding-stage-1"
      >
        <div className="ob-heading-reveal max-w-2xl">
          <p className="text-[13px] font-medium text-[#8b9aff] tracking-[0.02em] mb-3">
            Institutional Legislative Intelligence
          </p>
          <h1 className="text-[30px] sm:text-[40px] lg:text-[44px] font-semibold text-[#ededf3] tracking-[-0.03em] leading-[1.12] [text-shadow:0_2px_28px_rgba(8,8,8,0.85)]">
            India&apos;s Legislative Intelligence Engine
          </h1>
        </div>

        <p className="ob-subtitle-reveal mt-[16px] max-w-2xl text-[15px] sm:text-[16px] text-[#c3c3cc] leading-[1.6] [text-shadow:0_1px_18px_rgba(8,8,8,0.8)]">
          Configure your institutional workspace to explore 20 Central Parliament Acts (22 records),
          44 State Enacted Acts, 47 quantitative securities, and 4,700 statistical predictions.
        </p>

        {renderValidationBanner()}

        <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-[16px] mt-[32px] sm:mt-10 text-left">
          {pillars.map((pillar, idx) => (
            <div
              key={pillar.title}
              style={{ "--ob-idx": idx } as React.CSSProperties}
              className="ob-item-reveal ob-glass-surface rounded-2xl p-5 flex flex-col justify-between gap-[16px]"
            >
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#5266eb]/15 border border-[#5266eb]/30 text-[#97a5ff] flex items-center justify-center mb-[16px]">
                  {pillar.icon}
                </div>
                <h2 className="text-[15px] font-semibold text-[#ededf3] tracking-[-0.015em]">
                  {pillar.title}
                </h2>
                <p className="mt-2 text-[13px] text-[#c3c3cc] leading-[1.55]">
                  {pillar.desc}
                </p>
              </div>
              <div className="pt-3 border-t border-white/[0.07] text-[12px] text-[#8f9eff] font-medium tabular-nums">
                {pillar.metric}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  // =========================================================================
  // STAGE 02 — ORGANIZATION PROFILE SETUP (Clean Editorial Form Composition)
  // =========================================================================
  if (step === 2) {
    const isNameInvalid = Boolean(
      errorMsg && (!state.orgName || state.orgName.trim().length < 2)
    );

    return (
      <section
        className="w-full max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-[32px] lg:gap-[48px] items-center"
        data-testid="onboarding-stage-2"
      >
        {/* Editorial Left Narrative */}
        <div className="lg:col-span-5 text-left">
          <div className="ob-heading-reveal">
            <p className="text-[13px] font-medium text-[#8b9aff] mb-2.5">
              Workspace Identity
            </p>
            <h2 className="text-[28px] sm:text-[34px] font-semibold text-[#ededf3] tracking-[-0.025em] leading-[1.15] [text-shadow:0_2px_24px_rgba(8,8,8,0.85)]">
              Organization Profile
            </h2>
          </div>

          <p className="ob-subtitle-reveal mt-3.5 text-[15px] text-[#c3c3cc] leading-[1.6]">
            Configure default reporting templates and institutional decision metrics for your firm.
          </p>

          <div
            style={{ "--ob-idx": 0 } as React.CSSProperties}
            className="ob-item-reveal mt-6 pt-5 border-t border-white/[0.08] space-y-2.5 text-[13px] text-[#c3c3cc]"
          >
            <div className="flex items-center gap-2.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#5266eb]" />
              <span>Synchronized with your tenant organization settings</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#5266eb]" />
              <span>Editable anytime from Workspace Settings</span>
            </div>
          </div>
        </div>

        {/* Refined Translucent Form Surface */}
        <div
          style={{ "--ob-idx": 1 } as React.CSSProperties}
          className="lg:col-span-7 ob-item-reveal ob-glass-surface rounded-2xl p-6 sm:p-7"
        >
          {renderValidationBanner()}

          <div className="space-y-5">
            {/* Organization Name */}
            <div>
              <label
                htmlFor="org-name-input"
                className="block text-[13px] font-medium text-[#ededf3] mb-2"
              >
                Organization / Firm Name
              </label>
              <input
                id="org-name-input"
                type="text"
                value={state.orgName}
                aria-invalid={isNameInvalid}
                data-invalid={isNameInvalid ? "true" : undefined}
                onChange={(e) => onUpdateState({ orgName: e.target.value })}
                placeholder="e.g. Acme Capital Partners"
                className="ob-input w-full h-11 px-[16px] rounded-xl text-[14px]"
              />
              <p className="mt-1.5 text-[12px] text-[#70707d]">
                Displayed across workspace briefings and exported regulatory reports.
              </p>
            </div>

            {/* Primary Domain / Sector Focus */}
            <div>
              <label
                htmlFor="industry-focus-select"
                className="block text-[13px] font-medium text-[#ededf3] mb-2"
              >
                Primary Domain / Sector Focus
              </label>
              <div className="relative">
                <select
                  id="industry-focus-select"
                  value={state.industryFocus}
                  onChange={(e) =>
                    onUpdateState({ industryFocus: e.target.value })
                  }
                  className="ob-input w-full h-11 pl-[16px] pr-10 rounded-xl text-[14px] appearance-none cursor-pointer"
                >
                  {INDUSTRY_FOCUS_OPTIONS.map((option) => (
                    <option
                      key={option}
                      value={option}
                      className="bg-[#171721] text-[#ededf3]"
                    >
                      {option}
                    </option>
                  ))}
                </select>
                <svg
                  className="w-[16px] h-[16px] text-[#c3c3cc] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </div>
            </div>

            {/* Estimated Team Size */}
            <div>
              <span className="block text-[13px] font-medium text-[#ededf3] mb-2">
                Estimated Team Size
              </span>
              <div className="grid grid-cols-3 gap-2.5">
                {TEAM_SIZE_OPTIONS.map((size) => {
                  const selected = state.teamSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      aria-pressed={selected}
                      data-selected={selected ? "true" : "false"}
                      onClick={() => onUpdateState({ teamSize: size })}
                      className={cn(
                        "ob-glass-card h-11 px-3 rounded-xl text-[13px] font-medium flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5266eb]",
                        selected ? "text-[#ededf3] font-semibold" : "text-[#c3c3cc]"
                      )}
                    >
                      <span>{size} analysts</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // STAGE 03 — ROLE & ANALYTICAL PERSONA SELECTION (Rich 2x2 Card Grid)
  // =========================================================================
  if (step === 3) {
    return (
      <section
        className="w-full max-w-5xl mx-auto"
        data-testid="onboarding-stage-3"
      >
        <div className="text-center max-w-2xl mx-auto mb-5">
          <div className="ob-heading-reveal">
            <p className="text-[13px] font-medium text-[#8b9aff] mb-1.5">
              Analytical Perspective
            </p>
            <h2 className="text-[28px] sm:text-[34px] font-semibold text-[#ededf3] tracking-[-0.025em] leading-[1.15] [text-shadow:0_2px_24px_rgba(8,8,8,0.85)]">
              Select Your Persona
            </h2>
          </div>
          <p className="ob-subtitle-reveal mt-2 text-[15px] text-[#c3c3cc] leading-[1.55]">
            Choose the primary workflow to tailor your workspace prioritization and briefing framing.
          </p>
        </div>

        <div className="max-w-3xl mx-auto">{renderValidationBanner()}</div>

        <div
          className="grid grid-cols-1 md:grid-cols-2 gap-[14px]"
          aria-label="Analytical Persona"
        >
          {PERSONA_OPTIONS.map((p, idx) => {
            const isSelected =
              state.persona === p.id ||
              state.persona === p.roleTitle ||
              state.persona === p.category ||
              normalizePersona(state.persona) === normalizePersona(p.id);

            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={isSelected}
                data-selected={isSelected ? "true" : "false"}
                data-testid={`persona-card-${p.iconKey}`}
                style={{ "--ob-idx": idx } as React.CSSProperties}
                onClick={() => onUpdateState({ persona: p.id })}
                className="ob-item-reveal ob-glass-card rounded-2xl p-[18px] sm:p-5 text-left flex flex-col justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5266eb]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div
                        className={cn(
                          "w-10 h-10 rounded-xl flex items-center justify-center border transition-colors",
                          isSelected
                            ? "bg-[#5266eb]/25 border-[#5266eb]/55 text-[#ededf3]"
                            : "bg-white/[0.04] border-white/[0.09] text-[#c3c3cc]"
                        )}
                      >
                        <PersonaIcon kind={p.iconKey} />
                      </div>
                      <div>
                        <div className="text-[16px] font-semibold text-[#ededf3] tracking-[-0.015em] leading-snug">
                          {p.roleTitle}
                        </div>
                        <div className="text-[12px] text-[#8f9eff] font-medium mt-0.5">
                          {p.category}
                        </div>
                      </div>
                    </div>

                    {/* Selection check circle */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 transition-all duration-200",
                        isSelected
                          ? "bg-[#5266eb] text-white ob-check-reveal"
                          : "border border-white/20 bg-transparent"
                      )}
                    >
                      {isSelected && <CheckIcon className="w-3 h-3" />}
                    </span>
                  </div>

                  <p className="mt-3.5 text-[13.5px] text-[#c3c3cc] leading-[1.55]">
                    {p.desc}
                  </p>
                </div>

                <div className="pt-3 border-t border-white/[0.07] text-[12px] text-[#70707d]">
                  {p.focusHint}
                </div>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  // =========================================================================
  // STAGE 04 — JURISDICTION COVERAGE (Interactive Featured + 2x2 Grid)
  // =========================================================================
  if (step === 4) {
    const centralOption = JURISDICTION_OPTIONS[0];
    const stateOptions = JURISDICTION_OPTIONS.slice(1);
    const allSelected =
      state.selectedJurisdictions.length === JURISDICTION_OPTIONS.length;

    const renderJurisdictionCard = (
      j: JurisdictionOption,
      idx: number,
      featured = false
    ) => {
      const selected = state.selectedJurisdictions.includes(j.id);
      return (
        <div
          key={j.id}
          role="checkbox"
          tabIndex={0}
          aria-checked={selected}
          aria-label={`${j.label}, ${j.count}, ${j.scope}`}
          data-selected={selected ? "true" : "false"}
          data-testid={`jurisdiction-card-${j.id}`}
          style={{ "--ob-idx": idx } as React.CSSProperties}
          onClick={() => onToggleJurisdiction(j.id)}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              onToggleJurisdiction(j.id);
            }
          }}
          className={cn(
            "ob-item-reveal ob-glass-card rounded-2xl cursor-pointer flex items-center justify-between gap-[16px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5266eb]",
            featured ? "p-5 sm:px-6" : "p-[18px] sm:p-5"
          )}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[15px] sm:text-[16px] font-semibold text-[#ededf3] tracking-[-0.015em]">
                {j.label}
              </span>
              <span
                className={cn(
                  "text-[11px] font-medium px-2.5 py-0.5 rounded-full border",
                  featured
                    ? "bg-[#5266eb]/15 text-[#a7b3ff] border-[#5266eb]/35"
                    : "bg-white/[0.04] text-[#c3c3cc] border-white/[0.10]"
                )}
              >
                {j.scope}
              </span>
            </div>
            <p className="mt-1 text-[13px] text-[#70707d]">{j.count}</p>
          </div>

          <div className="flex items-center flex-shrink-0">
            <span
              aria-hidden="true"
              className={cn(
                "w-5 h-5 rounded-md flex items-center justify-center transition-all duration-200",
                selected
                  ? "bg-[#5266eb] border border-[#7283f5] text-white ob-check-reveal"
                  : "border border-white/25 bg-[#171721]/60"
              )}
            >
              {selected && <CheckIcon className="w-3.5 h-3.5" />}
            </span>
          </div>
        </div>
      );
    };

    return (
      <section
        className="w-full max-w-4xl mx-auto"
        data-testid="onboarding-stage-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-[16px] mb-6">
          <div className="text-left">
            <div className="ob-heading-reveal">
              <p className="text-[13px] font-medium text-[#8b9aff] mb-2">
                Legislative Scope
              </p>
              <h2 className="text-[28px] sm:text-[34px] font-semibold text-[#ededf3] tracking-[-0.025em] leading-[1.15] [text-shadow:0_2px_24px_rgba(8,8,8,0.85)]">
                Jurisdiction Coverage
              </h2>
            </div>
            <p className="ob-subtitle-reveal mt-2.5 text-[15px] text-[#c3c3cc] leading-[1.55]">
              Select parliamentary and state jurisdictions to track in your workspace feeds.
            </p>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-end flex-shrink-0">
            <span className="text-[13px] text-[#c3c3cc] tabular-nums">
              {state.selectedJurisdictions.length} of {JURISDICTION_OPTIONS.length} selected
            </span>
            {!allSelected && (
              <button
                type="button"
                onClick={onSelectAllJurisdictions}
                className="text-[13px] font-medium text-[#8f9eff] hover:text-[#b4bfff] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5266eb] rounded px-1.5 py-0.5"
              >
                Select all
              </button>
            )}
          </div>
        </div>

        {renderValidationBanner()}

        <div className="space-y-3.5">
          {/* Featured Central Parliament Card */}
          {renderJurisdictionCard(centralOption, 0, true)}

          {/* 4 State Assemblies Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {stateOptions.map((j, idx) => renderJurisdictionCard(j, idx + 1, false))}
          </div>
        </div>

        <p className="mt-[16px] text-[12.5px] text-[#70707d] text-left">
          Central Parliament acts include econometric event-study models; state assembly coverage remains strictly qualitative with zero stock predictions.
        </p>
      </section>
    );
  }

  // =========================================================================
  // STAGE 05 — INITIAL WATCHLIST CREATION (Organized Entity Groups)
  // =========================================================================
  if (step === 5) {
    const centralBills = WATCHLIST_BILLS.filter((b) => b.group === "CENTRAL");
    const stateBills = WATCHLIST_BILLS.filter((b) => b.group === "STATE");

    const renderBillCard = (b: WatchlistBillOption, idx: number) => {
      const selected = state.selectedBills.includes(b.id);
      return (
        <div
          key={b.id}
          role="checkbox"
          tabIndex={0}
          aria-checked={selected}
          aria-label={`${b.title}, ${b.type}, ${b.sector}`}
          data-selected={selected ? "true" : "false"}
          data-testid={`watchlist-bill-${b.id}`}
          style={{ "--ob-idx": idx } as React.CSSProperties}
          onClick={() => onToggleBill(b.id)}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              onToggleBill(b.id);
            }
          }}
          className="ob-item-reveal ob-glass-card rounded-2xl p-[18px] sm:p-5 flex flex-col justify-between gap-3.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5266eb]"
        >
          <div className="flex items-start justify-between gap-3">
            <span
              className={cn(
                "text-[11px] font-medium px-2.5 py-0.5 rounded-full border",
                b.group === "CENTRAL"
                  ? "bg-[#5266eb]/15 text-[#a7b3ff] border-[#5266eb]/30"
                  : "bg-white/[0.04] text-[#c3c3cc] border-white/[0.10]"
              )}
            >
              {b.type}
            </span>

            <span
              aria-hidden="true"
              className={cn(
                "w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0 transition-all duration-200",
                selected
                  ? "bg-[#5266eb] border border-[#7283f5] text-white ob-check-reveal"
                  : "border border-white/25 bg-[#171721]/60"
              )}
            >
              {selected && <CheckIcon className="w-3.5 h-3.5" />}
            </span>
          </div>

          <div>
            <div className="text-[15px] font-semibold text-[#ededf3] tracking-[-0.015em] leading-snug">
              {b.title}
            </div>
            <div className="mt-1.5 text-[12.5px] text-[#70707d]">{b.sector}</div>
          </div>
        </div>
      );
    };

    return (
      <section
        className="w-full max-w-5xl mx-auto"
        data-testid="onboarding-stage-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-[16px] mb-6">
          <div className="text-left">
            <div className="ob-heading-reveal">
              <p className="text-[13px] font-medium text-[#8b9aff] mb-2">
                Priority Monitoring
              </p>
              <h2 className="text-[28px] sm:text-[34px] font-semibold text-[#ededf3] tracking-[-0.025em] leading-[1.15] [text-shadow:0_2px_24px_rgba(8,8,8,0.85)]">
                Create Starter Watchlist
              </h2>
            </div>
            <p className="ob-subtitle-reveal mt-2.5 text-[15px] text-[#c3c3cc] leading-[1.55]">
              Select landmark legislation to seed your organization&apos;s first regulatory watchlist.
            </p>
          </div>

          <div className="text-[13px] text-[#c3c3cc] tabular-nums self-start sm:self-end flex-shrink-0">
            {state.selectedBills.length}{" "}
            {state.selectedBills.length === 1 ? "act" : "acts"} selected
          </div>
        </div>

        {renderValidationBanner()}

        <div className="space-y-5">
          <div>
            <h3 className="text-[12.5px] font-medium text-[#70707d] mb-2.5 text-left">
              Central Legislation
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {centralBills.map((b, idx) => renderBillCard(b, idx))}
            </div>
          </div>

          <div>
            <h3 className="text-[12.5px] font-medium text-[#70707d] mb-2.5 text-left">
              State Enactments
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {stateBills.map((b, idx) => renderBillCard(b, idx + 3))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // STAGE 06 — ALERT PREFERENCES & DIGEST FREQUENCY (Clear Grouped Controls)
  // =========================================================================
  if (step === 6) {
    return (
      <section
        className="w-full max-w-3xl mx-auto"
        data-testid="onboarding-stage-6"
      >
        <div className="text-center max-w-xl mx-auto mb-7">
          <div className="ob-heading-reveal">
            <p className="text-[13px] font-medium text-[#8b9aff] mb-2">
              Delivery Cadence
            </p>
            <h2 className="text-[28px] sm:text-[34px] font-semibold text-[#ededf3] tracking-[-0.025em] leading-[1.15] [text-shadow:0_2px_24px_rgba(8,8,8,0.85)]">
              Notification &amp; Digest Frequency
            </h2>
          </div>
          <p className="ob-subtitle-reveal mt-3 text-[15px] text-[#c3c3cc] leading-[1.6]">
            Choose how frequently Seance delivers updates for regulatory events affecting your watchlist.
          </p>
        </div>

        {renderValidationBanner()}

        <div className="space-y-6">
          {/* Group 1: Schedule Cards */}
          <div>
            <span className="block text-[13px] font-medium text-[#c3c3cc] mb-3 text-left">
              Executive Digest Schedule
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {DIGEST_OPTIONS.map((d, idx) => {
                const selected = state.digestFrequency === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={selected}
                    data-selected={selected ? "true" : "false"}
                    style={{ "--ob-idx": idx } as React.CSSProperties}
                    onClick={() => onUpdateState({ digestFrequency: d.id })}
                    className="ob-item-reveal ob-glass-card rounded-2xl p-[18px] sm:p-5 text-left flex flex-col justify-between gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5266eb]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[15px] font-semibold text-[#ededf3]">
                        {d.label}
                      </span>
                      <span
                        aria-hidden="true"
                        className={cn(
                          "w-[18px] h-[18px] rounded-full flex items-center justify-center transition-all flex-shrink-0",
                          selected
                            ? "bg-[#5266eb] text-white ob-check-reveal"
                            : "border border-white/25"
                        )}
                      >
                        {selected && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        )}
                      </span>
                    </div>
                    <p className="text-[12.5px] text-[#c3c3cc] leading-[1.5]">
                      {d.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Group 2: Delivery Channels */}
          <div
            style={{ "--ob-idx": 3 } as React.CSSProperties}
            className="ob-item-reveal ob-glass-surface rounded-2xl divide-y divide-white/[0.08]"
          >
            {/* In-App Alerts Toggle */}
            <label
              htmlFor="in-app-alerts-toggle"
              className="flex items-center justify-between gap-[16px] p-5 cursor-pointer"
            >
              <div className="text-left">
                <div className="text-[15px] font-medium text-[#ededf3]">
                  In-App Notification Center
                </div>
                <p className="mt-0.5 text-[13px] text-[#70707d]">
                  Live legislative alerts in your workspace notification center.
                </p>
              </div>
              <div className="relative flex-shrink-0">
                <input
                  id="in-app-alerts-toggle"
                  type="checkbox"
                  checked={state.inAppAlerts}
                  onChange={(e) =>
                    onUpdateState({ inAppAlerts: e.target.checked })
                  }
                  className="sr-only peer"
                />
                <div className="w-11 h-6 rounded-full bg-[#272735] border border-white/15 peer-checked:bg-[#5266eb] peer-checked:border-[#7283f5] peer-focus-visible:ring-2 peer-focus-visible:ring-[#5266eb] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#171721] transition-colors" />
                <div className="w-[18px] h-[18px] rounded-full bg-white shadow-sm absolute top-[3px] left-[3px] peer-checked:translate-x-[20px] transition-transform duration-200" />
              </div>
            </label>

            {/* Outbound Email Row (honestly disabled) */}
            <div className="flex items-center justify-between gap-[16px] p-5 opacity-65">
              <div className="text-left">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px] font-medium text-[#ededf3]">
                    Outbound Email Delivery
                  </span>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/[0.06] text-[#c3c3cc] border border-white/[0.10]">
                    Requires SMTP setup
                  </span>
                </div>
                <p className="mt-0.5 text-[13px] text-[#70707d]">
                  Connect an organizational mail gateway in Settings to enable email digests.
                </p>
              </div>
              <input
                type="checkbox"
                disabled
                checked={false}
                aria-label="Outbound Email Delivery (Unavailable until SMTP is configured)"
                className="h-[16px] w-[16px] rounded border-white/15 bg-[#171721] opacity-40 cursor-not-allowed flex-shrink-0"
              />
            </div>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // STAGE 07 — PLATFORM CAPABILITIES OVERVIEW (2x2 Architectural Preview)
  // =========================================================================
  if (step === 7) {
    const surfaces = [
      {
        title: "Command Center",
        desc: "Unified workspace bringing together your watchlists, active developments, and prioritized signals.",
        detail: `Tailored for ${formatPersonaSummary(state.persona)}`,
        icon: "command" as const,
      },
      {
        title: "Legislative Explorer",
        desc: "Faceted multi-jurisdiction search across 66 parliamentary and state acts, amendments, and 70 corporations.",
        detail: `${state.selectedJurisdictions.length} tracked jurisdictions active`,
        icon: "explorer" as const,
      },
      {
        title: "Predictions Engine",
        desc: "4,700 econometric event-study predictions for Central Parliament acts across 47 listed NSE/BSE securities.",
        detail: "Zero-leakage firewall on State legislation",
        icon: "predictions" as const,
      },
      {
        title: "Grounded AI Analyst",
        desc: "Ask analytical questions grounded directly in primary statutory text and verified corporate exposure mappings.",
        detail: "Citation-linked legislative provenance",
        icon: "ai" as const,
      },
    ];

    return (
      <section
        className="w-full max-w-5xl mx-auto"
        data-testid="onboarding-stage-7"
      >
        <div className="text-center max-w-2xl mx-auto mb-7">
          <div className="ob-heading-reveal">
            <p className="text-[13px] font-medium text-[#8b9aff] mb-2">
              Workspace Architecture
            </p>
            <h2 className="text-[28px] sm:text-[36px] font-semibold text-[#ededf3] tracking-[-0.025em] leading-[1.15] [text-shadow:0_2px_24px_rgba(8,8,8,0.85)]">
              Platform Capabilities Overview
            </h2>
          </div>
          <p className="ob-subtitle-reveal mt-3 text-[15px] text-[#c3c3cc] leading-[1.6]">
            Four integrated intelligence surfaces configured around your organization&apos;s mandate.
          </p>
        </div>

        {renderValidationBanner()}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px]">
          {surfaces.map((surface, idx) => (
            <div
              key={surface.title}
              style={{ "--ob-idx": idx } as React.CSSProperties}
              className="ob-item-reveal ob-glass-surface rounded-2xl p-5 sm:p-6 text-left flex flex-col justify-between gap-[16px] hover:border-white/[0.16] transition-colors"
            >
              <div>
                <div className="flex items-center gap-3.5 mb-3">
                  <div className="w-10 h-10 rounded-xl bg-[#5266eb]/15 border border-[#5266eb]/30 text-[#97a5ff] flex items-center justify-center flex-shrink-0">
                    <SurfaceIcon kind={surface.icon} />
                  </div>
                  <h3 className="text-[16px] font-semibold text-[#ededf3] tracking-[-0.015em]">
                    {surface.title}
                  </h3>
                </div>
                <p className="text-[13.5px] text-[#c3c3cc] leading-[1.6]">
                  {surface.desc}
                </p>
              </div>
              <div className="pt-3 border-t border-white/[0.07] text-[12px] text-[#8f9eff] font-medium">
                {surface.detail}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  // =========================================================================
  // STAGE 08 — WORKSPACE READY (Immersive Completion Experience — PART 8)
  // =========================================================================
  const alertSummary = `${formatDigestLabel(state.digestFrequency)} · ${
    state.inAppAlerts ? "In-App Alerts Enabled" : "In-App Alerts Off"
  }`;

  return (
    <section
      className="w-full max-w-3xl mx-auto flex flex-col items-center text-center"
      data-testid="onboarding-stage-8"
    >
      {/* Refined Animated Confirmation Mark */}
      <div
        className="w-14 h-14 rounded-full bg-[#5266eb]/14 border border-[#5266eb]/35 flex items-center justify-center mb-5 shadow-[0_8px_32px_-8px_rgba(82,102,235,0.45)]"
        aria-hidden="true"
      >
        <svg className="w-9 h-9" viewBox="0 0 56 56" fill="none">
          <circle
            cx="28"
            cy="28"
            r="26"
            stroke="#5266eb"
            strokeWidth="2"
            strokeLinecap="round"
            className="ob-confirm-ring"
          />
          <path
            d="M19 28.5L25.2 34.5L37.5 22"
            stroke="#ededf3"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="ob-confirm-check"
          />
        </svg>
      </div>

      {/* Editorial Headline & Supporting Copy (PART 8 exact direction) */}
      <div className="ob-heading-reveal max-w-xl">
        <h1 className="text-[32px] sm:text-[42px] font-semibold text-[#ededf3] tracking-[-0.03em] leading-[1.12] [text-shadow:0_2px_28px_rgba(8,8,8,0.85)]">
          Your workspace is ready.
        </h1>
      </div>

      <p className="ob-subtitle-reveal mt-3.5 max-w-xl text-[15px] sm:text-[16px] text-[#c3c3cc] leading-[1.6] [text-shadow:0_1px_18px_rgba(8,8,8,0.8)]">
        Your Seance workspace has been configured. You&apos;re ready to explore the legislative
        intelligence that matters to you.
      </p>

      <div className="w-full mt-[16px]">{renderValidationBanner()}</div>

      {/* Compact, Meaningful Workspace Configuration Summary */}
      <div
        style={{ "--ob-idx": 0 } as React.CSSProperties}
        className="ob-item-reveal ob-glass-surface w-full rounded-2xl p-5 sm:p-6 mt-5 text-left"
        data-testid="workspace-ready-summary"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-[32px] gap-y-[18px]">
          {/* Organization */}
          <div className="pb-3.5 border-b border-white/[0.07]">
            <div className="text-[12px] text-[#70707d] mb-1">Organization</div>
            <div className="text-[15px] font-semibold text-[#ededf3] leading-snug">
              {state.orgName}
            </div>
            <div className="text-[12.5px] text-[#c3c3cc] mt-0.5">
              {state.industryFocus} · {state.teamSize} analysts
            </div>
          </div>

          {/* Selected Persona */}
          <div className="pb-3.5 border-b border-white/[0.07]">
            <div className="text-[12px] text-[#70707d] mb-1">Selected Persona</div>
            <div className="text-[15px] font-semibold text-[#ededf3] leading-snug">
              {formatPersonaSummary(state.persona)}
            </div>
            <div className="text-[12.5px] text-[#c3c3cc] mt-0.5">
              Personalized workspace layout &amp; briefing priority
            </div>
          </div>

          {/* Jurisdiction Coverage */}
          <div className="pb-3.5 sm:pb-0 border-b sm:border-b-0 border-white/[0.07]">
            <div className="text-[12px] text-[#70707d] mb-1.5">
              Jurisdiction Coverage
            </div>
            <div className="flex flex-wrap gap-1.5">
              {state.selectedJurisdictions.map((code) => (
                <span
                  key={code}
                  className="text-[12px] font-medium px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.10] text-[#ededf3]"
                >
                  {formatJurisdictionShort(code)}
                </span>
              ))}
            </div>
          </div>

          {/* Monitored Entities & Notifications */}
          <div className="space-y-3">
            <div>
              <div className="text-[12px] text-[#70707d] mb-0.5">
                Monitored Entities
              </div>
              <div className="text-[14px] font-medium text-[#ededf3]">
                {selectedBillObjects.length > 0
                  ? `${selectedBillObjects.length} landmark ${
                      selectedBillObjects.length === 1 ? "act" : "acts"
                    }`
                  : "No initial acts selected"}
              </div>
              {selectedBillObjects.length > 0 && (
                <div className="text-[12px] text-[#c3c3cc] mt-0.5 line-clamp-1">
                  {selectedBillObjects.map((b) => b.title).join(", ")}
                </div>
              )}
            </div>

            <div>
              <div className="text-[12px] text-[#70707d] mb-0.5">
                Notification Preferences
              </div>
              <div className="text-[14px] font-medium text-[#ededf3]">
                {alertSummary}
              </div>
            </div>
          </div>
        </div>

        {/* Truthful, restrained user-facing confirmation strip (zero invented telemetry) */}
        <div className="mt-5 pt-[16px] border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-[#c3c3cc]">
          <div className="flex items-center gap-2">
            <span className="w-[18px] h-[18px] rounded-full bg-[#5266eb]/20 text-[#8f9eff] flex items-center justify-center flex-shrink-0">
              <CheckIcon className="w-2.5 h-2.5" />
            </span>
            <span>
              {verifiedOrg?.status === "ACTIVE"
                ? "Organization workspace connected"
                : "Workspace configuration ready"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-[18px] h-[18px] rounded-full bg-[#5266eb]/20 text-[#8f9eff] flex items-center justify-center flex-shrink-0">
              <CheckIcon className="w-2.5 h-2.5" />
            </span>
            <span>
              {state.selectedBills.length > 0
                ? "Priority watchlist ready for Command Center"
                : "You can add watchlists anytime in Command Center"}
            </span>
          </div>
        </div>
      </div>

      {/* Primary & Secondary Finale Actions */}
      <div
        style={{ "--ob-idx": 1 } as React.CSSProperties}
        className="ob-item-reveal mt-7 flex flex-col-reverse sm:flex-row items-center justify-center gap-3 w-full sm:w-auto"
      >
        <button
          type="button"
          onClick={onReviewSetup}
          disabled={saving}
          data-testid="review-setup-btn"
          className="ob-btn-secondary w-full sm:w-auto min-w-[160px] h-[46px] px-6 rounded-xl text-[14px] font-medium cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5266eb]"
        >
          Review Setup
        </button>

        <button
          type="button"
          disabled={saving}
          aria-busy={saving}
          onClick={onEnterCommandCenter}
          data-testid="enter-command-center-btn"
          className="ob-btn-primary w-full sm:w-auto min-w-[232px] h-[46px] px-7 rounded-xl text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8f9eff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#080808]"
        >
          <span>{saving ? "Preparing Workspace…" : "Enter Command Center"}</span>
          {!saving && (
            <svg
              className="w-[16px] h-[16px] flex-shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          )}
        </button>
      </div>
    </section>
  );
}

export default OnboardingStageContent;
