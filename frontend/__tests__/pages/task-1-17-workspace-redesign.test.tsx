/**
 * __tests__/pages/task-1-17-workspace-redesign.test.tsx
 * =====================================================
 * Comprehensive unit & integration tests for Task 1.17:
 * Legislative Workspace Experience Redesign (/workspace).
 *
 * Covers:
 * 1. Persona switching (Investor, Business Owner, Analyst/Researcher, General Public) + keyboard nav
 * 2. New-user empty workspace vs returning-user personalized overview (no empty zero padding)
 * 3. Important Developments (plain-language summaries, jurisdiction filter, expand/collapse, Bill Drawer)
 * 4. Unified Watchlist (tabs, remove confirmation calling watchlistsApi, add item drawer, firewalls)
 * 5. Recent Activity & Alerts (5 filters, alert acknowledgement, empty state)
 * 6. Risk & Anticipation Intelligence (State & Intelligence Firewalls, Help Popover, Analytics Drawer)
 * 7. Compact Ask Seance AI Assistant (persona-synced prompts, grounded API call, collapsible sources)
 * 8. Notifications Drawer, Search/Command Palette, and relocated Discovery Guide / Persona Orientation
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { WorkspacePage } from "@/app/workspace/page";

// Mock Next.js navigation & Link
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/workspace",
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string; [key: string]: any }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

// Mock API modules
vi.mock("@/lib/api/workspace", () => ({
  workspaceApi: {
    getSummary: vi.fn(),
    getActivity: vi.fn(),
    getWatchlistActivity: vi.fn(),
    getAnalyticsSnapshot: vi.fn(),
    getDecisionIntelligence: vi.fn(),
    getChangeFeed: vi.fn(),
  },
}));

vi.mock("@/lib/api/bills", () => ({
  billsApi: {
    listBills: vi.fn(),
    getBill: vi.fn(),
    getBillPlainLanguage: vi.fn(),
    getBillPredictions: vi.fn(),
    getBillAnticipation: vi.fn(),
  },
}));

vi.mock("@/lib/api/companies", () => ({
  companiesApi: {
    listCompanies: vi.fn(),
    getCompanyPredictions: vi.fn(),
    getCompanyAnticipation: vi.fn(),
  },
}));

vi.mock("@/lib/api/watchlists", () => ({
  watchlistsApi: {
    listWatchlists: vi.fn(),
    addItem: vi.fn(),
    removeItem: vi.fn(),
    createWatchlist: vi.fn(),
  },
}));

vi.mock("@/lib/api/alerts", () => ({
  alertsApi: {
    listAlerts: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
  },
}));

vi.mock("@/lib/api/notifications", () => ({
  notificationsApi: {
    listNotifications: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
  },
}));

vi.mock("@/lib/api/ai", () => ({
  aiApi: {
    ask: vi.fn(),
  },
}));

import { workspaceApi } from "@/lib/api/workspace";
import { billsApi } from "@/lib/api/bills";
import { companiesApi } from "@/lib/api/companies";
import { watchlistsApi } from "@/lib/api/watchlists";
import { alertsApi } from "@/lib/api/alerts";
import { notificationsApi } from "@/lib/api/notifications";
import { aiApi } from "@/lib/api/ai";

const mockSummary = {
  user_id: "user_1",
  tenant_id: "tenant_1",
  unread_notifications: 2,
  active_alerts: 3,
  total_alerts: 5,
  watched_bills: 2,
  watched_companies: 2,
  watched_industries: 0,
  watched_sectors: 0,
  watched_states: 0,
  watched_jurisdictions: 0,
  total_watchlists: 1,
  recent_changes_count: 4,
  last_activity_at: "2026-10-10T10:00:00Z",
};

const mockGrouped = {
  bills: [
    {
      entity_type: "BILL",
      entity_id: "the-banking-laws-amendment-bill-2024",
      entity_name: "The Banking Laws (Amendment) Bill, 2024",
      jurisdiction: "central",
      state: null,
      watchlist_id: "wl_default",
      watchlist_name: "Priority Tracker",
      notes: null,
      latest_activity: "Added to Priority Tracker",
      last_activity_at: "2026-10-08T10:00:00Z",
      alert_count: 1,
      deep_link: "/bills/the-banking-laws-amendment-bill-2024",
      extra_metadata: { status: "passed_both", ministry: "Finance" },
    },
    {
      entity_type: "BILL",
      entity_id: "telangana-vs-bill-2-2026",
      entity_name: "The Telangana GST (Second Amendment) Bill, 2026",
      jurisdiction: "state",
      state: "Telangana",
      watchlist_id: "wl_default",
      watchlist_name: "Priority Tracker",
      notes: null,
      latest_activity: "Added to Priority Tracker",
      last_activity_at: "2026-10-08T10:00:00Z",
      alert_count: 0,
      deep_link: "/bills/telangana-vs-bill-2-2026",
      extra_metadata: { status: "passed_both" },
    },
  ],
  companies: [
    {
      entity_type: "COMPANY",
      entity_id: "INE062A01020",
      entity_name: "State Bank of India",
      jurisdiction: "central",
      state: null,
      watchlist_id: "wl_default",
      watchlist_name: "Priority Tracker",
      notes: null,
      latest_activity: "Added to Priority Tracker",
      last_activity_at: "2026-10-08T10:00:00Z",
      alert_count: 0,
      deep_link: "/companies/INE062A01020",
      extra_metadata: { sector: "Banking & Financial Services", is_quant_eligible: true },
    },
    {
      entity_type: "COMPANY",
      entity_id: "INTEL_CORP_1",
      entity_name: "Regional Grid Infra Ltd",
      jurisdiction: "central",
      state: null,
      watchlist_id: "wl_default",
      watchlist_name: "Priority Tracker",
      notes: null,
      latest_activity: "Added to Priority Tracker",
      last_activity_at: "2026-10-08T10:00:00Z",
      alert_count: 0,
      deep_link: "/companies/INTEL_CORP_1",
      extra_metadata: { sector: "Energy", is_quant_eligible: false },
    },
  ],
  industries: [],
  jurisdictions: [],
  total_watched: 4,
};

const mockActivity = {
  items: [
    {
      activity_id: "alert_501",
      activity_type: "BILL_STATUS_CHANGE",
      epistemic_status: "OBSERVED",
      title: "Banking Laws Amendment passed both Houses",
      summary: "Parliamentary bulletin recorded passage in both Houses.",
      entity_type: "BILL",
      entity_id: "the-banking-laws-amendment-bill-2024",
      entity_name: "The Banking Laws (Amendment) Bill, 2024",
      jurisdiction: "central",
      state: null,
      severity: "HIGH",
      timestamp: "2026-10-10T09:00:00Z",
      deep_link: "/bills/the-banking-laws-amendment-bill-2024",
      provenance: {},
    },
    {
      activity_id: "mon_901",
      activity_type: "GAZETTE_UPDATE",
      epistemic_status: "OBSERVED",
      title: "Telangana Assembly Gazette Published",
      summary: "State GST amendment recorded in assembly registry.",
      entity_type: "BILL",
      entity_id: "telangana-vs-bill-2-2026",
      entity_name: "The Telangana GST (Second Amendment) Bill, 2026",
      jurisdiction: "state",
      state: "Telangana",
      severity: "LOW",
      timestamp: "2026-10-09T09:00:00Z",
      deep_link: "/bills/telangana-vs-bill-2-2026",
      provenance: {},
    },
  ],
  total: 2,
};

const mockAnalytics = {
  items: [
    {
      entity_type: "COMPANY",
      entity_id: "INE062A01020",
      entity_name: "State Bank of India",
      epistemic_label: "[PREDICTION]",
      risk_level: "MODERATE",
      risk_score: 0.47,
      anticipation_tier: "NOT_FLAGGED",
      anticipation_score: 0.12,
      prediction_record: {
        prediction_id: "pred_sbi",
        direction: "POSITIVE",
        confidence: "HIGH",
        bill_id: "the-banking-laws-amendment-bill-2024",
      },
      is_state_firewall_active: false,
      is_intelligence_firewall_active: false,
      firewall_note: null,
      updated_at: "2026-10-08T10:00:00Z",
    },
    {
      entity_type: "BILL",
      entity_id: "telangana-vs-bill-2-2026",
      entity_name: "The Telangana GST (Second Amendment) Bill, 2026",
      epistemic_label: "[DERIVED]",
      risk_level: "MEDIUM",
      risk_score: null,
      anticipation_tier: null,
      anticipation_score: null,
      prediction_record: null,
      is_state_firewall_active: true,
      is_intelligence_firewall_active: false,
      firewall_note: "State stock predictions remain strictly 0.",
      updated_at: "2026-10-08T10:00:00Z",
    },
    {
      entity_type: "COMPANY",
      entity_id: "INTEL_CORP_1",
      entity_name: "Regional Grid Infra Ltd",
      epistemic_label: "[DERIVED]",
      risk_level: null,
      risk_score: null,
      anticipation_tier: null,
      anticipation_score: null,
      prediction_record: null,
      is_state_firewall_active: false,
      is_intelligence_firewall_active: true,
      firewall_note: "Qualitative corporate intelligence entity. Quantitative predictions permanently disabled.",
      updated_at: "2026-10-08T10:00:00Z",
    },
    {
      entity_type: "BILL",
      entity_id: "the-banking-laws-amendment-bill-2024",
      entity_name: "The Banking Laws (Amendment) Bill, 2024",
      epistemic_label: "[PREDICTION]",
      risk_level: "MEDIUM",
      risk_score: null,
      anticipation_tier: null,
      anticipation_score: null,
      prediction_record: { model: "Central Ensemble", status: "Indexed" },
      is_state_firewall_active: false,
      is_intelligence_firewall_active: false,
      firewall_note: null,
      updated_at: "2026-10-08T10:00:00Z",
    },
  ],
  total_items: 4,
};

const mockCatalogBills = [
  {
    bill_id: "the-banking-laws-amendment-bill-2024",
    jurisdiction: "central",
    state: null,
    title: "The Banking Laws (Amendment) Bill, 2024",
    status: "passed_both",
    policy_domain: "Financial Regulation",
    economic_sectors: ["Banking & Financial Services", "Insurance"],
    stakeholders: ["Banks", "Depositors"],
    summary: "Updates banking governance norms, nominee rules, and cooperative bank oversight.",
    introduction_date: "2024-08-09",
    modeling_eligibility: "eligible",
  },
  {
    bill_id: "the-coastal-shipping-bill-2024",
    jurisdiction: "central",
    state: null,
    title: "The Coastal Shipping Bill, 2024",
    status: "passed_both",
    policy_domain: "Infrastructure Development",
    economic_sectors: ["Shipping & Logistics", "Ports"],
    stakeholders: ["Shipping Operators", "Port Authorities"],
    summary: "Regulates vessels engaged in coastal trade and maritime licensing.",
    introduction_date: "2024-12-02",
    modeling_eligibility: "eligible",
  },
  {
    bill_id: "the-merchant-shipping-bill-2024",
    jurisdiction: "central",
    state: null,
    title: "The Merchant Shipping Bill, 2024",
    status: "passed_both",
    policy_domain: "Infrastructure Development",
    economic_sectors: ["Shipping & Logistics"],
    stakeholders: ["Seafarers", "Vessel Owners"],
    summary: "Replaces the Merchant Shipping Act, 1958 with modern maritime safety standards.",
    introduction_date: "2024-12-10",
    modeling_eligibility: "eligible",
  },
  {
    bill_id: "the-bills-of-lading-bill-2024",
    jurisdiction: "central",
    state: null,
    title: "The Bills of Lading Bill, 2024",
    status: "introduced",
    policy_domain: "Trade & Commerce",
    economic_sectors: ["Logistics"],
    stakeholders: ["Exporters", "Freight Carriers"],
    summary: "Modernizes maritime bill of lading transfer framework.",
    introduction_date: "2024-08-09",
    modeling_eligibility: "eligible",
  },
  {
    bill_id: "telangana-vs-bill-2-2026",
    jurisdiction: "state",
    state: "Telangana",
    title: "The Telangana GST (Second Amendment) Bill, 2026",
    status: "passed_both",
    policy_domain: "State Finance / Taxation",
    economic_sectors: ["Retail", "MSME"],
    stakeholders: ["Taxpayers", "MSMEs"],
    summary: "Aligns state GST provisions for Telangana businesses and MSMEs.",
    introduction_date: "2026-03-04",
    modeling_eligibility: "not_eligible",
  },
];

describe("Task 1.17 — Legislative Workspace Experience Redesign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    vi.mocked(workspaceApi.getSummary).mockResolvedValue(mockSummary);
    vi.mocked(workspaceApi.getActivity).mockResolvedValue(mockActivity);
    vi.mocked(workspaceApi.getWatchlistActivity).mockResolvedValue(mockGrouped);
    vi.mocked(workspaceApi.getAnalyticsSnapshot).mockResolvedValue(mockAnalytics);
    vi.mocked(workspaceApi.getDecisionIntelligence).mockResolvedValue(null);
    vi.mocked(workspaceApi.getChangeFeed).mockResolvedValue([]);

    vi.mocked(billsApi.listBills).mockImplementation(async (params?: Record<string, any>) => {
      if (params?.jurisdiction === "state") {
        return { items: mockCatalogBills.filter((b) => b.jurisdiction === "state") as any, total: 1, page: 1, limit: 6, pages: 1 };
      }
      return { items: mockCatalogBills.filter((b) => b.jurisdiction === "central") as any, total: 4, page: 1, limit: 8, pages: 1 };
    });
    vi.mocked(billsApi.getBill).mockResolvedValue({
      bill: mockCatalogBills[0],
      provisions: [],
    } as any);
    vi.mocked(billsApi.getBillPlainLanguage).mockResolvedValue({
      bill_id: "the-banking-laws-amendment-bill-2024",
      plain_language: {
        what_is_this_bill: "An official Central bill updating banking governance and depositor nomination rules.",
        what_does_it_change: "Expands nomination options and standardizes regulatory reporting for banks.",
        who_could_be_affected: "Commercial banks, cooperative banks, and retail depositors.",
      },
    });
    vi.mocked(billsApi.getBillPredictions).mockResolvedValue({ predictions: [] });
    vi.mocked(billsApi.getBillAnticipation).mockResolvedValue({ scores: [] });

    vi.mocked(companiesApi.listCompanies).mockResolvedValue({
      items: [
        { company_id: "INE062A01020", isin: "INE062A01020", company_name: "State Bank of India", sector: "Banking", universe_type: "QUANTITATIVE" },
      ] as any,
      total: 1,
      page: 1,
      limit: 25,
      pages: 1,
    });
    vi.mocked(companiesApi.getCompanyPredictions).mockResolvedValue({
      predictions: [
        {
          prediction_id: "pred_sbi",
          event_window: "[-5,+5]",
          predicted_direction: "POSITIVE",
          predicted_confidence: "HIGH",
          confidence_score: 0.84,
          predicted_impact_strength: "MODERATE",
        },
      ],
    });
    vi.mocked(companiesApi.getCompanyAnticipation).mockResolvedValue({ scores: [] });

    vi.mocked(watchlistsApi.listWatchlists).mockResolvedValue([
      {
        watchlist_id: "wl_default",
        name: "Priority Tracker",
        items: [
          { item_id: "item_1", entity_id: "the-banking-laws-amendment-bill-2024", entity_type: "bill" },
          { item_id: "item_2", entity_id: "INE062A01020", entity_type: "company" },
        ],
      } as any,
    ]);
    vi.mocked(watchlistsApi.removeItem).mockResolvedValue({});
    vi.mocked(watchlistsApi.addItem).mockResolvedValue({});

    vi.mocked(alertsApi.listAlerts).mockResolvedValue({ items: [], total: 0 });
    vi.mocked(alertsApi.markAsRead).mockResolvedValue({});
    vi.mocked(notificationsApi.listNotifications).mockResolvedValue({ items: [], total: 0 });
    vi.mocked(notificationsApi.markAllAsRead).mockResolvedValue({});
  });

  it("1. supports switching all four stakeholder personas while preserving workspace data", async () => {
    render(<WorkspacePage />);

    expect(await screen.findByText("Your Legislative Workspace")).toBeInTheDocument();
    // Default persona is Investor
    expect(screen.getByTestId("workspace-primary-action")).toHaveTextContent("Portfolio Exposure");
    expect(screen.getByText("Which bills may affect my portfolio?")).toBeInTheDocument();

    // Switch to Business Owner
    fireEvent.click(screen.getByTestId("persona-tab-business_owner"));
    expect(screen.getByTestId("workspace-primary-action")).toHaveTextContent("Compliance Monitor");
    expect(screen.getByText("Which new regulations may affect my business?")).toBeInTheDocument();

    // Switch to Analyst / Researcher
    fireEvent.click(screen.getByTestId("persona-tab-analyst_researcher"));
    expect(screen.getByTestId("workspace-primary-action")).toHaveTextContent("Browse Bill Dossiers");
    expect(screen.getByText("Show the evidence behind this legislative analysis.")).toBeInTheDocument();

    // Switch to General Public
    fireEvent.click(screen.getByTestId("persona-tab-general_public"));
    expect(screen.getByTestId("workspace-primary-action")).toHaveTextContent("Explore Legislation");
    expect(screen.getByText("Explain an important new bill in simple language.")).toBeInTheDocument();

    // Watchlist items remain completely intact across persona switches
    expect(screen.getByTestId("unified-watchlist-section")).toHaveTextContent("My Watchlist");
    expect(localStorage.getItem("seance_workspace_persona")).toBe("GENERAL_PUBLIC");
  });

  it("2. renders actionable empty state for new users without zero-metric padding", async () => {
    vi.mocked(workspaceApi.getSummary).mockResolvedValue({
      ...mockSummary,
      unread_notifications: 0,
      active_alerts: 0,
      watched_bills: 0,
      watched_companies: 0,
      watched_industries: 0,
      recent_changes_count: 0,
    });
    vi.mocked(workspaceApi.getWatchlistActivity).mockResolvedValue({
      bills: [],
      companies: [],
      industries: [],
      jurisdictions: [],
      total_watched: 0,
    });
    vi.mocked(workspaceApi.getActivity).mockResolvedValue({ items: [], total: 0 });
    vi.mocked(workspaceApi.getAnalyticsSnapshot).mockResolvedValue({ items: [], total_items: 0 });

    render(<WorkspacePage />);

    expect(await screen.findByTestId("workspace-empty-overview")).toBeInTheDocument();
    expect(screen.getByTestId("empty-add-first-entity-btn")).toBeInTheDocument();
    expect(screen.queryByTestId("workspace-overview-strip")).not.toBeInTheDocument();
  });

  it("3. displays Important Developments with plain-language context, expand toggle, and Bill Details Drawer", async () => {
    render(<WorkspacePage />);

    expect(await screen.findByTestId("important-developments-section")).toBeInTheDocument();
    expect(screen.getByTestId("development-item-0")).toBeInTheDocument();

    // Expand progressive disclosure for additional developments
    const expandBtn = await screen.findByTestId("toggle-more-developments-btn");
    fireEvent.click(expandBtn);
    expect(expandBtn).toHaveTextContent(/Show fewer developments/i);

    // Click Understand this Bill to open contextual Bill Details Drawer
    fireEvent.click(screen.getByTestId("understand-bill-btn-0"));

    expect(await screen.findByTestId("bill-detail-drawer-content")).toBeInTheDocument();
    expect(
      await screen.findByText(/An official Central bill updating banking governance/i)
    ).toBeInTheDocument();
    expect(screen.getByTestId("drawer-open-full-dossier-link")).toHaveAttribute(
      "href",
      "/bills/the-banking-laws-amendment-bill-2024"
    );

    // Escape closes drawer
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("bill-detail-drawer-content")).not.toBeInTheDocument();
    });
  });

  it("4. consolidates Watchlist tabs with Intelligence Firewall labeling and remove confirmation", async () => {
    render(<WorkspacePage />);

    const watchlistSection = await screen.findByTestId("unified-watchlist-section");
    expect(watchlistSection).toBeInTheDocument();

    // Switch to Companies tab and verify Quant Eligible vs Qualitative Intel Only
    fireEvent.click(within(watchlistSection).getByRole("button", { name: /^Companies \(2\)/i }));
    expect(within(watchlistSection).getByText("State Bank of India")).toBeInTheDocument();
    expect(within(watchlistSection).getByText("Quant Eligible")).toBeInTheDocument();
    expect(within(watchlistSection).getByText("Regional Grid Infra Ltd")).toBeInTheDocument();
    expect(within(watchlistSection).getByText("Qualitative Intel Only")).toBeInTheDocument();

    // Switch back to Bills and test Remove confirmation flow
    fireEvent.click(within(watchlistSection).getByRole("button", { name: /^Bills \(2\)/i }));
    const removeBtn = await screen.findByTestId(
      "remove-watchlist-item-the-banking-laws-amendment-bill-2024"
    );
    fireEvent.click(removeBtn);

    const confirmYes = screen.getByTestId(
      "confirm-remove-the-banking-laws-amendment-bill-2024"
    );
    fireEvent.click(confirmYes);

    await waitFor(() => {
      expect(watchlistsApi.removeItem).toHaveBeenCalledWith("wl_default", "item_1");
    });
  });

  it("5. enforces State & Intelligence Firewalls in Risk & Anticipation and opens Advanced Analytics Drawer", async () => {
    render(<WorkspacePage />);

    expect(await screen.findByTestId("risk-anticipation-section")).toBeInTheDocument();
    expect(screen.getByTestId("state-firewall-notice")).toHaveTextContent(
      /State stock predictions remain strictly 0/i
    );
    expect(screen.getByTestId("view-advanced-analytics-link")).toHaveAttribute(
      "href",
      "/predictions"
    );

    // Open Advanced Analytics Drawer for eligible Central security (index 0 = State Bank of India)
    fireEvent.click(screen.getByTestId("inspect-analytics-btn-0"));
    expect(await screen.findByTestId("advanced-analytics-drawer-content")).toBeInTheDocument();
    expect(await screen.findByText("[-5,+5]")).toBeInTheDocument();
  });

  it("6. filters Recent Activity & Alerts and supports alert acknowledgement", async () => {
    render(<WorkspacePage />);

    expect(await screen.findByTestId("activity-alerts-section")).toBeInTheDocument();
    expect(screen.getByText("Banking Laws Amendment passed both Houses")).toBeInTheDocument();

    // Filter to Monitoring only
    fireEvent.click(screen.getByRole("tab", { name: /^Monitoring$/i }));
    expect(screen.queryByText("Banking Laws Amendment passed both Houses")).not.toBeInTheDocument();
    expect(screen.getByText("Telangana Assembly Gazette Published")).toBeInTheDocument();

    // Filter to Alerts and acknowledge
    fireEvent.click(screen.getByRole("tab", { name: /^Alerts$/i }));
    const ackBtn = screen.getByRole("button", { name: /Mark read/i });
    fireEvent.click(ackBtn);

    await waitFor(() => {
      expect(alertsApi.markAsRead).toHaveBeenCalledWith("501");
    });
  });

  it("7. opens contextual Notifications Drawer and relocated Platform Discovery Guide Drawer", async () => {
    render(<WorkspacePage />);

    // Open Notifications Drawer
    fireEvent.click(await screen.findByTestId("workspace-notifications-btn"));
    expect(await screen.findByTestId("notifications-drawer-content")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });

    // Open Platform Discovery Guide via More Actions menu
    fireEvent.click(screen.getByTestId("workspace-more-actions-btn"));
    fireEvent.click(screen.getByTestId("menu-open-guidance-btn"));
    expect(await screen.findByTestId("first-run-guidance")).toBeInTheDocument();
  });

  it("8. queries grounded Ask Seance AI Assistant with synced persona", async () => {
    vi.mocked(aiApi.ask).mockResolvedValue({
      content: "Summary of compliance obligations from your watched legislation.",
      context_type: "workspace",
      context_id: "workspace_home",
      persona: "CORPORATE_POLICY",
      operation: "WORKSPACE_AI_GROUNDED",
      success: true,
      is_cached: false,
      disclaimer: "Decision support only. Not legal or investment advice.",
      provenance_sources: ["the-banking-laws-amendment-bill-2024"],
    });

    render(<WorkspacePage />);
    await screen.findByText("Your Legislative Workspace");

    // Switch persona to Business Owner -> AI maps to CORPORATE_POLICY
    fireEvent.click(screen.getByTestId("persona-tab-business_owner"));
    fireEvent.click(screen.getByText("Which new regulations may affect my business?"));

    await waitFor(() => {
      expect(aiApi.ask).toHaveBeenCalledWith({
        question: "Which new regulations may affect my business?",
        context_type: "workspace",
        context_id: "workspace_home",
        persona: "CORPORATE_POLICY",
      });
    });

    expect(
      await screen.findByText(/Summary of compliance obligations/i)
    ).toBeInTheDocument();
  });

  it("9. Task 1.17-W — adapts Watchlist to 3 balanced columns for 3 items and draws factual CAR/confidence gauges only on eligible Central securities", async () => {
    vi.mocked(workspaceApi.getWatchlistActivity).mockResolvedValue({
      ...mockGrouped,
      bills: [
        ...mockGrouped.bills,
        {
          entity_type: "BILL",
          entity_id: "the-telecommunications-act-2023",
          entity_name: "Telecommunications Act",
          jurisdiction: "central",
          state: null,
          watchlist_id: "wl_default",
          watchlist_name: "Priority Tracker",
          notes: null,
          latest_activity: "Added to Priority Tracker",
          last_activity_at: "2026-10-08T10:00:00Z",
          alert_count: 0,
          deep_link: "/bills/the-telecommunications-act-2023",
          extra_metadata: { status: "enacted" },
        },
      ],
      total_watched: 5,
    });
    vi.mocked(companiesApi.getCompanyAnticipation).mockResolvedValue({
      available: true,
      has_anticipation: true,
      company_id: "INE062A01020",
      scores: [
        {
          bill_id: "the-banking-laws-amendment-bill-2024",
          company_isin: "INE062A01020",
          company_symbol: "SBIN",
          official_introduction_date: "2024-08-09",
          market_signal_score: 0.45,
          information_signal_score: 0.52,
          anticipation_score: 0.51,
          classification: "MODERATE_EVIDENCE",
          anticipation_flag: false,
          confidence: "HIGH",
          evidence_count: 3,
          media_data_available: true,
          decision_reason: "Observed pre-event volume/return activity.",
          window_stats: {
            "[-30,-1]": {
              cumulative_abnormal_return: -0.0288,
              volatility: 0.0093,
              daily_car: [-0.01, -0.005, -0.02, -0.0288],
            },
          },
        },
      ],
      total: 1,
    } as any);

    render(<WorkspacePage />);

    const watchlistGrid = await screen.findByTestId("watchlist-cards-grid");
    expect(watchlistGrid).toHaveAttribute("data-item-count", "3");
    expect(watchlistGrid.className).toContain("lg:grid-cols-3");

    // Eligible Central security renders factual risk gauge, observed CAR chart, and confidence bar
    expect(await screen.findByTestId("risk-svg-gauge-0")).toBeInTheDocument();
    expect(await screen.findByTestId("risk-car-chart-0")).toBeInTheDocument();
    expect(await screen.findByTestId("confidence-svg-bar-0")).toBeInTheDocument();

    // State firewall card NEVER renders numeric gauges or event-study charts
    const riskSection = screen.getByTestId("risk-anticipation-section");
    const stateCard = within(riskSection).getByTestId("state-firewall-notice").closest("article");
    expect(stateCard).not.toBeNull();
    expect(within(stateCard!).queryByTestId(/risk-svg-gauge/)).not.toBeInTheDocument();
    expect(within(stateCard!).queryByTestId(/risk-car-chart/)).not.toBeInTheDocument();
    expect(within(stateCard!).queryByTestId(/confidence-svg-bar/)).not.toBeInTheDocument();
  });
});
