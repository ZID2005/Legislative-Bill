# TASK 1.20B-D2 — Backend Monitoring RBAC, Public Data Sanitization & Bearer Authentication

**Milestone:** Task 1.20B-D2 (Phase A Prerequisite Security Remediation for Task 1.20B-D1)  
**Status:** **COMPLETE — PHASE A VERIFIED & READY FOR REVIEW (PHASE B NAVIGATION CHANGES NOT STARTED)**  
**Completion Date:** `2026-12-03`  
**Audit Reference:** [`docs/TASK_1_20B_D1_LIVE_INTAKE_ADMIN_ACCESS.md`](TASK_1_20B_D1_LIVE_INTAKE_ADMIN_ACCESS.md)

---

## 1. Executive Summary

Task 1.20B-D2 remediates all prerequisite backend authorization, public data-leakage, frontend Bearer JWT plumbing, authentication-state, and `/monitoring` route-protection gaps identified in the Task 1.20B-D1 audit (`GAP-D1-01` through `GAP-D1-04`, `/monitoring` protection, `TopNavbar` polling replacement, and coupled test updates `GAP-D1-06`):

1. **Centralized Fail-Closed Backend RBAC (`api/routers/monitoring.py`, `api/routers/ai.py`, `api/dependencies.py`):** All **18** operational monitoring endpoints (the 17 explicitly enumerated operational endpoints plus `GET /api/v1/monitoring/bill-versions/{bill_id}`) are now mounted on a dedicated `admin_router = APIRouter(dependencies=[Depends(require_monitoring_admin)])`. Additionally, `POST /api/v1/ai/ask` and `POST /api/v1/ai/chat` enforce `require_monitoring_admin` whenever `context_type == "monitoring"`. All **20** operational access paths reuse the single existing centralized cryptographic JWT verifier (`api/auth/provider.py:verify_jwt_token` / `ProductionAuthProvider.authenticate`) — zero second JWT verifier was introduced.
2. **Public Latest-Bills API Sanitization (`api/routers/monitoring.py`, `api/schemas.py`):** `GET /api/v1/monitoring/latest-bills` remains publicly accessible (`200 OK`) for unauthenticated visitors and ordinary users, now bound to dedicated sanitized Pydantic schemas (`PublicLatestBillsResponse`, `PublicLatestBillsMetrics`, `PublicLatestBillsSourceHealth`, `PublicSourceTransparencyItem`, `PublicLatestBillItem`). All internal operational, quarantine, failure, scheduler, TLS, and classifier diagnostic fields have been completely removed from the public response schema while preserving legitimate public legislative discovery and official source-transparency data.
3. **Frontend Bearer JWT Integration & Anti-Spoofing (`frontend/lib/auth/session.ts`, `frontend/lib/api/client.ts`, `frontend/lib/api/auth.ts`, `frontend/app/login/page.tsx`, `frontend/app/signup/page.tsx`, `frontend/components/layout/TopNavbar.tsx`, `Header.tsx`, `MercuryNavbar.tsx`):** Backend-issued Bearer JWTs are now persisted in module-private memory + tab-scoped `sessionStorage` (never `localStorage`), attached strictly to trusted API-origin requests via `Authorization: Bearer <token>`, proactively discarded if expired or on backend `401`, and revoked server-side on `logout()` prior to local clearing. All `localStorage["auth_user"]` pre-hydration and client-side mock `ADMIN` fallbacks have been eliminated.
4. **Authentication State & Development-Mode Distinction (`api/auth/provider.py`, `api/routers/auth.py`):** `DevelopmentAuthProvider` now explicitly sets `is_authenticated=False` on unauthenticated fallback contexts, and `CurrentUserResponse` exposes `is_authenticated`, `auth_mode` (`"verified_jwt"` vs `"unauthenticated_dev_fallback"`), and `token_issuer`, with `is_owner`/`is_admin`/`is_member`/`is_viewer` all `False` when unauthenticated. The frontend strictly distinguishes Unauthenticated Visitor vs Authenticated `MEMBER`/`VIEWER` vs Authenticated `ADMIN`/`OWNER` without weakening production authentication.
5. **Protected `/monitoring` Route & Sanitized Navbar Freshness (`frontend/app/monitoring/MonitoringCenterContent.tsx`, `frontend/components/layout/TopNavbar.tsx`, `frontend/app/overview/OverviewContent.tsx`):** `/monitoring` is fail-closed behind verified backend `ADMIN`/`OWNER` authorization (zero operational API calls or hidden operational DOM components while loading, unauthenticated, or forbidden). `TopNavbar` no longer polls `GET /api/v1/monitoring/overview`; ordinary-user freshness indicators are derived exclusively from the sanitized public `GET /api/v1/freshness` endpoint and link non-admins to `/latest-bills`.

