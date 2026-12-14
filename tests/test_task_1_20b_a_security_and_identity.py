"""
tests/test_task_1_20b_a_security_and_identity.py
================================================
Task 1.20B-A — Security & Legislative Identity Remediation Regression Suite.

Strictly isolated (tmp_path only — zero mutations to production storage).

Covers all mandatory regression requirements from Task 1.20B-A:
  C-1 : Strict TLS verification, zero unverified fallback, fail-closed structured
        errors, failed TLS cannot produce VERIFIED records, verified WebPKI
        intermediate bundle integrity (zero self-signed certs).
  C-2 : Telangana title-only deduplication fix — both 2026 records titled
        "The Telangana Municipalities (Fourth Amendment) Bill, 2026"
        (L.A. Bill No. 26 & L.A. Bill No. 1 / Act No. 3 of 2026) are
        discovered, retained separately with distinct stable identities, and
        all dedup decisions are logged with evidence.
  C-3 : Telangana historical baseline identity reconciliation — genuine L.A.
        Bill No. 2 of 2026 (GHMC Amendment, Act No. 1 of 2026) discovered cleanly;
        historical L.A. Bill No. 20 & No. 16 reconcile without hijacking or
        duplication; repeated identical syncs produce 0 phantom diffs & 0 new
        version files; historical dossier/discovery/watchlist references remain
        resolvable; frozen baseline hash unchanged.
  C-4 : Truthful synchronization status & 5-stage timestamps — empty Sansad SPA
        probes never advance last_live_success_at or report LIVE; valid
        empty-result check remains distinguishable from extraction failure;
        historical timestamps preserved on failure; self-check cannot wipe
        live TLS/error state; FreshnessService uses verified sync timestamp.
  API : POST /api/v1/monitoring/sync-live enforces strict authentication (401),
        RBAC (403 for MEMBER/VIEWER; 200 for ADMIN/OWNER), tenant isolation
        (403 on X-Tenant-ID spoofing), and non-sensitive error responses.
  ISO : Isolated test execution provably leaves production repository files
        byte-for-byte unchanged, and preserves analytical firewall invariants
        (4,700 Central predictions, 0 State stock predictions, 113/113 live
        records KNOWLEDGE_ONLY, exact frozen baseline SHA-256).
"""

from __future__ import annotations

import hashlib
import json
import os
import ssl
import tempfile
import time
import urllib.error
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from api.app import app
from api.auth.provider import (
    DevelopmentAuthProvider,
    ProductionAuthProvider,
    create_session_token,
    reset_auth_provider_for_testing,
    revoke_token,
)
from api.dependencies import get_monitoring_runner
from ingestion.state.adapters.telangana import TelanganaSourceAdapter
from schemas.monitoring import (
    ChangeEvent,
    ChangeEventType,
    LiveKnowledgeRecord,
    LiveStatus,
    MonitoringSource,
    OperationalSourceStatus,
    SourceStatus,
)
from services.bill_dossier_service import BillDossierService
from services.freshness_service import FreshnessService
from services.monitoring.bill_identity import (
    BillIdentityService,
    IdentityMatchStatus,
    evaluate_deduplication_decision,
)
from services.monitoring.identity_reconciliation import (
    IdentityReconciliationRegistry,
    get_identity_reconciliation_registry,
)
from services.monitoring.live_fetchers import (
    LiveFetchResult,
    _http_get,
    fetch_central_sansad_probe,
    fetch_state_telangana,
)
from services.monitoring.monitoring_runner import MonitoringRunner
from services.monitoring.source_registry import (
    MonitoringSourceRegistry,
    classify_operational_health,
)
from services.monitoring.state_monitor import StateMonitor
from services.monitoring.tls_policy import (
    ConnectorFailureCategory,
    StrictTLSVerificationError,
    build_strict_tls_context,
)
from services.monitoring.update_processor import UpdateProcessor
from services.unified_legislative_discovery import UnifiedLegislativeDiscoveryService
from services.watchlist_service import WatchlistService
from storage.live_knowledge_repository import LiveKnowledgeRepository
from storage.monitoring_repository import MonitoringRepository
from storage.state_knowledge_repository import StateKnowledgeRepository

PROJECT_ROOT = Path(__file__).resolve().parent.parent
FROZEN_BASELINE_SHA256 = (
    "50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7"
)


def _sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


# Official Telangana billsActs HTML fixture faithfully mirroring the live portal
# rows verified on 2026-11-30 over strict TLS.
TELANGANA_OFFICIAL_BILLS_ACTS_HTML = """
<html><body>
<table class="table">
  <tr>
    <th>Sl.No</th><th>Title</th><th>Intro</th><th>Pass LA</th><th>Pass LC</th><th>Assent</th><th>Gazette</th>
  </tr>
  <tr>
    <td>3</td>
    <td>THE TELANGANA MUNICIPALITIES (FOURTH AMENDMENT) BILL, 2026 (L. A. BILL. NO.26 OF 2026) 2026, తెలంగాణ పురపాలికల (నాలుగవ సవరణ) బిల్లు</td>
    <td>10/09/2026</td><td>11/09/2026</td><td>11/09/2026</td><td>28/09/2026</td>
    <td><a href="https://legislation-legislature.telangana.gov.in//PreviewPage.tsl?q=BILL26_ACT25_2026">Act No.25 of 2026 Dt.01/10/2026</a></td>
  </tr>
  <tr>
    <td>9</td>
    <td>THE TELANGANA HATE SPEECH AND HATE CRIMES (PREVENTION) BILL, 2026 (L.A. BILL NO.20 OF 2026)</td>
    <td>29/03/2026</td><td></td><td></td><td></td><td></td>
  </tr>
  <tr>
    <td>13</td>
    <td>THE TELANGANA GOODS AND SERVICES TAX (SECOND AMENDMENT) BILL, 2026 (L. A. BILL. NO.16 OF 2026)</td>
    <td>25/03/2026</td><td>26/03/2026</td><td>30/03/2026</td><td>18/04/2026</td>
    <td><a href="https://legislation-legislature.telangana.gov.in//PreviewPage.tsl?q=BILL16_ACT17_2026">Act No.17 of 2026 Dt.22/04/2026</a></td>
  </tr>
  <tr>
    <td>27</td>
    <td>THE GREATER HYDERABAD MUNICIPAL CORPORATION (AMENDMENT) BILL, 2026 (L.A. BILL NO.2 OF 2026)</td>
    <td>02/01/2026</td><td>02/01/2026</td><td>02/01/2026</td><td>11/01/2026</td>
    <td><a href="https://legislation-legislature.telangana.gov.in//PreviewPage.tsl?q=BILL2_ACT1_2026">Act No.1 of 2026 Dt.11/01/2026</a></td>
  </tr>
  <tr>
    <td>28</td>
    <td>THE TELANGANA MUNICIPALITIES (FOURTH AMENDMENT) BILL, 2026 (L.A. BILL NO.1 OF 2026)</td>
    <td>02/01/2026</td><td>02/01/2026</td><td>02/01/2026</td><td>11/01/2026</td>
    <td><a href="https://legislation-legislature.telangana.gov.in//PreviewPage.tsl?q=BILL1_ACT3_2026">Act No.3 of 2026 Dt.11/01/2026</a></td>
  </tr>
</table>
</body></html>
"""


