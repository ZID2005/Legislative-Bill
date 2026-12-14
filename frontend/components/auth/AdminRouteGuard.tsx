/**
 * components/auth/AdminRouteGuard.tsx
 * ====================================
 * Task 1.20B-D1-Phase-B — Shared Fail-Closed Administrative Route Guard.
 *
 * Enforces backend-verified ADMIN / OWNER authorization (from GET /api/v1/auth/me)
 * as a UX protection layer in front of operational routes (/live-discovery, /monitoring).
 * Backend RBAC remains authoritative.
 *
 * Guarantees:
 * - Loading state: renders stable loading UI; mounts ZERO children and triggers ZERO operational API calls.
 * - Unauthenticated (401, network failure, or DEV fallback is_authenticated=false):
 *   clears any invalid stored Bearer token, redirects to /login?next=<original-route>,
 *   and exposes ZERO operational DOM or API calls.
 * - Authenticated non-admin (MEMBER, VIEWER, or any ordinary stakeholder persona):
 *   renders a polished Mercury Access Denied (403) screen with return CTAs,
 *   mounts ZERO children, and triggers ZERO operational API calls.
 * - Expired/revoked session or mid-session role downgrade:
 *   reacts immediately to onAuthSessionChange, 401/403 API callbacks, and tab focus
 *   re-verification, unmounting operational UI without stale leakage.
 * - Never infers roles from email, username, persona, localStorage, or query params.
 */

"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { authApi, type UserSession } from "@/lib/api/auth";
import {
  clearSession,
  getAccessToken,
  isVerifiedAdminSession,
  isVerifiedAuthenticatedSession,
  onAuthSessionChange,
} from "@/lib/auth/session";

export type AdminAuthState =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "forbidden"; role: string }
  | { status: "authorized"; user: UserSession };

export interface AdminRouteGuardProps {
  /** Fallback route if pathname is unavailable (e.g. "/live-discovery" or "/monitoring"). */
  fallbackRoute: string;
  /** Human-readable name of the protected operational surface. */
  resourceName: string;
  /** Short description shown on the Authentication Required / Access Denied cards. */
  resourceDescription?: string;
  /** Prefix for deterministic data-testid hooks (e.g. "live-intake" or "monitoring"). */
  testIdPrefix: string;
  /** Render prop invoked ONLY after backend-verified ADMIN or OWNER confirmation. */
  children: (ctx: {
    user: UserSession;
    onAuthFailure: (statusCode: 401 | 403) => void;
  }) => React.ReactNode;
}

function buildLoginRedirectTarget(
  pathname: string | null,
  searchParams: ReturnType<typeof useSearchParams>,
  fallbackRoute: string
): string {
  const basePath =
    pathname && pathname.startsWith("/") && !pathname.startsWith("//")
      ? pathname
      : fallbackRoute;
  const qs = searchParams ? searchParams.toString() : "";
  if (!qs) {
    return `/login?next=${basePath}`;
  }
  return `/login?next=${encodeURIComponent(`${basePath}?${qs}`)}`;
}