All **Stop Conditions** were strictly honored: Phase B navigation changes (removal of `"Live Intake Feed"` links and `/live-discovery` separation) were **not** started; monitoring APIs and Live Intake Feed functionality were preserved; zero production synchronization was executed; and frozen baseline and production storage invariants remain intact.

---

## 2. Protected Endpoints & Authorization Results

All operational endpoints enforce `require_monitoring_admin` (`api/dependencies.py`), which executes strict single-Bearer extraction, centralized HS256 cryptographic signature + issuer + audience + `exp`/`nbf` + revocation verification, verified tenant isolation (`X-Tenant-ID` mismatch -> `403 TENANT_ISOLATION_VIOLATION`), and explicit `ADMIN`/`OWNER` role checking (`VIEWER`/`MEMBER` -> `403 INSUFFICIENT_PERMISSIONS`) in **both** `development` and `production` modes. Rejected attempts are audit-logged via `AuditLogRepository` (`MONITORING_SYNC_LIVE` for `/sync-live`; `MONITORING_OPERATIONAL_ACCESS` for other operational routes).

| # | Method & Endpoint | Protection Mechanism | Unauth / Invalid JWT (DEV & PROD) | `VIEWER` / `MEMBER` | `ADMIN` / `OWNER` (Tenant Mismatch) | `ADMIN` / `OWNER` (Valid) |
|---:|---|---|---|---|---|---|
| 1 | `GET /api/v1/monitoring/quarantine` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` |
| 2 | `GET /api/v1/monitoring/live-knowledge` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` |
| 3 | `GET /api/v1/monitoring/live-knowledge/stats` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` |
| 4 | `GET /api/v1/monitoring/live-knowledge/{record_id}` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` *(or `404` if missing)* |
| 5 | `GET /api/v1/monitoring/runs` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` |
| 6 | `GET /api/v1/monitoring/runs/{run_id}` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` *(or `404` if missing)* |
| 7 | `GET /api/v1/monitoring/changes` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` |
| 8 | `GET /api/v1/monitoring/changes/{event_id}` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` *(or `404` if missing)* |
| 9 | `GET /api/v1/monitoring/events` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` |
| 10 | `GET /api/v1/monitoring/sources` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` |
| 11 | `GET /api/v1/monitoring/sources/{source_id}` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` *(or `404` if missing)* |
| 12 | `GET /api/v1/monitoring/scheduler` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` |
| 13 | `GET /api/v1/monitoring/status` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` |
| 14 | `GET /api/v1/monitoring/overview` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` |
| 15 | `GET /api/v1/monitoring/source-health` | `admin_router` (`require_monitoring_admin`) | `401` | `403` | `403` | `200` |
| 16 | `GET /api/v1/monitoring/bill-versions/{bill_id}` | `admin_router` (`require_monitoring_admin`) *(discovered during audit)* | `401` | `403` | `403` | `200` |
| 17 | `POST /api/v1/monitoring/check` | `admin_router` (`require_monitoring_admin`) + `live_fetch=False` pin preserved | `401` | `403` | `403` | `200` |
| 18 | `POST /api/v1/monitoring/sync-live` | `admin_router` + explicit `require_monitoring_admin` + atomic pre/post audit | `401` | `403` | `403` | `200` |
| 19 | `POST /api/v1/ai/ask` (`context_type="monitoring"`) | `require_monitoring_admin` enforced before monitoring-context execution *(discovered during audit)* | `401` | `403` | `403` | `200` |
| 20 | `POST /api/v1/ai/chat` (`context_type="monitoring"`) | Delegates to `ask_ai` with `require_monitoring_admin` *(discovered during audit)* | `401` | `403` | `403` | `200` |

### Related Routes Audited for Equivalent Operational Exposure

| Route | Exposure Finding & Action |
|---|---|
| `GET /api/v1/monitoring/bill-versions/{bill_id}` | Exposed raw internal ingestion field diffs (`source_id`, `event_type`, `field_name`, `old_value`, `new_value`). Protected on `admin_router` (`require_monitoring_admin`). |
| `POST /api/v1/ai/ask` & `POST /api/v1/ai/chat` (`context_type="monitoring"`) | Grounded prompt with internal source counts, last-run stats, and event totals via `_ask_monitoring_ai`. Hardened with `require_monitoring_admin` when `context_type == "monitoring"` while keeping non-monitoring stakeholder contexts (`bill`, `company`, `workspace`, `portfolio`, `general`) unchanged. |
| `GET /api/v1/freshness` | Audited and verified: returns only high-level public dataset freshness (`status`, `record_count`, `authority`, `cadence`, `last_successful_update`, `last_checked_at`, `provenance_summary`). Contains zero quarantine records, zero `failed_count`, zero `operational_detail`, and zero `error_summary`. |
| `GET /api/v1/workspace/*` & `GET /api/v1/bills/*` | Audited and verified: expose no quarantine records, internal failure diagnostics, or scraper error strings. |

