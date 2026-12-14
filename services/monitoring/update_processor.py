"""
services/monitoring/update_processor.py
=========================================
Legislative Update Processor.

Handles new bill and changed bill processing after the change detector
has identified an event. Routes updates to LiveKnowledgeRepository and
MonitoringRepository without touching frozen production data.

CRITICAL PROTECTIONS:
1. Central new bills -> live knowledge/discovery ONLY (KNOWLEDGE_ONLY). NOT training/prediction.
2. State new bills -> live state knowledge ONLY (KNOWLEDGE_ONLY / NOT_ELIGIBLE; 0 predictions).
3. Historical predictions/backtesting/training data are NEVER modified.
4. Uncertain, unknown-jurisdiction, malformed, or non-bill documents are quarantined
   (auditable in storage/live_knowledge/quarantine/) — NEVER silently discarded.
5. Verified official fields are NEVER overwritten by empty/uncertain values.
6. Test-storage isolation: passing a temporary MonitoringRepository outside production
   storage automatically isolates LiveKnowledgeRepository so tests never pollute production.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from config.logging_config import get_logger
from config.settings import settings
from schemas.monitoring import (
    AnalyticalModelStatus,
    ChangeEvent,
    ChangeEventType,
    LiveKnowledgeRecord,
    LiveStatus,
    SourceCategory,
)
from services.monitoring.knowledge_classifier import LegislativeDocumentClassifier
from storage.live_knowledge_repository import LiveKnowledgeRepository
from storage.monitoring_repository import MonitoringRepository

logger = get_logger(__name__)

_PROD_STORAGE_ROOT = (Path(settings.PROJECT_ROOT) / "storage").resolve()


def _resolve_live_knowledge_repo(
    monitoring_repo: MonitoringRepository,
    explicit_repo: Optional[LiveKnowledgeRepository],
) -> LiveKnowledgeRepository:
    """
    Resolve LiveKnowledgeRepository safely.

    If a caller (e.g. pytest fixture) supplied a MonitoringRepository rooted outside
    the production `storage/` directory without specifying `live_knowledge_repo`,
    co-locate LiveKnowledgeRepository next to that custom monitoring root so tests
    NEVER leak fixture records into production `storage/live_knowledge/`.
    """
    if explicit_repo is not None:
        return explicit_repo
    m_root = getattr(monitoring_repo, "_root", None)
    if isinstance(m_root, Path):
        try:
            resolved = m_root.resolve()
            if _PROD_STORAGE_ROOT not in resolved.parents and resolved != _PROD_STORAGE_ROOT:
                return LiveKnowledgeRepository(storage_dir=resolved.parent)
        except Exception:
            pass
    default_storage = Path(getattr(settings, "storage_path", _PROD_STORAGE_ROOT))
    return LiveKnowledgeRepository(storage_dir=default_storage)


def _derive_event_category(
    introduction_date: Optional[str],
    gazette_date: Optional[str],
    live_status: str,
    status_changed: bool = False,
) -> str:
    """Classify the editorial discovery event category strictly from observed evidence."""
    if gazette_date:
        return "GAZETTE_NOTIFIED"
    if status_changed:
        return "STATUS_CHANGED"
    if live_status == LiveStatus.UPDATED.value:
        return "RECENTLY_UPDATED"
    if introduction_date:
        return "NEWLY_INTRODUCED"
    return "NEWLY_DISCOVERED"


class UpdateProcessor:
    """
    Processes legislative change events and applies safe, targeted updates
    with Knowledge-Layer classification and quarantine auditability.
    """

    def __init__(
        self,
        monitoring_repo: Optional[MonitoringRepository] = None,
        live_knowledge_repo: Optional[LiveKnowledgeRepository] = None,
        classifier: Optional[LegislativeDocumentClassifier] = None,
    ) -> None:
        self._monitoring_repo = monitoring_repo or MonitoringRepository()
        self._live_knowledge_repo = _resolve_live_knowledge_repo(
            self._monitoring_repo, live_knowledge_repo
        )
        self._classifier = classifier or LegislativeDocumentClassifier()

    def process(self, event: ChangeEvent) -> dict[str, Any]:
        """Process a single change event and return a structured result dict."""
        result: dict[str, Any] = {
            "event_id": event.event_id,
            "event_type": event.event_type.value
            if isinstance(event.event_type, ChangeEventType)
            else str(event.event_type),
            "bill_id": event.bill_id,
            "jurisdiction": event.jurisdiction,
            "state": event.state,
            "processed": False,
            "quarantined": False,
            "actions": [],
            "errors": [],
        }

        try:
            if event.event_type == ChangeEventType.NEW_BILL:
                result = self._process_new_bill(event, result)
            elif event.event_type in (
                ChangeEventType.STATUS_CHANGED,
                ChangeEventType.DATE_CHANGED,
                ChangeEventType.METADATA_CHANGED,
                ChangeEventType.SOURCE_CHANGED,
            ):
                result = self._process_field_change(event, result)
            elif event.event_type == ChangeEventType.DOCUMENT_CHANGED:
                result = self._process_document_change(event, result)
            elif event.event_type == ChangeEventType.ERROR:
                result["errors"].append(event.error_message or "Unknown error")
                logger.error(
                    "Error event for source %s: %s",
                    event.source_id,
                    event.error_message,
                )
            else:
                logger.debug("No-change event for bill %r — nothing to process", event.bill_id)

            self._monitoring_repo.save_event(event)

        except Exception as e:
            logger.error(
                "UpdateProcessor failed for event %s (%s): %s",
                event.event_id,
                event.event_type,
                e,
            )
            result["errors"].append(str(e))

        return result

    def _process_new_bill(
        self, event: ChangeEvent, result: dict[str, Any]
    ) -> dict[str, Any]:
        """
        Handle NEW_BILL events through the Knowledge-Layer classifier & quarantine gate.

        NEVER creates predictions for Central or State jurisdictions.
        """
        new_val: dict[str, Any] = dict(event.new_value) if isinstance(event.new_value, dict) else {}
        if not new_val and isinstance(event.new_value, str) and event.new_value.strip():
            new_val["title"] = event.new_value.strip()

        candidate = {
            **new_val,
            "bill_id": event.bill_id or new_val.get("bill_id"),
            "title": new_val.get("title") or event.bill_title or "",
            "jurisdiction": new_val.get("jurisdiction") or event.jurisdiction,
            "state": new_val.get("state") or event.state,
            "source_url": new_val.get("source_url") or new_val.get("url") or event.source_reference,
            "source_id": event.source_id,
        }

        # C-1 Strict TLS Verification Gate: failed TLS verification can NEVER produce VERIFIED records
        if bool(new_val.get("tls_verification_failed")):
            q_entry = self._live_knowledge_repo.quarantine_record(
                raw_record=candidate,
                reason="TLS_VERIFICATION_FAILED",
                recognition_status="REJECTED",
                source_id=event.source_id,
                details="Refused to ingest or mark VERIFIED because strict TLS certificate verification failed.",
            )
            result["processed"] = True
            result["quarantined"] = True
            result["quarantine_id"] = q_entry.get("quarantine_id")
            result["quarantine_reason"] = "TLS_VERIFICATION_FAILED"
            result["actions"] = ["document_quarantined_tls_failed"]
            return result

        classification = self._classifier.classify(candidate)

        # Quarantine gate: never silently discard uncertain/rejected documents
        if classification.should_quarantine:
            q_entry = self._live_knowledge_repo.quarantine_record(
                raw_record=candidate,
                reason=classification.quarantine_reason or "KNOWLEDGE_LAYER_REJECTED",
                recognition_status=classification.recognition_status,
                source_id=event.source_id,
                details=classification.reason,
            )
            result["processed"] = True
            result["quarantined"] = True
            result["quarantine_id"] = q_entry.get("quarantine_id")
            result["quarantine_reason"] = classification.quarantine_reason
            result["actions"] = ["document_quarantined_for_review"]
            logger.info(
                "[1.19.1] Quarantined candidate %r (reason=%s, status=%s)",
                candidate.get("title"),
                classification.quarantine_reason,
                classification.recognition_status,
            )
            return result

        logger.info("Processing NEW_BILL: %r [%s]", event.bill_id, classification.jurisdiction)

        self._monitoring_repo.save_bill_version(
            bill_id=event.bill_id,
            version_data={
                "version": "initial",
                "captured_at": datetime.now(timezone.utc).isoformat(),
                "source_id": event.source_id,
                "event_type": "NEW_BILL",
                "title": classification.clean_title,
                "jurisdiction": classification.jurisdiction,
                "state": classification.state,
                "new_value": classification.clean_title,
            },
        )

        actions = ["bill_version_created", "knowledge_record_classified"]
        if classification.jurisdiction == "central":
            actions.extend(["central_knowledge_extraction_queued", "discovery_update_queued"])
        else:
            actions.extend(["state_knowledge_extraction_queued", "state_discovery_update_queued"])

        live_record = self._create_or_update_live_knowledge_record(event, new_val, classification)
        if live_record:
            actions.append("live_knowledge_record_created")

        result["processed"] = True
        result["actions"] = actions
        return result

    def _process_field_change(
        self, event: ChangeEvent, result: dict[str, Any]
    ) -> dict[str, Any]:
        """Handle field-level changes (status, date, metadata, source) cleanly."""
        logger.info(
            "Processing %s for bill %r: field=%r %r -> %r",
            event.event_type,
            event.bill_id,
            event.field_name,
            event.old_value,
            event.new_value,
        )

        self._monitoring_repo.save_bill_version(
            bill_id=event.bill_id,
            version_data={
                "version": f"change_{event.event_id}",
                "captured_at": event.detected_at,
                "source_id": event.source_id,
                "event_type": event.event_type.value
                if isinstance(event.event_type, ChangeEventType)
                else str(event.event_type),
                "field_name": event.field_name,
                "old_value": event.old_value,
                "new_value": event.new_value,
                "jurisdiction": event.jurisdiction,
                "state": event.state,
            },
        )

        self._update_live_knowledge_field(event)

        actions = [f"field_updated:{event.field_name}", "version_record_created"]
        if event.event_type == ChangeEventType.STATUS_CHANGED:
            actions.append("lifecycle_status_refreshed")
        elif event.event_type == ChangeEventType.DATE_CHANGED:
            actions.append("date_field_refreshed")

        result["processed"] = True
        result["actions"] = actions
        return result

    def _process_document_change(
        self, event: ChangeEvent, result: dict[str, Any]
    ) -> dict[str, Any]:
        """Handle DOCUMENT_CHANGED events (PDF content SHA-256 change)."""
        logger.info(
            "Processing DOCUMENT_CHANGED for bill %r: %r -> %r",
            event.bill_id,
            event.old_value,
            event.new_value,
        )

        self._monitoring_repo.save_bill_version(
            bill_id=event.bill_id,
            version_data={
                "version": f"doc_change_{event.event_id}",
                "captured_at": event.detected_at,
                "source_id": event.source_id,
                "event_type": "DOCUMENT_CHANGED",
                "field_name": event.field_name,
                "old_sha256": event.old_value,
                "new_sha256": event.new_value,
                "jurisdiction": event.jurisdiction,
                "state": event.state,
            },
        )

        self._update_live_knowledge_document_hash(event)

        result["processed"] = True
        result["actions"] = [
            "document_version_created",
            "text_extraction_queued",
            "knowledge_refresh_queued",
        ]
        return result

    def process_batch(self, events: list[ChangeEvent]) -> list[dict[str, Any]]:
        """Process a list of change events and return results."""
        return [self.process(event) for event in events]

    # ------------------------------------------------------------------
    # LiveKnowledgeRecord persistence with strict firewall & provenance
    # ------------------------------------------------------------------

    def _create_or_update_live_knowledge_record(
        self,
        event: ChangeEvent,
        new_val: dict[str, Any],
        classification: Any,
    ) -> Optional[LiveKnowledgeRecord]:
        try:
            canonical_id = event.bill_id or None
            bill_num = classification.bill_number or new_val.get("bill_number") or new_val.get("number")

            existing = None
            if canonical_id:
                existing = self._live_knowledge_repo.get_by_canonical_bill_id(canonical_id)
            if not existing and bill_num:
                cand_existing = self._live_knowledge_repo.get_by_bill_number(
                    bill_num,
                    jurisdiction=classification.jurisdiction,
                    state=classification.state,
                )
                if cand_existing:
                    from services.monitoring.bill_identity import titles_substantively_contradict
                    if not titles_substantively_contradict(cand_existing.title, classification.clean_title):
                        existing = cand_existing

            source_url = new_val.get("source_url") or new_val.get("url") or event.source_reference
            doc_url = new_val.get("pdf_url") or new_val.get("document_url")
            intro_date = new_val.get("introduction_date")
            pub_date = new_val.get("publication_date")
            passage_date = new_val.get("passage_date")
            assent_date = new_val.get("assent_date")
            gazette_date = new_val.get("gazette_date")
            effective_date = new_val.get("effective_date")
            authority_name = new_val.get("authority_name") or (
                "Parliament of India"
                if classification.jurisdiction == "central"
                else f"{classification.state} Legislative Assembly"
            )

            if existing:
                # Never overwrite existing verified values with empty/None values
                if classification.clean_title and not existing.title:
                    existing.title = classification.clean_title
                if bill_num and not existing.bill_number:
                    existing.bill_number = bill_num
                if source_url and not existing.source_url:
                    existing.source_url = source_url
                if doc_url and not existing.document_url:
                    existing.document_url = doc_url
                if intro_date and not existing.introduction_date:
                    existing.introduction_date = intro_date
                if pub_date and not existing.publication_date:
                    existing.publication_date = pub_date
                if passage_date and not existing.passage_date:
                    existing.passage_date = passage_date
                if assent_date and not existing.assent_date:
                    existing.assent_date = assent_date
                if gazette_date and not existing.gazette_date:
                    existing.gazette_date = gazette_date
                if effective_date and not existing.effective_date:
                    existing.effective_date = effective_date
                if new_val.get("ministry") and not existing.ministry:
                    existing.ministry = new_val.get("ministry")
                if new_val.get("house") and not existing.house:
                    existing.house = new_val.get("house")
                if new_val.get("summary") and not existing.summary:
                    existing.summary = new_val.get("summary")
                if classification.policy_domain and not existing.policy_domain:
                    existing.policy_domain = classification.policy_domain
                if classification.year and not existing.year:
                    existing.year = classification.year
                if classification.legislative_status and existing.bill_status_text != classification.legislative_status:
                    # Only advance status if current status is richer than generic 'discovered'
                    if classification.legislative_status != "discovered":
                        existing.bill_status_text = classification.legislative_status
                existing.assert_not_frozen_model()
                return self._live_knowledge_repo.upsert(existing)

            if classification.jurisdiction == "central":
                cat = SourceCategory.PARLIAMENTARY.value
            else:
                cat = SourceCategory.STATE.value

            # Strict firewall: always KNOWLEDGE_ONLY for automated live discovery
            # (State bills never get predictions regardless; BillDossierService & API also enforce State firewall)
            analytical_status = AnalyticalModelStatus.KNOWLEDGE_ONLY.value

            # C-1 Strict TLS Verification Gate:
            # Never stamp VERIFIED or verified_at when TLS verification failed or was degraded!
            tls_ok = (
                new_val.get("tls_verified") is not False
                and not bool(new_val.get("tls_degraded"))
                and not bool(new_val.get("tls_verification_failed"))
            )
            is_verified = bool(source_url and tls_ok)
            initial_live_status = LiveStatus.VERIFIED.value if is_verified else LiveStatus.DISCOVERED.value

            event_cat = _derive_event_category(
                introduction_date=intro_date,
                gazette_date=gazette_date,
                live_status=initial_live_status,
            )

            tags = list(dict.fromkeys(list(new_val.get("tags") or []) + list(classification.sectors or [])))
            now_iso = datetime.now(timezone.utc).isoformat()

            extra_meta: dict[str, Any] = {}
            if new_val.get("act_number"):
                extra_meta["act_number"] = str(new_val["act_number"])
            if new_val.get("official_source_id"):
                extra_meta["official_source_id"] = str(new_val["official_source_id"])
            if "tls_verified" in new_val:
                extra_meta["tls_verified"] = bool(new_val["tls_verified"])
            if new_val.get("tls_degraded"):
                extra_meta["tls_degraded"] = True

            record = LiveKnowledgeRecord(
                canonical_bill_id=canonical_id,
                bill_number=bill_num,
                title=classification.clean_title,
                short_title=new_val.get("short_title"),
                jurisdiction=classification.jurisdiction,
                state=classification.state,
                live_status=initial_live_status,
                discovered_at=now_iso,
                verified_at=now_iso if is_verified else None,
                last_updated_at=now_iso,
                verification_source_id=event.source_id if is_verified else None,
                verification_source_url=source_url if is_verified else None,
                analytical_model_status=analytical_status,
                discovered_by_source_id=event.source_id,
                discovered_by_run_id=None,
                source_url=source_url,
                source_category=cat,
                authority_name=authority_name,
                document_url=doc_url,
                introduction_date=intro_date,
                publication_date=pub_date,
                passage_date=passage_date,
                assent_date=assent_date,
                gazette_date=gazette_date,
                effective_date=effective_date,
                bill_status_text=classification.legislative_status,
                house=new_val.get("house"),
                ministry=new_val.get("ministry"),
                year=classification.year,
                document_type=classification.document_type,
                policy_domain=classification.policy_domain,
                language=classification.language,
                recognition_status=classification.recognition_status,
                recognition_confidence=classification.confidence,
                recognition_reason=classification.reason,
                event_category=event_cat,
                summary=new_val.get("summary"),
                tags=tags,
                extra=extra_meta,
            )

            record.assert_not_frozen_model()
            return self._live_knowledge_repo.upsert(record)

        except Exception as exc:
            logger.error("[1.19.1] Failed to persist LiveKnowledgeRecord: %s", exc)
            return None

    def _update_live_knowledge_document_hash(self, event: ChangeEvent) -> None:
        try:
            existing = self._live_knowledge_repo.get_by_canonical_bill_id(event.bill_id)
            if existing:
                if (event.field_name or "").lower() in ("pdf_url", "document_url"):
                    if isinstance(event.new_value, str) and event.new_value.strip():
                        existing.document_url = event.new_value.strip()
                else:
                    existing.document_hash_sha256 = (
                        event.new_value if isinstance(event.new_value, str) else None
                    )
                    existing.document_retrieved_at = datetime.now(timezone.utc).isoformat()
                existing.live_status = LiveStatus.UPDATED.value
                existing.event_category = "RECENTLY_UPDATED"
                existing.assert_not_frozen_model()
                self._live_knowledge_repo.upsert(existing)
            elif hasattr(self._monitoring_repo, "update_baseline_overlay"):
                # Frozen baseline bill: persist observed live overlay without mutating frozen files
                self._monitoring_repo.update_baseline_overlay(
                    event.bill_id,
                    event.field_name,
                    event.new_value,
                    source_id=event.source_id,
                )
        except Exception as exc:
            logger.error("[1.19.1] Failed to update document hash: %s", exc)

    def _update_live_knowledge_field(self, event: ChangeEvent) -> None:
        try:
            existing = self._live_knowledge_repo.get_by_canonical_bill_id(event.bill_id)
            if not existing:
                # Frozen baseline bill: persist observed live overlay in monitoring_repo
                # so subsequent identical syncs produce zero phantom diffs (Task 1.20B-A C-3).
                if hasattr(self._monitoring_repo, "update_baseline_overlay"):
                    self._monitoring_repo.update_baseline_overlay(
                        event.bill_id,
                        event.field_name,
                        event.new_value,
                        source_id=event.source_id,
                    )
                return

            field = (event.field_name or "").lower()
            val = event.new_value
            if val is None or (isinstance(val, str) and not val.strip()):
                # Never overwrite a verified official field with empty/None
                return

            status_changed = False
            if field in ("title", "bill_title"):
                existing.title = str(val)
            elif field in ("status", "bill_status_text") or event.event_type == ChangeEventType.STATUS_CHANGED:
                existing.bill_status_text = str(val)
                status_changed = True
            elif field in ("document_url", "pdf_url"):
                existing.document_url = str(val)
            elif field in ("source_url", "url") or event.event_type == ChangeEventType.SOURCE_CHANGED:
                existing.source_url = str(val)
            elif field == "summary":
                existing.summary = str(val)
            elif field == "introduction_date":
                existing.introduction_date = str(val)
            elif field == "publication_date":
                existing.publication_date = str(val)
            elif field == "passage_date":
                existing.passage_date = str(val)
            elif field == "assent_date":
                existing.assent_date = str(val)
            elif field == "gazette_date":
                existing.gazette_date = str(val)
            elif field == "effective_date":
                existing.effective_date = str(val)
            elif field == "ministry":
                existing.ministry = str(val)
            elif field == "bill_number":
                existing.bill_number = str(val)
            elif field in ("house", "chamber"):
                existing.house = str(val)
            elif field == "year":
                try:
                    existing.year = int(val)
                except (ValueError, TypeError):
                    pass
            elif field == "document_type":
                existing.document_type = str(val)
            elif field in ("act_number", "official_source_id"):
                if existing.extra is None:
                    existing.extra = {}
                existing.extra[field] = str(val)
            else:
                if existing.extra is None:
                    existing.extra = {}
                existing.extra[field] = val

            existing.live_status = LiveStatus.UPDATED.value
            existing.event_category = _derive_event_category(
                introduction_date=existing.introduction_date,
                gazette_date=existing.gazette_date,
                live_status=existing.live_status,
                status_changed=status_changed,
            )
            existing.assert_not_frozen_model()
            self._live_knowledge_repo.upsert(existing)
        except Exception as exc:
            logger.error("[1.19.1] Failed to update live knowledge field: %s", exc)
