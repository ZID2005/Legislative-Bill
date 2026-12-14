# TASK 1.20B-D1 — Live Intake Feed: Admin-Only Navigation & Access Separation

**Milestone:** Task 1.20B-D1 (`LIVE INTAKE FEED: ADMIN-ONLY NAVIGATION & ACCESS SEPARATION`)  
**Status:** **STOPPED AT SECTION 4 MANDATORY BACKEND AUTHORIZATION GATE (SECURITY GAPS DOCUMENTED — ZERO CODE CHANGES APPLIED)**  
**Audit Date:** `2026-12-03`  
**Live Environment Audited:** FastAPI (`http://127.0.0.1:8000`, `ENV=development`, `AUTH_PROVIDER=development`, `LEGISLATIVE_MONITOR_ENABLED=false`) + Next.js (`http://localhost:3000`) + In-Process `ProductionAuthProvider` (`ENV=production`, `AUTH_PROVIDER=production`)

---

## 1. Executive Decision — Section 4 Security Gate Triggered

Per **Section 4 (Direct URL protection)** of `TASK 1.20B-D1`:

> *"Inspect the existing backend endpoint authorization before making changes. If the page or its APIs are not protected by backend authorization, document the security gap and stop before exposing the feature as securely admin-only. Do not silently assume frontend checks provide security. Do not weaken or bypass existing authentication and RBAC."*

A pre-change code inspection and live empirical probe against both the running backend and an isolated in-process `ProductionAuthProvider` confirmed **six concrete security and authentication-plumbing gaps** that prevent Live Intake Feed from being genuinely admin-only through frontend changes alone:

