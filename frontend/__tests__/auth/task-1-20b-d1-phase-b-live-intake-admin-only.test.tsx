/**
 * __tests__/auth/task-1-20b-d1-phase-b-live-intake-admin-only.test.tsx
 * =====================================================================
 * Task 1.20B-D1-Phase-B — Live Intake Feed Admin-Only Navigation & Direct Route Protection Suite.
 *
 * Verifies:
 * 1. Complete removal of Live Intake Feed from ordinary user-facing surfaces:
 *    - TopNavbar Legislation dropdown, ordinary Account popover items, ordinary Mobile drawer
 *    - PersonalizedOverview, ActivityAndAlerts, onboarding handoff & workspace persona configs
 * 2. Strict 9-role visibility matrix (via backend-verified GET /api/v1/auth/me):
 *    - Unauthenticated (401 + DEV fallback), Investor, Business Owner, Analyst/Researcher,
 *      General Public, MEMBER, VIEWER -> DENIED (0 admin nav items, 0 operational API calls, 0 operational DOM)
 *    - ADMIN, OWNER -> ALLOWED (admin nav section in desktop popover, mobile drawer, CommandPalette, and /live-discovery)
 * 3. Zero flicker during auth loading & strict anti-spoofing (localStorage, persona, admin-like email).
 * 4. Direct /live-discovery route protection:
 *    - Preserves ?next=<original-route> (including query params) on unauthenticated redirect
 *    - Expired / revoked session (401) clears stale session and redirects to /login
 *    - Mid-session role downgrade (ADMIN -> MEMBER or 403) immediately unmounts operational content and renders Access Denied
 */

import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const mockPush = vi.fn();
const mockReplace = vi.fn();
let mockPathname = "/live-discovery";
let mockSearchParams = new URLSearchParams("");

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  useSearchParams: () => mockSearchParams,
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode;
    href: string;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/theme/ThemeSwitcher", () => ({
  ThemeSwitcher: () => <div data-testid="theme-switcher" />,
}));

vi.mock("@/components/portfolio/ImportHoldingsModal", () => ({
  ImportHoldingsModal: () => null,
}));

vi.mock("@/components/bills/WatchlistModal", () => ({
  WatchlistModal: () => null,
}));

const mockSearch = vi.fn();
const mockClearSearch = vi.fn();

vi.mock("@/hooks/useSearch", () => ({
  useSearch: () => ({
    query: "",
    results: null,
    loading: false,
    search: mockSearch,
    clearSearch: mockClearSearch,
  }),
}));

