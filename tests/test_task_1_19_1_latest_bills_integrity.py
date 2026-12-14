"""
tests/test_task_1_19_1_latest_bills_integrity.py
================================================
Task 1.19.1 — Comprehensive Backend Data Integrity, Knowledge Layer,
Operational Source Health, Provenance, Pagination & Analytical Firewall
Regression Test Suite.

Covers all 13 mandatory Phase 6 Data Integrity scenarios:
  1. Newly discovered Central bill appears correctly with full provenance.
  2. Newly discovered State bill appears correctly (with 0 stock predictions).
  3. Duplicate source records do NOT create duplicate bills.
  4. Incorrectly formatted / soft-404 documents are handled safely & quarantined.
  5. Unknown jurisdiction is NOT silently assigned to Central (quarantined).
  6. Discovery timestamps are immutable and accurate.
  7. Introduction dates remain strictly distinct from publication & discovery dates.
  8. Last-updated timestamps change ONLY when substantive fields/hashes change.
  9. Official-source URLs are SSRF-validated and correctly associated.
 10. Failed ingestion is surfaced truthfully (never marked success / LIVE).
 11. Stale, self-check-only, degraded, or offline sources are NOT marked LIVE.
 12. Knowledge-layer rejected / uncertain documents (e.g. subordinate Rules) remain
     auditable via GET /api/v1/monitoring/quarantine.
 13. Pagination, filtering, and sorting on GET /api/v1/monitoring/latest-bills do
     not hide valid records, and docs/production_baseline.json SHA-256 is untouched.
"""

from __future__ import annotations

import hashlib
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from schemas.monitoring import (
    ChangeEvent,
    ChangeEventType,
    MonitoringSource,
    OperationalSourceStatus,
    SourceStatus,
)
from services.monitoring.bill_identity import BillIdentityService, IdentityMatchStatus
from services.monitoring.change_detector import LegislativeChangeDetector
from services.monitoring.knowledge_classifier import (
    LegislativeDocumentClassifier,
    normalize_legislative_status,
)
from services.monitoring.monitoring_runner import MonitoringRunner
from services.monitoring.source_registry import (
    MonitoringSourceRegistry,
    classify_operational_health,
)
from services.monitoring.source_url_validator import validate_source_url
from services.monitoring.update_processor import UpdateProcessor
from storage.live_knowledge_repository import LiveKnowledgeRepository
from storage.monitoring_repository import MonitoringRepository
from ingestion.state.adapters.telangana import TelanganaSourceAdapter
from ingestion.state.adapters.kerala import KeralaSourceAdapter
from ingestion.state.adapters.karnataka import KarnatakaSourceAdapter


FROZEN_BASELINE_SHA256 = (
    "50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7"
)


@pytest.fixture
def isolated_env(tmp_path: Path):
    """Fully isolated monitoring, live-knowledge, and registry environment."""
    mon_repo = MonitoringRepository(monitoring_root=tmp_path / "monitoring")
    live_repo = LiveKnowledgeRepository(storage_dir=tmp_path / "storage")
    state_file = tmp_path / "monitoring" / "source_registry_state.json"
    registry = MonitoringSourceRegistry(state_path=state_file)
    processor = UpdateProcessor(
        monitoring_repo=mon_repo,
        live_knowledge_repo=live_repo,
    )
    return {
        "tmp_path": tmp_path,
        "mon_repo": mon_repo,
        "live_repo": live_repo,
        "registry": registry,
        "processor": processor,
    }


# ---------------------------------------------------------------------------
# 1 & 2. Newly Discovered Central & State Bills Appear Correctly
# ---------------------------------------------------------------------------


