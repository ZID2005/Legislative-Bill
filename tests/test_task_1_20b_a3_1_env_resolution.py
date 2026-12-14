"""
tests/test_task_1_20b_a3_1_env_resolution.py
=============================================
Task 1.20B-A3.1 — Fail-Closed Environment Resolution, .env Isolation,
Configuration Provenance, and Privileged Endpoint Regression Suite.

Covers SEC-A3-V1 and SEC-A3-V2 via real Python subprocesses (with both .env
present on disk and simulated .env absent, without mutating workspace .env):
1. Environment resolution matrix (unset, empty, whitespace, development,
   production, prod_invalid, AUTH_PROVIDER=development with missing/prod ENV).
2. Production .env isolation (JWT_SECRET_KEY, JWT_ISSUER, JWT_AUDIENCE,
   JWT_ALGORITHM, AUTH_PROVIDER omitted from deployment env even when present
   in .env; valid deployment env; approved mounted_secrets_dir provider;
   unapproved provider rejection; secret non-disclosure).
3. Real-subprocess privileged endpoint regression (POST /api/v1/monitoring/sync-live)
   verifying zero sync calls and zero storage side effects on all rejections.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import textwrap
import time
from typing import Any

import pytest

from config.settings import (
    PROVENANCE_APPROVED_PROVIDER,
    PROVENANCE_DEPLOYMENT_ENV,
    PROVENANCE_DEV_DEFAULT,
    PROVENANCE_DEV_EPHEMERAL,
    PROVENANCE_DOTENV,
    PROVENANCE_MISSING,
    MountedSecretsDirConfigProvider,
    _resolve_runtime_security_config,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
PYTHON_EXE = sys.executable

_ISOLATION_DIR_ENVS = (
    "MONITORING_DIR",
    "WATCHLIST_DIR",
    "PORTFOLIO_DIR",
    "ALERTS_DIR",
    "USERS_DIR",
    "TENANTS_DIR",
    "AUDIT_DIR",
    "AI_USAGE_DIR",
    "ALERT_GROUPS_DIR",
    "ALERT_DIGESTS_DIR",
    "ALERT_DELIVERIES_DIR",
    "LOGS_DIR",
    "AI_CACHE_DIR",
)

_STRIP_ENV_VARS = (
    "ENV",
    "AUTH_PROVIDER",
    "JWT_SECRET_KEY",
    "JWT_ALGORITHM",
    "JWT_ISSUER",
    "JWT_AUDIENCE",
    "APPROVED_CONFIG_PROVIDER",
    "APPROVED_SECRETS_DIR",
    "DATABASE_URL",
    "REDIS_URL",
    "OIDC_ISSUER_URL",
    "OIDC_AUDIENCE",
    "OIDC_JWKS_URL",
    "AUTH0_DOMAIN",
    "OKTA_ISSUER",
)

_PROD_VALID_BASE = {
    "ENV": "production",
    "AUTH_PROVIDER": "production",
    "JWT_SECRET_KEY": "prod_a3_1_strong_deployment_secret_key_48_bytes!",
    "JWT_ALGORITHM": "HS256",
    "JWT_ISSUER": "seance-prod-issuer",
    "JWT_AUDIENCE": "seance-prod-audience",
}


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _craft_jwt(
    header: dict[str, Any],
    payload: dict[str, Any],
    *,
    secret: str,
    sign: bool = True,
) -> str:
    h_seg = _b64url(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_seg = _b64url(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    if not sign:
        return f"{h_seg}.{p_seg}."
    sig = hmac.new(secret.encode("utf-8"), f"{h_seg}.{p_seg}".encode("ascii"), hashlib.sha256).digest()
    return f"{h_seg}.{p_seg}.{_b64url(sig)}"


def _build_isolated_subprocess_env(
    tmp_dir: Path,
    overrides: dict[str, str | None],
) -> dict[str, str]:
    env = os.environ.copy()
    for key in _STRIP_ENV_VARS:
        env.pop(key, None)

    for var in _ISOLATION_DIR_ENVS:
        d = tmp_dir / var.lower()
        d.mkdir(parents=True, exist_ok=True)
        env[var] = str(d)

    for k, v in overrides.items():
        if v is None:
            env.pop(k, None)
        else:
            env[k] = v

    env["PYTHONPATH"] = str(REPO_ROOT)
    return env


def _run_startup_subprocess(
    tmp_dir: Path,
    overrides: dict[str, str | None],
    *,
    dotenv_absent: bool,
    verify_dev_workflow: bool = False,
) -> dict[str, Any]:
    tmp_db = tmp_dir / "local_dev.sqlite"
    shutil.copy2(REPO_ROOT / "data" / "local_dev.sqlite", tmp_db)

    worker_script = textwrap.dedent(
        """
        import json, os, sys
        from pathlib import Path

        repo_root = Path(sys.argv[1]).resolve()
        tmp_db = sys.argv[2]
        dotenv_absent = sys.argv[3] == "1"
        verify_dev_workflow = sys.argv[4] == "1"

        dotenv_target = (repo_root / ".env").resolve()
        if dotenv_absent:
            _orig_is_file = Path.is_file
            def _guarded_is_file(self):
                try:
                    if self.resolve() == dotenv_target:
                        return False
                except Exception:
                    pass
                return _orig_is_file(self)
            Path.is_file = _guarded_is_file

        import dotenv
        _orig_load_dotenv = dotenv.load_dotenv
        _load_calls = 0
        def _spy_load_dotenv(*args, **kwargs):
            global _load_calls
            _load_calls += 1
            return _orig_load_dotenv(*args, **kwargs)
        dotenv.load_dotenv = _spy_load_dotenv

        from config.settings import settings
        from storage.database.provider import DevelopmentDatabaseProvider, reset_database_provider
        if (settings.ENV or "").strip().lower() != "production":
            reset_database_provider(DevelopmentDatabaseProvider(db_path=tmp_db))

        provenance = settings.get_security_config_provenance()
        provenance_str = settings.format_security_config_provenance()
        sec_val = getattr(settings, "JWT_SECRET_KEY", "")
        sec_class = (
            "EMPTY" if not sec_val else
            "WHITESPACE" if not sec_val.strip() else
            "DEV_EPHEMERAL" if sec_val.startswith("dev_runtime_only_") else
            "DOTENV_PLACEHOLDER" if sec_val == "change_this_jwt_secret_in_production_32chars" else
            "OLD_DEFAULT" if sec_val == "legis_saas_default_secret_key_2026" else
            f"SET(len={len(sec_val)})"
        )

        out = {
            "env": settings.ENV,
            "debug": settings.DEBUG,
            "auth_provider": settings.AUTH_PROVIDER,
            "jwt_algorithm": settings.JWT_ALGORITHM,
            "jwt_issuer": settings.JWT_ISSUER,
            "jwt_audience": settings.JWT_AUDIENCE,
            "secret_class": sec_class,
            "dotenv_loaded": settings.DOTENV_LOADED,
            "load_dotenv_calls": _load_calls,
            "approved_config_provider": settings.APPROVED_CONFIG_PROVIDER,
            "approved_config_provider_error": settings.APPROVED_CONFIG_PROVIDER_ERROR,
            "provenance": provenance,
            "provenance_str": provenance_str,
        }

        try:
            from api.auth.provider import (
                get_auth_provider,
                is_explicit_development_env,
                validate_auth_configuration,
            )
            from services.startup_validator import StartupValidationError, StartupValidator
            from api.app import create_app

            out["is_explicit_dev"] = is_explicit_development_env()
            out["auth_provider_class"] = get_auth_provider().__class__.__name__
            out["auth_errors"] = validate_auth_configuration()

            validator = StartupValidator()
            report = validator.run_validation(strict=True)
            out["startup_blocked"] = False
            out["can_start"] = report.can_start
            out["critical_failures"] = report.critical_failures

            app = create_app()
            out["create_app_ok"] = True
            from fastapi.testclient import TestClient
            with TestClient(app) as client:
                r_ready = client.get("/ready")
                out["ready_status"] = r_ready.status_code
                out["ready_body"] = r_ready.json()
                if verify_dev_workflow:
                    r_me = client.get(
                        "/api/v1/auth/me",
                        headers={"X-Tenant-ID": "dev_iso_org", "X-User-ID": "dev_iso_user"},
                    )
                    r_login = client.post(
                        "/api/v1/auth/login",
                        json={"email": "dev_a3_1@example.com", "tenant_id": "dev_iso_org"},
                    )
                    tok = r_login.json().get("token", "") if r_login.status_code == 200 else ""
                    r_me_tok = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tok}"})
                    r_logout = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {tok}"})
                    r_me_rev = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tok}"})
                    r_sync_raw = client.post(
                        "/api/v1/monitoring/sync-live",
                        headers={"X-Tenant-ID": "dev_iso_org", "X-User-ID": "dev_iso_user"},
                    )
                    out["dev_workflow"] = {
                        "me_headers_status": r_me.status_code,
                        "me_headers_role": r_me.json().get("role") if r_me.status_code == 200 else None,
                        "login_status": r_login.status_code,
                        "me_bearer_status": r_me_tok.status_code,
                        "logout_status": r_logout.status_code,
                        "me_revoked_status": r_me_rev.status_code,
                        "sync_raw_headers_status": r_sync_raw.status_code,
                    }
        except Exception as exc:
            out["startup_blocked"] = True
            out["create_app_ok"] = False
            out["exc_type"] = type(exc).__name__
            out["exc_message"] = str(exc)

        print(json.dumps(out))
        """
    )

    env = _build_isolated_subprocess_env(tmp_dir, overrides)
    proc = subprocess.run(
        [
            PYTHON_EXE,
            "-c",
            worker_script,
            str(REPO_ROOT),
            str(tmp_db),
            "1" if dotenv_absent else "0",
            "1" if verify_dev_workflow else "0",
        ],
        cwd=str(REPO_ROOT),
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert proc.returncode == 0, f"Subprocess failed rc={proc.returncode}:\nSTDOUT={proc.stdout}\nSTDERR={proc.stderr}"
    for line in reversed(proc.stdout.splitlines()):
        if line.startswith("{"):
            data = json.loads(line)
            data["_stdout"] = proc.stdout
            data["_stderr"] = proc.stderr
            return data
    raise AssertionError(f"No JSON payload in subprocess output:\n{proc.stdout}\n{proc.stderr}")


# ---------------------------------------------------------------------------
# 1. Real-Process Environment Resolution Matrix (.env present AND absent)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("dotenv_absent", [False, True], ids=["dotenv_present", "dotenv_absent"])
@pytest.mark.parametrize(
    "case_name,overrides,expect_blocked,expect_dev,expect_dotenv_loaded",
    [
        ("env_unset", {}, True, False, False),
        ("env_empty", {"ENV": ""}, True, False, False),
        ("env_whitespace", {"ENV": "   \t\n "}, True, False, False),
        ("env_development", {"ENV": "development"}, False, True, True),
        ("env_production_explicit", dict(_PROD_VALID_BASE), False, False, False),
        ("env_prod_invalid", {**_PROD_VALID_BASE, "ENV": "prod_invalid"}, True, False, False),
        ("auth_dev_missing_env", {"AUTH_PROVIDER": "development"}, True, False, False),
        ("auth_dev_in_prod", {**_PROD_VALID_BASE, "AUTH_PROVIDER": "development"}, True, False, False),
    ],
)
def test_real_subprocess_environment_resolution_matrix(
    tmp_path: Path,
    dotenv_absent: bool,
    case_name: str,
    overrides: dict[str, str | None],
    expect_blocked: bool,
    expect_dev: bool,
    expect_dotenv_loaded: bool,
) -> None:
    """
    Verify environment resolution in real fresh Python subprocesses both with
    .env present on disk and with .env absent:
    - Unset/empty/whitespace/invalid ENV never activates development mode and fails closed.
    - Explicit ENV=development activates dev workflow cleanly.
    - Explicit ENV=production boots without loading .env.
    """
    sub_dir = tmp_path / f"{case_name}_{'noenv' if dotenv_absent else 'with_env'}"
    sub_dir.mkdir(parents=True, exist_ok=True)
    res = _run_startup_subprocess(
        sub_dir,
        overrides,
        dotenv_absent=dotenv_absent,
        verify_dev_workflow=expect_dev,
    )

    expected_dotenv = expect_dotenv_loaded and (not dotenv_absent)
    assert res["dotenv_loaded"] is expected_dotenv, f"[{case_name}] unexpected dotenv_loaded={res['dotenv_loaded']}"
    assert res["load_dotenv_calls"] == (1 if expected_dotenv else 0)

    if expect_blocked:
        assert res["startup_blocked"] is True, f"[{case_name}] expected startup blocked, got {res}"
        assert res["create_app_ok"] is False
        assert res["debug"] is False
        assert res["exc_type"] == "StartupValidationError"
    else:
        assert res["startup_blocked"] is False, f"[{case_name}] unexpected failure: {res}"
        assert res["create_app_ok"] is True
        assert res["can_start"] is True
        assert res["critical_failures"] == 0
        assert res["ready_status"] == 200
        if expect_dev:
            assert res["env"] == "development"
            assert res["auth_provider"] == "development"
            assert res["is_explicit_dev"] is True
            assert res["auth_provider_class"] == "DevelopmentAuthProvider"
            assert res["secret_class"] == "DEV_EPHEMERAL"
            assert res["provenance"]["ENV"]["source"] == PROVENANCE_DEPLOYMENT_ENV
            dw = res["dev_workflow"]
            assert dw["me_headers_status"] == 200
            assert dw["me_headers_role"] == "MEMBER"
            assert dw["login_status"] == 200
            assert dw["me_bearer_status"] == 200
            assert dw["logout_status"] == 200
            assert dw["me_revoked_status"] == 401
            assert dw["sync_raw_headers_status"] == 401
        else:
            assert res["env"] == "production"
            assert res["auth_provider"] == "production"
            assert res["is_explicit_dev"] is False
            assert res["auth_provider_class"] == "ProductionAuthProvider"
            for key in ("ENV", "AUTH_PROVIDER", "JWT_SECRET_KEY", "JWT_ALGORITHM", "JWT_ISSUER", "JWT_AUDIENCE"):
                assert res["provenance"][key]["source"] == PROVENANCE_DEPLOYMENT_ENV
                assert res["provenance"][key]["approved_for_production"] is True

    # Ensure raw secrets never appear in provenance, stdout, stderr, or errors
    raw_secret = (overrides.get("JWT_SECRET_KEY") or "").strip()
    if len(raw_secret) >= 8:
        combined = json.dumps(res["provenance"]) + res["provenance_str"] + res["_stdout"] + res["_stderr"] + res.get("exc_message", "")
        assert raw_secret not in combined


# ---------------------------------------------------------------------------
# 2. Production .env Isolation & Configuration Provenance Matrix
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("dotenv_absent", [False, True], ids=["dotenv_present", "dotenv_absent"])
@pytest.mark.parametrize(
    "case_name,omit_key,override_secret,expected_missing_key",
    [
        ("omit_jwt_secret_key", "JWT_SECRET_KEY", None, "JWT_SECRET_KEY"),
        ("omit_jwt_issuer", "JWT_ISSUER", None, "JWT_ISSUER"),
        ("omit_jwt_audience", "JWT_AUDIENCE", None, "JWT_AUDIENCE"),
        ("omit_jwt_algorithm", "JWT_ALGORITHM", None, "JWT_ALGORITHM"),
        ("omit_auth_provider", "AUTH_PROVIDER", None, "AUTH_PROVIDER"),
        ("all_mandatory_prod_missing", "ALL", None, "AUTH_PROVIDER"),
        ("default_secret_rejected", None, "legis_saas_default_secret_key_2026", None),
        ("placeholder_secret_rejected", None, "change_this_jwt_secret_in_production_32chars", None),
        ("dev_ephemeral_secret_rejected", None, "dev_runtime_only_abcdefghijklmnopqrstuvwxyz123456", None),
        ("short_secret_rejected", None, "too_short_prod_key_123", None),
    ],
)
def test_real_subprocess_production_ignores_dotenv_and_blocks_missing_or_invalid(
    tmp_path: Path,
    dotenv_absent: bool,
    case_name: str,
    omit_key: str | None,
    override_secret: str | None,
    expected_missing_key: str | None,
) -> None:
    """
    Verify production refuses startup whenever mandatory settings are omitted
    from deployment env (even when JWT_ALGORITHM / JWT_SECRET_KEY exist in .env)
    or when invalid/placeholder secrets are supplied.
    """
    overrides: dict[str, str | None] = dict(_PROD_VALID_BASE)
    if omit_key == "ALL":
        overrides = {"ENV": "production"}
    elif omit_key:
        overrides.pop(omit_key, None)
    if override_secret is not None:
        overrides["JWT_SECRET_KEY"] = override_secret

    sub_dir = tmp_path / f"{case_name}_{'noenv' if dotenv_absent else 'with_env'}"
    sub_dir.mkdir(parents=True, exist_ok=True)
    res = _run_startup_subprocess(sub_dir, overrides, dotenv_absent=dotenv_absent)

    assert res["dotenv_loaded"] is False
    assert res["load_dotenv_calls"] == 0
    assert res["startup_blocked"] is True
    assert res["create_app_ok"] is False
    assert res["exc_type"] == "StartupValidationError"

    if expected_missing_key:
        assert res["provenance"][expected_missing_key]["source"] == PROVENANCE_MISSING
        assert res["provenance"][expected_missing_key]["configured"] is False
        assert res["provenance"][expected_missing_key]["approved_for_production"] is False

    if override_secret:
        combined = json.dumps(res["provenance"]) + res["provenance_str"] + res["_stdout"] + res["_stderr"] + res.get("exc_message", "")
        assert override_secret not in combined


def test_real_subprocess_approved_mounted_secrets_provider_succeeds_and_unapproved_fails(
    tmp_path: Path,
) -> None:
    """
    Verify production can obtain mandatory configuration from an explicitly
    approved MountedSecretsDirConfigProvider without loading .env, while an
    unapproved APPROVED_CONFIG_PROVIDER='dotenv' fails closed.
    """
    secrets_dir = tmp_path / "k8s_secrets"
    secrets_dir.mkdir(parents=True, exist_ok=True)
    strong_secret = "mounted_secrets_dir_prod_strong_key_64_bytes_ok!"
    secret_files = {
        "ENV": "production",
        "AUTH_PROVIDER": "production",
        "JWT_SECRET_KEY": strong_secret,
        "JWT_ALGORITHM": "HS256",
        "JWT_ISSUER": "seance-mounted-issuer",
        "JWT_AUDIENCE": "seance-mounted-audience",
    }
    for k, v in secret_files.items():
        (secrets_dir / k).write_text(v + "\n", encoding="utf-8")
    # Decoy .env file inside secrets dir must never be read
    (secrets_dir / ".env").write_text("JWT_ISSUER=decoy\n", encoding="utf-8")
    assert MountedSecretsDirConfigProvider(secrets_dir).get(".env") is None

    ok_dir = tmp_path / "approved_ok"
    ok_dir.mkdir(parents=True, exist_ok=True)
    res_ok = _run_startup_subprocess(
        ok_dir,
        {
            "APPROVED_CONFIG_PROVIDER": "mounted_secrets_dir",
            "APPROVED_SECRETS_DIR": str(secrets_dir),
        },
        dotenv_absent=False,
    )
    assert res_ok["startup_blocked"] is False
    assert res_ok["create_app_ok"] is True
    assert res_ok["ready_status"] == 200
    assert res_ok["dotenv_loaded"] is False
    assert res_ok["load_dotenv_calls"] == 0
    for key in ("ENV", "AUTH_PROVIDER", "JWT_SECRET_KEY", "JWT_ALGORITHM", "JWT_ISSUER", "JWT_AUDIENCE"):
        assert res_ok["provenance"][key]["source"] == PROVENANCE_APPROVED_PROVIDER
        assert res_ok["provenance"][key]["provider_name"] == "mounted_secrets_dir"
        assert res_ok["provenance"][key]["approved_for_production"] is True

    combined = json.dumps(res_ok["provenance"]) + res_ok["provenance_str"] + res_ok["_stdout"] + res_ok["_stderr"]
    assert strong_secret not in combined

    bad_dir = tmp_path / "unapproved_provider"
    bad_dir.mkdir(parents=True, exist_ok=True)
    res_bad = _run_startup_subprocess(
        bad_dir,
        {
            **_PROD_VALID_BASE,
            "APPROVED_CONFIG_PROVIDER": "dotenv",
        },
        dotenv_absent=False,
    )
    assert res_bad["startup_blocked"] is True
    assert res_bad["create_app_ok"] is False
    assert "not an approved configuration provider" in res_bad.get("exc_message", "")


def test_dotenv_with_strong_valid_jwt_values_never_populates_production(
    tmp_path: Path,
) -> None:
    """
    Directly test _resolve_runtime_security_config against a populated .env file
    containing valid strong JWT_SECRET_KEY, JWT_ISSUER, JWT_AUDIENCE, JWT_ALGORITHM,
    and AUTH_PROVIDER: production and unset ENV must never read any value from .env.
    """
    pop_dotenv = tmp_path / ".env"
    pop_secret = "dotenv_strong_secret_must_not_be_used_in_prod_32b!"
    pop_dotenv.write_text(
        "\n".join(
            [
                "ENV=development",
                "AUTH_PROVIDER=production",
                f"JWT_SECRET_KEY={pop_secret}",
                "JWT_ALGORITHM=HS256",
                "JWT_ISSUER=dotenv-issuer",
                "JWT_AUDIENCE=dotenv-audience",
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    # 1. Unset ENV with populated .env -> fails closed, .env ignored
    cfg_unset = _resolve_runtime_security_config({}, pop_dotenv)
    assert cfg_unset["ENV"] == ""
    assert cfg_unset["dotenv_loaded"] is False
    for key in ("ENV", "AUTH_PROVIDER", "JWT_SECRET_KEY", "JWT_ALGORITHM", "JWT_ISSUER", "JWT_AUDIENCE"):
        assert cfg_unset[key] == ""
        assert cfg_unset["provenance"][key].source == PROVENANCE_MISSING

    # 2. ENV=production omitting each mandatory key -> .env never populates omitted setting
    for omit_key in ("AUTH_PROVIDER", "JWT_SECRET_KEY", "JWT_ALGORITHM", "JWT_ISSUER", "JWT_AUDIENCE"):
        env_map = dict(_PROD_VALID_BASE)
        env_map.pop(omit_key)
        cfg = _resolve_runtime_security_config(env_map, pop_dotenv)
        assert cfg["dotenv_loaded"] is False
        assert cfg[omit_key] == ""
        assert cfg["provenance"][omit_key].source == PROVENANCE_MISSING
        assert cfg["provenance"][omit_key].approved_for_production is False

    # 3. Explicit ENV=development with populated .env -> loads .env with PROVENANCE_DOTENV
    cfg_dev = _resolve_runtime_security_config({"ENV": "development"}, pop_dotenv)
    assert cfg_dev["ENV"] == "development"
    assert cfg_dev["dotenv_loaded"] is True
    assert cfg_dev["provenance"]["ENV"].source == PROVENANCE_DEPLOYMENT_ENV
    assert cfg_dev["provenance"]["JWT_ISSUER"].source == PROVENANCE_DOTENV
    assert cfg_dev["provenance"]["JWT_AUDIENCE"].source == PROVENANCE_DOTENV
    assert cfg_dev["provenance"]["JWT_ISSUER"].approved_for_production is False

    # 4. Absent .env path in explicit dev falls back safely to dev_default + ephemeral secret
    cfg_dev_absent = _resolve_runtime_security_config({"ENV": "development"}, tmp_path / "missing.env")
    assert cfg_dev_absent["dotenv_loaded"] is False
    assert cfg_dev_absent["AUTH_PROVIDER"] == "development"
    assert cfg_dev_absent["JWT_ALGORITHM"] == "HS256"
    assert cfg_dev_absent["JWT_SECRET_KEY"].startswith("dev_runtime_only_")
    assert cfg_dev_absent["provenance"]["AUTH_PROVIDER"].source == PROVENANCE_DEV_DEFAULT
    assert cfg_dev_absent["provenance"]["JWT_SECRET_KEY"].source == PROVENANCE_DEV_EPHEMERAL


# ---------------------------------------------------------------------------
# 3. Real-Subprocess Privileged Endpoint Regression (sync-live)
# ---------------------------------------------------------------------------


def test_real_subprocess_privileged_sync_live_regression(tmp_path: Path) -> None:
    """
    Spawn a real DEV subprocess to extract an authentic dev-generated ephemeral
    secret/token, then spawn a real PROD subprocess (with .env present on disk)
    and verify POST /api/v1/monitoring/sync-live rejects all unauthorized/dev/
    forged/invalid-claim tokens with zero sync calls and zero storage side effects,
    while valid production OWNER/ADMIN tokens succeed.
    """
    dev_dir = tmp_path / "dev_proc"
    dev_dir.mkdir(parents=True, exist_ok=True)
    dev_db = dev_dir / "local_dev.sqlite"
    shutil.copy2(REPO_ROOT / "data" / "local_dev.sqlite", dev_db)

    dev_script = textwrap.dedent(
        """
        import json, sys
        from config.settings import settings
        from storage.database.provider import DevelopmentDatabaseProvider, reset_database_provider
        reset_database_provider(DevelopmentDatabaseProvider(db_path=sys.argv[1]))
        from api.auth.provider import create_session_token
        dev_admin_tok = create_session_token("dev_admin", "org_a", role="ADMIN")
        print(json.dumps({"dev_secret": settings.JWT_SECRET_KEY, "dev_admin_tok": dev_admin_tok}))
        """
    )
    dev_env = _build_isolated_subprocess_env(dev_dir, {"ENV": "development"})
    dev_proc = subprocess.run(
        [PYTHON_EXE, "-c", dev_script, str(dev_db)],
        cwd=str(REPO_ROOT),
        env=dev_env,
        capture_output=True,
        text=True,
        timeout=90,
    )
    assert dev_proc.returncode == 0, dev_proc.stderr
    dev_payload = json.loads([l for l in dev_proc.stdout.splitlines() if l.startswith("{")][-1])
    dev_secret = dev_payload["dev_secret"]
    dev_admin_tok = dev_payload["dev_admin_tok"]
    assert dev_secret.startswith("dev_runtime_only_")

    prod_dir = tmp_path / "prod_proc"
    prod_dir.mkdir(parents=True, exist_ok=True)
    prod_script = textwrap.dedent(
        """
        import base64, hashlib, hmac, json, sys, time
        from pathlib import Path
        from fastapi.testclient import TestClient
        from config.settings import settings
        from api.app import create_app
        from api.auth.provider import create_session_token, revoke_token
        from api.dependencies import get_audit_log_repository, get_monitoring_runner
        from services.monitoring.monitoring_runner import MonitoringRunner
        from services.monitoring.source_registry import MonitoringSourceRegistry
        from services.monitoring.update_processor import UpdateProcessor
        from storage.audit_log_repository import AuditLogRepository
        from storage.live_knowledge_repository import LiveKnowledgeRepository
        from storage.monitoring_repository import MonitoringRepository

        tmp_root = Path(sys.argv[1])
        dev_secret = sys.argv[2]
        dev_admin_tok = sys.argv[3]

        assert settings.ENV == "production"
        assert settings.DOTENV_LOADED is False
        prov = settings.get_security_config_provenance()
        assert all(prov[k]["source"] == "deployment_env" for k in prov)

        mon_dir = tmp_root / "iso_monitoring"
        live_dir = tmp_root / "iso_live"
        audit_dir = tmp_root / "iso_audit"
        mon_repo = MonitoringRepository(monitoring_root=mon_dir)
        live_repo = LiveKnowledgeRepository(storage_dir=live_dir)
        reg = MonitoringSourceRegistry(state_path=mon_dir / "source_registry_state.json")
        reg.save_state()
        proc = UpdateProcessor(monitoring_repo=mon_repo, live_knowledge_repo=live_repo)
        sync_calls = 0
        def _src():
            global sync_calls
            sync_calls += 1
            return []
        runner = MonitoringRunner(
            source_registry=reg,
            monitoring_repo=mon_repo,
            update_processor=proc,
            max_retries=0,
            source_overrides={
                s: (_src if s == "central_lok_sabha" else (lambda: []))
                for s in (
                    "central_lok_sabha", "central_rajya_sabha", "central_prs",
                    "state_andhra_pradesh", "state_karnataka", "state_kerala", "state_telangana",
                )
            },
        )
        audit_repo = AuditLogRepository(root_dir=audit_dir)

        app = create_app()
        app.dependency_overrides[get_monitoring_runner] = lambda: runner
        app.dependency_overrides[get_audit_log_repository] = lambda: audit_repo
        client = TestClient(app)

        def b64(d: bytes) -> str:
            return base64.urlsafe_b64encode(d).decode("ascii").rstrip("=")

        def craft(hdr, pld, sec="", sign=True):
            hs = b64(json.dumps(hdr, separators=(",", ":")).encode("utf-8"))
            ps = b64(json.dumps(pld, separators=(",", ":")).encode("utf-8"))
            if not sign:
                return f"{hs}.{ps}."
            sig = hmac.new(sec.encode("utf-8"), f"{hs}.{ps}".encode("ascii"), hashlib.sha256).digest()
            return f"{hs}.{ps}.{b64(sig)}"

        secret = settings.JWT_SECRET_KEY
        iss = settings.JWT_ISSUER
        aud = settings.JWT_AUDIENCE
        now = int(time.time())
        claims = {
            "sub": "u_admin", "tenant_id": "org_a", "role": "ADMIN", "roles": ["ADMIN"],
            "iat": now - 10, "exp": now + 3600, "iss": iss, "aud": aud,
        }

        tok_owner = create_session_token("u_owner", "org_a", role="OWNER", secret_key=secret, issuer=iss, audience=aud)
        tok_admin = create_session_token("u_admin", "org_a", role="ADMIN", secret_key=secret, issuer=iss, audience=aud)
        tok_member = create_session_token("u_member", "org_a", role="MEMBER", secret_key=secret, issuer=iss, audience=aud)
        tok_viewer = create_session_token("u_viewer", "org_a", role="VIEWER", secret_key=secret, issuer=iss, audience=aud)
        tok_revoked = create_session_token("u_rev", "org_a", role="ADMIN", secret_key=secret, issuer=iss, audience=aud)
        revoke_token(tok_revoked)

        dev_forged_prod_claims = create_session_token("u_atk", "org_a", role="ADMIN", secret_key=dev_secret, issuer=iss, audience=aud)
        forged_default = create_session_token("u_atk", "org_a", role="ADMIN", secret_key="legis_saas_default_secret_key_2026", issuer=iss, audience=aud)
        forged_placeholder = create_session_token("u_atk", "org_a", role="ADMIN", secret_key="change_this_jwt_secret_in_production_32chars", issuer=iss, audience=aud)
        missing_aud = craft({"alg": "HS256", "typ": "JWT"}, {k: v for k, v in claims.items() if k != "aud"}, sec=secret)
        wrong_aud = craft({"alg": "HS256", "typ": "JWT"}, {**claims, "aud": "unrelated-svc"}, sec=secret)
        missing_iss = craft({"alg": "HS256", "typ": "JWT"}, {k: v for k, v in claims.items() if k != "iss"}, sec=secret)
        wrong_iss = create_session_token("u_admin", "org_a", role="ADMIN", secret_key=secret, issuer="bad-iss", audience=aud)
        h_p, p_p, s_p = tok_admin.split(".")
        tampered_sig = f"{h_p}.{p_p}.{'A' if s_p[0] != 'A' else 'B'}{s_p[1:]}"
        expired_tok = create_session_token("u_admin", "org_a", role="ADMIN", expires_in_seconds=-60, secret_key=secret, issuer=iss, audience=aud)
        alg_none = craft({"alg": "none", "typ": "JWT"}, claims, sign=False)
        hs512_tok = craft({"alg": "HS512", "typ": "JWT"}, claims, sec=secret)

        rejected = [
            ("raw_dev_headers", {"X-Tenant-ID": "org_a", "X-User-ID": "u_admin"}, 401),
            ("plaintext_colon", {"Authorization": "Bearer attacker:org_a:ADMIN"}, 401),
            ("dev_session_token", {"Authorization": f"Bearer {dev_admin_tok}"}, 401),
            ("dev_ephemeral_secret_forged", {"Authorization": f"Bearer {dev_forged_prod_claims}"}, 401),
            ("forged_default_secret", {"Authorization": f"Bearer {forged_default}"}, 401),
            ("forged_placeholder_secret", {"Authorization": f"Bearer {forged_placeholder}"}, 401),
            ("missing_audience", {"Authorization": f"Bearer {missing_aud}"}, 401),
            ("unrelated_audience", {"Authorization": f"Bearer {wrong_aud}"}, 401),
            ("missing_issuer", {"Authorization": f"Bearer {missing_iss}"}, 401),
            ("wrong_issuer", {"Authorization": f"Bearer {wrong_iss}"}, 401),
            ("tampered_signature", {"Authorization": f"Bearer {tampered_sig}"}, 401),
            ("expired_token", {"Authorization": f"Bearer {expired_tok}"}, 401),
            ("revoked_token", {"Authorization": f"Bearer {tok_revoked}"}, 401),
            ("alg_none", {"Authorization": f"Bearer {alg_none}"}, 401),
            ("hs512_alg", {"Authorization": f"Bearer {hs512_tok}"}, 401),
            ("member_role", {"Authorization": f"Bearer {tok_member}"}, 403),
            ("viewer_role", {"Authorization": f"Bearer {tok_viewer}"}, 403),
            ("cross_tenant_admin", {"Authorization": f"Bearer {tok_admin}", "X-Tenant-ID": "org_b"}, 403),
        ]

        results = []
        for label, hdr, exp in rejected:
            calls_before = sync_calls
            reg_before = hashlib.sha256((mon_dir / "source_registry_state.json").read_bytes()).hexdigest()
            runs_before = len(list((mon_dir / "monitoring_runs").glob("run_*.json")))
            r = client.post("/api/v1/monitoring/sync-live", headers=hdr)
            reg_after = hashlib.sha256((mon_dir / "source_registry_state.json").read_bytes()).hexdigest()
            runs_after = len(list((mon_dir / "monitoring_runs").glob("run_*.json")))
            assert r.status_code == exp, f"{label}: {r.status_code} {r.text}"
            assert sync_calls == calls_before
            assert reg_after == reg_before
            assert runs_after == runs_before
            results.append({"label": label, "status": r.status_code, "code": r.json()["error"]["code"]})

        r_owner = client.post("/api/v1/monitoring/sync-live", headers={"Authorization": f"Bearer {tok_owner}"})
        assert r_owner.status_code == 200 and sync_calls == 1
        r_admin = client.post("/api/v1/monitoring/sync-live", headers={"Authorization": f"Bearer {tok_admin}", "X-Tenant-ID": "org_a"})
        assert r_admin.status_code == 200 and sync_calls == 2

        print(json.dumps({"rejected_count": len(results), "sync_calls": sync_calls, "results": results}))
        """
    )
    prod_env = _build_isolated_subprocess_env(prod_dir, dict(_PROD_VALID_BASE))
    prod_proc = subprocess.run(
        [PYTHON_EXE, "-c", prod_script, str(prod_dir), dev_secret, dev_admin_tok],
        cwd=str(REPO_ROOT),
        env=prod_env,
        capture_output=True,
        text=True,
        timeout=90,
    )
    assert prod_proc.returncode == 0, f"PROD regression subprocess failed:\nSTDOUT={prod_proc.stdout}\nSTDERR={prod_proc.stderr}"
    payload = json.loads([l for l in prod_proc.stdout.splitlines() if l.startswith("{")][-1])
    assert payload["rejected_count"] == 18
    assert payload["sync_calls"] == 2