---

## 3. Public `GET /api/v1/monitoring/latest-bills` Sanitization Results

`GET /api/v1/monitoring/latest-bills` remains publicly accessible (`200 OK` in both DEV and PROD modes), serialized strictly through `PublicLatestBillsResponse` (`api/schemas.py`).

### Fields Removed from Public Responses

| Category | Removed Fields (Completely Omitted from JSON Schema & Payload) |
|---|---|
| Quarantine Telemetry | `metrics.quarantined_count`, `source_health.sources[*].documents_quarantined` |
| Ingestion & Failure Counters | `source_health.sources[*].documents_discovered`, `documents_processed`, `failed_count`, `has_error`, `last_error_at`, `delayed_sources_count`, `degraded_sources_count`, `offline_sources_count`, `unverified_sources_count` |
| Error & Operational Diagnostics | `source_health.sources[*].operational_detail`, `error_summary`, `tls_verified`, `extraction_status` |
| Internal Pipeline & Scheduler Metadata | `source_health.scheduler_active`, `next_scheduled_check`, `source_health.sources[*].polling_interval_hours`, `freshness_threshold_hours`, `last_checked_at`, `last_attempted_at`, `last_connected_at`, `last_content_retrieved_at`, `last_extracted_at`, `last_verified_sync_at` |
| Classifier & Ingestion Internals | `items[*].recognition_status`, `items[*].recognition_confidence`, plus filtering of internal diagnostic field names (`document_hash_sha256`, `document_retrieval_failures`, `duplicate_discoveries`, `error_message`, `tls_verified`, `extraction_status`, `raw_html`) from `items[*].recent_changes` |

### Legitimate Public Discovery & Source-Transparency Fields Preserved

- **Legislative Discovery (`PublicLatestBillItem`):** `title`, `short_title`, `bill_number`, `jurisdiction`, `state`, `house`, `ministry`, `year`, `document_type`, `legislative_status`, `event_category`, `policy_domain`, `summary`, `language`, official dates (`introduction_date`, `publication_date`, `passage_date`, `assent_date`, `gazette_date`, `effective_date`), `discovered_at`, `last_updated_at`, `verified_at`, official source attribution (`source_id`, `source_name`, `authority_name`, `source_category`, `source_url`, `document_url`), analytical firewall labels (`analytical_model_status`, `modeling_eligibility`, `modeling_eligibility_label`), `verification_status` (`VERIFIED | DELAYED | DEGRADED | UNAVAILABLE`), `tags`, and sanitized public timeline changes (`recent_changes`, `change_history_count`).
- **Public Source Transparency (`PublicLatestBillsSourceHealth` / `PublicSourceTransparencyItem`):** `overall_status`, `verification_status`, calm plain-language `status_summary`, `last_successful_sync`, `monitored_sources_count`, `total_configured_sources`, `planned_sources_count`, `live_sources_count`, and per-source `source_id`, `source_name`, `jurisdiction`, `state`, `authority_name`, `source_url`, `enabled`, `status`, `operational_status`, `verification_status`, and `last_success_at`.
- **Admin Diagnostics Separation (`LatestBillsContent.tsx` / `SourceHealthMonitor.tsx`):** Verified `ADMIN`/`OWNER` sessions on `/latest-bills` now fetch operational telemetry and quarantine totals strictly from the backend-protected `GET /api/v1/monitoring/source-health` and `GET /api/v1/monitoring/quarantine` endpoints. Unauthenticated and ordinary users never fire those requests and never receive operational data in API responses or hidden DOM components.

---

## 4. Frontend Bearer JWT Session Architecture

### Architecture Decision: `sessionStorage` + In-Memory Closure (Compatible with Current Bearer-Only Backend)

Inspection of the FastAPI backend (`api/routers/auth.py`, `api/auth/provider.py`, `api/dependencies.py`, `api/app.py`) confirmed that the existing platform architecture uses **stateless `Authorization: Bearer <JWT>` authentication exclusively** (zero `Set-Cookie` / cookie-auth routes exist, and the Next.js frontend calls the FastAPI backend cross-origin without a BFF session proxy). Rather than silently downgrading security or introducing a second authentication mechanism:

