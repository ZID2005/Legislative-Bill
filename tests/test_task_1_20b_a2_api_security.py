"""
tests/test_task_1_20b_a2_api_security.py
========================================
Task 1.20B-A2 — Independent Regression & Negative Security Test Suite for
Privileged API Security Hardening & Audit Integrity Remediation.

Covers:
1. SEC-V1: Centralized fail-closed JWT signature, issuer, algorithm, audience,
   expiry, nbf, revocation, malformed structure, and claim validation (DEV & PROD).
2. SEC-V2: Complete elimination of plaintext colon-delimited and opaque fallback
   tokens across DEV, PROD, missing config, invalid config, and mixed headers.
3. SEC-V3: Durable AuditLogEntry persistence via canonical AuditLogRepository,
   rejected request logging, secret redaction, retry deduplication, and explicit
   failure reporting (never 200 OK if mandatory audit persistence fails).
4. Section 6 Access Matrix + Zero-Side-Effect Proofs on POST /api/v1/monitoring/sync-live.
5. Cross-route verification (/api/v1/auth/me, /api/v1/auth/login, /api/v1/audit/logs,
   /api/v1/account/invite) and static codebase invariant checks.

All tests use isolated tmp_path storage and never touch production storage/ or baseline.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import time
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.auth.provider import (
    DevelopmentAuthProvider,
    ProductionAuthProvider,
    create_session_token,
    get_auth_provider,
    reset_auth_provider_for_testing,
    revoke_token,
)
from api.dependencies import (
    get_audit_log_repository,
    get_monitoring_runner,
    get_tenant_repository,
    get_user_repository,
)
from config.settings import settings
from schemas.audit_log import AuditLogEntry
from schemas.user import User, hash_password
from services.monitoring.monitoring_runner import MonitoringRunner
from services.monitoring.source_registry import MonitoringSourceRegistry
from services.monitoring.update_processor import UpdateProcessor
from storage.audit_log_repository import AuditLogRepository
from storage.live_knowledge_repository import LiveKnowledgeRepository
from storage.monitoring_repository import MonitoringRepository
from storage.tenant_repository import TenantRepository
from storage.user_repository import UserRepository


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _craft_raw_jwt(
    header: dict[str, Any],
    payload: dict[str, Any],
    *,
    secret: str = "unit_test_hmac_secret_key_32_bytes!",
    sign: bool = True,
    override_sig: str | None = None,
) -> str:
    h_seg = _b64url(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_seg = _b64url(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    if override_sig is not None:
        return f"{h_seg}.{p_seg}.{override_sig}"
    if not sign:
        return f"{h_seg}.{p_seg}."
    signing_input = f"{h_seg}.{p_seg}".encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_seg}.{p_seg}.{_b64url(sig)}"


def _dir_digest(root: Path) -> str:
    if not root.exists():
        return "MISSING"
    files = sorted(p for p in root.rglob("*") if p.is_file())
    h = hashlib.sha256()
    for f in files:
        h.update(f"{f.relative_to(root).as_posix()}:{hashlib.sha256(f.read_bytes()).hexdigest()}\n".encode("utf-8"))
    return h.hexdigest()


class _IsolatedHarness:
    """Isolated runtime environment with side-effect counters for sync-live tests."""

    def __init__(self, tmp_path: Path, *, max_retries: int = 0) -> None:
        self.tmp_path = tmp_path
        self.mon_dir = tmp_path / "monitoring"
        self.live_dir = tmp_path / "live_knowledge"
        self.audit_dir = tmp_path / "audit"
        self.reg_path = self.mon_dir / "source_registry_state.json"

        self.mon_repo = MonitoringRepository(monitoring_root=self.mon_dir)
        self.live_repo = LiveKnowledgeRepository(storage_dir=self.live_dir)
        self.registry = MonitoringSourceRegistry(state_path=self.reg_path)
        self.audit_repo = AuditLogRepository(root_dir=self.audit_dir)
        self.processor = UpdateProcessor(
            monitoring_repo=self.mon_repo,
            live_knowledge_repo=self.live_repo,
        )

        # Initialize deterministic initial registry file so pre/post SHA-256 can be asserted
        self.registry.save_state()
        self.sync_invocations = 0
        self.transient_attempts = 0
        self.simulate_transient_first_failure = False

        def _source_fn() -> list[Any]:
            self.sync_invocations += 1
            if self.simulate_transient_first_failure:
                self.transient_attempts += 1
                if self.transient_attempts == 1:
                    raise ConnectionError("Simulated transient upstream timeout")
            return []

        def _noop_source() -> list[Any]:
            return []

        self.runner = MonitoringRunner(
            source_registry=self.registry,
            monitoring_repo=self.mon_repo,
            update_processor=self.processor,
            max_retries=max_retries,
            source_overrides={
                "central_lok_sabha": _source_fn,
                "central_rajya_sabha": _noop_source,
                "central_prs": _noop_source,
                "state_andhra_pradesh": _noop_source,
                "state_karnataka": _noop_source,
                "state_kerala": _noop_source,
                "state_telangana": _noop_source,
            },
        )

    def snapshot(self) -> dict[str, Any]:
        runs = sorted((self.mon_dir / "monitoring_runs").glob("run_*.json"))
        live_recs = sorted((self.live_dir / "records").glob("*.json")) if (self.live_dir / "records").exists() else []
        reg_sha = hashlib.sha256(self.reg_path.read_bytes()).hexdigest()
        return {
            "sync_invocations": self.sync_invocations,
            "reg_sha256": reg_sha,
            "run_count": len(runs),
            "live_record_count": len(live_recs),
            "mon_digest": _dir_digest(self.mon_dir),
            "live_digest": _dir_digest(self.live_dir),
        }


@pytest.fixture()
def sync_env(tmp_path: Path):
    """Provide an isolated FastAPI TestClient wired to tmp_path repositories."""
    app = create_app()
    harness = _IsolatedHarness(tmp_path)
    app.dependency_overrides[get_monitoring_runner] = lambda: harness.runner
    app.dependency_overrides[get_audit_log_repository] = lambda: harness.audit_repo
    reset_auth_provider_for_testing(None)
    client = TestClient(app)
    try:
        yield client, harness, app
    finally:
        app.dependency_overrides.clear()
        reset_auth_provider_for_testing(None)


def _assert_no_sync_side_effects(harness: _IsolatedHarness, before: dict[str, Any]) -> None:
    after = harness.snapshot()
    assert after["sync_invocations"] == before["sync_invocations"], "Synchronization connector was invoked on rejected request!"
    assert after["reg_sha256"] == before["reg_sha256"], "source_registry_state.json mutated on rejected request!"
    assert after["run_count"] == before["run_count"], "MonitoringRun persisted on rejected request!"
    assert after["live_record_count"] == before["live_record_count"], "Legislative live records changed on rejected request!"
    assert after["live_digest"] == before["live_digest"], "Live knowledge storage modified on rejected request!"
    assert after["mon_digest"] == before["mon_digest"], "Monitoring storage modified on rejected request!"


# ---------------------------------------------------------------------------
# 1. SEC-V1 — JWT Issuer, Algorithm, Signature & Claim Validation (12 Cases)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "env_name,provider_name",
    [
        ("development", "development"),
        ("production", "production"),
    ],
)
def test_sec_v1_jwt_verification_matrix_dev_and_prod(
    sync_env,
    monkeypatch: pytest.MonkeyPatch,
    env_name: str,
    provider_name: str,
) -> None:
    """Test all 12 SEC-V1 JWT cases in both DEV and PROD deployment configurations."""
    client, harness, _ = sync_env
    secret = "unit_test_hmac_secret_key_32_bytes!"
    monkeypatch.setattr(settings, "ENV", env_name)
    monkeypatch.setattr(settings, "AUTH_PROVIDER", provider_name)
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", secret)
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "JWT_ISSUER", "legis_saas_auth_engine")
    monkeypatch.setattr(settings, "JWT_AUDIENCE", "seance-api")
    reset_auth_provider_for_testing(None)

    base_claims = {
        "sub": "u_admin_01",
        "tenant_id": "org_alpha",
        "role": "ADMIN",
        "roles": ["ADMIN"],
        "iat": int(time.time()) - 10,
        "exp": int(time.time()) + 3600,
        "iss": "legis_saas_auth_engine",
        "aud": "seance-api",
    }

    # Case 2: Forged 3-part JWT with different issuer (previously bypassed signature check!)
    forged_diff_issuer = _craft_raw_jwt(
        {"alg": "HS256", "typ": "JWT"},
        {**base_claims, "iss": "https://attacker.idp.example/"},
        secret="wrong_signing_key_123456",
    )

    # Case 3: Forged JWT claiming ADMIN under canonical issuer
    forged_admin_jwt = _craft_raw_jwt(
        {"alg": "HS256", "typ": "JWT"},
        base_claims,
        secret="attacker_key_material_999",
    )

    # Case 4: Unsigned JWTs (alg=none empty signature and non-empty signature)
    unsigned_empty = _craft_raw_jwt({"alg": "none", "typ": "JWT"}, base_claims, sign=False)
    unsigned_sig = _craft_raw_jwt({"alg": "None", "typ": "JWT"}, base_claims, override_sig="fakesig")

    # Case 5: Tampered signature & MEMBER signature transplanted onto ADMIN payload
    valid_member = create_session_token(
        "u_mem", "org_alpha", role="MEMBER", secret_key=secret, audience="seance-api"
    )
    m_parts = valid_member.split(".")
    valid_admin = create_session_token(
        "u_admin_01", "org_alpha", role="ADMIN", secret_key=secret, audience="seance-api"
    )
    a_parts = valid_admin.split(".")
    tampered_sig = f"{a_parts[0]}.{a_parts[1]}.{a_parts[2][:-1]}{'A' if a_parts[2][-1] != 'A' else 'B'}"
    transplanted_payload = f"{a_parts[0]}.{a_parts[1]}.{m_parts[2]}"

    # Case 6: Unsupported algorithms in JWT header
    hs512_jwt = _craft_raw_jwt({"alg": "HS512", "typ": "JWT"}, base_claims, secret=secret)
    rs256_jwt = _craft_raw_jwt({"alg": "RS256", "typ": "JWT"}, base_claims, secret=secret)

    # Case 7: Expired token & not-yet-valid nbf token
    expired_jwt = create_session_token(
        "u_admin_01", "org_alpha", role="ADMIN", expires_in_seconds=-30, secret_key=secret, audience="seance-api"
    )
    future_nbf_jwt = create_session_token(
        "u_admin_01", "org_alpha", role="ADMIN", secret_key=secret, audience="seance-api", not_before_offset_seconds=600
    )

    # Case 8: Revoked token
    revoked_jwt = create_session_token(
        "u_revoked", "org_alpha", role="ADMIN", secret_key=secret, audience="seance-api"
    )
    revoke_token(revoked_jwt)

    # Case 9: Wrong audience & missing audience when JWT_AUDIENCE is configured
    wrong_aud_jwt = create_session_token(
        "u_admin_01", "org_alpha", role="ADMIN", secret_key=secret, audience="other-service"
    )
    missing_aud_jwt = _craft_raw_jwt(
        {"alg": "HS256", "typ": "JWT"},
        {k: v for k, v in base_claims.items() if k != "aud"},
        secret=secret,
    )

    # Case 10: Unknown issuer EVEN WHEN cryptographically signed with server secret
    unknown_issuer_signed = create_session_token(
        "u_admin_01", "org_alpha", role="ADMIN", secret_key=secret, issuer="evil_external_issuer", audience="seance-api"
    )

    # Case 11: Malformed JWTs
    malformed_tokens = [
        "onlyonepart",
        "two.parts",
        "one.two.three.four",
        "not$b64.not$b64.not$b64",
        f"{_b64url(b'[1,2,3]')}.{a_parts[1]}.sig",  # header not JSON object
        "invalid_token",
    ]

    # Case 12: Missing / conflicting required claims (signed cleanly, still rejected)
    missing_sub = _craft_raw_jwt(
        {"alg": "HS256", "typ": "JWT"},
        {k: v for k, v in base_claims.items() if k != "sub"},
        secret=secret,
    )
    missing_tenant = _craft_raw_jwt(
        {"alg": "HS256", "typ": "JWT"},
        {k: v for k, v in base_claims.items() if k != "tenant_id"},
        secret=secret,
    )
    missing_exp = _craft_raw_jwt(
        {"alg": "HS256", "typ": "JWT"},
        {k: v for k, v in base_claims.items() if k != "exp"},
        secret=secret,
    )
    missing_role = _craft_raw_jwt(
        {"alg": "HS256", "typ": "JWT"},
        {k: v for k, v in base_claims.items() if k not in ("role", "roles")},
        secret=secret,
    )
    invalid_role = _craft_raw_jwt(
        {"alg": "HS256", "typ": "JWT"},
        {**base_claims, "role": "SUPERUSER", "roles": ["SUPERUSER"]},
        secret=secret,
    )

    rejected_cases = [
        ("forged_diff_issuer", forged_diff_issuer),
        ("forged_admin_jwt", forged_admin_jwt),
        ("unsigned_empty", unsigned_empty),
        ("unsigned_sig", unsigned_sig),
        ("tampered_sig", tampered_sig),
        ("transplanted_payload", transplanted_payload),
        ("alg_hs512", hs512_jwt),
        ("alg_rs256", rs256_jwt),
        ("expired", expired_jwt),
        ("future_nbf", future_nbf_jwt),
        ("revoked", revoked_jwt),
        ("wrong_aud", wrong_aud_jwt),
        ("missing_aud", missing_aud_jwt),
        ("unknown_issuer_signed", unknown_issuer_signed),
        ("missing_sub", missing_sub),
        ("missing_tenant", missing_tenant),
        ("missing_exp", missing_exp),
        ("missing_role", missing_role),
        ("invalid_role", invalid_role),
    ] + [(f"malformed_{idx}", tok) for idx, tok in enumerate(malformed_tokens)]

    for label, tok in rejected_cases:
        before = harness.snapshot()
        resp = client.post(
            "/api/v1/monitoring/sync-live",
            headers={"Authorization": f"Bearer {tok}"},
        )
        assert resp.status_code == 401, f"[{env_name}] Case {label} expected 401, got {resp.status_code}: {resp.text}"
        _assert_no_sync_side_effects(harness, before)

    # Case 6b: PEM public-key / HMAC algorithm confusion rejection
    with monkeypatch.context() as mp:
        mp.setattr(settings, "JWT_SECRET_KEY", "-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A\n-----END PUBLIC KEY-----")
        before = harness.snapshot()
        r_pem = client.post(
            "/api/v1/monitoring/sync-live",
            headers={"Authorization": f"Bearer {valid_admin}"},
        )
        assert r_pem.status_code == 401
        _assert_no_sync_side_effects(harness, before)

    # Case 1: Correctly signed valid ADMIN token -> 200 OK
    resp_ok = client.post(
        "/api/v1/monitoring/sync-live",
        headers={"Authorization": f"Bearer {valid_admin}", "X-Tenant-ID": "org_alpha"},
    )
    assert resp_ok.status_code == 200
    assert harness.sync_invocations == 1


# ---------------------------------------------------------------------------
# 2. SEC-V2 — Plaintext Structured-Token & Config Misconfiguration Matrix
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "scenario,env_overrides",
    [
        ("dev_mode", {"ENV": "development", "AUTH_PROVIDER": "development"}),
        ("prod_mode", {"ENV": "production", "AUTH_PROVIDER": "production"}),
        ("missing_config", {"ENV": "", "AUTH_PROVIDER": "", "JWT_SECRET_KEY": "", "JWT_ISSUER": ""}),
        ("invalid_config", {"ENV": "staging_unknown", "AUTH_PROVIDER": "legacy_plaintext", "JWT_ALGORITHM": "none"}),
    ],
)
def test_sec_v2_plaintext_tokens_rejected_across_all_config_modes(
    sync_env,
    monkeypatch: pytest.MonkeyPatch,
    scenario: str,
    env_overrides: dict[str, str],
) -> None:
    """Verify plaintext structured tokens and dev fallbacks are blocked in every mode."""
    client, harness, _ = sync_env
    valid_secret = "unit_test_hmac_secret_key_32_bytes!"
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", valid_secret)
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "JWT_ISSUER", "legis_saas_auth_engine")
    monkeypatch.setattr(settings, "JWT_AUDIENCE", "seance-api" if scenario != "missing_config" else "")
    for k, v in env_overrides.items():
        monkeypatch.setattr(settings, k, v)
    reset_auth_provider_for_testing(None)

    valid_jwt = create_session_token("u_admin", "org_a", role="ADMIN", secret_key=valid_secret)

    # Include all SEC-V2 plaintext + mixed JWT/plaintext bypass payloads
    attack_headers = [
        {"Authorization": "Bearer attacker:org_a:ADMIN"},
        {"Authorization": "Bearer attacker:org_a:OWNER"},
        {"Authorization": "Bearer admin:org_a"},
        {"Authorization": "Bearer opaque_arbitrary_bearer_token"},
        {"Authorization": f"Bearer {valid_jwt} attacker:org_a:ADMIN"},
        {"Authorization": f"Bearer attacker:org_a:ADMIN {valid_jwt}"},
        {"Authorization": f"Bearer {valid_jwt}:attacker:org_a:ADMIN"},
        {"Authorization": f"Bearer attacker:org_a:ADMIN,{valid_jwt}"},
        {"Authorization": "Basic attacker:org_a:ADMIN"},
        {"Authorization": "attacker:org_a:ADMIN"},
        {"X-Tenant-ID": "org_a", "X-User-ID": "attacker"},
        {},
    ]

    for hdr in attack_headers:
        before = harness.snapshot()
        resp = client.post("/api/v1/monitoring/sync-live", headers=hdr)
        assert resp.status_code == 401, (
            f"[{scenario}] Payload {hdr} bypassed auth with status {resp.status_code}: {resp.text}"
        )
        _assert_no_sync_side_effects(harness, before)


def test_sec_v2_production_auth_provider_direct_no_structured_or_hash_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Directly verify ProductionAuthProvider rejects colon-delimited and opaque tokens."""
    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "AUTH_PROVIDER", "production")
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", "unit_test_hmac_secret_key_32_bytes!")
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "JWT_ISSUER", "legis_saas_auth_engine")
    monkeypatch.setattr(settings, "JWT_AUDIENCE", "seance-api")

    provider = ProductionAuthProvider()
    for bad_auth in (
        "Bearer attacker:org_a:ADMIN",
        "Bearer opaque_non_jwt_token",
        "Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJhIiwidGVuYW50X2lkIjoib3JnX2EiLCJyb2xlIjoiQURNSU4ifQ.",
    ):
        with pytest.raises(Exception) as exc_info:
            provider.authenticate(authorization=bad_auth)
        assert getattr(exc_info.value, "status_code", None) == 401


