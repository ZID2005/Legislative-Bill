# TASK 1.20B-A2 — PRIVILEGED API SECURITY HARDENING & AUDIT INTEGRITY REMEDIATION

**Status:** COMPLETE (Awaiting Approval)  
**Scope:** SEC-V1, SEC-V2, and SEC-V3 on `POST /api/v1/monitoring/sync-live` and shared authentication/audit paths  
**Verification Date:** 2026-12-01  

> [!IMPORTANT]
> Strictly bounded to remediating `SEC-V1`, `SEC-V2`, and `SEC-V3`. Zero live production synchronizations were executed, the frozen quantitative baseline remains unchanged, production storage and SQLite artifacts were not mutated, Task 1.20B-B was not started, and unrelated findings remain untouched.

---

## 1. Root Cause of SEC-V1 — Forged JWT Authentication & Unverified Issuer Bypass

In the prior implementation identified in [Task 1.20B-A-V](file:///d:/Legislative-bill/docs/TASK_1_20B_A_V_INDEPENDENT_VERIFICATION.md):

1. `require_monitoring_admin` in [dependencies.py](file:///d:/Legislative-bill/api/dependencies.py) decoded the JWT payload segment *before* cryptographic verification and executed HMAC-SHA256 verification conditionally (`if claims.get("iss") == "legis_saas_auth_engine":`). Any forged 3-segment token asserting a different `iss` skipped the signature check completely.
2. Both `DevelopmentAuthProvider.authenticate()` and `ProductionAuthProvider.authenticate()` in [provider.py](file:///d:/Legislative-bill/api/auth/provider.py) decoded 3-segment JWT payloads directly via `base64.urlsafe_b64decode` without validating the JWT header (`alg`, `typ`) or verifying the HMAC-SHA256 cryptographic signature (`parts[2]`).
3. Neither path validated `nbf`, `iat`, strict canonical base64url structure, or trusted issuer/algorithm constraints consistently prior to trusting `role`/`tenant_id` claims.
4. `config/settings.py` did not explicitly declare `AUTH_PROVIDER`, `JWT_SECRET_KEY`, `JWT_ALGORITHM`, `JWT_ISSUER`, or `JWT_AUDIENCE`, forcing runtime lookups onto `getattr(settings, ...)` fallbacks.

---

## 2. Root Cause of SEC-V2 — Plaintext Structured-Token & Opaque Fallback Bypass

In [provider.py](file:///d:/Legislative-bill/api/auth/provider.py):

1. `ProductionAuthProvider.authenticate()` accepted colon-delimited plaintext strings (`if ":" in token:`) and constructed `CurrentUser(user_id, tenant_id, roles, token_issuer="structured_token")` directly from untrusted plaintext segments (e.g., `Authorization: Bearer attacker:org_a:ADMIN`).
2. `ProductionAuthProvider.authenticate()` also fell back to creating synthetic `MEMBER` identities from arbitrary opaque strings (`token_issuer="bearer_hash"`).
3. `DevelopmentAuthProvider.authenticate()` similarly accepted colon-delimited `dev_token` strings, and `require_monitoring_admin` only explicitly rejected `token_issuer == "development_provider"` while permitting `structured_token` and `dev_token`.
4. Additionally, `api/routers/auth.py` (`login`) could auto-provision an unknown `"OWNER"` user when `"admin"` appeared in `email` and skipped password verification if `req.password` was omitted alongside an existing `user.password_hash`.

---

## 3. Root Cause of SEC-V3 — Broken Audit Schema Import & Silent Exception Swallowing

In `trigger_live_sync` inside [monitoring.py](file:///d:/Legislative-bill/api/routers/monitoring.py):

1. The handler attempted `from schemas.saas import AuditEventType, AuditLogEntry` — neither module nor symbol exists (`ModuleNotFoundError`), rather than importing the canonical [AuditLogEntry](file:///d:/Legislative-bill/schemas/audit_log.py#L70-L155) and [AuditLogRepository](file:///d:/Legislative-bill/storage/audit_log_repository.py#L37-L126).
2. The `ModuleNotFoundError` was silently swallowed inside `except Exception: pass`, allowing privileged `POST /api/v1/monitoring/sync-live` executions to return HTTP `200 OK` without persisting any audit record.
3. Rejected privileged requests (`401`/`403`) in `require_monitoring_admin` emitted no structured security audit record, and `LoggingMiddleware` did not expose resolved `request_id` on `request.state` for downstream correlation.
4. Minor bug uncovered during Task 1.20B-A2 testing and fixed: `AuditLogEntry.validate()` substring redaction initially redacted an `"authorization_outcome"` metadata field (matched `"authorization"`), and `trigger_live_sync` initially compared against `"COMPLETED"` instead of `RunStatus.SUCCESS` (`"SUCCESS"` / `"PARTIAL_SUCCESS"`). Both were corrected (`"authz_outcome"` metadata field + `RunStatus` status mapping) without weakening redaction rules.

---

## 4. Files Modified / Created

Only Task 1.20B-A2 remediation, test, and evidence files were modified or created during this task:

| File | Scope / Summary | Link |
|---|---|---|
| `config/settings.py` | Added explicit `AUTH_PROVIDER`, `JWT_SECRET_KEY`, `JWT_ALGORITHM`, `JWT_ISSUER`, `JWT_AUDIENCE` | [settings.py](file:///d:/Legislative-bill/config/settings.py#L510-L517) |
| `api/auth/provider.py` | Implemented `extract_bearer_token`, fail-closed `verify_jwt_token`, `is_strict_development_mode`; removed `structured_token`, `dev_token`, `bearer_hash`, and unverified JWT decoding | [provider.py](file:///d:/Legislative-bill/api/auth/provider.py#L1-L746) |
| `api/dependencies.py` | Replaced conditional JWT check with fail-closed `require_monitoring_admin` + `401`/`403` security audit logging + `resolve_privileged_audit_repo` | [dependencies.py](file:///d:/Legislative-bill/api/dependencies.py#L451-L643) |
| `api/routers/monitoring.py` | Repaired `trigger_live_sync` canonical `AuditLogEntry` persistence, correlation IDs, retry-deduplicated audit ID, and explicit `500 AUDIT_PERSISTENCE_FAILED` error handling | [monitoring.py](file:///d:/Legislative-bill/api/routers/monitoring.py#L1447-L1572) |
| `api/routers/auth.py` | Gated dev auto-provisioning strictly to `is_strict_development_mode()` (`MEMBER` only, removed email-based `OWNER` escalation) and enforced password validation | [auth.py](file:///d:/Legislative-bill/api/routers/auth.py#L94-L199) |
| `api/middleware/logging_middleware.py` | Stored `request.state.request_id = request_id` for exact request-to-audit correlation | [logging_middleware.py](file:///d:/Legislative-bill/api/middleware/logging_middleware.py#L41-L43) |
| `schemas/audit_log.py` | Expanded `SENSITIVE_KEYS` and recursive `_sanitize_value` scrubbing of `Bearer ` prefixes and `eyJ...` JWT strings | [audit_log.py](file:///d:/Legislative-bill/schemas/audit_log.py#L27-L66) |
| `storage/audit_log_repository.py` | Added `_validate_safe_tenant_id` path-traversal guard in `_tenant_audit_dir` and `list_entries` | [audit_log_repository.py](file:///d:/Legislative-bill/storage/audit_log_repository.py#L44-L54) |
| `tests/test_saas_auth_lifecycle.py` | Aligned `create_session_token(..., secret_key="test_secret_prod_key")` with `ProductionAuthProvider` test fixture secret | [test_saas_auth_lifecycle.py](file:///d:/Legislative-bill/tests/test_saas_auth_lifecycle.py#L106-L113) |
| `tests/test_task_1_20b_a2_api_security.py` | Created dedicated isolated `SEC-V1` / `SEC-V2` / `SEC-V3` / Section 6 regression and negative test suite | [test_task_1_20b_a2_api_security.py](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py) |
| `docs/TASK_1_20B_A2_PRIVILEGED_API_SECURITY_REMEDIATION.md` | This completion evidence report | [TASK_1_20B_A2_PRIVILEGED_API_SECURITY_REMEDIATION.md](file:///d:/Legislative-bill/docs/TASK_1_20B_A2_PRIVILEGED_API_SECURITY_REMEDIATION.md) |

---

## 5. Authentication Architecture After Remediation

```
Incoming HTTP Request
  │
  ▼  LoggingMiddleware (sets request.state.request_id & X-Request-ID header)
  │
  ├──► Public / Standard Authenticated Endpoints (Depends(get_current_user))
  │      ├── Missing/invalid/unknown ENV or AUTH_PROVIDER ─► ProductionAuthProvider (fail-closed)
  │      ├── Any Authorization header present ────────────► extract_bearer_token() -> verify_jwt_token()
  │      │     (rejects colon tokens, whitespace/mixed tokens, non-Bearer schemes, unverified/forged JWTs)
  │      └── No Authorization header:
  │            ├── Strict DEV (ENV=="development" & AUTH_PROVIDER=="development") ─► MEMBER only (never ADMIN/OWNER)
  │            └── PROD / missing / invalid config ───────────────────────────────► 401 AUTH_REQUIRED
  │
  └──► Privileged Live Sync Endpoint (POST /api/v1/monitoring/sync-live)
         └── Depends(require_monitoring_admin)  [identical strictness in DEV, PROD, missing & invalid config]
               1. Validate AUTH_PROVIDER in VALID_AUTH_PROVIDERS -> else 401 AUTH_MISCONFIGURED + _unauthenticated_security audit
               2. extract_bearer_token(Authorization)            -> rejects plaintext ':', mixed, Basic, empty -> 401 + security audit
               3. verify_jwt_token() / ProductionAuthProvider    -> validates alg in {HS256} (never alg=none),
                  HMAC-SHA256 signature BEFORE payload decode, iss, aud, exp, nbf, sub, tenant_id, role, revocation -> else 401 + security audit
               4. X-Tenant-ID mismatch vs verified tenant_id     -> 403 TENANT_ISOLATION_VIOLATION + verified tenant audit
               5. Role not in {OWNER, ADMIN}                     -> 403 INSUFFICIENT_PERMISSIONS + verified tenant audit
               6. Authorized execution -> MonitoringRunner.run_once(...) -> canonical AuditLogEntry persisted via AuditLogRepository
                  (failure to persist mandatory audit record -> logs error & raises HTTP 500 AUDIT_PERSISTENCE_FAILED, never 200 OK)
```

### Codebase Security Scan Verification (Post-Remediation)

- **Unverified JWT payload decoding scan:** `urlsafe_b64decode` in application code appears exclusively in [`api/auth/provider.py:65`](file:///d:/Legislative-bill/api/auth/provider.py#L65) (`_decode_b64url_json`), invoked on payload segments **only after** `verify_jwt_token` computes and verifies the constant-time `HMAC-SHA256` signature (`hmac.compare_digest`).
- **Plaintext role/colon-token scan:** Zero occurrences of `structured_token`, `dev_token`, `bearer_hash`, or `X-User-Role` / `X-Role` anywhere in application code; `":" in token` appears solely as rejection conditions at [`api/auth/provider.py:198`](file:///d:/Legislative-bill/api/auth/provider.py#L198) and [`api/auth/provider.py:232`](file:///d:/Legislative-bill/api/auth/provider.py#L232).
- **Development fallback scan:** `DevelopmentAuthProvider` is instantiated only when `ENV == "development"` and `AUTH_PROVIDER == "development"`, always verifies any supplied `Authorization` header via `verify_jwt_token`, and is unconditionally rejected by `require_monitoring_admin`.
- **Silent audit exception swallowing scan:** AST inspection of `api/routers/monitoring.py`, `api/dependencies.py`, `api/routers/auth.py`, `storage/audit_log_repository.py`, and `schemas/audit_log.py` confirmed zero references to `schemas.saas` and `[]` (zero) silent `except ...: pass` blocks.

---

## 6. JWT Verification Tests (`SEC-V1`)

Executed via `pytest tests/test_task_1_20b_a2_api_security.py -v` across both `development` and `production` configurations (`test_sec_v1_jwt_verification_matrix_dev_and_prod[development-development]` and `[production-production]`):

| # | Test Scenario | DEV Status | PROD Status | Sync Invoked |
|---|---|---|---|---|
| 1 | Correctly signed valid `ADMIN` token | `200 OK` | `200 OK` | Yes (`1`) |
| 2 | Forged 3-part JWT claiming external issuer (`https://attacker.idp.example/`) | `401 Unauthorized` | `401 Unauthorized` | No (`0`) |
| 3 | Forged 3-part JWT claiming `ADMIN` under canonical issuer | `401 Unauthorized` | `401 Unauthorized` | No (`0`) |
| 4 | Unsigned JWT (`alg=none` empty signature and `alg=None` fake signature) | `401 Unauthorized` | `401 Unauthorized` | No (`0`) |
| 5 | Tampered signature & valid `MEMBER` signature transplanted onto `ADMIN` payload | `401 Unauthorized` | `401 Unauthorized` | No (`0`) |
| 6 | Unsupported algorithms (`HS512`, `RS256`) and PEM key-confusion under `HS256` | `401 Unauthorized` | `401 Unauthorized` | No (`0`) |
| 7 | Expired token (`exp < now`) & premature `nbf` token (`nbf > now`) | `401 Unauthorized` | `401 Unauthorized` | No (`0`) |
| 8 | Revoked `ADMIN` token (`revoke_token(...)`) | `401 Unauthorized` | `401 Unauthorized` | No (`0`) |
| 9 | Wrong audience (`aud="other-service"`) & missing `aud` when `JWT_AUDIENCE` configured | `401 Unauthorized` | `401 Unauthorized` | No (`0`) |
| 10 | Unknown issuer (`evil_external_issuer`) even when signed with server secret | `401 Unauthorized` | `401 Unauthorized` | No (`0`) |
| 11 | Malformed tokens (1, 2, 4 parts, non-base64url chars, non-object header, `"invalid_token"`) | `401 Unauthorized` | `401 Unauthorized` | No (`0`) |
| 12 | Missing/invalid required claims (`sub`, `tenant_id`, `exp`, `role`/`roles`, `"SUPERUSER"`) | `401 Unauthorized` | `401 Unauthorized` | No (`0`) |

---

## 7. Plaintext-Token Rejection Evidence (`SEC-V2`)

Executed via `test_sec_v2_plaintext_tokens_rejected_across_all_config_modes` and `test_sec_v2_production_auth_provider_direct_no_structured_or_hash_fallback`:

| Configuration Mode | Tested Bypass Payloads | Result | Sync Invoked |
|---|---|---|---|
| **DEV** (`ENV="development"`, `AUTH_PROVIDER="development"`) | `Bearer attacker:org_a:ADMIN`, `Bearer attacker:org_a:OWNER`, `Bearer admin:org_a`, `Bearer opaque_arbitrary_bearer_token`, raw `X-Tenant-ID`/`X-User-ID` headers, missing headers | All `401 Unauthorized` | `0` |
| **PROD** (`ENV="production"`, `AUTH_PROVIDER="production"`) | Same plaintext, opaque, raw-header, and unauthenticated matrix | All `401 Unauthorized` | `0` |
| **Missing config** (`ENV=""`, `AUTH_PROVIDER=""`, `JWT_SECRET_KEY=""`, `JWT_ISSUER=""`) | Same matrix + valid-syntax tokens | All `401 Unauthorized` | `0` |
| **Invalid config** (`ENV="staging_unknown"`, `AUTH_PROVIDER="legacy_plaintext"`, `JWT_ALGORITHM="none"`) | Same matrix + valid-syntax tokens | All `401 Unauthorized` | `0` |
| **Mixed JWT / plaintext headers** | `Bearer <valid_jwt> attacker:org_a:ADMIN`, `Bearer attacker:org_a:ADMIN <valid_jwt>`, `Bearer <valid_jwt>:attacker:org_a:ADMIN`, `Bearer attacker:org_a:ADMIN,<valid_jwt>`, `Basic attacker:org_a:ADMIN`, bare `attacker:org_a:ADMIN` | All `401 Unauthorized` (in all 4 config modes above) | `0` |

Cross-route regression (`test_related_auth_and_admin_routes_reject_forged_and_plaintext_tokens`) further confirmed `/api/v1/auth/me`, `/api/v1/audit/logs`, and `/api/v1/account/invite` reject `Bearer attacker:org_a:ADMIN`, foreign-issuer forged JWTs, and `alg=none` unsigned JWTs with `401` in both `DEV` and `PROD` modes, and `/api/v1/auth/login` in `PROD` rejects unknown account auto-provisioning and missing passwords (`401`).

---

## 8. API Role & Tenant-Isolation Results (`POST /api/v1/monitoring/sync-live`)

Verified via `test_section6_privileged_sync_live_access_matrix`:

| Request Class | Expected | Observed HTTP Status | Side Effects |
|---|---|---|---|
| Missing credentials | `401` | `401` (`AUTH_REQUIRED`) | Zero syncs / zero state mutation |
| Forged JWT | `401` | `401` (`INVALID_TOKEN_SIGNATURE`) | Zero syncs / zero state mutation |
| Unsigned JWT | `401` | `401` (`UNSUPPORTED_ALGORITHM`) | Zero syncs / zero state mutation |
| Expired JWT | `401` | `401` (`TOKEN_EXPIRED`) | Zero syncs / zero state mutation |
| Plaintext structured token (`attacker:org_a:ADMIN`) | `401` | `401` (`INVALID_TOKEN`) | Zero syncs / zero state mutation |
| Unknown issuer | `401` | `401` (`INVALID_ISSUER`) | Zero syncs / zero state mutation |
| Valid `MEMBER` | `403` | `403` (`INSUFFICIENT_PERMISSIONS`) | Zero syncs / zero state mutation |
| Valid `VIEWER` | `403` | `403` (`INSUFFICIENT_PERMISSIONS`) | Zero syncs / zero state mutation |
| Cross-tenant request (`ADMIN` of `org_a` with `X-Tenant-ID: org_b`) | `403` | `403` (`TENANT_ISOLATION_VIOLATION`) | Zero syncs / zero state mutation |
| Valid `OWNER` | Authorized (`200`) | `200 OK` | Executed isolated sync + durable audit record |
| Valid `ADMIN` (matching `X-Tenant-ID: org_a`) | Authorized (`200`) | `200 OK` | Executed isolated sync + durable audit record |

---

## 9. Audit Persistence Evidence (`SEC-V3`)

Verified across `test_sec_v3_durable_audit_records_outcomes_and_secret_redaction`, `test_sec_v3_no_duplicate_audit_events_on_connector_retries`, and `test_sec_v3_audit_persistence_failure_is_explicitly_reported_never_200`:

1. **Authorized `ADMIN`/`OWNER` Execution Records:** Persisted under `{audit_dir}/{verified_tenant_id}/audit_{YYYY-MM-DD}.jsonl` with `user_id`, `tenant_id`, `action="MONITORING_SYNC_LIVE"`, `resource="monitoring_sync_live"`, `resource_id == run_id`, `status="SUCCESS"`, ISO UTC `timestamp`, `request_id == response.headers["X-Request-ID"]`, `details.authz_outcome == "AUTHORIZED"`, `details.result_category == "SYNC_COMPLETED"`, and run telemetry (`sources_checked`, `sources_succeeded`, `sources_failed`, `changes_detected`).
2. **Rejected Request Auditing:**
   - Authenticated `403` denials (`INSUFFICIENT_PERMISSIONS`, `TENANT_ISOLATION_VIOLATION`) persist `status="FAILURE"` entries inside the verified caller's `tenant_id` audit partition with `details.authz_outcome == "DENIED_FORBIDDEN"` and exact `failure_category`.
   - Unauthenticated `401` rejections persist `status="FAILURE"` entries inside `_unauthenticated_security` with exact `failure_category` and `request_id`, ensuring unauthenticated forged tenant claims never pollute victim tenant audit logs.
3. **Secret & Credential Redaction:** Verified that no JWT token string, signing secret (`JWT_SECRET_KEY`), or `Bearer ` prefix appears in any generated audit `.jsonl` file, and verified recursive redaction of dicts, lists, `Bearer ` prefixes, and `eyJ...` JWT patterns in `AuditLogEntry.validate()`.
4. **Retry Deduplication:** Verified that internal source retries (`max_retries=2` with initial `ConnectionError`) yield **1** API audit record for that correlation ID / `run_id`.
5. **Mandatory Audit Failure Handling:** Simulated `OSError` in `AuditLogRepository.log` during an authorized sync; endpoint logged `"Mandatory audit log persistence failed ..."` at `ERROR` level and returned **HTTP `500`** (`error.code == "AUDIT_PERSISTENCE_FAILED"`), never `200 OK`.
6. **Tenant Isolation on Audit Retrieval:** `/api/v1/audit/logs` for `org_audit` `ADMIN` returned only `org_audit` events, while `org_other` `ADMIN` received `[]`.

---

## 10. Confirmation That Rejected Requests Trigger No Synchronization

In every `401` and `403` test case across `SEC-V1`, `SEC-V2`, and the Section 6 matrix (`_assert_no_sync_side_effects`), pre- and post-request assertions verified:
- `harness.sync_invocations == before["sync_invocations"]` (`0` source connector calls)
- `source_registry_state.json` SHA-256 unchanged byte-for-byte
- Isolated `monitoring/` directory manifest SHA-256 unchanged (`0` new `MonitoringRun` files created)
- Isolated `live_knowledge/` directory manifest SHA-256 and record count unchanged (`0` legislative records created or modified)

---

## 11. Frozen Baseline Hash Before and After

- **File:** `docs/production_baseline.json`
- **Before Task 1.20B-A2 Changes:** `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7`
- **After All Implementation & Verification Runs:** `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` (`match=True`)

---

## 12. Production Storage & Analytical Safeguard Integrity

All verification checks ran in isolated temporary directories / copied temporary SQLite files. Post-test verification confirmed zero mutations to production files:

| Artifact / Directory | Count / Status | SHA-256 / Manifest Hash (Before & After Identical) |
|---|---|---|
| `docs/production_baseline.json` | Frozen baseline (`match=True`) | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` |
| `storage/monitoring/source_registry_state.json` | Unchanged (`match=True`) | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` |
| `storage/live_knowledge/stats.json` | Unchanged (`match=True`) | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` |
| `storage/live_knowledge/index.json` | Unchanged (`match=True`) | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` |
| `data/local_dev.sqlite` | Unchanged (`match=True`) | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` |
| `storage/audit/` | `215` files (`match=True`) | `b6e4469b534eca6569e2b972599868f92b41c7b2152147cb5bb2f184feb943d9` |
| `storage/watchlists/` | `1019` files (`match=True`) | `0b0b67075578a2d28a06faea924c1fb96d2fc74c371f432fe514715e0db8df3b` |
| `storage/users/` | `329` files (`match=True`) | `1ee31b0b5ca6621b54beae31ab6779763a03df2680130d98c55396563cddd481` |
| `storage/tenants/` | `163` files (`match=True`) | `18898718750904855ef2cb2c3ec97d0d46420bc394f7b30442ae14b303273188` |
| `storage/live_knowledge/records/` | `113` files (`match=True`) | `f4943e4c8869a6b4aad1d4e939110e820405e9d05fef2db08427f713cce69bc6` |
| `storage/monitoring/` | `3766` files (`match=True`) | `4a7d618d3de87908e05431a25b4976bb6fdf9e093ca35aaec188bc84283e5e08` |

- **Central predictions (`sqlite data/local_dev.sqlite`):** `4,700` (`[('CENTRAL', 'CENTRAL', 4700)]`)
- **State stock predictions:** `0` (`tests/test_analytical_firewall_regression.py` 4/4 passed)
- **Live knowledge classification:** `113/113` `KNOWLEDGE_ONLY` (`24` Telangana live discovery records intact)
- **Telangana historical files (`data/state_bills/`):** `40` files (`telangana-vs-bill-1-2026.json`, `telangana-vs-bill-2-2026.json`, and historical acts across `corporate_exposure`, `impact_assessments`, `knowledge`, `metadata`) untouched

### Regression Test Summary (76/76 Executed Tests Passed)

1. `.\.venv\Scripts\python.exe -m pytest tests/test_task_1_20b_a2_api_security.py tests/test_task_1_20b_a_security_and_identity.py -v` → **31 passed** (`24.47s`: 13 new Task 1.20B-A2 security/audit tests + 18 Task 1.20B-A tests)
2. Isolated legacy SaaS/auth/IDOR/chaos run (`tests/test_saas_auth_lifecycle.py`, `tests/test_saas_infrastructure_providers.py`, `tests/test_operational_hardening_chaos.py`, `tests/test_security_idor.py`, `tests/test_saas_multitenant_e2e.py`, `tests/test_saas_onboarding_and_lifecycle.py`) under `TemporaryDirectory()` storage + SQLite copy isolation → **41 passed** (`19.30s`)
3. `.\.venv\Scripts\python.exe -m pytest tests/test_analytical_firewall_regression.py -v` → **4 passed** (`70.42s`)

---

## 13. Known Limitations

1. **External OIDC/JWKS Verification Deferred:** `SUPPORTED_JWT_ALGORITHMS` strictly permits `HS256` with server-configured HMAC secrets and trusted issuer (`JWT_ISSUER`), failing closed on all `RS256`/external OIDC tokens because external SSO/IdP (`OIDC_ISSUER_URL` / `OIDC_JWKS_URL`) remains `NOT_CONFIGURED`. Adding external SSO later requires explicit asymmetric JWKS signature verification before permitting external issuers.
2. **Process-Local Revocation Without Redis:** When Redis (`REDIS_URL`) is not provisioned, `revoke_token()` / `is_token_revoked()` enforces revocation in process memory; multi-worker production deployments must provision Redis for cross-process revocation synchronization.
3. **`POST /api/v1/monitoring/check` (Out of Scope):** The legacy non-live endpoint `trigger_manual_check` (`POST /api/v1/monitoring/check`) was left unchanged per strict scope boundaries; only privileged `POST /api/v1/monitoring/sync-live` and shared authentication/audit paths were modified.
4. **Post-Execution Exception Semantics on `POST /api/v1/monitoring/sync-live`:** `MonitoringRunner.run_once` writes isolated/monitoring run artifacts before `trigger_live_sync` persists the API audit record; if the audit sink fails *after* execution (`OSError`), the API explicitly fails closed to callers with HTTP `500 AUDIT_PERSISTENCE_FAILED` (never masking failure with `200 OK`), rather than rolling back completed connector work.
5. **Pre-Existing Out-of-Scope Issues Untouched:** `tests/test_monitoring_api.py::test_monitoring_changes_feed` (`severity` field omission on `ChangeEventDetailResponse`), Telangana UI/identity presentation (`ID-1`/`ID-2`), and Task 1.20B-B remain intentionally untouched pending user approval.