- **Centralized Session Module ([`frontend/lib/auth/session.ts`](../frontend/lib/auth/session.ts)):**
  - Stores the backend-issued Bearer JWT in a module-private in-memory variable (`inMemoryAccessToken`) backed by tab-scoped `window.sessionStorage` (`seance_session_token`) so sessions survive in-tab navigations and reloads while clearing automatically when the browser tab closes.
  - **Never** stores tokens or role objects in `localStorage`; actively purges legacy `localStorage["auth_user"]` and `localStorage["auth_token"]` on login, logout, `401` invalidation, and navbar mount.
  - Validates only canonical 3-part base64url JWT structure and numeric `exp` to proactively discard malformed or visibly expired tokens before sending. **Never trusts client-side JWT claims or storage as proof of identity or RBAC role.**
  - Dispatches a payload-free `seance:auth-changed` `CustomEvent` (zero token data) so `TopNavbar`, `Header`, `MercuryNavbar`, `LatestBillsContent`, and `MonitoringCenterContent` synchronize cleanly on login, logout, and `401` invalidation.
  - Zero token logging to `console`, URLs, `window`, DOM attributes, or `ApiError` messages.
- **HTTP Client Integration ([`frontend/lib/api/client.ts`](../frontend/lib/api/client.ts)):**
  - Automatically attaches `Authorization: Bearer <token>` **only** to requests targeting the trusted configured API origin (`NEXT_PUBLIC_API_BASE_URL` or relative paths) so tokens can never leak to third-party origins.
  - Automatically calls `clearSession()` on any `401 Unauthorized` response when a stored token was attached.
- **Login, Signup & Logout Flows ([`frontend/lib/api/auth.ts`](../frontend/lib/api/auth.ts), [`frontend/app/login/page.tsx`](../frontend/app/login/page.tsx), [`frontend/app/signup/page.tsx`](../frontend/app/signup/page.tsx)):**
  - `authApi.login()` persists `resp.access_token || resp.token` via `setSessionToken()`.
  - `LoginPage` validates token persistence and supports safe internal post-login `?next=` redirects via `sanitizeRedirectPath()` (blocking open redirects such as `//evil.com` or `https://evil.com`).
  - `SignupPage` passes the newly provisioned `tenant_id` during automatic post-registration login so the OWNER session token is issued and persisted cleanly.
  - `authApi.logout()` now invokes `POST /api/v1/auth/logout` **while the Bearer token is still attached** so server-side cryptographic revocation (`revoke_token`) executes reliably, and clears the local session unconditionally in `finally`.
- **Anti-Spoofing Across Headers & Navbars (`TopNavbar.tsx`, `Header.tsx`, `MercuryNavbar.tsx`, `settings/page.tsx`):**
  - Removed all `localStorage.getItem("auth_user")` pre-hydration and removed `MercuryNavbar.tsx`'s insecure client-side mock `ADMIN` fallback in `handleDemoLogin()`.
  - Spoofed `localStorage["auth_user"] = {"role":"ADMIN"}` is purged and never survives failed `/api/v1/auth/me` (`401`) or unauthenticated dev fallback.

---

## 5. Authentication State & Development-Mode Changes

| File | Change |
|---|---|
| [`api/auth/provider.py`](../api/auth/provider.py) | `DevelopmentAuthProvider.authenticate()` now sets `is_authenticated=False` explicitly on unauthenticated fallback `CurrentUser` objects (when `Authorization` is omitted in explicit dev mode). Any request supplying an `Authorization` header (including empty, malformed, wrong signature, expired, wrong issuer, wrong audience, `alg=none`, or revoked tokens) still fails closed with `401` and **never** falls back to `development_provider`. |
| [`api/routers/auth.py`](../api/routers/auth.py) | Added `is_authenticated: bool`, `auth_mode: str` (`"verified_jwt"` or `"unauthenticated_dev_fallback"`), and `token_issuer: Optional[str]` to `CurrentUserResponse`. When `is_authenticated` is `False`, `is_owner`, `is_admin`, `is_member`, and `is_viewer` are all forced to `False`. |
| [`frontend/lib/auth/session.ts`](../frontend/lib/auth/session.ts) | Added `isVerifiedAuthenticatedSession()` and `isVerifiedAdminSession()` rejecting `is_authenticated === false`, `token_issuer === "development_provider"`, `auth_mode === "unauthenticated_dev_fallback"`, and unauthenticated `default_user`. |
| [`frontend/app/monitoring/MonitoringCenterContent.tsx`](../frontend/app/monitoring/MonitoringCenterContent.tsx) | Protected `/monitoring` behind a fail-closed auth gate: Loading -> zero monitoring API calls; Unauthenticated (`401` or DEV `is_authenticated=false`) -> redirect to `/login?next=/monitoring`; Authenticated `MEMBER`/`VIEWER` -> Access Denied screen with links to `/latest-bills` and `/workspace` and zero hidden operational DOM; Verified `ADMIN`/`OWNER` -> full Monitoring Center with mid-session `401`/`403` unmount guard. |
| [`frontend/components/layout/TopNavbar.tsx`](../frontend/components/layout/TopNavbar.tsx) & [`frontend/app/overview/OverviewContent.tsx`](../frontend/app/overview/OverviewContent.tsx) | Removed public polling of `GET /api/v1/monitoring/overview` and `GET /api/v1/monitoring/status`. Public freshness indicators now derive solely from sanitized `GET /api/v1/freshness`; TopNavbar links ordinary/unauthenticated visitors to `/latest-bills` and verified `ADMIN`/`OWNER` sessions to `/monitoring`. |

