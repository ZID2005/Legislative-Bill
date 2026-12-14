"""
storage/live_knowledge_repository.py
=====================================
Task 8.26 & Task 1.19.1 — Live Legislative Intelligence & Discovery Repository.

Thread-safe, JSON-backed storage layer for ``LiveKnowledgeRecord`` objects and
auditable quarantine records for uncertain/rejected documents.

FIREWALL RULE
=============
This repository calls ``record.assert_not_frozen_model()`` on every write.
No record with ``analytical_model_status = MODELLED`` may be persisted here
unless it was explicitly set through the approved analytical ingestion CLI.

DATA INTEGRITY GUARANTEES (Task 1.19.1)
=======================================
1. ``discovered_at`` is immutable once first ingested.
2. ``last_updated_at`` advances ONLY when a substantive field or document hash
   actually changes — never on an identical idempotent re-discovery.
3. Uncertain, malformed, or non-bill documents are stored in ``quarantine/``
   with full provenance and reason rather than silently discarded.
4. Listings are deterministically sorted by timestamp (never UUID filename).

Directory layout
----------------
storage/live_knowledge/
    records/           one JSON file per record_id
    quarantine/        one JSON file per quarantined document
    index.json         fast lookup: bill_number / canonical_bill_id -> record_id
    stats.json         aggregate counters recomputed accurately on mutation
"""

from __future__ import annotations

import json
import logging
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from schemas.monitoring import (
    AnalyticalModelStatus,
    LiveKnowledgeRecord,
    LiveStatus,
)

logger = logging.getLogger(__name__)

_RECORDS_SUBDIR = "records"
_QUARANTINE_SUBDIR = "quarantine"
_INDEX_FILE = "index.json"
_STATS_FILE = "stats.json"

# Substantive fields whose modification legitimately advances last_updated_at
_SUBSTANTIVE_DIFF_FIELDS = (
    "title",
    "short_title",
    "bill_number",
    "bill_status_text",
    "live_status",
    "introduction_date",
    "publication_date",
    "passage_date",
    "assent_date",
    "gazette_date",
    "effective_date",
    "house",
    "ministry",
    "year",
    "document_type",
    "policy_domain",
    "source_url",
    "document_url",
    "document_hash_sha256",
    "summary",
    "event_category",
)


