"""
services/monitoring/change_detector.py
=======================================
Deterministic legislative change detector.

Compares a "previous" bill record against a "current" bill record field-by-field
and produces typed ChangeEvent objects for every meaningful difference.

Design principles:
- Deterministic: same inputs always produce same events
- No fabrication: missing fields are recorded as UNAVAILABLE, not guessed
- PDF-aware: document changes classified separately from bill metadata changes
- SHA-256 based: PDF content hashes compared, not just URL changes

Fields compared:
  title, bill_number, status, introduction_date, passage_date, assent_date,
  house, legislature, sponsor, summary, source_url, pdf_url, pdf_sha256

Task 8.11 — Live Legislative Monitoring & Automatic Update Scheduler.
"""

from __future__ import annotations

import hashlib
from typing import Any, Optional

from config.logging_config import get_logger
from schemas.monitoring import ChangeEvent, ChangeEventType

logger = get_logger(__name__)

# Fields that classify as STATUS_CHANGED
_STATUS_FIELDS = {"status"}

# Fields that classify as DATE_CHANGED
_DATE_FIELDS = {
    "introduction_date",
    "publication_date",
    "passage_date",
    "assent_date",
    "gazette_date",
    "effective_date",
}

# Fields that classify as DOCUMENT_CHANGED
_DOCUMENT_FIELDS = {"pdf_url", "pdf_sha256", "document_url"}

# Fields that classify as SOURCE_CHANGED
_SOURCE_FIELDS = {"source_url"}

# All remaining metadata fields → METADATA_CHANGED
_METADATA_FIELDS = {
    "title",
    "bill_number",
    "house",
    "legislature",
    "sponsor",
    "department",
    "summary",
    "year",
}


def compute_sha256(content: bytes) -> str:
    """Compute SHA-256 hex digest for PDF content bytes."""
    return hashlib.sha256(content).hexdigest()


