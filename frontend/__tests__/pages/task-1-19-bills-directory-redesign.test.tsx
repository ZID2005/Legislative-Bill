/**
 * __tests__/pages/task-1-19-bills-directory-redesign.test.tsx
 * ===========================================================
 * Task 1.19 — Seance Legislative Directory Redesign & Navigation Cleanup
 * Unit & Integration Verification Suite.
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

// Mock Next.js navigation
let mockPathname = "/bills";
let mockSearchParams = new URLSearchParams();
const mockReplace = vi.fn();
const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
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

vi.mock("@/lib/api/bills", () => ({
  billsApi: {
    listBills: vi.fn(),
  },
}));

vi.mock("@/lib/api/auth", () => ({
  authApi: {
    getMe: vi.fn().mockResolvedValue({
      user_id: "u1",
      email: "analyst@seance.org",
      display_name: "Lead Analyst",
      role: "MEMBER",
      tenant_id: "default",
    }),
    logout: vi.fn(),
  },
}));

vi.mock("@/lib/api/monitoring", () => ({
  monitoringApi: {
    getOverview: vi.fn().mockResolvedValue({
      total_sources: 12,
      enabled_sources: 12,
      system_status: "OPERATIONAL",
    }),
    getFreshness: vi.fn().mockResolvedValue({
      overall_status: "LIVE",
      as_of: "2026-12-03T08:00:00Z",
      timestamp: "2026-12-03T08:00:00Z",
      total_datasets: 9,
      live_count: 8,
      recent_count: 0,
      stale_count: 0,
      not_available_count: 1,
      datasets: [],
    }),
  },
}));

vi.mock("@/lib/api/portfolio", () => ({
  portfolioApi: {
    listPortfolios: vi.fn().mockResolvedValue([]),
    importHoldings: vi.fn(),
  },
}));

vi.mock("@/hooks/useSearch", () => ({
  useSearch: () => ({
    query: "",
    results: null,
    loading: false,
    search: vi.fn(),
    clearSearch: vi.fn(),
  }),
}));

import { billsApi } from "@/lib/api/bills";
import BillsContent from "@/app/bills/BillsContent";
import { TopNavbar, NAV_GROUPS } from "@/components/layout/TopNavbar";
import type { BillSummaryItem, PaginatedResponse } from "@/types/api";

const SAMPLE_CENTRAL_BILL: BillSummaryItem = {
  bill_id: "the-banking-laws-amendment-bill-2024",
  jurisdiction: "central",
  state: null,
  title: "The Banking Laws (Amendment) Bill, 2024",
  short_title: "The Banking Laws (Amendment) Bill, 2024",
  bill_number: "Bill No. 108 of 2024",
  legislature: "Parliament of India",
  house: "Lok Sabha",
  year: 2024,
  introduction_date: "2024-08-09",
  assent_date: null,
  status: "passed_both",
  policy_domain: "Financial Regulation",
  economic_sectors: ["Banking & Financial Services"],
  secondary_sectors: [],
  stakeholders: ["Listed Corporates"],
  summary:
    "Amends the Reserve Bank of India Act, 1934 and the Banking Regulation Act, 1949 to modernize governance.",
  company_exposure_count: 10,
  listed_company_exposure_count: 10,
  market_relevance: "HIGH",
  modeling_eligibility: "ELIGIBLE",
  data_sufficiency: "COMPLETE",
  source_url: "https://prsindia.org/billtrack/the-banking-laws-amendment-bill-2024",
  pdf_url: "https://prsindia.org/files/bills_spec/the-banking-laws-amendment-bill-2024.pdf",
  data_quality: "VERIFIED",
};

const SAMPLE_STATE_BILL: BillSummaryItem = {
  bill_id: "telangana-vs-bill-2-2026",
  jurisdiction: "state",
  state: "Telangana",
  title: "The Telangana Goods and Services Tax (Second Amendment) Bill, 2026",
  short_title: "Telangana GST Second Amendment Bill, 2026",
  bill_number: "L.A. Bill No. 2 of 2026",
  legislature: "Telangana Legislative Assembly",
  house: "vidhan_sabha",
  year: 2026,
  introduction_date: "2026-03-14",
  assent_date: null,
  status: "introduced",
  policy_domain: "Taxation",
  economic_sectors: ["Taxation"],
  secondary_sectors: [],
  stakeholders: ["Businesses"],
  summary: "State GST compliance and input tax credit administration updates in Telangana.",
  company_exposure_count: 0,
  listed_company_exposure_count: 0,
  market_relevance: "NONE",
  modeling_eligibility: "NOT_ELIGIBLE",
  data_sufficiency: "COMPLETE",
  source_url: null,
  pdf_url: null,
  data_quality: "VERIFIED",
};

function makePaginated(
  items: BillSummaryItem[],
  total = 66,
  page = 1,
  limit = 25
): PaginatedResponse<BillSummaryItem> {
  return {
    items,
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
  };
}

describe("Task 1.19 — Bills Directory Redesign & Navigation Cleanup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = "/bills";
    mockSearchParams = new URLSearchParams();

    vi.mocked(billsApi.listBills).mockImplementation(
      async (params?: Record<string, unknown>) => {
        const pageNum = typeof params?.page === "number" ? params.page : 1;
        if (params?.jurisdiction === "central") {
          return makePaginated([SAMPLE_CENTRAL_BILL], 22, pageNum, 25);
        }
        if (params?.jurisdiction === "state") {
          return makePaginated([SAMPLE_STATE_BILL], 44, pageNum, 25);
        }
        if (params?.search === "nonexistent-xyz") {
          return makePaginated([], 0, 1, 25);
        }
        if (params?.status === "introduced") {
          return makePaginated([SAMPLE_STATE_BILL], 3, 1, 25);
        }
        return makePaginated(
          [SAMPLE_CENTRAL_BILL, SAMPLE_STATE_BILL],
          66,
          pageNum,
          25
        );
      }
    );
  });

  it("renders editorial header with eyebrow, heading, description, and 66 indexed count without decorative FACT badge", async () => {
    render(<BillsContent />);

    expect(screen.getByText("LEGISLATIVE INTELLIGENCE")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Bills Directory" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Explore Central Parliamentary legislation and State Assembly enactments through one searchable legislative index."
      )
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId("directory-primary-count")).toHaveTextContent("66");
    });
    expect(screen.getByText("Indexed Enactments")).toBeInTheDocument();
    // Decorative [FACT] badge removed from directory heading
    expect(screen.queryByText("[FACT]")).not.toBeInTheDocument();
  });

  it("distinguishes filtered counts from total 66 indexed records when switching jurisdictions", async () => {
    render(<BillsContent />);

    await waitFor(() => {
      expect(screen.getByTestId("directory-primary-count")).toHaveTextContent("66");
    });

    // Switch to State Assemblies segment
    const stateTab = screen.getByRole("tab", { name: "State Assemblies" });
    fireEvent.click(stateTab);

    await waitFor(() => {
      expect(screen.getByTestId("directory-primary-count")).toHaveTextContent("44");
    });
    expect(screen.getByText("Matching Enactments")).toBeInTheDocument();
    expect(screen.getByTestId("directory-secondary-count")).toHaveTextContent(
      "Showing filtered view of 66 total indexed records"
    );

    // State boundary notice is displayed and expandable
    expect(
      screen.getByRole("region", { name: /State legislation modeling boundary/i })
    ).toBeInTheDocument();
    const detailsBtn = screen.getByRole("button", { name: /Boundary details/i });
    fireEvent.click(detailsBtn);
    expect(
      screen.getByText(/market prediction is not currently available for state legislation/i)
    ).toBeInTheDocument();

    // No redundant jurisdiction filter chip or Clear all action below search
    expect(screen.queryByText(/Jurisdiction:/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Clear all$/i })).not.toBeInTheDocument();

    // URL query parameter synced
    expect(mockReplace).toHaveBeenCalledWith("/bills?jurisdiction=state", {
      scroll: false,
    });
  });

  it("supports keyboard ArrowRight and ArrowLeft navigation across the three jurisdiction segments", async () => {
    render(<BillsContent />);

    await waitFor(() => {
      expect(billsApi.listBills).toHaveBeenCalled();
    });

    const allTab = screen.getByRole("tab", { name: "All Legislation" });
    expect(allTab).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(allTab, { key: "ArrowRight" });
    const centralTab = screen.getByRole("tab", { name: "Central Parliament" });
    expect(centralTab).toHaveAttribute("aria-selected", "true");

    await waitFor(() => {
      expect(screen.getByTestId("directory-primary-count")).toHaveTextContent("22");
    });

    fireEvent.keyDown(centralTab, { key: "ArrowRight" });
    const stateTab = screen.getByRole("tab", { name: "State Assemblies" });
    expect(stateTab).toHaveAttribute("aria-selected", "true");
  });

  it("renders redesigned Table view with full titles, State name, restrained statuses, L1/L2 tiers, info popover, and View Dossier links", async () => {
    render(<BillsContent />);

    const table = await screen.findByRole("table", {
      name: /Legislative enactments directory/i,
    });

    expect(
      within(table).getByText("The Banking Laws (Amendment) Bill, 2024")
    ).toBeInTheDocument();
    expect(
      within(table).getByText(
        "The Telangana Goods and Services Tax (Second Amendment) Bill, 2026"
      )
    ).toBeInTheDocument();

    // Secondary metadata: bill numbers, years, and category labels
    expect(within(table).getByText("Bill No. 108 of 2024")).toBeInTheDocument();
    expect(within(table).getByText("L.A. Bill No. 2 of 2026")).toBeInTheDocument();
    expect(within(table).getByText("Financial Regulation")).toBeInTheDocument();
    expect(within(table).getByText("Taxation")).toBeInTheDocument();

    // Subtle row-hover transition class present on rows
    expect(table.querySelectorAll("tr.bd-table-row").length).toBe(2);

    // State name visible
    expect(within(table).getByText("Telangana")).toBeInTheDocument();

    // Human-readable restrained statuses (not raw "passed_both")
    expect(within(table).getAllByText("Passed Both Houses").length).toBeGreaterThanOrEqual(1);
    expect(within(table).getAllByText("Introduced").length).toBeGreaterThanOrEqual(1);
    expect(within(table).queryByText("passed_both")).not.toBeInTheDocument();

    // Modeling tier classifications + accessible header info popover
    expect(within(table).getAllByText("L1").length).toBeGreaterThanOrEqual(1);
    expect(within(table).getAllByText("L2").length).toBeGreaterThanOrEqual(1);

    const infoBtn = within(table).getByRole("button", {
      name: /Explain L1 and L2 modeling tier classifications/i,
    });
    fireEvent.click(infoBtn);
    expect(
      screen.getByRole("dialog", { name: /Modeling tier classifications/i })
    ).toBeInTheDocument();

    // View Dossier links preserve exact /bills/[billId] navigation
    const dossierLink = within(table).getByRole("link", {
      name: /View Dossier for The Banking Laws \(Amendment\) Bill, 2024/i,
    });
    expect(dossierLink).toHaveAttribute(
      "href",
      "/bills/the-banking-laws-amendment-bill-2024"
    );
  });

  it("switches to Cards view and displays exposure count only when available (> 0)", async () => {
    render(<BillsContent />);

    await screen.findByRole("table", {
      name: /Legislative enactments directory/i,
    });

    const cardsBtn = screen.getByRole("button", { name: /Cards/i });
    fireEvent.click(cardsBtn);

    const cardGrid = screen.getByRole("list", {
      name: /Legislative enactments card grid/i,
    });
    expect(cardGrid).toBeInTheDocument();

    // Restrained card entrance animation & category labels rendered on cards
    expect(cardGrid.querySelectorAll("article.bd-card-enter").length).toBe(2);
    expect(within(cardGrid).getByText("Financial Regulation")).toBeInTheDocument();
    expect(within(cardGrid).getByText("Taxation")).toBeInTheDocument();

    // Central bill with 10 exposures shows "10 Exposures"; State bill with 0 does not show "0 Exposures"
    expect(within(cardGrid).getByText("10 Exposures")).toBeInTheDocument();
    expect(within(cardGrid).queryByText(/^0 Exposures$/i)).not.toBeInTheDocument();

    // Both cards have View Dossier actions
    const dossierLinks = within(cardGrid).getAllByRole("link", {
      name: /View Dossier/i,
    });
    expect(dossierLinks).toHaveLength(2);
  });

  it("supports search input, clear button, filter popover, and reset empty state", async () => {
    render(<BillsContent />);

    await waitFor(() => {
      expect(screen.getByTestId("directory-primary-count")).toHaveTextContent("66");
    });

    // Open filter popover and filter by status = introduced
    const filtersBtn = screen.getByRole("button", { name: /Filters/i });
    fireEvent.click(filtersBtn);
    expect(
      screen.getByRole("dialog", { name: /Filter legislative directory/i })
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Legislative Status"), {
      target: { value: "introduced" },
    });

    await waitFor(() => {
      expect(screen.getByTestId("directory-primary-count")).toHaveTextContent("3");
    });

    // Search for non-existent record and commit with Enter
    const searchInput = screen.getByRole("searchbox", {
      name: /Search legislative enactments/i,
    });
    fireEvent.change(searchInput, { target: { value: "nonexistent-xyz" } });
    fireEvent.keyDown(searchInput, { key: "Enter" });

    await waitFor(() => {
      expect(
        screen.getByText("No matching legislative enactments")
      ).toBeInTheDocument();
    });

    // Reset search & filters restores full 66 index
    fireEvent.click(
      screen.getByRole("button", { name: /Reset search & filters/i })
    );

    await waitFor(() => {
      expect(screen.getByTestId("directory-primary-count")).toHaveTextContent("66");
    });
  });

  it("keeps the TopNavbar Legislation dropdown focused on 6 public legislative views (without State Assemblies or admin-only Live Intake Feed)", () => {
    const legGroup = NAV_GROUPS.find((g) => g.id === "legislation");
    expect(legGroup).toBeDefined();
    const labels = legGroup!.children!.map((c) => c.label);

    expect(labels).toEqual([
      "Bills Directory",
      "Legislative Explorer",
      "Latest Enactments",
      "Upcoming Calendar",
      "Bill Comparison",
      "Platform Overview",
    ]);
    expect(labels).not.toContain("State Assemblies");
    expect(labels).not.toContain("Live Intake Feed");

    render(<TopNavbar />);
    const legBtn = screen.getByRole("button", { name: /^Legislation$/i });
    fireEvent.click(legBtn);

    const menu = screen.getByRole("menu", { name: /Legislation navigation/i });
    expect(within(menu).getByText("Bills Directory")).toBeInTheDocument();
    expect(within(menu).getByText("Legislative Explorer")).toBeInTheDocument();
    expect(within(menu).getByText("Latest Enactments")).toBeInTheDocument();
    expect(within(menu).getByText("Upcoming Calendar")).toBeInTheDocument();
    expect(within(menu).getByText("Bill Comparison")).toBeInTheDocument();
    expect(within(menu).getByText("Platform Overview")).toBeInTheDocument();
    expect(within(menu).queryByText("State Assemblies")).not.toBeInTheDocument();
    expect(within(menu).queryByText("Live Intake Feed")).not.toBeInTheDocument();
  });
});
