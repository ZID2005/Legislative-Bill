"""
tests/test_task_1_20b_a3_prod_auth_config.py
============================================
Task 1.20B-A3 — Production Authentication Configuration Hardening Test Suite.

Covers SEC-A2-V1 and SEC-A2-V2 remediations:
1. Startup Configuration Matrix (missing, empty, default, placeholder, short,
   low-entropy, and dev-only JWT secrets; missing/placeholder JWT_ISSUER and
   JWT_AUDIENCE; alg=none and unsupported algorithms; invalid ENV/AUTH_PROVIDER;
   enforcement even when strict=False or STARTUP_VALIDATION_STRICT=False; valid
   explicitly configured production settings).
2. Secret Non-Disclosure: failure messages never leak configured secret strings.
3. Runtime Authentication Matrix in BOTH DEV and PROD configurations on
   POST /api/v1/monitoring/sync-live:
   - Forged ADMIN tokens signed using the old default secret or .env placeholder
   - Server misconfigured at runtime with default/placeholder secret
   - Validly signed token with missing audience -> 401
   - Validly signed token with unrelated audience -> 401
   - Validly signed token with wrong issuer -> 401
   - Forged, unsigned, expired, revoked, plaintext, malformed tokens -> 401
   - Valid MEMBER/VIEWER and cross-tenant -> 403
   - Valid OWNER/ADMIN with required issuer & audience -> 200
   - Zero synchronization side effects on every rejected request.

All tests use isolated tmp_path storage and temporary SQLite database copies.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
from pathlib import Path
import shutil
import time
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.auth.provider import (
    ProductionAuthProvider,
    create_session_token,
    get_auth_provider,
    reset_auth_provider_for_testing,
    revoke_token,
    validate_auth_configuration,
)
from api.dependencies import get_audit_log_repository, get_monitoring_runner
from config.settings import settings
from services.monitoring.monitoring_runner import MonitoringRunner
from services.monitoring.source_registry import MonitoringSourceRegistry
from services.monitoring.update_processor import UpdateProcessor
from services.startup_validator import StartupValidationError, StartupValidator
from storage.audit_log_repository import AuditLogRepository
from storage.database.provider import DevelopmentDatabaseProvider, reset_database_provider
from storage.live_knowledge_repository import LiveKnowledgeRepository
from storage.monitoring_repository import MonitoringRepository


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


def _isolate_validator_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Redirect mutable settings paths and SQLite DB to tmp_path for startup tests."""
    for attr in (
        "AUDIT_DIR",
        "USERS_DIR",
        "TENANTS_DIR",
        "WATCHLIST_DIR",
        "PORTFOLIO_DIR",
        "ALERTS_DIR",
        "ALERT_GROUPS_DIR",
        "ALERT_DIGESTS_DIR",
        "ALERT_DELIVERIES_DIR",
        "AI_USAGE_DIR",
        "MONITORING_DIR",
        "LOGS_DIR",
    ):
        p = tmp_path / attr.lower()
        p.mkdir(parents=True, exist_ok=True)
        monkeypatch.setattr(settings, attr, p)

    monkeypatch.setattr(settings, "ensure_directories", lambda: None)
    tmp_db = tmp_path / "local_dev.sqlite"
    shutil.copy2(settings.DATA_DIR / "local_dev.sqlite", tmp_db)
    reset_database_provider(DevelopmentDatabaseProvider(db_path=tmp_db))