def test_newly_discovered_central_bill_appears_correctly(isolated_env):
    """Newly discovered Central Parliament bill preserves full metadata & distinct dates."""
    processor: UpdateProcessor = isolated_env["processor"]
    live_repo: LiveKnowledgeRepository = isolated_env["live_repo"]
    detector = LegislativeChangeDetector()

    central_payload = {
        "bill_id": "the-constitution-132nd-amendment-bill-2026",
        "title": "The Constitution (132nd Amendment) Bill, 2026",
        "bill_number": "Bill No. 132 of 2026",
        "jurisdiction": "central",
        "house": "Lok Sabha",
        "ministry": "Law and Justice",
        "status": "Pending",
        "introduction_date": "2026-11-30",
        "source_url": "https://prsindia.org/billtrack/the-constitution-132nd-amendment-bill-2026",
        "pdf_url": "https://prsindia.org/files/bills_acts/bills_parliament/2026/Text_Constitution_(132nd)_Amendment_Bill_2026.pdf",
    }

    ev = detector.detect_new_bill(
        bill_id=central_payload["bill_id"],
        current=central_payload,
        source_id="central_prs",
        jurisdiction="central",
        source_reference=central_payload["source_url"],
    )
    res = processor.process(ev)
    assert res["processed"] is True
    assert res.get("quarantined") is not True

    rec = live_repo.get_by_canonical_bill_id(central_payload["bill_id"])
    assert rec is not None
    assert rec.jurisdiction == "central"
    assert rec.state is None
    assert rec.document_type == "CONSTITUTION_AMENDMENT_BILL"
    assert rec.ministry == "Law and Justice"
    assert rec.house == "Lok Sabha"
    assert rec.introduction_date == "2026-11-30"
    assert rec.discovered_at != "2026-11-30"
    assert rec.analytical_model_status == "KNOWLEDGE_ONLY"
    assert rec.source_url == central_payload["source_url"]
    assert rec.document_url == central_payload["pdf_url"]


def test_newly_discovered_state_bill_appears_and_enforces_firewall(isolated_env):
    """Newly discovered State bill preserves state provenance, distinct dates, and 0 predictions."""
    processor: UpdateProcessor = isolated_env["processor"]
    live_repo: LiveKnowledgeRepository = isolated_env["live_repo"]
    detector = LegislativeChangeDetector()

    state_payload = {
        "bill_id": "kerala-vs-bill-38-2026",
        "title": "The Kerala Shops and Commercial Establishments (Amendment) Bill, 2026",
        "bill_number": "Bill No. 38 of 2026",
        "jurisdiction": "state",
        "state": "Kerala",
        "house": "Kerala Legislative Assembly",
        "status": "published",
        "publication_date": "2026-11-26",
        "introduction_date": None,
        "source_url": "https://niyamasabha.org/codes/bills_pub.htm",
    }

    ev = detector.detect_new_bill(
        bill_id=state_payload["bill_id"],
        current=state_payload,
        source_id="state_kerala",
        jurisdiction="state",
        state="Kerala",
        source_reference=state_payload["source_url"],
    )
    res = processor.process(ev)
    assert res["processed"] is True
    assert not any("prediction" in a.lower() for a in res["actions"])

    rec = live_repo.get_by_canonical_bill_id(state_payload["bill_id"])
    assert rec is not None
    assert rec.jurisdiction == "state"
    assert rec.state == "Kerala"
    assert rec.publication_date == "2026-11-26"
    assert rec.introduction_date is None  # Never fabricated from publication_date!
    assert rec.analytical_model_status == "KNOWLEDGE_ONLY"
    assert rec.policy_domain is not None and rec.policy_domain != "Other / Unclassified"


# ---------------------------------------------------------------------------
# 3. Deduplication & Cross-State Collision Prevention
# ---------------------------------------------------------------------------


def test_duplicate_source_records_do_not_create_duplicate_bills(isolated_env):
    """Ingesting the exact same bill twice keeps count at 1 and preserves discovered_at."""
    processor: UpdateProcessor = isolated_env["processor"]
    live_repo: LiveKnowledgeRepository = isolated_env["live_repo"]
    detector = LegislativeChangeDetector()

    payload = {
        "bill_id": "telangana-vs-bill-28-2026",
        "title": "The Telangana Praja Viswasam (Amendment of Provisions) Bill, 2026",
        "bill_number": "L.A. Bill No. 28 of 2026",
        "jurisdiction": "state",
        "state": "Telangana",
        "status": "notified",
        "introduction_date": "2026-09-11",
        "passage_date": "2026-09-12",
        "gazette_date": "2026-10-17",
        "source_url": "https://legislature.telangana.gov.in/billsActs",
    }

    ev1 = detector.detect_new_bill(
        bill_id=payload["bill_id"],
        current=payload,
        source_id="state_telangana",
        jurisdiction="state",
        state="Telangana",
    )
    processor.process(ev1)
    first = live_repo.get_by_canonical_bill_id(payload["bill_id"])
    assert first is not None
    first_disc = first.discovered_at
    first_upd = first.last_updated_at

    time.sleep(0.02)
    ev2 = detector.detect_new_bill(
        bill_id=payload["bill_id"],
        current=payload,
        source_id="state_telangana",
        jurisdiction="state",
        state="Telangana",
    )
    processor.process(ev2)

    all_recs = live_repo.get_all()
    assert len(all_recs) == 1
    second = all_recs[0]
    assert second.discovered_at == first_disc
    assert second.last_updated_at == first_upd
    assert second.duplicate_discoveries >= 1


