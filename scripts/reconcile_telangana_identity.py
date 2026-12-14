"""
scripts/reconcile_telangana_identity.py
=======================================
Task 1.20B-A (C-3) — Dry-Run Identity Reconciliation Audit & Isolated Migration
Rehearsal Utility.

NEVER modifies production storage (`docs/production_baseline.json`,
`data/state_bills/`, `storage/live_knowledge/`, `storage/monitoring/`,
`storage/watchlists/`, or `data/local_dev.sqlite`).

Capabilities:
1. Generates a comprehensive dry-run report listing:
   - Frozen baseline SHA-256 verification
   - Every affected Telangana record (old vs proposed canonical identity)
   - Every historical reference across JSON files, watchlists, corporate exposures,
     dossiers, SQLite tables, and predictions (verifying State predictions == 0)
   - Forensic classification of ALL bill_versions files for
     `telangana-vs-bill-1-2026` (60 files) and `telangana-vs-bill-2-2026` (182 files)
     without deleting a single file
   - Explicit rollback procedure
2. Runs an isolated migration rehearsal inside a temporary directory (copying
   live_knowledge into temp storage or running against live Telangana HTML/fixtures)
   and runs TWO consecutive identical syncs to prove:
   - Both same-title Telangana bills (L.A. Bill No. 26 & L.A. Bill No. 1) are retained
   - Genuine L.A. Bill No. 2 of 2026 (GHMC Amendment, Act No. 1 of 2026) is discovered
   - Historical L.A. Bill No. 16 & L.A. Bill No. 20 reconcile without hijacking or duplication
   - Second identical sync produces 0 new events and 0 new version files
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sqlite3
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from services.monitoring.identity_reconciliation import get_identity_reconciliation_registry
from services.monitoring.monitoring_runner import MonitoringRunner
from services.monitoring.source_registry import MonitoringSourceRegistry
from services.monitoring.update_processor import UpdateProcessor
from storage.live_knowledge_repository import LiveKnowledgeRepository
from storage.monitoring_repository import MonitoringRepository

FROZEN_BASELINE_SHA256 = "50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7"


def _sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def inspect_version_files(bill_id: str) -> dict[str, Any]:
    """
    Forensically classify all stored bill_versions files for a bill_id
    without deleting or mutating any file.
    """
    bdir = ROOT / "storage" / "monitoring" / "bill_versions" / bill_id
    if not bdir.is_dir():
        return {"bill_id": bill_id, "total_files": 0, "classifications": {}, "files_preserved": True}

    files = sorted(bdir.glob("*.json"))
    categories: dict[str, int] = {
        "phantom_baseline_schema_mismatch_diff": 0,
        "phantom_misnumbering_repeated_diff": 0,
        "title_hijack_collision_artifact": 0,
        "genuine_historical_version": 0,
    }
    signature_counts: dict[str, int] = {}

    for f in files:
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            continue
        ev_type = str(d.get("event_type") or "")
        field_name = str(d.get("field_name") or "")
        old_val = str(d.get("old_value") or "")
        new_val = str(d.get("new_value") or "")

        sig_key = f"{ev_type}|{field_name}|{old_val[:60]}->{new_val[:60]}"
        signature_counts[sig_key] = signature_counts.get(sig_key, 0) + 1

        if (
            (field_name == "title" and "Greater Hyderabad Municipal Corporation" in new_val)
            or (field_name in ("introduction_date", "passage_date", "assent_date", "gazette_date") and new_val in ("2026-01-02", "2026-01-11"))
            or (field_name == "bill_number" and "NO.2 OF 2026" in new_val.upper())
        ):
            categories["title_hijack_collision_artifact"] += 1
        elif field_name in ("house", "chamber", "source_name", "url", "legislature", "authority_name") or new_val == "None":
            categories["phantom_baseline_schema_mismatch_diff"] += 1
        elif ev_type in ("METADATA_CHANGED", "DATE_CHANGED", "STATUS_CHANGED", "SOURCE_CHANGED", "DOCUMENT_CHANGED"):
            categories["phantom_misnumbering_repeated_diff"] += 1
        else:
            categories["genuine_historical_version"] += 1

    return {
        "bill_id": bill_id,
        "directory": str(bdir.relative_to(ROOT)),
        "total_files": len(files),
        "distinct_signatures": len(signature_counts),
        "classifications": categories,
        "top_signatures": sorted(signature_counts.items(), key=lambda kv: -kv[1])[:12],
        "files_preserved": True,
        "deletion_policy": "PRESERVED_PENDING_EXPLICIT_OPERATOR_APPROVAL",
    }


def scan_historical_references() -> dict[str, Any]:
    """Identify every reference to affected Telangana IDs across files and SQLite."""
    target_ids = (
        "telangana-vs-bill-1-2026",
        "telangana-vs-bill-2-2026",
        "telangana-vs-bill-16-2026",
        "telangana-vs-bill-20-2026",
        "telangana-vs-bill-26-2026",
    )
    file_refs: dict[str, list[str]] = {tid: [] for tid in target_ids}

    scan_roots = (
        ROOT / "data" / "state_bills",
        ROOT / "storage" / "watchlists",
        ROOT / "storage" / "portfolios",
        ROOT / "storage" / "alerts",
        ROOT / "storage" / "reports",
        ROOT / "storage" / "live_knowledge" / "records",
    )
    for base in scan_roots:
        if not base.exists():
            continue
        for f in sorted(base.rglob("*.json")):
            txt = f.read_text(encoding="utf-8", errors="ignore")
            for tid in target_ids:
                if tid in txt:
                    file_refs[tid].append(str(f.relative_to(ROOT)))

    sqlite_refs: dict[str, Any] = {}
    db_path = ROOT / "data" / "local_dev.sqlite"
    if db_path.is_file():
        conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
        cur = conn.cursor()
        sqlite_refs["bills"] = cur.execute(
            "SELECT bill_id, title, bill_number, status FROM bills WHERE bill_id IN ('telangana-vs-bill-1-2026','telangana-vs-bill-2-2026')"
        ).fetchall()
        sqlite_refs["corporate_exposures_count"] = cur.execute(
            "SELECT bill_id, COUNT(*) FROM corporate_exposures WHERE bill_id IN ('telangana-vs-bill-1-2026','telangana-vs-bill-2-2026') GROUP BY bill_id"
        ).fetchall()
        sqlite_refs["watchlist_items"] = cur.execute(
            "SELECT item_id, entity_id, canonical_name FROM watchlist_items WHERE entity_id IN ('telangana-vs-bill-1-2026','telangana-vs-bill-2-2026')"
        ).fetchall()
        sqlite_refs["state_stock_predictions_count"] = cur.execute(
            "SELECT COUNT(p.prediction_id) FROM predictions p JOIN bills b ON p.bill_id = b.bill_id WHERE LOWER(b.jurisdiction) = 'state'"
        ).fetchone()[0]
        sqlite_refs["central_stock_predictions_count"] = cur.execute(
            "SELECT COUNT(p.prediction_id) FROM predictions p JOIN bills b ON p.bill_id = b.bill_id WHERE LOWER(b.jurisdiction) = 'central'"
        ).fetchone()[0]
        conn.close()

    return {
        "file_references": file_refs,
        "sqlite_references": sqlite_refs,
    }


def run_isolated_rehearsal(*, use_live_telangana: bool = False) -> dict[str, Any]:
    """
    Rehearse the Telangana reconciliation + two consecutive identical sync runs
    inside a clean temporary directory seeded with a copy of production
    `storage/live_knowledge/`. Zero writes to production storage!
    """
    with tempfile.TemporaryDirectory(prefix="ts_reconcile_rehearsal_") as tmp_dir:
        tmp = Path(tmp_dir)
        tmp_storage = tmp / "storage"
        tmp_mon_root = tmp / "monitoring"

        # Copy current production live_knowledge into isolated rehearsal storage
        prod_lk = ROOT / "storage" / "live_knowledge"
        if prod_lk.is_dir():
            shutil.copytree(prod_lk, tmp_storage / "live_knowledge")

        live_repo = LiveKnowledgeRepository(storage_dir=tmp_storage)
        mon_repo = MonitoringRepository(monitoring_root=tmp_mon_root)
        registry = MonitoringSourceRegistry(state_path=tmp_mon_root / "source_registry_state.json")
        processor = UpdateProcessor(monitoring_repo=mon_repo, live_knowledge_repo=live_repo)

        before_live_count = live_repo.get_record_count()

        if use_live_telangana:
            from services.monitoring.live_fetchers import fetch_state_telangana
            fetch_res = fetch_state_telangana(min_year=2026, limit=35)
            snapshot_records = fetch_res.records
            rehearsal_source = "live_strict_tls_telangana_billsActs"
        else:
            # Deterministic official-portal-derived fixture for offline rehearsal
            snapshot_records = [
                {
                    "title": "The Telangana Municipalities (Fourth Amendment) Bill, 2026",
                    "bill_number": "L. A. BILL. NO.26 OF 2026",
                    "act_number": "Act No. 25 of 2026",
                    "year": 2026,
                    "jurisdiction": "state",
                    "state": "Telangana",
                    "house": "vidhan_sabha",
                    "status": "notified",
                    "introduction_date": "2026-09-10",
                    "passage_date": "2026-09-11",
                    "assent_date": "2026-09-28",
                    "gazette_date": "2026-10-01",
                    "source_url": "https://legislature.telangana.gov.in/billsActs",
                    "tls_verified": True,
                },
                {
                    "title": "The Telangana Hate Speech and Hate Crimes (Prevention) Bill, 2026",
                    "bill_number": "L.A. BILL NO.20 OF 2026",
                    "act_number": None,
                    "year": 2026,
                    "jurisdiction": "state",
                    "state": "Telangana",
                    "house": "vidhan_sabha",
                    "status": "introduced",
                    "introduction_date": "2026-03-29",
                    "source_url": "https://legislature.telangana.gov.in/billsActs",
                    "tls_verified": True,
                },
                {
                    "title": "The Telangana Goods and Services Tax (Second Amendment) Bill, 2026",
                    "bill_number": "L. A. BILL. NO.16 OF 2026",
                    "act_number": "Act No. 17 of 2026",
                    "year": 2026,
                    "jurisdiction": "state",
                    "state": "Telangana",
                    "house": "vidhan_sabha",
                    "status": "notified",
                    "introduction_date": "2026-03-25",
                    "passage_date": "2026-03-30",
                    "assent_date": "2026-04-18",
                    "gazette_date": "2026-04-22",
                    "source_url": "https://legislature.telangana.gov.in/billsActs",
                    "tls_verified": True,
                },
                {
                    "title": "The Greater Hyderabad Municipal Corporation (Amendment) Bill, 2026",
                    "bill_number": "L.A. BILL NO.2 OF 2026",
                    "act_number": "Act No. 1 of 2026",
                    "year": 2026,
                    "jurisdiction": "state",
                    "state": "Telangana",
                    "house": "vidhan_sabha",
                    "status": "notified",
                    "introduction_date": "2026-01-02",
                    "passage_date": "2026-01-02",
                    "assent_date": "2026-01-11",
                    "gazette_date": "2026-01-11",
                    "source_url": "https://legislature.telangana.gov.in/billsActs",
                    "tls_verified": True,
                },
                {
                    "title": "The Telangana Municipalities (Fourth Amendment) Bill, 2026",
                    "bill_number": "L.A. BILL NO.1 OF 2026",
                    "act_number": "Act No. 3 of 2026",
                    "year": 2026,
                    "jurisdiction": "state",
                    "state": "Telangana",
                    "house": "vidhan_sabha",
                    "status": "notified",
                    "introduction_date": "2026-01-02",
                    "passage_date": "2026-01-02",
                    "assent_date": "2026-01-11",
                    "gazette_date": "2026-01-11",
                    "source_url": "https://legislature.telangana.gov.in/billsActs",
                    "tls_verified": True,
                },
            ]
            rehearsal_source = "deterministic_official_portal_snapshot"

        # Disable other sources in isolated runner so only Telangana executes
        overrides = {
            "central_lok_sabha": lambda: [],
            "central_rajya_sabha": lambda: [],
            "central_prs": lambda: [],
            "state_andhra_pradesh": lambda: [],
            "state_karnataka": lambda: [],
            "state_kerala": lambda: [],
            "state_telangana": lambda: list(snapshot_records),
        }
        runner = MonitoringRunner(
            source_registry=registry,
            monitoring_repo=mon_repo,
            update_processor=processor,
            max_retries=0,
            source_overrides=overrides,
        )

        run1 = runner.run_once(trigger="rehearsal_run_1")
        events_after_run1 = mon_repo.get_event_count()
        versions_ts1_after_run1 = len(mon_repo.load_bill_versions("telangana-vs-bill-1-2026"))
        versions_ts2_after_run1 = len(mon_repo.load_bill_versions("telangana-vs-bill-2-2026"))

        # Run 2 with IDENTICAL source data -> MUST produce 0 new events and 0 new versions!
        run2 = runner.run_once(trigger="rehearsal_run_2")
        events_after_run2 = mon_repo.get_event_count()
        versions_ts1_after_run2 = len(mon_repo.load_bill_versions("telangana-vs-bill-1-2026"))
        versions_ts2_after_run2 = len(mon_repo.load_bill_versions("telangana-vs-bill-2-2026"))

        after_live_count = live_repo.get_record_count()
        rec_la1 = live_repo.get_by_canonical_bill_id("telangana-la-bill-1-2026")
        rec_la2 = live_repo.get_by_canonical_bill_id("telangana-la-bill-2-2026")
        rec_vs26 = live_repo.get_by_canonical_bill_id("telangana-vs-bill-26-2026")
        dup_vs16 = live_repo.get_by_canonical_bill_id("telangana-vs-bill-16-2026")
        dup_vs20 = live_repo.get_by_canonical_bill_id("telangana-vs-bill-20-2026")

        return {
            "rehearsal_source": rehearsal_source,
            "input_records_count": len(snapshot_records),
            "live_records_before": before_live_count,
            "live_records_after": after_live_count,
            "genuine_la_bill_1_discovered": rec_la1 is not None,
            "genuine_la_bill_1_id": rec_la1.canonical_bill_id if rec_la1 else None,
            "genuine_la_bill_1_title": rec_la1.title if rec_la1 else None,
            "genuine_la_bill_2_discovered": rec_la2 is not None,
            "genuine_la_bill_2_id": rec_la2.canonical_bill_id if rec_la2 else None,
            "genuine_la_bill_2_title": rec_la2.title if rec_la2 else None,
            "bill_26_preserved": rec_vs26 is not None,
            "duplicate_created_for_historical_bill_16": dup_vs16 is not None,
            "duplicate_created_for_historical_bill_20": dup_vs20 is not None,
            "run1_new_bills": run1["new_bills"],
            "run1_changed_bills": run1["changed_bills"],
            "run1_document_changes": run1["document_changes"],
            "run2_new_bills": run2["new_bills"],
            "run2_changed_bills": run2["changed_bills"],
            "run2_document_changes": run2["document_changes"],
            "events_after_run1": events_after_run1,
            "events_after_run2": events_after_run2,
            "run2_new_events": events_after_run2 - events_after_run1,
            "run2_new_versions_ts1": versions_ts1_after_run2 - versions_ts1_after_run1,
            "run2_new_versions_ts2": versions_ts2_after_run2 - versions_ts2_after_run1,
            "idempotent_second_run_passed": (
                run2["new_bills"] == 0
                and run2["changed_bills"] == 0
                and run2["document_changes"] == 0
                and (events_after_run2 - events_after_run1) == 0
                and (versions_ts1_after_run2 - versions_ts1_after_run1) == 0
                and (versions_ts2_after_run2 - versions_ts2_after_run1) == 0
            ),
        }


def generate_dry_run_report(*, run_live_rehearsal: bool = False) -> dict[str, Any]:
    reg = get_identity_reconciliation_registry()
    baseline_path = ROOT / "docs" / "production_baseline.json"
    baseline_sha = _sha256_file(baseline_path)

    return {
        "report_type": "TELANGANA_IDENTITY_RECONCILIATION_DRY_RUN",
        "task": "TASK 1.20B-A (C-3)",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "production_storage_mutated": False,
        "frozen_baseline_verification": {
            "file": "docs/production_baseline.json",
            "expected_sha256": FROZEN_BASELINE_SHA256,
            "actual_sha256": baseline_sha,
            "exact_match": baseline_sha == FROZEN_BASELINE_SHA256,
        },
        "affected_records_and_mappings": {
            "historical_errata": reg.get_all_errata(),
            "collision_safe_allocations": reg.get_all_allocations(),
        },
        "historical_references": scan_historical_references(),
        "bill_versions_forensic_analysis": {
            "telangana-vs-bill-1-2026": inspect_version_files("telangana-vs-bill-1-2026"),
            "telangana-vs-bill-2-2026": inspect_version_files("telangana-vs-bill-2-2026"),
        },
        "isolated_rehearsal": run_isolated_rehearsal(use_live_telangana=run_live_rehearsal),
        "rollback_procedure": [
            "1. Because frozen baseline files (`docs/production_baseline.json`, `data/state_bills/`, `data/local_dev.sqlite`) are NEVER mutated by the reconciliation layer, no baseline data restoration is required.",
            "2. Before executing any future approved persistent live-knowledge sync, snapshot `storage/live_knowledge/` and `storage/monitoring/` to a timestamped backup archive (e.g. `backups/pre_sync_<YYYYMMDDTHHMMSSZ>/`).",
            "3. To roll back any future live sync: restore the backed-up `storage/live_knowledge/` and `storage/monitoring/` directories, remove `storage/monitoring/baseline_overlays/telangana-vs-bill-*.json`, and revert `config/identity_reconciliation.json` via git.",
            "4. Verify post-rollback SHA-256 of `docs/production_baseline.json` equals `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` and State stock predictions remain 0.",
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run read-only Telangana identity reconciliation dry-run and isolated rehearsal."
    )
    parser.add_argument(
        "--live-rehearsal",
        action="store_true",
        help="Fetch live Telangana billsActs over strict TLS for the isolated temp rehearsal.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Optional path to write the JSON dry-run report.",
    )
    args = parser.parse_args()

    report = generate_dry_run_report(run_live_rehearsal=args.live_rehearsal)
    text = json.dumps(report, indent=2)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(text + "\n", encoding="utf-8")
        print(f"Wrote dry-run report to {args.output}")
    else:
        print(text)


if __name__ == "__main__":
    main()