# ---------------------------------------------------------------------------
# 3. Section 6 Access Matrix & Zero-Side-Effect Proofs
# ---------------------------------------------------------------------------


def test_section6_privileged_sync_live_access_matrix(
    sync_env,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Reproduce every row of the Section 6 authorization matrix with side-effect proofs."""
    client, harness, _ = sync_env
    secret = "unit_test_hmac_secret_key_32_bytes!"
    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "AUTH_PROVIDER", "production")
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", secret)
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "JWT_ISSUER", "legis_saas_auth_engine")
    monkeypatch.setattr(settings, "JWT_AUDIENCE", "seance-api")
    reset_auth_provider_for_testing(None)

    member_jwt = create_session_token("u_member", "org_a", role="MEMBER", secret_key=secret)
    viewer_jwt = create_session_token("u_viewer", "org_a", role="VIEWER", secret_key=secret)
    admin_jwt = create_session_token("u_admin", "org_a", role="ADMIN", secret_key=secret)
    owner_jwt = create_session_token("u_owner", "org_a", role="OWNER", secret_key=secret)

    forged_jwt = _craft_raw_jwt(
        {"alg": "HS256", "typ": "JWT"},
        {"sub": "atk", "tenant_id": "org_a", "role": "ADMIN", "exp": int(time.time()) + 300, "iss": "legis_saas_auth_engine"},
        secret="wrong_secret_1234",
    )
    unsigned_jwt = _craft_raw_jwt(
        {"alg": "none", "typ": "JWT"},
        {"sub": "atk", "tenant_id": "org_a", "role": "ADMIN", "exp": int(time.time()) + 300, "iss": "legis_saas_auth_engine"},
        sign=False,
    )
    expired_jwt = create_session_token("u_admin", "org_a", role="ADMIN", expires_in_seconds=-10, secret_key=secret)
    unknown_issuer_jwt = create_session_token(
        "u_admin", "org_a", role="ADMIN", secret_key=secret, issuer="rogue_issuer"
    )

    matrix = [
        ("missing_credentials", {}, 401),
        ("forged_jwt", {"Authorization": f"Bearer {forged_jwt}"}, 401),
        ("unsigned_jwt", {"Authorization": f"Bearer {unsigned_jwt}"}, 401),
        ("expired_jwt", {"Authorization": f"Bearer {expired_jwt}"}, 401),
        ("plaintext_structured", {"Authorization": "Bearer attacker:org_a:ADMIN"}, 401),
        ("unknown_issuer", {"Authorization": f"Bearer {unknown_issuer_jwt}"}, 401),
        ("valid_member", {"Authorization": f"Bearer {member_jwt}"}, 403),
        ("valid_viewer", {"Authorization": f"Bearer {viewer_jwt}"}, 403),
        ("cross_tenant_admin", {"Authorization": f"Bearer {admin_jwt}", "X-Tenant-ID": "org_b"}, 403),
    ]

    for label, hdr, expected_status in matrix:
        before = harness.snapshot()
        resp = client.post("/api/v1/monitoring/sync-live", headers=hdr)
        assert resp.status_code == expected_status, f"{label}: got {resp.status_code} ({resp.text})"
        _assert_no_sync_side_effects(harness, before)

    # Valid OWNER -> 200 Authorized
    before_owner = harness.snapshot()
    r_owner = client.post(
        "/api/v1/monitoring/sync-live",
        headers={"Authorization": f"Bearer {owner_jwt}", "X-Request-ID": "req-owner-sync-001"},
    )
    assert r_owner.status_code == 200
    assert harness.sync_invocations == before_owner["sync_invocations"] + 1

    # Valid ADMIN -> 200 Authorized
    before_admin = harness.snapshot()
    r_admin = client.post(
        "/api/v1/monitoring/sync-live",
        headers={
            "Authorization": f"Bearer {admin_jwt}",
            "X-Tenant-ID": "org_a",
            "X-Request-ID": "req-admin-sync-002",
        },
    )
    assert r_admin.status_code == 200
    assert harness.sync_invocations == before_admin["sync_invocations"] + 1


# ---------------------------------------------------------------------------
# 4. SEC-V3 — Audit Persistence, Redaction, Deduplication & Failure Handling
# ---------------------------------------------------------------------------


def test_sec_v3_durable_audit_records_outcomes_and_secret_redaction(
    sync_env,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify durable canonical audit records for authorized and rejected sync attempts."""
    client, harness, _ = sync_env
    secret = "unit_test_hmac_secret_key_32_bytes!"
    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "AUTH_PROVIDER", "production")
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", secret)
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "JWT_ISSUER", "legis_saas_auth_engine")
    monkeypatch.setattr(settings, "JWT_AUDIENCE", "seance-api")
    reset_auth_provider_for_testing(None)

    admin_jwt = create_session_token("u_admin_audit", "org_audit", role="ADMIN", secret_key=secret, audience="seance-api")
    member_jwt = create_session_token("u_member_audit", "org_audit", role="MEMBER", secret_key=secret)
    forged_victim_jwt = _craft_raw_jwt(
        {"alg": "HS256", "typ": "JWT"},
        {"sub": "attacker", "tenant_id": "org_audit", "role": "ADMIN", "exp": int(time.time()) + 300, "iss": "legis_saas_auth_engine"},
        secret="bad_secret_1234",
    )

    # 1. Authorized sync with explicit correlation ID
    r_ok = client.post(
        "/api/v1/monitoring/sync-live",
        headers={
            "Authorization": f"Bearer {admin_jwt}",
            "X-Request-ID": "corr-sync-ok-123",
        },
    )
    assert r_ok.status_code == 200
    assert r_ok.headers.get("X-Request-ID") == "corr-sync-ok-123"
    run_id = r_ok.json()["run_id"]

    # 2. Rejected 403 RBAC inside verified tenant
    r_403 = client.post(
        "/api/v1/monitoring/sync-live",
        headers={
            "Authorization": f"Bearer {member_jwt}",
            "X-Request-ID": "corr-sync-403-456",
        },
    )
    assert r_403.status_code == 403
    assert r_403.headers.get("X-Request-ID") == "corr-sync-403-456"

    # 3. Rejected 403 cross-tenant attempt
    r_cross = client.post(
        "/api/v1/monitoring/sync-live",
        headers={
            "Authorization": f"Bearer {admin_jwt}",
            "X-Tenant-ID": "org_victim",
            "X-Request-ID": "corr-sync-cross-789",
        },
    )
    assert r_cross.status_code == 403

    # 4. Rejected 401 forged JWT claiming org_audit -> must NOT pollute org_audit audit partition
    r_401 = client.post(
        "/api/v1/monitoring/sync-live",
        headers={
            "Authorization": f"Bearer {forged_victim_jwt}",
            "X-Request-ID": "corr-sync-401-999",
        },
    )
    assert r_401.status_code == 401

    # Inspect verified tenant audit log entries (2 lifecycle entries for corr-sync-ok-123 + 2 rejected 403s)
    org_entries = harness.audit_repo.list_entries(tenant_id="org_audit", limit=50)
    assert len(org_entries) == 4

    ok_entries = [e for e in org_entries if e.request_id == "corr-sync-ok-123"]
    assert len(ok_entries) == 2
    ok_entry, req_entry = ok_entries[0], ok_entries[1]

    assert req_entry.user_id == "u_admin_audit"
    assert req_entry.tenant_id == "org_audit"
    assert req_entry.action == "MONITORING_SYNC_LIVE"
    assert req_entry.resource == "monitoring_sync_live"
    assert req_entry.resource_id == "corr-sync-ok-123"
    assert req_entry.status == "REQUESTED"
    assert req_entry.details["lifecycle_state"] == "REQUESTED"
    assert req_entry.details["authz_outcome"] == "AUTHORIZED"

    assert ok_entry.user_id == "u_admin_audit"
    assert ok_entry.tenant_id == "org_audit"
    assert ok_entry.action == "MONITORING_SYNC_LIVE"
    assert ok_entry.resource == "monitoring_sync_live"
    assert ok_entry.resource_id == run_id
    assert ok_entry.status == "SUCCEEDED"
    assert ok_entry.timestamp
    assert ok_entry.details["authz_outcome"] == "AUTHORIZED"
    assert ok_entry.details["lifecycle_state"] == "SUCCEEDED"
    assert ok_entry.details["initial_audit_id"] == req_entry.audit_id
    assert ok_entry.details["result_category"] == "SYNC_COMPLETED"

    by_req = {e.request_id: e for e in org_entries if e.request_id != "corr-sync-ok-123"}

    denied_member = by_req["corr-sync-403-456"]
    assert denied_member.user_id == "u_member_audit"
    assert denied_member.status == "FAILURE"
    assert denied_member.details["authz_outcome"] == "DENIED_FORBIDDEN"
    assert denied_member.details["failure_category"] == "INSUFFICIENT_PERMISSIONS"

    denied_cross = by_req["corr-sync-cross-789"]
    assert denied_cross.tenant_id == "org_audit"
    assert denied_cross.status == "FAILURE"
    assert denied_cross.details["failure_category"] == "TENANT_ISOLATION_VIOLATION"

    # Unauthenticated rejection must be logged in _unauthenticated_security, never org_victim or attacker claims
    assert not (harness.audit_dir / "org_victim").exists()
    unauth_entries = harness.audit_repo.list_entries(tenant_id="_unauthenticated_security", limit=20)
    assert any(
        e.request_id == "corr-sync-401-999"
        and e.status == "FAILURE"
        and e.details.get("failure_category") == "INVALID_TOKEN_SIGNATURE"
        for e in unauth_entries
    )

    # Verify /api/v1/audit/logs exposes org_audit's entries ONLY to org_audit ADMIN (tenant isolation)
    r_audit_ok = client.get(
        "/api/v1/audit/logs",
        headers={"Authorization": f"Bearer {admin_jwt}"},
    )
    assert r_audit_ok.status_code == 200
    assert all(item["tenant_id"] == "org_audit" for item in r_audit_ok.json()["items"])

    other_tenant_admin = create_session_token("u_other", "org_other", role="ADMIN", secret_key=secret)
    r_audit_other = client.get(
        "/api/v1/audit/logs",
        headers={"Authorization": f"Bearer {other_tenant_admin}"},
    )
    assert r_audit_other.status_code == 200
    assert r_audit_other.json()["items"] == []

    # Verify zero sensitive material persisted in any audit JSONL file
    for jsonl in harness.audit_dir.rglob("audit_*.jsonl"):
        raw_text = jsonl.read_text(encoding="utf-8")
        assert admin_jwt not in raw_text
        assert member_jwt not in raw_text
        assert forged_victim_jwt not in raw_text
        assert secret not in raw_text
        assert "Bearer " not in raw_text

    # Verify sanitize_details scrubs embedded Bearer and JWT strings even in custom payloads
    sanitized_entry = AuditLogEntry(
        tenant_id="org_audit",
        user_id="u_admin_audit",
        action="TEST_REDACTION",
        resource="test",
        resource_id="1",
        details={
            "note": f"Bearer {admin_jwt}",
            "nested": {"raw_jwt": forged_victim_jwt},
            "list_vals": [admin_jwt, "safe_value"],
        },
    )
    sanitized_entry.validate()
    dumped = json.dumps(sanitized_entry.to_dict())
    assert admin_jwt not in dumped
    assert forged_victim_jwt not in dumped
    assert "safe_value" in dumped