export function AdminRouteGuard({
  fallbackRoute,
  resourceName,
  resourceDescription,
  testIdPrefix,
  children,
}: AdminRouteGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [authState, setAuthState] = useState<AdminAuthState>({
    status: "loading",
  });
  const authStatusRef = useRef<AdminAuthState["status"]>("loading");

  const loginTarget = useMemo(
    () => buildLoginRedirectTarget(pathname, searchParams, fallbackRoute),
    [pathname, searchParams, fallbackRoute]
  );

  const clearStaleSessionSafely = useCallback(() => {
    try {
      if (getAccessToken()) {
        clearSession({ emitEvent: false });
      }
    } catch {
      // Ignore storage access errors in restricted sandboxes
    }
  }, []);

  const verifyAccess = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setAuthState({ status: "loading" });
      }
      try {
        const user = await authApi.getMe();
        if (!isVerifiedAuthenticatedSession(user)) {
          clearStaleSessionSafely();
          setAuthState({ status: "unauthenticated" });
          return;
        }
        if (!isVerifiedAdminSession(user)) {
          setAuthState({
            status: "forbidden",
            role: String(user.role || "MEMBER").toUpperCase(),
          });
          return;
        }
        setAuthState({ status: "authorized", user });
      } catch {
        clearStaleSessionSafely();
        setAuthState({ status: "unauthenticated" });
      }
    },
    [clearStaleSessionSafely]
  );

  useEffect(() => {
    authStatusRef.current = authState.status;
  }, [authState.status]);

  // Initial verification + session change reactivity + tab visibility/focus re-verification
  useEffect(() => {
    let active = true;
    let silentCheckInFlight = false;

    const runInitial = async () => {
      try {
        const user = await authApi.getMe();
        if (!active) return;
        if (!isVerifiedAuthenticatedSession(user)) {
          clearStaleSessionSafely();
          setAuthState({ status: "unauthenticated" });
          return;
        }
        if (!isVerifiedAdminSession(user)) {
          setAuthState({
            status: "forbidden",
            role: String(user.role || "MEMBER").toUpperCase(),
          });
          return;
        }
        setAuthState({ status: "authorized", user });
      } catch {
        if (!active) return;
        clearStaleSessionSafely();
        setAuthState({ status: "unauthenticated" });
      }
    };

    runInitial();

    const unsubscribe = onAuthSessionChange(() => {
      if (active) {
        void verifyAccess({ silent: false });
      }
    });

    const handleVisibilityOrFocus = () => {
      if (!active || silentCheckInFlight) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      if (authStatusRef.current === "authorized") {
        silentCheckInFlight = true;
        void verifyAccess({ silent: true }).finally(() => {
          silentCheckInFlight = false;
        });
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("focus", handleVisibilityOrFocus);
      document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    }

    return () => {
      active = false;
      unsubscribe();
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", handleVisibilityOrFocus);
        document.removeEventListener(
          "visibilitychange",
          handleVisibilityOrFocus
        );
      }
    };
  }, [clearStaleSessionSafely, verifyAccess]);

  // Redirect unauthenticated visitors to /login?next=<original-route>
  useEffect(() => {
    if (authState.status !== "unauthenticated") return;
    try {
      if (router && typeof router.replace === "function") {
        router.replace(loginTarget);
      } else if (router && typeof router.push === "function") {
        router.push(loginTarget);
      }
    } catch {
      // Safe fallback in test or non-browser environments
    }
  }, [authState.status, loginTarget, router]);

  const handleAuthFailure = useCallback(
    (statusCode: 401 | 403) => {
      if (statusCode === 401) {
        clearStaleSessionSafely();
        setAuthState({ status: "unauthenticated" });
        return;
      }
      if (statusCode === 403) {
        // Immediately unmount operational UI and re-verify exact backend role
        setAuthState({ status: "forbidden", role: "NON_ADMIN" });
        void verifyAccess({ silent: true });
      }
    },
    [clearStaleSessionSafely, verifyAccess]
  );

  if (authState.status === "loading") {
    return (
      <div
        data-testid={`${testIdPrefix}-auth-loading`}
        role="status"
        aria-live="polite"
        className="min-h-[60vh] flex items-center justify-center p-8 text-xs font-mono text-[var(--text-muted)]"
      >
        <div className="flex items-center gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] px-5 py-3.5 shadow-sm">
          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full bg-[var(--ws-accent,#5266eb)] animate-ping"
          />
          <span>Verifying administrative authorization…</span>
        </div>
      </div>
    );
  }

  if (authState.status === "unauthenticated") {
    return (
      <div
        data-testid={`${testIdPrefix}-auth-required`}
        className="min-h-[60vh] flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full rounded-2xl border border-[var(--border-default)] bg-[var(--bg-card)] p-6 space-y-4 shadow-lg">
          <div className="space-y-1.5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-blue-400">
              Authentication Required
            </p>
            <h1 className="text-lg font-bold text-[var(--text-primary)]">
              Sign in to access {resourceName}
            </h1>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              {resourceDescription ||
                `${resourceName} requires a backend-verified administrator session. Redirecting to sign in…`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href={loginTarget}
              className="px-4 py-2 rounded-lg bg-[#5266eb] hover:bg-[#4356db] text-xs font-semibold text-white transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/latest-bills"
              className="px-4 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              View Latest Legislative Developments
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (authState.status === "forbidden") {
    return (
      <div
        data-testid={`${testIdPrefix}-access-denied`}
        role="alert"
        className="min-h-[60vh] flex items-center justify-center p-6"
      >
        <div className="max-w-lg w-full rounded-2xl border border-amber-500/30 bg-[var(--bg-card)] p-6 sm:p-7 space-y-5 shadow-lg">
          <div className="flex items-start gap-3.5">
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-500 dark:text-amber-400"
            >
              <svg
                width={20}
                height={20}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="M12 8v4" />
                <path d="M12 16h.01" />
              </svg>
            </span>

            <div className="space-y-1.5">
              <p className="text-[11px] font-mono uppercase tracking-wider text-amber-600 dark:text-amber-400 font-semibold">
                Access Denied · 403 Forbidden
              </p>
              <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                Administrator Access Required
              </h1>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                {resourceName}, ingestion monitoring, source diagnostics, and
                quarantine workflows are restricted to backend-verified{" "}
                <strong className="text-[var(--text-secondary)]">ADMIN</strong>{" "}
                or{" "}
                <strong className="text-[var(--text-secondary)]">OWNER</strong>{" "}
                roles. Your current verified role (
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {authState.role}
                </span>
                ) does not grant access to operational monitoring controls.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-[12px] text-[var(--text-secondary)] leading-relaxed">
            Looking for recently introduced Central Parliament and State Assembly
            legislation? Use{" "}
            <strong className="text-[var(--text-primary)]">
              Latest Legislative Developments
            </strong>{" "}
            for public legislative discovery.
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/latest-bills"
              className="px-4 py-2 rounded-lg bg-[#5266eb] hover:bg-[#4356db] text-xs font-semibold text-white transition-colors"
            >
              Go to Latest Legislative Developments
            </Link>
            <Link
              href="/workspace"
              className="px-4 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              Return to Workspace
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children({ user: authState.user, onAuthFailure: handleAuthFailure })}</>;
}

export default AdminRouteGuard;
