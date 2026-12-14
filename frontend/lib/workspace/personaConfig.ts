/**
 * lib/workspace/personaConfig.ts
 * ==============================
 * Task 1.17 — Persona-Aware Legislative Workspace Configuration & Plain-Language Lexicon.
 *
 * Strictly controls presentation hierarchy, plain-language framing, suggested questions,
 * and priority actions across the 4 canonical stakeholder archetypes:
 *   1. INVESTOR
 *   2. BUSINESS_OWNER
 *   3. ANALYST_RESEARCHER
 *   4. GENERAL_PUBLIC
 *
 * Mandatory invariants:
 * - Persona switching modifies presentation & prioritization ONLY.
 * - Never alters permissions, eligibility, model outputs, predictions, or tenant isolation.
 * - Never presents State bills or Intelligence-only companies as eligible for stock predictions.
 */

import type { CanonicalPersona } from "@/lib/onboarding/handoff";
import type { AIPersona } from "@/types/api";

export const WORKSPACE_PERSONA_STORAGE_KEY = "seance_workspace_persona";

export interface WorkspacePersonaView {
  id: CanonicalPersona;
  shortLabel: string;
  fullLabel: string;
  tagline: string;
  primaryAction: {
    label: string;
    href: string;
    description: string;
  };
  developmentsHeading: string;
  developmentsSubtitle: string;
  riskSubtitle: string;
  aiPersona: AIPersona;
  aiPlaceholder: string;
  aiPrompts: string[];
  metricPriority: Array<"bills" | "companies" | "alerts" | "notifications" | "changes" | "industries">;
  priorities: string[];
  emptyWorkspaceHint: string;
}

export const WORKSPACE_PERSONA_ORDER: CanonicalPersona[] = [
  "INVESTOR",
  "BUSINESS_OWNER",
  "ANALYST_RESEARCHER",
  "GENERAL_PUBLIC",
];