def test_cross_state_same_title_does_not_collide():
    """Identically named Appropriation Bills in Kerala and Telangana must NOT collide."""
    known = {
        "kerala-vs-bill-23-2026": {
            "bill_id": "kerala-vs-bill-23-2026",
            "title": "The Appropriation (No. 4) Bill, 2026",
            "jurisdiction": "state",
            "state": "Kerala",
            "bill_number": "Bill No. 23 of 2026",
            "year": 2026,
        }
    }
    svc = BillIdentityService(known)
    ts_candidate = {
        "title": "The Appropriation (No. 4) Bill, 2026",
        "jurisdiction": "state",
        "state": "Telangana",
        "bill_number": "Bill No. 19 of 2026",
        "year": 2026,
    }
    res = svc.match_candidate(ts_candidate)
    assert res.status == IdentityMatchStatus.NEW_BILL
    assert res.matched_bill_id is None


# ---------------------------------------------------------------------------
# 4 & 5. Malformed Documents & Unknown Jurisdiction Quarantined (Never Silent Central)
# ---------------------------------------------------------------------------


def test_malformed_and_soft_404_documents_are_quarantined(isolated_env):
    """Malformed titles, HTML fragments, and soft-404 portal errors are safely quarantined."""
    processor: UpdateProcessor = isolated_env["processor"]
    live_repo: LiveKnowledgeRepository = isolated_env["live_repo"]

    bad_event = ChangeEvent(
        bill_id="bad-soft-404",
        bill_title="Invalid URL, Kindly enter correct URL.",
        jurisdiction="state",
        state="Telangana",
        source_id="state_telangana",
        event_type=ChangeEventType.NEW_BILL,
        new_value={"title": "Invalid URL, Kindly enter correct URL."},
    )
    res = processor.process(bad_event)
    assert res["processed"] is True
    assert res.get("quarantined") is True
    assert len(live_repo.get_all()) == 0
    assert live_repo.get_quarantine_count() == 1

    # Also verify Telangana adapter explicitly rejects soft-404 HTML
    ts_adapter = TelanganaSourceAdapter()
    with pytest.raises(RuntimeError, match="soft-404"):
        ts_adapter.parse_listing_html("<html><body>Invalid URL, Kindly enter correct URL.</body></html>")


def test_unknown_jurisdiction_is_never_silently_assigned_to_central(isolated_env):
    """Documents lacking verified jurisdiction are quarantined — NEVER defaulted to 'central'."""
    classifier = LegislativeDocumentClassifier()
    c_res = classifier.classify({"title": "The Mystery Governance Bill, 2026", "jurisdiction": ""})
    assert c_res.should_quarantine is True
    assert c_res.jurisdiction == "unknown"
    assert c_res.quarantine_reason == "UNKNOWN_JURISDICTION"

    # Also verify BillIdentityService refuses to default unknown jurisdiction to central
    svc = BillIdentityService({})
    id_res = svc.match_candidate({"title": "The Mystery Governance Bill, 2026"})
    assert id_res.status == IdentityMatchStatus.IDENTITY_UNCERTAIN
    assert id_res.should_create_new is False

    # And UpdateProcessor routes it to Quarantine instead of Central live records
    processor: UpdateProcessor = isolated_env["processor"]
    live_repo: LiveKnowledgeRepository = isolated_env["live_repo"]
    ev = ChangeEvent(
        bill_id="mystery-bill-2026",
        bill_title="The Mystery Governance Bill, 2026",
        jurisdiction="",
        source_id="unknown_src",
        event_type=ChangeEventType.NEW_BILL,
        new_value={"title": "The Mystery Governance Bill, 2026", "jurisdiction": ""},
    )
    res = processor.process(ev)
    assert res.get("quarantined") is True
    assert len(live_repo.get_all()) == 0
    assert live_repo.get_quarantine_count() == 1