@pytest.fixture
def isolated_monitoring(tmp_path: Path):
    """Fully isolated temporary monitoring, live knowledge, and source registry."""
    mon_repo = MonitoringRepository(monitoring_root=tmp_path / "monitoring")
    live_repo = LiveKnowledgeRepository(storage_dir=tmp_path / "storage")
    registry = MonitoringSourceRegistry(
        state_path=tmp_path / "monitoring" / "source_registry_state.json"
    )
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


# ===========================================================================
# C-1: Strict TLS Verification & Removal of Unverified TLS Fallback
# ===========================================================================


class TestC1StrictTLSPolicy:
    def test_no_insecure_tls_fallback_in_production_code(self):
        """Production fetch & downloader modules contain ZERO unverified TLS contexts."""
        checked_files = [
            PROJECT_ROOT / "services" / "monitoring" / "live_fetchers.py",
            PROJECT_ROOT / "services" / "monitoring" / "tls_policy.py",
            PROJECT_ROOT / "ingestion" / "state" / "downloader.py",
            PROJECT_ROOT / "scripts" / "test_live_source_connectivity.py",
        ]
        for path in checked_files:
            content = path.read_text(encoding="utf-8")
            # Strip comments/docstrings check: executable tokens must never disable TLS verification
            for i, line in enumerate(content.splitlines(), 1):
                stripped = line.strip()
                if stripped.startswith("#"):
                    continue
                assert "_create_unverified_context(" not in stripped, f"Found unverified context in {path}:{i}"
                assert "verify=False" not in stripped, f"Found verify=False in {path}:{i}"
                assert "CERT_NONE" not in stripped, f"Found CERT_NONE in {path}:{i}"

    def test_strict_tls_context_enforces_full_chain_verification(self):
        """Strict TLS context mandates CERT_REQUIRED, hostname check, TLS 1.2+, no partial chain."""
        ctx = build_strict_tls_context()
        assert ctx.verify_mode == ssl.CERT_REQUIRED
        assert ctx.check_hostname is True
        assert ctx.minimum_version == ssl.TLSVersion.TLSv1_2
        if hasattr(ssl, "VERIFY_X509_PARTIAL_CHAIN"):
            assert not (ctx.verify_flags & ssl.VERIFY_X509_PARTIAL_CHAIN)

    def test_verified_intermediates_bundle_has_zero_self_signed_certs(self):
        """Verified intermediate bundle matches MANIFEST.json SHA-256 and has zero self-signed roots."""
        cert_dir = PROJECT_ROOT / "config" / "certs"
        bundle_path = cert_dir / "verified_intermediates.pem"
        manifest_path = cert_dir / "MANIFEST.json"
        assert bundle_path.is_file()
        assert manifest_path.is_file()

        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        bundle_txt = bundle_path.read_text(encoding="utf-8")
        pem_blocks = [
            "-----BEGIN CERTIFICATE-----" + b
            for b in bundle_txt.split("-----BEGIN CERTIFICATE-----")[1:]
        ]
        assert len(pem_blocks) == len(manifest["certificates"]) == 3

        for pem_raw, meta in zip(pem_blocks, manifest["certificates"]):
            pem = pem_raw.split("-----END CERTIFICATE-----")[0] + "-----END CERTIFICATE-----\n"
            der = ssl.PEM_cert_to_DER_cert(pem)
            assert hashlib.sha256(der).hexdigest() == meta["sha256_der"]
            assert meta["is_self_signed"] is False
            with tempfile.NamedTemporaryFile("w", suffix=".pem", delete=False) as tf:
                tf.write(pem)
                tp = tf.name
            try:
                decoded = ssl._ssl._test_decode_cert(tp)
                assert decoded["subject"] != decoded["issuer"]
            finally:
                Path(tp).unlink(missing_ok=True)

    def test_tls_failure_cannot_silently_downgrade_or_retry_unverified(self):
        """An SSLCertVerificationError fails closed immediately with structured connector error."""
        cert_err = ssl.SSLCertVerificationError(
            1, "[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: unable to get local issuer certificate"
        )
        cert_err.verify_code = 20
        cert_err.verify_message = "unable to get local issuer certificate"

        call_count = {"n": 0}

        def fake_urlopen(req, timeout=None, context=None):
            call_count["n"] += 1
            assert context is not None
            assert context.verify_mode == ssl.CERT_REQUIRED
            assert context.check_hostname is True
            raise urllib.error.URLError(cert_err)

        with patch("services.monitoring.live_fetchers.urllib.request.urlopen", side_effect=fake_urlopen):
            with pytest.raises(StrictTLSVerificationError) as exc_info:
                _http_get(
                    "https://aplegislature.org/web/aplegislature/bills",
                    source_id="state_andhra_pradesh",
                )

        # Must fail closed on first attempt — NEVER retry with unverified TLS!
        assert call_count["n"] == 1
        err = exc_info.value
        assert err.non_retryable is True
        se = err.structured_error.to_dict()
        assert se["source_id"] == "state_andhra_pradesh"
        assert se["failure_category"] == ConnectorFailureCategory.TLS_CERTIFICATE_VERIFICATION_FAILED
        assert se["certificate_verification_result"]["verified"] is False
        assert se["certificate_verification_result"]["verify_code"] == 20
        assert se["certificate_verification_result"]["fallback_attempted"] is False
        assert se["attempted_endpoint"] == "https://aplegislature.org/web/aplegislature/bills"
        assert se["timestamp"]
        assert se["retry_info"]["retried_with_unverified_tls"] is False
        assert se["stage_telemetry"]["endpoint_reachable"] is True
        assert se["stage_telemetry"]["tls_verified"] is False
        assert se["stage_telemetry"]["content_retrieved"] is False
        assert se["stage_telemetry"]["content_extracted"] is False
        assert se["stage_telemetry"]["records_validated"] is False

    def test_http_get_refuses_unverified_ssl_context_object(self):
        """Even if a caller injects an unverified SSLContext, _http_get rejects it."""
        bad_ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        bad_ctx.check_hostname = False
        bad_ctx.verify_mode = ssl.CERT_NONE

        with pytest.raises(StrictTLSVerificationError):
            _http_get(
                "https://prsindia.org/billtrack",
                source_id="central_prs",
                ssl_context=bad_ctx,
            )

    def test_failed_tls_verification_cannot_produce_verified_records(self, isolated_monitoring):
        """Records with tls_verified=False or tls_verification_failed=True can NEVER become VERIFIED."""
        processor: UpdateProcessor = isolated_monitoring["processor"]
        live_repo: LiveKnowledgeRepository = isolated_monitoring["live_repo"]

        # Case 1: tls_verification_failed=True -> quarantined, zero live records created
        ev_failed = ChangeEvent(
            bill_id="ap-tls-failed-bill-2026",
            bill_title="The Andhra Pradesh Unverified TLS Test Bill, 2026",
            jurisdiction="state",
            state="Andhra Pradesh",
            source_id="state_andhra_pradesh",
            event_type=ChangeEventType.NEW_BILL,
            new_value={
                "title": "The Andhra Pradesh Unverified TLS Test Bill, 2026",
                "jurisdiction": "state",
                "state": "Andhra Pradesh",
                "source_url": "https://aplegislature.org/web/aplegislature/bills",
                "tls_verified": False,
                "tls_verification_failed": True,
            },
        )
        res_failed = processor.process(ev_failed)
        assert res_failed["quarantined"] is True
        assert res_failed["quarantine_reason"] == "TLS_VERIFICATION_FAILED"
        assert live_repo.get_by_canonical_bill_id("ap-tls-failed-bill-2026") is None

        # Case 2: tls_verified=False -> stored only as DISCOVERED (never VERIFIED), verified_at=None
        ev_unverified = ChangeEvent(
            bill_id="ap-tls-unverified-bill-2026",
            bill_title="The Andhra Pradesh Unverified Source Test Bill, 2026",
            jurisdiction="state",
            state="Andhra Pradesh",
            source_id="state_andhra_pradesh",
            event_type=ChangeEventType.NEW_BILL,
            new_value={
                "title": "The Andhra Pradesh Unverified Source Test Bill, 2026",
                "jurisdiction": "state",
                "state": "Andhra Pradesh",
                "source_url": "https://aplegislature.org/web/aplegislature/bills",
                "tls_verified": False,
            },
        )
        processor.process(ev_unverified)
        rec = live_repo.get_by_canonical_bill_id("ap-tls-unverified-bill-2026")
        assert rec is not None
        assert rec.live_status != LiveStatus.VERIFIED.value
        assert rec.verified_at is None
        assert rec.verification_source_id is None

        # Attempting to force-promote an unverified-TLS record to VERIFIED raises ValueError
        with pytest.raises(ValueError, match="TLS verification failed"):
            live_repo.update_live_status(rec.record_id, LiveStatus.VERIFIED)