def test_sec_v3_no_duplicate_audit_events_on_connector_retries(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify internal MonitoringRunner source retries produce a single API audit record."""
    app = create_app()
    harness = _IsolatedHarness(tmp_path, max_retries=2)
    harness.simulate_transient_first_failure = True
    app.dependency_overrides[get_monitoring_runner] = lambda: harness.runner
    app.dependency_overrides[get_audit_log_repository] = lambda: harness.audit_repo

    secret = "unit_test_hmac_secret_key_32_bytes!"
    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "AUTH_PROVIDER", "production")
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", secret)
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "JWT_ISSUER", "legis_saas_auth_engine")
    monkeypatch.setattr(settings, "JWT_AUDIENCE", "seance-api")
    reset_auth_provider_for_testing(None)

    try:
        client = TestClient(app)
        admin_jwt = create_session_token("u_retry_admin", "org_retry", role="ADMIN", secret_key=secret, audience="seance-api")
        resp = client.post(
            "/api/v1/monitoring/sync-live",
            headers={"Authorization": f"Bearer {admin_jwt}", "X-Request-ID": "corr-retry-single-audit"},
        )
        assert resp.status_code == 200
        assert harness.sync_invocations == 2  # initial attempt failed, retry succeeded
        entries = harness.audit_repo.list_entries(tenant_id="org_retry", limit=10)
        assert len(entries) == 2  # 1 pre-execution REQUESTED + 1 post-execution SUCCEEDED (zero duplicate attempts)
        assert entries[0].request_id == "corr-retry-single-audit"
        assert entries[0].status == "SUCCEEDED"
        assert entries[1].request_id == "corr-retry-single-audit"
        assert entries[1].status == "REQUESTED"
    finally:
        app.dependency_overrides.clear()
        reset_auth_provider_for_testing(None)


def test_sec_v3_audit_persistence_failure_is_explicitly_reported_never_200(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Verify failed mandatory audit persistence returns HTTP 500 AUDIT_PERSISTENCE_FAILED and runs 0 syncs."""

    class _FailingAuditRepo:
        def log(self, entry: AuditLogEntry) -> AuditLogEntry:
            raise OSError("Simulated immutable audit sink outage")

    app = create_app()
    harness = _IsolatedHarness(tmp_path)
    app.dependency_overrides[get_monitoring_runner] = lambda: harness.runner
    app.dependency_overrides[get_audit_log_repository] = lambda: _FailingAuditRepo()

    secret = "unit_test_hmac_secret_key_32_bytes!"
    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "AUTH_PROVIDER", "production")
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", secret)
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "JWT_ISSUER", "legis_saas_auth_engine")
    monkeypatch.setattr(settings, "JWT_AUDIENCE", "seance-api")
    reset_auth_provider_for_testing(None)

    try:
        client = TestClient(app)
        admin_jwt = create_session_token("u_admin_fail", "org_fail", role="ADMIN", secret_key=secret, audience="seance-api")
        before = harness.snapshot()
        with caplog.at_level(logging.ERROR):
            resp = client.post(
                "/api/v1/monitoring/sync-live",
                headers={"Authorization": f"Bearer {admin_jwt}", "X-Request-ID": "corr-audit-fail-01"},
            )
        assert resp.status_code == 500
        err_body = resp.json()["error"]
        assert err_body["code"] == "AUDIT_PERSISTENCE_FAILED"
        assert harness.sync_invocations == 0
        _assert_no_sync_side_effects(harness, before)
        assert any("Mandatory audit log persistence failed" in rec.message for rec in caplog.records)
    finally:
        app.dependency_overrides.clear()
        reset_auth_provider_for_testing(None)


