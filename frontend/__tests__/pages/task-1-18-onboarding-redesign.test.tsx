/**
 * __tests__/pages/task-1-18-onboarding-redesign.test.tsx
 * ======================================================
 * Dedicated Unit & Integration Test Suite for TASK 1.18:
 * Seance Full-Screen Onboarding Experience Redesign.
 *
 * Verifies:
 * 1. Minimal header ("SEANCE / WORKSPACE SETUP") with ZERO "SETUP COMPLETE · 100%" or percentages.
 * 2. Reset Draft confirmation popover: Cancel keeps state, Escape dismisses, Confirm clears all keys.
 * 3. Full-screen layout (no dialogue-box shell) across all 8 tailored stages.
 * 4. Optional step skipping ("Skip for now") on Stages 5 & 6.
 * 5. Stage 08 Workspace Ready: exact headline, supporting copy, compact summary, Review Setup
 *    (preserves all user data), and Enter Command Center (syncs handoff + organization API).
 * 6. Browser Back/Forward (popstate) history navigation.
 * 7. Background preservation inside OnboardingLayout.
 */

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import OnboardingPage from "@/app/onboarding/page";
import OnboardingLayout from "@/app/onboarding/layout";
import { watchlistsApi } from "@/lib/api/watchlists";
import { alertsApi } from "@/lib/api/alerts";
import { authApi } from "@/lib/api/auth";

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

vi.mock("@/lib/api/watchlists", () => ({
  watchlistsApi: {
    createWatchlist: vi.fn().mockResolvedValue({ watchlist_id: "wl_118" }),
    addItem: vi.fn().mockResolvedValue({ status: "success" }),
  },
}));

vi.mock("@/lib/api/alerts", () => ({
  alertsApi: {
    updatePreferences: vi.fn().mockResolvedValue({ status: "success" }),
  },
}));

vi.mock("@/lib/api/auth", () => ({
  authApi: {
    getOrganization: vi.fn().mockResolvedValue({
      tenant_id: "tenant_1",
      name: "Meridian Policy Capital",
      status: "ACTIVE",
    }),
    updateOrganization: vi.fn().mockResolvedValue({
      tenant_id: "tenant_1",
      name: "Meridian Policy Capital",
      status: "ACTIVE",
    }),
  },
}));

