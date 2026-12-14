"""
tests/test_task_1_20b_d2_monitoring_rbac.py
===========================================
Task 1.20B-D2 — Comprehensive Adversarial Security & Sanitization Test Suite.

Validates EVERY operational monitoring and monitoring-AI endpoint across BOTH
Development and Production authentication modes against the complete adversarial
matrix:
  1. No Authorization header (and raw X-Tenant-ID / X-User-ID spoofing) -> 401
  2. Invalid JWT signature (wrong secret)                               -> 401
  3. Expired JWT (exp in past)                                          -> 401
  4. Wrong issuer (iss mismatch)                                        -> 401
  5. Wrong audience (aud mismatch)                                      -> 401
  6. Unsigned alg=none JWT / plaintext colon token / revoked JWT        -> 401
  7. Authenticated VIEWER                                               -> 403
  8. Authenticated MEMBER                                               -> 403
  9. Authenticated ADMIN with tenant mismatch (X-Tenant-ID != tid)      -> 403
 10. Authenticated OWNER with tenant mismatch (X-Tenant-ID != tid)      -> 403
 11. Valid ADMIN (matching tenant)                                      -> authorized
 12. Valid OWNER (matching tenant)                                      -> authorized

Also verifies:
- Invalid authentication NEVER falls back to DevelopmentAuthProvider identity.
- Public GET /api/v1/monitoring/latest-bills remains publicly accessible (200)
  and leaks ZERO sensitive operational/quarantine/diagnostic fields.
- GET /api/v1/freshness leaks ZERO quarantine records or internal failure diagnostics.
- GET /api/v1/auth/me accurately distinguishes Unauthenticated visitor (DEV fallback
  with is_authenticated=False / PROD 401), MEMBER, VIEWER, ADMIN, and OWNER.
- Zero writes to production storage/ or baseline files (strictly isolated tmp_path).
"""

from __future__ import annotations

import base64
import hashlib
import json
import time
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.auth.provider import (
    DEV_EXPLICIT_JWT_AUDIENCE,
    DEV_EXPLICIT_JWT_ISSUER,
    ProductionAuthProvider,
    clear_revoked_tokens_for_testing,
    create_session_token,
    reset_auth_provider_for_testing,
    revoke_token,
)
from api.dependencies import (
    get_audit_log_repository,
    get_monitoring_repository,
    get_monitoring_runner,
)
from api.routers import monitoring as monitoring_router_module
from config.settings import (
    PROVENANCE_DEPLOYMENT_ENV,
    settings,
)
from schemas.monitoring import LiveKnowledgeRecord
from services.monitoring.monitoring_runner import MonitoringRunner
from services.monitoring.source_registry import MonitoringSourceRegistry
from services.monitoring.update_processor import UpdateProcessor
from storage.audit_log_repository import AuditLogRepository
from storage.live_knowledge_repository import LiveKnowledgeRepository
from storage.monitoring_repository import MonitoringRepository


PROD_TEST_SECRET = "task_1_20b_d2_prod_secret_key_32bytes_ok!"
PROD_TEST_ISSUER = "https://auth.seance-prod.example.com"
PROD_TEST_AUDIENCE = "seance-prod-api"
WRONG_SECRET = "completely_wrong_signing_secret_32bytes!!"