# ---------------------------------------------------------------------------
# 6, 7, 8. Immutable Discovery Date, Distinct Legislative Dates, Substantive Updates Only
# ---------------------------------------------------------------------------


def test_dates_separation_and_substantive_last_updated_only(isolated_env):
    """
    - discovered_at is immutable across re-syncs and updates.
    - introduction_date, publication_date, gazette_date remain distinct.
    - last_updated_at changes ONLY on substantive field/hash change, NEVER on identical re-ingestion.
    """
    live_repo: LiveKnowledgeRepository = isolated_env["live_repo"]
    processor: UpdateProcessor = isolated_env["processor"]
    detector = LegislativeChangeDetector()

    payload = {
        "bill_id": "kerala-vs-bill-19-2026",
        "title": "The Single-Window Approvals, Regulatory Reforms and Accelerated Licensing (SARAL) Keralam Bill, 2026",
        "bill_number": "Bill No. 19 of 2026",
        "jurisdiction": "state",
        "state": "Kerala",
        "status": "introduced",
        "publication_date": "2026-10-14",
        "introduction_date": "2026-10-15",
        "source_url": "https://niyamasabha.org/codes/bills_pub.htm",
    }
    processor.process(
        detector.detect_new_bill(
            bill_id=payload["bill_id"],
            current=payload,
            source_id="state_kerala",
            jurisdiction="state",
            state="Kerala",
        )
    )
    rec0 = live_repo.get_by_canonical_bill_id(payload["bill_id"])
    assert rec0 is not None
    assert rec0.publication_date == "2026-10-14"
    assert rec0.introduction_date == "2026-10-15"
    orig_disc = rec0.discovered_at
    orig_upd = rec0.last_updated_at

    # Identical upsert must NOT bump last_updated_at
    time.sleep(0.02)
    live_repo.upsert(rec0)
    rec1 = live_repo.get_by_canonical_bill_id(payload["bill_id"])
    assert rec1 is not None
    assert rec1.discovered_at == orig_disc
    assert rec1.last_updated_at == orig_upd

    # Substantive status change MUST bump last_updated_at while preserving discovered_at
    time.sleep(0.02)
    status_ev = ChangeEvent(
        bill_id=payload["bill_id"],
        bill_title=payload["title"],
        jurisdiction="state",
        state="Kerala",
        source_id="state_kerala",
        event_type=ChangeEventType.STATUS_CHANGED,
        field_name="status",
        old_value="introduced",
        new_value="passed",
    )
    processor.process(status_ev)
    rec2 = live_repo.get_by_canonical_bill_id(payload["bill_id"])
    assert rec2 is not None
    assert rec2.discovered_at == orig_disc
    assert rec2.last_updated_at != orig_upd
    assert rec2.event_category == "STATUS_CHANGED"
    assert rec2.bill_status_text == "passed"


# ---------------------------------------------------------------------------
# 9. Official-Source URL Validation (SSRF & Allowlist Protection)
# ---------------------------------------------------------------------------


def test_official_source_url_ssrf_and_domain_validation():
    """Official Indian legislative portals pass validation; private/loopback/untrusted URLs fail."""
    from services.monitoring.source_url_validator import URLValidationError

    assert validate_source_url("https://sansad.in/ls/legislation/bills").startswith("https://sansad.in")
    assert validate_source_url("https://prsindia.org/billtrack").startswith("https://prsindia.org")
    assert validate_source_url("https://niyamasabha.org/codes/bills_pub.htm").startswith("https://niyamasabha.org")
    assert validate_source_url("https://aplegislature.org/web/aplegislature/bills").startswith("https://aplegislature.org")
    assert validate_source_url("https://legislature.telangana.gov.in/billsActs").startswith("https://legislature.telangana.gov.in")

    # Block loopback / metadata / file schemes
    for bad_url in (
        "http://127.0.0.1:8000/admin",
        "http://169.254.169.254/latest/meta-data/",
        "file:///etc/passwd",
    ):
        with pytest.raises(URLValidationError):
            validate_source_url(bad_url)