class LegislativeChangeDetector:
    """
    Deterministic change detector for legislative bill records.

    Compares two bill dictionaries (previous vs. current) and returns
    a list of typed ChangeEvent objects for every detected difference.

    Usage:
        detector = LegislativeChangeDetector()
        events = detector.detect(
            bill_id="finance-bill-2024",
            previous=old_bill_dict,
            current=new_bill_dict,
            source_id="central_lok_sabha",
        )
    """

    def detect(
        self,
        bill_id: str,
        previous: dict[str, Any],
        current: dict[str, Any],
        source_id: str = "",
        bill_title: str = "",
        jurisdiction: str = "central",
        state: Optional[str] = None,
        source_reference: Optional[str] = None,
    ) -> list[ChangeEvent]:
        """
        Compare previous and current bill records.

        Returns
        -------
        list[ChangeEvent]
            One event per changed field. Empty list means NO_CHANGE.
        """
        events: list[ChangeEvent] = []

        # Compare only substantive fields actually supplied by the current snapshot.
        # Absent keys in a lightweight portal listing must never erase or trigger
        # false-positive diffs against verified baseline/enriched fields.
        _IGNORED_FIELDS = {
            "_id",
            "bill_id",
            "record_id",
            "canonical_bill_id",
            "created_at",
            "updated_at",
            "ingested_at",
            "run_id",
            "discovered_at",
            "verified_at",
            "last_updated_at",
            "discovered_by_source_id",
            "authority_name",
            "source_category",
            "analytical_model_status",
            "duplicate_discoveries",
            "identity_matched",
            "document_retrieval_failures",
            "recognition_status",
            "recognition_confidence",
            "recognition_reason",
            "event_category",
            "live_status",
            "language",
            "source_id",
            "source",
            "source_name",
            "url",
            "remarks",
            "session",
            "serial_no",
            "raw_source_data",
            "extra_metadata",
            "scraped_at",
            "raw_text",
            "source_type",
            "legislature",
            "jurisdiction",
            "state",
            "short_title",
            "tags",
            "tls_verified",
            "tls_degraded",
            "tls_verification_failed",
            "official_source_id",
            "document_type",
            "historical_bill_id",
            "aliases",
            "disavowed_bill_numbers",
            "reconciliation_id",
            "reconciliation_reason",
            "reconciliation_source",
            "baseline_bill_number",
            "_updated_at",
            "_last_source_id",
        }
        all_fields = set(current.keys()) - _IGNORED_FIELDS

        for field_name in sorted(all_fields):
            old_val = _normalize_value(previous.get(field_name))
            new_val = _normalize_value(current.get(field_name))

            if old_val == new_val:
                continue
            # Never overwrite verified existing metadata with empty/None extracted values
            if new_val is None and old_val is not None:
                continue
            # Canonical legislative stage comparison for status fields
            if field_name in _STATUS_FIELDS and isinstance(old_val, str) and isinstance(new_val, str):
                from services.monitoring.knowledge_classifier import normalize_legislative_status
                import re

                norm_old = re.sub(r"[^a-z0-9]+", "_", old_val.strip().lower()).strip("_")
                norm_new = re.sub(r"[^a-z0-9]+", "_", new_val.strip().lower()).strip("_")
                if norm_old == norm_new:
                    continue
                if normalize_legislative_status(old_val) == normalize_legislative_status(new_val):
                    continue
            # Punctuation/spacing-insensitive comparison for bill_number
            if field_name == "bill_number" and isinstance(old_val, str) and isinstance(new_val, str):
                import re

                if re.sub(r"[^a-z0-9]+", "", old_val.lower()) == re.sub(r"[^a-z0-9]+", "", new_val.lower()):
                    continue
            # Case-insensitive comparison for title & house to avoid spurious casing diffs
            if field_name in {"title", "house", "ministry"} and isinstance(old_val, str) and isinstance(new_val, str):
                if " ".join(old_val.lower().split()) == " ".join(new_val.lower().split()):
                    continue

            # Classify the event type
            if field_name in _STATUS_FIELDS:
                event_type = ChangeEventType.STATUS_CHANGED
            elif field_name in _DATE_FIELDS:
                event_type = ChangeEventType.DATE_CHANGED
            elif field_name in _DOCUMENT_FIELDS:
                event_type = ChangeEventType.DOCUMENT_CHANGED
            elif field_name in _SOURCE_FIELDS:
                event_type = ChangeEventType.SOURCE_CHANGED
            else:
                event_type = ChangeEventType.METADATA_CHANGED

            events.append(
                ChangeEvent(
                    bill_id=bill_id,
                    bill_title=bill_title or previous.get("title", current.get("title", "")),
                    jurisdiction=jurisdiction,
                    state=state,
                    source_id=source_id,
                    event_type=event_type,
                    field_name=field_name,
                    old_value=old_val,
                    new_value=new_val,
                    source_reference=source_reference,
                )
            )

        if events:
            logger.debug(
                "Bill %r: %d field change(s) detected (%s)",
                bill_id,
                len(events),
                ", ".join(e.field_name or "" for e in events),
            )
        return events

    def detect_new_bill(
        self,
        bill_id: str,
        current: dict[str, Any],
        source_id: str = "",
        jurisdiction: str = "central",
        state: Optional[str] = None,
        source_reference: Optional[str] = None,
    ) -> ChangeEvent:
        """Create a NEW_BILL event carrying structured source metadata."""
        payload = dict(current) if isinstance(current, dict) else {"title": str(current or "")}
        if source_reference and not payload.get("source_url"):
            payload["source_url"] = source_reference
        return ChangeEvent(
            bill_id=bill_id,
            bill_title=payload.get("title", ""),
            jurisdiction=jurisdiction,
            state=state,
            source_id=source_id,
            event_type=ChangeEventType.NEW_BILL,
            field_name=None,
            old_value=None,
            new_value=payload,
            source_reference=source_reference or payload.get("source_url"),
        )

    def detect_pdf_change(
        self,
        bill_id: str,
        old_sha256: Optional[str],
        new_sha256: Optional[str],
        source_id: str = "",
        jurisdiction: str = "central",
        state: Optional[str] = None,
        old_url: Optional[str] = None,
        new_url: Optional[str] = None,
    ) -> Optional[ChangeEvent]:
        """
        Explicitly compare PDF SHA-256 hashes.

        A PDF URL change without content change does NOT qualify as a document change.
        Only actual SHA-256 hash differences count.
        """
        if not old_sha256 and not new_sha256:
            return None
        if old_sha256 == new_sha256:
            return None

        return ChangeEvent(
            bill_id=bill_id,
            source_id=source_id,
            jurisdiction=jurisdiction,
            state=state,
            event_type=ChangeEventType.DOCUMENT_CHANGED,
            field_name="pdf_sha256",
            old_value=old_sha256,
            new_value=new_sha256,
            source_reference=old_url or new_url,
        )

    @staticmethod
    def build_known_record(bill: Any) -> dict[str, Any]:
        """
        Convert a stored bill object (Bill or dict) to a normalized comparison dict.
        """
        if hasattr(bill, "to_dict"):
            return bill.to_dict()
        if isinstance(bill, dict):
            return dict(bill)
        return {}


def _normalize_value(val: Any) -> Any:
    """Normalize a field value for comparison (strip strings, lower-case status)."""
    if val is None:
        return None
    if isinstance(val, str):
        v = val.strip()
        return v if v else None
    return val
