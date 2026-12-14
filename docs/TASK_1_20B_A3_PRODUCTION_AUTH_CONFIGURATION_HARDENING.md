# TASK 1.20B-A3 — PRODUCTION AUTHENTICATION CONFIGURATION HARDENING

**Project:** Seance  
**Scope:** `SEC-A2-V1` and `SEC-A2-V2` (identified in [`TASK_1_20B_A2_V_INDEPENDENT_SECURITY_VERIFICATION.md`](file:///d:/Legislative-bill/docs/TASK_1_20B_A2_V_INDEPENDENT_SECURITY_VERIFICATION.md))  
**Status:** Complete — Verified in isolated test suites; awaiting review and approval before any further phase.

---

## 1. Root Cause Analysis (`SEC-A2-V1` & `SEC-A2-V2`)

### 1.1 `SEC-A2-V1` — Missing, Default, or Placeholder Production Secrets & Non-Enforced Startup Validation
1. **Insecure hardcoded fallbacks in settings loading:** [`config/settings.py`](file:///d:/Legislative-bill/config/settings.py) previously substituted hardcoded fallback JWT configuration values (`JWT_SECRET_KEY`, `JWT_ALGORITHM`, `JWT_ISSUER`, `JWT_AUDIENCE`) whenever environment variables were omitted. Under `ENV=production`, an undeclared or template `.env` configuration caused the server to silently initialize with predictable values (`legis_saas_default_secret_key_2026`) or example template secrets (`change_this_jwt_secret_in_production_32chars`).
2. **Permissive startup validation bypass (`strict=False`):** `StartupValidator.run_validation` in [`services/startup_validator.py`](file:///d:/Legislative-bill/services/startup_validator.py) allowed `strict=False` / `STARTUP_VALIDATION_STRICT=False` to suppress boot failure even on critical configuration checks, returning `can_start=True` with `critical_fails=0` across missing secrets, missing issuer/audience, and `JWT_ALGORITHM=none`.
3. **Deferred application boot checks:** `create_app()` in [`api/app.py`](file:///d:/Legislative-bill/api/app.py) did not force fail-closed startup validation before returning a request-serving FastAPI instance in non-development modes.

### 1.2 `SEC-A2-V2` — Silently Optional Production Audience Verification
1. **Silent empty-audience default:** `JWT_AUDIENCE` previously fell back to an empty/unset value when not explicitly configured in production.
2. **Conditional audience check in `verify_jwt_token`:** [`api/auth/provider.py`](file:///d:/Legislative-bill/api/auth/provider.py) wrapped `aud` verification behind an optional `if eff_audience:` branch. Consequently, whenever `JWT_AUDIENCE` was unset on the server, forged or cross-service JWTs with valid signatures containing either no `aud` claim or an unrelated foreign `aud` claim (e.g., `"foreign-svc"`) succeeded with `HTTP 200` on `POST /api/v1/monitoring/sync-live`.

---

## 2. Files Changed

### 2.1 Application & Configuration Code
- [`config/settings.py`](file:///d:/Legislative-bill/config/settings.py) ([`L32`](file:///d:/Legislative-bill/config/settings.py#L32), [`L48-L56`](file:///d:/Legislative-bill/config/settings.py#L48-L56), [`L81-L608`](file:///d:/Legislative-bill/config/settings.py#L81-L608), [`L189`](file:///d:/Legislative-bill/config/settings.py#L189), [`L511-L537`](file:///d:/Legislative-bill/config/settings.py#L511-L537))
  - Stripped `ENV` (`L189`) and removed silent hardcoded production fallback values for `AUTH_PROVIDER`, `JWT_SECRET_KEY`, `JWT_ALGORITHM`, `JWT_ISSUER`, and `JWT_AUDIENCE` (`L511-L537`).
  - Added `_KNOWN_TEMPLATE_SECRETS`; only when `ENV == "development"` and `AUTH_PROVIDER == "development"` and `_raw_jwt_secret` matches a known template is an ephemeral per-process `f"dev_runtime_only_{secrets.token_urlsafe(32)}"` secret generated (`import secrets` at `L32`). Outside explicit development, missing config values remain empty (`""`) so validation fails closed.
- [`api/auth/provider.py`](file:///d:/Legislative-bill/api/auth/provider.py) ([`L38-L69`](file:///d:/Legislative-bill/api/auth/provider.py#L38-L69), [`L144-L256`](file:///d:/Legislative-bill/api/auth/provider.py#L144-L256), [`L259-L366`](file:///d:/Legislative-bill/api/auth/provider.py#L259-L366), [`L369-L682`](file:///d:/Legislative-bill/api/auth/provider.py#L369-L682), [`L772-L923`](file:///d:/Legislative-bill/api/auth/provider.py#L772-L923))
  - Added centralized policy constants (`VALID_ENVIRONMENTS`, `MIN_PRODUCTION_SECRET_LENGTH = 32`, `MIN_DEVELOPMENT_SECRET_LENGTH = 16`, `DEV_EXPLICIT_JWT_ISSUER`, `DEV_EXPLICIT_JWT_AUDIENCE`, `FORBIDDEN_JWT_SECRETS`, `FORBIDDEN_SECRET_SUBSTRINGS`) at `L38-L69`.
  - Added `is_explicit_development_env` (`L144-L151`), `is_strict_development_mode` (`L154-L162`), `validate_jwt_secret_value` (`L165-L195`, returning structural failure descriptions without echoing secret strings), `_is_placeholder_config_value` (`L198-L203`), and `validate_auth_configuration` (`L206-L256`).
  - Updated `create_session_token` (`L259-L333`) and `verify_jwt_token` (`L369-L682`): removed optional `if eff_audience:` branching so `iss` and `aud` validation are mandatory, rejected unknown/placeholder/ephemeral-dev secrets in production, and rejected unsupported/none algorithms (`JWT_ALGORITHM` restricted to the approved algorithm).
  - Updated `ProductionAuthProvider.authenticate` (`L811-L902`) to validate `ENV in VALID_ENVIRONMENTS` and reject `AUTH_PROVIDER == "development"` when `ENV != "development"`.
- [`services/startup_validator.py`](file:///d:/Legislative-bill/services/startup_validator.py) ([`L89-L94`](file:///d:/Legislative-bill/services/startup_validator.py#L89-L94), [`L97-L545`](file:///d:/Legislative-bill/services/startup_validator.py#L97-L545))
  - Added `StartupValidationError(RuntimeError)` carrying `.report` (`L89-L94`).
  - Enforced `is_strict = True if not is_explicit_development_env() else bool(strict)` inside `StartupValidator.run_validation` (`L97-L115`) so `strict=False` / `STARTUP_VALIDATION_STRICT=False` cannot bypass validation in production or invalid/typo environments.
  - Added `ENV in VALID_ENVIRONMENTS` check in `_check_configuration` (`L189+`) and full `validate_auth_configuration()` validation as `CheckLevel.CRITICAL` in `_check_auth_provider` (`L447+`).
- [`api/app.py`](file:///d:/Legislative-bill/api/app.py) ([`L56-L196`](file:///d:/Legislative-bill/api/app.py#L56-L196))
  - In `create_app()` (`L56-L196`), immediately executes `get_startup_validator().run_validation(strict=True)` when `not is_explicit_development_env()`, halting app creation on invalid configuration.
  - Updated `/ready` & `/health/ready` handlers to catch `StartupValidationError` and return HTTP `503` using `exc.report`, and removed `strict=False` from `on_startup`.
- [`api/dependencies.py`](file:///d:/Legislative-bill/api/dependencies.py#L538-L654)
  - Updated `require_monitoring_admin` to validate `ENV in VALID_ENVIRONMENTS` and reject `env_cfg != "development" and provider_cfg == "development"` with fail-closed `HTTP 401` (`AUTH_MISCONFIGURED`) and zero synchronization side effects.

### 2.2 Test Suites Added / Aligned
- [`tests/test_task_1_20b_a3_prod_auth_config.py`](file:///d:/Legislative-bill/tests/test_task_1_20b_a3_prod_auth_config.py#L1-L524) — new isolated adversarial verification suite (`24` test cases covering the startup failure matrix, valid startup + `/ready`, and DEV/PROD runtime matrices).
- [`tests/test_saas_auth_lifecycle.py`](file:///d:/Legislative-bill/tests/test_saas_auth_lifecycle.py#L85-L117) — updated explicit test secret (`>= 32` chars), issuer, and audience passed to `ProductionAuthProvider` and `create_session_token`.
- [`tests/test_saas_infrastructure_providers.py`](file:///d:/Legislative-bill/tests/test_saas_infrastructure_providers.py#L315-L338) — updated test fixture calls to supply explicit strong secret (`"infra_test_prod_secret_key_32_bytes_ok!"`), issuer, and audience.
- [`tests/test_task_1_20b_a2_api_security.py`](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py#L77) ([`L77`](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py#L77), [`L411`](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py#L411), [`L447-L451`](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py#L447-L451), [`L481`](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py#L481), [`L562-L565`](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py#L562-L565), [`L715-L720`](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py#L715-L720), [`L757-L762`](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py#L757-L762), [`L798`](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py#L798)) — removed old default secret helper default and added explicit `JWT_AUDIENCE = "seance-api"` where testing valid production sync authorization.

---

## 3. Before / After Startup Validation & Reproduction Results

### 3.1 Pre-Fix Reproduction (`task-469.log`)
Running `StartupValidator` and `POST /api/v1/monitoring/sync-live` in `ENV="production"` before Task 1.20B-A3 changes reproduced both blockers:

| Check Type | Pre-Fix Scenario | Pre-Fix Observed Result |
|---|---|---|
| Startup (`strict=True` & `strict=False`) | `missing_JWT_SECRET_KEY` | `can_start=True` (`status=READY \| critical_fails=0 \| passed=12`) |
| Startup (`strict=True` & `strict=False`) | `default_fallback_secret` | `can_start=True` (`status=READY \| critical_fails=0 \| passed=12`) |
| Startup (`strict=True` & `strict=False`) | `dotenv_placeholder_secret` | `can_start=True` (`status=READY \| critical_fails=0 \| passed=12`) |
| Startup (`strict=True` & `strict=False`) | `missing_JWT_ISSUER` | `can_start=True` (`status=READY \| critical_fails=0 \| passed=12`) |
| Startup (`strict=True` & `strict=False`) | `missing_JWT_AUDIENCE` | `can_start=True` (`status=READY \| critical_fails=0 \| passed=12`) |
| Startup (`strict=True` & `strict=False`) | `alg_none` | `can_start=True` (`status=READY \| critical_fails=0 \| passed=12`) |
| Runtime `POST /sync-live` (`PROD`) | Forged ADMIN JWT signed with `legis_saas_default_secret_key_2026` | `HTTP 200` |
| Runtime `POST /sync-live` (`PROD`) | Forged ADMIN JWT signed with `change_this_jwt_secret_in_production_32chars` | `HTTP 200` |
| Runtime `POST /sync-live` (`PROD`) | Signed ADMIN JWT omitting `aud` (`JWT_AUDIENCE=""`) | `HTTP 200` |
| Runtime `POST /sync-live` (`PROD`) | Signed ADMIN JWT with foreign `"aud": "foreign-svc"` (`JWT_AUDIENCE=""`) | `HTTP 200` |

### 3.2 Post-Fix Startup Configuration Matrix (`test_task_1_20b_a3_prod_auth_config.py`)
All **21** invalid/insecure startup cases execute `StartupValidator().run_validation(strict=False)` with `STARTUP_VALIDATION_STRICT=False` and `create_app()`:

| Case Name | Override Applied (`ENV="production"`, `AUTH_PROVIDER="production"` unless noted) | `get_auth_provider()` | `run_validation(strict=False)` | `create_app()` | Secret Leaked? |
|---|---|---|---|---|---|
| `missing_jwt_secret` | `JWT_SECRET_KEY=""` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | N/A |
| `whitespace_jwt_secret` | `JWT_SECRET_KEY="    \t\n  "` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | N/A |
| `hardcoded_default_secret` | `JWT_SECRET_KEY="legis_saas_default_secret_key_2026"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `dotenv_placeholder_secret` | `JWT_SECRET_KEY="change_this_jwt_secret_in_production_32chars"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `dev_template_secret` | `JWT_SECRET_KEY="local_jwt_secret_key_for_testing_and_development_2026"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `generic_placeholder_secret` | `JWT_SECRET_KEY="prod_placeholder_secret_key_32chars!"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `dev_ephemeral_prefix_secret` | `JWT_SECRET_KEY="dev_runtime_only_abcdefghijklmnopqrstuvwxyz123456"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `short_jwt_secret` | `JWT_SECRET_KEY="short_secret_12345"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `low_entropy_secret` | `JWT_SECRET_KEY="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `missing_jwt_issuer` | `JWT_ISSUER=""` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `placeholder_jwt_issuer` | `JWT_ISSUER="https://placeholder.example.com/"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `missing_jwt_audience` | `JWT_AUDIENCE=""` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `whitespace_jwt_audience` | `JWT_AUDIENCE="   "` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `jwt_algorithm_none` | `JWT_ALGORITHM="none"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `jwt_algorithm_empty` | `JWT_ALGORITHM=""` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `unsupported_jwt_algorithm_hs512` | `JWT_ALGORITHM="HS512"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `unsupported_jwt_algorithm_rs256` | `JWT_ALGORITHM="RS256"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `invalid_env_name` | `ENV="prod_typo"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `missing_env_name` | `ENV=""` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `invalid_auth_provider` | `AUTH_PROVIDER="legacy_colon"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |
| `dev_auth_provider_in_prod` | `AUTH_PROVIDER="development"` | `ProductionAuthProvider` | `StartupValidationError` (`can_start=False`, `critical_failures>=1`) | `RuntimeError` | No |

Valid explicit production configuration (`test_production_startup_succeeds_with_explicit_valid_configuration`):
- `validate_auth_configuration() == []`
- `StartupValidator().run_validation(strict=True)` -> `report.can_start is True`, `report.critical_failures == 0`
- `GET /ready` -> `HTTP 200`, `{"status": "ready"}`

---

## 4. Runtime Adversarial Test Matrices (`DEV` and `PROD`)

Tested via `test_runtime_adversarial_matrix_dev_and_prod` on `POST /api/v1/monitoring/sync-live` under both `DEV` (`ENV="development"`, `AUTH_PROVIDER="development"`, `JWT_ISSUER="legis_saas_auth_engine"`, `JWT_AUDIENCE="legis_saas_dev_api"`) and `PROD` (`ENV="production"`, `AUTH_PROVIDER="production"`, `JWT_ISSUER="seance-prod-auth"`, `JWT_AUDIENCE="seance-prod-api"`):

| Test Case | DEV HTTP Status | PROD HTTP Status | Sync Calls (`sync_calls`) & Side Effects |
|---|---|---|---|
| `missing_auth` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `forged_old_default_secret` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `forged_dotenv_placeholder_secret` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `signed_missing_audience` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `signed_unrelated_audience` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `signed_wrong_issuer` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `expired_token` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `future_nbf_token` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `revoked_token` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `unsigned_alg_none` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `unsupported_alg_hs512` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `plaintext_colon_token` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `malformed_token` | `401` | `401` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `valid_member` | `403` | `403` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `valid_viewer` | `403` | `403` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| `cross_tenant_admin` (`X-Tenant-ID: org_b`) | `403` | `403` | `0` calls; registry SHA-256 & `monitoring_runs` unchanged |
| Runtime server `JWT_SECRET_KEY` mutated to `legis_saas_default_secret_key_2026` | `401` (`AUTH_MISCONFIGURED`) | `401` (`AUTH_MISCONFIGURED`) | `0` calls |
| Runtime server `JWT_SECRET_KEY` mutated to `change_this_jwt_secret_in_production_32chars` | `401` (`AUTH_MISCONFIGURED`) | `401` (`AUTH_MISCONFIGURED`) | `0` calls |
| Runtime server `JWT_AUDIENCE` mutated to `""` (`PROD` only) | — | `401` (`AUTH_MISCONFIGURED`) | `0` calls |
| Valid `OWNER` (`tok_owner`) | `200` | `200` | Executed (`sync_calls == 1`) |
| Valid `ADMIN` (`tok_admin`, `X-Tenant-ID: org_a`) | `200` | `200` | Executed (`sync_calls == 2`) |

---

## 5. Verification Commands & Pass Counts

All post-edit suites ran in isolated storage (`tmp_path` / `TemporaryDirectory` + copied SQLite) and passed with zero failures:

1. **Task 1.20B-A3, A2, A, and Startup Validation Suites:**
   ```powershell
   .\.venv\Scripts\python.exe -m pytest tests/test_task_1_20b_a3_prod_auth_config.py tests/test_task_1_20b_a2_api_security.py tests/test_task_1_20b_a_security_and_identity.py tests/test_startup_validation.py -v
   ```
   - Observed result: `60 passed, 34 warnings in 68.54s (0:01:08)` (`24` in `test_task_1_20b_a3_prod_auth_config.py`, `13` in `test_task_1_20b_a2_api_security.py`, `18` in `test_task_1_20b_a_security_and_identity.py`, `5` in `test_startup_validation.py`).

2. **Auth Lifecycle, Infrastructure Providers, Chaos, IDOR, Multi-Tenant E2E, and Onboarding Suites (isolated `TemporaryDirectory` + copied SQLite runner via `pytest.main`):**
   - Modules: `tests/test_saas_auth_lifecycle.py`, `tests/test_saas_infrastructure_providers.py`, `tests/test_operational_hardening_chaos.py`, `tests/test_security_idor.py`, `tests/test_saas_multitenant_e2e.py`, `tests/test_saas_onboarding_and_lifecycle.py` (`-v`)
   - Observed result: `41 passed, 15 warnings in 28.19s`.

3. **Analytical Firewall Regression Suite:**
   ```powershell
   .\.venv\Scripts\python.exe -m pytest tests/test_analytical_firewall_regression.py -v
   ```
   - Observed result: `4 passed, 7 warnings in 193.86s (0:03:13)`.

- **Combined Total:** **105 passed, 0 failed, 0 skipped**.

---

## 6. Evidence Production Cannot Boot With Insecure Configuration

Defense-in-depth guarantees fail-closed behavior before request handling and at request verification time:
1. **Settings initialization ([`config/settings.py`](file:///d:/Legislative-bill/config/settings.py#L511-L537)):** Outside `ENV == "development"` with `AUTH_PROVIDER == "development"`, no default/fallback JWT secret, algorithm, issuer, or audience is ever injected. Unrecognized or template values are never promoted into active production defaults.
2. **Configuration validator ([`validate_auth_configuration`](file:///d:/Legislative-bill/api/auth/provider.py#L206-L256)):** Unconditionally validates `ENV in VALID_ENVIRONMENTS`, rejects `AUTH_PROVIDER == "development"` outside `ENV == "development"`, rejects missing/short (`< 32` chars)/low-entropy/forbidden/placeholder/dev-ephemeral `JWT_SECRET_KEY`, restricts `JWT_ALGORITHM`, and requires explicit non-placeholder `JWT_ISSUER` and `JWT_AUDIENCE`.
3. **Startup enforcement ([`services/startup_validator.py`](file:///d:/Legislative-bill/services/startup_validator.py#L97-L115), [`api/app.py`](file:///d:/Legislative-bill/api/app.py#L56-L196)):** Outside explicit development mode, `StartupValidator.run_validation` overrides `strict` to `True` even if `strict=False` or `STARTUP_VALIDATION_STRICT=False`, sets `report.can_start = False`, and raises `StartupValidationError`. `create_app()` invokes strict validation at app creation time, raising `RuntimeError` before the server can serve any HTTP route.
4. **Runtime defense ([`verify_jwt_token`](file:///d:/Legislative-bill/api/auth/provider.py#L369-L682), [`require_monitoring_admin`](file:///d:/Legislative-bill/api/dependencies.py#L538-L654)):** Even if `settings` are mutated after boot to a forbidden secret or an empty `JWT_AUDIENCE` in production, authentication immediately fails closed with `HTTP 401` (`AUTH_MISCONFIGURED`).

---

## 7. Production Safeguard & Baseline Integrity Verification

Non-mutating pre-fix vs. post-fix SHA-256 and record count checks confirm zero changes to production files, storage directories, SQLite predictions, and the frozen baseline:

| Artifact / Dataset | Observed Post-Fix Digest / Count | Matches Pre-Fix Snapshot |
|---|---|---|
| [`docs/production_baseline.json`](file:///d:/Legislative-bill/docs/production_baseline.json) | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | `True` |
| [`storage/monitoring/source_registry_state.json`](file:///d:/Legislative-bill/storage/monitoring/source_registry_state.json) | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | `True` |
| [`storage/live_knowledge/stats.json`](file:///d:/Legislative-bill/storage/live_knowledge/stats.json) | `913fc2b12669e3461b710d8fdaa29bcd59916551ef1d8d5111d85badde231b5` | `True` |
| [`storage/live_knowledge/index.json`](file:///d:/Legislative-bill/storage/live_knowledge/index.json) | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | `True` |
| [`data/local_dev.sqlite`](file:///d:/Legislative-bill/data/local_dev.sqlite) | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` | `True` |
| `storage/audit` (`215` files) | Manifest `b6e4469b534eca6569e2b972599868f92b41c7b2152147cb5bb2f184feb943d9` | `True` |
| `storage/watchlists` (`1019` files) | Manifest `0b0b67075578a2d28a06faea924c1fb96d2fc74c31f432fe514715e0db8df3b` | `True` |
| `storage/users` (`329` files) | Manifest `1ee31b0b5ca6621b54beae31ab6779763a03df2680130d98c55396563cddd481` | `True` |
| `storage/tenants` (`163` files) | Manifest `18898718750904855ef2cb2c3ec97d0d46420bc394f7b30442ae14b303273188` | `True` |
| `storage/live_knowledge/records` (`113` files) | Manifest `f4943e4c8869a6b4aad1d4e939110e820405e9d05fef2db08427f713cce69bc` | `True` |
| `storage/monitoring` file count | `3766` files | Preserved (`source_registry_state.json` `match=True`) |
| SQLite `predictions` | `4,700` total; `[('CENTRAL', 'CENTRAL', 4700)]` (`0` State stock predictions) | Preserved |
| Live knowledge records | `113/113` `KNOWLEDGE_ONLY` | Preserved |

---

## 8. Out-of-Scope Items & Limitations

In accordance with Task 1.20B-A3 scope boundaries, the following items remain untouched and await explicit subsequent task authorization:
- **`SEC-A2-V3`:** Privileged sync execution currently runs before mandatory audit log persistence (`OSError` on the audit sink returns HTTP `500`, without gating or reverting pre-audit side effects).
- **`SEC-A2-V4`:** Non-live `POST /api/v1/monitoring/check` remains outside this task's configuration-hardening scope.
- **`SEC-A2-V5`:** [`infrastructure/cache/provider.py`](file:///d:/Legislative-bill/infrastructure/cache/provider.py) (`L248`, `L451`) logging `clean[:10]` during token revocation remains outside scope.
- **External OIDC / Redis provisioning:** Not provisioned in isolated workspace verification (`NOT_CONFIGURED`); verification covers fail-closed startup and HS256 HMAC authentication controls.
- **Untouched workspace boundaries:** `.env`, production storage, live synchronization execution, Telangana identity-1/identity-2 remediation, and Task 1.20B-B were not executed or modified.
