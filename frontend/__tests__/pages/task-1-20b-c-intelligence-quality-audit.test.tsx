/**
 * __tests__/pages/task-1-20b-c-intelligence-quality-audit.test.tsx
 * ================================================================
 * Task 1.20B-C — Targeted Regression Tests for Legislative Intelligence
 * Quality & 4-Stakeholder Comprehension Corrections.
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    children: React.ReactNode;
    href: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/api/bills", () => ({
  billsApi: {
    getBillDossier: vi.fn(),
    getBillPlainLanguage: vi.fn(),
    getBillChanges: vi.fn(),
  },
}));

import { billsApi } from "@/lib/api/bills";
import { LatestBillDetailDrawer } from "@/components/bills/latest/LatestBillDetailDrawer";
import { LatestTimelineView } from "@/components/bills/latest/LatestTimelineView";
import {
  classifyLegislativeInstrument,
  formatHouseLabel,
  formatMinistryLabel,
  resolveLegalForceState,
} from "@/components/bills/latest/LatestIndicators";
import type { LatestBillItem, ViewerAccessProfile } from "@/components/bills/latest/types";

const ORDINARY_VIEWER: ViewerAccessProfile = {
  isAdmin: false,
  canViewTechnicalProvenance: false,
  roleLabel: "Reader",
};

const CENTRAL_ORDINANCE_BILL: LatestBillItem = {
  record_id: "rec_ord_1",
  canonical_bill_id: "the-income-tax-amendment-ordinance-2026",
  dossier_bill_id: "the-income-tax-amendment-ordinance-2026",
  title: "The Income-tax (Amendment) Ordinance, 2026",
  short_title: "Income-tax Ordinance, 2026",
  bill_number: null,
  jurisdiction: "central",
  state: null,
  house: null,
  ministry: "Finance",
  year: 2026,
  document_type: "ORDINANCE",
  legislative_status: "ordinance_in_force",
  live_status: "VERIFIED",
  event_category: "NEWLY_DISCOVERED",
  policy_domain: "Financial Regulation",
  summary: "",
  language: "en",
  introduction_date: null,
  publication_date: null,
  passage_date: null,
  assent_date: null,
  gazette_date: null,
  effective_date: null,
  discovered_at: "2026-11-30T12:04:56+00:00",
  last_updated_at: "2026-11-30T12:04:56+00:00",
  verified_at: "2026-11-30T12:04:56+00:00",
  source_id: "central_prs",
  source_name: "PRS Legislative Research",
  authority_name: "Parliament of India (via PRS BillTrack)",
  source_category: "PARLIAMENTARY",
  source_url: "https://prsindia.org/billtrack/the-income-tax-amendment-ordinance-2026",
  document_url: "https://prsindia.org/files/bills_acts/bills_parliament/2026/Income-tax_Ordinance_2026.pdf",
  analytical_model_status: "KNOWLEDGE_ONLY",
  modeling_eligibility: "KNOWLEDGE_ONLY",
  modeling_eligibility_label: "Live Discovery · Not in Prediction Model",
  recognition_status: "RECOGNIZED",
  recognition_confidence: 0.94,
  tags: ["Taxation"],
  change_history_count: 1,
  recent_changes: [],
};

const STATE_TELANGANA_GAZETTED: LatestBillItem = {
  record_id: "rec_ts_28",
  canonical_bill_id: "telangana-vs-bill-28-2026",
  dossier_bill_id: "telangana-vs-bill-28-2026",
  title: "The Telangana Praja Viswasam (Amendment of Provisions) Bill, 2026",
  short_title: "Telangana Praja Viswasam Bill, 2026",
  bill_number: "L. A. BILL. NO.28 OF 2026",
  jurisdiction: "state",
  state: "Telangana",
  house: "vidhan_sabha",
  ministry: null,
  year: 2026,
  document_type: "AMENDMENT_BILL",
  legislative_status: "notified",
  live_status: "VERIFIED",
  event_category: "GAZETTE_NOTIFIED",
  policy_domain: "Industrial Development & Business Regulation",
  summary: "",
  language: "en",
  introduction_date: "2026-09-11",
  publication_date: null,
  passage_date: "2026-09-12",
  assent_date: "2026-10-17",
  gazette_date: "2026-10-17",
  effective_date: null,
  discovered_at: "2026-11-30T12:05:10+00:00",
  last_updated_at: "2026-11-30T12:05:10+00:00",
  verified_at: "2026-11-30T12:05:10+00:00",
  source_id: "state_telangana",
  source_name: "Telangana Legislature",
  authority_name: "Telangana Legislative Assembly",
  source_category: "STATE",
  source_url: "https://legislature.telangana.gov.in/billsActs",
  document_url: "https://legislation-legislature.telangana.gov.in/preview.pdf",
  analytical_model_status: "KNOWLEDGE_ONLY",
  modeling_eligibility: "NOT_ELIGIBLE",
  modeling_eligibility_label: "State Statutory · Qualitative Only",
  recognition_status: "RECOGNIZED",
  recognition_confidence: 0.91,
  tags: ["Industrial Development & Business Regulation"],
  change_history_count: 1,
  recent_changes: [],
};

const STATE_KARNATAKA_KANNADA: LatestBillItem = {
  ...STATE_TELANGANA_GAZETTED,
  record_id: "rec_ka_01",
  canonical_bill_id: "karnataka-vs-bill-01-2026",
  dossier_bill_id: "karnataka-vs-bill-01-2026",
  title: "ಕರ್ನಾಟಕ ಲೋಕಾಯುಕ್ತ (ತಿದ್ದುಪಡಿ) ವಿಧೇಯಕ, 2026",
  bill_number: "Bill No. 01 of 2026",
  state: "Karnataka",
  legislative_status: "passed",
  event_category: "NEWLY_INTRODUCED",
  policy_domain: "Other / Unclassified",
  language: "kn",
  introduction_date: "2026-03-10",
  passage_date: null,
  assent_date: null,
  gazette_date: null,
  source_id: "state_karnataka",
  authority_name: "Karnataka Legislative Assembly",
};

describe("Task 1.20B-C — Legislative Intelligence Quality & Stakeholder Comprehension", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("cleanly normalizes raw house/ministry labels and distinguishes Bills, Amendments, Ordinances, Rules, Regulations, and Gazette Notifications", () => {
    expect(formatHouseLabel("vidhan_sabha")).toBe("Legislative Assembly");
    expect(formatHouseLabel("vidhan_parishad")).toBe("Legislative Council");
    expect(formatMinistryLabel("Medium Small and Medium Enterprises (MSME)")).toBe(
      "Ministry of Micro, Small and Medium Enterprises (MSME)"
    );

    expect(classifyLegislativeInstrument(CENTRAL_ORDINANCE_BILL).category).toBe("ordinance");
    expect(classifyLegislativeInstrument(STATE_TELANGANA_GAZETTED).category).toBe("act_gazette");
    expect(
      classifyLegislativeInstrument({
        document_type: "CONSTITUTION_AMENDMENT_BILL",
        legislative_status: "pending",
        gazette_date: null,
        assent_date: null,
        event_category: "NEWLY_INTRODUCED",
      }).category
    ).toBe("constitutional_amendment");
    expect(
      classifyLegislativeInstrument({
        document_type: "RULE",
        legislative_status: "notified",
        gazette_date: null,
        assent_date: null,
        event_category: "NEWLY_DISCOVERED",
      }).category
    ).toBe("rule");
    expect(
      classifyLegislativeInstrument({
        document_type: "REGULATION",
        legislative_status: "notified",
        gazette_date: null,
        assent_date: null,
        event_category: "NEWLY_DISCOVERED",
      }).category
    ).toBe("regulation");

    expect(resolveLegalForceState(CENTRAL_ORDINANCE_BILL).status).toBe("ordinance_in_force");
    expect(resolveLegalForceState(STATE_TELANGANA_GAZETTED).status).toBe("in_law");
    expect(resolveLegalForceState(STATE_KARNATAKA_KANNADA).status).toBe("passed_awaiting_assent");
  });

  it("never renders raw 'vidhan_sabha' and surfaces instrument types on timeline cards", () => {
    render(
      <LatestTimelineView
        items={[STATE_TELANGANA_GAZETTED, CENTRAL_ORDINANCE_BILL]}
        onInspectBill={vi.fn()}
        onAddToWatchlist={vi.fn()}
      />
    );

    expect(screen.queryByText(/vidhan_sabha/i)).not.toBeInTheDocument();
    expect(screen.getByText(/^Legislative Assembly$/i)).toBeInTheDocument();
    expect(screen.getAllByTestId("instrument-type-label").length).toBe(2);
    expect(screen.getByText(/Gazette Notified Amendment/i)).toBeInTheDocument();
    expect(screen.getByText(/^Ordinance$/i)).toBeInTheDocument();
  });

  it("renders grounded 4-stakeholder briefings, fixes why_could_it_matter_economically, and enforces anticipation/horizon/firewall disclosures", async () => {
    (billsApi.getBillDossier as ReturnType<typeof vi.fn>).mockResolvedValue({
      model_status: "KNOWLEDGE_ONLY",
      prediction_available: false,
      content: {
        plain_language: {
          what_is_this_bill: "Executive Ordinance amending income-tax exemptions.",
          what_does_it_change: "Clause-by-clause extraction has not yet been completed.",
          who_could_be_affected: "Taxpayers and regulated financial entities.",
          why_could_it_matter_economically:
            "Potential tax-regime relevance within Financial Regulation without stock forecasts.",
          what_is_still_unknown:
            "Whether Parliament will replace the Ordinance with an Act within six weeks of reassembly.",
        },
        key_provisions: [],
        obligations: [],
      },
      sector_exposures: [
        {
          sector: "Financial Regulation",
          industries: ["Banking"],
          exposure_type: "DIRECT",
          transmission_channel: "Policy domain tagged to Financial Regulation.",
        },
      ],
      company_exposures: [],
      timeline: [
        {
          event_id: "ord_1",
          stage: "NOTIFIED",
          stage_label: "Executive Ordinance in Force",
          date: null,
          source_authority: "Parliament of India (via PRS BillTrack)",
          description: "Temporary executive Ordinance currently in force.",
        },
        {
          event_id: "disc_1",
          stage: "DISCOVERED",
          stage_label: "First Tracked by Seance",
          date: "2026-11-30",
          source_authority: "Parliament of India (via PRS BillTrack)",
          description: "Official record indexed.",
        },
      ],
      change_summary: {
        has_changes: false,
        total_changes: 0,
        separation_notice: "DOCUMENT CHANGE vs LEGISLATIVE STATUS CHANGE separation preserved.",
      },
      documents: [],
    });

    render(
      <LatestBillDetailDrawer
        bill={CENTRAL_ORDINANCE_BILL}
        activePersona="INVESTOR"
        viewerAccess={ORDINARY_VIEWER}
        onClose={vi.fn()}
        onAddToWatchlist={vi.fn()}
      />
    );

    const drawer = await screen.findByTestId("bill-detail-drawer");
    await waitFor(() => {
      expect(within(drawer).getByText(/Economic & societal context/i)).toBeInTheDocument();
    });

    // Investor lens checks: horizons, anticipation distinction, no Buy/Sell/Hold
    const card = within(drawer).getByTestId("stakeholder-comprehension-card");
    expect(within(card).getByText(/T-1, T0, T\+1, T\+3, T\+5/i)).toBeInTheDocument();
    expect(within(card).getByText(/pre-legislative media discussion or market anticipation/i)).toBeInTheDocument();
    expect(within(card).getByText(/No Buy, Sell, Hold recommendations/i)).toBeInTheDocument();

    // Switch to General Public lens inside drawer
    fireEvent.click(within(card).getByRole("button", { name: "General Public" }));
    expect(within(card).getByText(/Has This Become Law Yet\?/i)).toBeInTheDocument();
    expect(within(card).getByText(/Executive Ordinance currently in temporary legal force/i)).toBeInTheDocument();

    // Switch to Legislative Timeline tab — verify Ordinance lifecycle + Official vs Tracking separation
    fireEvent.click(within(drawer).getByRole("tab", { name: /Timeline/i }));
    expect(within(drawer).getByText(/Ordinance Lifecycle/i)).toBeInTheDocument();
    expect(within(drawer).getByText(/Official Legislative Milestones/i)).toBeInTheDocument();
    expect(within(drawer).getByText(/Official events vs\. anticipation/i)).toBeInTheDocument();
    expect(within(drawer).getByText(/Tracking & Version History/i)).toBeInTheDocument();
    expect(
      within(drawer).getByText(/DOCUMENT CHANGE vs LEGISLATIVE STATUS CHANGE/i)
    ).toBeInTheDocument();
  });

  it("never leaks 'Other / Unclassified' and honestly discloses Kannada-language records on Karnataka bills", async () => {
    (billsApi.getBillDossier as ReturnType<typeof vi.fn>).mockResolvedValue({
      model_status: "NOT_ELIGIBLE",
      prediction_available: false,
      content: {
        plain_language: {
          what_is_this_bill:
            "ಕರ್ನಾಟಕ ಲೋಕಾಯುಕ್ತ (ತಿದ್ದುಪಡಿ) ವಿಧೇಯಕ, 2026 is an official amendment bill recorded by Karnataka Legislative Assembly. Its official title and text are published in Kannada; English clause translation is not yet available.",
          what_does_it_change:
            "Structured clause-by-clause changes have not yet been extracted from the official text.",
          who_could_be_affected:
            "Affected groups have not yet been formally classified for this amendment bill.",
          why_could_it_matter_economically:
            "Economic or sector-level significance is not yet confirmed.",
          what_is_still_unknown:
            "Constitutional assent and Official Gazette commencement date.",
        },
        key_provisions: [],
        obligations: [],
      },
      sector_exposures: [],
      company_exposures: [],
      timeline: [],
      documents: [],
    });

    render(
      <LatestBillDetailDrawer
        bill={STATE_KARNATAKA_KANNADA}
        activePersona="GENERAL_PUBLIC"
        viewerAccess={ORDINARY_VIEWER}
        onClose={vi.fn()}
        onAddToWatchlist={vi.fn()}
      />
    );

    const drawer = await screen.findByTestId("bill-detail-drawer");
    await waitFor(() => {
      expect(within(drawer).getByText(/Official language \(Kannada\)/i)).toBeInTheDocument();
    });
    expect(within(drawer).queryByText(/Other \/ Unclassified/i)).not.toBeInTheDocument();
    expect(within(drawer).queryByText(/vidhan_sabha/i)).not.toBeInTheDocument();
    expect(within(drawer).getByText(/Qualitative Intelligence Only/i)).toBeInTheDocument();
  });
});
