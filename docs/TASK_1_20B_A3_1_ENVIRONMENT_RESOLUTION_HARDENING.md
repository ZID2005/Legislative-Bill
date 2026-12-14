# TASK 1.20B-A3.1 — FAIL-CLOSED ENVIRONMENT RESOLUTION & `.env` ISOLATION HARDENING

**Project:** Seance  
**Scope:** `SEC-A3-V1` and `SEC-A3-V2` (identified in [`TASK_1_20B_A3_V_INDEPENDENT_VERIFICATION.md`](file:///d:/Legislative-bill/docs/TASK_1_20B_A3_V_INDEPENDENT_VERIFICATION.md))  
**Status:** Complete — Verified across real subprocesses and isolated test suites (`144 passed, 0 failed`); awaiting review.

---

## 1. Root Cause Analysis (`SEC-A3-V1` & `SEC-A3-V2`)

### 1.1 `SEC-A3-V1` — Missing `ENV` Silently Activated Development Mode
1. **Implicit `"development"` fallback in settings loading:** [`config/settings.py`](file:///d:/Legislative-bill/config/settings.py) previously resolved `ENV` via `_env("ENV", "development").strip().lower()`. Whenever a process launched with `ENV` omitted from deployment environment variables (including clean containers with no `.env` file), `settings.ENV` silently evaluated to `"development"`.
2. **Cascade into permissive auth initialization:** Because `AUTH_PROVIDER` defaulted to `"development" if ENV == "development" else "production"`, `JWT_ALGORITHM` defaulted to `"HS256"`, and `JWT_SECRET_KEY` generated an ephemeral `dev_runtime_only_...` value whenever `ENV == "development"` and `AUTH_PROVIDER == "development"`, an omitted `ENV` variable silently caused `is_explicit_development_env()` to return `True`, `get_auth_provider()` to return `DevelopmentAuthProvider`, and `StartupValidator` to report `READY`.

### 1.2 `SEC-A3-V2` — Unconditional `.env` Loading Polluted Non-Development & Production Startup
1. **Import-time unconditional `load_dotenv`:** [`config/settings.py`](file:///d:/Legislative-bill/config/settings.py) previously executed `load_dotenv(_PROJECT_ROOT / ".env", override=False)` unconditionally before reading `ENV` or any security configuration.
2. **Implicit `.env` fallback in production:** When a deployment launched with `ENV="production"` alongside a bundled `.env` file while omitting a mandatory security setting such as `JWT_ALGORITHM` (or when `ENV` itself was omitted), `.env` silently populated `os.environ` (e.g., `JWT_ALGORITHM=HS256` from `.env:41` or `ENV=development` from `.env:17`), masking missing deployment configuration and bypassing fail-closed startup checks.

---

## 2. Files Changed

| File | Exact Lines | Summary of Changes |
|---|---|---|
| [`config/settings.py`](file:///d:/Legislative-bill/config/settings.py) | [`L28-L446`](file:///d:/Legislative-bill/config/settings.py#L28-L446), [`L592-L598`](file:///d:/Legislative-bill/config/settings.py#L592-L598), [`L920-L967`](file:///d:/Legislative-bill/config/settings.py#L920-L967) | Removed unconditional `load_dotenv(...)` and removed `_env("ENV", "development")`. Added fail-closed `_resolve_runtime_security_config`, `ConfigSettingProvenance`, `ApprovedConfigProvider` / `MountedSecretsDirConfigProvider`, provenance constants (`PROVENANCE_*`), `DOTENV_LOADED`, `APPROVED_CONFIG_PROVIDER`, `APPROVED_CONFIG_PROVIDER_ERROR`, `get_security_config_provenance()`, and `format_security_config_provenance()`. |
| [`api/auth/provider.py`](file:///d:/Legislative-bill/api/auth/provider.py) | [`L32-L44`](file:///d:/Legislative-bill/api/auth/provider.py#L32-L44), [`L153-L174`](file:///d:/Legislative-bill/api/auth/provider.py#L153-L174), [`L228-L296`](file:///d:/Legislative-bill/api/auth/provider.py#L228-L296), [`L892-L978`](file:///d:/Legislative-bill/api/auth/provider.py#L892-L978), [`L983-L995`](file:///d:/Legislative-bill/api/auth/provider.py#L983-L995) | Hardened `is_explicit_development_env()` to require verified `ENV` provenance (`deployment_env`, `approved_config_provider`, or in-process `runtime_override`). Updated `validate_auth_configuration()` and `ProductionAuthProvider.authenticate()` to reject unapproved providers and disallow `dotenv_file`, `dev_default`, or `dev_ephemeral_generated` provenance outside explicit development. Updated `get_auth_provider()` to delegate to `is_explicit_development_env()`. |
| [`services/startup_validator.py`](file:///d:/Legislative-bill/services/startup_validator.py) | [`L198-L259`](file:///d:/Legislative-bill/services/startup_validator.py#L198-L259), [`L467-L513`](file:///d:/Legislative-bill/services/startup_validator.py#L467-L513) | Enforced non-dev `.env` prohibition in `_check_configuration()`, recorded `env_source` and `dotenv_loaded` details, and logged/attached non-secret configuration provenance (`format_security_config_provenance()`) in `_check_auth_provider()`. |
| [`api/dependencies.py`](file:///d:/Legislative-bill/api/dependencies.py) | [`L17-L24`](file:///d:/Legislative-bill/api/dependencies.py#L17-L24), [`L68-L78`](file:///d:/Legislative-bill/api/dependencies.py#L68-L78), [`L570-L610`](file:///d:/Legislative-bill/api/dependencies.py#L570-L610) | Updated `require_monitoring_admin()` to reject unapproved configuration providers and disallow `dotenv_file`, `dev_default`, or `dev_ephemeral_generated` mandatory setting sources outside explicit development mode (`HTTP 401 AUTH_MISCONFIGURED`). |
| [`tests/conftest.py`](file:///d:/Legislative-bill/tests/conftest.py) | [`L11-L19`](file:///d:/Legislative-bill/tests/conftest.py#L11-L19) | Explicitly sets `os.environ.setdefault("ENV", "development")` at pytest session bootstrap so existing local development/test suites opt in explicitly now that `config/settings.py` fails closed on unset `ENV`. |
| [`tests/test_task_1_20b_a3_1_env_resolution.py`](file:///d:/Legislative-bill/tests/test_task_1_20b_a3_1_env_resolution.py) | [`L1-L698`](file:///d:/Legislative-bill/tests/test_task_1_20b_a3_1_env_resolution.py#L1-L698) | New isolated real-subprocess verification suite (`39` tests) covering environment resolution with `.env` present & absent, production `.env` isolation, `MountedSecretsDirConfigProvider`, provenance checks, populated strong `.env` isolation, secret non-disclosure, and `POST /api/v1/monitoring/sync-live` regression. |

---

## 3. Environment Resolution, `.env` Guard & Configuration Provenance

### 3.1 Fail-Closed Environment & `.env` Loading Policy
[`_resolve_runtime_security_config`](file:///d:/Legislative-bill/config/settings.py#L200-L441) resolves mandatory security settings in strict order:
1. **`ENV` resolution:** Read exclusively from pre-dotenv deployment environment variables (`os.environ`) or an explicitly approved configuration provider (`MountedSecretsDirConfigProvider`). Never defaults to `"development"` and never reads `.env`. Missing, whitespace-only, or empty `ENV` resolves to `""` (`PROVENANCE_MISSING`) with `Settings.DEBUG = False`.
2. **Pre-dotenv `AUTH_PROVIDER` check:** Inspects `AUTH_PROVIDER` before deciding whether `.env` can load.
3. **Conditional `.env` loading:** `load_dotenv(_PROJECT_ROOT / ".env", override=False)` executes **only** when `ENV == "development"` (explicitly supplied via deployment env or approved provider) and pre-dotenv `AUTH_PROVIDER in ("", "development")`. Under `ENV="production"`, `ENV="staging"`, `ENV="development"` with `AUTH_PROVIDER="production"`, unset `ENV`, empty/whitespace `ENV`, or unrecognized `ENV`, `.env` is **never loaded** (`DOTENV_LOADED == False`).
4. **Non-development strict isolation:** Outside explicit development bootstrap, `AUTH_PROVIDER`, `JWT_SECRET_KEY`, `JWT_ALGORITHM`, `JWT_ISSUER`, and `JWT_AUDIENCE` are read exclusively from deployment environment variables or an approved configuration provider; omitted settings resolve to `""` (`PROVENANCE_MISSING`), never `.env`, never `"development"`, never `"HS256"`, and never `dev_runtime_only_...`.

### 3.2 Configuration Provenance & Approved Provider
For all six mandatory security settings (`ENV`, `AUTH_PROVIDER`, `JWT_SECRET_KEY`, `JWT_ALGORITHM`, `JWT_ISSUER`, `JWT_AUDIENCE`), [`Settings.get_security_config_provenance()`](file:///d:/Legislative-bill/config/settings.py#L933-L959) and [`Settings.format_security_config_provenance()`](file:///d:/Legislative-bill/config/settings.py#L961-L966) track metadata only (never secret values or prefixes):
- **Approved production sources (`APPROVED_PRODUCTION_SOURCES`):**
  - `deployment_env` (`provider_name="os.environ"`): explicitly supplied deployment environment variable.
  - `approved_config_provider` (`provider_name="mounted_secrets_dir"`): [`MountedSecretsDirConfigProvider`](file:///d:/Legislative-bill/config/settings.py#L115-L146), enabled only when `APPROVED_CONFIG_PROVIDER="mounted_secrets_dir"` and `APPROVED_SECRETS_DIR` references an existing directory; rejects `.env*` filenames and path traversal. Any unrecognized `APPROVED_CONFIG_PROVIDER` (including `"dotenv"`) sets `APPROVED_CONFIG_PROVIDER_ERROR` and fails closed.
- **Disallowed non-development sources (`DISALLOWED_PRODUCTION_SOURCES`):**
  - `dotenv_file`, `dev_default`, `dev_ephemeral_generated`, `missing`.
- **In-process test override marker:**
  - `runtime_override`: detected via `key in self.__dict__` (`approved_for_production=False`), allowing in-process `monkeypatch.setattr(settings, ...)` unit tests while keeping startup/runtime rejection of `.env` and implicit dev fallbacks intact.

---

## 4. Real-Process Verification Matrix (`.env` Present & `.env` Absent)

All subprocess checks in [`test_task_1_20b_a3_1_env_resolution.py`](file:///d:/Legislative-bill/tests/test_task_1_20b_a3_1_env_resolution.py) ran in fresh `python -c` subprocesses with `TemporaryDirectory` storage isolation, copied `local_dev.sqlite`, and a spy wrapping `dotenv.load_dotenv`, tested both with real `.env` present on disk (`dotenv_present`) and with `.env` simulated absent (`dotenv_absent`).

### 4.1 Environment Resolution Matrix (`16` Subprocesses)

| Case | `.env` Present (`DOTENV_LOADED` / `load_dotenv_calls` / Startup) | `.env` Absent (`DOTENV_LOADED` / `load_dotenv_calls` / Startup) | Resolved `ENV` / `AUTH_PROVIDER` / `Provider` / Provenance |
|---|---|---|---|
| `env_unset` (ENV completely unset) | `False` / `0` / **Blocked** (`StartupValidationError`) | `False` / `0` / **Blocked** (`StartupValidationError`) | `""` / `""` / `ProductionAuthProvider` / `ENV=missing` |
| `env_empty` (`ENV=""`) | `False` / `0` / **Blocked** (`StartupValidationError`) | `False` / `0` / **Blocked** (`StartupValidationError`) | `""` / `""` / `ProductionAuthProvider` / `ENV=missing` |
| `env_whitespace` (`ENV="   \t\n "`) | `False` / `0` / **Blocked** (`StartupValidationError`) | `False` / `0` / **Blocked** (`StartupValidationError`) | `""` / `""` / `ProductionAuthProvider` / `ENV=missing` |
| `env_development` (`ENV="development"`) | `True` / `1` / **Ready** (`/ready` `200`) | `False` / `0` / **Ready** (`/ready` `200`) | `development` / `development` / `DevelopmentAuthProvider` / `ENV=deployment_env`, `JWT_SECRET_KEY=dev_ephemeral_generated` |
| `env_production_explicit` | `False` / `0` / **Ready** (`/ready` `200`) | `False` / `0` / **Ready** (`/ready` `200`) | `production` / `production` / `ProductionAuthProvider` / all 6 `deployment_env` (`approved_for_production=True`) |
| `env_prod_invalid` (`ENV="prod_invalid"`) | `False` / `0` / **Blocked** (`StartupValidationError`) | `False` / `0` / **Blocked** (`StartupValidationError`) | `prod_invalid` / `production` / `ProductionAuthProvider` |
| `auth_dev_missing_env` (`AUTH_PROVIDER="development"`, `ENV` unset) | `False` / `0` / **Blocked** (`StartupValidationError`) | `False` / `0` / **Blocked** (`StartupValidationError`) | `""` / `development` / `ProductionAuthProvider` / `ENV=missing` |
| `auth_dev_in_prod` (`ENV="production"`, `AUTH_PROVIDER="development"`) | `False` / `0` / **Blocked** (`StartupValidationError`) | `False` / `0` / **Blocked** (`StartupValidationError`) | `production` / `development` / `ProductionAuthProvider` |

**Explicit Development Workflow Continuity (`env_development`, both `.env` present and absent):**
- `GET /api/v1/auth/me` with `X-Tenant-ID` / `X-User-ID` (no Bearer) -> `200` (`role == "MEMBER"`).
- `POST /api/v1/auth/login` -> `200`; `GET /api/v1/auth/me` with Bearer -> `200`; `POST /api/v1/auth/logout` -> `200`; reused token on `GET /api/v1/auth/me` -> `401`.
- `POST /api/v1/monitoring/sync-live` with raw dev headers -> `401`.

### 4.2 Production `.env` Isolation & Approved Provider Matrix (`22` Subprocesses + Strong-`.env` Checks)

| Case | `.env` Present (`dotenv_present`) | `.env` Absent (`dotenv_absent`) | Provenance / Secret Non-Disclosure |
|---|---|---|---|
| `omit_jwt_secret_key` (present in `.env`) | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Blocked** | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Blocked** | `JWT_SECRET_KEY=missing` (`approved_for_production=False`) |
| `omit_jwt_issuer` | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Blocked** | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Blocked** | `JWT_ISSUER=missing` (`approved_for_production=False`) |
| `omit_jwt_audience` | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Blocked** | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Blocked** | `JWT_AUDIENCE=missing` (`approved_for_production=False`) |
| `omit_jwt_algorithm` (`HS256` present in `.env`) | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Blocked** | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Blocked** | `JWT_ALGORITHM=missing` (`approved_for_production=False`) |
| `omit_auth_provider` | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Blocked** | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Blocked** | `AUTH_PROVIDER=missing` (`approved_for_production=False`) |
| `all_mandatory_prod_missing` (`ENV="production"` only) | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Blocked** | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Blocked** | `AUTH_PROVIDER/JWT_* = missing` |
| `default_secret_rejected` (`legis_saas_default_secret_key_2026`) | **Blocked** (`StartupValidationError`) | **Blocked** (`StartupValidationError`) | Raw secret absent from stdout/stderr/provenance |
| `placeholder_secret_rejected` (`change_this_jwt_secret_in_production_32chars`) | **Blocked** (`StartupValidationError`) | **Blocked** (`StartupValidationError`) | Raw secret absent from stdout/stderr/provenance |
| `dev_ephemeral_secret_rejected` (`dev_runtime_only_...`) | **Blocked** (`StartupValidationError`) | **Blocked** (`StartupValidationError`) | Raw secret absent from stdout/stderr/provenance |
| `short_secret_rejected` (`too_short_prod_key_123`) | **Blocked** (`StartupValidationError`) | **Blocked** (`StartupValidationError`) | Raw secret absent from stdout/stderr/provenance |
| `APPROVED_CONFIG_PROVIDER="mounted_secrets_dir"` (with decoy `.env` inside secrets dir) | `DOTENV_LOADED=False`, `load_dotenv_calls=0`, **Ready (`/ready` `200`)** | — | All 6 `approved_config_provider` (`provider_name="mounted_secrets_dir"`), zero secret leakage |
| `APPROVED_CONFIG_PROVIDER="dotenv"` (unapproved) | **Blocked** (`StartupValidationError`) | — | `"not an approved configuration provider"` |

Additionally, [`test_dotenv_with_strong_valid_jwt_values_never_populates_production`](file:///d:/Legislative-bill/tests/test_task_1_20b_a3_1_env_resolution.py#L519-L576) verified `_resolve_runtime_security_config` directly against a temporary `.env` containing strong valid `JWT_SECRET_KEY`, `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_ALGORITHM`, and `AUTH_PROVIDER`: unset `ENV` and `ENV="production"` (omitting any mandatory key) resulted in `dotenv_loaded=False` and `source="missing"` for the omitted key.

---

## 5. Privileged Endpoint Regression (`POST /api/v1/monitoring/sync-live`)

Executed in [`test_real_subprocess_privileged_sync_live_regression`](file:///d:/Legislative-bill/tests/test_task_1_20b_a3_1_env_resolution.py#L583-L698) using an authentic DEV subprocess (`ENV="development"`) to extract a live `dev_runtime_only_...` secret/token, followed by an isolated PROD subprocess (`ENV="production"`, `.env` present on disk, `DOTENV_LOADED=False`, all 6 provenance = `deployment_env`):

| # | Request Scenario | Observed Status | Error Code | `sync_calls` Delta | Storage Side Effects |
|---|---|---|---|---|---|
| 1 | `raw_dev_headers` (`X-Tenant-ID`, `X-User-ID`) | `401` | `AUTH_REQUIRED` | `0` | None (`source_registry_state.json` & runs unchanged) |
| 2 | `plaintext_colon` (`Bearer attacker:org_a:ADMIN`) | `401` | `INVALID_TOKEN` | `0` | None |
| 3 | `dev_session_token` (DEV subprocess `ADMIN` token) | `401` | `INVALID_TOKEN_SIGNATURE` | `0` | None |
| 4 | `dev_ephemeral_secret_forged` (DEV secret, PROD `iss`/`aud`) | `401` | `INVALID_TOKEN_SIGNATURE` | `0` | None |
| 5 | `forged_default_secret` (`legis_saas_default_secret_key_2026`) | `401` | `INVALID_TOKEN_SIGNATURE` | `0` | None |
| 6 | `forged_placeholder_secret` (`change_this_jwt_secret_in_production_32chars`) | `401` | `INVALID_TOKEN_SIGNATURE` | `0` | None |
| 7 | `missing_audience` | `401` | `INVALID_AUDIENCE` | `0` | None |
| 8 | `unrelated_audience` (`unrelated-svc`) | `401` | `INVALID_AUDIENCE` | `0` | None |
| 9 | `missing_issuer` | `401` | `INVALID_ISSUER` | `0` | None |
| 10 | `wrong_issuer` (`bad-iss`) | `401` | `INVALID_ISSUER` | `0` | None |
| 11 | `tampered_signature` | `401` | `INVALID_TOKEN_SIGNATURE` | `0` | None |
| 12 | `expired_token` | `401` | `TOKEN_EXPIRED` | `0` | None |
| 13 | `revoked_token` | `401` | `TOKEN_REVOKED` | `0` | None |
| 14 | `alg_none` | `401` | `INVALID_TOKEN` | `0` | None |
| 15 | `hs512_alg` | `401` | `UNSUPPORTED_ALGORITHM` | `0` | None |
| 16 | `member_role` (`MEMBER` JWT) | `403` | `INSUFFICIENT_PERMISSIONS` | `0` | None |
| 17 | `viewer_role` (`VIEWER` JWT) | `403` | `INSUFFICIENT_PERMISSIONS` | `0` | None |
| 18 | `cross_tenant_admin` (`org_a` token + `X-Tenant-ID: org_b`) | `403` | `TENANT_ISOLATION_VIOLATION` | `0` | None |
| 19 | Valid `OWNER` token (PROD `iss` & `aud`) | `200` | — | `+1` | Authorized sync (`1`) |
| 20 | Valid `ADMIN` token (`X-Tenant-ID: org_a`, PROD `iss` & `aud`) | `200` | — | `+1` | Authorized sync (`2`) |

---

## 6. Test Commands & Pass/Fail Counts

All verification suites ran cleanly **after the final code edit** in isolated storage (**`144 passed, 0 failed, 0 skipped`**):

1. **A3.1, A3, A2, & 1.20B-A Security Suites (`task-269`):**
   ```powershell
   .\.venv\Scripts\python.exe -m pytest tests/test_task_1_20b_a3_1_env_resolution.py tests/test_task_1_20b_a3_prod_auth_config.py tests/test_task_1_20b_a2_api_security.py tests/test_task_1_20b_a_security_and_identity.py -v
   ```
   - Observed result: **`94 passed, 34 warnings in 584.88s`** (`39` A3.1 + `24` A3 + `13` A2 + `18` A).

2. **Startup, SaaS Auth, Infrastructure, Chaos, IDOR, Multi-Tenant E2E, & Onboarding Suites (`task-273`):**
   - Executed via isolated `TemporaryDirectory` + copied `local_dev.sqlite` runner (`run_isolated_pytests.py`) across `test_startup_validation.py` (`5`), `test_saas_auth_lifecycle.py` (`4`), `test_saas_infrastructure_providers.py` (`14`), `test_operational_hardening_chaos.py` (`12`), `test_security_idor.py` (`9`), `test_saas_multitenant_e2e.py` (`1`), and `test_saas_onboarding_and_lifecycle.py` (`1`).
   - Observed result: **`46 passed, 15 warnings in 22.25s`** (`exit_code: 0`).

3. **Analytical Firewall Regression Suite (`task-277`):**
   ```powershell
   .\.venv\Scripts\python.exe -m pytest tests/test_analytical_firewall_regression.py -v
   ```
   - Observed result: **`4 passed, 7 warnings in 190.58s`**.

---

## 7. Before / After Integrity Safeguards

Verified via read-only hashing and read-only SQLite URI queries (`capture_integrity.py`) before (`integrity_a3_1_before.json`) and after (`integrity_a3_1_after.json`) all edits and test runs (`SAFEGUARDS_PARITY: {'file_hashes': True, 'directory_manifests': True, 'sqlite': True, 'state_predictions_dir': True, 'live_knowledge_records': True}`):

| Artifact / Dataset | Before | After | Status |
|---|---|---|---|
| [`docs/production_baseline.json`](file:///d:/Legislative-bill/docs/production_baseline.json) SHA-256 | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | `UNMODIFIED` |
| [`data/local_dev.sqlite`](file:///d:/Legislative-bill/data/local_dev.sqlite) SHA-256 | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` | `UNMODIFIED` |
| [`storage/monitoring/source_registry_state.json`](file:///d:/Legislative-bill/storage/monitoring/source_registry_state.json) SHA-256 | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | `UNMODIFIED` |
| [`storage/live_knowledge/stats.json`](file:///d:/Legislative-bill/storage/live_knowledge/stats.json) SHA-256 | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | `UNMODIFIED` |
| [`storage/live_knowledge/index.json`](file:///d:/Legislative-bill/storage/live_knowledge/index.json) SHA-256 | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | `UNMODIFIED` |
| `storage/audit` (`215` files) | `b6e4469b534eca6569e2b972599868f92b41c7b2152147cb5bb2f184feb943d9` | `b6e4469b534eca6569e2b972599868f92b41c7b2152147cb5bb2f184feb943d9` | `UNMODIFIED` |
| `storage/watchlists` (`1,019` files) | `0b0b67075578a2d28a06faea924c1fb96d2fc74c371f432fe514715e0db8df3b` | `0b0b67075578a2d28a06faea924c1fb96d2fc74c371f432fe514715e0db8df3b` | `UNMODIFIED` |
| `storage/users` (`329` files) | `1ee31b0b5ca6621b54beae31ab6779763a03df2680130d98c55396563cddd481` | `1ee31b0b5ca6621b54beae31ab6779763a03df2680130d98c55396563cddd481` | `UNMODIFIED` |
| `storage/tenants` (`163` files) | `18898718750904855ef2cb2c3ec97d0d46420bc394f7b30442ae14b303273188` | `18898718750904855ef2cb2c3ec97d0d46420bc394f7b30442ae14b303273188` | `UNMODIFIED` |
| `storage/monitoring` (`3,766` files) | `4a7d618d3de87908e05431a25b4976bb6fdf9e093ca35aaec188bc84283e5e08` | `4a7d618d3de87908e05431a25b4976bb6fdf9e093ca35aaec188bc84283e5e08` | `UNMODIFIED` |
| `storage/live_knowledge/records` (`113` files) | `f4943e4c8869a6b4aad1d4e939110e820405e9d05fef2db08427f713cce69bc6` (`113/113` `KNOWLEDGE_ONLY`) | `f4943e4c8869a6b4aad1d4e939110e820405e9d05fef2db08427f713cce69bc6` (`113/113` `KNOWLEDGE_ONLY`) | `UNMODIFIED` |
| SQLite `predictions` | `4,700` Central / `0` State (`data/state_predictions` absent) | `4,700` Central / `0` State (`data/state_predictions` absent) | `UNMODIFIED` |

---

## 8. Remaining Out-of-Scope Items & Limitations

In strict adherence to Task 1.20B-A3.1 stop conditions, the following items remain untouched pending explicit future task authorization:
- **Scripts/CLIs run directly outside pytest without `ENV` set:** Because [`config/settings.py`](file:///d:/Legislative-bill/config/settings.py) now fails closed when `ENV` is unset, any standalone local script or `uvicorn` command importing `api` outside pytest must explicitly specify `ENV=development` (or valid `ENV=production` credentials) in its process environment.
- **`SEC-A3-V3`:** `STARTUP_VALIDATION_STRICT` environment variable wiring remains intentionally untouched outside this task's scope.
- **`SEC-A2-V3`, `SEC-A2-V4`, `SEC-A2-V5`:** Pre-audit execution ordering in `POST /api/v1/monitoring/sync-live`, unauthenticated `POST /api/v1/monitoring/check`, and `infrastructure/cache/provider.py` `clean[:10]` revocation logging remain outside scope.
- **External IdP / PostgreSQL / Redis provisioning:** Not provisioned in isolated workspace tests (`NOT_CONFIGURED`).
- **Untouched boundaries:** `.env`, `docs/production_baseline.json`, production analytical datasets, production storage, Telangana ID-1/ID-2 reconciliation, State-bill analytical eligibility, Task 1.20B-B, and frontend redesign were not modified or started.