# ---------------------------------------------------------------------------
# 10 & 11. Honest 5-Tier Operational Source Health (No Fake LIVE!)
# ---------------------------------------------------------------------------


def test_failed_stale_selfcheck_and_offline_sources_are_never_marked_live(isolated_env):
    """
    Operational status rules:
    - Self-check no-op (live_check=False) -> UNVERIFIED (never LIVE)
    - Failed check -> OFFLINE (never LIVE)
    - Live success older than freshness_threshold_hours -> DELAYED
    - Live success with tls_degraded=True -> DEGRADED
    - Recent live success within threshold & verified TLS -> LIVE
    """
    now = datetime.now(timezone.utc)

    # 1. Self-check only -> UNVERIFIED
    src_self = MonitoringSource(
        source_id="central_prs",
        source_name="PRS",
        jurisdiction="central",
        state=None,
        source_url="https://prsindia.org/billtrack",
        adapter="central_prs",
        enabled=True,
        status=SourceStatus.IMPLEMENTED,
        freshness_threshold_hours=36,
        last_checked_at=now.isoformat(),
        last_success_at=now.isoformat(),
        last_live_success_at=None,
        last_check_mode="self_check",
    )
    st, _ = classify_operational_health(src_self, now=now)
    assert st == OperationalSourceStatus.UNVERIFIED.value

    # 2. Failed check -> OFFLINE
    src_fail = MonitoringSource(
        source_id="state_kerala",
        source_name="Kerala",
        jurisdiction="state",
        state="Kerala",
        source_url="https://niyamasabha.org/codes/bills_pub.htm",
        adapter="state_kerala",
        enabled=True,
        status=SourceStatus.IMPLEMENTED,
        freshness_threshold_hours=72,
        last_checked_at=now.isoformat(),
        last_error_at=now.isoformat(),
        last_error="Connection timed out",
    )
    st, _ = classify_operational_health(src_fail, now=now)
    assert st == OperationalSourceStatus.OFFLINE.value

    # 3. Stale live check (100h ago > 72h threshold) -> DELAYED
    old_ts = (now - timedelta(hours=100)).isoformat()
    src_stale = MonitoringSource(
        source_id="state_kerala",
        source_name="Kerala",
        jurisdiction="state",
        state="Kerala",
        source_url="https://niyamasabha.org/codes/bills_pub.htm",
        adapter="state_kerala",
        enabled=True,
        status=SourceStatus.IMPLEMENTED,
        freshness_threshold_hours=72,
        last_live_checked_at=old_ts,
        last_live_success_at=old_ts,
        last_check_mode="live",
    )
    st, _ = classify_operational_health(src_stale, now=now)
    assert st == OperationalSourceStatus.DELAYED.value

    # 4. TLS degraded live check -> DEGRADED
    src_tls = MonitoringSource(
        source_id="state_karnataka",
        source_name="Karnataka",
        jurisdiction="state",
        state="Karnataka",
        source_url="https://kla.kar.nic.in/assembly/bills/allbills.htm",
        adapter="state_karnataka",
        enabled=True,
        status=SourceStatus.IMPLEMENTED,
        freshness_threshold_hours=72,
        last_live_checked_at=now.isoformat(),
        last_live_success_at=now.isoformat(),
        last_check_mode="live",
        tls_degraded=True,
    )
    st, _ = classify_operational_health(src_tls, now=now)
    assert st == OperationalSourceStatus.DEGRADED.value

    # 5. Verified fresh live check -> LIVE
    src_live = MonitoringSource(
        source_id="central_prs",
        source_name="PRS",
        jurisdiction="central",
        state=None,
        source_url="https://prsindia.org/billtrack",
        adapter="central_prs",
        enabled=True,
        status=SourceStatus.IMPLEMENTED,
        freshness_threshold_hours=36,
        last_live_checked_at=now.isoformat(),
        last_live_success_at=now.isoformat(),
        last_check_mode="live",
        tls_degraded=False,
    )
    st, _ = classify_operational_health(src_live, now=now)
    assert st == OperationalSourceStatus.LIVE.value


