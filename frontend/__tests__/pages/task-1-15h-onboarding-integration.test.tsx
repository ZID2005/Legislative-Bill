/**
 * __tests__/pages/task-1-15h-onboarding-integration.test.tsx
 * ==========================================================
 * ONBOARDING FLOW INTEGRATION & PRODUCTION READINESS TEST SUITE
 * Updated for Task 1.18 Full-Screen Onboarding Redesign while preserving
 * all sequential flow, mandatory validation, persistence, keyboard, and reset checks.
 */

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import OnboardingPage from "@/app/onboarding/page";

// Mock next/navigation
const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => "/onboarding",
}));

// Mock API modules
vi.mock("@/lib/api/watchlists", () => ({
  watchlistsApi: {
    createWatchlist: vi.fn().mockResolvedValue({ watchlist_id: "wl_test_456" }),
    addItem: vi.fn().mockResolvedValue({ status: "success" }),
  },
}));

vi.mock("@/lib/api/alerts", () => ({
  alertsApi: {
    updatePreferences: vi.fn().mockResolvedValue({ status: "success" }),
  },
}));

describe("Task 1.15H — Onboarding Flow Integration & Production Readiness", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("1. prevents advancing when mandatory fields are invalid and shows clear actionable errors", async () => {
    render(<OnboardingPage />);

    // Step 1 -> 2
    fireEvent.click(screen.getByTestId("onboarding-continue-btn"));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Organization Profile" })).toBeDefined();
    });

    // Clear org name (< 2 chars)
    const orgInput = screen.getByLabelText(/Organization \/ Firm Name/i);
    fireEvent.change(orgInput, { target: { value: "A" } });
    fireEvent.click(screen.getByTestId("onboarding-continue-btn"));

    const errorAlert = screen.getByTestId("onboarding-validation-error");
    expect(errorAlert).toBeDefined();
    expect(errorAlert.getAttribute("role")).toBe("alert");
    expect(errorAlert.getAttribute("aria-live")).toBe("polite");
    expect(
      screen.getByText(/Please enter a valid organization name \(minimum 2 characters\)/i)
    ).toBeDefined();

    // Fix org name and advance to step 3
    fireEvent.change(orgInput, { target: { value: "Quantitative Capital" } });
    fireEvent.click(screen.getByTestId("onboarding-continue-btn"));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Select Your Persona" })).toBeDefined();
    });

    // Advance to step 4
    fireEvent.click(screen.getByTestId("onboarding-continue-btn"));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Jurisdiction Coverage" })).toBeDefined();
    });

    // Deselect all jurisdictions to test mandatory validation
    fireEvent.click(screen.getByText("Central Parliament of India"));
    fireEvent.click(screen.getByText("Karnataka Legislature"));
    fireEvent.click(screen.getByText("Telangana Legislature"));

    fireEvent.click(screen.getByTestId("onboarding-continue-btn"));
    expect(
      screen.getByText(/Please select at least one parliamentary or state jurisdiction/i)
    ).toBeDefined();
  });

  it("2. form values persist accurately when navigating backward and forward", async () => {
    render(<OnboardingPage />);

    // Step 1 -> 2
    fireEvent.click(screen.getByTestId("onboarding-continue-btn"));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Organization Profile" })).toBeDefined();
    });

    // Custom org name & team size
    const orgInput = screen.getByLabelText(/Organization \/ Firm Name/i);
    fireEvent.change(orgInput, { target: { value: "Nexus Macro Advisors" } });
    fireEvent.click(screen.getByRole("button", { name: /20\+ analysts/i }));

    // Step 2 -> 3
    fireEvent.click(screen.getByTestId("onboarding-continue-btn"));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Select Your Persona" })).toBeDefined();
    });

    // Select Portfolio Manager
    fireEvent.click(screen.getByRole("button", { name: /Portfolio Manager/i }));

    // Step 3 -> 4
    fireEvent.click(screen.getByTestId("onboarding-continue-btn"));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Jurisdiction Coverage" })).toBeDefined();
    });

    // Toggle AP Assembly on
    fireEvent.click(screen.getByText("Andhra Pradesh Assembly"));

    // Navigate BACK to Step 3
    fireEvent.click(screen.getByTestId("onboarding-back-btn"));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Select Your Persona" })).toBeDefined();
    });
    const pmBtn = screen.getByRole("button", { name: /Portfolio Manager/i });
    expect(pmBtn.getAttribute("aria-pressed")).toBe("true");

    // Navigate BACK to Step 2
    fireEvent.click(screen.getByTestId("onboarding-back-btn"));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Organization Profile" })).toBeDefined();
    });
    expect((screen.getByLabelText(/Organization \/ Firm Name/i) as HTMLInputElement).value).toBe(
      "Nexus Macro Advisors"
    );
    expect(
      screen.getByRole("button", { name: /20\+ analysts/i }).getAttribute("aria-pressed")
    ).toBe("true");

    // Navigate Forward again to Step 4
    fireEvent.click(screen.getByTestId("onboarding-continue-btn")); // to 3
    fireEvent.click(screen.getByTestId("onboarding-continue-btn")); // to 4
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Jurisdiction Coverage" })).toBeDefined();
    });
    const apCard = screen.getByLabelText(/Andhra Pradesh Assembly/i);
    expect(apCard.getAttribute("aria-checked")).toBe("true");
  });

  it("3. completed onboarding does not unnecessarily restart and displays Workspace Ready", async () => {
    localStorage.setItem(
      "seance_onboarding_completed",
      JSON.stringify({
        completed: true,
        completedAt: "2026-11-01T10:00:00.000Z",
        orgName: "Established Hedge Fund",
        industryFocus: "Macro Hedge Fund / Portfolio Strategy",
        persona: "Portfolio Manager",
        selectedJurisdictions: ["CENTRAL", "KA"],
        selectedBills: ["bill_01_telecom_2023"],
        digestFrequency: "REAL_TIME",
      })
    );

    render(<OnboardingPage />);

    await waitFor(() => {
      expect(screen.queryByText(/India's Legislative Intelligence Engine/i)).toBeNull();
      expect(screen.getByText("Your workspace is ready.")).toBeDefined();
      expect(screen.getByText(/Established Hedge Fund/i)).toBeDefined();
      expect(screen.queryByText(/SETUP COMPLETE/i)).toBeNull();
      expect(screen.queryByText("100%")).toBeNull();
      expect(
        screen.getByRole("button", { name: /Enter Command Center/i })
      ).toBeDefined();
    });

    // Clicking Enter Command Center navigates directly to /workspace
    fireEvent.click(screen.getByTestId("enter-command-center-btn"));
    expect(mockPush).toHaveBeenCalledWith("/workspace");
  });

  it("4. incomplete onboarding resumes draft state seamlessly on mount", async () => {
    localStorage.setItem(
      "seance_onboarding_draft",
      JSON.stringify({
        step: 6,
        maxStepReached: 6,
        orgName: "Resuming Analyst Corp",
        persona: "Regulatory Affairs Director",
        selectedJurisdictions: ["CENTRAL", "TS"],
        selectedBills: ["bill_02_dpdp_2023"],
        digestFrequency: "WEEKLY",
      })
    );

    render(<OnboardingPage />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Notification & Digest Frequency" })).toBeDefined();
      expect(screen.getAllByText(/Step 6 of 8/i).length).toBeGreaterThanOrEqual(1);
    });

    const weeklyBtn = screen.getByRole("button", { name: /Weekly Brief/i });
    expect(weeklyBtn.getAttribute("aria-pressed")).toBe("true");
  });

  it("5. supports full keyboard interaction (Space and Enter) on Step 4 and Step 5 cards", async () => {
    render(<OnboardingPage />);

    // Advance to Step 4
    fireEvent.click(screen.getByTestId("onboarding-continue-btn")); // 2
    fireEvent.click(screen.getByTestId("onboarding-continue-btn")); // 3
    fireEvent.click(screen.getByTestId("onboarding-continue-btn")); // 4

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Jurisdiction Coverage" })).toBeDefined();
    });

    const klCard = screen.getByLabelText(/Kerala Assembly/i);
    expect(klCard.getAttribute("aria-checked")).toBe("false");

    // Focus and press Space
    fireEvent.keyDown(klCard, { key: " ", code: "Space" });
    expect(klCard.getAttribute("aria-checked")).toBe("true");

    // Press Enter to toggle off
    fireEvent.keyDown(klCard, { key: "Enter", code: "Enter" });
    expect(klCard.getAttribute("aria-checked")).toBe("false");

    // Advance to Step 5
    fireEvent.click(screen.getByTestId("onboarding-continue-btn"));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Create Starter Watchlist" })).toBeDefined();
    });

    const gigCard = screen.getByLabelText(/Karnataka Gig Workers Welfare Act 2024/i);
    expect(gigCard.getAttribute("aria-checked")).toBe("false");

    // Focus and press Enter
    fireEvent.keyDown(gigCard, { key: "Enter", code: "Enter" });
    expect(gigCard.getAttribute("aria-checked")).toBe("true");
  });

  it("6. resets draft and completion state cleanly when Reset Draft is confirmed", async () => {
    localStorage.setItem(
      "seance_onboarding_completed",
      JSON.stringify({
        completed: true,
        orgName: "Done Org",
      })
    );

    render(<OnboardingPage />);

    await waitFor(() => {
      expect(screen.getByText("Your workspace is ready.")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("reset-draft-btn"));
    expect(screen.getByTestId("reset-draft-confirm-dialog")).toBeDefined();
    fireEvent.click(screen.getByTestId("reset-draft-confirm-btn"));

    await waitFor(() => {
      expect(screen.getByText(/India's Legislative Intelligence Engine/i)).toBeDefined();
      expect(screen.getAllByText(/Step 1 of 8/i).length).toBeGreaterThanOrEqual(1);
      expect(localStorage.getItem("seance_onboarding_completed")).toBeNull();
      expect(localStorage.getItem("seance_onboarding_handoff")).toBeNull();
    });
  });
});