# ===========================================================================
# C-2: Telangana Same-Title Distinct-Identifier Preservation
# ===========================================================================


class TestC2TelanganaTitleDeduplication:
    def test_two_same_title_telangana_2026_bills_both_discovered_and_retained(self, isolated_monitoring):
        """
        Official regression case:
        Both L.A. Bill No. 26 of 2026 (Act No. 25 of 2026) and
        L.A. Bill No. 1 of 2026 (Act No. 3 of 2026) share the exact title
        'The Telangana Municipalities (Fourth Amendment) Bill, 2026'.
        Both MUST be discovered, retained separately, and receive distinct stable identities.
        """
        adapter = TelanganaSourceAdapter()
        parsed = adapter.parse_listing_html(
            TELANGANA_OFFICIAL_BILLS_ACTS_HTML,
            source_url="https://legislature.telangana.gov.in/billsActs",
            target_year=2026,
        )

        muni_bills = [
            b for b in parsed
            if "municipalities (fourth amendment)" in b["title"].lower()
        ]
        assert len(muni_bills) == 2, f"Expected both same-title bills, got {muni_bills}"

        bill_numbers = {b["bill_number"] for b in muni_bills}
        act_numbers = {b["act_number"] for b in muni_bills}
        assert any("26" in bn for bn in bill_numbers)
        assert any("NO.1 " in bn.upper() or "NO. 1 " in bn.upper() for bn in bill_numbers)
        assert "Act No. 25 of 2026" in act_numbers
        assert "Act No. 3 of 2026" in act_numbers

        # Verify deduplication decision was logged with matching evidence
        keep_sep = [d for d in adapter.last_dedup_decisions if d["action"] == "KEEP_SEPARATE"]
        assert len(keep_sep) >= 1
        assert keep_sep[0]["reason"] == "DISTINCT_OFFICIAL_BILL_NUMBERS"
        assert keep_sep[0]["evidence"]["same_normalized_title"] is True

        # Verify full pipeline (StateMonitor -> BillIdentityService -> UpdateProcessor -> LiveKnowledgeRepository)
        # retains BOTH bills with distinct stable identities without overwriting either!
        live_repo: LiveKnowledgeRepository = isolated_monitoring["live_repo"]
        mon_repo: MonitoringRepository = isolated_monitoring["mon_repo"]
        processor: UpdateProcessor = isolated_monitoring["processor"]

        for b in muni_bills:
            b["tls_verified"] = True

        mock_state_repo = MagicMock(spec=StateKnowledgeRepository)
        mock_state_repo.get_by_state.return_value = []

        monitor = StateMonitor(
            source_id="state_telangana",
            state_name="Telangana",
            knowledge_repository=mock_state_repo,
            live_knowledge_repository=live_repo,
            monitoring_repository=mon_repo,
            source_snapshot_fn=lambda: list(muni_bills),
            max_retries=0,
        )
        mres = monitor.check_for_updates()
        assert mres.success is True
        assert mres.new_bills == 2

        for ev in mres.events:
            processor.process(ev)

        rec_26 = live_repo.get_by_canonical_bill_id("telangana-vs-bill-26-2026")
        rec_1 = live_repo.get_by_canonical_bill_id("telangana-la-bill-1-2026")
        assert rec_26 is not None
        assert rec_1 is not None
        assert rec_26.record_id != rec_1.record_id
        assert rec_26.canonical_bill_id != rec_1.canonical_bill_id
        assert rec_26.title == "The Telangana Municipalities (Fourth Amendment) Bill, 2026"
        assert rec_1.title == "The Telangana Municipalities (Fourth Amendment) Bill, 2026"
        assert "26" in (rec_26.bill_number or "")
        assert "1" in (rec_1.bill_number or "")
        assert rec_26.extra.get("act_number") == "Act No. 25 of 2026"
        assert rec_1.extra.get("act_number") == "Act No. 3 of 2026"

    def test_genuine_cross_feed_duplicate_is_detected_and_logged(self):
        """Identical bill appearing across two feeds is deduplicated with matching evidence."""
        rec_a = {
            "title": "The Telangana Municipalities (Fourth Amendment) Bill, 2026",
            "bill_number": "L.A. BILL NO.1 OF 2026",
            "act_number": "Act No. 3 of 2026",
            "year": 2026,
            "jurisdiction": "state",
            "state": "Telangana",
            "house": "vidhan_sabha",
            "source_url": "https://legislature.telangana.gov.in/billsActs",
        }
        rec_b = {
            "title": "THE TELANGANA MUNICIPALITIES (FOURTH AMENDMENT) BILL, 2026",
            "bill_number": "L.A. Bill No. 1 of 2026",
            "act_number": "Act No. 3 of 2026",
            "year": 2026,
            "jurisdiction": "state",
            "state": "Telangana",
            "house": "vidhan_sabha",
            "source_url": "https://legislature.telangana.gov.in/archive/2026",
        }
        is_dup, reason, evidence = evaluate_deduplication_decision(rec_a, rec_b)
        assert is_dup is True
        assert reason == "MATCHING_OFFICIAL_BILL_NUMBER_AND_YEAR"
        assert evidence["existing_bill_digits"] == "1"
        assert evidence["candidate_bill_digits"] == "1"


