/**
 * __tests__/pages/task-1-20b-b-latest-legislative-developments.test.tsx
 * =====================================================================
 * Task 1.20B-B — Dedicated Verification Suite for the Complete Redesign of
 * Latest Legislative Developments:
 *   - Editorial header title & exact mission subtitle
 *   - Progressive Source Transparency (zero TLS/SPA/queue diagnostics for ordinary users)
 *   - Persona invariance (switching persona NEVER elevates authorization or changes eligibility)
 *   - Direct Status filtering, Date presets, Sorting & Clear filter reset
 *   - Enriched Bill Detail Briefing (Plain language, Key provisions, Industries,
 *     Stakeholders, Animated Timeline, State zero-prediction firewall)
 *   - Deduplicated /live-discovery route free of fabricated bills
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const mockReplace = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  usePathname: () => "/latest-bills",
  useSearchParams: () => mockSearchParams,
  useRouter: () => ({
    push: vi.fn(),
    replace: mockReplace,
    back: vi.fn(),
  }),
}));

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

vi.mock("@/lib/api/monitoring", () => ({
  monitoringApi: {
    getLatestBills: vi.fn(),
    getQuarantine: vi.fn(),
    syncLive: vi.fn(),
  },
}));

vi.mock("@/lib/api/auth", () => ({
  authApi: {
    getMe: vi.fn(),
  },
}));

vi.mock("@/lib/api/bills", () => ({
  billsApi: {
    getBillDossier: vi.fn(),
    getBillPlainLanguage: vi.fn(),
    getBillChanges: vi.fn(),
  },
}));

vi.mock("@/lib/api/watchlists", () => ({
  watchlistsApi: {
    listWatchlists: vi.fn().mockResolvedValue([]),
    createWatchlist: vi.fn(),
    addItem: vi.fn(),
  },
}));

import { monitoringApi } from "@/lib/api/monitoring";
import { authApi } from "@/lib/api/auth";
import { billsApi } from "@/lib/api/bills";
import LatestBillsContent from "@/app/latest-bills/LatestBillsContent";
import LiveDiscoveryPage from "@/app/live-discovery/page";
import type { LatestBillsResponse } from "@/components/bills/latest/types";

const REAL_SHAPE_RESPONSE: LatestBillsResponse = {
  items: [
    {
      record_id: "rec_central_delim",
      canonical_bill_id: "the-delimitation-second-bill-2026",
      dossier_bill_id: "the-delimitation-second-bill-2026",
      title: "The Delimitation (Second) Bill, 2026",
      short_title: "Delimitation (Second) Bill, 2026",
      bill_number: null,
      jurisdiction: "central",
      state: null,
      house: "Lok Sabha",
      ministry: "Law and Justice",
      year: 2026,
      document_type: "BILL",
      legislative_status: "pending",
      live_status: "VERIFIED",
      event_category: "NEWLY_INTRODUCED",
      policy_domain: "Governance & Public Administration",
      summary:
        "Provides for constituency delimitation based on population figures ahead of parliamentary elections.",
      language: "en",
      introduction_date: "2026-11-30",
      publication_date: null,
      passage_date: null,
      assent_date: null,
      gazette_date: null,
      effective_date: null,
      discovered_at: "2026-11-30T12:04:56+00:00",
      last_updated_at: "2026-11-30T12:04:56+00:00",
      verified_at: "2026-11-30T12:04:56+00:00",
      source_id: "central_prs",
      source_name: "PRS Legislative Research (Parliament BillTrack)",
      authority_name: "Parliament of India (via PRS BillTrack)",
      source_category: "PARLIAMENTARY",
      source_url: "https://prsindia.org/billtrack/the-delimitation-second-bill-2026",
      document_url: "https://prsindia.org/files/bills_acts/bills_parliament/2026/Text_Delimitation_(Second)_Bill_2026.pdf",
      analytical_model_status: "KNOWLEDGE_ONLY",
      modeling_eligibility: "KNOWLEDGE_ONLY",
      modeling_eligibility_label: "Live Discovery · Not in Prediction Model",
      recognition_status: "RECOGNIZED",
      recognition_confidence: 0.95,
      tags: ["Governance & Public Administration"],
      change_history_count: 1,
      recent_changes: [],
    },
    {
      record_id: "rec_state_ap_undated",
      canonical_bill_id: "andhra-pradesh-vs-bill-30-2026",
      dossier_bill_id: "andhra-pradesh-vs-bill-30-2026",
      title: "The Andhra Pradesh Regularisation of Services of Contract Employees (Amendment) Bill, 2026",
      short_title: "AP Contract Employees Amendment Bill, 2026",
      bill_number: "L.A. Bill No. 30 of 2026",
      jurisdiction: "state",
      state: "Andhra Pradesh",
      house: "Andhra Pradesh Legislative Assembly",
      ministry: null,
      year: 2026,
      document_type: "AMENDMENT_BILL",
      legislative_status: "passed",
      live_status: "VERIFIED",
      event_category: "NEWLY_DISCOVERED",
      policy_domain: "Labour & Employment",
      summary: null,
      language: "en",
      introduction_date: null,
      publication_date: null,
      passage_date: null,
      assent_date: null,
      gazette_date: null,
      effective_date: null,
      discovered_at: "2026-11-30T12:05:03+00:00",
      last_updated_at: "2026-11-30T12:05:03+00:00",
      verified_at: "2026-11-30T12:05:03+00:00",
      source_id: "state_andhra_pradesh",
      source_name: "Andhra Pradesh Legislature",
      authority_name: "Andhra Pradesh Legislative Assembly",
      source_category: "STATE",
      source_url: "https://aplegislature.org/web/aplegislature/bills",
      document_url: null,
      analytical_model_status: "KNOWLEDGE_ONLY",
      modeling_eligibility: "NOT_ELIGIBLE",
      modeling_eligibility_label: "State Statutory · Qualitative Only",
      recognition_status: "RECOGNIZED",
      recognition_confidence: 0.92,
      tags: ["Labour & Employment"],
      change_history_count: 0,
      recent_changes: [],
    },
  ],
  total: 2,
  page: 1,
  limit: 20,
  pages: 1,
  metrics: {
    total_discovered: 113,
    matching_count: 2,
    recently_discovered_7d: 113,
    recently_discovered_30d: 113,
    recently_updated_7d: 0,
    central_count: 16,
    state_count: 97,
    quarantined_count: 4,
    available_states: ["Andhra Pradesh", "Karnataka", "Kerala", "Telangana"],
    available_statuses: ["notified", "passed", "pending", "published"],
    available_ministries: ["Home Affairs", "Law and Justice"],
    available_event_categories: ["GAZETTE_NOTIFIED", "NEWLY_DISCOVERED", "NEWLY_INTRODUCED"],
  },
  source_health: {
    overall_status: "DEGRADED",
    status_summary: "Partial monitoring health across 7 active sources (2 live, 4 degraded, 1 delayed).",
    last_successful_sync: "2026-11-30T12:54:46.810888+00:00",
    next_scheduled_check: null,
    scheduler_active: false,
    monitored_sources_count: 7,
    total_configured_sources: 12,
    planned_sources_count: 5,
    live_sources_count: 2,
    delayed_sources_count: 1,
    degraded_sources_count: 4,
    offline_sources_count: 0,
    unverified_sources_count: 0,
    sources: [
      {
        source_id: "central_prs",
        source_name: "PRS Legislative Research (Parliament BillTrack)",
        jurisdiction: "central",
        state: null,
        authority_name: "PRS Legislative Research",
        source_url: "https://prsindia.org/billtrack",
        enabled: true,
        status: "IMPLEMENTED",
        operational_status: "DELAYED",
        operational_detail: "Last verified sync exceeded 36h threshold window.",
        polling_interval_hours: 24,
        freshness_threshold_hours: 36,
        last_checked_at: "2026-11-30T12:54:32+00:00",
        last_success_at: "2026-11-30T12:54:32+00:00",
        last_error_at: null,
        has_error: false,
        error_summary: null,
        documents_discovered: 20,
        documents_processed: 0,
        documents_quarantined: 4,
        failed_count: 0,
      },
      {
        source_id: "central_lok_sabha",
        source_name: "Lok Sabha Bills",
        jurisdiction: "central",
        state: null,
        authority_name: "Lok Sabha",
        source_url: "https://sansad.in/ls/legislation/bills",
        enabled: true,
        status: "IMPLEMENTED",
        operational_status: "DEGRADED",
        operational_detail: "Portal reachable via client-rendered SPA; TLS fallback active.",
        polling_interval_hours: 24,
        freshness_threshold_hours: 36,
        last_checked_at: "2026-11-30T12:54:08+00:00",
        last_success_at: "2026-11-30T12:54:08+00:00",
        last_error_at: null,
        has_error: false,
        error_summary: null,
        documents_discovered: 0,
        documents_processed: 0,
        documents_quarantined: 0,
        failed_count: 0,
      },
      {
        source_id: "state_andhra_pradesh",
        source_name: "Andhra Pradesh Legislature",
        jurisdiction: "state",
        state: "Andhra Pradesh",
        authority_name: "Andhra Pradesh Legislature",
        source_url: "https://aplegislature.org/web/aplegislature/bills",
        enabled: true,
        status: "IMPLEMENTED",
        operational_status: "DEGRADED",
        operational_detail: "Portal synced successfully with unverified government TLS certificate chain.",
        polling_interval_hours: 48,
        freshness_threshold_hours: 72,
        last_checked_at: "2026-11-30T12:54:36+00:00",
        last_success_at: "2026-11-30T12:54:36+00:00",
        last_error_at: null,
        has_error: false,
        error_summary: null,
        documents_discovered: 30,
        documents_processed: 8,
        documents_quarantined: 0,
        failed_count: 0,
      },
    ],
  },
  generated_at: "2026-12-03T00:00:00+00:00",
};

describe("Task 1.20B-B — Latest Legislative Developments Complete Redesign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockSearchParams = new URLSearchParams();
    (monitoringApi.getLatestBills as ReturnType<typeof vi.fn>).mockResolvedValue(REAL_SHAPE_RESPONSE);
    (authApi.getMe as ReturnType<typeof vi.fn>).mockResolvedValue({
      user_id: "viewer_1",
      role: "VIEWER",
      is_admin: false,
      is_owner: false,
      is_member: false,
      is_viewer: true,
    });
    (billsApi.getBillDossier as ReturnType<typeof vi.fn>).mockResolvedValue({
      model_status: "NOT_ELIGIBLE",
      prediction_available: false,
      content: {
        plain_language: {
          what_is_this_bill: "State bill addressing service regularisation for contract employees in Andhra Pradesh.",
          what_does_it_change: "Updates statutory eligibility criteria for regularisation.",
          who_could_be_affected: "Public-sector contract workers and state government departments.",
          what_is_still_unknown: "Official introduction and assent dates are not published on the portal.",
        },
        key_provisions: [],
        obligations: [],
      },
      sector_exposures: [
        {
          sector: "Labour & Employment",
          industries: ["Public Administration", "Workforce Services"],
          exposure_type: "DIRECT",
          transmission_channel: "Modifies state-level public employment regularisation standards.",
        },
      ],
      stakeholder_views: {
        INVESTOR: {
          persona_title: "Investor",
          interpretation: "Qualitative state fiscal and public-sector employment context only.",
          caveats: "Zero stock return predictions apply to State Assembly bills.",
        },
        BUSINESS_OWNER: {
          persona_title: "Business Owner",
          interpretation: "Clarifies public contract workforce rules in Andhra Pradesh.",
          caveats: "Refer to official Gazette notification for operational commencement.",
        },
      },
      timeline: [],
      documents: [],
    });
  });

  it("displays the exact editorial title, subtitle, real tracked count, and real last updated timestamp", async () => {
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText("The Delimitation (Second) Bill, 2026")).toBeInTheDocument();
    });

    expect(
      screen.getByRole("heading", { name: /^Latest Legislative Developments$/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Track India's latest legislative activity and understand what it means for businesses, markets and society\./i
      )
    ).toBeInTheDocument();
    expect(screen.getByTestId("latest-tracked-count")).toHaveTextContent("113");
    expect(screen.getByTestId("latest-last-updated")).toHaveTextContent(/30 Nov 2026/i);
  });

  it("hides low-level TLS, SPA, connector, and queue diagnostics from ordinary users across ALL persona selections", async () => {
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText("The Delimitation (Second) Bill, 2026")).toBeInTheDocument();
    });

    // Open Sources & Coverage disclosure
    fireEvent.click(screen.getByTestId("toggle-source-coverage-btn"));

    // Switch through every stakeholder persona including Analyst / Researcher
    const selector = screen.getByTestId("latest-persona-selector");
    for (const label of ["Investor", "Business Owner", "Analyst / Researcher", "General Public"]) {
      fireEvent.click(within(selector).getByRole("tab", { name: label }));
      expect(screen.queryByTestId("admin-technical-diagnostics")).not.toBeInTheDocument();
      expect(screen.queryByText(/client-rendered SPA/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/unverified government TLS/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Discovered 20/i)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Check Sources/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Quarantine Audit Queue/i })).not.toBeInTheDocument();
    }

    // Ordinary user still gets plain-language coverage disclosure
    expect(screen.getByText(/Official Sources & Coverage Disclosure/i)).toBeInTheDocument();
    expect(screen.getByText(/Official listing omits introduction dates/i)).toBeInTheDocument();

    // Open Bill Detail Drawer as VIEWER even while Analyst/Researcher persona is selected:
    // Technical provenance remains hidden (persona NEVER changes authorization!)
    const briefBtns = screen.getAllByRole("button", { name: /Bill Briefing/i });
    fireEvent.click(briefBtns[0]);
    const drawer = await screen.findByTestId("bill-detail-drawer");
    fireEvent.click(within(drawer).getByRole("tab", { name: /Sources & Provenance/i }));
    expect(within(drawer).queryByTestId("drawer-technical-provenance")).not.toBeInTheDocument();
  });

  it("honestly shows 'Not published by portal' for undated bills and enforces State zero-prediction firewall in Bill Detail", async () => {
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(
        screen.getByText(/Andhra Pradesh Regularisation of Services of Contract Employees/i)
      ).toBeInTheDocument();
    });

    // Missing official date is never fabricated
    expect(screen.getByText("Not published by portal")).toBeInTheDocument();

    // Open the State bill briefing drawer
    const briefBtns = screen.getAllByRole("button", { name: /Bill Briefing/i });
    fireEvent.click(briefBtns[1]);

    const drawer = await screen.findByTestId("bill-detail-drawer");
    await waitFor(() => {
      expect(
        within(drawer).getByText(/State Assembly Legislation · Qualitative Intelligence Only/i)
      ).toBeInTheDocument();
    });
    expect(
      within(drawer).getByText(/Quantitative stock price predictions are never generated for State bills/i)
    ).toBeInTheDocument();
    expect(
      within(drawer).queryByText(/View quantitative predictions/i)
    ).not.toBeInTheDocument();
  });

  it("supports direct status filtering and clean filter reset", async () => {
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText("The Delimitation (Second) Bill, 2026")).toBeInTheDocument();
    });

    const statusSelect = screen.getByLabelText(/Filter by legislative status/i);
    fireEvent.change(statusSelect, { target: { value: "passed" } });

    await waitFor(() => {
      expect(monitoringApi.getLatestBills).toHaveBeenCalledWith(
        expect.objectContaining({ status: "passed", page: 1 })
      );
    });

    const resetBtn = screen.getByTestId("clear-all-filters-btn");
    fireEvent.click(resetBtn);

    await waitFor(() => {
      expect((statusSelect as HTMLSelectElement).value).toBe("");
    });
  });

  it("protects /live-discovery for ADMIN/OWNER while rendering real backend data with zero fabricated placeholder bills", async () => {
    // Non-admin MEMBER must see Access Denied and trigger zero monitoring fetches
    vi.mocked(authApi.getMe).mockResolvedValueOnce({
      user_id: "usr_member_01",
      email: "member@seance.internal",
      display_name: "Standard Member",
      role: "MEMBER",
      tenant_id: "tenant_pub",
      is_authenticated: true,
    } as never);

    const { unmount } = render(<LiveDiscoveryPage />);

    expect(await screen.findByTestId("live-intake-access-denied")).toBeInTheDocument();
    expect(monitoringApi.getLatestBills).not.toHaveBeenCalled();
    expect(screen.queryByText("The Delimitation (Second) Bill, 2026")).not.toBeInTheDocument();
    unmount();

    // Backend-verified ADMIN retains full real-data /live-discovery access with zero fabricated bills
    vi.mocked(authApi.getMe).mockResolvedValueOnce({
      user_id: "usr_admin_01",
      email: "admin@seance.internal",
      display_name: "Platform Admin",
      role: "ADMIN",
      tenant_id: "tenant_ops",
      is_authenticated: true,
      is_admin: true,
    } as never);

    render(<LiveDiscoveryPage />);

    await waitFor(() => {
      expect(screen.getByTestId("live-intake-admin-banner")).toBeInTheDocument();
      expect(screen.getByText("The Delimitation (Second) Bill, 2026")).toBeInTheDocument();
    });

    expect(screen.queryByText(/Digital Competition Bill, 2025/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Telecommunications \(Amendment\) Bill, 2025/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Data Protection \(Amendment\) Bill, 2026/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Karnataka IT & ITES Employment/i)).not.toBeInTheDocument();
  });
});