1. **`GAP-D1-01` (CRITICAL):** In [`api/routers/monitoring.py`](../api/routers/monitoring.py), **only `POST /api/v1/monitoring/sync-live`** (line `1699`) enforces `Depends(require_monitoring_admin)`. **All 15 other operational ingestion, quarantine, live-knowledge, run-history, change-event, source-registry, and scheduler endpoints have zero authentication or RBAC dependencies** and return **`HTTP 200 OK` with full operational payloads** to unauthenticated visitors, `VIEWER`, and `MEMBER` callers — **even in `ENV=production` / `AUTH_PROVIDER=production` mode** and even when supplied with a forged/invalid-signature `Authorization: Bearer` header.
2. **`GAP-D1-02` (HIGH):** The public user-facing `GET /api/v1/monitoring/latest-bills` response leaks internal ingestion telemetry (`metrics.quarantined_count: 4`, per-source `documents_quarantined`, `documents_discovered`, `documents_processed`, `failed_count`, `operational_detail`, and `error_summary`) to unauthenticated callers.
3. **`GAP-D1-03` (HIGH):** The frontend HTTP client ([`frontend/lib/api/client.ts`](../frontend/lib/api/client.ts)) **never attaches an `Authorization: Bearer <token>` header**, and [`frontend/app/login/page.tsx`](../frontend/app/login/page.tsx#L44) discards the `token` / `access_token` returned by `POST /api/v1/auth/login`. Across `20` live browser API calls observed in Playwright, `0` carried an `Authorization` header.
4. **`GAP-D1-04` (HIGH):** Two session-trust gaps prevent unspoofable, flicker-free role resolution:
   - [`frontend/components/layout/TopNavbar.tsx`](../frontend/components/layout/TopNavbar.tsx#L856-L872) hydrates `session` immediately from `localStorage.getItem("auth_user")` before `GET /api/v1/auth/me` resolves and silently swallows `getMe()` errors (`.catch(() => {})`). Empirically verified in Playwright: injecting `localStorage["auth_user"] = {"role":"ADMIN"}` keeps the spoofed identity rendered even when `GET /api/v1/auth/me` returns `401 Unauthorized`.
   - Under `DevelopmentAuthProvider` ([`api/auth/provider.py`](../api/auth/provider.py#L875-L899)), unauthenticated calls to `GET /api/v1/auth/me` return **`HTTP 200`** with synthetic `user_id="default_user"`, `role="MEMBER"`, and [`CurrentUserResponse`](../api/routers/auth.py#L73-L86) omits `is_authenticated` / `token_issuer` — preventing the frontend in dev mode from distinguishing an unauthenticated visitor (who must redirect to `/login`) from a signed-in `MEMBER` (who must see Access Denied).
5. **`GAP-D1-05` (MEDIUM):** Route and navigation separation gaps: [`frontend/app/live-discovery/page.tsx`](../frontend/app/live-discovery/page.tsx) currently wraps public `<LatestBillsContent />` (deduplicated from hardcoded mock data in Task 1.20B-B) without auth checks, while [`frontend/app/monitoring/MonitoringCenterContent.tsx`](../frontend/app/monitoring/MonitoringCenterContent.tsx) publicly exposes the operational ingestion dashboard (`/monitoring`, including `Sources`, `Check History`, `Detected Changes`, `Discovery Feed`, `Scheduler`, and `Trigger Safe Poll`) without auth. Ordinary user links to `/live-discovery` also remain in `TopNavbar.tsx` (desktop Legislation dropdown + `LIVE` badge, Account popover, and mobile drawer), `PersonalizedOverview.tsx:175`, `ActivityAndAlerts.tsx:259`, and `lib/onboarding/handoff.ts:321`.
6. **`GAP-D1-06` (COMPATIBILITY):** Hardening the backend monitoring endpoints requires coordinated updates across `5` backend test suites, `1` contract script, `TopNavbar`'s public monitoring pulse poll, and `6` frontend navigation test files.

In strict compliance with **Section 4**, **no application source code, backend RBAC dependencies, frontend navigation files, tests, or production data were modified**, and the feature is **not** falsely represented as securely admin-only. Execution has halted cleanly pending approval to remediate the backend RBAC and frontend Bearer-auth prerequisites first.

---

## 2. Files Modified

- **Application / Backend / Frontend / Test Code Modified:** **None (`0` files modified)** — halted prior to code changes per Section 4 security gate.
- **Audit Deliverable & Evidence Files Created:**
  - [`docs/TASK_1_20B_D1_LIVE_INTAKE_ADMIN_ACCESS.md`](TASK_1_20B_D1_LIVE_INTAKE_ADMIN_ACCESS.md) (this report)
  - `docs/screenshots/task_1_20b_d1/01_audit_legislation_dropdown_dark.png`
  - `docs/screenshots/task_1_20b_d1/02_audit_profile_menu_live_intake.png`
  - `docs/screenshots/task_1_20b_d1/03_audit_legislation_dropdown_light.png`
  - `docs/screenshots/task_1_20b_d1/04_audit_direct_live_discovery_unauth.png`
  - `docs/screenshots/task_1_20b_d1/05_audit_direct_monitoring_unauth.png`
  - `docs/screenshots/task_1_20b_d1/06_audit_mobile_drawer_live_intake.png`

---

## 3. Backend Authorization Verification

### 3.1 Static Code Inspection (`api/app.py`, `api/routers/monitoring.py`, `api/routers/auth.py`, `api/dependencies.py`)

- [`api/app.py`](../api/app.py) mounts `monitoring.router` with **no router-level authentication dependency**.
- Within [`api/routers/monitoring.py`](../api/routers/monitoring.py), only **1 of 17** endpoints declares an auth/RBAC dependency: `POST /api/v1/monitoring/sync-live` (`line 1699`, `Depends(require_monitoring_admin)`).
- Existing admin RBAC helpers already exist in [`api/dependencies.py`](../api/dependencies.py):
  - `require_admin` (`line 123`) — enforces `OWNER` or `ADMIN` via `get_current_user` (allows DEV fallback to `MEMBER`, which still yields `403` for unauthenticated DEV callers).
  - `require_monitoring_admin` (`line 552`) — fail-closed cryptographic Bearer JWT enforcement across both DEV and PROD modes (rejects missing/forged/revoked tokens with `401`, rejects non-`OWNER`/`ADMIN` roles and tenant mismatches with `403`, and records security audit entries).

### 3.2 Empirical Endpoint Authorization Matrix (Live DEV Server & Isolated PROD Auth Mode)

Probed via read-only audit harness against:
- **Live DEV Server:** `http://127.0.0.1:8000` (`ENV=development`, `AUTH_PROVIDER=development`, strictly read-only GET requests; zero production mutations).
- **Isolated Production Mode:** In-process `TestClient(create_app())` with `ENV="production"`, `AUTH_PROVIDER="production"`, `ProductionAuthProvider`, and isolated temporary `AuditLogRepository` (zero writes to production `storage/`).

| Endpoint (`api/routers/monitoring.py` / `auth.py`) | Route Line | Auth Dependency Present | Live DEV (`UNAUTH`) | PROD (`UNAUTH`) | PROD (`VIEWER`) | PROD (`MEMBER`) | PROD (`ADMIN`) | PROD (`OWNER`) | Sensitive Operational Data Exposed to Unauthorized Callers |
|---|---:|---|---|---|---|---|---|---|---|
| `GET /api/v1/auth/me` | `auth.py:272` | `get_current_user` | `200` (`default_user`/`MEMBER`) | `401` | `200` | `200` | `200` | `200` | DEV unauth returns synthetic `MEMBER` without `is_authenticated` flag |
| `GET /api/v1/monitoring/quarantine` | `monitoring.py:1211` | **NONE** | **`200`** (`4` items) | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** Quarantined records (`reason`, `details`, `title`, `source_id`, `source_url`, `occurrences`, `review_status`) |
| `GET /api/v1/monitoring/live-knowledge` | `monitoring.py:988` | **NONE** | **`200`** (`113` items) | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** Ingestion records (`document_hash_sha256`, `document_retrieval_failures`, `identity_matched`, `duplicate_discoveries`, `recognition_confidence`) |
| `GET /api/v1/monitoring/live-knowledge/stats` | `monitoring.py:1079` | **NONE** | **`200`** (`113` recs) | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** Internal firewall check, hash change counts, duplicate discovery counts |
| `GET /api/v1/monitoring/live-knowledge/{record_id}` | `monitoring.py:1118` | **NONE** | **`200`** | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** Single raw ingestion record with full internal provenance & failure counts |
| `GET /api/v1/monitoring/runs` | `monitoring.py:631` | **NONE** | **`200`** (`36` runs) | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** Internal ingestion run history, triggers, error counts |
| `GET /api/v1/monitoring/runs/{run_id}` | `monitoring.py:704` | **NONE** | **`200`** *(by code)* | **`200`** *(by code)* | **`200`** *(by code)* | **`200`** *(by code)* | `200` | `200` | **EXPOSED:** Individual ingestion run error details |
| `GET /api/v1/monitoring/changes` | `monitoring.py:778` | **NONE** | **`200`** (`1,261` events) | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** Raw field-level ingestion change events & diffs |
| `GET /api/v1/monitoring/changes/{event_id}` | `monitoring.py:872` | **NONE** | **`200`** *(by code)* | **`200`** *(by code)* | **`200`** *(by code)* | **`200`** *(by code)* | `200` | `200` | **EXPOSED:** Single raw ingestion diff event |
| `GET /api/v1/monitoring/events` | `monitoring.py:741` | **NONE** | **`200`** | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** Raw monitoring event log |
| `GET /api/v1/monitoring/sources` | `monitoring.py:432` | **NONE** | **`200`** (`12` sources) | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** Internal source adapters, polling config, operational diagnostics |
| `GET /api/v1/monitoring/sources/{source_id}` | `monitoring.py:478` | **NONE** | **`200`** | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** Per-source recent run results, failures, adapter details |
| `GET /api/v1/monitoring/overview` | `monitoring.py:345` | **NONE** | **`200`** | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** System operational overview (currently polled by `TopNavbar.tsx:885` for all users) |
| `GET /api/v1/monitoring/scheduler` | `monitoring.py:561` | **NONE** | **`200`** | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** Internal scheduler thread state & interval configuration |
| `GET /api/v1/monitoring/status` | `monitoring.py:587` | **NONE** | **`200`** | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** Internal monitoring engine status & source error counts |
| `GET /api/v1/monitoring/source-health` | `monitoring.py:1195` | **NONE** | **`200`** | **`200`** | **`200`** | **`200`** | `200` | `200` | **EXPOSED:** Internal `operational_detail`, `documents_quarantined`, `failed_count` (read by public `/latest-bills`) |
| `GET /api/v1/monitoring/latest-bills` | `monitoring.py:1256` | **NONE** *(public feed)* | `200` (`113` bills) | `200` | `200` | `200` | `200` | `200` | **PARTIAL LEAK (`GAP-D1-02`):** Intentionally public for `/latest-bills`, but embeds `metrics.quarantined_count: 4` & `source_health.sources[*].documents_quarantined` / `operational_detail` |
| `POST /api/v1/monitoring/check` | `monitoring.py:955` | **NONE** *(A5 `live_fetch=False` pin)* | `200` *(A5 verified)* | `200` *(A5 verified)* | `200` *(A5 verified)* | `200` *(A5 verified)* | `200` | `200` | **STATE-MUTATING SELF-CHECK:** Pinned `live_fetch=False` in Task 1.20B-A5 (`SEC-A2-V4`), still writes `MonitoringRun` unauthenticated (not invoked against live server during this audit) |
| `POST /api/v1/monitoring/sync-live` | `monitoring.py:1697` | **`require_monitoring_admin`** | **`401`** | **`401`** | **`403`** | **`403`** | `200` *(not run on live)* | `200` *(not run on live)* | **PROPERLY PROTECTED** (fail-closed JWT + `OWNER`/`ADMIN` + audit logging) |

> **Additional Proof of Missing Auth Dependency:** During the live DEV probe, tokens signed with a mismatched secret returned `401 INVALID_TOKEN_SIGNATURE` on `GET /api/v1/auth/me`, yet **every single one of the 15 unprotected monitoring endpoints still returned `200 OK` even with that invalid-signature `Authorization: Bearer` header**, proving those routes bypass authentication completely.

---

## 4. Detailed Register of Discovered Security & Architecture Gaps

| Gap ID | Severity | Location | Finding & Impact |
|---|---|---|---|
| **`GAP-D1-01`** | **CRITICAL** | [`api/routers/monitoring.py`](../api/routers/monitoring.py) lines `345, 432, 478, 561, 587, 631, 704, 741, 778, 872, 955, 988, 1079, 1118, 1195, 1211` | Internal Live Intake Feed & Monitoring APIs (`/quarantine`, `/live-knowledge*`, `/runs*`, `/changes*`, `/events`, `/sources*`, `/scheduler`, `/status`, `/overview`, `/source-health`, `POST /check`) have no authentication or `ADMIN`/`OWNER` RBAC. Any unauthenticated user or non-admin (`VIEWER`, `MEMBER`, Investor, Business Owner, Analyst, General Public) can fetch quarantined records, ingestion SHA-256 hashes, duplicate-detection counts, run histories, and source failure diagnostics directly over HTTP in both DEV and PROD modes. |
| **`GAP-D1-02`** | **HIGH** | [`api/routers/monitoring.py`](../api/routers/monitoring.py#L1256-L1325) (`get_latest_bills`) & `_build_source_health_summary` (`line 204`) | Public `GET /api/v1/monitoring/latest-bills` returns `metrics.quarantined_count: 4` and embeds raw `source_health.sources[*]` fields (`documents_quarantined`, `documents_discovered`, `documents_processed`, `failed_count`, `operational_detail`, `error_summary`) in unauthenticated JSON payloads even though the React UI hides them from non-admin users. |
| **`GAP-D1-03`** | **HIGH** | [`frontend/lib/api/client.ts`](../frontend/lib/api/client.ts#L20-L32) & [`frontend/app/login/page.tsx`](../frontend/app/login/page.tsx#L40-L49) | `apiClient` never attaches `Authorization: Bearer <token>` on outgoing requests, and `LoginPage.handleLogin()` ignores `resp.token` / `resp.access_token` returned by `POST /api/v1/auth/login`. Consequently, browser users who sign in as `ADMIN` or `OWNER` cannot authenticate to `GET /api/v1/auth/me` or any backend-protected admin endpoint. (Already noted as a deferred dependency in `TASK_1_20B_A5_FINAL_SECURITY_CLOSURE_REVIEW.md` Section 4.) |
| **`GAP-D1-04`** | **HIGH** | [`frontend/components/layout/TopNavbar.tsx`](../frontend/components/layout/TopNavbar.tsx#L852-L876) & [`api/auth/provider.py`](../api/auth/provider.py#L875-L899) / [`api/routers/auth.py`](../api/routers/auth.py#L73-L86) | (a) `TopNavbar` pre-hydrates `session` from `localStorage.getItem("auth_user")` before `authApi.getMe()` resolves and swallows errors in `.catch(() => {})`; Playwright confirmed spoofed `localStorage["auth_user"] = {"role":"ADMIN"}` persists even after a `401` from `/api/v1/auth/me`. (b) Under `DevelopmentAuthProvider`, unauthenticated calls to `GET /api/v1/auth/me` return `200 OK` (`default_user`, `role: "MEMBER"`) with no `is_authenticated` or `token_issuer` field in `CurrentUserResponse`, making unauthenticated visitors indistinguishable from signed-in `MEMBER` users in dev mode. |
| **`GAP-D1-05`** | **MEDIUM** | [`frontend/app/live-discovery/page.tsx`](../frontend/app/live-discovery/page.tsx), [`frontend/app/monitoring/MonitoringCenterContent.tsx`](../frontend/app/monitoring/MonitoringCenterContent.tsx), [`TopNavbar.tsx`](../frontend/components/layout/TopNavbar.tsx#L201-L206), [`TopNavbar.tsx`](../frontend/components/layout/TopNavbar.tsx#L710), [`PersonalizedOverview.tsx`](../frontend/components/workspace/PersonalizedOverview.tsx#L175), [`ActivityAndAlerts.tsx`](../frontend/components/workspace/ActivityAndAlerts.tsx#L259), [`handoff.ts`](../frontend/lib/onboarding/handoff.ts#L321) | (a) `Live Intake Feed` + `LIVE` badge currently appear in the user-facing `Legislation` dropdown, secondary Account popover, and mobile drawer, and workspace/onboarding cards still link ordinary users to `/live-discovery`. (b) `/live-discovery` currently renders `<LatestBillsContent />` (public page from Task 1.20B-B) without auth protection, while `/monitoring` renders the operational monitoring & ingestion dashboard publicly without auth protection. |
| **`GAP-D1-06`** | **COMPATIBILITY** | `tests/test_task_1_19_1_latest_bills_integrity.py:669`, `tests/test_task_8_30_final_validation.py:182,294,297,531`, `tests/test_monitoring_api.py`, `tests/test_api_endpoints.py:329-339`, `tests/test_task_1_20b_a5_security_closure.py:455-471`, `scripts/verify_api_contracts_and_baseline.py:228`, plus 6 frontend nav tests (`task-1-7a`, `task-1-14b`, `task-1-14c`, `task-1-19`, `task-8-25`, `task-1-20b-b`) | Existing backend test suites intentionally call `/quarantine`, `/live-knowledge`, `/runs`, `/changes`, `/events`, `/sources`, `/status`, `/overview`, and `POST /check` without admin JWTs, and `TopNavbar.tsx:885` polls `GET /api/v1/monitoring/overview` for all visitors. Securing these endpoints requires explicit policy sign-off and coordinated updates to those tests and callers. |

---

## 5. Navigation Inventory & Role-Based Access Behavior (Current vs. Required Target)

### 5.1 Current Unhardened Navigation References to Live Intake Feed
1. [`frontend/components/layout/TopNavbar.tsx`](../frontend/components/layout/TopNavbar.tsx#L201-L206): `NAV_GROUPS["legislation"]` includes `"Live Intake Feed"` (`/live-discovery`) with `badge: "LIVE"` — visible to all visitors on desktop and mobile.
2. [`frontend/components/layout/TopNavbar.tsx`](../frontend/components/layout/TopNavbar.tsx#L710): `PROFILE_MENU_ITEMS` unconditionally lists `{ href: "/live-discovery", label: "Live Intake Feed", icon: "feed" }` for all users.
3. [`frontend/components/workspace/PersonalizedOverview.tsx`](../frontend/components/workspace/PersonalizedOverview.tsx#L175), [`frontend/components/workspace/ActivityAndAlerts.tsx`](../frontend/components/workspace/ActivityAndAlerts.tsx#L259), and [`frontend/lib/onboarding/handoff.ts`](../frontend/lib/onboarding/handoff.ts#L321): ordinary user links point to `/live-discovery` instead of `/latest-bills`.
4. [`frontend/components/ui/CommandPalette.tsx`](../frontend/components/ui/CommandPalette.tsx): does **not** list `/live-discovery`, though it lists `Open Legislative Monitoring Center` (`/monitoring`) for all users.

### 5.2 Role-Based Access Matrix — Observed Current Behavior vs. Required Target

| Role / State | Required Nav Visibility | Current Observed Nav | Required `/live-discovery` Direct Access | Current Observed `/live-discovery` | Required Operational APIs (`/quarantine`, `/live-knowledge*`, `/runs*`, `/changes*`) | Current Observed APIs (PROD Mode) |
|---|---|---|---|---|---|---|
| **1. Unauthenticated Visitor** | Hidden | **EXPOSED** (Legislation + Profile + Mobile) | Redirect to `/login` | **EXPOSED** (`200`, no redirect) | `401 Unauthorized` | **`200 OK` (LEAKED)** |
| **2. Investor** (`MEMBER`/`VIEWER` + persona) | Hidden | **EXPOSED** | Access Denied | **EXPOSED** | `403 Forbidden` | **`200 OK` (LEAKED)** |
| **3. Business Owner** (`MEMBER`/`VIEWER` + persona) | Hidden | **EXPOSED** | Access Denied | **EXPOSED** | `403 Forbidden` | **`200 OK` (LEAKED)** |
| **4. Analyst / Researcher** (`MEMBER`/`VIEWER` + persona) | Hidden by default | **EXPOSED** | Access Denied | **EXPOSED** | `403 Forbidden` | **`200 OK` (LEAKED)** |
| **5. General Public** (`VIEWER`/unauth + persona) | Hidden | **EXPOSED** | Access Denied / Login Redirect | **EXPOSED** | `401` / `403` | **`200 OK` (LEAKED)** |
| **6. ADMIN** (backend-verified) | Visible in Admin Nav | Visible in user nav; browser cannot send JWT (`GAP-D1-03`) | Allowed (full operational intake view) | Renders public `/latest-bills` wrapper (`GAP-D1-05`) | `200 OK` (with verified JWT) | `200 OK` (unauthenticated — no RBAC) |
| **7. OWNER** (backend-verified) | Visible in Admin Nav | Visible in user nav; browser cannot send JWT (`GAP-D1-03`) | Allowed (full operational intake view) | Renders public `/latest-bills` wrapper (`GAP-D1-05`) | `200 OK` (with verified JWT) | `200 OK` (unauthenticated — no RBAC) |

---

## 6. Playwright Screenshots & Live Audit Results

Executed a read-only Playwright Chromium audit against the running Next.js (`http://localhost:3000`) and FastAPI (`http://127.0.0.1:8000`) servers prior to any code edits:

| Check | Live Playwright Observation | Screenshot Evidence |
|---|---|---|
| Desktop Legislation Dropdown (Dark Mercury) | Displays `Live Intake Feed` with green `LIVE` badge to non-admin visitor (`7 views`) | [`01_audit_legislation_dropdown_dark.png`](screenshots/task_1_20b_d1/01_audit_legislation_dropdown_dark.png) |
| Desktop Account / Secondary Menu (`MEMBER`) | Displays `Live Intake Feed` unconditionally inside user popover (`MEMBER · default_tenant`) | [`02_audit_profile_menu_live_intake.png`](screenshots/task_1_20b_d1/02_audit_profile_menu_live_intake.png) |
| Desktop Legislation Dropdown (Light Theme) | Displays `Live Intake Feed` with `LIVE` badge in Light mode | [`03_audit_legislation_dropdown_light.png`](screenshots/task_1_20b_d1/03_audit_legislation_dropdown_light.png) |
| Direct URL `/live-discovery` (Unauthenticated) | `redirectedToLogin: false`, `showsAccessDenied: false`; renders `"Latest Legislative Developments"` directly | [`04_audit_direct_live_discovery_unauth.png`](screenshots/task_1_20b_d1/04_audit_direct_live_discovery_unauth.png) |
| Direct URL `/monitoring` (Unauthenticated) | `redirectedToLogin: false`; exposes full `"Legislative Monitoring & Discovery Center"` (`12` sources, `36` runs, `1,261` changes, `Trigger Safe Poll`) | [`05_audit_direct_monitoring_unauth.png`](screenshots/task_1_20b_d1/05_audit_direct_monitoring_unauth.png) |
| Mobile Navigation Drawer (`390×844`) | Displays `Live Intake Feed` + `LIVE` badge under `LEGISLATION` for `MEMBER · default_tenant` | [`06_audit_mobile_drawer_live_intake.png`](screenshots/task_1_20b_d1/06_audit_mobile_drawer_live_intake.png) |
| Browser `fetch()` to Quarantine & Live Knowledge (Unauth) | `GET /api/v1/monitoring/quarantine` -> `200` (`4` records, e.g. `Industrial Relations (Central) Rules, 2026`, `NON_BILL_SUBORDINATE_RULES`); `GET /api/v1/monitoring/live-knowledge` -> `200` (`113` records, exposes `document_hash_sha256` & `duplicate_discoveries`); `GET /api/v1/monitoring/live-knowledge/stats` -> `200` | Verified in browser console telemetry |
| Frontend `Authorization` Header Usage | `anyClientRequestSentAuthHeader: false` across all `20` observed `/api/v1/*` requests | Verified via Playwright request interceptor |
| `localStorage["auth_user"]` Spoofing on `401 /auth/me` | `topNavbarHydratesSpoofedLocalStorageOn401: true` — spoofed `"Spoofed Admin"` remained hydrated in `TopNavbar` after `/api/v1/auth/me` returned `401` | Verified via Playwright route mock |

---

## 7. Automated Test Results & Baseline / Route / API Preservation

Because execution halted at the **Section 4 Backend Authorization Gate** before making any code edits:
- **Zero existing routes or APIs were modified or removed:** `/live-discovery`, `/latest-bills`, `/bills`, `/monitoring`, and all `/api/v1/monitoring/*` and `/api/v1/auth/*` endpoints remain completely intact.
- **No production synchronization was executed.**
- **All frozen analytical baseline and storage invariants verified unchanged bit-for-bit:**

| Artifact / Invariant | Verified Value | Status |
|---|---|---|
| [`docs/production_baseline.json`](production_baseline.json) SHA-256 | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | **EXACT MATCH (UNCHANGED)** |
| [`data/local_dev.sqlite`](../data/local_dev.sqlite) SHA-256 | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` | **EXACT MATCH (UNCHANGED)** |
| Central Quantitative Predictions | `4,700` | **UNCHANGED** |
| State Stock Predictions (`data/state_predictions`) | `0` (directory absent) | **UNCHANGED** |
| Live Knowledge Records (`KNOWLEDGE_ONLY`) | `113 / 113` | **UNCHANGED** |
| `storage/monitoring/source_registry_state.json` SHA-256 | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | **EXACT MATCH (UNCHANGED)** |

*(Full 7-role post-implementation Playwright and automated Vitest/pytest regression tests are deferred until the prerequisite backend RBAC and frontend auth-token gaps below are approved and resolved.)*

---

## 8. Recommended Remediation Plan (Awaiting Approval)

To make **Live Intake Feed** genuinely, verifiably **ADMIN/OWNER-only** end-to-end (satisfying Sections 1–8 without relying on frontend-only checks), we recommend approving a coordinated two-phase implementation:

### Phase A — Backend RBAC & Frontend Auth-Token Prerequisite (`1.20B-D0` or Approved Scope Expansion of `1.20B-D1`)
1. **Backend Endpoint Protection (`api/routers/monitoring.py`):**
   - Protect internal ingestion, quarantine, and operational endpoints with `Depends(require_monitoring_admin)` (fail-closed signed Bearer JWT + `ADMIN`/`OWNER` role, consistent with `POST /api/v1/monitoring/sync-live`):
     - `GET /api/v1/monitoring/quarantine`
     - `GET /api/v1/monitoring/live-knowledge`, `/live-knowledge/stats`, `/live-knowledge/{record_id}`
     - `GET /api/v1/monitoring/runs`, `/runs/{run_id}`
     - `GET /api/v1/monitoring/changes`, `/changes/{event_id}`, `/events`
     - `GET /api/v1/monitoring/sources`, `/sources/{source_id}`
     - `GET /api/v1/monitoring/scheduler`, `/status`
   - Sanitize public `GET /api/v1/monitoring/latest-bills` and `/source-health` so unauthenticated/non-admin callers receive plain-language verification summaries only (omitting `quarantined_count`, `documents_quarantined`, `failed_count`, and internal `operational_detail` / `error_summary`).
   - Decide policy for `GET /api/v1/monitoring/overview` (either keep minimal public health counts for `TopNavbar`'s pulse pill, or hide the pulse pill for non-admins and gate `/overview` behind `require_monitoring_admin`) and `POST /api/v1/monitoring/check` (promote `SEC-A2-V4` from A5 to `require_monitoring_admin`).
2. **Frontend Bearer JWT Plumbing & Anti-Spoofing (`frontend/lib/api/client.ts`, `frontend/app/login/page.tsx`, `frontend/lib/api/auth.ts`):**
   - Persist the backend-issued session token on login (e.g., `sessionStorage` or `HttpOnly` cookie — never trusting any client-stored role object) and attach `Authorization: Bearer <token>` in `apiClient`.
   - Never derive roles from `localStorage["auth_user"]`; always resolve authoritative role from `GET /api/v1/auth/me`, clearing auth state cleanly on `401` / logout.
   - Add an explicit `is_authenticated` / `auth_provider` indicator (or disable unauthenticated `default_user` fallback when verifying admin routes) so unauthenticated visitors in DEV mode cleanly redirect to `/login` while authenticated `MEMBER`/`VIEWER` users receive the **Access Denied** screen.
3. **Coordinated Test Updates:**
   - Update coupled legacy backend tests (`test_task_1_19_1_latest_bills_integrity.py`, `test_task_8_30_final_validation.py`, `test_monitoring_api.py`, `test_api_endpoints.py`, `test_task_1_20b_a5_security_closure.py`) to authenticate admin monitoring assertions with verified `ADMIN`/`OWNER` JWTs, and add negative `401`/`403` tests for Unauthenticated / `VIEWER` / `MEMBER`.

### Phase B — `TASK 1.20B-D1` Frontend Navigation & Direct URL Access Separation
1. Remove `"Live Intake Feed"` and its `LIVE` badge from `TopNavbar` (`NAV_GROUPS["legislation"]`, standard `PROFILE_MENU_ITEMS`, mobile drawer) and redirect ordinary user links in `PersonalizedOverview.tsx`, `ActivityAndAlerts.tsx`, and `handoff.ts` to `/latest-bills`.
2. Add a flicker-free, backend-verified `ADMIN`/`OWNER`-only `"Live Intake Feed"` entry in authenticated administrative navigation (never visible during auth loading or for non-admin roles, with zero administrative terminology exposed to ordinary users).
3. Protect `/live-discovery` (and `/monitoring` if desired) with direct-URL auth gating:
   - Loading state while `GET /api/v1/auth/me` resolves (zero operational flash).
   - Unauthenticated -> redirect to `/login?next=/live-discovery`.
   - Authenticated non-admin (`MEMBER`, `VIEWER`, or any persona) -> Mercury **Access Denied** view with return CTA to `/latest-bills` and zero operational API calls fired.
   - Verified `ADMIN` / `OWNER` -> authentic, real-API-backed Live Intake Feed operational interface preserving ingestion monitoring, source discovery, verification status, duplicate detection, quarantine queue, and processing history (reusing existing monitoring components without creating a second ingestion dashboard).
4. Execute full 7-role live Playwright verification (`Unauthenticated`, `Investor`, `Business Owner`, `Analyst / Researcher`, `General Public`, `ADMIN`, `OWNER`) across desktop/mobile, dark/light themes, auth loading states, and add automated Vitest + pytest regression coverage.