# ===========================================================================
# C-3: Telangana Baseline Identity Collision Reconciliation & Idempotency
# ===========================================================================


class TestC3TelanganaIdentityReconciliation:
    def test_reconciliation_prevents_hijacking_and_is_idempotent_across_runs(self, isolated_monitoring):
        """
        Tests all 7 mandatory C-3 regression scenarios against the REAL read-only
        frozen baseline StateKnowledgeRepository (without ever modifying it!):
        1. Genuine L.A. Bill No. 2 of 2026 (GHMC Amendment, Act No. 1) recognized cleanly.
        2. Genuine L.A. Bill No. 20 of 2026 (Hate Speech) reconciled to historical baseline.
        3. Genuine L.A. Bill No. 16 of 2026 (GST 2nd Amend.) reconciled to historical baseline.
        4. No identity hijacking of telangana-vs-bill-1-2026 or telangana-vs-bill-2-2026.
        5. No duplicate canonical entities created for historical bills 16 or 20.
        6. Second identical synchronization produces 0 new events, 0 phantom diffs, 0 new versions.
        7. Frozen baseline SHA-256 remains exact.
        """
        adapter = TelanganaSourceAdapter()
        parsed_bills = adapter.parse_listing_html(
            TELANGANA_OFFICIAL_BILLS_ACTS_HTML,
            source_url="https://legislature.telangana.gov.in/billsActs",
            target_year=2026,
        )
        for b in parsed_bills:
            b["tls_verified"] = True

        live_repo: LiveKnowledgeRepository = isolated_monitoring["live_repo"]
        mon_repo: MonitoringRepository = isolated_monitoring["mon_repo"]
        registry: MonitoringSourceRegistry = isolated_monitoring["registry"]
        processor: UpdateProcessor = isolated_monitoring["processor"]

        overrides = {
            "central_lok_sabha": lambda: [],
            "central_rajya_sabha": lambda: [],
            "central_prs": lambda: [],
            "state_andhra_pradesh": lambda: [],
            "state_karnataka": lambda: [],
            "state_kerala": lambda: [],
            "state_telangana": lambda: list(parsed_bills),
        }
        runner = MonitoringRunner(
            source_registry=registry,
            monitoring_repo=mon_repo,
            update_processor=processor,
            max_retries=0,
            source_overrides=overrides,
        )

        # Run 1
        run1 = runner.run_once(trigger="test_c3_run_1")
        assert run1["errors"] == 0
        # Exactly 3 genuinely new live bills discovered:
        #   - telangana-vs-bill-26-2026 (Municipalities 4th Amend, L.A. Bill 26)
        #   - telangana-la-bill-2-2026  (GHMC Amendment, L.A. Bill 2, Act 1)
        #   - telangana-la-bill-1-2026  (Municipalities 4th Amend, L.A. Bill 1, Act 3)
        # While L.A. Bill 20 (Hate Speech) and L.A. Bill 16 (GST 2nd Amend) reconcile cleanly
        # to historical baseline telangana-vs-bill-1-2026 and telangana-vs-bill-2-2026!
        assert run1["new_bills"] == 3

        rec_ghmc = live_repo.get_by_canonical_bill_id("telangana-la-bill-2-2026")
        assert rec_ghmc is not None
        assert "Greater Hyderabad Municipal Corporation" in rec_ghmc.title
        assert "2" in (rec_ghmc.bill_number or "")
        assert rec_ghmc.extra.get("act_number") == "Act No. 1 of 2026"
        assert rec_ghmc.analytical_model_status == "KNOWLEDGE_ONLY"

        rec_muni_1 = live_repo.get_by_canonical_bill_id("telangana-la-bill-1-2026")
        rec_muni_26 = live_repo.get_by_canonical_bill_id("telangana-vs-bill-26-2026")
        assert rec_muni_1 is not None and rec_muni_26 is not None

        # Zero duplicate live records created for the two reconciled historical baseline bills
        assert live_repo.get_by_canonical_bill_id("telangana-vs-bill-16-2026") is None
        assert live_repo.get_by_canonical_bill_id("telangana-vs-bill-20-2026") is None
        assert live_repo.get_by_canonical_bill_id("telangana-vs-bill-1-2026") is None
        assert live_repo.get_by_canonical_bill_id("telangana-vs-bill-2-2026") is None

        # Verify ZERO title-hijacking events on telangana-vs-bill-2-2026!
        ts2_events = mon_repo.list_events(bill_id="telangana-vs-bill-2-2026", limit=500)
        assert not any(
            e.field_name == "title" and "Greater Hyderabad" in str(e.new_value)
            for e in ts2_events
        ), "Identity hijack detected on telangana-vs-bill-2-2026!"

        events_after_run1 = mon_repo.get_event_count()
        v1_after_run1 = len(mon_repo.load_bill_versions("telangana-vs-bill-1-2026"))
        v2_after_run1 = len(mon_repo.load_bill_versions("telangana-vs-bill-2-2026"))

        # Run 2 with IDENTICAL source data -> strictly idempotent (0 diffs, 0 versions)!
        run2 = runner.run_once(trigger="test_c3_run_2")
        assert run2["new_bills"] == 0
        assert run2["changed_bills"] == 0
        assert run2["document_changes"] == 0
        assert mon_repo.get_event_count() == events_after_run1
        assert len(mon_repo.load_bill_versions("telangana-vs-bill-1-2026")) == v1_after_run1
        assert len(mon_repo.load_bill_versions("telangana-vs-bill-2-2026")) == v2_after_run1

    def test_bill_identity_service_refuses_contradictory_title_hijack_even_without_erratum(self):
        """Unreconciled conflicting bill_number + unrelated title quarantines as IDENTITY_UNCERTAIN."""
        known = {
            "example-state-bill-5-2026": {
                "bill_id": "example-state-bill-5-2026",
                "title": "The Example State Renewable Energy Tariff Bill, 2026",
                "bill_number": "L.A. Bill No. 5 of 2026",
                "year": 2026,
                "jurisdiction": "state",
                "state": "Telangana",
            }
        }
        svc = BillIdentityService(known)
        candidate = {
            "title": "The Example State Municipal Solid Waste Management Bill, 2026",
            "bill_number": "L.A. Bill No. 5 of 2026",
            "year": 2026,
            "jurisdiction": "state",
            "state": "Telangana",
        }
        match = svc.match_candidate(candidate)
        assert match.status == IdentityMatchStatus.IDENTITY_UNCERTAIN
        assert match.is_duplicate is False

    def test_historical_references_remain_resolvable_across_services(self, isolated_monitoring):
        """Both legacy historical IDs and reconciled canonical IDs resolve cleanly."""
        discovery = UnifiedLegislativeDiscoveryService()
        dossier_svc = BillDossierService(
            discovery_service=discovery,
            live_knowledge_repo=isolated_monitoring["live_repo"],
            monitoring_repo=isolated_monitoring["mon_repo"],
        )

        # Historical ID telangana-vs-bill-2-2026 (referenced by watchlist & 5 corporate exposures)
        bill_legacy_2 = discovery.get_bill_by_id("telangana-vs-bill-2-2026")
        bill_canon_16 = discovery.get_bill_by_id("telangana-vs-bill-16-2026")
        assert bill_legacy_2 is not None
        assert bill_canon_16 is not None
        assert bill_legacy_2.bill_id == bill_canon_16.bill_id == "telangana-vs-bill-2-2026"
        assert "Goods and Services Tax (Second Amendment)" in bill_legacy_2.title

        # Historical ID telangana-vs-bill-1-2026 and canonical telangana-vs-bill-20-2026
        bill_legacy_1 = discovery.get_bill_by_id("telangana-vs-bill-1-2026")
        bill_canon_20 = discovery.get_bill_by_id("telangana-vs-bill-20-2026")
        assert bill_legacy_1 is not None
        assert bill_canon_20 is not None
        assert bill_legacy_1.bill_id == bill_canon_20.bill_id == "telangana-vs-bill-1-2026"
        assert "Hate Speech" in bill_legacy_1.title

        # Dossier service annotates reconciliation provenance without breaking bill_id
        d_rec = dossier_svc.resolve_bill("telangana-vs-bill-16-2026")
        assert d_rec is not None
        assert d_rec.provenance.get("identity_reconciliation_id") == "REC-TS-2026-002"
        assert d_rec.provenance.get("reconciled_canonical_bill_id") == "telangana-vs-bill-16-2026"

        # Watchlist entity validation resolves both historical and canonical IDs
        wl_svc = WatchlistService()
        cid_hist, title_hist = wl_svc.validate_and_normalize_entity("BILL", "telangana-vs-bill-2-2026")
        cid_canon, title_canon = wl_svc.validate_and_normalize_entity("BILL", "telangana-vs-bill-16-2026")
        assert cid_hist == cid_canon == "telangana-vs-bill-2-2026"
        assert title_hist == title_canon