### Resolved Role State Matrix

| User State | `GET /api/v1/auth/me` (DEV) | `GET /api/v1/auth/me` (PROD) | Frontend Session Interpretation | `/monitoring` Behavior |
|---|---|---|---|---|
| **Unauthenticated Visitor** | `200`, `is_authenticated: false`, `auth_mode: "unauthenticated_dev_fallback"`, `is_member: false` | `401 AUTH_REQUIRED` | Unauthenticated Guest (`session = null`) | Redirect to `/login?next=/monitoring` (`0` monitoring API calls) |
| **Invalid / Expired / Revoked JWT** | `401` *(never falls back to DEV)* | `401` | Token cleared; Unauthenticated Guest | Redirect to `/login?next=/monitoring` (`0` monitoring API calls) |
| **Authenticated `VIEWER`** | `200`, `is_authenticated: true`, `auth_mode: "verified_jwt"`, `role: "VIEWER"` | `200`, `is_authenticated: true`, `role: "VIEWER"` | Authenticated `VIEWER` | Access Denied (`403` UI, `0` monitoring API calls) |
| **Authenticated `MEMBER`** | `200`, `is_authenticated: true`, `auth_mode: "verified_jwt"`, `role: "MEMBER"` | `200`, `is_authenticated: true`, `role: "MEMBER"` | Authenticated `MEMBER` | Access Denied (`403` UI, `0` monitoring API calls) |
| **Authenticated `ADMIN`** | `200`, `is_authenticated: true`, `is_admin: true`, `role: "ADMIN"` | `200`, `is_authenticated: true`, `is_admin: true`, `role: "ADMIN"` | Verified `ADMIN` | Authorized Monitoring Center |
| **Authenticated `OWNER`** | `200`, `is_authenticated: true`, `is_owner: true`, `is_admin: true`, `role: "OWNER"` | `200`, `is_authenticated: true`, `is_owner: true`, `is_admin: true`, `role: "OWNER"` | Verified `OWNER` | Authorized Monitoring Center |

---

## 6. Adversarial Security Test Matrix

Executed in [`tests/test_task_1_20b_d2_monitoring_rbac.py`](../tests/test_task_1_20b_d2_monitoring_rbac.py) across **all 20 operational endpoints** (`18` monitoring routes + `2` monitoring-context AI routes) in **both** `development` and `production` authentication modes (**600+ HTTP assertions**, isolated `tmp_path` storage):

| Adversarial / Authorization Case | DEV Mode Result (All 20 Endpoints) | PROD Mode Result (All 20 Endpoints) | Status |
|---|---|---|---|
| No `Authorization` header | `401` (zero fallback to DEV identity) | `401` | **PASS** |
| Raw header spoofing (`X-User-ID: admin`, `X-Tenant-ID: org_a`) | `401` (zero fallback to DEV identity) | `401` | **PASS** |
| Invalid JWT signature (mismatched signing secret) | `401` (`INVALID_TOKEN_SIGNATURE`) | `401` (`INVALID_TOKEN_SIGNATURE`) | **PASS** |
| Expired JWT (`exp` in past) | `401` (`TOKEN_EXPIRED`) | `401` (`TOKEN_EXPIRED`) | **PASS** |
| Wrong issuer (`iss` untrusted) | `401` (`INVALID_ISSUER`) | `401` (`INVALID_ISSUER`) | **PASS** |
| Wrong audience (`aud` mismatch) | `401` (`INVALID_AUDIENCE`) | `401` (`INVALID_AUDIENCE`) | **PASS** |
| Unsigned `alg: none` JWT | `401` (`UNSUPPORTED_ALGORITHM`) | `401` (`UNSUPPORTED_ALGORITHM`) | **PASS** |
| Plaintext colon token (`Bearer admin:org_a:OWNER`) | `401` (`INVALID_TOKEN`) | `401` (`INVALID_TOKEN`) | **PASS** |
| Revoked JWT (post-logout blacklist) | `401` (`TOKEN_REVOKED`) | `401` (`TOKEN_REVOKED`) | **PASS** |
| Authenticated `VIEWER` | `403` (`INSUFFICIENT_PERMISSIONS`) | `403` (`INSUFFICIENT_PERMISSIONS`) | **PASS** |
| Authenticated `MEMBER` | `403` (`INSUFFICIENT_PERMISSIONS`) | `403` (`INSUFFICIENT_PERMISSIONS`) | **PASS** |
| Authenticated `ADMIN` + Tenant Mismatch (`X-Tenant-ID: foreign_org`) | `403` (`TENANT_ISOLATION_VIOLATION`) | `403` (`TENANT_ISOLATION_VIOLATION`) | **PASS** |
| Authenticated `OWNER` + Tenant Mismatch (`X-Tenant-ID: foreign_org`) | `403` (`TENANT_ISOLATION_VIOLATION`) | `403` (`TENANT_ISOLATION_VIOLATION`) | **PASS** |
| Valid `ADMIN` (matching tenant) | Authorized (`200` / `404` on absent ID) | Authorized (`200` / `404` on absent ID) | **PASS** |
| Valid `OWNER` (matching tenant) | Authorized (`200` / `404` on absent ID) | Authorized (`200` / `404` on absent ID) | **PASS** |
| Public `GET /api/v1/monitoring/latest-bills` leakage audit (36 sensitive keys + quarantine/error strings) | `200`, `0` leaked fields/strings | `200`, `0` leaked fields/strings | **PASS** |
| Static router & single-JWT-verifier verification | `18` protected `admin_router` routes; `1` public (`/latest-bills`); `0` duplicate JWT verifiers | Verified | **PASS** |

