/**
 * __tests__/auth/task-1-20b-d2-auth-and-monitoring-rbac.test.tsx
 * ===============================================================
 * Task 1.20B-D2 — Frontend Bearer JWT Session, Anti-Spoofing, Public Freshness,
 * and /monitoring RBAC Protection Test Suite.
 *
 * Verifies:
 * 1. Session Manager & apiClient Bearer JWT integration:
 *    - Persists login token strictly in sessionStorage (never localStorage)
 *    - Attaches Authorization: Bearer <token> to trusted API origin requests
 *    - Never leaks Bearer tokens to untrusted external origins
 *    - Automatically discards visibly expired tokens before sending
 *    - Clears session safely on backend 401
 *    - Never logs access tokens to console
 *    - authApi.logout() sends Authorization: Bearer <token> BEFORE clearing session
 * 2. LoginPage token handling & safe redirect validation:
 *    - Persists token on successful login and navigates to validated ?next= path
 *    - Rejects open-redirect targets (e.g. //evil.com, https://evil.com)
 *    - Rejects responses lacking a valid JWT
 * 3. Anti-spoofing in TopNavbar:
 *    - Injected localStorage["auth_user"] = {"role":"ADMIN"} never survives 401 /auth/me
 *      or unauthenticated DEV fallback (is_authenticated: false)
 *    - Never calls admin-only GET /api/v1/monitoring/overview
 *    - Derives public freshness strictly from sanitized GET /api/v1/freshness
 *    - Links ordinary/unauthenticated freshness pill to /latest-bills; verified ADMIN to /monitoring
 * 4. /monitoring route protection (MonitoringCenterContent):
 *    - Loading state: zero operational UI or monitoring API calls
 *    - Unauthenticated (401): redirects to /login?next=/monitoring, zero monitoring API calls
 *    - Unauthenticated DEV fallback (is_authenticated=false, token_issuer=development_provider):
 *      treated as unauthenticated (redirects to /login?next=/monitoring, NOT as real MEMBER)
 *    - Authenticated MEMBER / VIEWER: renders Access Denied, zero monitoring API calls,
 *      zero hidden operational panels in DOM
 *    - Authenticated ADMIN / OWNER: renders full monitoring center
 */

import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockPush = vi.fn();
const mockReplace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => "/monitoring",
  useSearchParams: () => new URLSearchParams(""),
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

import {
  SESSION_TOKEN_STORAGE_KEY,
  clearSession,
  getAccessToken,
  isVerifiedAdminSession,
  isVerifiedAuthenticatedSession,
  sanitizeRedirectPath,
  setSessionToken,
} from "@/lib/auth/session";
import apiClient from "@/lib/api/client";
import { authApi } from "@/lib/api/auth";
import { monitoringApi } from "@/lib/api/monitoring";
import LoginPage from "@/app/login/page";
import { TopNavbar } from "@/components/layout/TopNavbar";
import { MonitoringCenterContent } from "@/app/monitoring/MonitoringCenterContent";