vi.mock("@/lib/api/auth", () => ({
  authApi: {
    getMe: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/lib/api/monitoring", () => ({
  monitoringApi: {
    getFreshness: vi.fn().mockResolvedValue({
      overall_status: "LIVE",
      as_of: "2026-11-30T10:00:00Z",
      timestamp: "2026-11-30T10:00:00Z",
      total_datasets: 9,
      live_count: 8,
      recent_count: 1,
      stale_count: 0,
      not_available_count: 0,
      datasets: [],
    }),
    getOverview: vi.fn().mockResolvedValue({
      total_sources: 10,
      enabled_sources: 6,
      central_sources: 4,
      state_sources: 6,
      implemented_sources: 6,
      planned_sources: 4,
      total_runs: 12,
      last_run_id: "run_phase_b_01",
      last_run_status: "SUCCESS",
      last_run_at: "2026-11-30T08:01:00Z",
      last_run_new_bills: 2,
      last_run_changed_bills: 1,
      last_run_document_changes: 0,
      last_run_errors: 0,
      total_change_events: 24,
      sources_healthy: 4,
      sources_with_errors: 0,
      sources_never_checked: 2,
      scheduler: { enabled: false, scheduled_running: false, run_in_progress: false },
    }),
    getRuns: vi.fn().mockResolvedValue({
      items: [
        {
          run_id: "run_phase_b_01",
          trigger: "manual",
          started_at: "2026-11-30T08:00:00Z",
          completed_at: "2026-11-30T08:01:00Z",
          duration_seconds: 60,
          status: "SUCCESS",
          sources_checked: 6,
          sources_succeeded: 5,
          sources_failed: 1,
          new_bills: 2,
          changed_bills: 1,
          document_changes: 0,
          errors: [],
          source_results: [],
        },
      ],
      total: 1,
      page: 1,
      limit: 1,
      pages: 1,
    }),
    getLiveKnowledgeStats: vi.fn().mockResolvedValue({
      total_records: 113,
      quarantined_count: 4,
      central_count: 55,
      state_count: 58,
      duplicate_discoveries: 3,
    }),
    getLatestBills: vi.fn().mockResolvedValue({
      items: [
        {
          record_id: "live_rec_01",
          dossier_bill_id: "live_rec_01",
          title: "The Insolvency and Bankruptcy Code (Amendment) Bill, 2026",
          jurisdiction: "central",
          legislative_status: "Introduced",
          source_id: "central_prs",
          source_name: "PRS Legislative Research",
          source_url: "https://prsindia.org/billtrack",
          authority_name: "Parliament of India",
          modeling_eligibility: "KNOWLEDGE_ONLY",
          is_modelled: false,
          has_market_predictions: false,
          introduction_date: "2026-11-18",
          discovered_at: "2026-11-18T12:00:00Z",
          summary: "Updates corporate insolvency resolution timelines.",
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
      pages: 1,
      metrics: {
        total_live_records: 113,
        central_count: 55,
        state_count: 58,
        new_last_7_days: 4,
        updated_last_7_days: 2,
      },
      source_health: {
        overall_status: "DEGRADED",
        verification_status: "PARTIALLY_VERIFIED",
        status_summary: "Official records available; some portals partially verified.",
        last_successful_sync: "2026-11-30T08:00:00Z",
        monitored_sources_count: 6,
        total_configured_sources: 10,
        planned_sources_count: 4,
        live_sources_count: 4,
        sources: [
          {
            source_id: "central_prs",
            source_name: "PRS Legislative Research",
            jurisdiction: "central",
            authority_name: "Parliament of India",
            source_url: "https://prsindia.org/billtrack",
            enabled: true,
            status: "IMPLEMENTED",
            operational_status: "LIVE",
            verification_status: "VERIFIED",
            last_success_at: "2026-11-30T08:00:00Z",
          },
        ],
      },
    }),
    getSourceHealth: vi.fn().mockResolvedValue({
      overall_status: "DEGRADED",
      status_summary: "Admin source health detail",
      last_successful_sync: "2026-11-30T08:00:00Z",
      monitored_sources_count: 6,
      total_configured_sources: 10,
      planned_sources_count: 4,
      live_sources_count: 4,
      sources: [
        {
          source_id: "central_prs",
          source_name: "PRS Legislative Research",
          jurisdiction: "central",
          enabled: true,
          status: "IMPLEMENTED",
          operational_status: "LIVE",
          operational_detail: "Verified HTTP 200 within 24h window",
          documents_discovered: 55,
          documents_quarantined: 4,
        },
      ],
    }),
    getQuarantine: vi.fn().mockResolvedValue({
      items: [
        {
          quarantine_id: "q_001",
          source_id: "central_egazette",
          jurisdiction: "central",
          title: "Industrial Relations (Central) Rules, 2026",
          reason: "NON_BILL_SUBORDINATE_RULES",
          occurrences: 1,
          last_seen_at: "2026-11-29T10:00:00Z",
        },
      ],
      total: 4,
      page: 1,
      limit: 50,
      pages: 1,
    }),
    syncLive: vi.fn(),
  },
}));

import { authApi } from "@/lib/api/auth";
import { monitoringApi } from "@/lib/api/monitoring";
import { ApiError } from "@/lib/errors";
import {
  AUTH_SESSION_CHANGED_EVENT,
  clearSession,
  getAccessToken,
  setSessionToken,
} from "@/lib/auth/session";
import { TopNavbar, NAV_GROUPS } from "@/components/layout/TopNavbar";
import { CommandPalette } from "@/components/ui/CommandPalette";
import { PersonalizedOverview } from "@/components/workspace/PersonalizedOverview";
import { ActivityAndAlerts } from "@/components/workspace/ActivityAndAlerts";
import { PERSONA_CONFIGS } from "@/lib/onboarding/handoff";
import { WORKSPACE_PERSONA_VIEWS } from "@/lib/workspace/personaConfig";
import { LiveIntakeFeedContent } from "@/app/live-discovery/LiveIntakeFeedContent";

function toBase64Url(input: string): string {
  return btoa(input).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function buildFakeJwt(expSecondsFromNow = 3600): string {
  const header = toBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = toBase64Url(
    JSON.stringify({
      sub: "usr_test",
      exp: Math.floor(Date.now() / 1000) + expSecondsFromNow,
    })
  );
  return `${header}.${payload}.signature`;
}

const NON_ADMIN_ROLES = [
  {
    label: "Investor (MEMBER + INVESTOR persona)",
    persona: "INVESTOR" as const,
    user: {
      user_id: "usr_investor",
      email: "investor@fund.in",
      display_name: "Priya Investor",
      role: "MEMBER",
      tenant_id: "tenant_alpha",
      is_authenticated: true,
      is_admin: false,
      is_owner: false,
      is_member: true,
      is_viewer: false,
    },
  },
  {
    label: "Business Owner (MEMBER + BUSINESS_OWNER persona)",
    persona: "BUSINESS_OWNER" as const,
    user: {
      user_id: "usr_biz",
      email: "owner@enterprise.in",
      display_name: "Rohan Business Owner",
      role: "MEMBER",
      tenant_id: "tenant_alpha",
      is_authenticated: true,
      is_admin: false,
      is_owner: false,
      is_member: true,
      is_viewer: false,
    },
  },
  {
    label: "Analyst / Researcher (MEMBER + ANALYST_RESEARCHER persona)",
    persona: "ANALYST_RESEARCHER" as const,
    user: {
      user_id: "usr_analyst",
      email: "analyst@policy.org",
      display_name: "Asha Analyst",
      role: "MEMBER",
      tenant_id: "tenant_alpha",
      is_authenticated: true,
      is_admin: false,
      is_owner: false,
      is_member: true,
      is_viewer: false,
    },
  },
  {
    label: "General Public (VIEWER + GENERAL_PUBLIC persona)",
    persona: "GENERAL_PUBLIC" as const,
    user: {
      user_id: "usr_public",
      email: "citizen@example.org",
      display_name: "Civic Reader",
      role: "VIEWER",
      tenant_id: "tenant_pub",
      is_authenticated: true,
      is_admin: false,
      is_owner: false,
      is_member: false,
      is_viewer: true,
    },
  },
  {
    label: "Plain MEMBER (even with admin-like email)",
    persona: "ANALYST_RESEARCHER" as const,
    user: {
      user_id: "usr_member_spoof_email",
      email: "admin@seance.internal",
      display_name: "Admin Named Member",
      role: "MEMBER",
      tenant_id: "tenant_alpha",
      is_authenticated: true,
      is_admin: false,
      is_owner: false,
      is_member: true,
      is_viewer: false,
    },
  },
  {
    label: "Plain VIEWER",
    persona: "GENERAL_PUBLIC" as const,
    user: {
      user_id: "usr_viewer",
      email: "viewer@seance.internal",
      display_name: "Read Only Viewer",
      role: "VIEWER",
      tenant_id: "tenant_alpha",
      is_authenticated: true,
      is_admin: false,
      is_owner: false,
      is_member: false,
      is_viewer: true,
    },
  },
];

const ADMIN_ROLES = [
  {
    label: "ADMIN",
    user: {
      user_id: "usr_admin",
      email: "ops.admin@seance.internal",
      display_name: "Operations Admin",
      role: "ADMIN",
      tenant_id: "tenant_ops",
      is_authenticated: true,
      is_admin: true,
      is_owner: false,
      is_member: false,
      is_viewer: false,
    },
  },
  {
    label: "OWNER",
    user: {
      user_id: "usr_owner",
      email: "org.owner@seance.internal",
      display_name: "Workspace Owner",
      role: "OWNER",
      tenant_id: "tenant_ops",
      is_authenticated: true,
      is_admin: true,
      is_owner: true,
      is_member: false,
      is_viewer: false,
    },
  },
];

describe("TASK 1.20B-D1-PHASE-B — Navigation Cleanup Across Ordinary User Surfaces", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = "/workspace";
    mockSearchParams = new URLSearchParams("");
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("removes Live Intake Feed and its LIVE badge from NAV_GROUPS Legislation while preserving public legislative entries", () => {
    const legGroup = NAV_GROUPS.find((g) => g.id === "legislation");
    expect(legGroup).toBeDefined();
    const children = legGroup!.children || [];
    expect(children.map((c) => c.href)).not.toContain("/live-discovery");
    expect(children.map((c) => c.label)).not.toContain("Live Intake Feed");
    expect(children.map((c) => c.href)).toEqual([
      "/bills",
      "/explorer",
      "/latest-bills",
      "/upcoming-legislation",
      "/bills/compare",
      "/overview",
    ]);
  });

  it("ensures PersonalizedOverview, ActivityAndAlerts, onboarding handoff, and workspace persona configs contain zero /live-discovery or /monitoring links", () => {
    // PersonalizedOverview recent changes metric points to /latest-bills
    render(
      <PersonalizedOverview
        persona="INVESTOR"
        summary={{
          watched_bills: 2,
          watched_companies: 1,
          watched_industries: 1,
          watched_jurisdictions: 1,
          active_alerts: 1,
          unread_notifications: 1,
          recent_changes_count: 3,
        } as never}
        grouped={{ bills: [], companies: [], industries: [], jurisdictions: [] } as never}
        loading={false}
        onSelectWatchlistTab={vi.fn()}
        onOpenWatchlistDrawer={vi.fn()}
        onOpenGuidance={vi.fn()}
        onOpenNotifications={vi.fn()}
      />
    );
    const changesMetric = screen.getByTestId("overview-metric-changes");
    expect(changesMetric).toHaveAttribute("href", "/latest-bills");

    // ActivityAndAlerts empty state links to /latest-bills (never /live-discovery)
    render(
      <ActivityAndAlerts
        activity={[]}
        changeFeed={[]}
        loading={false}
        onOpenBillDrawer={vi.fn()}
      />
    );
    const emptySection = screen.getByTestId("activity-empty-state");
    const link = within(emptySection).getByRole("link");
    expect(link).toHaveAttribute("href", "/latest-bills");
    expect(link.textContent?.toLowerCase()).not.toContain("live intake");

    // Onboarding handoff configs across all 4 personas
    for (const cfg of Object.values(PERSONA_CONFIGS)) {
      for (const action of cfg.recommendedActions) {
        expect(action.href).not.toBe("/live-discovery");
        expect(action.href).not.toBe("/monitoring");
      }
    }

    // Workspace persona primary actions across all 4 personas
    for (const view of Object.values(WORKSPACE_PERSONA_VIEWS)) {
      expect(view.primaryAction.href).not.toBe("/live-discovery");
      expect(view.primaryAction.href).not.toBe("/monitoring");
    }
  });
});

describe("TASK 1.20B-D1-PHASE-B — 9-Role Navigation Visibility & Zero-Flicker Verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = "/workspace";
    mockSearchParams = new URLSearchParams("");
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("hides all admin navigation items while auth is loading (zero flicker)", () => {
    // Keep /auth/me unresolved
    vi.mocked(authApi.getMe).mockImplementation(() => new Promise(() => {}));
    // Even with spoofed localStorage ADMIN
    window.localStorage.setItem("auth_user", JSON.stringify({ role: "ADMIN" }));

    render(<TopNavbar />);

    // Open Account Popover while loading
    fireEvent.click(screen.getByLabelText(/Secondary Header Menu/i));
    expect(screen.queryByTestId("desktop-admin-nav-section")).not.toBeInTheDocument();
    expect(screen.queryByText("Live Intake Feed")).not.toBeInTheDocument();

    // Open Mobile Drawer while loading
    fireEvent.click(screen.getByLabelText(/Open navigation menu/i));
    expect(screen.queryByTestId("mobile-admin-nav-section")).not.toBeInTheDocument();
    expect(screen.queryByText("Live Intake Feed")).not.toBeInTheDocument();
    expect(screen.queryByText("Legislative Monitoring")).not.toBeInTheDocument();
  });

  it("hides Live Intake Feed & Monitoring from unauthenticated visitors (401 and DEV fallback)", async () => {
    // Case 1: 401 rejection
    vi.mocked(authApi.getMe).mockRejectedValueOnce(ApiError.fromStatus(401, "Login required"));
    const { unmount } = render(<TopNavbar />);

    fireEvent.click(screen.getByRole("button", { name: /^Legislation$/i }));
    expect(screen.queryByText("Live Intake Feed")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Secondary Header Menu/i));
    await waitFor(() => {
      expect(screen.getByText("Sign In / Register")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("desktop-admin-nav-section")).not.toBeInTheDocument();
    expect(screen.queryByText("Live Intake Feed")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Open navigation menu/i));
    expect(screen.queryByTestId("mobile-admin-nav-section")).not.toBeInTheDocument();
    expect(screen.queryByText("Live Intake Feed")).not.toBeInTheDocument();
    expect(screen.queryByText("Legislative Monitoring")).not.toBeInTheDocument();
    unmount();

    // Case 2: DEV unauthenticated fallback (is_authenticated: false)
    vi.mocked(authApi.getMe).mockResolvedValueOnce({
      user_id: "dev_fallback",
      email: "dev@localhost",
      display_name: "Dev Visitor",
      role: "ADMIN", // even if fallback carried ADMIN, is_authenticated: false MUST deny!
      tenant_id: "default_tenant",
      is_authenticated: false,
      auth_mode: "unauthenticated_dev_fallback",
    } as never);

    render(<TopNavbar />);
    fireEvent.click(screen.getByLabelText(/Secondary Header Menu/i));
    await waitFor(() => {
      expect(screen.getByText("Sign In / Register")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("desktop-admin-nav-section")).not.toBeInTheDocument();
    expect(screen.queryByText("Live Intake Feed")).not.toBeInTheDocument();
  });

  it.each(NON_ADMIN_ROLES)(
    "hides Live Intake Feed & Monitoring across desktop, mobile drawer, and CommandPalette for $label",
    async ({ persona, user }) => {
      window.localStorage.setItem("seance_workspace_persona", persona);
      window.localStorage.setItem("auth_user", JSON.stringify({ role: "ADMIN" })); // spoof attempt
      vi.mocked(authApi.getMe).mockResolvedValue(user as never);

      render(<TopNavbar />);

      // Open account popover and wait for verified non-admin session
      fireEvent.click(screen.getByLabelText(/Secondary Header Menu/i));
      await waitFor(() => {
        expect(screen.getByText(user.display_name)).toBeInTheDocument();
      });

      expect(screen.queryByTestId("desktop-admin-nav-section")).not.toBeInTheDocument();
      expect(screen.queryByText("Live Intake Feed")).not.toBeInTheDocument();
      expect(screen.queryByText("Legislative Monitoring")).not.toBeInTheDocument();

      // Open Mobile Drawer
      fireEvent.click(screen.getByLabelText(/Open navigation menu/i));
      expect(screen.queryByTestId("mobile-admin-nav-section")).not.toBeInTheDocument();
      expect(screen.queryByText("Live Intake Feed")).not.toBeInTheDocument();
      expect(screen.queryByText("Legislative Monitoring")).not.toBeInTheDocument();

      // Open CommandPalette and switch to > Commands
      const cp = render(<CommandPalette open={true} onClose={vi.fn()} />);
      const input = cp.getByPlaceholderText(/Type a bill, company/i);
      fireEvent.change(input, { target: { value: "> " } });
      await waitFor(() => {
        expect(cp.getByText("Open Latest Legislative Developments")).toBeInTheDocument();
      });
      expect(cp.queryByText("Open Live Intake Feed")).not.toBeInTheDocument();
      expect(cp.queryByText("Open Legislative Monitoring Center")).not.toBeInTheDocument();
    }
  );

  it.each(ADMIN_ROLES)(
    "exposes Live Intake Feed & Monitoring inside admin navigation areas for backend-verified $label",
    async ({ user }) => {
      vi.mocked(authApi.getMe).mockResolvedValue(user as never);

      render(<TopNavbar />);

      // Desktop Legislation dropdown STILL stays clean (no Live Intake Feed in public dropdown)
      fireEvent.click(screen.getByRole("button", { name: /^Legislation$/i }));
      const legMenu = screen.getByRole("menu", { name: /Legislation navigation/i });
      expect(within(legMenu).queryByText("Live Intake Feed")).not.toBeInTheDocument();
      fireEvent.keyDown(screen.getByRole("button", { name: /^Legislation$/i }), { key: "Escape" });

      // Desktop Account Popover exposes Administration section with Live Intake Feed & Monitoring
      fireEvent.click(screen.getByLabelText(/Secondary Header Menu/i));
      const adminPopover = await screen.findByTestId("desktop-admin-nav-section");
      expect(within(adminPopover).getByText("Live Intake Feed")).toBeInTheDocument();
      expect(within(adminPopover).getByText("Legislative Monitoring")).toBeInTheDocument();
      expect(
        within(adminPopover).getByRole("menuitem", { name: /Live Intake Feed/i })
      ).toHaveAttribute("href", "/live-discovery");

      // Mobile Drawer exposes consistent Administration section
      fireEvent.click(screen.getByLabelText(/Open navigation menu/i));
      const mobileAdmin = await screen.findByTestId("mobile-admin-nav-section");
      expect(within(mobileAdmin).getByText("Live Intake Feed")).toBeInTheDocument();
      expect(within(mobileAdmin).getByText("Legislative Monitoring")).toBeInTheDocument();

      // CommandPalette exposes admin commands
      fireEvent.click(screen.getByLabelText(/Open command palette/i));
      const input = screen.getByPlaceholderText(/Type a bill, company/i);
      fireEvent.change(input, { target: { value: "> " } });
      expect(await screen.findByText("Open Live Intake Feed")).toBeInTheDocument();
      expect(screen.getByText("Open Legislative Monitoring Center")).toBeInTheDocument();
    }
  );
});

describe("TASK 1.20B-D1-PHASE-B — /live-discovery Direct Route Protection & Lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = "/live-discovery";
    mockSearchParams = new URLSearchParams("");
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearSession();
  });

  afterEach(() => {
    clearSession();
  });

  it("renders stable loading state without exposing operational DOM or firing operational calls", () => {
    vi.mocked(authApi.getMe).mockImplementation(() => new Promise(() => {}));

    render(<LiveIntakeFeedContent />);

    expect(screen.getByTestId("live-intake-auth-loading")).toBeInTheDocument();
    expect(screen.queryByTestId("live-intake-admin-banner")).not.toBeInTheDocument();
    expect(monitoringApi.getOverview).not.toHaveBeenCalled();
    expect(monitoringApi.getLatestBills).not.toHaveBeenCalled();
    expect(monitoringApi.getSourceHealth).not.toHaveBeenCalled();
    expect(monitoringApi.getQuarantine).not.toHaveBeenCalled();
    expect(monitoringApi.getRuns).not.toHaveBeenCalled();
    expect(monitoringApi.getLiveKnowledgeStats).not.toHaveBeenCalled();
  });

  it("redirects unauthenticated visitors to /login?next=<original-route> (preserving query params) with zero operational calls", async () => {
    mockPathname = "/live-discovery";
    mockSearchParams = new URLSearchParams("jurisdiction=state&role=ADMIN");
    window.localStorage.setItem("auth_user", JSON.stringify({ role: "ADMIN" }));
    vi.mocked(authApi.getMe).mockRejectedValueOnce(
      ApiError.fromStatus(401, "Missing token")
    );

    render(<LiveIntakeFeedContent />);

    expect(await screen.findByTestId("live-intake-auth-required")).toBeInTheDocument();
    expect(mockReplace).toHaveBeenCalledWith(
      `/login?next=${encodeURIComponent("/live-discovery?jurisdiction=state&role=ADMIN")}`
    );
    expect(monitoringApi.getOverview).not.toHaveBeenCalled();
    expect(monitoringApi.getLatestBills).not.toHaveBeenCalled();
    expect(monitoringApi.getQuarantine).not.toHaveBeenCalled();
    expect(monitoringApi.getSourceHealth).not.toHaveBeenCalled();
    expect(screen.queryByTestId("live-intake-admin-banner")).not.toBeInTheDocument();
  });

  it("treats DEV unauthenticated fallback (is_authenticated: false) as unauthenticated and redirects to /login?next=/live-discovery", async () => {
    vi.mocked(authApi.getMe).mockResolvedValueOnce({
      user_id: "dev_fallback",
      email: "dev@localhost",
      display_name: "Dev Default",
      role: "MEMBER",
      tenant_id: "default_tenant",
      is_authenticated: false,
      auth_mode: "unauthenticated_dev_fallback",
    } as never);

    render(<LiveIntakeFeedContent />);

    expect(await screen.findByTestId("live-intake-auth-required")).toBeInTheDocument();
    expect(mockReplace).toHaveBeenCalledWith("/login?next=/live-discovery");
    expect(monitoringApi.getOverview).not.toHaveBeenCalled();
    expect(monitoringApi.getQuarantine).not.toHaveBeenCalled();
  });

  it.each(NON_ADMIN_ROLES)(
    "shows Access Denied with zero operational API calls or DOM leakage for $label",
    async ({ persona, user }) => {
      window.localStorage.setItem("seance_workspace_persona", persona);
      vi.mocked(authApi.getMe).mockResolvedValueOnce(user as never);

      render(<LiveIntakeFeedContent />);

      const denied = await screen.findByTestId("live-intake-access-denied");
      expect(denied).toBeInTheDocument();
      expect(within(denied).getByText(/Administrator Access Required/i)).toBeInTheDocument();
      expect(
        within(denied).getByRole("link", { name: /Go to Latest Legislative Developments/i })
      ).toHaveAttribute("href", "/latest-bills");
      expect(
        within(denied).getByRole("link", { name: /Return to Workspace/i })
      ).toHaveAttribute("href", "/workspace");

      expect(mockReplace).not.toHaveBeenCalled();
      expect(monitoringApi.getOverview).not.toHaveBeenCalled();
      expect(monitoringApi.getLatestBills).not.toHaveBeenCalled();
      expect(monitoringApi.getSourceHealth).not.toHaveBeenCalled();
      expect(monitoringApi.getQuarantine).not.toHaveBeenCalled();
      expect(monitoringApi.getRuns).not.toHaveBeenCalled();
      expect(monitoringApi.getLiveKnowledgeStats).not.toHaveBeenCalled();
      expect(screen.queryByTestId("live-intake-admin-banner")).not.toBeInTheDocument();
      expect(screen.queryByText(/Industrial Relations/i)).not.toBeInTheDocument();
    }
  );

  it.each(ADMIN_ROLES)(
    "renders full Live Intake Feed operational experience (discovery, diagnostics, quarantine, processing history) for verified $label",
    async ({ user }) => {
      vi.mocked(authApi.getMe).mockResolvedValueOnce(user as never);

      render(<LiveIntakeFeedContent />);

      const banner = await screen.findByTestId("live-intake-admin-banner");
      expect(banner).toBeInTheDocument();
      expect(within(banner).getByText(new RegExp(`Admin Operational Tool · ${user.role}`))).toBeInTheDocument();

      // Live discovery feed loads real bills
      expect(
        await screen.findByText("The Insolvency and Bankruptcy Code (Amendment) Bill, 2026")
      ).toBeInTheDocument();

      // Operational telemetry loads
      await waitFor(() => {
        expect(within(banner).getByText(/6 \/ 10 active/i)).toBeInTheDocument();
        expect(within(banner).getByText(/113 records · KNOWLEDGE_ONLY/i)).toBeInTheDocument();
        expect(within(banner).getByText(/4 quarantined items/i)).toBeInTheDocument();
        expect(within(banner).getByText(/SUCCESS/i)).toBeInTheDocument();
      });

      // Quarantine Queue modal opens with real quarantine data
      fireEvent.click(screen.getByTestId("live-intake-quarantine-btn"));
      expect(
        await screen.findByText("Industrial Relations (Central) Rules, 2026")
      ).toBeInTheDocument();

      // Workflow bridge links to /monitoring
      expect(within(banner).getByRole("link", { name: /Processing History/i })).toHaveAttribute(
        "href",
        "/monitoring?tab=history"
      );
      expect(within(banner).getByRole("link", { name: /Source Registry/i })).toHaveAttribute(
        "href",
        "/monitoring?tab=sources"
      );
    }
  );

  it("clears invalid session and redirects to /login?next=/live-discovery when session expires mid-session (401)", async () => {
    setSessionToken(buildFakeJwt(3600));
    expect(getAccessToken()).not.toBeNull();

    vi.mocked(authApi.getMe).mockResolvedValueOnce(ADMIN_ROLES[0].user as never);
    // Simulate operational endpoint returning 401 due to revoked/expired token
    vi.mocked(monitoringApi.getOverview).mockRejectedValueOnce(
      ApiError.fromStatus(401, "Session expired")
    );

    render(<LiveIntakeFeedContent />);

    expect(await screen.findByTestId("live-intake-auth-required")).toBeInTheDocument();
    expect(getAccessToken()).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith("/login?next=/live-discovery");
    expect(screen.queryByTestId("live-intake-admin-banner")).not.toBeInTheDocument();
  });

  it("immediately unmounts operational UI and shows Access Denied when an active ADMIN role is downgraded to MEMBER", async () => {
    vi.mocked(authApi.getMe)
      .mockResolvedValueOnce(ADMIN_ROLES[0].user as never)
      .mockResolvedValueOnce(NON_ADMIN_ROLES[0].user as never);

    render(<LiveIntakeFeedContent />);

    expect(await screen.findByTestId("live-intake-admin-banner")).toBeInTheDocument();

    // Trigger session change / role downgrade
    window.dispatchEvent(new CustomEvent(AUTH_SESSION_CHANGED_EVENT));

    expect(await screen.findByTestId("live-intake-access-denied")).toBeInTheDocument();
    expect(screen.queryByTestId("live-intake-admin-banner")).not.toBeInTheDocument();
  });
});