---

## 7. Regression, Build & Verification Results

### Backend Test Suites (`241 / 241 PASSED`)

| Suite | Scope | Result |
|---|---|---|
| `tests/test_task_1_20b_d2_monitoring_rbac.py` | New D2 adversarial RBAC matrix (20 endpoints × DEV/PROD), public `latest-bills` leakage, `/auth/me` role separation, static route verification | **6 / 6 PASSED** |
| `tests/test_monitoring_api.py` | Coupled monitoring API contracts (updated to verified `ADMIN` Bearer JWT + isolated audit repo) | **13 / 13 PASSED** |
| `tests/test_task_1_19_1_latest_bills_integrity.py` | Latest-bills pagination/filtering/integrity + 401/403 RBAC assertions on `/source-health` & `/quarantine` + baseline SHA-256 lock | **12 / 12 PASSED** |
| `tests/test_api_endpoints.py` | Core API contracts + 401/200 monitoring RBAC checks | **20 / 20 PASSED** |
| `tests/test_task_8_30_final_validation.py` | 30-scenario final platform validation (updated with `ADMIN` JWT for monitoring contracts + `MEMBER` 403 checks) | **30 / 30 PASSED** |
| `tests/test_saas_auth_lifecycle.py` | SaaS login, `/me`, logout revocation, ProductionAuthProvider, RBAC boundaries | **4 / 4 PASSED** |
| `tests/test_saas_multitenant_e2e.py` | Multi-tenant concurrency & isolation | **1 / 1 PASSED** |
| `tests/test_security_idor.py` | Cross-tenant IDOR prevention | **9 / 9 PASSED** |
| `tests/test_analytical_firewall_regression.py` | Central/State and `INTELLIGENCE_ONLY` analytical firewalls | **4 / 4 PASSED** |
| `tests/test_frozen_immutability.py` | Frozen baseline & model weight immutability | **5 / 5 PASSED** |
| `tests/test_freshness_service.py` & `tests/test_workspace_api.py` | Public dataset freshness & personalized workspace regression | **8 / 8 PASSED** |
| `tests/test_task_1_20b_a*.py` (`a`, `a2`, `a3`, `a3_1`, `a4`, `a4_1`, `a5`) | All 7 prior security hardening suites (including updated `SEC-A2-V4` `/monitoring/check` RBAC + `live_fetch=False` pin) | **129 / 129 PASSED** |

### Frontend Test Suites, Typecheck, Lint & Build