SENSITIVE_PUBLIC_FIELDS = frozenset({
    "quarantined_count",
    "documents_quarantined",
    "documents_discovered",
    "documents_processed",
    "documents_rejected",
    "failed_count",
    "retry_count",
    "operational_detail",
    "error_summary",
    "error_message",
    "last_error",
    "last_error_at",
    "has_error",
    "scheduler_active",
    "next_scheduled_check",
    "polling_interval_hours",
    "freshness_threshold_hours",
    "last_checked_at",
    "last_attempted_at",
    "last_connected_at",
    "last_content_retrieved_at",
    "last_extracted_at",
    "last_verified_sync_at",
    "tls_verified",
    "tls_degraded",
    "extraction_status",
    "recognition_status",
    "recognition_confidence",
    "document_hash_sha256",
    "document_retrieval_failures",
    "identity_matched",
    "duplicate_discoveries",
    "delayed_sources_count",
    "degraded_sources_count",
    "offline_sources_count",
    "unverified_sources_count",
})


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _craft_alg_none_jwt(user_id: str, tenant_id: str, role: str, iss: str, aud: str) -> str:
    header = _b64url(json.dumps({"alg": "none", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    payload = _b64url(
        json.dumps(
            {
                "sub": user_id,
                "tenant_id": tenant_id,
                "role": role,
                "roles": [role],
                "iss": iss,
                "aud": aud,
                "iat": int(time.time()),
                "exp": int(time.time()) + 3600,
            },
            separators=(",", ":"),
        ).encode("utf-8")
    )
    return f"{header}.{payload}."


def _collect_all_keys(obj: Any, prefix: str = "") -> set[str]:
    found: set[str] = set()
    if isinstance(obj, dict):
        for k, v in obj.items():
            found.add(str(k))
            found.update(_collect_all_keys(v, f"{prefix}.{k}" if prefix else str(k)))
    elif isinstance(obj, list):
        for item in obj:
            found.update(_collect_all_keys(item, prefix))
    return found


def _build_isolated_monitoring_env(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    *,
    mode: str,
) -> tuple[TestClient, dict[str, Any]]:
    """
    Create an isolated FastAPI TestClient in either 'development' or 'production'
    auth mode, with isolated tmp_path storage for audit, monitoring, and live knowledge.
    """
    clear_revoked_tokens_for_testing()

    mon_dir = tmp_path / f"mon_{mode}"
    live_dir = tmp_path / f"live_{mode}"
    audit_dir = tmp_path / f"audit_{mode}"
    mon_dir.mkdir(parents=True, exist_ok=True)
    live_dir.mkdir(parents=True, exist_ok=True)
    audit_dir.mkdir(parents=True, exist_ok=True)

    mon_repo = MonitoringRepository(monitoring_root=mon_dir)
    live_repo = LiveKnowledgeRepository(storage_dir=live_dir)
    audit_repo = AuditLogRepository(root_dir=audit_dir)
    registry = MonitoringSourceRegistry(state_path=mon_dir / "source_registry_state.json")
    processor = UpdateProcessor(monitoring_repo=mon_repo, live_knowledge_repo=live_repo)

    # Seed one valid live-knowledge record and one quarantined record in isolated storage
    seeded_rec = LiveKnowledgeRecord(
        record_id="rec_d2_test_001",
        canonical_bill_id="the-test-transparency-bill-2026",
        bill_number="Bill No. 99 of 2026",
        title="The Test Transparency Bill, 2026",
        short_title="Test Transparency Bill",
        jurisdiction="central",
        live_status="VERIFIED",
        analytical_model_status="KNOWLEDGE_ONLY",
        discovered_by_source_id="central_prs",
        authority_name="Parliament of India",
        source_url="https://prsindia.org/billtrack/the-test-transparency-bill-2026",
        document_url="https://prsindia.org/files/bills/test-transparency-bill-2026.pdf",
        document_hash_sha256="a" * 64,
        document_retrieval_failures=2,
        duplicate_discoveries=3,
        introduction_date="2026-03-01",
        bill_status_text="Introduced",
        summary="A test bill verifying public legislative discovery sanitization.",
        recognition_status="RECOGNIZED",
        recognition_confidence=0.94,
    )
    live_repo.upsert(seeded_rec)
    live_repo.quarantine_record(
        raw_record={
            "title": "Secret Subordinate Quarantine Rule, 2026",
            "jurisdiction": "central",
            "source_url": "https://prsindia.org/billtrack/secret-subordinate-rule-2026",
        },
        reason="NON_BILL_SUBORDINATE_RULES",
        source_id="central_prs",
        details="Internal parser rejected subordinate rule text with stack trace detail",
    )

    # Inject a diagnostic error on a source to verify latest-bills NEVER leaks error_summary/operational_detail
    first_src = registry.get("central_lok_sabha")
    if first_src is not None:
        first_src.last_error = "TLS certificate verification failed against internal host C:\\secret\\cert.pem"
        first_src.failed_count = 7
        first_src.documents_quarantined = 4
        first_src.documents_discovered = 42
        first_src.documents_processed = 38
    registry.save_state()

    def _noop_source() -> list[Any]:
        return []

    runner = MonitoringRunner(
        source_registry=registry,
        monitoring_repo=mon_repo,
        update_processor=processor,
        max_retries=0,
        enable_live_fetch=False,
        source_overrides={
            "central_lok_sabha": _noop_source,
            "central_rajya_sabha": _noop_source,
            "central_prs": _noop_source,
            "state_andhra_pradesh": _noop_source,
            "state_karnataka": _noop_source,
            "state_kerala": _noop_source,
            "state_telangana": _noop_source,
        },
    )

    # Seed one run so /runs/{run_id} has a real ID to test 200 on valid admin
    seed_run_res = runner.run_once(trigger="test_seed", live_fetch=False)
    seed_run_id = seed_run_res["run_id"]

    if mode == "production":
        monkeypatch.setattr(settings, "ENV", "production")
        monkeypatch.setattr(settings, "AUTH_PROVIDER", "production")
        monkeypatch.setattr(settings, "JWT_SECRET_KEY", PROD_TEST_SECRET)
        monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
        monkeypatch.setattr(settings, "JWT_ISSUER", PROD_TEST_ISSUER)
        monkeypatch.setattr(settings, "JWT_AUDIENCE", PROD_TEST_AUDIENCE)
        monkeypatch.setattr(settings, "APPROVED_CONFIG_PROVIDER_ERROR", None)
        monkeypatch.setattr(
            settings,
            "get_security_config_provenance",
            lambda: {
                k: {"source": PROVENANCE_DEPLOYMENT_ENV, "approved_for_production": True}
                for k in (
                    "ENV",
                    "AUTH_PROVIDER",
                    "JWT_SECRET_KEY",
                    "JWT_ALGORITHM",
                    "JWT_ISSUER",
                    "JWT_AUDIENCE",
                )
            },
        )
        reset_auth_provider_for_testing(
            ProductionAuthProvider(
                secret_key=PROD_TEST_SECRET,
                algorithm="HS256",
                oidc_issuer=PROD_TEST_ISSUER,
                oidc_audience=PROD_TEST_AUDIENCE,
            )
        )
        secret = PROD_TEST_SECRET
        issuer = PROD_TEST_ISSUER
        audience = PROD_TEST_AUDIENCE
    else:
        monkeypatch.setattr(settings, "ENV", "development")
        monkeypatch.setattr(settings, "AUTH_PROVIDER", "development")
        monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
        monkeypatch.setattr(settings, "APPROVED_CONFIG_PROVIDER_ERROR", None)
        monkeypatch.setattr(
            settings,
            "get_security_config_provenance",
            lambda: {
                "ENV": {"source": PROVENANCE_DEPLOYMENT_ENV, "approved_for_production": True},
                "AUTH_PROVIDER": {"source": PROVENANCE_DEPLOYMENT_ENV, "approved_for_production": True},
                "JWT_SECRET_KEY": {"source": PROVENANCE_DEPLOYMENT_ENV, "approved_for_production": True},
                "JWT_ALGORITHM": {"source": PROVENANCE_DEPLOYMENT_ENV, "approved_for_production": True},
                "JWT_ISSUER": {"source": PROVENANCE_DEPLOYMENT_ENV, "approved_for_production": True},
                "JWT_AUDIENCE": {"source": PROVENANCE_DEPLOYMENT_ENV, "approved_for_production": True},
            },
        )
        reset_auth_provider_for_testing(None)
        secret = settings.JWT_SECRET_KEY
        issuer = (getattr(settings, "JWT_ISSUER", "") or DEV_EXPLICIT_JWT_ISSUER).strip()
        audience = (getattr(settings, "JWT_AUDIENCE", "") or DEV_EXPLICIT_JWT_AUDIENCE).strip()

    monkeypatch.setattr(monitoring_router_module, "_get_live_knowledge_repo", lambda: live_repo)

    app = create_app()
    app.dependency_overrides[get_monitoring_runner] = lambda: runner
    app.dependency_overrides[get_monitoring_repository] = lambda: mon_repo
    app.dependency_overrides[get_audit_log_repository] = lambda: audit_repo

    client = TestClient(app)
    ctx = {
        "app": app,
        "secret": secret,
        "issuer": issuer,
        "audience": audience,
        "seed_run_id": seed_run_id,
        "seed_record_id": seeded_rec.record_id,
        "audit_repo": audit_repo,
        "mon_repo": mon_repo,
        "live_repo": live_repo,
    }
    return client, ctx


def _all_operational_endpoints(seed_run_id: str, seed_record_id: str) -> list[tuple[str, str, dict[str, Any] | None]]:
    """Every operational monitoring endpoint + AI monitoring context endpoint."""
    return [
        ("GET", "/api/v1/monitoring/quarantine", None),
        ("GET", "/api/v1/monitoring/live-knowledge", None),
        ("GET", "/api/v1/monitoring/live-knowledge/stats", None),
        ("GET", f"/api/v1/monitoring/live-knowledge/{seed_record_id}", None),
        ("GET", "/api/v1/monitoring/runs", None),
        ("GET", f"/api/v1/monitoring/runs/{seed_run_id}", None),
        ("GET", "/api/v1/monitoring/changes", None),
        ("GET", "/api/v1/monitoring/changes/nonexistent_event_id", None),
        ("GET", "/api/v1/monitoring/events", None),
        ("GET", "/api/v1/monitoring/sources", None),
        ("GET", "/api/v1/monitoring/sources/central_lok_sabha", None),
        ("GET", "/api/v1/monitoring/scheduler", None),
        ("GET", "/api/v1/monitoring/status", None),
        ("GET", "/api/v1/monitoring/overview", None),
        ("GET", "/api/v1/monitoring/source-health", None),
        ("GET", "/api/v1/monitoring/bill-versions/the-test-transparency-bill-2026", None),
        ("POST", "/api/v1/monitoring/check", None),
        ("POST", "/api/v1/monitoring/sync-live", None),
        (
            "POST",
            "/api/v1/ai/ask",
            {
                "question": "Summarize monitoring status",
                "context_type": "monitoring",
                "context_id": "overview",
                "persona": "GENERAL_PUBLIC",
            },
        ),
        (
            "POST",
            "/api/v1/ai/chat",
            {
                "message": "Summarize monitoring status",
                "context_type": "monitoring",
                "context_id": "overview",
                "persona": "GENERAL_PUBLIC",
            },
        ),
    ]


# ---------------------------------------------------------------------------
# 1. Full Exhaustive Adversarial RBAC Matrix (DEV & PROD Modes)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("mode", ["development", "production"])
def test_all_operational_monitoring_endpoints_adversarial_matrix(
    mode: str,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    Test EVERY single operational monitoring endpoint (all 18 monitoring routes
    plus monitoring-context AI routes) across the full adversarial matrix in both
    DEV and PROD authentication modes.
    """
    client, ctx = _build_isolated_monitoring_env(tmp_path, monkeypatch, mode=mode)
    secret = ctx["secret"]
    issuer = ctx["issuer"]
    audience = ctx["audience"]
    endpoints = _all_operational_endpoints(ctx["seed_run_id"], ctx["seed_record_id"])

    # Craft adversarial & valid tokens
    tok_invalid_sig = create_session_token(
        "u_forged", "org_a", role="OWNER", secret_key=WRONG_SECRET, issuer=issuer, audience=audience
    )
    tok_expired = create_session_token(
        "u_exp", "org_a", role="ADMIN", expires_in_seconds=-60, secret_key=secret, issuer=issuer, audience=audience
    )
    tok_wrong_iss = create_session_token(
        "u_iss", "org_a", role="ADMIN", secret_key=secret, issuer="https://untrusted.attacker.invalid", audience=audience
    )
    tok_wrong_aud = create_session_token(
        "u_aud", "org_a", role="ADMIN", secret_key=secret, issuer=issuer, audience="wrong-audience"
    )
    tok_alg_none = _craft_alg_none_jwt("u_none", "org_a", "OWNER", issuer, audience)
    tok_revoked = create_session_token(
        "u_rev", "org_a", role="ADMIN", secret_key=secret, issuer=issuer, audience=audience
    )
    revoke_token(tok_revoked)

    tok_viewer = create_session_token(
        "u_viewer", "org_a", role="VIEWER", secret_key=secret, issuer=issuer, audience=audience
    )
    tok_member = create_session_token(
        "u_member", "org_a", role="MEMBER", secret_key=secret, issuer=issuer, audience=audience
    )
    tok_admin = create_session_token(
        "u_admin", "org_a", role="ADMIN", secret_key=secret, issuer=issuer, audience=audience
    )
    tok_owner = create_session_token(
        "u_owner", "org_a", role="OWNER", secret_key=secret, issuer=issuer, audience=audience
    )

    unauthenticated_cases: list[tuple[str, dict[str, str]]] = [
        ("no_auth_header", {}),
        ("raw_dev_spoof_headers", {"X-User-ID": "admin", "X-Tenant-ID": "org_a"}),
        ("invalid_signature", {"Authorization": f"Bearer {tok_invalid_sig}"}),
        ("expired_jwt", {"Authorization": f"Bearer {tok_expired}"}),
        ("wrong_issuer", {"Authorization": f"Bearer {tok_wrong_iss}"}),
        ("wrong_audience", {"Authorization": f"Bearer {tok_wrong_aud}"}),
        ("alg_none_unsigned", {"Authorization": f"Bearer {tok_alg_none}"}),
        ("plaintext_colon_token", {"Authorization": "Bearer admin:org_a:OWNER"}),
        ("revoked_jwt", {"Authorization": f"Bearer {tok_revoked}"}),
    ]

    forbidden_cases: list[tuple[str, dict[str, str]]] = [
        ("viewer_role", {"Authorization": f"Bearer {tok_viewer}"}),
        ("member_role", {"Authorization": f"Bearer {tok_member}"}),
        ("admin_tenant_mismatch", {"Authorization": f"Bearer {tok_admin}", "X-Tenant-ID": "foreign_org"}),
        ("owner_tenant_mismatch", {"Authorization": f"Bearer {tok_owner}", "X-Tenant-ID": "foreign_org"}),
    ]

    authorized_cases: list[tuple[str, dict[str, str]]] = [
        ("valid_admin", {"Authorization": f"Bearer {tok_admin}", "X-Tenant-ID": "org_a"}),
        ("valid_owner", {"Authorization": f"Bearer {tok_owner}", "X-Tenant-ID": "org_a"}),
    ]

    req_counter = 0
    try:
        for method, path, body in endpoints:
            # 1. All unauthenticated / invalid-token cases MUST return 401
            for case_name, base_headers in unauthenticated_cases:
                req_counter += 1
                hdrs = {**base_headers, "X-Request-ID": f"d2-{mode}-401-{req_counter}"}
                resp = (
                    client.get(path, headers=hdrs)
                    if method == "GET"
                    else client.post(path, json=body, headers=hdrs)
                )
                assert resp.status_code == 401, (
                    f"[{mode}] Expected 401 for {method} {path} ({case_name}), got {resp.status_code}: {resp.text[:200]}"
                )

            # 2. All authenticated non-admin / tenant-mismatch cases MUST return 403
            for case_name, base_headers in forbidden_cases:
                req_counter += 1
                hdrs = {**base_headers, "X-Request-ID": f"d2-{mode}-403-{req_counter}"}
                resp = (
                    client.get(path, headers=hdrs)
                    if method == "GET"
                    else client.post(path, json=body, headers=hdrs)
                )
                assert resp.status_code == 403, (
                    f"[{mode}] Expected 403 for {method} {path} ({case_name}), got {resp.status_code}: {resp.text[:200]}"
                )

            # 3. Valid ADMIN and OWNER MUST be authorized (200, or 404 for intentionally nonexistent event_id)
            for case_name, base_headers in authorized_cases:
                req_counter += 1
                hdrs = {**base_headers, "X-Request-ID": f"d2-{mode}-ok-{req_counter}"}
                resp = (
                    client.get(path, headers=hdrs)
                    if method == "GET"
                    else client.post(path, json=body, headers=hdrs)
                )
                expected_ok = {404} if "nonexistent_event_id" in path else {200}
                assert resp.status_code in expected_ok, (
                    f"[{mode}] Expected {expected_ok} for {method} {path} ({case_name}), got {resp.status_code}: {resp.text[:200]}"
                )
    finally:
        ctx["app"].dependency_overrides.clear()
        reset_auth_provider_for_testing(None)
        clear_revoked_tokens_for_testing()


# ---------------------------------------------------------------------------
# 2. Public GET /api/v1/monitoring/latest-bills Sanitization & Leakage Tests
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("mode", ["development", "production"])
def test_public_latest_bills_accessible_and_zero_sensitive_leakage(
    mode: str,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    GET /api/v1/monitoring/latest-bills MUST remain publicly accessible (200) in
    both DEV and PROD modes and MUST NOT leak quarantine counts, error summaries,
    operational_detail, failed_count, classifier diagnostics, or scheduler state.
    """
    client, ctx = _build_isolated_monitoring_env(tmp_path, monkeypatch, mode=mode)
    secret = ctx["secret"]
    issuer = ctx["issuer"]
    audience = ctx["audience"]
    tok_member = create_session_token(
        "u_member", "org_a", role="MEMBER", secret_key=secret, issuer=issuer, audience=audience
    )

    try:
        for label, hdrs in [
            ("unauthenticated", {}),
            ("ordinary_member", {"Authorization": f"Bearer {tok_member}"}),
        ]:
            resp = client.get("/api/v1/monitoring/latest-bills", headers=hdrs)
            assert resp.status_code == 200, f"[{mode}/{label}] Expected 200, got {resp.status_code}"
            payload = resp.json()
            raw_text = resp.text

            # 1. Recursive key check — ZERO sensitive operational keys anywhere in JSON
            all_keys = _collect_all_keys(payload)
            leaked_keys = all_keys.intersection(SENSITIVE_PUBLIC_FIELDS)
            assert not leaked_keys, f"[{mode}/{label}] Sensitive fields leaked in latest-bills: {sorted(leaked_keys)}"

            # 2. Zero quarantine record titles, reasons, or internal filesystem error strings
            assert "Secret Subordinate Quarantine Rule" not in raw_text
            assert "NON_BILL_SUBORDINATE_RULES" not in raw_text
            assert "cert.pem" not in raw_text
            assert "stack trace" not in raw_text.lower()

            # 3. Legitimate public discovery & source transparency fields ARE preserved
            assert payload["total"] >= 1
            item = payload["items"][0]
            assert item["title"] == "The Test Transparency Bill, 2026"
            assert item["bill_number"] == "Bill No. 99 of 2026"
            assert item["jurisdiction"] == "central"
            assert item["legislative_status"]
            assert item["introduction_date"] == "2026-03-01"
            assert item["source_url"] == "https://prsindia.org/billtrack/the-test-transparency-bill-2026"
            assert item["summary"]
            assert item["verification_status"] in {"VERIFIED", "DELAYED", "DEGRADED", "UNAVAILABLE"}
            assert item["analytical_model_status"] == "KNOWLEDGE_ONLY"

            sh = payload["source_health"]
            assert sh["overall_status"] in {"LIVE", "DELAYED", "DEGRADED", "OFFLINE", "UNVERIFIED"}
            assert sh["verification_status"] in {
                "VERIFIED",
                "PARTIALLY_VERIFIED",
                "DELAYED",
                "DEGRADED",
                "UNAVAILABLE",
            }
            assert len(sh["sources"]) >= 1
            for src in sh["sources"]:
                assert src["source_name"]
                assert src["source_url"]
                assert src["verification_status"] in {"VERIFIED", "DELAYED", "DEGRADED", "UNAVAILABLE"}

        # 4. Also confirm public GET /api/v1/freshness leaks zero quarantine / internal failure diagnostics
        r_fresh = client.get("/api/v1/freshness")
        assert r_fresh.status_code == 200
        fresh_keys = _collect_all_keys(r_fresh.json())
        # FreshnessItem intentionally exposes dataset-level last_checked_at; zero other operational fields permitted
        assert not fresh_keys.intersection(SENSITIVE_PUBLIC_FIELDS - {"last_checked_at"})
        assert "Secret Subordinate Quarantine Rule" not in r_fresh.text
        assert "cert.pem" not in r_fresh.text
    finally:
        ctx["app"].dependency_overrides.clear()
        reset_auth_provider_for_testing(None)


# ---------------------------------------------------------------------------
# 3. Authentication State Distinction (GET /api/v1/auth/me in DEV & PROD)
# ---------------------------------------------------------------------------


def test_auth_me_distinguishes_unauthenticated_dev_fallback_from_verified_roles(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    Verify GET /api/v1/auth/me cleanly distinguishes:
    - Unauthenticated visitor in DEV -> is_authenticated=False, auth_mode=unauthenticated_dev_fallback,
      token_issuer=development_provider, is_member=False, is_admin=False, is_owner=False
    - Invalid JWT in DEV -> 401 (NEVER falls back to development identity)
    - Unauthenticated visitor in PROD -> 401
    - Authenticated VIEWER, MEMBER, ADMIN, OWNER -> is_authenticated=True, auth_mode=verified_jwt
    """
    # DEV mode checks
    dev_client, dev_ctx = _build_isolated_monitoring_env(tmp_path, monkeypatch, mode="development")
    try:
        r_unauth = dev_client.get("/api/v1/auth/me")
        assert r_unauth.status_code == 200
        body = r_unauth.json()
        assert body["is_authenticated"] is False
        assert body["auth_mode"] == "unauthenticated_dev_fallback"
        assert body["token_issuer"] == "development_provider"
        assert body["is_owner"] is False
        assert body["is_admin"] is False
        assert body["is_member"] is False
        assert body["is_viewer"] is False

        # Invalid JWT in DEV MUST return 401 and never fall back to dev default user
        bad_tok = create_session_token(
            "u_bad", "org_a", role="ADMIN", secret_key=WRONG_SECRET,
            issuer=dev_ctx["issuer"], audience=dev_ctx["audience"]
        )
        assert dev_client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {bad_tok}"}).status_code == 401
        assert dev_client.get("/api/v1/auth/me", headers={"Authorization": ""}).status_code == 401

        # Verified roles in DEV
        for role, exp_owner, exp_admin, exp_member, exp_viewer in [
            ("VIEWER", False, False, False, True),
            ("MEMBER", False, False, True, False),
            ("ADMIN", False, True, True, False),
            ("OWNER", True, True, True, False),
        ]:
            tok = create_session_token(
                f"u_{role.lower()}", "org_a", role=role,
                secret_key=dev_ctx["secret"], issuer=dev_ctx["issuer"], audience=dev_ctx["audience"]
            )
            r_role = dev_client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tok}"})
            assert r_role.status_code == 200
            d = r_role.json()
            assert d["is_authenticated"] is True
            assert d["auth_mode"] == "verified_jwt"
            assert d["token_issuer"] == dev_ctx["issuer"]
            assert d["role"] == role
            assert d["is_owner"] is exp_owner
            assert d["is_admin"] is exp_admin
            assert d["is_member"] is exp_member
            assert d["is_viewer"] is exp_viewer
    finally:
        dev_ctx["app"].dependency_overrides.clear()
        reset_auth_provider_for_testing(None)

    # PROD mode checks
    prod_client, prod_ctx = _build_isolated_monitoring_env(tmp_path, monkeypatch, mode="production")
    try:
        assert prod_client.get("/api/v1/auth/me").status_code == 401
        assert prod_client.get(
            "/api/v1/auth/me",
            headers={"X-User-ID": "admin", "X-Tenant-ID": "org_a"},
        ).status_code == 401

        tok_owner = create_session_token(
            "u_prod_owner", "org_prod", role="OWNER",
            secret_key=PROD_TEST_SECRET, issuer=PROD_TEST_ISSUER, audience=PROD_TEST_AUDIENCE
        )
        r_ok = prod_client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tok_owner}"})
        assert r_ok.status_code == 200
        d = r_ok.json()
        assert d["is_authenticated"] is True
        assert d["auth_mode"] == "verified_jwt"
        assert d["is_owner"] is True
        assert d["is_admin"] is True
        assert d["role"] == "OWNER"
    finally:
        prod_ctx["app"].dependency_overrides.clear()
        reset_auth_provider_for_testing(None)


# ---------------------------------------------------------------------------
# 4. Static Verification: Single Centralized JWT Verification Path
# ---------------------------------------------------------------------------


def test_single_centralized_jwt_verification_and_router_protection() -> None:
    """Verify monitoring.py has no second JWT verifier and protects all non-latest-bills routes."""
    monitoring_src = Path("api/routers/monitoring.py").read_text(encoding="utf-8")
    assert "hmac.new(" not in monitoring_src
    assert "jwt.decode(" not in monitoring_src

    # Verify every monitoring APIRoute except /latest-bills is mounted on admin_router
    # with centralized router-level Depends(require_monitoring_admin)
    from fastapi.routing import APIRoute
    from api.dependencies import require_monitoring_admin

    public_api_routes = [
        route.path
        for route in monitoring_router_module.router.routes
        if isinstance(route, APIRoute)
    ]
    assert public_api_routes == ["/monitoring/latest-bills"], (
        f"Unexpected unprotected monitoring routes on public router: {public_api_routes}"
    )

    admin_router_dep_calls = {
        getattr(dep, "dependency", None)
        for dep in getattr(monitoring_router_module.admin_router, "dependencies", [])
    }
    assert require_monitoring_admin in admin_router_dep_calls, (
        "monitoring.admin_router must enforce require_monitoring_admin at router level"
    )

    protected_paths = [
        route.path
        for route in monitoring_router_module.admin_router.routes
        if isinstance(route, APIRoute)
    ]
    assert len(protected_paths) == 18, (
        f"Expected all 18 operational monitoring routes on admin_router, found {len(protected_paths)}: {protected_paths}"
    )