# ---------------------------------------------------------------------------
# 1. Startup Configuration Matrix (SEC-A2-V1 & SEC-A2-V2)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "case_name,overrides,expected_msg_fragment",
    [
        (
            "missing_jwt_secret",
            {"JWT_SECRET_KEY": ""},
            "JWT_SECRET_KEY",
        ),
        (
            "whitespace_jwt_secret",
            {"JWT_SECRET_KEY": "    \t\n  "},
            "JWT_SECRET_KEY",
        ),
        (
            "hardcoded_default_secret",
            {"JWT_SECRET_KEY": "legis_saas_default_secret_key_2026"},
            "forbidden default, example, or placeholder",
        ),
        (
            "dotenv_placeholder_secret",
            {"JWT_SECRET_KEY": "change_this_jwt_secret_in_production_32chars"},
            "forbidden default, example, or placeholder",
        ),
        (
            "dev_template_secret",
            {"JWT_SECRET_KEY": "local_jwt_secret_key_for_testing_and_development_2026"},
            "forbidden default, example, or placeholder",
        ),
        (
            "generic_placeholder_secret",
            {"JWT_SECRET_KEY": "prod_placeholder_secret_key_32chars!"},
            "forbidden default, example, or placeholder",
        ),
        (
            "dev_ephemeral_prefix_secret",
            {"JWT_SECRET_KEY": "dev_runtime_only_abcdefghijklmnopqrstuvwxyz123456"},
            "development-only ephemeral secret",
        ),
        (
            "short_jwt_secret",
            {"JWT_SECRET_KEY": "short_secret_12345"},
            "at least 32 characters",
        ),
        (
            "low_entropy_secret",
            {"JWT_SECRET_KEY": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},
            "insufficient character entropy",
        ),
        (
            "missing_jwt_issuer",
            {"JWT_ISSUER": ""},
            "JWT_ISSUER",
        ),
        (
            "placeholder_jwt_issuer",
            {"JWT_ISSUER": "https://placeholder.example.com/"},
            "JWT_ISSUER",
        ),
        (
            "missing_jwt_audience",
            {"JWT_AUDIENCE": ""},
            "JWT_AUDIENCE",
        ),
        (
            "whitespace_jwt_audience",
            {"JWT_AUDIENCE": "   "},
            "JWT_AUDIENCE",
        ),
        (
            "jwt_algorithm_none",
            {"JWT_ALGORITHM": "none"},
            "JWT_ALGORITHM",
        ),
        (
            "jwt_algorithm_empty",
            {"JWT_ALGORITHM": ""},
            "JWT_ALGORITHM",
        ),
        (
            "unsupported_jwt_algorithm_hs512",
            {"JWT_ALGORITHM": "HS512"},
            "JWT_ALGORITHM",
        ),
        (
            "unsupported_jwt_algorithm_rs256",
            {"JWT_ALGORITHM": "RS256"},
            "JWT_ALGORITHM",
        ),
        (
            "invalid_env_name",
            {"ENV": "prod_typo"},
            "ENV",
        ),
        (
            "missing_env_name",
            {"ENV": ""},
            "ENV",
        ),
        (
            "invalid_auth_provider",
            {"AUTH_PROVIDER": "legacy_colon"},
            "AUTH_PROVIDER",
        ),
        (
            "dev_auth_provider_in_prod",
            {"AUTH_PROVIDER": "development"},
            "AUTH_PROVIDER='development'",
        ),
    ],
)
def test_production_startup_fails_closed_on_insecure_or_missing_jwt_config(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    case_name: str,
    overrides: dict[str, str],
    expected_msg_fragment: str,
) -> None:
    """
    Verify production startup ALWAYS fails closed before accepting requests across
    every invalid secret/algorithm/issuer/audience/environment configuration,
    even when strict=False is passed or STARTUP_VALIDATION_STRICT=False.
    """
    _isolate_validator_storage(tmp_path, monkeypatch)
    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "AUTH_PROVIDER", "production")
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", "prod_a3_strong_secret_key_at_least_32b!")
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "JWT_ISSUER", "seance-prod-auth")
    monkeypatch.setattr(settings, "JWT_AUDIENCE", "seance-prod-api")
    monkeypatch.setattr(settings, "STARTUP_VALIDATION_STRICT", False, raising=False)
    for k, v in overrides.items():
        monkeypatch.setattr(settings, k, v)
    reset_auth_provider_for_testing(None)

    try:
        # 1. Invalid config must NEVER activate DevelopmentAuthProvider
        assert isinstance(get_auth_provider(), ProductionAuthProvider), f"{case_name} selected non-production provider"

        # 2. StartupValidator must report can_start=False and raise even with strict=False
        validator = StartupValidator()
        with pytest.raises(StartupValidationError) as exc_info:
            validator.run_validation(strict=False)

        report = exc_info.value.report
        assert report.can_start is False
        assert report.critical_failures >= 1
        assert expected_msg_fragment in str(exc_info.value)

        # 3. Verify configured secret value never leaks into error message or check output
        raw_secret = overrides.get("JWT_SECRET_KEY", "prod_a3_strong_secret_key_at_least_32b!").strip()
        if raw_secret and len(raw_secret) >= 8:
            assert raw_secret not in str(exc_info.value)
            assert raw_secret not in json.dumps(report.to_dict())

        # 4. create_app() must block application construction before serving any request
        with pytest.raises(RuntimeError):
            create_app()
    finally:
        reset_database_provider(None)
        reset_auth_provider_for_testing(None)