| Verification Step | Scope | Result |
|---|---|---|
| `frontend/__tests__/auth/task-1-20b-d2-auth-and-monitoring-rbac.test.tsx` | New D2 Bearer JWT session, `apiClient`, `LoginPage`, `TopNavbar` anti-spoofing/freshness, and `/monitoring` 6-state RBAC tests | **15 / 15 PASSED** |
| Core coupled frontend suites (`client`, `monitoring`, `task-1-11a`, `task-1-14b`, `task-1-14c`, `task-1-7a`, `task-1-19`, `task-1-19-1`, `task-1-20b-b`, `overview`, `settings`) | Monitoring center, TopNavbar, Overview, Latest Bills, Settings, API client | **119 / 119 PASSED** |
| Additional navigation & landing suites (`task-8-25`, `task-1-12a`, `task-1-15j`, `task-1-15j-r`, `task-1-15k`, `task-1-20b-c`) | `MercuryNavbar`, cross-route consistency, landing operational-strip removal, quality audit | **66 / 66 PASSED** |
| **Total Frontend Vitest Verified** | **18 test files** | **200 / 200 PASSED** |
| TypeScript Typecheck (`npx tsc --noEmit`) | Full frontend project | **PASS (`0` errors)** |
| ESLint on D2 New/Modified Modules | `session.ts`, `TopNavbar.tsx`, `SourceHealthMonitor.tsx`, `types.ts`, `LatestBillsContent.tsx`, `task-1-20b-d2-auth-and-monitoring-rbac.test.tsx` | **PASS (`0` errors, `0` warnings)** *(note: pre-existing repo-wide ESLint debt of `@typescript-eslint/no-explicit-any` and legacy `react-hooks/set-state-in-effect` warnings in untouched code remains outside D2 scope)* |
| Production Build (`npm run build`) | Next.js 16.3.5 Turbopack production build | **PASS (`31 / 31` routes built cleanly)** |

---

## 8. Remaining Security Risks & Follow-Up Recommendations

1. **Residual XSS / `sessionStorage` Bearer Token Exposure (Documented Architecture Trade-Off):** Because the current FastAPI backend authenticates API requests exclusively via `Authorization: Bearer <JWT>` headers sent from browser JavaScript, any same-origin XSS vulnerability could still read `sessionStorage["seance_session_token"]`. Mitigations implemented in D2 include tab-scoped `sessionStorage` (instead of persistent `localStorage`), trusted-origin-only header attachment, zero console/event token exposure, and strict security headers (`X-Content-Type-Options`, `X-Frame-Options: DENY`). **Recommended future hardening:** migrate browser sessions to a Next.js same-origin BFF proxy or FastAPI `HttpOnly; Secure; SameSite=Lax` cookie session with CSRF double-submit protection so access tokens are never readable from JavaScript.
2. **Phase B Frontend Navigation & `/live-discovery` Separation (Intentionally Deferred per Stop Conditions):** Ordinary-user links to `/live-discovery` in `TopNavbar.tsx` (`NAV_GROUPS["legislation"]`, `PROFILE_MENU_ITEMS`, mobile drawer), `PersonalizedOverview.tsx`, `ActivityAndAlerts.tsx`, and `handoff.ts` were deliberately left untouched in Phase A. While unauthenticated and non-admin callers can **no longer** access any operational monitoring/quarantine/live-knowledge APIs (`401`/`403`), Phase B (`TASK 1.20B-D1` Phase B) is still required to separate admin navigation and build the admin-only Live Intake Feed experience on `/live-discovery`.
3. **Refresh-Token / Short-Lived Access Token Rotation:** Issued session JWTs currently use a 24-hour `exp` (`86400s`) without sliding refresh-token rotation. Moving to short-lived (15-minute) access tokens plus rotated `HttpOnly` refresh cookies is recommended prior to public internet launch.
4. **External IdP / Production User Credential Store:** Local dev quick-login presets in `login/page.tsx` and local file/SQLite user storage remain evaluation-only; production deployments require an external OIDC/SAML IdP or hardened managed identity database.

---

## 9. Baseline & Data Integrity Confirmation

Verified post-implementation (zero production sync executed, zero prediction/model files touched):

| Invariant / Frozen Artifact | Verified Value | Status |
|---|---|---|
| [`docs/production_baseline.json`](production_baseline.json) SHA-256 | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | **EXACT MATCH (UNCHANGED)** |
| `storage/monitoring/source_registry_state.json` SHA-256 | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | **EXACT MATCH (UNCHANGED)** |
| `storage/monitoring/` & `storage/live_knowledge/` modification timestamps | Latest file `2026-11-30` (zero writes during D2) | **UNCHANGED** |
| Central Quantitative Predictions (`PredictionRepository`) | `4,700` | **PRESERVED** |
| State Stock Predictions (`data/state_predictions`) | `0` (directory absent) | **PRESERVED** |
| `INTELLIGENCE_ONLY` Stock Predictions | `0` | **PRESERVED** |
| Live Knowledge Records (`KNOWLEDGE_ONLY`) | `113 / 113` | **PRESERVED** |
| Production Synchronization Executed | `NO` (`0` live sync runs) | **CONFIRMED** |

*(Note: `data/local_dev.sqlite` is a gitignored local development database touched by pre-existing legacy CRUD integration suites such as `test_saas_auth_lifecycle.py` and `test_api_endpoints.py`; no frozen analytical datasets, monitoring storage, live knowledge records, or baseline manifests were modified.)*

---

## 10. Files Created & Modified in Task 1.20B-D2