# ---------------------------------------------------------------------------
# 5. Related Routes Cross-Check & Static Invariants
# ---------------------------------------------------------------------------


def test_related_auth_and_admin_routes_reject_forged_and_plaintext_tokens(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Ensure SEC-V1 and SEC-V2 fixes protect /auth/*, /account/*, and /audit/* routes."""
    app = create_app()
    iso_audit = AuditLogRepository(root_dir=tmp_path / "audit")
    iso_users = UserRepository(root_dir=tmp_path / "users")
    iso_tenants = TenantRepository(root_dir=tmp_path / "tenants")
    app.dependency_overrides[get_audit_log_repository] = lambda: iso_audit
    app.dependency_overrides[get_user_repository] = lambda: iso_users
    app.dependency_overrides[get_tenant_repository] = lambda: iso_tenants

    secret = "unit_test_hmac_secret_key_32_bytes!"
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", secret)
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "JWT_ISSUER", "legis_saas_auth_engine")
    monkeypatch.setattr(settings, "JWT_AUDIENCE", "seance-api")

    # Pre-seed a password-protected user in isolated storage for login checks
    iso_users.create(
        User(
            user_id="real_admin",
            tenant_id="org_probe",
            email="real_admin@org-probe.com",
            display_name="Real Admin",
            role="ADMIN",
            password_hash=hash_password("StrongPass123!"),
        )
    )

    try:
        client = TestClient(app)
        for env_name, prov_name in (("development", "development"), ("production", "production")):
            monkeypatch.setattr(settings, "ENV", env_name)
            monkeypatch.setattr(settings, "AUTH_PROVIDER", prov_name)
            reset_auth_provider_for_testing(None)

            forged_other_iss = _craft_raw_jwt(
                {"alg": "HS256", "typ": "JWT"},
                {"sub": "atk", "tenant_id": "org_a", "role": "OWNER", "exp": int(time.time()) + 300, "iss": "other_iss"},
                secret="wrong_secret_1234",
            )
            unsigned_jwt = _craft_raw_jwt(
                {"alg": "none", "typ": "JWT"},
                {"sub": "atk", "tenant_id": "org_a", "role": "OWNER", "exp": int(time.time()) + 300, "iss": "legis_saas_auth_engine"},
                sign=False,
            )

            for bad_tok in ("attacker:org_a:ADMIN", forged_other_iss, unsigned_jwt):
                hdr = {"Authorization": f"Bearer {bad_tok}"}
                assert client.get("/api/v1/auth/me", headers=hdr).status_code == 401
                assert client.get("/api/v1/audit/logs", headers=hdr).status_code == 401
                assert (
                    client.post(
                        "/api/v1/account/invite",
                        json={"email": "x@y.com", "role": "ADMIN"},
                        headers=hdr,
                    ).status_code
                    == 401
                )

            # Passwordless login against password-protected account must always return 401
            r_no_pw = client.post(
                "/api/v1/auth/login",
                json={"email": "real_admin@org-probe.com", "tenant_id": "org_probe"},
            )
            assert r_no_pw.status_code == 401

            if env_name == "development":
                # Auto-provisioned DEV login with 'admin' in email must NOT escalate to OWNER
                r_dev_admin_email = client.post(
                    "/api/v1/auth/login",
                    json={"email": "admin_auto@org-probe.com", "tenant_id": "org_probe"},
                )
                assert r_dev_admin_email.status_code == 200
                assert r_dev_admin_email.json()["role"] == "MEMBER"
            else:
                # PROD login must reject unknown users (no auto-provisioning)
                r_login_prod = client.post(
                    "/api/v1/auth/login",
                    json={"email": "admin_unknown@unknown-org.com", "password": "pw", "tenant_id": "org_probe"},
                )
                assert r_login_prod.status_code == 401

                # Valid password in PROD succeeds cleanly
                r_valid_prod = client.post(
                    "/api/v1/auth/login",
                    json={"email": "real_admin@org-probe.com", "password": "StrongPass123!", "tenant_id": "org_probe"},
                )
                assert r_valid_prod.status_code == 200
                assert r_valid_prod.json()["role"] == "ADMIN"
    finally:
        app.dependency_overrides.clear()
        reset_auth_provider_for_testing(None)


def test_codebase_api_auth_invariants_static_scan() -> None:
    """Confirm removed bypass symbols and broken audit imports stay absent from api/."""
    api_root = Path(__file__).resolve().parent.parent / "api"
    for py_file in sorted(api_root.rglob("*.py")):
        content = py_file.read_text(encoding="utf-8")
        assert "structured_token" not in content, f"Forbidden structured_token found in {py_file}"
        assert "dev_token" not in content, f"Forbidden dev_token found in {py_file}"
        assert "bearer_hash" not in content, f"Forbidden bearer_hash found in {py_file}"
        assert "schemas.saas" not in content, f"Forbidden schemas.saas import found in {py_file}"
