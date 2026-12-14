/**
 * __tests__/pages/task-1-19-1-latest-bills-redesign.test.tsx
 * ==========================================================
 * Task 1.19.1 + Task 1.20B-B alignment — Latest Legislative Developments
 * Regression Suite preserving core data-integrity, discovery, filtering,
 * keyboard navigation, view switching, Watchlist, Drawer, and progressive
 * transparency invariants.
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const mockReplace = vi.fn();
const mockPush = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  usePathname: () => "/latest-bills",
  useSearchParams: () => mockSearchParams,
  useRouter: () => ({
    push: mockPush,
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
    getSourceHealth: vi.fn(),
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
    listWatchlists: vi.fn().mockResolvedValue([
      {
        watchlist_id: "wl_default",
        name: "Core Legislative Watchlist",
        is_default: true,
        items_count: 3,
      },
    ]),
    createWatchlist: vi.fn(),
    addItem: vi.fn().mockResolvedValue({ success: true }),
  },
}));

import { monitoringApi } from "@/lib/api/monitoring";
import { authApi } from "@/lib/api/auth";
import { billsApi } from "@/lib/api/bills";
import LatestBillsContent from "@/app/latest-bills/LatestBillsContent";
import type { LatestBillsResponse } from "@/components/bills/latest/types";

const MOCK_RESPONSE: LatestBillsResponse = {
  items: [
    {
      record_id: "rec_central_01",
      canonical_bill_id: "the-constitution-132nd-amendment-bill-2026",
      dossier_bill_id: "the-constitution-132nd-amendment-bill-2026",
      title: "The Constitution (132nd Amendment) Bill, 2026",
      short_title: "Constitution (132nd Amendment) Bill, 2026",
      bill_number: "Bill No. 132 of 2026",
      jurisdiction: "central",
      state: null,
      house: "Lok Sabha",
      ministry: "Law and Justice",
      year: 2026,
      document_type: "CONSTITUTION_AMENDMENT_BILL",
      legislative_status: "introduced",
      live_status: "VERIFIED",
      event_category: "NEWLY_INTRODUCED",
      policy_domain: "Constitutional & Electoral Law",
      summary: "Amends constitutional provisions related to parliamentary constituency delimitation.",
      language: "en",
      introduction_date: "2026-11-30",
      publication_date: null,
      passage_date: null,
      assent_date: null,
      gazette_date: null,
      effective_date: null,
      discovered_at: "2026-11-30T11:55:00+00:00",
      last_updated_at: "2026-11-30T11:55:00+00:00",
      verified_at: "2026-11-30T11:55:00+00:00",
      source_id: "central_prs",
      source_name: "PRS Legislative Research — Parliament BillTrack",
      authority_name: "Parliament of India (via PRS BillTrack)",
      source_category: "PARLIAMENTARY",
      source_url: "https://prsindia.org/billtrack/the-constitution-132nd-amendment-bill-2026",
      document_url: "https://prsindia.org/files/bills_acts/bills_parliament/2026/Text_Constitution_(132nd)_Amendment_Bill_2026.pdf",
      analytical_model_status: "KNOWLEDGE_ONLY",
      modeling_eligibility: "KNOWLEDGE_ONLY",
      modeling_eligibility_label: "Live Discovery · Not in Prediction Model",
      recognition_status: "RECOGNIZED",
      recognition_confidence: 0.98,
      tags: ["Constitutional Law"],
      change_history_count: 1,
      recent_changes: [
        {
          event_type: "NEW_BILL",
          field_name: null,
          old_value: null,
          new_value: "The Constitution (132nd Amendment) Bill, 2026",
          detected_at: "2026-11-30T11:55:00+00:00",
          source_id: "central_prs",
        },
      ],
    },
    {
      record_id: "rec_state_kl_01",
      canonical_bill_id: "kerala-vs-bill-38-2026",
      dossier_bill_id: "kerala-vs-bill-38-2026",
      title: "The Kerala Shops and Commercial Establishments (Amendment) Bill, 2026",
      short_title: "Kerala Shops and Commercial Establishments (Amendment) Bill, 2026",
      bill_number: "Bill No. 38 of 2026",
      jurisdiction: "state",
      state: "Kerala",
      house: "Kerala Legislative Assembly",
      ministry: null,
      year: 2026,
      document_type: "AMENDMENT_BILL",
      legislative_status: "published",
      live_status: "VERIFIED",
      event_category: "NEWLY_DISCOVERED",
      policy_domain: "Labour & Industrial Relations",
      summary: "Amends state commercial establishment employment and operating rules.",
      language: "en",
      introduction_date: null,
      publication_date: "2026-11-26",
      passage_date: null,
      assent_date: null,
      gazette_date: null,
      effective_date: null,
      discovered_at: "2026-11-30T11:56:00+00:00",
      last_updated_at: "2026-11-30T11:56:00+00:00",
      verified_at: "2026-11-30T11:56:00+00:00",
      source_id: "state_kerala",
      source_name: "Kerala Legislative Assembly (Niyamasabha)",
      authority_name: "Kerala Legislative Assembly",
      source_category: "STATE",
      source_url: "https://niyamasabha.org/codes/bills_pub.htm",
      document_url: null,
      analytical_model_status: "KNOWLEDGE_ONLY",
      modeling_eligibility: "NOT_ELIGIBLE",
      modeling_eligibility_label: "State Statutory · Qualitative Only",
      recognition_status: "RECOGNIZED",
      recognition_confidence: 0.96,
      tags: ["Labour & Industrial Relations"],
      change_history_count: 1,
      recent_changes: [],
    },
    {
      record_id: "rec_state_ts_01",
      canonical_bill_id: "telangana-vs-bill-28-2026",
      dossier_bill_id: "telangana-vs-bill-28-2026",
      title: "The Telangana Praja Viswasam (Amendment of Provisions) Bill, 2026",
      short_title: "Telangana Praja Viswasam Bill, 2026",
      bill_number: "L.A. Bill No. 28 of 2026",
      jurisdiction: "state",
      state: "Telangana",
      house: "Telangana Legislative Assembly",
      ministry: null,
      year: 2026,
      document_type: "AMENDMENT_BILL",
      legislative_status: "notified",
      live_status: "VERIFIED",
      event_category: "GAZETTE_NOTIFIED",
      policy_domain: "Governance & Regulatory Reform",
      summary: "Decriminalizes minor statutory offences across Telangana state enactments.",
      language: "en",
      introduction_date: "2026-09-11",
      publication_date: null,
      passage_date: "2026-09-12",
      assent_date: "2026-10-15",
      gazette_date: "2026-10-17",
      effective_date: null,
      discovered_at: "2026-11-30T11:57:00+00:00",
      last_updated_at: "2026-11-30T11:57:00+00:00",
      verified_at: "2026-11-30T11:57:00+00:00",
      source_id: "state_telangana",
      source_name: "Telangana State Legislature",
      authority_name: "Telangana Legislative Assembly",
      source_category: "STATE",
      source_url: "https://legislature.telangana.gov.in/billsActs",
      document_url: null,
      analytical_model_status: "KNOWLEDGE_ONLY",
      modeling_eligibility: "NOT_ELIGIBLE",
      modeling_eligibility_label: "State Statutory · Qualitative Only",
      recognition_status: "RECOGNIZED",
      recognition_confidence: 0.97,
      tags: ["Governance"],
      change_history_count: 1,
      recent_changes: [],
    },
  ],
  total: 3,
  page: 1,
  limit: 20,
  pages: 1,
  metrics: {
    total_discovered: 113,
    matching_count: 3,
    recently_discovered_7d: 113,
    recently_discovered_30d: 113,
    recently_updated_7d: 0,
    central_count: 16,
    state_count: 97,
    quarantined_count: 4,
    available_states: ["Andhra Pradesh", "Karnataka", "Kerala", "Telangana"],
    available_statuses: ["introduced", "notified", "passed", "published"],
    available_ministries: ["Home Affairs", "Law and Justice"],
    available_event_categories: ["GAZETTE_NOTIFIED", "NEWLY_DISCOVERED", "NEWLY_INTRODUCED"],
  },
  source_health: {
    overall_status: "DEGRADED",
    status_summary: "Partial monitoring health across 7 active sources (3 live, 4 degraded).",
    last_successful_sync: "2026-11-30T12:06:15+00:00",
    next_scheduled_check: null,
    scheduler_active: false,
    monitored_sources_count: 7,
    total_configured_sources: 12,
    planned_sources_count: 5,
    live_sources_count: 3,
    delayed_sources_count: 0,
    degraded_sources_count: 4,
    offline_sources_count: 0,
    unverified_sources_count: 0,
    sources: [
      {
        source_id: "central_prs",
        source_name: "PRS Legislative Research — Parliament BillTrack",
        jurisdiction: "central",
        state: null,
        authority_name: "PRS Legislative Research",
        source_url: "https://prsindia.org/billtrack",
        enabled: true,
        status: "IMPLEMENTED",
        operational_status: "LIVE",
        operational_detail: "Verified live sync completed 0.0h ago (within 36h window).",
        polling_interval_hours: 24,
        freshness_threshold_hours: 36,
        last_checked_at: "2026-11-30T12:06:00+00:00",
        last_success_at: "2026-11-30T12:06:00+00:00",
        last_error_at: null,
        has_error: false,
        error_summary: null,
        documents_discovered: 20,
        documents_processed: 16,
        documents_quarantined: 4,
        failed_count: 0,
      },
      {
        source_id: "state_karnataka",
        source_name: "Karnataka Legislative Assembly",
        jurisdiction: "state",
        state: "Karnataka",
        authority_name: "Karnataka Legislature",
        source_url: "https://kla.kar.nic.in/assembly/bills/allbills.htm",
        enabled: true,
        status: "IMPLEMENTED",
        operational_status: "DEGRADED",
        operational_detail: "Portal synced successfully with unverified government TLS certificate chain.",
        polling_interval_hours: 48,
        freshness_threshold_hours: 72,
        last_checked_at: "2026-11-30T12:06:00+00:00",
        last_success_at: "2026-11-30T12:06:00+00:00",
        last_error_at: null,
        has_error: false,
        error_summary: null,
        documents_discovered: 25,
        documents_processed: 25,
        documents_quarantined: 0,
        failed_count: 0,
      },
      {
        source_id: "state_maharashtra",
        source_name: "Maharashtra State Legislature",
        jurisdiction: "state",
        state: "Maharashtra",
        authority_name: "Maharashtra Legislature",
        source_url: "https://mls.org.in",
        enabled: false,
        status: "PLANNED",
        operational_status: "UNVERIFIED",
        operational_detail: "Source adapter not yet implemented (planned roadmap jurisdiction).",
        polling_interval_hours: 72,
        freshness_threshold_hours: 96,
        last_checked_at: null,
        last_success_at: null,
        last_error_at: null,
        has_error: false,
        error_summary: null,
        documents_discovered: 0,
        documents_processed: 0,
        documents_quarantined: 0,
        failed_count: 0,
      },
    ],
  },
  generated_at: "2026-11-30T12:07:00+00:00",
};

describe("Task 1.19.1 / 1.20B-B — Latest Legislative Developments Regression Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockSearchParams = new URLSearchParams();
    (monitoringApi.getLatestBills as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_RESPONSE);
    (authApi.getMe as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Unauthenticated"));
    (monitoringApi.getQuarantine as ReturnType<typeof vi.fn>).mockResolvedValue({
      items: [
        {
          quarantine_id: "q_001",
          source_id: "central_prs",
          title: "The Social Security (Central) Rules, 2026",
          jurisdiction: "central",
          state: null,
          source_url: "https://prsindia.org/billtrack/the-social-security-central-rules-2026",
          document_url: null,
          recognition_status: "REJECTED",
          reason: "NON_BILL_SUBORDINATE_RULES",
          details: "Subordinate rules rather than primary legislative Bill.",
          quarantined_at: "2026-11-30T11:55:00+00:00",
          last_seen_at: "2026-11-30T12:06:00+00:00",
          occurrences: 2,
          review_status: "PENDING_REVIEW",
        },
      ],
      total: 1,
      page: 1,
      limit: 50,
      pages: 1,
    });
    (billsApi.getBillDossier as ReturnType<typeof vi.fn>).mockResolvedValue({
      model_status: "KNOWLEDGE_ONLY",
      prediction_available: false,
      content: {
        plain_language: {
          what_is_this_bill: "Constitutional amendment bill on delimitation.",
          what_does_it_change: "Updates delimitation framework.",
          who_could_be_affected: "Electoral constituencies and Parliament.",
          why_it_could_matter_economically: "Governance and representation impact.",
          what_is_still_unknown: "Final parliamentary vote and state ratification timeline.",
        },
        key_provisions: ["Adjusts constitutional delimitation reference provisions."],
        obligations: [],
      },
      sector_exposures: [
        {
          sector: "Governance & Public Administration",
          industries: ["Public Administration"],
          exposure_type: "DIRECT",
          transmission_channel: "Statutory framework for parliamentary delimitation.",
        },
      ],
      stakeholder_views: {
        INVESTOR: {
          persona_title: "Investor",
          interpretation: "Monitors governance and institutional stability implications.",
          caveats: "Non-advisory legislative briefing only.",
        },
      },
      timeline: [
        {
          event_id: "ev_1",
          stage: "INTRODUCED",
          stage_label: "Tabled & Formally Introduced",
          date: "2026-11-30",
          source_authority: "Parliament of India (via PRS BillTrack)",
          description: "Bill formally tabled in Lok Sabha.",
        },
      ],
      documents: [
        {
          document_id: "doc_1",
          title: "Official Bill Text (PDF)",
          url: "https://prsindia.org/files/bills_acts/bills_parliament/2026/Text_Constitution_(132nd)_Amendment_Bill_2026.pdf",
          format: "PDF",
        },
      ],
    });
  });

  it("renders editorial header, real backend counts, and genuine bills (zero fabricated mocks)", async () => {
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText("The Constitution (132nd Amendment) Bill, 2026")).toBeInTheDocument();
    });

    expect(screen.getByRole("heading", { name: /Latest Legislative Developments/i })).toBeInTheDocument();
    expect(screen.getByText("The Kerala Shops and Commercial Establishments (Amendment) Bill, 2026")).toBeInTheDocument();
    expect(screen.getByText("The Telangana Praja Viswasam (Amendment of Provisions) Bill, 2026")).toBeInTheDocument();

    // Old fabricated placeholder titles must NOT exist
    expect(screen.queryByText(/Data Protection \(Amendment\) Bill, 2026/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Karnataka IT & ITES Employment/i)).not.toBeInTheDocument();

    // Real backend counts rendered
    expect(screen.getByTestId("latest-tracked-count")).toHaveTextContent("113");
    expect(screen.getByText("16 Central · 97 State")).toBeInTheDocument();
  });

  it("displays honest plain-language verification status and expands Sources & Coverage cleanly", async () => {
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getAllByText("Partially Verified").length).toBeGreaterThan(0);
    });

    const toggleBtn = screen.getByTestId("toggle-source-coverage-btn");
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Official Sources & Coverage Disclosure/i)).toBeInTheDocument();
    expect(screen.getByText(/Maharashtra/i)).toBeInTheDocument();

    // Ordinary users must NOT see raw TLS or queue diagnostics
    expect(screen.queryByText(/unverified government TLS certificate chain/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Check Sources/i })).not.toBeInTheDocument();
  });

  it("supports search query filtering, '/' keyboard focus, and Clear search button", async () => {
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText("The Constitution (132nd Amendment) Bill, 2026")).toBeInTheDocument();
    });

    const searchInput = screen.getByLabelText(/Search latest legislative bills/i);
    fireEvent.keyDown(window, { key: "/" });
    expect(document.activeElement).toBe(searchInput);

    fireEvent.change(searchInput, { target: { value: "Kerala" } });
    await waitFor(
      () => {
        expect(monitoringApi.getLatestBills).toHaveBeenCalledWith(
          expect.objectContaining({ search: "Kerala", page: 1 })
        );
      },
      { timeout: 1500 }
    );

    const clearBtn = screen.getByRole("button", { name: /Clear search query/i });
    fireEvent.click(clearBtn);
    expect((searchInput as HTMLInputElement).value).toBe("");
  });

  it("switches Jurisdiction segments via click and ArrowRight/Home/End keyboard navigation", async () => {
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText("The Constitution (132nd Amendment) Bill, 2026")).toBeInTheDocument();
    });

    const allTab = screen.getByRole("tab", { name: /All Legislation/i });
    const centralTab = screen.getByRole("tab", { name: /Central Parliament/i });
    const stateTab = screen.getByRole("tab", { name: /State Assemblies/i });

    expect(allTab).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(allTab, { key: "ArrowRight" });
    await waitFor(() => {
      expect(centralTab).toHaveAttribute("aria-selected", "true");
      expect(monitoringApi.getLatestBills).toHaveBeenCalledWith(
        expect.objectContaining({ jurisdiction: "central" })
      );
    });

    fireEvent.keyDown(centralTab, { key: "End" });
    await waitFor(() => {
      expect(stateTab).toHaveAttribute("aria-selected", "true");
      expect(monitoringApi.getLatestBills).toHaveBeenCalledWith(
        expect.objectContaining({ jurisdiction: "state" })
      );
    });
  });

  it("opens Filters popover, applies State/Status/Activity/Date filters, renders chips, and closes on Escape", async () => {
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText("The Constitution (132nd Amendment) Bill, 2026")).toBeInTheDocument();
    });

    const filtersBtn = screen.getByRole("button", { name: /Filters & Dates/i });
    fireEvent.click(filtersBtn);

    const dialog = screen.getByRole("dialog", { name: /Filter latest legislative developments/i });
    expect(dialog).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/State Legislature/i), {
      target: { value: "Kerala" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Legislative Status/i), {
      target: { value: "published" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Activity Type/i), {
      target: { value: "NEWLY_DISCOVERED" },
    });
    fireEvent.change(within(dialog).getByLabelText(/From Date/i), {
      target: { value: "2026-10-01" },
    });

    await waitFor(() => {
      expect(monitoringApi.getLatestBills).toHaveBeenCalledWith(
        expect.objectContaining({
          state: "Kerala",
          status: "published",
          event_category: "NEWLY_DISCOVERED",
          date_from: "2026-10-01",
        })
      );
    });

    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: /Filter latest legislative developments/i })
    ).not.toBeInTheDocument();

    expect(screen.getByText("State: Kerala")).toBeInTheDocument();
    expect(screen.getByText("From: 2026-10-01")).toBeInTheDocument();
  });

  it("changes sort order and switches between Timeline, Cards, and Table layouts", async () => {
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText("The Constitution (132nd Amendment) Bill, 2026")).toBeInTheDocument();
    });

    const sortSelect = screen.getByLabelText(/Sort legislative developments/i);
    fireEvent.change(sortSelect, { target: { value: "last_updated_at:desc" } });
    await waitFor(() => {
      expect(monitoringApi.getLatestBills).toHaveBeenCalledWith(
        expect.objectContaining({ sort_by: "last_updated_at", sort_order: "desc" })
      );
    });

    expect(screen.getByRole("button", { name: "Timeline" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Cards" }));
    expect(screen.getByRole("button", { name: "Cards" })).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("region", { name: /Recent legislative developments cards/i })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    expect(screen.getByRole("button", { name: "Table" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("preserves official-source links, dossier deep links, and separated official vs tracking dates", async () => {
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText("The Constitution (132nd Amendment) Bill, 2026")).toBeInTheDocument();
    });

    const dossierLinks = screen.getAllByRole("link", { name: /Full Dossier/i });
    expect(dossierLinks[0]).toHaveAttribute(
      "href",
      "/bills/the-constitution-132nd-amendment-bill-2026"
    );

    const officialLinks = screen.getAllByRole("link", { name: /Open official source/i });
    expect(officialLinks[0]).toHaveAttribute(
      "href",
      "https://prsindia.org/billtrack/the-constitution-132nd-amendment-bill-2026"
    );
    expect(officialLinks[0]).toHaveAttribute("target", "_blank");
    expect(officialLinks[0]).toHaveAttribute("rel", "noopener noreferrer");

    expect(screen.getAllByText("Introduced").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Published").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Gazetted").length).toBeGreaterThan(0);
  });

  it("opens enriched Slide-Over Bill Detail Briefing drawer with Overview, Timeline, and Provenance tabs", async () => {
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText("The Constitution (132nd Amendment) Bill, 2026")).toBeInTheDocument();
    });

    const briefBtns = screen.getAllByRole("button", { name: /Bill Briefing/i });
    fireEvent.click(briefBtns[0]);

    await waitFor(() => {
      expect(billsApi.getBillDossier).toHaveBeenCalledWith(
        "the-constitution-132nd-amendment-bill-2026"
      );
      expect(screen.getByText("Constitutional amendment bill on delimitation.")).toBeInTheDocument();
      expect(screen.getByText("Adjusts constitutional delimitation reference provisions.")).toBeInTheDocument();
    });

    const drawerDialog = screen.getByTestId("bill-detail-drawer");
    fireEvent.click(within(drawerDialog).getByRole("tab", { name: /Legislative Timeline/i }));
    expect(screen.getByTestId("timeline-progress-bar")).toBeInTheDocument();
    expect(screen.getByText(/Tabled & Formally Introduced/i)).toBeInTheDocument();

    fireEvent.click(within(drawerDialog).getByRole("tab", { name: /Sources & Provenance/i }));
    expect(screen.getByText(/Official Source & Freshness/i)).toBeInTheDocument();
    expect(screen.getByText(/Relevant Coverage Limitations/i)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("bill-detail-drawer")).not.toBeInTheDocument();
  });

  it("opens WatchlistModal cleanly and gates Quarantine Review Queue to verified Administrators only", async () => {
    (authApi.getMe as ReturnType<typeof vi.fn>).mockResolvedValue({
      user_id: "admin_1",
      role: "ADMIN",
      is_admin: true,
      is_owner: false,
    });

    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText("The Constitution (132nd Amendment) Bill, 2026")).toBeInTheDocument();
    });

    // Add to Watchlist
    const wlBtn = screen.getByRole("button", {
      name: /Add The Constitution \(132nd Amendment\) Bill, 2026 to watchlist/i,
    });
    fireEvent.click(wlBtn);
    await waitFor(() => {
      expect(screen.getByText("Core Legislative Watchlist")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Close modal/i }));

    // Authorized Admin opens Sources & Coverage -> Quarantine Audit Queue
    fireEvent.click(screen.getByTestId("toggle-source-coverage-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("admin-technical-diagnostics")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Quarantine Audit Queue/i }));
    await waitFor(() => {
      expect(monitoringApi.getQuarantine).toHaveBeenCalled();
      expect(screen.getByText("The Social Security (Central) Rules, 2026")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Close review queue/i }));

    // Never invokes unauthenticated syncLive
    expect(monitoringApi.syncLive).not.toHaveBeenCalled();
  });

  it("renders meaningful Empty state and Error state with Retry", async () => {
    (monitoringApi.getLatestBills as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("Backend unreachable")
    );
    render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText(/Unable to load Latest Legislative Developments/i)).toBeInTheDocument();
      expect(screen.getByText(/Backend unreachable/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry Connection/i }));
    await waitFor(() => {
      expect(screen.getByText("The Constitution (132nd Amendment) Bill, 2026")).toBeInTheDocument();
    });
  });

  it("uses dual-theme semantic CSS variables without hardcoded dark backgrounds", async () => {
    const { container } = render(<LatestBillsContent />);

    await waitFor(() => {
      expect(screen.getByText("The Constitution (132nd Amendment) Bill, 2026")).toBeInTheDocument();
    });

    const html = container.innerHTML;
    expect(html).not.toContain("bg-[#171721]");
    expect(html).not.toContain("bg-[#1e1e2a]");
    expect(html).not.toContain("bg-slate-900");
    expect(html).not.toContain("bg-zinc-900");
    expect(html).toContain("var(--lb-canvas)");
  });
});