# ===========================================================================
# C-4: Truthful Synchronization Status & 5-Stage Timestamps
# ===========================================================================


class TestC4SyncStatusAndTimestamps:
    def test_spa_probe_never_advances_last_live_success_at_or_reports_live(self, isolated_monitoring):
        """
        Sansad SPA probe over strict TLS retrieves HTML shell (0 records extracted):
        - Advances last_attempted_at, last_connected_at, last_content_retrieved_at.
        - Does NOT advance last_extracted_at, last_verified_sync_at, or last_live_success_at.
        - Operational health is DEGRADED (NEVER LIVE).
        """
        registry: MonitoringSourceRegistry = isolated_monitoring["registry"]

        fake_spa_html = "<html><head><title>Lok Sabha</title></head><body><div id='__next'>" + ("x" * 600) + "</div></body></html>"
        with patch(
            "services.monitoring.live_fetchers._http_get",
            return_value=(fake_spa_html, 200, True, 120.5),
        ):
            fetch_res = fetch_central_sansad_probe(
                source_id="central_lok_sabha",
                url="https://sansad.in/ls/legislation/bills",
                house_label="Lok Sabha",
            )

        assert fetch_res.endpoint_reachable is True
        assert fetch_res.tls_verified is True
        assert fetch_res.content_retrieved is True
        assert fetch_res.content_extracted is False
        assert fetch_res.records_validated is False
        assert fetch_res.sync_completed is False
        assert fetch_res.empty_result_verified is False
        assert fetch_res.extraction_status == "SPA_EXTRACTION_UNAVAILABLE"
        assert fetch_res.connector_error is not None
        assert fetch_res.connector_error["failure_category"] == ConnectorFailureCategory.SPA_CLIENT_RENDERED_UNEXTRACTED

        registry.mark_checked(
            "central_lok_sabha",
            success=True,
            live_check=True,
            check_mode="live",
            documents_discovered=len(fetch_res.records),
            endpoint_reachable=fetch_res.endpoint_reachable,
            tls_verified=fetch_res.tls_verified,
            content_retrieved=fetch_res.content_retrieved,
            content_extracted=fetch_res.content_extracted,
            records_validated=fetch_res.records_validated,
            sync_completed=fetch_res.sync_completed,
            empty_result_verified=fetch_res.empty_result_verified,
            extraction_status=fetch_res.extraction_status,
            connector_error=fetch_res.connector_error,
        )

        ls = registry.get("central_lok_sabha")
        assert ls is not None
        assert ls.last_attempted_at is not None
        assert ls.last_connected_at is not None
        assert ls.last_content_retrieved_at is not None
        assert ls.last_extracted_at is None
        assert ls.last_verified_sync_at is None
        assert ls.last_live_success_at is None

        op_status, op_detail = classify_operational_health(ls)
        assert op_status == OperationalSourceStatus.DEGRADED.value
        assert op_status != OperationalSourceStatus.LIVE.value
        assert "client-rendered" in op_detail.lower() or "extracted" in op_detail.lower()

    def test_valid_verified_empty_result_is_distinguishable_from_extraction_failure(self, isolated_monitoring):
        """
        A verified zero-new-record check (empty_result_verified=True, content_extracted=True)
        advances last_live_success_at and reports LIVE, whereas an unverified empty extraction
        failure does NOT.
        """
        registry: MonitoringSourceRegistry = isolated_monitoring["registry"]

        # 1. Valid verified zero-new-record check on Kerala
        registry.mark_checked(
            "state_kerala",
            success=True,
            live_check=True,
            check_mode="live",
            documents_discovered=0,
            endpoint_reachable=True,
            tls_verified=True,
            content_retrieved=True,
            content_extracted=True,
            records_validated=True,
            sync_completed=True,
            empty_result_verified=True,
            extraction_status="VERIFIED_EMPTY",
        )
        kl = registry.get("state_kerala")
        assert kl is not None
        assert kl.last_verified_sync_at is not None
        assert kl.last_live_success_at == kl.last_verified_sync_at
        assert kl.extraction_status == "VERIFIED_EMPTY"
        st_kl, detail_kl = classify_operational_health(kl)
        assert st_kl == OperationalSourceStatus.LIVE.value
        assert "zero-new-record" in detail_kl.lower()

        # 2. Unverified empty extraction failure on Telangana
        registry.mark_checked(
            "state_telangana",
            success=True,
            live_check=True,
            check_mode="live",
            documents_discovered=0,
            endpoint_reachable=True,
            tls_verified=True,
            content_retrieved=True,
            content_extracted=False,
            records_validated=False,
            sync_completed=False,
            empty_result_verified=False,
            extraction_status="EXTRACTION_FAILED",
        )
        ts = registry.get("state_telangana")
        assert ts is not None
        assert ts.last_verified_sync_at is None
        assert ts.last_live_success_at is None
        st_ts, _ = classify_operational_health(ts)
        assert st_ts == OperationalSourceStatus.DEGRADED.value

    def test_failed_attempt_preserves_historical_timestamps(self, isolated_monitoring):
        """When a new check fails after a prior verified sync, prior timestamps are preserved."""
        registry: MonitoringSourceRegistry = isolated_monitoring["registry"]

        registry.mark_checked(
            "central_prs",
            success=True,
            live_check=True,
            check_mode="live",
            documents_discovered=16,
            endpoint_reachable=True,
            tls_verified=True,
            content_retrieved=True,
            content_extracted=True,
            records_validated=True,
            sync_completed=True,
        )
        prs_ok = registry.get("central_prs")
        assert prs_ok is not None
        orig_connected = prs_ok.last_connected_at
        orig_retrieved = prs_ok.last_content_retrieved_at
        orig_extracted = prs_ok.last_extracted_at
        orig_verified_sync = prs_ok.last_verified_sync_at
        orig_live_success = prs_ok.last_live_success_at
        assert all([orig_connected, orig_retrieved, orig_extracted, orig_verified_sync, orig_live_success])

        time.sleep(0.02)
        # Subsequent network failure MUST preserve all prior success timestamps!
        registry.mark_checked(
            "central_prs",
            success=False,
            error="Simulated upstream connection timeout",
            live_check=True,
            check_mode="live",
            endpoint_reachable=False,
            tls_verified=False,
            content_retrieved=False,
            content_extracted=False,
            records_validated=False,
            sync_completed=False,
        )
        prs_after = registry.get("central_prs")
        assert prs_after is not None
        assert prs_after.last_attempted_at != orig_verified_sync
        assert prs_after.last_connected_at == orig_connected
        assert prs_after.last_content_retrieved_at == orig_retrieved
        assert prs_after.last_extracted_at == orig_extracted
        assert prs_after.last_verified_sync_at == orig_verified_sync
        assert prs_after.last_live_success_at == orig_live_success

    def test_self_check_does_not_wipe_persisted_tls_or_error_state(self, isolated_monitoring):
        """Offline self_check preserves persisted live tls_degraded and error state."""
        registry: MonitoringSourceRegistry = isolated_monitoring["registry"]

        registry.mark_checked(
            "state_andhra_pradesh",
            success=False,
            error="Strict TLS certificate verification failed",
            live_check=True,
            check_mode="live",
            endpoint_reachable=True,
            tls_verified=False,
            tls_degraded=True,
            content_retrieved=False,
            content_extracted=False,
            sync_completed=False,
            connector_error={
                "failure_category": ConnectorFailureCategory.TLS_CERTIFICATE_VERIFICATION_FAILED,
            },
        )
        ap_before = registry.get("state_andhra_pradesh")
        assert ap_before is not None
        assert ap_before.tls_verified is False
        assert ap_before.tls_degraded is True
        st_before, _ = classify_operational_health(ap_before)
        assert st_before == OperationalSourceStatus.UNVERIFIED.value

        # Now run an offline self_check
        registry.mark_checked(
            "state_andhra_pradesh",
            success=True,
            live_check=False,
            check_mode="self_check",
        )
        ap_after = registry.get("state_andhra_pradesh")
        assert ap_after is not None
        assert ap_after.tls_verified is False
        assert ap_after.tls_degraded is True
        assert ap_after.last_live_success_at is None
        st_after, _ = classify_operational_health(ap_after)
        assert st_after == OperationalSourceStatus.UNVERIFIED.value