class LiveKnowledgeRepository:
    """
    Thread-safe JSON-backed store for LiveKnowledgeRecord objects and quarantine audit trail.
    """

    def __init__(self, storage_dir: Path) -> None:
        self._root = Path(storage_dir) / "live_knowledge"
        self._records_dir = self._root / _RECORDS_SUBDIR
        self._quarantine_dir = self._root / _QUARANTINE_SUBDIR
        self._index_path = self._root / _INDEX_FILE
        self._stats_path = self._root / _STATS_FILE
        self._lock = threading.Lock()
        self._ensure_dirs()

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _ensure_dirs(self) -> None:
        self._root.mkdir(parents=True, exist_ok=True)
        self._records_dir.mkdir(parents=True, exist_ok=True)
        self._quarantine_dir.mkdir(parents=True, exist_ok=True)

    def _record_path(self, record_id: str) -> Path:
        return self._records_dir / f"{record_id}.json"

    def _quarantine_path(self, quarantine_id: str) -> Path:
        return self._quarantine_dir / f"{quarantine_id}.json"

    def _load_index(self) -> dict[str, Any]:
        if self._index_path.exists():
            try:
                return json.loads(self._index_path.read_text(encoding="utf-8"))
            except Exception:
                logger.warning("live_knowledge index corrupt; rebuilding")
        return {}

    def _save_index(self, index: dict[str, Any]) -> None:
        self._index_path.write_text(json.dumps(index, indent=2), encoding="utf-8")

    def _load_stats(self) -> dict[str, Any]:
        if self._stats_path.exists():
            try:
                return json.loads(self._stats_path.read_text(encoding="utf-8"))
            except Exception:
                pass
        return self._recompute_stats()

    def _save_stats(self, stats: dict[str, Any]) -> None:
        stats["last_write_at"] = datetime.now(timezone.utc).isoformat()
        self._stats_path.write_text(json.dumps(stats, indent=2), encoding="utf-8")

    def _recompute_stats(self, existing_hash_changes: Optional[int] = None) -> dict[str, Any]:
        """Recompute exact aggregate statistics directly from persisted files."""
        prev_hash_changes = existing_hash_changes
        if prev_hash_changes is None and self._stats_path.exists():
            try:
                prev_hash_changes = int(
                    json.loads(self._stats_path.read_text(encoding="utf-8")).get(
                        "document_hash_changes", 0
                    )
                )
            except Exception:
                prev_hash_changes = 0

        stats: dict[str, Any] = {
            "total_records": 0,
            "by_live_status": {},
            "by_analytical_model_status": {},
            "by_jurisdiction": {},
            "by_state": {},
            "document_hash_changes": prev_hash_changes or 0,
            "duplicate_discoveries": 0,
            "quarantined_records": len(list(self._quarantine_dir.glob("*.json"))),
            "last_write_at": datetime.now(timezone.utc).isoformat(),
        }
        for rec_path in self._records_dir.glob("*.json"):
            try:
                d = json.loads(rec_path.read_text(encoding="utf-8"))
            except Exception:
                continue
            stats["total_records"] += 1
            ls = d.get("live_status", "UNKNOWN")
            stats["by_live_status"][ls] = stats["by_live_status"].get(ls, 0) + 1
            ams = d.get("analytical_model_status", "KNOWLEDGE_ONLY")
            stats["by_analytical_model_status"][ams] = (
                stats["by_analytical_model_status"].get(ams, 0) + 1
            )
            j = d.get("jurisdiction", "unknown")
            stats["by_jurisdiction"][j] = stats["by_jurisdiction"].get(j, 0) + 1
            if d.get("state"):
                st = str(d["state"])
                stats["by_state"][st] = stats["by_state"].get(st, 0) + 1
            stats["duplicate_discoveries"] += int(d.get("duplicate_discoveries", 0) or 0)
        return stats

    def _update_index(self, index: dict[str, Any], record: LiveKnowledgeRecord) -> None:
        """Add/update all lookup keys for the record."""
        if "record_ids" not in index:
            index["record_ids"] = {}
        index["record_ids"][record.record_id] = record.record_id

        if record.bill_number:
            if "by_bill_number" not in index:
                index["by_bill_number"] = {}
            index["by_bill_number"][record.bill_number] = record.record_id
            # Also store jurisdiction/state-scoped bill number key to prevent cross-state collisions
            if "by_scoped_bill_number" not in index:
                index["by_scoped_bill_number"] = {}
            scope_key = f"{record.jurisdiction}|{record.state or ''}|{record.bill_number}".lower()
            index["by_scoped_bill_number"][scope_key] = record.record_id

        if record.canonical_bill_id:
            if "by_canonical_bill_id" not in index:
                index["by_canonical_bill_id"] = {}
            index["by_canonical_bill_id"][record.canonical_bill_id] = record.record_id

    def rebuild_index_and_stats(self) -> dict[str, Any]:
        """Rebuild index.json and stats.json from records on disk."""
        with self._lock:
            index: dict[str, Any] = {
                "record_ids": {},
                "by_bill_number": {},
                "by_scoped_bill_number": {},
                "by_canonical_bill_id": {},
            }
            for rec_path in self._records_dir.glob("*.json"):
                try:
                    rec = LiveKnowledgeRecord.from_dict(
                        json.loads(rec_path.read_text(encoding="utf-8"))
                    )
                    self._update_index(index, rec)
                except Exception:
                    continue
            self._save_index(index)
            stats = self._recompute_stats()
            self._save_stats(stats)
            return stats

    # ------------------------------------------------------------------
    # Write operations
    # ------------------------------------------------------------------

    def upsert(self, record: LiveKnowledgeRecord) -> LiveKnowledgeRecord:
        """
        Save or update a LiveKnowledgeRecord.

        Enforces the frozen-model firewall (no MODELLED via pipeline).
        If a record with the same record_id already exists:
        - Preserves original discovered_at timestamp.
        - Increments duplicate_discoveries and keeps last_updated_at UNCHANGED
          when substantive fields and document hash are identical.
        - Advances last_updated_at ONLY when a substantive field or hash changed.
        """
        record.assert_not_frozen_model()

        with self._lock:
            index = self._load_index()
            rec_path = self._record_path(record.record_id)
            hash_changed = False

            is_new = not rec_path.exists()
            if not is_new:
                try:
                    old_data = json.loads(rec_path.read_text(encoding="utf-8"))
                    # Always preserve original first-discovery timestamp
                    if old_data.get("discovered_at"):
                        record.discovered_at = old_data["discovered_at"]

                    old_hash = old_data.get("document_hash_sha256")
                    new_hash = record.document_hash_sha256
                    if old_hash and new_hash and old_hash != new_hash:
                        logger.info(
                            "Document hash changed for record %s: %s -> %s",
                            record.record_id,
                            old_hash[:12],
                            new_hash[:12],
                        )
                        hash_changed = True

                    new_dict = record.to_dict()
                    changed_fields = [
                        f for f in _SUBSTANTIVE_DIFF_FIELDS
                        if old_data.get(f) != new_dict.get(f)
                    ]

                    if not changed_fields:
                        # Idempotent duplicate re-discovery: preserve last_updated_at!
                        record.duplicate_discoveries = int(old_data.get("duplicate_discoveries", 0) or 0) + 1
                        if old_data.get("last_updated_at"):
                            record.last_updated_at = old_data["last_updated_at"]
                    else:
                        record.duplicate_discoveries = int(
                            old_data.get("duplicate_discoveries", record.duplicate_discoveries) or 0
                        )
                        record.last_updated_at = datetime.now(timezone.utc).isoformat()
                except Exception as exc:
                    logger.warning("Could not read existing record for diff: %s", exc)
                    record.last_updated_at = datetime.now(timezone.utc).isoformat()
            else:
                now_iso = datetime.now(timezone.utc).isoformat()
                if not record.discovered_at:
                    record.discovered_at = now_iso
                if not record.last_updated_at:
                    record.last_updated_at = record.discovered_at

            rec_path.write_text(json.dumps(record.to_dict(), indent=2), encoding="utf-8")

            self._update_index(index, record)
            self._save_index(index)

            prev_stats = self._load_stats() if self._stats_path.exists() else {}
            prev_hash_changes = int(prev_stats.get("document_hash_changes", 0) or 0)
            if hash_changed:
                prev_hash_changes += 1
            stats = self._recompute_stats(existing_hash_changes=prev_hash_changes)
            self._save_stats(stats)

            return record

    def delete_record(self, record_id: str) -> bool:
        """Delete a record by ID and refresh index and stats."""
        with self._lock:
            rec_path = self._record_path(record_id)
            if not rec_path.exists():
                return False
            rec_path.unlink()
        self.rebuild_index_and_stats()
        return True

    def mark_retrieval_failure(
        self,
        record_id: str,
        error: str,
    ) -> Optional[LiveKnowledgeRecord]:
        """Increment document_retrieval_failures for a record."""
        with self._lock:
            rec_path = self._record_path(record_id)
            if not rec_path.exists():
                return None
            try:
                data = json.loads(rec_path.read_text(encoding="utf-8"))
            except Exception as exc:
                logger.error("Failed to load record %s: %s", record_id, exc)
                return None
            data["document_retrieval_failures"] = data.get("document_retrieval_failures", 0) + 1
            data["document_retrieval_last_error"] = error
            data["last_updated_at"] = datetime.now(timezone.utc).isoformat()
            rec_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
            return LiveKnowledgeRecord.from_dict(data)

    def update_live_status(
        self,
        record_id: str,
        new_status: LiveStatus,
        verification_source_id: Optional[str] = None,
        verification_source_url: Optional[str] = None,
    ) -> Optional[LiveKnowledgeRecord]:
        """Transition a record to a new LiveStatus and refresh stats."""
        with self._lock:
            rec_path = self._record_path(record_id)
            if not rec_path.exists():
                return None
            try:
                data = json.loads(rec_path.read_text(encoding="utf-8"))
            except Exception as exc:
                logger.error("Failed to load record %s: %s", record_id, exc)
                return None
            if new_status == LiveStatus.VERIFIED:
                extra = data.get("extra") or {}
                if extra.get("tls_verified") is False or extra.get("tls_degraded") is True:
                    raise ValueError(
                        f"Cannot mark LiveKnowledgeRecord {record_id!r} as VERIFIED "
                        "because TLS verification failed or was degraded (Task 1.20B-A C-1)."
                    )
            data["live_status"] = new_status.value
            data["last_updated_at"] = datetime.now(timezone.utc).isoformat()
            if new_status == LiveStatus.VERIFIED:
                data["verified_at"] = datetime.now(timezone.utc).isoformat()
            if verification_source_id:
                data["verification_source_id"] = verification_source_id
            if verification_source_url:
                data["verification_source_url"] = verification_source_url
            rec_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
            stats = self._recompute_stats()
            self._save_stats(stats)
            return LiveKnowledgeRecord.from_dict(data)

    # ------------------------------------------------------------------
    # Quarantine / Review Audit Trail (Task 1.19.1)
    # ------------------------------------------------------------------

    def quarantine_record(
        self,
        raw_record: dict[str, Any],
        reason: str,
        recognition_status: str = "REJECTED",
        source_id: str = "",
        details: Optional[str] = None,
    ) -> dict[str, Any]:
        """
        Persist an uncertain, malformed, or non-bill document in quarantine/
        so no ingested document is silently discarded. Idempotent by title+source+reason.
        """
        with self._lock:
            title_key = str(raw_record.get("title") or raw_record.get("bill_title") or "").strip().lower()
            src_key = str(source_id or raw_record.get("source_id") or "").strip().lower()
            # Check for existing identical quarantine item to ensure idempotency
            for qp in self._quarantine_dir.glob("*.json"):
                try:
                    existing = json.loads(qp.read_text(encoding="utf-8"))
                    if (
                        str(existing.get("title") or "").strip().lower() == title_key
                        and str(existing.get("source_id") or "").strip().lower() == src_key
                        and existing.get("reason") == reason
                    ):
                        existing["occurrences"] = int(existing.get("occurrences", 1)) + 1
                        existing["last_seen_at"] = datetime.now(timezone.utc).isoformat()
                        qp.write_text(json.dumps(existing, indent=2), encoding="utf-8")
                        return existing
                except Exception:
                    continue

            now_iso = datetime.now(timezone.utc).isoformat()
            qid = str(uuid.uuid4())
            entry = {
                "quarantine_id": qid,
                "source_id": source_id or str(raw_record.get("source_id") or ""),
                "title": str(raw_record.get("title") or raw_record.get("bill_title") or "")[:300],
                "jurisdiction": raw_record.get("jurisdiction") or "unknown",
                "state": raw_record.get("state"),
                "source_url": raw_record.get("source_url") or raw_record.get("url"),
                "document_url": raw_record.get("pdf_url") or raw_record.get("document_url"),
                "recognition_status": recognition_status,
                "reason": reason,
                "details": details or "",
                "quarantined_at": now_iso,
                "last_seen_at": now_iso,
                "occurrences": 1,
                "review_status": "PENDING_REVIEW",
                "raw_snapshot": raw_record,
            }
            self._quarantine_path(qid).write_text(
                json.dumps(entry, indent=2, default=str), encoding="utf-8"
            )
            stats = self._recompute_stats()
            self._save_stats(stats)
            return entry

    def list_quarantined(self, limit: int = 100, offset: int = 0) -> tuple[list[dict[str, Any]], int]:
        """Return paginated quarantined documents sorted newest first."""
        items: list[dict[str, Any]] = []
        for qp in self._quarantine_dir.glob("*.json"):
            try:
                items.append(json.loads(qp.read_text(encoding="utf-8")))
            except Exception:
                continue
        items.sort(key=lambda d: str(d.get("quarantined_at") or ""), reverse=True)
        total = len(items)
        return items[offset : offset + limit], total

    def get_quarantine_count(self) -> int:
        return len(list(self._quarantine_dir.glob("*.json")))

    # ------------------------------------------------------------------
    # Read operations
    # ------------------------------------------------------------------

    def get(self, record_id: str) -> Optional[LiveKnowledgeRecord]:
        """Fetch a single record by record_id."""
        rec_path = self._record_path(record_id)
        if not rec_path.exists():
            return None
        try:
            data = json.loads(rec_path.read_text(encoding="utf-8"))
            return LiveKnowledgeRecord.from_dict(data)
        except Exception as exc:
            logger.error("Failed to load record %s: %s", record_id, exc)
            return None

    def get_by_bill_number(
        self,
        bill_number: str,
        jurisdiction: Optional[str] = None,
        state: Optional[str] = None,
    ) -> Optional[LiveKnowledgeRecord]:
        """Lookup by bill number using the index (scoped when jurisdiction/state provided)."""
        index = self._load_index()
        if jurisdiction:
            scope_key = f"{jurisdiction}|{state or ''}|{bill_number}".lower()
            record_id = index.get("by_scoped_bill_number", {}).get(scope_key)
            if record_id:
                return self.get(record_id)
            return None
        record_id = index.get("by_bill_number", {}).get(bill_number)
        if record_id:
            return self.get(record_id)
        return None

    def get_by_canonical_bill_id(self, canonical_bill_id: str) -> Optional[LiveKnowledgeRecord]:
        """Lookup by canonical bill_id using the index."""
        index = self._load_index()
        record_id = index.get("by_canonical_bill_id", {}).get(canonical_bill_id)
        if record_id:
            return self.get(record_id)
        return None

    def get_all(self) -> list[LiveKnowledgeRecord]:
        """Return all persisted live knowledge records sorted by discovered_at desc."""
        records: list[LiveKnowledgeRecord] = []
        for rec_path in self._records_dir.glob("*.json"):
            try:
                data = json.loads(rec_path.read_text(encoding="utf-8"))
                records.append(LiveKnowledgeRecord.from_dict(data))
            except Exception:
                continue
        records.sort(key=lambda r: (r.discovered_at or "", r.last_updated_at or ""), reverse=True)
        return records

    def list_records(
        self,
        limit: int = 50,
        offset: int = 0,
        live_status: Optional[str] = None,
        analytical_model_status: Optional[str] = None,
        jurisdiction: Optional[str] = None,
        state: Optional[str] = None,
        status: Optional[str] = None,
        event_category: Optional[str] = None,
        ministry: Optional[str] = None,
        search: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        sort_by: str = "discovered_at",
        sort_order: str = "desc",
    ) -> tuple[list[LiveKnowledgeRecord], int]:
        """
        Paginated, filtered, and deterministically sorted listing.
        Returns (records, total_matching).
        """
        records: list[LiveKnowledgeRecord] = []
        q = search.strip().lower() if search else None
        j_target = jurisdiction.strip().lower() if jurisdiction and jurisdiction.lower() != "all" else None
        st_target = state.strip().lower() if state and state.lower() != "all" else None
        stat_target = status.strip().lower() if status and status.lower() != "all" else None
        ev_target = event_category.strip().upper() if event_category and event_category.lower() != "all" else None
        min_target = ministry.strip().lower() if ministry and ministry.lower() != "all" else None

        for rec_path in self._records_dir.glob("*.json"):
            try:
                data = json.loads(rec_path.read_text(encoding="utf-8"))
            except Exception:
                continue

            if live_status and data.get("live_status") != live_status:
                continue
            if analytical_model_status and data.get("analytical_model_status") != analytical_model_status:
                continue
            if j_target and str(data.get("jurisdiction") or "").lower() != j_target:
                continue
            if st_target and str(data.get("state") or "").lower() != st_target:
                continue
            if stat_target and str(data.get("bill_status_text") or data.get("live_status") or "").lower() != stat_target:
                continue
            if ev_target and str(data.get("event_category") or "").upper() != ev_target:
                continue
            if min_target and min_target not in str(data.get("ministry") or "").lower():
                continue

            # Date range filter applies against primary event date (introduction / publication / discovered)
            if date_from or date_to:
                ref_date = (
                    data.get("introduction_date")
                    or data.get("publication_date")
                    or (str(data.get("discovered_at") or "")[:10])
                )
                ref_ymd = str(ref_date or "")[:10]
                if date_from and (not ref_ymd or ref_ymd < date_from[:10]):
                    continue
                if date_to and (not ref_ymd or ref_ymd > date_to[:10]):
                    continue

            if q:
                haystack = " ".join(
                    str(v or "")
                    for v in (
                        data.get("title"),
                        data.get("short_title"),
                        data.get("bill_number"),
                        data.get("canonical_bill_id"),
                        data.get("ministry"),
                        data.get("state"),
                        data.get("authority_name"),
                        data.get("policy_domain"),
                        data.get("summary"),
                    )
                ).lower()
                if q not in haystack:
                    continue

            records.append(LiveKnowledgeRecord.from_dict(data))

        reverse = sort_order.lower() != "asc"

        def _sort_key(r: LiveKnowledgeRecord) -> tuple[int, str, str]:
            if sort_by == "last_updated_at":
                primary = r.last_updated_at or ""
            elif sort_by == "introduction_date":
                primary = r.introduction_date or r.publication_date or ""
            elif sort_by == "title":
                return (1, (r.title or "").lower(), r.record_id)
            else:
                # Default: newest discovered, tie-breaking by most recent legislative date
                primary = r.discovered_at or ""
            has_val = 1 if primary else 0
            secondary = r.introduction_date or r.publication_date or r.discovered_at or ""
            return (has_val, primary, secondary)

        # Keep records with missing sort dates at the end regardless of asc/desc
        with_val = [r for r in records if _sort_key(r)[0] == 1]
        without_val = [r for r in records if _sort_key(r)[0] == 0]
        with_val.sort(key=lambda r: (_sort_key(r)[1], _sort_key(r)[2]), reverse=reverse)
        without_val.sort(key=lambda r: r.discovered_at or "", reverse=True)
        ordered = with_val + without_val

        total = len(ordered)
        return ordered[offset : offset + limit], total

    def get_stats(self) -> dict[str, Any]:
        """Return aggregate statistics for the monitoring API."""
        return self._recompute_stats()

    def get_record_count(self) -> int:
        return len(list(self._records_dir.glob("*.json")))
