/**
 * lib/auth/session.ts
 * ===================
 * Task 1.20B-D2 — Centralized Frontend Bearer JWT Session Manager.
 *
 * Security Architecture & Invariants:
 * 1. Backend API currently uses Authorization: Bearer <JWT> (no HttpOnly cookie
 *    session endpoint exists in the FastAPI backend). To minimize browser exposure
 *    within this architecture:
 *    - Access tokens are cached in a module-private closure variable and persisted
 *      strictly in window.sessionStorage (tab-scoped, cleared when tab closes),
 *      NEVER in localStorage.
 *    - Legacy localStorage keys ("auth_user", "auth_token") are actively purged on
 *      login, logout, and 401 invalidation so client-injected role spoofing cannot
 *      persist.
 * 2. Client code NEVER trusts decoded JWT claims or client storage as proof of
 *    identity or RBAC role. Authoritative identity and role MUST always come from
 *    backend-verified GET /api/v1/auth/me.
 * 3. Access tokens are NEVER logged, exposed on window, serialized into URLs, or
 *    included in dispatched DOM events.
 * 4. Residual Risk Documented (see docs/TASK_1_20B_D2_BACKEND_MONITORING_RBAC.md):
 *    Because JavaScript reads the Bearer token to attach the Authorization header,
 *    a same-origin XSS vulnerability could still access sessionStorage. Full XSS
 *    token isolation requires a future SameSite HttpOnly cookie / BFF session layer.
 */

export const SESSION_TOKEN_STORAGE_KEY = "seance_session_token";
export const AUTH_SESSION_CHANGED_EVENT = "seance:auth-changed";

const LEGACY_LOCAL_STORAGE_KEYS = ["auth_user", "auth_token"] as const;
const B64URL_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;
const INVALID_TOKEN_LITERALS = new Set(["invalid_token", "null", "undefined"]);

let inMemoryAccessToken: string | null = null;

export interface SessionIdentityLike {
  user_id?: string;
  id?: string;
  tenant_id?: string;
  email?: string;
  role?: string;
  roles?: string[];
  is_owner?: boolean;
  is_admin?: boolean;
  is_member?: boolean;
  is_viewer?: boolean;
  is_authenticated?: boolean;
  auth_mode?: string;
  token_issuer?: string | null;
}

function purgeLegacyLocalStorage(): void {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_LOCAL_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors (e.g. private browsing restrictions)
  }
}

function emitAuthSessionChanged(): void {
  if (typeof window === "undefined") return;
  try {
    // Deliberately dispatches zero token or credential payload
    window.dispatchEvent(new CustomEvent(AUTH_SESSION_CHANGED_EVENT));
  } catch {
    // Ignore event dispatch errors in restricted environments
  }
}

/**
 * Validate canonical 3-part base64url JWT structure only.
 * Never grants trust or authorization based on structure or decoded claims.
 */
export function isWellFormedJwt(token: unknown): token is string {
  if (typeof token !== "string") return false;
  const trimmed = token.trim();
  if (
    !trimmed ||
    /\s/.test(trimmed) ||
    trimmed.includes(":") ||
    trimmed.includes(",") ||
    INVALID_TOKEN_LITERALS.has(trimmed.toLowerCase())
  ) {
    return false;
  }
  const parts = trimmed.split(".");
  return parts.length === 3 && parts.every((part) => part.length > 0 && B64URL_SEGMENT_RE.test(part));
}

/**
 * Inspect only the numeric exp claim to proactively discard expired tokens client-side.
 * Never used to authorize or grant privileges (backend always verifies cryptographically).
 */
export function isJwtVisiblyExpired(token: string, nowSeconds = Date.now() / 1000): boolean {
  try {
    const payloadB64 = token.split(".")[1];
    if (!payloadB64) return true;
    const normalized = payloadB64.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const decoded =
      typeof atob === "function"
        ? atob(padded)
        : Buffer.from(padded, "base64").toString("utf-8");
    const parsed = JSON.parse(decoded) as { exp?: unknown };
    if (typeof parsed.exp === "number" && Number.isFinite(parsed.exp)) {
      return parsed.exp <= nowSeconds;
    }
    return false;
  } catch {
    return true;
  }
}