# ===========================================================================
# Section 7: API Security & RBAC (POST /api/v1/monitoring/sync-live)
# ===========================================================================


class TestSyncLiveAPISecurity:
    def _make_isolated_runner(self, tmp_path: Path) -> MonitoringRunner:
        mon_repo = MonitoringRepository(monitoring_root=tmp_path / "monitoring")
        live_repo = LiveKnowledgeRepository(storage_dir=tmp_path / "storage")
        reg = MonitoringSourceRegistry(state_path=tmp_path / "monitoring" / "source_registry_state.json")
        proc = UpdateProcessor(monitoring_repo=mon_repo, live_knowledge_repo=live_repo)
        return MonitoringRunner(
            source_registry=reg,
            monitoring_repo=mon_repo,
            update_processor=proc,
            max_retries=0,
            source_overrides={
                "central_lok_sabha": lambda: [],
                "central_rajya_sabha": lambda: [],
                "central_prs": lambda: [],
                "state_andhra_pradesh": lambda: [],
                "state_karnataka": lambda: [],
                "state_kerala": lambda: [],
                "state_telangana": lambda: [],
            },
        )

    def test_sync_live_rejects_unauthenticated_and_ordinary_users_allows_admin(self, tmp_path: Path):
        """
        Verify strict auth, RBAC, tenant isolation, and forged-token rejection on
        POST /api/v1/monitoring/sync-live.
        """
        iso_runner = self._make_isolated_runner(tmp_path)
        app.dependency_overrides[get_monitoring_runner] = lambda: iso_runner
        client = TestClient(app)

        try:
            # 1. Anonymous / unauthenticated request -> 401
            r_anon = client.post("/api/v1/monitoring/sync-live")
            assert r_anon.status_code == 401

            # 2. Dev headers without Bearer token -> 401 (no anonymous bypass!)
            r_hdr_only = client.post(
                "/api/v1/monitoring/sync-live",
                headers={"X-Tenant-ID": "org_a", "X-User-ID": "user_a"},
            )
            assert r_hdr_only.status_code == 401

            # 3. Forged JWT signature claiming ADMIN role -> 401
            valid_member_jwt = create_session_token("u_mem", "org_a", role="MEMBER")
            parts = valid_member_jwt.split(".")
            forged_jwt = f"{parts[0]}.{parts[1]}.forgedsignature12345"
            r_forged = client.post(
                "/api/v1/monitoring/sync-live",
                headers={"Authorization": f"Bearer {forged_jwt}"},
            )
            assert r_forged.status_code == 401

            # 4. Ordinary MEMBER role -> 403 Forbidden
            r_member = client.post(
                "/api/v1/monitoring/sync-live",
                headers={"Authorization": f"Bearer {valid_member_jwt}"},
            )
            assert r_member.status_code == 403

            # 5. Ordinary VIEWER role -> 403 Forbidden
            viewer_jwt = create_session_token("u_view", "org_a", role="VIEWER")
            r_viewer = client.post(
                "/api/v1/monitoring/sync-live",
                headers={"Authorization": f"Bearer {viewer_jwt}"},
            )
            assert r_viewer.status_code == 403

            # 6. Cross-tenant header spoofing by ADMIN of org_a targeting org_b -> 403 Forbidden
            admin_jwt = create_session_token("u_admin", "org_a", role="ADMIN")
            r_spoof = client.post(
                "/api/v1/monitoring/sync-live",
                headers={
                    "Authorization": f"Bearer {admin_jwt}",
                    "X-Tenant-ID": "org_b",
                },
            )
            assert r_spoof.status_code == 403

            # 7. Revoked ADMIN token -> 401 Unauthorized
            revoked_admin = create_session_token("u_revoked", "org_a", role="ADMIN")
            revoke_token(revoked_admin)
            r_revoked = client.post(
                "/api/v1/monitoring/sync-live",
                headers={"Authorization": f"Bearer {revoked_admin}"},
            )
            assert r_revoked.status_code == 401

            # 8. Valid ADMIN with matching tenant -> 200 OK
            r_admin = client.post(
                "/api/v1/monitoring/sync-live",
                headers={
                    "Authorization": f"Bearer {admin_jwt}",
                    "X-Tenant-ID": "org_a",
                },
            )
            assert r_admin.status_code == 200
            body = r_admin.json()
            assert body["trigger"] == "live_sync_api"
            assert "secret" not in json.dumps(body).lower()

            # 9. Valid OWNER -> 200 OK
            owner_jwt = create_session_token("u_owner", "org_a", role="OWNER")
            r_owner = client.post(
                "/api/v1/monitoring/sync-live",
                headers={"Authorization": f"Bearer {owner_jwt}"},
            )
            assert r_owner.status_code == 200
        finally:
            app.dependency_overrides.pop(get_monitoring_runner, None)