- **Backend:**
  - [`api/auth/provider.py`](../api/auth/provider.py)
  - [`api/routers/auth.py`](../api/routers/auth.py)
  - [`api/dependencies.py`](../api/dependencies.py)
  - [`api/schemas.py`](../api/schemas.py)
  - [`api/routers/monitoring.py`](../api/routers/monitoring.py)
  - [`api/routers/ai.py`](../api/routers/ai.py)
- **Frontend:**
  - [`frontend/lib/auth/session.ts`](../frontend/lib/auth/session.ts) *(new)*
  - [`frontend/lib/api/client.ts`](../frontend/lib/api/client.ts)
  - [`frontend/lib/api/auth.ts`](../frontend/lib/api/auth.ts)
  - [`frontend/app/login/page.tsx`](../frontend/app/login/page.tsx)
  - [`frontend/app/signup/page.tsx`](../frontend/app/signup/page.tsx)
  - [`frontend/components/layout/TopNavbar.tsx`](../frontend/components/layout/TopNavbar.tsx)
  - [`frontend/components/layout/Header.tsx`](../frontend/components/layout/Header.tsx)
  - [`frontend/components/landing/MercuryNavbar.tsx`](../frontend/components/landing/MercuryNavbar.tsx)
  - [`frontend/app/monitoring/MonitoringCenterContent.tsx`](../frontend/app/monitoring/MonitoringCenterContent.tsx)
  - [`frontend/app/overview/OverviewContent.tsx`](../frontend/app/overview/OverviewContent.tsx)
  - [`frontend/app/settings/page.tsx`](../frontend/app/settings/page.tsx)
  - [`frontend/app/latest-bills/LatestBillsContent.tsx`](../frontend/app/latest-bills/LatestBillsContent.tsx)
  - [`frontend/components/bills/latest/SourceHealthMonitor.tsx`](../frontend/components/bills/latest/SourceHealthMonitor.tsx)
  - [`frontend/components/bills/latest/LatestBillDetailDrawer.tsx`](../frontend/components/bills/latest/LatestBillDetailDrawer.tsx)
  - [`frontend/components/bills/latest/types.ts`](../frontend/components/bills/latest/types.ts)
- **Tests, Scripts & Documentation:**
  - [`tests/test_task_1_20b_d2_monitoring_rbac.py`](../tests/test_task_1_20b_d2_monitoring_rbac.py) *(new)*
  - [`tests/test_monitoring_api.py`](../tests/test_monitoring_api.py)
  - [`tests/test_task_1_19_1_latest_bills_integrity.py`](../tests/test_task_1_19_1_latest_bills_integrity.py)
  - [`tests/test_api_endpoints.py`](../tests/test_api_endpoints.py)
  - [`tests/test_task_8_30_final_validation.py`](../tests/test_task_8_30_final_validation.py)
  - [`tests/test_task_1_20b_a5_security_closure.py`](../tests/test_task_1_20b_a5_security_closure.py)
  - [`scripts/verify_api_contracts_and_baseline.py`](../scripts/verify_api_contracts_and_baseline.py)
  - [`frontend/__tests__/auth/task-1-20b-d2-auth-and-monitoring-rbac.test.tsx`](../frontend/__tests__/auth/task-1-20b-d2-auth-and-monitoring-rbac.test.tsx) *(new)*
  - [`frontend/__tests__/pages/monitoring.test.tsx`](../frontend/__tests__/pages/monitoring.test.tsx)
  - [`frontend/__tests__/pages/task-1-11a-monitoring-and-cross-route-consistency.test.tsx`](../frontend/__tests__/pages/task-1-11a-monitoring-and-cross-route-consistency.test.tsx)
  - [`frontend/__tests__/components/task-1-14b-collab-toolbar.test.tsx`](../frontend/__tests__/components/task-1-14b-collab-toolbar.test.tsx)
  - [`frontend/__tests__/components/task-1-14c-final-header.test.tsx`](../frontend/__tests__/components/task-1-14c-final-header.test.tsx)
  - [`frontend/__tests__/pages/task-1-7a-global-navigation-and-dashboards.test.tsx`](../frontend/__tests__/pages/task-1-7a-global-navigation-and-dashboards.test.tsx)
  - [`frontend/__tests__/pages/task-1-19-bills-directory-redesign.test.tsx`](../frontend/__tests__/pages/task-1-19-bills-directory-redesign.test.tsx)
  - [`frontend/__tests__/pages/overview.test.tsx`](../frontend/__tests__/pages/overview.test.tsx)
  - [`docs/TASK_1_20B_D2_BACKEND_MONITORING_RBAC.md`](TASK_1_20B_D2_BACKEND_MONITORING_RBAC.md) *(this report)*