export const WORKSPACE_PERSONA_VIEWS: Record<CanonicalPersona, WorkspacePersonaView> = {
  INVESTOR: {
    id: "INVESTOR",
    shortLabel: "Investor",
    fullLabel: "Investor",
    tagline: "Your watched companies, market-relevant bills, portfolio exposure, and early signals in one place.",
    primaryAction: {
      label: "Portfolio Exposure",
      href: "/portfolio",
      description: "Inspect holdings sensitivity to Central and State legislation",
    },
    developmentsHeading: "Important Developments",
    developmentsSubtitle: "Legislation relevant to your watched companies, sectors, and Central market-impact models.",
    riskSubtitle: "Risk bands, early anticipation signals, and eligible Central security outputs.",
    aiPersona: "INVESTOR",
    aiPlaceholder: "Ask about watched companies, portfolio bills, or alerts...",
    aiPrompts: [
      "What changed in my watchlists?",
      "Which bills may affect my portfolio?",
      "Summarize my unread alerts.",
      "Which watched companies have new legislative exposure?",
    ],
    metricPriority: ["companies", "bills", "alerts", "notifications", "changes", "industries"],
    priorities: [
      "Watched companies",
      "Relevant Central bills",
      "Portfolio legislative exposure",
      "Anticipation & event monitoring",
    ],
    emptyWorkspaceHint: "Track listed companies or Central bills to surface exposure linkages, anticipation signals, and relevant alerts.",
  },
  BUSINESS_OWNER: {
    id: "BUSINESS_OWNER",
    shortLabel: "Business Owner",
    fullLabel: "Business Owner",
    tagline: "Track relevant regulations, compliance obligations, state enactments, and operational impact.",
    primaryAction: {
      label: "Compliance Monitor",
      href: "/latest-bills",
      description: "Track newly introduced Parliamentary and State legislative updates",
    },
    developmentsHeading: "Important Developments",
    developmentsSubtitle: "Central and State legislation shaping regulatory obligations, licensing, and sector rules.",
    riskSubtitle: "Statutory exposure risk categories across monitored legislation and corporate entities.",
    aiPersona: "CORPORATE_POLICY",
    aiPlaceholder: "Ask about compliance obligations, state laws, or sector rules...",
    aiPrompts: [
      "Which new regulations may affect my business?",
      "Are there upcoming compliance requirements?",
      "What State legislative activity affects my watchlists?",
      "Summarize my unread alerts.",
    ],
    metricPriority: ["bills", "alerts", "industries", "notifications", "companies", "changes"],
    priorities: [
      "Statutory obligations",
      "State legislative developments",
      "Operational & supply-chain impact",
      "Compliance monitoring & alerts",
    ],
    emptyWorkspaceHint: "Watch bills, industries, or State assemblies to stay ahead of statutory obligations and regulatory changes.",
  },
  ANALYST_RESEARCHER: {
    id: "ANALYST_RESEARCHER",
    shortLabel: "Analyst / Researcher",
    fullLabel: "Analyst / Researcher",
    tagline: "Access legislative dossiers, statutory analysis, comparative provisions, and auditable model evidence.",
    primaryAction: {
      label: "Browse Bill Dossiers",
      href: "/bills",
      description: "Inspect full bill texts, provisions, and source provenance",
    },
    developmentsHeading: "Important Developments",
    developmentsSubtitle: "Tracked Central and State bills with statutory scope, epistemic labels, and primary provenance.",
    riskSubtitle: "Auditable risk classifications, anticipation diagnostics, and Central event-study eligibility.",
    aiPersona: "POLICY_RESEARCHER",
    aiPlaceholder: "Compare statutory provisions or inspect analytical evidence...",
    aiPrompts: [
      "What changed in my watchlists?",
      "Show the evidence behind this legislative analysis.",
      "Compare key statutory provisions in my tracked bills.",
      "Summarize my unread alerts.",
    ],
    metricPriority: ["bills", "companies", "changes", "alerts", "notifications", "industries"],
    priorities: [
      "Legislative dossiers & full text",
      "Comparative statutory provisions",
      "Quantitative methodology & evidence",
      "Research provenance & audit trails",
    ],
    emptyWorkspaceHint: "Bookmark Central or State bills and entities to organize dossiers, monitor amendments, and audit empirical evidence.",
  },
  GENERAL_PUBLIC: {
    id: "GENERAL_PUBLIC",
    shortLabel: "General Public",
    fullLabel: "General Public",
    tagline: "Understand important new laws in plain language, who may be affected, and verified source records.",
    primaryAction: {
      label: "Explore Legislation",
      href: "/bills",
      description: "Read plain-language summaries and verified official bills",
    },
    developmentsHeading: "Important Developments",
    developmentsSubtitle: "Plain-language overview of active legislation, affected groups, and official parliamentary status.",
    riskSubtitle: "Clear overview of legislative significance and strict boundaries on financial modeling.",
    aiPersona: "GENERAL_PUBLIC",
    aiPlaceholder: "Ask Seance to explain a bill or who may be affected...",
    aiPrompts: [
      "Explain an important new bill in simple language.",
      "Who could be affected by this legislation?",
      "What changed in my watchlists?",
      "Summarize my unread alerts.",
    ],
    metricPriority: ["bills", "changes", "notifications", "alerts", "industries", "companies"],
    priorities: [
      "Plain-language bill explanations",
      "Who may be affected",
      "Important parliamentary milestones",
      "Verified official source records",
    ],
    emptyWorkspaceHint: "Follow bills or your State assembly to get clear, jargon-free updates when legislation progresses.",
  },
};

/**
 * Plain-language + technical glossary definitions for contextual help popovers (Part 6.5).
 */
export interface GlossaryTerm {
  id: string;
  term: string;
  plainLanguage: string;
  technicalDefinition: string;
}