# ===========================================================================
# Section 8: Test Isolation, Frozen Baseline & Analytical Firewall Proofs
# ===========================================================================


class TestStorageIsolationAndFirewallInvariants:
    def test_isolated_execution_cannot_modify_production_storage(self, isolated_monitoring):
        """
        Regression proof: running UpdateProcessor, MonitoringSourceRegistry, and
        MonitoringRunner in an isolated tmp_path environment leaves all production
        storage files and frozen baseline 100% byte-for-byte unchanged.
        """
        watched_files = [
            PROJECT_ROOT / "docs" / "production_baseline.json",
            PROJECT_ROOT / "storage" / "monitoring" / "source_registry_state.json",
            PROJECT_ROOT / "storage" / "live_knowledge" / "stats.json",
            PROJECT_ROOT / "storage" / "live_knowledge" / "index.json",
        ]
        before_hashes = {p: _sha256_file(p) for p in watched_files if p.is_file()}
        prod_records_dir = PROJECT_ROOT / "storage" / "live_knowledge" / "records"
        before_record_count = len(list(prod_records_dir.glob("*.json"))) if prod_records_dir.is_dir() else 0

        # Execute heavy write operations against the isolated environment
        runner = MonitoringRunner(
            source_registry=isolated_monitoring["registry"],
            monitoring_repo=isolated_monitoring["mon_repo"],
            update_processor=isolated_monitoring["processor"],
            max_retries=0,
            source_overrides={
                "central_lok_sabha": lambda: [
                    {
                        "bill_id": "isolated-isolation-proof-bill-2026",
                        "title": "The Isolated Regression Proof Bill, 2026",
                        "jurisdiction": "central",
                        "year": 2026,
                        "status": "introduced",
                        "source_url": "https://prsindia.org/billtrack/isolated-proof",
                        "tls_verified": True,
                    }
                ],
                "central_rajya_sabha": lambda: [],
                "central_prs": lambda: [],
                "state_andhra_pradesh": lambda: [],
                "state_karnataka": lambda: [],
                "state_kerala": lambda: [],
                "state_telangana": lambda: [],
            },
        )
        runner.run_once(trigger="isolation_regression_proof")
        assert isolated_monitoring["live_repo"].get_record_count() == 1

        # Verify production files are byte-for-byte identical
        for p, expected_hash in before_hashes.items():
            assert _sha256_file(p) == expected_hash, f"Production file mutated by isolated test: {p}"
        after_record_count = len(list(prod_records_dir.glob("*.json"))) if prod_records_dir.is_dir() else 0
        assert after_record_count == before_record_count

    def test_frozen_baseline_and_analytical_firewall_intact(self):
        """
        Verify mandatory production invariants:
        - Frozen baseline SHA-256 exact match
        - 4,700 Central predictions intact
        - 0 State stock predictions
        - All 113 production live records isolated as KNOWLEDGE_ONLY
        """
        baseline_path = PROJECT_ROOT / "docs" / "production_baseline.json"
        assert _sha256_file(baseline_path) == FROZEN_BASELINE_SHA256

        import sqlite3

        db_path = PROJECT_ROOT / "data" / "local_dev.sqlite"
        conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
        try:
            rows = {
                str(k).lower(): v
                for k, v in conn.execute(
                    "SELECT b.jurisdiction, COUNT(p.prediction_id) "
                    "FROM predictions p JOIN bills b ON p.bill_id = b.bill_id "
                    "GROUP BY b.jurisdiction"
                ).fetchall()
            }
            assert rows.get("central") == 4700
            assert rows.get("state", 0) == 0
        finally:
            conn.close()

        prod_live_repo = LiveKnowledgeRepository(storage_dir=PROJECT_ROOT / "storage")
        stats = prod_live_repo.get_stats()
        assert stats["total_records"] == 113
        assert stats["by_analytical_model_status"] == {"KNOWLEDGE_ONLY": 113}