def test_failed_ingestion_run_records_error_and_never_marks_success(isolated_env):
    """MonitoringRunner surfaces connector failure truthfully and never advances last_live_success_at."""
    registry: MonitoringSourceRegistry = isolated_env["registry"]
    mon_repo: MonitoringRepository = isolated_env["mon_repo"]
    processor: UpdateProcessor = isolated_env["processor"]

    def failing_portal():
        raise ConnectionError("Simulated official portal HTTP 503")

    runner = MonitoringRunner(
        source_registry=registry,
        monitoring_repo=mon_repo,
        update_processor=processor,
        max_retries=0,
        source_overrides={
            "central_lok_sabha": failing_portal,
            "central_rajya_sabha": lambda: [],
            "central_prs": lambda: [],
            "state_andhra_pradesh": lambda: [],
            "state_karnataka": lambda: [],
            "state_kerala": lambda: [],
            "state_telangana": lambda: [],
        },
    )
    res = runner.run_once(trigger="test_failure_truthfulness")
    assert res["sources_failed"] >= 1
    ls = registry.get("central_lok_sabha")
    assert ls is not None
    assert ls.last_error is not None
    assert ls.last_live_success_at is None
    op_status, _ = classify_operational_health(ls)
    assert op_status == OperationalSourceStatus.OFFLINE.value


# ---------------------------------------------------------------------------
# 12. Knowledge-Layer Subordinate Rules Quarantined & Homoglyph Normalization
# ---------------------------------------------------------------------------


def test_subordinate_rules_quarantined_and_kerala_homoglyph_normalized(isolated_env):
    """Subordinate Central Rules go to auditable Quarantine; Kerala Greek homoglyphs normalize cleanly."""
    processor: UpdateProcessor = isolated_env["processor"]
    live_repo: LiveKnowledgeRepository = isolated_env["live_repo"]

    rules_ev = ChangeEvent(
        bill_id="social-security-central-rules-2026",
        bill_title="The Social Security (Central) Rules, 2026",
        jurisdiction="central",
        source_id="central_prs",
        event_type=ChangeEventType.NEW_BILL,
        new_value={
            "title": "The Social Security (Central) Rules, 2026",
            "jurisdiction": "central",
            "source_url": "https://prsindia.org/billtrack/the-social-security-central-rules-2026",
        },
    )
    res = processor.process(rules_ev)
    assert res.get("quarantined") is True
    assert res.get("quarantine_reason") == "NON_BILL_SUBORDINATE_RULES"
    q_items, q_total = live_repo.list_quarantined()
    assert q_total == 1
    assert q_items[0]["title"] == "The Social Security (Central) Rules, 2026"

    # Kerala Greek ΤΑΧΑΤΙΟΝ homoglyph test
    classifier = LegislativeDocumentClassifier()
    kl_res = classifier.classify({
        "title": "THE KERALA MOTOR VEHICLES ΤΑΧΑΤΙΟΝ (AMENDMENT) BILL, 2026",
        "jurisdiction": "state",
        "state": "Kerala",
    })
    assert kl_res.should_quarantine is False
    assert "TAXATION" in kl_res.clean_title.upper()
    assert kl_res.document_type == "AMENDMENT_BILL"

    # Karnataka dynamic latest session discovery
    ka = KarnatakaSourceAdapter()
    sessions = ka.extract_latest_session_urls(
        '<a href="bills1640.htm">4th</a><a href="bills16100.htm">10th</a><a href="bills1691.htm">9th</a>',
        max_sessions=2,
    )
    assert sessions[0].endswith("bills16100.htm")
    assert sessions[1].endswith("bills1691.htm")


# ---------------------------------------------------------------------------
# 13. Latest Bills API Pagination, Filtering, Sorting, Quarantine & Baseline Lock
# ---------------------------------------------------------------------------