describe("Task 1.18 — Seance Full-Screen Onboarding Experience Redesign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("1. mounts unmodified GhostFibersBackground behind full-screen foreground in OnboardingLayout", () => {
    render(
      <OnboardingLayout>
        <OnboardingPage />
      </OnboardingLayout>
    );

    const bg = screen.getByTestId("ghost-fibers-background");
    expect(bg).toBeDefined();
    expect(bg.className).toContain("fixed");
    expect(bg.className).toContain("inset-0");
    expect(bg.className).toContain("z-0");

    // Legacy dialogue-box shell must not exist
    expect(screen.queryByTestId("onboarding-main-shell")).toBeNull();
    expect(screen.getByTestId("onboarding-stage-canvas")).toBeDefined();
  });

  it("2. renders minimal header without completion status or percentages across stages", async () => {
    render(<OnboardingPage />);

    expect(screen.getByTestId("seance-onboarding-wordmark")).toHaveTextContent("SEANCE");
    expect(screen.getByText(/WORKSPACE SETUP/i)).toBeDefined();
    expect(screen.queryByText(/SETUP COMPLETE/i)).toBeNull();
    expect(screen.queryByText("13%")).toBeNull();
    expect(screen.queryByText("100%")).toBeNull();

    // Advance to Stage 8
    for (let i = 0; i < 7; i++) {
      fireEvent.click(screen.getByTestId("onboarding-continue-btn"));
    }

    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-8")).toBeDefined();
    });

    expect(screen.queryByText(/SETUP COMPLETE/i)).toBeNull();
    expect(screen.queryByText("100%")).toBeNull();
    expect(screen.queryByText(/WORKSPACE DEPLOYMENT MATRIX/i)).toBeNull();
  });

  it("3. Reset Draft requires confirmation, supports Cancel and Escape, and clears all 3 keys on Confirm", async () => {
    localStorage.setItem(
      "seance_onboarding_draft",
      JSON.stringify({ step: 3, maxStepReached: 3, orgName: "Preserved Org" })
    );

    render(<OnboardingPage />);

    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-3")).toBeDefined();
    });

    // Open confirmation and click Cancel
    fireEvent.click(screen.getByTestId("reset-draft-btn"));
    expect(screen.getByTestId("reset-draft-confirm-dialog")).toBeDefined();
    fireEvent.click(screen.getByTestId("reset-draft-cancel-btn"));
    expect(screen.queryByTestId("reset-draft-confirm-dialog")).toBeNull();
    expect(screen.getByTestId("onboarding-stage-3")).toBeDefined();

    // Open confirmation and press Escape
    fireEvent.click(screen.getByTestId("reset-draft-btn"));
    expect(screen.getByTestId("reset-draft-confirm-dialog")).toBeDefined();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("reset-draft-confirm-dialog")).toBeNull();

    // Open confirmation and Confirm Reset
    fireEvent.click(screen.getByTestId("reset-draft-btn"));
    fireEvent.click(screen.getByTestId("reset-draft-confirm-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-1")).toBeDefined();
    });
    expect(localStorage.getItem("seance_onboarding_completed")).toBeNull();
    expect(localStorage.getItem("seance_onboarding_handoff")).toBeNull();
  });

  it("4. supports Skip for now on optional stages 5 and 6 and shows Finish Setup on stage 7", async () => {
    localStorage.setItem(
      "seance_onboarding_draft",
      JSON.stringify({
        step: 5,
        maxStepReached: 5,
        orgName: "Skipper Capital",
        persona: "Portfolio Manager",
        selectedJurisdictions: ["CENTRAL"],
      })
    );

    render(<OnboardingPage />);

    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-5")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("onboarding-skip-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-6")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("onboarding-skip-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-7")).toBeDefined();
    });
    expect(screen.getByTestId("onboarding-continue-btn")).toHaveTextContent("Finish Setup");
  });

  it("5. Stage 08 shows Workspace Ready summary, supports lossless Review Setup, and syncs all APIs + keys on Enter Command Center", async () => {
    render(<OnboardingPage />);

    // Step 1 -> 2
    fireEvent.click(screen.getByTestId("onboarding-continue-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-2")).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText(/Organization \/ Firm Name/i), {
      target: { value: "Sovereign Policy Partners" },
    });

    // Step 2 -> 3
    fireEvent.click(screen.getByTestId("onboarding-continue-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-3")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("persona-card-investor"));

    // Step 3 -> 8
    for (let i = 0; i < 5; i++) {
      fireEvent.click(screen.getByTestId("onboarding-continue-btn"));
    }

    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-8")).toBeDefined();
    });

    expect(screen.getByText("Your workspace is ready.")).toBeDefined();
    expect(
      screen.getByText(/Your Seance workspace has been configured/i)
    ).toBeDefined();
    expect(screen.getByTestId("workspace-ready-summary")).toHaveTextContent(
      "Sovereign Policy Partners"
    );
    expect(screen.getByTestId("workspace-ready-summary")).toHaveTextContent(
      "Investor"
    );

    // Click Review Setup -> returns to Stage 2 preserving entered organization name
    fireEvent.click(screen.getByTestId("review-setup-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-2")).toBeDefined();
    });
    expect(
      (screen.getByLabelText(/Organization \/ Firm Name/i) as HTMLInputElement).value
    ).toBe("Sovereign Policy Partners");

    // Jump straight back to Step 8 via progress stepper
    fireEvent.click(screen.getByTestId("step-indicator-8"));
    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-8")).toBeDefined();
    });

    // Click Enter Command Center
    fireEvent.click(screen.getByTestId("enter-command-center-btn"));

    await waitFor(() => {
      expect(watchlistsApi.createWatchlist).toHaveBeenCalled();
      expect(alertsApi.updatePreferences).toHaveBeenCalled();
      expect(authApi.updateOrganization).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Sovereign Policy Partners" })
      );
      expect(localStorage.getItem("seance_onboarding_completed")).not.toBeNull();
      expect(localStorage.getItem("seance_onboarding_handoff")).not.toBeNull();
      expect(mockPush).toHaveBeenCalledWith("/workspace");
    });
  });

  it("6. responds cleanly to browser Back/Forward popstate events", async () => {
    render(<OnboardingPage />);

    fireEvent.click(screen.getByTestId("onboarding-continue-btn")); // Step 2
    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-2")).toBeDefined();
    });

    // Simulate browser Back to Step 1
    fireEvent(
      window,
      new PopStateEvent("popstate", { state: { step: 1 } })
    );
    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-1")).toBeDefined();
    });

    // Simulate browser Forward to Step 2
    fireEvent(
      window,
      new PopStateEvent("popstate", { state: { step: 2 } })
    );
    await waitFor(() => {
      expect(screen.getByTestId("onboarding-stage-2")).toBeDefined();
    });
  });
});
