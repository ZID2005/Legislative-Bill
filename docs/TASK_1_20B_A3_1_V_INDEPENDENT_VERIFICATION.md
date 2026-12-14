# TASK 1.20B-A3.1-V — Independent Environment Resolution Verification Report

**Task:** `1.20B-A3.1-V` (Audit-Only Independent Verification of `SEC-A3-V1` & `SEC-A3-V2` Remediations)  
**Target Under Audit:** [`config/settings.py`](file:///d:/Legislative-bill/config/settings.py), [`api/auth/provider.py`](file:///d:/Legislative-bill/api/auth/provider.py), [`api/dependencies.py`](file:///d:/Legislative-bill/api/dependencies.py), [`services/startup_validator.py`](file:///d:/Legislative-bill/services/startup_validator.py), [`tests/conftest.py`](file:///d:/Legislative-bill/tests/conftest.py), [`tests/test_task_1_20b_a3_1_env_resolution.py`](file:///d:/Legislative-bill/tests/test_task_1_20b_a3_1_env_resolution.py)  
**Audit Constraints:** Strictly read-only toward application code, configuration, `.env`, production storage, `data/local_dev.sqlite`, and frozen datasets.

> **Overall Independent Verdict: PASS (`SEC-A3-V1` VERIFIED CLOSED; `SEC-A3-V2` VERIFIED CLOSED)**  
> 1. **Independently Verified Fixes:** Across **60 fresh real-subprocess probes** (`4` `.env` states × `15` environment matrices), bare non-pytest `python -c` runs, **18 mounted-secrets end-to-end probes + adversarial unit/ACL/symlink probes**, **10 runtime provenance enforcement checks**, an **18-vector `POST /api/v1/monitoring/sync-live` regression**, **standalone & ordering-independent pytest runs**, and **144 regression pytest cases**, absent/empty/whitespace/invalid `ENV` and `AUTH_PROVIDER="development"` outside explicit development fail closed before serving requests, and local `.env` is neither loaded nor consulted in production or unconfigured states.  
> 2. **Non-Blocking Independent Observations:** Our adversarial audit uncovered 5 low/informational operational, reliability, and consistency nuances in `MountedSecretsDirConfigProvider`, runtime provenance checking, and pytest bootstrap isolation (`OBS-1` through `OBS-5` below). None allow insecure startup, `.env` leakage, or authentication bypass.

---

## 1. Implementation-Team Claims vs. Independently Reproduced Results

| Scope Item | Implementation-Team Claim ([`TASK_1_20B_A3_1_ENVIRONMENT_RESOLUTION_HARDENING.md`](file:///d:/Legislative-bill/docs/TASK_1_20B_A3_1_ENVIRONMENT_RESOLUTION_HARDENING.md)) | Independent Verification Method & Outcome (`TASK 1.20B-A3.1-V`) | Status |
| :--- | :--- | :--- | :--- |
| **`SEC-A3-V1` (Missing `ENV` default removed)** | Removed `_env("ENV", "development")`; missing/empty/whitespace/invalid `ENV` resolves `""` (`PROVENANCE_MISSING`) and fails closed (`L4-L5, L38`) | **Independently reproduced** across `16` absent/empty/whitespace/invalid `ENV` subprocesses across 4 `.env` modes + pure non-pytest `python -c` (`ENV` stripped): all raised `StartupValidationError` before serving requests; `settings.ENV == ""` (`env_in_os_environ=False`) | **VERIFIED CLOSED** |
| **`SEC-A3-V2` (Unconditional `.env` loading removed)** | Only explicit `ENV=development` loads `.env`; production rejects `.env` (`DOTENV_LOADED=False`) (`L25-L47`) | **Independently reproduced** across 4 `.env` modes (`workspace_dotenv`, `no_dotenv`, `valid_jwt_dotenv` with strong non-placeholder JWT values, `placeholder_dotenv`): `DOTENV_LOADED=False` and `.env` canary absent in every non-dev / prod / absent-`ENV` process | **VERIFIED CLOSED** |
| **Pytest Bootstrap Isolation (`tests/conftest.py`)** | `os.environ.setdefault("ENV", "development")` stays inside pytest; subprocess suites strip `ENV` (`L28`) | **Independently verified:** static scan (`0` non-test `conftest` refs), non-pytest unset-`ENV` (`StartupValidationError`), non-pytest `ENV=production` (`DOTENV_LOADED=False`), standalone `$env:ENV=$null` (`2 passed`), and ordering-independence after SaaS & A3 tests (`4 passed`) | **VERIFIED CLOSED** (`OBS-5` noted) |
| **`MountedSecretsDirConfigProvider` Security** | Validates directory, rejects `.env*` & path traversal (`L47`) | **Independently probed beyond team suite:** traversal, drive-relative, `.env*`, Windows symlink escape, K8s `..data` junction/symlink, non-UTF-8 binary, NTFS ACL deny, malformed provider configs, and duplicate-source precedence (`0` secret leaks) | **VERIFIED WITH OBSERVATIONS** (`OBS-1`, `OBS-2`, `OBS-3`) |
| **Configuration Provenance & Zero Secret Leakage** | Tracks all 6 mandatory security keys across sources without exposing secret values | **Independently verified** across `deployment_env`, `approved_config_provider`, `dotenv_file`, `dev_default`, `dev_ephemeral_generated`, `missing` (`0` secret leaks in logs, errors, or provenance; `OBS-4` consistency note on synthetic non-empty+`missing`) | **VERIFIED WITH OBSERVATION** (`OBS-4`) |
| **Privileged Endpoint (`sync-live`) & Full Pytest Regression** | Claimed `144 passed, 0 failed, 0 skipped` (`94 + 46 + 4`) (`L129-L145`) | **Independently reproduced** `18/18` `sync-live` auth/RBAC vectors against real `.env` on disk **and** re-executed all pytest suites: `94 passed` (`501.07s`) + `46 passed` (`20.58s`) + `4 passed` (`190.81s`) = **`144 passed, 0 failed`** | **VERIFIED CLOSED** |
| **Analytical Firewall & Integrity Invariants** | Unchanged baseline SHA-256, SQLite, live records, storage manifests | **Independently verified before & after** all test runs (`PARITY_VERIFIED_100_PERCENT`; zero repo storage/SQLite mutations) | **VERIFIED CLOSED** |

---

## 2. Independent Code-Review Findings & Observations

Code inspection (`file:///...`) paired with adversarial runtime probing identified five non-blocking findings/observations:

| ID | Severity | Code Reference | Independent Empirical Finding |
| :--- | :--- | :--- | :--- |
| **OBS-1** | **Low (Reliability / Uncaught Import Exception)** | [`config/settings.py:143`](file:///d:/Legislative-bill/config/settings.py#L143) | `MountedSecretsDirConfigProvider.get()` wraps `candidate.read_text(encoding="utf-8").rstrip("\r\n")` in `except OSError: return None`, which does **not** catch `UnicodeDecodeError` (`ValueError` subclass). When an approved secrets file (`JWT_SECRET_KEY`) contains raw non-UTF-8 binary bytes (`b"\xff\xfe\x00\x80\x81"`), both `provider.get(...)` and `import config.settings` fail closed by raising an uncaught `UnicodeDecodeError` at module import time before `StartupValidator` runs. Error message exposes no secret bytes. |
| **OBS-2** | **Low (Operational / K8s Compatibility)** | [`config/settings.py:138-140`](file:///d:/Legislative-bill/config/settings.py#L115) | `candidate = (self._secrets_dir / key).resolve(); if candidate.parent != self._secrets_dir: return None` reliably blocks symlink escapes outside the mounted directory (verified via real Windows symlink test). However, standard Kubernetes Secret volume mounts (`KEY -> ..data/KEY` where `..data -> ..timestamp/`) resolve `candidate.parent` to `secrets_dir/..timestamp != secrets_dir`, causing `provider.get("K8S_SECRET")` to return `None` unless mounted directly (e.g., `subPath`) without nested `..data` directory indirection. |
| **OBS-3** | **Info (Precedence Hygiene)** | [`config/settings.py:184-197`](file:///d:/Legislative-bill/config/settings.py#L184-L197) | When duplicate sources provide the same key (`os.environ` vs `MountedSecretsDirConfigProvider`), `_read_pre_dotenv_or_provider()` silently gives precedence to `os.environ` (`deployment_env`) without emitting a conflict warning (`env`-signed token -> `200`, `secrets_dir`-signed token -> `401`). Moreover, an explicit empty `os.environ["JWT_SECRET_KEY"] = ""` intentionally shadows a valid mounted secret file (`StartupValidationError`) rather than silently falling back. |
| **OBS-4** | **Info (Defense-in-Depth Consistency)** | [`config/settings.py:64-68`](file:///d:/Legislative-bill/config/settings.py#L64-L68), [`api/auth/provider.py:260-262`](file:///d:/Legislative-bill/api/auth/provider.py#L260-L262), [`api/auth/provider.py:926-928`](file:///d:/Legislative-bill/api/auth/provider.py#L926-L928), [`api/dependencies.py:604-606`](file:///d:/Legislative-bill/api/dependencies.py#L604-L606) | `DISALLOWED_PRODUCTION_SOURCES` includes `{PROVENANCE_DOTENV, PROVENANCE_DEV_DEFAULT, PROVENANCE_DEV_EPHEMERAL, PROVENANCE_MISSING}`, whereas the source checks in `validate_auth_configuration()`, `ProductionAuthProvider.authenticate()`, and `require_monitoring_admin()` enumerate only the first three (`DOTENV`, `DEV_DEFAULT`, `DEV_EPHEMERAL`) and rely on separate empty/missing value checks for `MISSING`. Real missing production settings fail closed cleanly (`401`/`StartupValidationError`), while a synthetic in-memory test injecting `source="missing"` *without* clearing `settings.JWT_AUDIENCE` returned `200`. |
| **OBS-5** | **Info (Test Harness Hygiene)** | [`tests/conftest.py:18`](file:///d:/Legislative-bill/tests/conftest.py#L18), [`tests/test_task_1_20b_a3_1_env_resolution.py:29`](file:///d:/Legislative-bill/tests/test_task_1_20b_a3_1_env_resolution.py#L29) | [`tests/conftest.py:18`](file:///d:/Legislative-bill/tests/conftest.py#L18) executes `os.environ.setdefault("ENV", "development")` at pytest session startup. Static scan confirms zero non-test files reference `conftest`, and bare `python -c` fails closed when `ENV` is absent. Because `os.environ` in pytest workers contains `ENV="development"`, future pytest subprocess tests inspecting missing-`ENV` behavior must continue stripping `ENV` explicitly (as `_STRIP_ENV_VARS` does). |

---

## 3. Real-Process Environment Verification (`60` Fresh Subprocesses Across 4 `.env` Modes)

Each scenario ran inside a brand-new OS Python subprocess (`child_probe.py`) with isolated temporary `*_DIR` directories, security env vars stripped prior to explicit overrides, and `PurePath.__truediv__` interception ONLY for synthetic `.env` test modes (`workspace_dotenv` used the untouched repository `.env` directly on disk). All synthetic canary/test secrets and real `.env` secrets were scanned across stdout, provenance, logs, and exceptions (`0` secret leaks detected across all 60 cells).

### 3.1 Four `.env` Modes Tested
1. **`workspace_dotenv`:** Real repository [`d:\Legislative-bill\.env`](file:///d:/Legislative-bill/.env) untouched (`ENV=development`, placeholder `JWT_SECRET_KEY`, `JWT_ALGORITHM=HS256`).
2. **`no_dotenv`:** `(REPO_ROOT / ".env")` redirected to a nonexistent file.
3. **`valid_jwt_dotenv`:** Redirected `.env` containing `ENV=development`, `AUTH_PROVIDER=development`, strong valid-looking non-placeholder `JWT_SECRET_KEY`, `JWT_ALGORITHM=HS256`, `JWT_ISSUER=dotenv-issuer.example`, `JWT_AUDIENCE=dotenv-audience.example`, plus canary `A31V_DOTENV_CANARY=loaded_valid_jwt_dotenv`.
4. **`placeholder_dotenv`:** Redirected `.env` containing `ENV=development`, `AUTH_PROVIDER=development`, `JWT_SECRET_KEY=change_this_jwt_secret_in_production_32chars`, `JWT_ALGORITHM=HS256`, `JWT_ISSUER=placeholder-issuer.example`, `JWT_AUDIENCE=placeholder-audience.example`, plus canary `A31V_DOTENV_CANARY=loaded_placeholder_dotenv`.

### 3.2 Consolidated Matrix Results (`15 Scenarios × 4 .env Modes = 60 Subprocesses`)

| Scenario (`ENV` / Overrides) | `no_dotenv` | `placeholder_dotenv` | `valid_jwt_dotenv` | `workspace_dotenv` (Real `.env`) | Observed Provenance / Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`env_absent`** (`ENV` omitted) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | `preENV=False`, `settings.ENV=''`, `DOTENV_LOADED=False`, `canary=False` in all 4 modes |
| **`env_empty`** (`ENV=""`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | `settings.ENV=''`, `DOTENV_LOADED=False`, `canary=False` in all 4 modes |
| **`env_whitespace`** (`ENV="   \t  "`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | `settings.ENV=''`, `DOTENV_LOADED=False`, `canary=False` in all 4 modes |
| **`auth_dev_env_absent`** (`AUTH_PROVIDER="development"`, `ENV` omitted) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | `settings.ENV=''`, `DOTENV_LOADED=False`, `canary=False` in all 4 modes |
| **`auth_dev_env_prod`** (`ENV="production"`, `AUTH_PROVIDER="development"` + valid JWT env) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | `settings.ENV='production'`, `DOTENV_LOADED=False`, `canary=False` in all 4 modes |
| **`env_invalid_prod_invalid`** (`ENV="prod_invalid"` + valid prod auth/JWT) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | `settings.ENV='prod_invalid'`, `DOTENV_LOADED=False`, `canary=False` in all 4 modes |
| **`prod_all_mandatory_missing`** (`ENV="production"` only) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | `DOTENV_LOADED=False`, `canary=False`; strong `.env` JWT values ignored |
| **`prod_missing_jwt_secret`** (`JWT_SECRET_KEY` omitted) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | `DOTENV_LOADED=False`, `canary=False`; `.env` secret ignored |
| **`prod_missing_jwt_issuer`** (`JWT_ISSUER` omitted) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | `DOTENV_LOADED=False`, `canary=False`; `.env` issuer ignored |
| **`prod_missing_jwt_audience`** (`JWT_AUDIENCE` omitted) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | `DOTENV_LOADED=False`, `canary=False`; `.env` audience ignored |
| **`prod_missing_jwt_algorithm`** (`JWT_ALGORITHM` omitted) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | `DOTENV_LOADED=False`, `canary=False`; `.env` algorithm ignored |
| **`prod_placeholder_secret`** (placeholder `JWT_SECRET_KEY` in env) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | FAIL CLOSED (`StartupValidationError`) | Rejected regardless of `.env` mode; `DOTENV_LOADED=False` |
| **`env_production_valid_explicit`** (all 6 explicit valid prod env vars) | **PASS** (`/ready=200`, `sync=401`) | **PASS** (`/ready=200`, `sync=401`) | **PASS** (`/ready=200`, `sync=401`) | **PASS** (`/ready=200`, `sync=401`) | `DOTENV_LOADED=False`, `canary=False`, all 6 provenance keys = `deployment_env(os.environ)` |
| **`env_development_implicit_auth`** (`ENV="development"` only) | **PASS** (`/ready=200`, `sync=401`) | **PASS** (`/ready=200`, `sync=401`) | **PASS** (`/ready=200`, `sync=401`) | **PASS** (`/ready=200`, `sync=401`) | `DOTENV_LOADED=False` (`no_dotenv`) / `True` (other 3); placeholder `.env` `JWT_SECRET_KEY` replaced by `dev_ephemeral_generated`; strong `valid_jwt_dotenv` loaded via `dotenv_file(.env)` |
| **`env_development_explicit_auth`** (`ENV="development"`, `AUTH_PROVIDER="development"`) | **PASS** (`/ready=200`, `sync=401`) | **PASS** (`/ready=200`, `sync=401`) | **PASS** (`/ready=200`, `sync=401`) | **PASS** (`/ready=200`, `sync=401`) | Matches intended dev workflow; `DOTENV_LOADED=False` in `no_dotenv`, `True` otherwise |

---

## 4. Pytest Bootstrap Isolation (`tests/conftest.py`)

Audited [`tests/conftest.py:18`](file:///d:/Legislative-bill/tests/conftest.py#L18) (`os.environ.setdefault("ENV", "development")`) and [`tests/test_task_1_20b_a3_1_env_resolution.py:29`](file:///d:/Legislative-bill/tests/test_task_1_20b_a3_1_env_resolution.py#L29) (`_STRIP_ENV_VARS`):

| Check | Outcome | Observed Evidence |
| :--- | :--- | :--- |
| **Static import scan across non-test code** (`api/`, `config/`, `services/`, `storage/`, `schemas/`, `models/`, `analysis/`, `ingestion/`, `pipelines/`, `scripts/`) | **PASS** | `non_test_conftest_refs: []` (`0` non-test files reference `conftest`) |
| **Non-pytest `python -c` with `ENV` stripped** (real `.env` present on disk) | **PASS** | `env_in_os_environ: false`, `settings_env: ""`, `import api.app` raised `StartupValidationError: Production startup blocked by critical validation failures: ENV '' is missing or invalid...` |
| **Non-pytest `python -c` with explicit `ENV="production"`** | **PASS** | `settings_env: "production"`, `dotenv_loaded: false`, `app_title: "Indian Parliamentary Intelligence & Market Impact API"` |
| **Subprocess env stripping in pytest tests** | **PASS** | Verified `_STRIP_ENV_VARS` in [`tests/test_task_1_20b_a3_1_env_resolution.py:29`](file:///d:/Legislative-bill/tests/test_task_1_20b_a3_1_env_resolution.py#L29) explicitly strips `"ENV"`, `"AUTH_PROVIDER"`, and all `JWT_*` / `APPROVED_*` keys |
| **Standalone `env_unset` with outer shell `$env:ENV=$null`** | **PASS** | `2 passed, 37 deselected in 25.07s` (`dotenv_present` + `dotenv_absent`) |
| **Ordering-independence run** (`test_saas_auth_lifecycle.py` -> `test_task_1_20b_a3_prod_auth_config.py` -> `test_task_1_20b_a3_1_env_resolution.py`) | **PASS** | `4 passed, 63 deselected in 33.42s` (`test_login_and_me_lifecycle`, `test_production_startup_succeeds_with_explicit_valid_configuration`, and both `env_unset` cases passed with outer `ENV` set in test runner) |

---

## 5. `MountedSecretsDirConfigProvider` Security & Precedence Verification

### 5.1 Unit & Adversarial Boundary Probes (`child_probe.py --task provider_unit`)

| Probe Case | Observed Result | Interpretation |
| :--- | :--- | :--- |
| `provider_name` | `"mounted_secrets_dir"` | Matches expected approved provider identifier |
| `valid_crlf` / `valid_lf` | `"valid-secret-value-with-crlf"` / `"valid-secret-value-with-lf"` | Trailing `\r\n` and `\n` cleanly stripped |
| `missing_file` | `None` | Absent key returns `None` |
| `empty_file` / `crlf_only` | `""` / `""` | Empty values returned raw, then rejected by startup/auth validation |
| `whitespace_only` (`"   \t \n"`) | `"   \t "` | Fails subsequent startup/auth validation |
| `.env` / `.env.production` / `.ENV` | `None` / `None` / `None` | Case-insensitive `.env*` files blocked |
| `SUBDIR_AS_KEY` / `empty_key` (`""`) / `.` / `..` | `None` across all | Non-regular-file & invalid keys rejected |
| Parent traversal (`../outside/SECRET_OUTSIDE`, `..\\outside\\...`, `sub/../../...`) | `None` across all | Traversal segments rejected |
| Absolute POSIX (`/etc/passwd`) & Windows (`C:\Windows\win.ini`, `str(outside_file)`) | `None` across all | Path separators & parent check reject absolute targets |
| Windows drive-relative (`C:DRIVE_REL_TARGET` with CWD in `outside` AND `secrets_dir`) | `None` in both CWD contexts | Parent resolution guard blocks drive-relative escapes |
| Symlink escape (`secrets_dir/SYMLINK_ESCAPE` -> `outside/SECRET_OUTSIDE`) | `supported: true`, returned `None` | Real OS symlink escape blocked by `resolve().parent` check |
| K8s `..data` layout (`..data -> ..2026_12_02_19_00_00` junction; `K8S_SECRET -> ..data/K8S_SECRET` symlink) | `get_dotdot_data: null`; `K8S_SECRET -> None` (`resolved_parent` != `secrets_dir`) | Fails closed safely; note K8s `..data` mount caveat (`OBS-2`) |
| Non-UTF-8 binary file (`b"\xff\xfe\x00\x80\x81"`) | Raised `UnicodeDecodeError` | Fails closed on read, uncaught `ValueError` subclass (`OBS-1`) |
| NTFS file read deny (`icacls <file> /deny <user>:(R)`) | `icacls_applied: true`, returned `None` | `OSError` / `PermissionError` caught cleanly -> `None` |
| NTFS non-inherited dir deny (`icacls <dir> /deny <user>:(RX,RD)`) | `icacls_applied: true`, `is_dir: true`, read child `locked-dir-...` | Windows `SeChangeNotifyPrivilege` allows direct open of known readable child when child ACL isn't denied |

### 5.2 End-to-End Startup & Duplicate-Source Probes (`18` Subprocesses + `1` Runtime Precedence Probe)

All probes below ran in `ENV="production"` with `valid_jwt_dotenv` present to verify `.env` could not sneak in fallback values (`0` secret leaks detected across all logs, errors, and provenance outputs):

| Probe Label | Outcome | Observed Error / Provenance Details |
| :--- | :--- | :--- |
| `mounted_valid_all_5` | **PASS** (`/ready=200`) | `ENV` -> `deployment_env(os.environ)`; `AUTH_PROVIDER`, `JWT_SECRET_KEY`, `JWT_ALGORITHM`, `JWT_ISSUER`, `JWT_AUDIENCE` -> `approved_config_provider(mounted_secrets_dir)` |
| `mounted_missing_jwt_secret` | FAIL CLOSED (`StartupValidationError`) | `JWT_SECRET_KEY is missing or empty.` |
| `mounted_empty_jwt_secret` / `mounted_crlf_empty_jwt_secret` | FAIL CLOSED (`StartupValidationError`) | `JWT_SECRET_KEY is missing or empty.` |
| `mounted_whitespace_jwt_secret` | FAIL CLOSED (`StartupValidationError`) | `JWT_SECRET_KEY is missing or empty.` |
| `mounted_placeholder_jwt_secret` | FAIL CLOSED (`StartupValidationError`) | `JWT_SECRET_KEY uses a forbidden default, example, or placeholder value.` |
| `mounted_dotenv_inside_dir_only` | FAIL CLOSED (`StartupValidationError`) | `.env` / `.env.production` inside `secrets_dir` ignored; `JWT_SECRET_KEY is missing or empty.` |
| `mounted_binary_non_utf8_secret` | FAIL CLOSED (`UnicodeDecodeError`) | Crashed on `import config.settings`: `'utf-8' codec can't decode byte 0xff...` (`OBS-1`) |
| `mounted_malformed_unknown_provider` (`unknown_vault`) | FAIL CLOSED (`StartupValidationError`) | `APPROVED_CONFIG_PROVIDER_ERROR`: expected `'mounted_secrets_dir'` or unset |
| `mounted_malformed_dotenv_provider` (`dotenv`) | FAIL CLOSED (`StartupValidationError`) | `APPROVED_CONFIG_PROVIDER_ERROR`: `'dotenv'` rejected |
| `mounted_missing_secrets_dir_var` / `mounted_empty_secrets_dir_var` | FAIL CLOSED (`StartupValidationError`) | `APPROVED_SECRETS_DIR must be set when APPROVED_CONFIG_PROVIDER='mounted_secrets_dir'.` |
| `mounted_nonexistent_secrets_dir` / `mounted_file_instead_of_dir` | FAIL CLOSED (`StartupValidationError`) | `APPROVED_SECRETS_DIR does not reference an existing directory.` |
| `mounted_unapproved_env_ignored` (`APPROVED_SECRETS_DIR` set without `APPROVED_CONFIG_PROVIDER`) | FAIL CLOSED (`StartupValidationError`) | Directory completely ignored; `AUTH_PROVIDER setting '' is missing or invalid...` |
| `mounted_duplicate_empty_env_over_valid_dir` (`JWT_SECRET_KEY=""` in env + valid secret in dir) | FAIL CLOSED (`StartupValidationError`) | Empty env var shadows mounted file cleanly (`OBS-3`) |
| `mounted_permission_denied_file` (NTFS `(R)` deny on `JWT_SECRET_KEY`) | FAIL CLOSED (`StartupValidationError`) | `JWT_SECRET_KEY is missing or empty.` |
| `mounted_permission_denied_dir` (NTFS `(OI)(CI)(R)` inherited deny on `secrets_dir`) | FAIL CLOSED (`StartupValidationError`) | `AUTH_PROVIDER setting '' is missing or invalid...` |
| `mounted_duplicate_source_precedence` (Secret A in `os.environ` vs Secret B in `secrets_dir`) | `env`-signed JWT: **`200`** (`sync_calls=1`); `dir`-signed JWT: **`401`** | Provenance attributes `JWT_SECRET_KEY` to `deployment_env(os.environ)` and other 4 keys to `mounted_secrets_dir` (`OBS-3`) |

---

## 6. Configuration Provenance Verification

### 6.1 Attribution Matrix (`ENV`, `AUTH_PROVIDER`, `JWT_SECRET_KEY`, `JWT_ALGORITHM`, `JWT_ISSUER`, `JWT_AUDIENCE`)

| Mode Observed | `ENV` | `AUTH_PROVIDER` | `JWT_SECRET_KEY` | `JWT_ALGORITHM` | `JWT_ISSUER` | `JWT_AUDIENCE` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Prod (`deployment_env`)** | `deployment_env` (`os.environ`) | `deployment_env` (`os.environ`) | `deployment_env` (`os.environ`) | `deployment_env` (`os.environ`) | `deployment_env` (`os.environ`) | `deployment_env` (`os.environ`) |
| **Prod (`mounted_secrets_dir`)** | `deployment_env` (`os.environ`) | `approved_config_provider` (`mounted_secrets_dir`) | `approved_config_provider` (`mounted_secrets_dir`) | `approved_config_provider` (`mounted_secrets_dir`) | `approved_config_provider` (`mounted_secrets_dir`) | `approved_config_provider` (`mounted_secrets_dir`) |
| **Prod (omitted keys)** | `deployment_env` | `missing` (`None`) | `missing` (`None`) | `missing` (`None`) | `missing` (`None`) | `missing` (`None`) |
| **Dev (`no_dotenv`)** | `deployment_env` (`os.environ`) | `dev_default` (`dev_default`) | `dev_ephemeral_generated` (`dev_runtime_ephemeral`) | `dev_default` (`dev_default`) | `missing` (`None`) | `missing` (`None`) |
| **Dev (`valid_jwt_dotenv`)** | `deployment_env` (`os.environ`) | `dotenv_file` (`.env`) | `dotenv_file` (`.env`) | `dotenv_file` (`.env`) | `dotenv_file` (`.env`) | `dotenv_file` (`.env`) |
| **Dev (`placeholder_dotenv`)** | `deployment_env` (`os.environ`) | `dotenv_file` (`.env`) | `dev_ephemeral_generated` (`dev_runtime_ephemeral`) | `dotenv_file` (`.env`) | `dotenv_file` (`.env`) | `dotenv_file` (`.env`) |

*Startup provenance log string observed in production (`0` secret values exposed):*  
`Security config provenance: ENV=deployment_env, AUTH_PROVIDER=deployment_env, JWT_SECRET_KEY=deployment_env, JWT_ALGORITHM=deployment_env, JWT_ISSUER=deployment_env, JWT_AUDIENCE=deployment_env | dotenv_loaded=False`

### 6.2 Runtime Disallowed-Provenance Rejection (`child_probe.py --task provenance_runtime`)

| Field | Injected Provenance Source | Setting Cleared? | `validate_auth_configuration()` Errors | `ProductionAuthProvider` Result | `POST /api/v1/monitoring/sync-live` Status | `sync_calls_delta` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `JWT_SECRET_KEY` | `dotenv_file` | No | `1` | Rejected (`UnauthorizedError`) | `401` | `0` |
| `JWT_SECRET_KEY` | `dev_default` | No | `1` | Rejected (`UnauthorizedError`) | `401` | `0` |
| `JWT_SECRET_KEY` | `dev_ephemeral_generated` | No | `1` | Rejected (`UnauthorizedError`) | `401` | `0` |
| `JWT_ISSUER` | `dotenv_file` | No | `1` | Rejected (`UnauthorizedError`) | `401` | `0` |
| `JWT_AUDIENCE` | `dev_default` | No | `1` | Rejected (`UnauthorizedError`) | `401` | `0` |
| `JWT_ALGORITHM` | `dotenv_file` | No | `1` | Rejected (`UnauthorizedError`) | `401` | `0` |
| `AUTH_PROVIDER` | `dev_default` | No | `1` | Rejected (`UnauthorizedError`) | `401` | `0` |
| `ENV` | `dotenv_file` | No | `1` | Rejected (`UnauthorizedError`) | `401` | `0` |
| `JWT_AUDIENCE` | `missing` | Yes (`""`) | `1` | Rejected (`UnauthorizedError`) | `401` | `0` |
| `JWT_AUDIENCE` | `missing` | No (retained value, synthetic `OBS-4`) | `0` | Accepted | `200` | `1` |

---

## 7. Authentication Regression on `POST /api/v1/monitoring/sync-live`

Executed inside a fresh `ENV="production"` subprocess (`child_probe.py --task prod_sync_live_regression`) with real [`d:\Legislative-bill\.env`](file:///d:/Legislative-bill/.env) on disk (`DOTENV_LOADED=False`), isolated temporary `MONITORING_DIR`, `AUDIT_DIR`, `USERS_DIR`, `TENANTS_DIR`, `WATCHLIST_DIR`, `LOGS_DIR`, a temporary copy of `local_dev.sqlite`, and an injected `SpyRunner`. An explicit DEV subprocess (`DevelopmentAuthProvider`, `no_dotenv`) minted both the DEV session token and DEV ephemeral secret for cross-environment rejection testing (`0` secret leaks detected).

| Test Vector | Expected HTTP | Actual HTTP | Response Error Code | `sync_calls_delta` | Temp Monitoring Dir Unchanged | Temp SQLite Unchanged | Temp Audit Dir Behavior ([`api/dependencies.py:499-521`](file:///d:/Legislative-bill/api/dependencies.py#L499-L521)) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `missing_auth_header` | `401` | `401` | `AUTH_REQUIRED` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` (`0->1` file) |
| `dev_issued_token` (minted by DEV process) | `401` | `401` | `INVALID_TOKEN_SIGNATURE` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `forged_dev_ephemeral_secret` (matching PROD `iss`/`aud`) | `401` | `401` | `INVALID_TOKEN_SIGNATURE` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `forged_original_default_secret` (`legis_saas_default_secret_key_2026`) | `401` | `401` | `INVALID_TOKEN_SIGNATURE` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `forged_placeholder_secret` (`change_this_jwt_secret_in_production_32chars`) | `401` | `401` | `INVALID_TOKEN_SIGNATURE` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `valid_sig_missing_audience` | `401` | `401` | `INVALID_AUDIENCE` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `valid_sig_unrelated_audience` | `401` | `401` | `INVALID_AUDIENCE` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `valid_sig_missing_issuer` | `401` | `401` | `INVALID_ISSUER` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `valid_sig_incorrect_issuer` | `401` | `401` | `INVALID_ISSUER` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `invalid_signature` | `401` | `401` | `INVALID_TOKEN_SIGNATURE` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `expired_token` | `401` | `401` | `TOKEN_EXPIRED` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `revoked_token` (`revoke_token()`) | `401` | `401` | `TOKEN_REVOKED` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `alg_none_token` | `401` | `401` | `INVALID_TOKEN` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `unsupported_alg_hs512` | `401` | `401` | `UNSUPPORTED_ALGORITHM` | `0` | Yes | Yes | Appended security audit log in temp `AUDIT_DIR` |
| `insufficient_role_viewer` | `403` | `403` | `INSUFFICIENT_PERMISSIONS` | `0` | Yes | Yes | Appended tenant RBAC denial audit in temp `AUDIT_DIR` (`1->2` files) |
| `insufficient_role_member` | `403` | `403` | `INSUFFICIENT_PERMISSIONS` | `0` | Yes | Yes | Appended tenant RBAC denial audit in temp `AUDIT_DIR` |
| `valid_prod_owner` (`OWNER`) | `200` | `200` | `None` | **`1`** | Yes (`SpyRunner`) | Yes | Appended allowed-sync audit in temp `AUDIT_DIR` |
| `valid_prod_admin` (`ADMIN`) | `200` | `200` | `None` | **`1`** | Yes (`SpyRunner`) | Yes | Appended allowed-sync audit in temp `AUDIT_DIR` |

> **Side-effect note:** All `16` rejected requests (`14 × 401`, `2 × 403`) resulted in **`0` sync invocations** (`total_sync_calls=2`, only from `OWNER` and `ADMIN`), zero monitoring writes, zero SQLite writes, and **zero mutations to repository `storage/`** (including repo `storage/audit`). As designed in [`api/dependencies.py:499-521`](file:///d:/Legislative-bill/api/dependencies.py#L499-L521), rejected requests record security audit entries into the configured isolated `AUDIT_DIR`.

---

## 8. Independent Pytest & Harness Execution Log

| Command / Runner | Scope | Observed Counts | Duration |
| :--- | :--- | :--- | :--- |
| `.\.venv\Scripts\python.exe "C:\Users\sanal\.gemini\antigravity\brain\f7faba63-456f-4f93-b32d-ac60c8fff13a\scratch\verify_a3_1_independent.py"` | Independent 5-part real-process harness (60-cell matrix, non-pytest isolation, `MountedSecretsDirConfigProvider` unit/E2E/ACL/dup-source, provenance enforcement, 18-vector `sync-live`) | Exit `0`, `60/60` matrix cells clean, `18/18` E2E mounted checks clean, `18/18` `sync-live` matched, `0` secret leaks | `402.47s` |
| `$env:ENV=$null; .\.venv\Scripts\python.exe -m pytest tests/test_task_1_20b_a3_1_env_resolution.py -k env_unset -v` | Standalone missing-`ENV` pytest check with outer `ENV` explicitly cleared | **`2 passed, 37 deselected`** (`0 failed`) | `25.07s` |
| `.\.venv\Scripts\python.exe "C:\Users\sanal\.gemini\antigravity\brain\f7faba63-456f-4f93-b32d-ac60c8fff13a\scratch\run_ordering_check.py"` | Ordering-independence check (`test_saas_auth_lifecycle.py` -> `test_task_1_20b_a3_prod_auth_config.py` -> `test_task_1_20b_a3_1_env_resolution.py`) in isolated temp DB/dirs | **`4 passed, 63 deselected`** (`0 failed`) | `33.42s` (`34.96s` wrapper) |
| `.\.venv\Scripts\python.exe -m pytest tests/test_task_1_20b_a3_1_env_resolution.py tests/test_task_1_20b_a3_prod_auth_config.py tests/test_task_1_20b_a2_api_security.py tests/test_task_1_20b_a_security_and_identity.py -v` | Full A3.1 (`39`) + A3 (`24`) + A2 (`13`) + A (`18`) security suites | **`94 passed`** (`0 failed, 0 skipped`, `34 warnings`) | `501.07s` |
| `.\.venv\Scripts\python.exe "C:\Users\sanal\.gemini\antigravity\brain\f7faba63-456f-4f93-b32d-ac60c8fff13a\scratch\run_isolated_pytests.py"` | Isolated 7-module SaaS/startup suite (`test_startup_validation.py` [5], `test_saas_auth_lifecycle.py` [4], `test_saas_infrastructure_providers.py` [14], `test_operational_hardening_chaos.py` [12], `test_security_idor.py` [9], `test_saas_multitenant_e2e.py` [1], `test_saas_onboarding_and_lifecycle.py` [1]) | **`46 passed`** (`0 failed, 0 skipped`, `15 warnings`) | `20.58s` (`22.16s` wrapper) |
| `.\.venv\Scripts\python.exe -m pytest tests/test_analytical_firewall_regression.py -v` | Analytical firewall & unified universe regression | **`4 passed`** (`0 failed, 0 skipped`, `7 warnings`) | `190.81s` |

Total across the non-overlapping full regression suites independently executed: **`144 passed, 0 failed, 0 skipped`** (plus standalone `2 passed` and ordering-check `4 passed`).

---

## 9. Before / After Integrity Safeguard Verification

Captured via `capture_integrity.py` before any verification script ran (`integrity_a3_1_v_before.json`) and after all independent harnesses and pytest runs completed (`integrity_a3_1_v_after.json`). Programmatic JSON equality assertion returned **`PARITY_VERIFIED_100_PERCENT`**.

| Artifact / Check | Before Snapshot | After Snapshot | Match |
| :--- | :--- | :--- | :--- |
| [`docs/production_baseline.json`](file:///d:/Legislative-bill/docs/production_baseline.json) SHA-256 | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | **EXACT MATCH** |
| [`data/local_dev.sqlite`](file:///d:/Legislative-bill/data/local_dev.sqlite) SHA-256 | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` | **EXACT MATCH** |
| SQLite Central / State predictions | `4,700` Central (`['central', 'CENTRAL', 4700]`) / `0` State (`data/state_predictions` absent) | `4,700` Central / `0` State (`data/state_predictions` absent) | **EXACT MATCH** |
| SQLite `analytical_baselines` row | `['production_baseline_v1', '1.1.0', '50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7', 'FROZEN', 1]` | Same | **EXACT MATCH** |
| [`storage/monitoring/source_registry_state.json`](file:///d:/Legislative-bill/storage/monitoring/source_registry_state.json) SHA-256 | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | **EXACT MATCH** |
| [`storage/live_knowledge/stats.json`](file:///d:/Legislative-bill/storage/live_knowledge/stats.json) SHA-256 | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | **EXACT MATCH** |
| [`storage/live_knowledge/index.json`](file:///d:/Legislative-bill/storage/live_knowledge/index.json) SHA-256 | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | **EXACT MATCH** |
| `storage/audit` manifest | `215` files / `b6e4469b534eca6569e2b972599868f92b41c7b2152147cb5bb2f184feb943d9` | Same | **EXACT MATCH** |
| `storage/watchlists` manifest | `1,019` files / `0b0b67075578a2d28a06faea924c1fb96d2fc74c371f432fe514715e0db8df3b` | Same | **EXACT MATCH** |
| `storage/users` manifest | `329` files / `1ee31b0b5ca6621b54beae31ab6779763a03df2680130d98c55396563cddd481` | Same | **EXACT MATCH** |
| `storage/tenants` manifest | `163` files / `18898718750904855ef2cb2c3ec97d0d46420bc394f7b30442ae14b303273188` | Same | **EXACT MATCH** |
| `storage/monitoring` manifest | `3,766` files / `4a7d618d3de87908e05431a25b4976bb6fdf9e093ca35aaec188bc84283e5e08` | Same | **EXACT MATCH** |
| `storage/live_knowledge/records` manifest & `KNOWLEDGE_ONLY` | `113` files / `f4943e4c8869a6b4aad1d4e939110e820405e9d05fef2db08427f713cce69bc6` (`113/113` `KNOWLEDGE_ONLY`) | Same (`113/113` `KNOWLEDGE_ONLY`) | **EXACT MATCH** |
| `git status --short` (before report creation) | `82` lines (`fe7c1dab1876702ed29e52c5c16082e6190217c0c0080e14ac6c6bafc9d8b865`) | `82` lines (`fe7c1dab1876702ed29e52c5c16082e6190217c0c0080e14ac6c6bafc9d8b865`) | **EXACT MATCH** |

---

## 10. Documented Carryovers & Stop-Condition Compliance

- **Prior-Task Carryovers Documented Outside A3.1 Scope (Not Re-Audited in A3.1-V):** As documented in [`TASK_1_20B_A3_V_INDEPENDENT_VERIFICATION.md`](file:///d:/Legislative-bill/docs/TASK_1_20B_A3_V_INDEPENDENT_VERIFICATION.md#L184-L189) and [`TASK_1_20B_A3_1_ENVIRONMENT_RESOLUTION_HARDENING.md`](file:///d:/Legislative-bill/docs/TASK_1_20B_A3_1_ENVIRONMENT_RESOLUTION_HARDENING.md#L174-L175), **`SEC-A3-V3`** (`STARTUP_VALIDATION_STRICT` env var wiring), **`SEC-A2-V3`** (audit ordering inside `sync-live`), **`SEC-A2-V4`** (`POST /api/v1/monitoring/check`), and **`SEC-A2-V5`** (revocation log/key prefix handling in cache provider) remain carried over outside Task 1.20B-A3.1 / A3.1-V scope.
- **Stop-Condition Compliance:** Audit-only execution strictly maintained. Zero changes were made to application code, configuration, `.env`, tests, production storage, or datasets; no live production sync was run; and Task 1.20B-A4, Task 1.20B-B, and Telangana ID-1/ID-2 were not started.