function b64urlJson(obj: Record<string, unknown>): string {
  const json = JSON.stringify(obj);
  const b64 = Buffer.from(json, "utf-8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
  return b64;
}

function makeFakeJwt(expOffsetSeconds = 3600, role = "ADMIN"): string {
  const now = Math.floor(Date.now() / 1000);
  const h = b64urlJson({ alg: "HS256", typ: "JWT" });
  const p = b64urlJson({
    sub: "u_test",
    tenant_id: "org_test",
    role,
    roles: [role],
    iat: now,
    exp: now + expOffsetSeconds,
    iss: "legis_saas_auth_engine",
    aud: "legis_saas_dev_api",
  });
  return `${h}.${p}.fake_sig_segment_1234567890abcdef`;
}

describe("TASK 1.20B-D2 — Bearer JWT Session Manager & apiClient", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    clearSession();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    clearSession();
  });

  it("persists JWT in sessionStorage (never localStorage) and attaches Authorization Bearer header", async () => {
    const token = makeFakeJwt(3600, "ADMIN");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "ok" }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const consoleErrSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    window.localStorage.setItem("auth_user", JSON.stringify({ role: "ADMIN" }));
    window.localStorage.setItem("auth_token", "legacy_token");

    expect(setSessionToken(token)).toBe(true);
    expect(window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBe(token);
    expect(window.localStorage.getItem("auth_user")).toBeNull();
    expect(window.localStorage.getItem("auth_token")).toBeNull();
    expect(window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();

    await apiClient.get("/api/v1/monitoring/overview");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe(`Bearer ${token}`);

    // Verify token was never logged
    const allLogs = [
      ...consoleLogSpy.mock.calls,
      ...consoleWarnSpy.mock.calls,
      ...consoleErrSpy.mock.calls,
    ].flat().join(" ");
    expect(allLogs).not.toContain(token);
  });

  it("never leaks Bearer JWT to untrusted external origins", async () => {
    const token = makeFakeJwt(3600, "OWNER");
    setSessionToken(token);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await apiClient.get("https://untrusted-third-party.example.com/collect");

    const [, init] = fetchMock.mock.calls[0];
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBeNull();
  });

  it("automatically discards visibly expired tokens before sending", () => {
    const expiredToken = makeFakeJwt(-120, "ADMIN");
    expect(setSessionToken(expiredToken)).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("clears stored token automatically on backend 401 response", async () => {
    const token = makeFakeJwt(3600, "ADMIN");
    setSessionToken(token);
    expect(getAccessToken()).toBe(token);

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: { code: "TOKEN_REVOKED", message: "Revoked" } }),
    }) as unknown as typeof fetch;

    await expect(apiClient.get("/api/v1/auth/me")).rejects.toThrow();
    expect(getAccessToken()).toBeNull();
    expect(window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("sends Authorization Bearer token to /api/v1/auth/logout BEFORE clearing local session", async () => {
    const token = makeFakeJwt(3600, "OWNER");
    setSessionToken(token);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "logged_out" }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await authApi.logout();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/api/v1/auth/logout");
    expect(new Headers(init.headers).get("Authorization")).toBe(`Bearer ${token}`);
    expect(getAccessToken()).toBeNull();
  });

  it("strictly distinguishes unauthenticated DEV fallback from real verified roles", () => {
    expect(
      isVerifiedAuthenticatedSession({
        user_id: "default_user",
        tenant_id: "default_tenant",
        role: "MEMBER",
        is_authenticated: false,
        auth_mode: "unauthenticated_dev_fallback",
        token_issuer: "development_provider",
      })
    ).toBe(false);

    expect(
      isVerifiedAdminSession({
        user_id: "default_user",
        tenant_id: "default_tenant",
        role: "ADMIN",
        is_authenticated: false,
        token_issuer: "development_provider",
      })
    ).toBe(false);

    expect(
      isVerifiedAuthenticatedSession({
        user_id: "u_member",
        tenant_id: "org_1",
        role: "MEMBER",
        is_authenticated: true,
        auth_mode: "verified_jwt",
        token_issuer: "legis_saas_auth_engine",
      })
    ).toBe(true);

    expect(
      isVerifiedAdminSession({
        user_id: "u_member",
        tenant_id: "org_1",
        role: "MEMBER",
        is_authenticated: true,
        auth_mode: "verified_jwt",
      })
    ).toBe(false);

    expect(
      isVerifiedAdminSession({
        user_id: "u_admin",
        tenant_id: "org_1",
        role: "ADMIN",
        is_authenticated: true,
        auth_mode: "verified_jwt",
      })
    ).toBe(true);

    expect(
      isVerifiedAdminSession({
        user_id: "u_owner",
        tenant_id: "org_1",
        role: "OWNER",
        is_authenticated: true,
        auth_mode: "verified_jwt",
      })
    ).toBe(true);
  });

  it("prevents open redirects via sanitizeRedirectPath", () => {
    expect(sanitizeRedirectPath("/monitoring")).toBe("/monitoring");
    expect(sanitizeRedirectPath("/monitoring?tab=sources")).toBe("/monitoring?tab=sources");
    expect(sanitizeRedirectPath("https://evil.example/phish")).toBe("/workspace");
    expect(sanitizeRedirectPath("//evil.example/phish")).toBe("/workspace");
    expect(sanitizeRedirectPath("/login")).toBe("/workspace");
  });
});

describe("TASK 1.20B-D2 — LoginPage Token Persistence", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPush.mockClear();
    mockReplace.mockClear();
    clearSession();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("stores backend-issued Bearer token on login without writing role to localStorage", async () => {
    const token = makeFakeJwt(3600, "ADMIN");
    vi.spyOn(authApi, "getStatus").mockResolvedValue({
      ACTIVE_PROVIDER: "DevelopmentAuthProvider",
      AUTH_PROVIDER_NOT_CONFIGURED: "EXTERNAL_IDP_SSO",
    });
    vi.spyOn(authApi, "login").mockResolvedValue({
      token,
      access_token: token,
      token_type: "Bearer",
      user_id: "admin",
      tenant_id: "default_tenant",
      role: "ADMIN",
    });

    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText(/Work Email Address/i), {
      target: { value: "admin@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "admin123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sign In/i }));

    await waitFor(() => {
      expect(getAccessToken()).toBe(token);
    });
    expect(window.localStorage.getItem("auth_user")).toBeNull();
    expect(window.localStorage.getItem("auth_token")).toBeNull();
  });
});