def test_production_startup_succeeds_with_explicit_valid_configuration(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify valid explicit production configuration boots cleanly and passes /ready."""
    _isolate_validator_storage(tmp_path, monkeypatch)
    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "AUTH_PROVIDER", "production")
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", "prod_a3_explicit_strong_signing_key_32b!")
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "JWT_ISSUER", "seance-prod-auth")
    monkeypatch.setattr(settings, "JWT_AUDIENCE", "seance-prod-api")
    reset_auth_provider_for_testing(None)

    try:
        assert validate_auth_configuration() == []
        validator = StartupValidator()
        report = validator.run_validation(strict=True)
        assert report.can_start is True
        assert report.critical_failures == 0

        app = create_app()
        with TestClient(app) as client:
            r_ready = client.get("/ready")
            assert r_ready.status_code == 200
            assert r_ready.json()["status"] == "ready"
    finally:
        reset_database_provider(None)
        reset_auth_provider_for_testing(None)


# ---------------------------------------------------------------------------
# 2. Runtime Authentication Matrix (DEV & PROD) & Zero-Side-Effect Proofs
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "mode_label,env_val,provider_val,expected_issuer,expected_audience",
    [
        ("DEV", "development", "development", "legis_saas_auth_engine", "legis_saas_dev_api"),
        ("PROD", "production", "production", "seance-prod-auth", "seance-prod-api"),
    ],
)
def test_runtime_adversarial_matrix_dev_and_prod(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    mode_label: str,
    env_val: str,
    provider_val: str,
    expected_issuer: str,
    expected_audience: str,
) -> None:
    """
    Verify runtime enforcement on POST /api/v1/monitoring/sync-live in DEV and PROD:
    - Old default secret & .env placeholder signed tokens -> 401
    - Runtime misconfiguration to default/placeholder/missing secret/audience -> 401
    - Missing audience & unrelated audience -> 401
    - Wrong issuer, expired, future nbf, revoked, alg=none, HS512, plaintext, malformed -> 401
    - Valid MEMBER / VIEWER / cross-tenant -> 403
    - Valid OWNER / ADMIN with required issuer & audience -> 200
    """
    _isolate_validator_storage(tmp_path, monkeypatch)
    prod_secret = "prod_a3_explicit_strong_signing_key_32b!"
    monkeypatch.setattr(settings, "ENV", env_val)
    monkeypatch.setattr(settings, "AUTH_PROVIDER", provider_val)
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", prod_secret)
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "JWT_ISSUER", expected_issuer)
    monkeypatch.setattr(settings, "JWT_AUDIENCE", expected_audience)
    reset_auth_provider_for_testing(None)

    mon_dir = tmp_path / "iso_monitoring"
    live_dir = tmp_path / "iso_live"
    audit_dir = tmp_path / "iso_audit"
    mon_repo = MonitoringRepository(monitoring_root=mon_dir)
    live_repo = LiveKnowledgeRepository(storage_dir=live_dir)
    reg = MonitoringSourceRegistry(state_path=mon_dir / "source_registry_state.json")
    reg.save_state()
    proc = UpdateProcessor(monitoring_repo=mon_repo, live_knowledge_repo=live_repo)
    sync_calls = 0

    def _source_fn() -> list[Any]:
        nonlocal sync_calls
        sync_calls += 1
        return []

    runner = MonitoringRunner(
        source_registry=reg,
        monitoring_repo=mon_repo,
        update_processor=proc,
        max_retries=0,
        source_overrides={
            s: (_source_fn if s == "central_lok_sabha" else (lambda: []))
            for s in (
                "central_lok_sabha",
                "central_rajya_sabha",
                "central_prs",
                "state_andhra_pradesh",
                "state_karnataka",
                "state_kerala",
                "state_telangana",
            )
        },
    )
    audit_repo = AuditLogRepository(root_dir=audit_dir)

    app = create_app()
    app.dependency_overrides[get_monitoring_runner] = lambda: runner
    app.dependency_overrides[get_audit_log_repository] = lambda: audit_repo
    client = TestClient(app)

    try:
        now = int(time.time())
        base_claims = {
            "sub": "u_admin_a3",
            "tenant_id": "org_a",
            "role": "ADMIN",
            "roles": ["ADMIN"],
            "iat": now - 10,
            "exp": now + 3600,
            "iss": expected_issuer,
            "aud": expected_audience,
        }

        tok_admin = create_session_token(
            "u_admin_a3", "org_a", role="ADMIN", secret_key=prod_secret, issuer=expected_issuer, audience=expected_audience
        )
        tok_owner = create_session_token(
            "u_owner_a3", "org_a", role="OWNER", secret_key=prod_secret, issuer=expected_issuer, audience=expected_audience
        )
        tok_member = create_session_token(
            "u_member_a3", "org_a", role="MEMBER", secret_key=prod_secret, issuer=expected_issuer, audience=expected_audience
        )
        tok_viewer = create_session_token(
            "u_viewer_a3", "org_a", role="VIEWER", secret_key=prod_secret, issuer=expected_issuer, audience=expected_audience
        )
        tok_revoked = create_session_token(
            "u_revoked_a3", "org_a", role="ADMIN", secret_key=prod_secret, issuer=expected_issuer, audience=expected_audience
        )
        revoke_token(tok_revoked)

        # Forged tokens signed with old default or .env placeholder secrets
        forged_old_default = create_session_token(
            "u_atk", "org_a", role="ADMIN", secret_key="legis_saas_default_secret_key_2026", issuer=expected_issuer, audience=expected_audience
        )
        forged_dotenv_placeholder = create_session_token(
            "u_atk", "org_a", role="ADMIN", secret_key="change_this_jwt_secret_in_production_32chars", issuer=expected_issuer, audience=expected_audience
        )

        # Validly signed tokens violating audience / issuer / time / alg controls
        missing_aud_tok = _craft_jwt(
            {"alg": "HS256", "typ": "JWT"},
            {k: v for k, v in base_claims.items() if k != "aud"},
            secret=prod_secret,
        )
        unrelated_aud_tok = _craft_jwt(
            {"alg": "HS256", "typ": "JWT"},
            {**base_claims, "aud": "unrelated-foreign-service"},
            secret=prod_secret,
        )
        wrong_iss_tok = create_session_token(
            "u_admin_a3", "org_a", role="ADMIN", secret_key=prod_secret, issuer="untrusted-issuer", audience=expected_audience
        )
        expired_tok = create_session_token(
            "u_admin_a3", "org_a", role="ADMIN", expires_in_seconds=-30, secret_key=prod_secret, issuer=expected_issuer, audience=expected_audience
        )
        future_nbf_tok = create_session_token(
            "u_admin_a3", "org_a", role="ADMIN", secret_key=prod_secret, issuer=expected_issuer, audience=expected_audience, not_before_offset_seconds=600
        )
        unsigned_tok = _craft_jwt({"alg": "none", "typ": "JWT"}, base_claims, secret="", sign=False)
        hs512_tok = _craft_jwt({"alg": "HS512", "typ": "JWT"}, base_claims, secret=prod_secret)

        rejected_cases = [
            ("missing_auth", {}, 401),
            ("forged_old_default_secret", {"Authorization": f"Bearer {forged_old_default}"}, 401),
            ("forged_dotenv_placeholder_secret", {"Authorization": f"Bearer {forged_dotenv_placeholder}"}, 401),
            ("signed_missing_audience", {"Authorization": f"Bearer {missing_aud_tok}"}, 401),
            ("signed_unrelated_audience", {"Authorization": f"Bearer {unrelated_aud_tok}"}, 401),
            ("signed_wrong_issuer", {"Authorization": f"Bearer {wrong_iss_tok}"}, 401),
            ("expired_token", {"Authorization": f"Bearer {expired_tok}"}, 401),
            ("future_nbf_token", {"Authorization": f"Bearer {future_nbf_tok}"}, 401),
            ("revoked_token", {"Authorization": f"Bearer {tok_revoked}"}, 401),
            ("unsigned_alg_none", {"Authorization": f"Bearer {unsigned_tok}"}, 401),
            ("unsupported_alg_hs512", {"Authorization": f"Bearer {hs512_tok}"}, 401),
            ("plaintext_colon_token", {"Authorization": "Bearer attacker:org_a:ADMIN"}, 401),
            ("malformed_token", {"Authorization": "Bearer bad.token"}, 401),
            ("valid_member", {"Authorization": f"Bearer {tok_member}"}, 403),
            ("valid_viewer", {"Authorization": f"Bearer {tok_viewer}"}, 403),
            ("cross_tenant_admin", {"Authorization": f"Bearer {tok_admin}", "X-Tenant-ID": "org_b"}, 403),
        ]

        for label, hdr, expected_status in rejected_cases:
            calls_before = sync_calls
            reg_before = hashlib.sha256((mon_dir / "source_registry_state.json").read_bytes()).hexdigest()
            runs_before = len(list((mon_dir / "monitoring_runs").glob("run_*.json")))

            resp = client.post("/api/v1/monitoring/sync-live", headers=hdr)
            assert resp.status_code == expected_status, f"[{mode_label}] {label}: {resp.status_code} {resp.text}"
            assert sync_calls == calls_before
            assert hashlib.sha256((mon_dir / "source_registry_state.json").read_bytes()).hexdigest() == reg_before
            assert len(list((mon_dir / "monitoring_runs").glob("run_*.json"))) == runs_before

        # Server misconfiguration at runtime using forbidden default/placeholder secret
        # or omitted JWT_AUDIENCE must ALSO return 401 AUTH_MISCONFIGURED (zero syncs)
        for bad_attr, bad_val, bad_tok in (
            ("JWT_SECRET_KEY", "legis_saas_default_secret_key_2026", forged_old_default),
            ("JWT_SECRET_KEY", "change_this_jwt_secret_in_production_32chars", forged_dotenv_placeholder),
        ):
            with monkeypatch.context() as mp:
                mp.setattr(settings, bad_attr, bad_val)
                calls_before = sync_calls
                r_bad_cfg = client.post(
                    "/api/v1/monitoring/sync-live",
                    headers={"Authorization": f"Bearer {bad_tok}"},
                )
                assert r_bad_cfg.status_code == 401
                assert r_bad_cfg.json()["error"]["code"] == "AUTH_MISCONFIGURED"
                assert sync_calls == calls_before

        # In PROD mode, omitting JWT_AUDIENCE on the server side must fail closed (401)
        if mode_label == "PROD":
            with monkeypatch.context() as mp:
                mp.setattr(settings, "JWT_AUDIENCE", "")
                calls_before = sync_calls
                r_no_srv_aud = client.post(
                    "/api/v1/monitoring/sync-live",
                    headers={"Authorization": f"Bearer {missing_aud_tok}"},
                )
                assert r_no_srv_aud.status_code == 401
                assert r_no_srv_aud.json()["error"]["code"] == "AUTH_MISCONFIGURED"
                assert sync_calls == calls_before

        # Authorized OWNER and ADMIN with required issuer & audience succeed -> 200 OK
        r_owner = client.post(
            "/api/v1/monitoring/sync-live",
            headers={"Authorization": f"Bearer {tok_owner}"},
        )
        assert r_owner.status_code == 200
        assert sync_calls == 1

        r_admin = client.post(
            "/api/v1/monitoring/sync-live",
            headers={"Authorization": f"Bearer {tok_admin}", "X-Tenant-ID": "org_a"},
        )
        assert r_admin.status_code == 200
        assert sync_calls == 2
    finally:
        app.dependency_overrides.clear()
        reset_database_provider(None)
        reset_auth_provider_for_testing(None)
