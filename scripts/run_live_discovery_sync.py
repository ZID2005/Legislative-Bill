"""
scripts/run_live_discovery_sync.py
==================================
Task 1.19.1 — Controlled, idempotent live legislative discovery synchronization.

Purges any leaked test fixtures from production storage/live_knowledge/ (when
--clean-test-fixtures is passed), runs MonitoringRunner(enable_live_fetch=True)
across all enabled Central and State official sources, and prints a verified
summary of discovered bills, quarantined items, and 5-tier operational health.

NEVER modifies docs/production_baseline.json or any frozen baseline data.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from services.monitoring.monitoring_runner import MonitoringRunner
from services.monitoring.source_registry import MonitoringSourceRegistry, classify_operational_health
from storage.live_knowledge_repository import LiveKnowledgeRepository

_KNOWN_TEST_FIXTURE_IDS = frozenset({
    "test-finance-bill-2026",
    "andhra-pradesh-vs-bill-5-2026",
    "test-central-bill",
    "andhra-pradesh-new-industrial-bill-2026",
})


def clean_leaked_test_fixtures(repo: LiveKnowledgeRepository) -> int:
    removed = 0
    for rec in repo.get_all():
        cid = (rec.canonical_bill_id or "").lower()
        title_l = (rec.title or "").lower()
        if cid in _KNOWN_TEST_FIXTURE_IDS or title_l in ("test bill", "the test finance bill, 2026", "the ap test health bill, 2026"):
            if repo.delete_record(rec.record_id):
                removed += 1
                print(f"[CLEANUP] Removed leaked test fixture: {rec.canonical_bill_id} ({rec.title})")
    return removed


def main() -> None:
    parser = argparse.ArgumentParser(description="Run live legislative discovery synchronization.")
    parser.add_argument(
        "--clean-test-fixtures",
        action="store_true",
        help="Remove leaked pytest fixture records before syncing.",
    )
    args = parser.parse_args()

    live_repo = LiveKnowledgeRepository(storage_dir=ROOT / "storage")
    if args.clean_test_fixtures:
        n_removed = clean_leaked_test_fixtures(live_repo)
        print(f"[CLEANUP] Total leaked test fixtures removed: {n_removed}")

    registry = MonitoringSourceRegistry()
    runner = MonitoringRunner(
        source_registry=registry,
        enable_live_fetch=True,
        max_retries=2,
        timeout_seconds=25,
    )
    summary = runner.run_once(trigger="live_sync_cli", live_fetch=True)

    print("\n=== LIVE SYNC RUN SUMMARY ===")
    print(json.dumps(summary, indent=2))

    print("\n=== LIVE KNOWLEDGE STATS ===")
    print(json.dumps(live_repo.get_stats(), indent=2))

    print("\n=== OPERATIONAL SOURCE HEALTH ===")
    registry.reload()
    for src in registry.get_all():
        op_status, op_detail = classify_operational_health(src)
        print(
            f"  [{op_status:10s}] {src.source_id:22s} | disc={src.documents_discovered:3d} "
            f"proc={src.documents_processed:3d} quar={src.documents_quarantined:2d} | {op_detail}"
        )


if __name__ == "__main__":
    main()