/**
 * Retrieve the active Bearer JWT from memory or sessionStorage.
 * Automatically clears malformed or visibly expired tokens.
 */
export function getAccessToken(): string | null {
  let candidate = inMemoryAccessToken;

  if (!candidate && typeof window !== "undefined") {
    try {
      candidate = window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
    } catch {
      candidate = null;
    }
  }

  if (!candidate) {
    return null;
  }

  const trimmed = candidate.trim();
  if (!isWellFormedJwt(trimmed) || isJwtVisiblyExpired(trimmed)) {
    clearSession({ emitEvent: false });
    return null;
  }

  inMemoryAccessToken = trimmed;
  return trimmed;
}

/**
 * Persist a backend-issued Bearer JWT in memory + tab-scoped sessionStorage.
 * Purges any legacy localStorage auth keys and notifies subscribers without exposing the token.
 */
export function setSessionToken(token: unknown): boolean {
  purgeLegacyLocalStorage();
  if (!isWellFormedJwt(token) || isJwtVisiblyExpired(token.trim())) {
    clearSession();
    return false;
  }

  const clean = token.trim();
  inMemoryAccessToken = clean;

  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, clean);
    } catch {
      // Keep in-memory token active even if sessionStorage is unavailable
    }
  }

  emitAuthSessionChanged();
  return true;
}

/**
 * Clear active Bearer JWT from memory, sessionStorage, and legacy localStorage keys.
 */
export function clearSession(options?: { emitEvent?: boolean }): void {
  const hadToken = Boolean(inMemoryAccessToken);
  inMemoryAccessToken = null;

  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }

  purgeLegacyLocalStorage();

  if (options?.emitEvent !== false) {
    emitAuthSessionChanged();
  } else if (hadToken) {
    emitAuthSessionChanged();
  }
}

/**
 * Subscribe to same-tab authentication session transitions (login, logout, 401 clear).
 */
export function onAuthSessionChange(listener: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handler = () => listener();
  window.addEventListener(AUTH_SESSION_CHANGED_EVENT, handler);
  return () => {
    window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, handler);
  };
}

/**
 * Return true ONLY when a /api/v1/auth/me payload represents a genuine
 * backend-verified authenticated user (never an unauthenticated dev fallback).
 */
export function isVerifiedAuthenticatedSession(
  user: SessionIdentityLike | null | undefined
): boolean {
  if (!user) return false;
  if (user.is_authenticated === false) return false;
  if (user.token_issuer === "development_provider") return false;
  if (user.auth_mode === "unauthenticated_dev_fallback") return false;
  if (user.user_id === "default_user" && user.is_authenticated !== true) {
    return false;
  }
  return Boolean(user.user_id || user.id || user.email);
}

/**
 * Return true ONLY when a /api/v1/auth/me payload represents a genuinely
 * authenticated backend-verified ADMIN or OWNER.
 */
export function isVerifiedAdminSession(
  user: SessionIdentityLike | null | undefined
): boolean {
  if (!isVerifiedAuthenticatedSession(user) || !user) {
    return false;
  }
  const roleUpper = String(user.role || "").trim().toUpperCase();
  const rolesUpper = Array.isArray(user.roles)
    ? user.roles.map((r) => String(r).trim().toUpperCase())
    : [];

  return Boolean(
    user.is_owner === true ||
      user.is_admin === true ||
      roleUpper === "OWNER" ||
      roleUpper === "ADMIN" ||
      rolesUpper.includes("OWNER") ||
      rolesUpper.includes("ADMIN")
  );
}

/**
 * Strictly validate an internal post-login redirect path to prevent open redirects.
 */
export function sanitizeRedirectPath(
  rawNext: string | null | undefined,
  fallback = "/workspace"
): string {
  if (!rawNext || typeof rawNext !== "string") return fallback;
  const trimmed = rawNext.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("://") ||
    /[\r\n]/.test(trimmed)
  ) {
    return fallback;
  }
  if (trimmed === "/login" || trimmed.startsWith("/login?")) {
    return fallback;
  }
  return trimmed;
}