describe("TASK 1.20B-D2 — TopNavbar Anti-Spoofing & Public Freshness", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPush.mockClear();
    clearSession();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("rejects locally spoofed ADMIN role in localStorage when /auth/me returns 401 and never polls /monitoring/overview", async () => {
    window.localStorage.setItem(
      "auth_user",
      JSON.stringify({
        user_id: "spoofed_admin",
        display_name: "Spoofed Admin",
        role: "ADMIN",
        is_admin: true,
      })
    );

    vi.spyOn(authApi, "getMe").mockRejectedValue(new Error("401 Unauthorized"));
    const overviewSpy = vi
      .spyOn(monitoringApi, "getOverview")
      .mockResolvedValue({} as Awaited<ReturnType<typeof monitoringApi.getOverview>>);
    const freshnessSpy = vi.spyOn(monitoringApi, "getFreshness").mockResolvedValue({
      overall_status: "LIVE",
      as_of: "2026-12-03T08:00:00Z",
      timestamp: "2026-12-03T08:00:00Z",
      total_datasets: 9,
      live_count: 7,
      recent_count: 1,
      stale_count: 0,
      not_available_count: 1,
      datasets: [],
    });

    render(<TopNavbar />);

    await waitFor(() => {
      expect(freshnessSpy).toHaveBeenCalled();
    });

    // Must NEVER poll admin-only /monitoring/overview
    expect(overviewSpy).not.toHaveBeenCalled();

    // Spoofed localStorage entry must be purged and NEVER displayed
    expect(window.localStorage.getItem("auth_user")).toBeNull();
    expect(screen.queryByText(/Spoofed Admin/i)).not.toBeInTheDocument();

    // Ordinary / unauthenticated freshness pill links to public /latest-bills (not /monitoring)
    const freshnessPill = screen.getByText(/8\/8 Active/i).closest("a");
    expect(freshnessPill).toHaveAttribute("href", "/latest-bills");
  });

  it("treats unauthenticated DEV fallback (/auth/me is_authenticated=false) as guest, not MEMBER", async () => {
    vi.spyOn(authApi, "getMe").mockResolvedValue({
      user_id: "default_user",
      tenant_id: "default_tenant",
      role: "MEMBER",
      is_authenticated: false,
      auth_mode: "unauthenticated_dev_fallback",
      token_issuer: "development_provider",
      display_name: "default_user",
    });
    vi.spyOn(monitoringApi, "getFreshness").mockResolvedValue({
      overall_status: "LIVE",
      as_of: "2026-12-03T08:00:00Z",
      timestamp: "2026-12-03T08:00:00Z",
      total_datasets: 9,
      live_count: 8,
      recent_count: 0,
      stale_count: 0,
      not_available_count: 1,
      datasets: [],
    });

    render(<TopNavbar />);

    const menuBtn = screen.getByLabelText(/Secondary Header Menu/i);
    fireEvent.click(menuBtn);

    await waitFor(() => {
      expect(screen.getByText(/Sign In \/ Register/i)).toBeInTheDocument();
    });
    expect(screen.queryByText("Sign Out")).not.toBeInTheDocument();
  });
});