export const GLOSSARY_TERMS: Record<string, GlossaryTerm> = {
  car: {
    id: "car",
    term: "Cumulative Abnormal Return (CAR)",
    plainLanguage:
      "Measures how much a company's stock moved compared to what the broader market was doing around a legislative event.",
    technicalDefinition:
      "Sum of daily OLS market-model abnormal returns across an authoritative event window (e.g., [-1,+1] to [-20,+20]) relative to the benchmark index.",
  },
  anticipation_bias: {
    id: "anticipation_bias",
    term: "Anticipation Bias",
    plainLanguage:
      "Checks whether markets or news started reacting to a bill before it was formally introduced in Parliament.",
    technicalDefinition:
      "Pre-event information diffusion diagnostic combining pre-introduction abnormal return/volume signals and corroborated public disclosures across 940 Central bill-company pairs.",
  },
  confidence_interval: {
    id: "confidence_interval",
    term: "Confidence Interval",
    plainLanguage:
      "The likely range around a statistical estimate — narrower ranges indicate stronger historical consistency.",
    technicalDefinition:
      "Statistical precision interval around estimated abnormal return parameters reflecting estimation-window variance and cross-sectional uncertainty.",
  },
  statutory_exposure: {
    id: "statutory_exposure",
    term: "Statutory Exposure",
    plainLanguage:
      "How directly a law's rules, taxes, licenses, or compliance standards connect to a company or industry.",
    technicalDefinition:
      "Evidence-backed linkage between statutory clauses/policy domains and corporate operating activities, classified as Direct or Indirect across Central and State jurisdictions.",
  },
  model_eligibility: {
    id: "model_eligibility",
    term: "Model Eligibility",
    plainLanguage:
      "Only vetted Central Parliament bills and 47 listed companies qualify for quantitative market modeling. State laws remain qualitative only.",
    technicalDefinition:
      "Strict statutory and universe firewall: 20 frozen Central production bills × 47 NSE/BSE quantitative equities across 5 horizons. State bills carry strictly 0 stock predictions; 20 intelligence-only entities remain isolated.",
  },
  epistemic_status: {
    id: "epistemic_status",
    term: "Epistemic Labels",
    plainLanguage:
      "Tags showing whether information is an official legal fact, observed market data, a calculated indicator, or a statistical model estimate.",
    technicalDefinition:
      "Strict institutional separation: [FACT] official legislative texts, [OBSERVED] recorded market/event data, [DERIVED] risk/anticipation calculations, [INTERPRETATION] grounded AI summaries, [PREDICTION] frozen Central model outputs.",
  },
};

/**
 * Format raw backend legislative status strings into calm plain English.
 */
export function formatLegislativeStage(status?: string | null): string {
  if (!status) return "Active";
  const normalized = status.toLowerCase().replace(/[\s-]+/g, "_").trim();
  const map: Record<string, string> = {
    introduced: "Introduced",
    pending: "Pending in House",
    passed_lok_sabha: "Passed Lok Sabha",
    passed_rajya_sabha: "Passed Rajya Sabha",
    passed_both: "Passed Both Houses",
    passed: "Passed",
    enacted: "Enacted Law",
    assented: "Assented",
    lapsed: "Lapsed",
    withdrawn: "Withdrawn",
    referred_committee: "In Committee Review",
    under_review: "Under Review",
  };
  if (map[normalized]) return map[normalized];
  return status
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Format raw anticipation tier labels into readable language while retaining clarity.
 */
export function formatAnticipationStatus(tier?: string | null): string {
  if (!tier) return "No early signal flagged";
  const norm = tier.toUpperCase().trim();
  const map: Record<string, string> = {
    NOT_FLAGGED: "No early signal flagged",
    LOW_EVIDENCE: "Low pre-event evidence",
    MODERATE_EVIDENCE: "Moderate pre-event signal",
    STRONG_EVIDENCE: "Strong pre-event signal",
    HIGH_ANTICIPATION: "Elevated pre-event signal",
    FLAGGED: "Pre-event signal flagged",
  };
  return map[norm] || tier.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Format risk category strings cleanly.
 */
export function formatRiskCategory(level?: string | null): string {
  if (!level) return "Moderate";
  return level
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Read persisted workspace persona (safe for SSR and restricted storage).
 */
export function getStoredWorkspacePersona(): CanonicalPersona | null {
  if (typeof window === "undefined") return null;
  try {
    const val = localStorage.getItem(WORKSPACE_PERSONA_STORAGE_KEY);
    if (
      val === "INVESTOR" ||
      val === "BUSINESS_OWNER" ||
      val === "ANALYST_RESEARCHER" ||
      val === "GENERAL_PUBLIC"
    ) {
      return val;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

/**
 * Persist workspace persona selection without altering watchlists, permissions, or org profile.
 */
export function setStoredWorkspacePersona(persona: CanonicalPersona): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(WORKSPACE_PERSONA_STORAGE_KEY, persona);
  } catch {
    // ignore storage errors
  }
}