def test_latest_bills_api_pagination_sorting_quarantine_and_baseline_lock(tmp_path):
    """
    End-to-end API contract verification against the real FastAPI app:
    - /api/v1/monitoring/latest-bills remains publicly accessible with sanitized public schema
    - /api/v1/monitoring/source-health and /quarantine enforce fail-closed ADMIN/OWNER RBAC
    - docs/production_baseline.json SHA-256 matches frozen baseline lock verbatim
    """
    from api.app import app
    from api.auth.provider import create_session_token
    from api.dependencies import get_audit_log_repository
    from storage.audit_log_repository import AuditLogRepository

    iso_audit = AuditLogRepository(root_dir=tmp_path / "audit")
    app.dependency_overrides[get_audit_log_repository] = lambda: iso_audit
    client = TestClient(app)

    tok_member = create_session_token(user_id="member_u", tenant_id="org_lb", role="MEMBER")
    tok_admin = create_session_token(user_id="admin_u", tenant_id="org_lb", role="ADMIN")
    h_member = {"Authorization": f"Bearer {tok_member}"}
    h_admin = {"Authorization": f"Bearer {tok_admin}"}

    try:
        # Operational source-health rejects unauthenticated (401) and non-admin (403)
        assert client.get("/api/v1/monitoring/source-health").status_code == 401
        assert client.get("/api/v1/monitoring/source-health", headers=h_member).status_code == 403

        r_health = client.get("/api/v1/monitoring/source-health", headers=h_admin)
        assert r_health.status_code == 200
        health = r_health.json()
        assert health["overall_status"] in {"LIVE", "DELAYED", "DEGRADED", "OFFLINE", "UNVERIFIED"}
        assert len(health["sources"]) >= 7

        # Public latest-bills remains accessible without auth and leaks zero internal diagnostics
        r_p1 = client.get("/api/v1/monitoring/latest-bills?page=1&limit=10&sort_by=discovered_at&sort_order=desc")
        assert r_p1.status_code == 200
        p1 = r_p1.json()
        assert "metrics" in p1 and "source_health" in p1
        assert "quarantined_count" not in p1["metrics"]
        for src in p1["source_health"]["sources"]:
            assert "operational_detail" not in src
            assert "error_summary" not in src
            assert "documents_quarantined" not in src
            assert "failed_count" not in src
        assert p1["page"] == 1
        assert len(p1["items"]) <= 10

        # Verify every returned record is strictly isolated from prediction model
        for item in p1["items"]:
            assert item["analytical_model_status"] != "MODELLED"
            if item["jurisdiction"] == "state":
                assert item["modeling_eligibility"] == "NOT_ELIGIBLE"

        # Pagination must not duplicate or drop records between page 1 and page 2
        if p1["total"] > 10:
            r_p2 = client.get("/api/v1/monitoring/latest-bills?page=2&limit=10&sort_by=discovered_at&sort_order=desc")
            assert r_p2.status_code == 200
            p2 = r_p2.json()
            ids1 = {x["record_id"] for x in p1["items"]}
            ids2 = {x["record_id"] for x in p2["items"]}
            assert ids1.isdisjoint(ids2), "Pagination returned overlapping records!"

        # Jurisdiction filtering works cleanly
        r_central = client.get("/api/v1/monitoring/latest-bills?jurisdiction=central&limit=50")
        assert r_central.status_code == 200
        for item in r_central.json()["items"]:
            assert item["jurisdiction"] == "central"

        r_state = client.get("/api/v1/monitoring/latest-bills?jurisdiction=state&limit=50")
        assert r_state.status_code == 200
        for item in r_state.json()["items"]:
            assert item["jurisdiction"] == "state"

        # Quarantine audit endpoint rejects unauthenticated (401) and non-admin (403); succeeds for ADMIN
        assert client.get("/api/v1/monitoring/quarantine").status_code == 401
        assert client.get("/api/v1/monitoring/quarantine", headers=h_member).status_code == 403
        r_q = client.get("/api/v1/monitoring/quarantine", headers=h_admin)
        assert r_q.status_code == 200
        assert "items" in r_q.json()
    finally:
        app.dependency_overrides.pop(get_audit_log_repository, None)

    # Frozen production baseline SHA-256 lock verification
    baseline_path = Path("docs/production_baseline.json")
    assert baseline_path.exists()
    actual_sha = hashlib.sha256(baseline_path.read_bytes()).hexdigest()
    assert actual_sha == FROZEN_BASELINE_SHA256