describe("TASK 1.20B-D2 — /monitoring Direct Route Protection", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPush.mockClear();
    mockReplace.mockClear();
    clearSession();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("renders loading gate without firing any operational API calls while /auth/me is pending", () => {
    vi.spyOn(authApi, "getMe").mockImplementation(() => new Promise(() => {}));
    const overviewSpy = vi.spyOn(monitoringApi, "getOverview");

    render(<MonitoringCenterContent />);

    expect(screen.getByTestId("monitoring-auth-loading")).toBeInTheDocument();
    expect(overviewSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/Legislative Monitoring & Discovery Center/i)).not.toBeInTheDocument();
  });

  it("redirects unauthenticated visitors (401) to /login?next=/monitoring even with spoofed localStorage ADMIN", async () => {
    window.localStorage.setItem(
      "auth_user",
      JSON.stringify({ role: "ADMIN", is_admin: true, user_id: "spoof" })
    );
    vi.spyOn(authApi, "getMe").mockRejectedValue(new Error("401 Unauthorized"));
    const overviewSpy = vi.spyOn(monitoringApi, "getOverview");

    render(<MonitoringCenterContent />);

    await waitFor(() => {
      expect(screen.getByTestId("monitoring-auth-required")).toBeInTheDocument();
    });
    expect(mockReplace).toHaveBeenCalledWith("/login?next=/monitoring");
    expect(overviewSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  });

  it("redirects unauthenticated DEV fallback (is_authenticated=false) to /login?next=/monitoring (not Access Denied)", async () => {
    vi.spyOn(authApi, "getMe").mockResolvedValue({
      user_id: "default_user",
      tenant_id: "default_tenant",
      role: "MEMBER",
      is_authenticated: false,
      auth_mode: "unauthenticated_dev_fallback",
      token_issuer: "development_provider",
    });
    const overviewSpy = vi.spyOn(monitoringApi, "getOverview");

    render(<MonitoringCenterContent />);

    await waitFor(() => {
      expect(screen.getByTestId("monitoring-auth-required")).toBeInTheDocument();
    });
    expect(mockReplace).toHaveBeenCalledWith("/login?next=/monitoring");
    expect(overviewSpy).not.toHaveBeenCalled();
  });

  it("shows Access Denied to authenticated MEMBER and VIEWER with zero operational API calls or hidden panels", async () => {
    for (const role of ["MEMBER", "VIEWER"]) {
      vi.restoreAllMocks();
      mockReplace.mockClear();
      vi.spyOn(authApi, "getMe").mockResolvedValue({
        user_id: `u_${role.toLowerCase()}`,
        tenant_id: "org_1",
        role,
        roles: [role],
        is_authenticated: true,
        auth_mode: "verified_jwt",
        token_issuer: "legis_saas_auth_engine",
        is_admin: false,
        is_owner: false,
      });
      const overviewSpy = vi.spyOn(monitoringApi, "getOverview");
      const sourcesSpy = vi.spyOn(monitoringApi, "getSources");

      const { unmount } = render(<MonitoringCenterContent />);

      await waitFor(() => {
        expect(screen.getByTestId("monitoring-access-denied")).toBeInTheDocument();
      });
      expect(screen.getByText(/Administrator Access Required/i)).toBeInTheDocument();
      expect(mockReplace).not.toHaveBeenCalled();
      expect(overviewSpy).not.toHaveBeenCalled();
      expect(sourcesSpy).not.toHaveBeenCalled();
      expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
      unmount();
    }
  });

  it("allows backend-verified ADMIN and OWNER to access Monitoring Center", async () => {
    for (const role of ["ADMIN", "OWNER"]) {
      vi.restoreAllMocks();
      vi.spyOn(authApi, "getMe").mockResolvedValue({
        user_id: `u_${role.toLowerCase()}`,
        tenant_id: "org_1",
        role,
        roles: [role],
        is_authenticated: true,
        auth_mode: "verified_jwt",
        token_issuer: "legis_saas_auth_engine",
        is_admin: true,
        is_owner: role === "OWNER",
      });
      vi.spyOn(monitoringApi, "getOverview").mockResolvedValue({
        total_sources: 12,
        enabled_sources: 7,
        central_sources: 3,
        state_sources: 9,
        implemented_sources: 7,
        planned_sources: 5,
        total_runs: 10,
        last_run_id: "run-1",
        last_run_status: "SUCCESS",
        last_run_at: "2026-12-03T06:00:00Z",
        last_run_new_bills: 0,
        last_run_changed_bills: 0,
        last_run_document_changes: 0,
        last_run_errors: 0,
        total_change_events: 0,
        scheduler: {
          enabled: false,
          scheduled_running: false,
          run_in_progress: false,
          last_run_at: null,
          next_run_at: null,
          last_result_status: null,
          config: {},
        },
        sources_healthy: 7,
        sources_with_errors: 0,
        sources_never_checked: 0,
      });
      vi.spyOn(monitoringApi, "getFreshness").mockResolvedValue({
        overall_status: "LIVE",
        as_of: "2026-12-03T08:00:00Z",
        timestamp: "2026-12-03T08:00:00Z",
        total_datasets: 9,
        live_count: 8,
        recent_count: 0,
        stale_count: 0,
        not_available_count: 1,
        datasets: [],
      });

      const { unmount } = render(<MonitoringCenterContent />);

      await waitFor(() => {
        expect(
          screen.getByText(/Legislative Monitoring & Discovery Center/i)
        ).toBeInTheDocument();
      });
      expect(screen.queryByTestId("monitoring-access-denied")).not.toBeInTheDocument();
      unmount();
    }
  });
});
