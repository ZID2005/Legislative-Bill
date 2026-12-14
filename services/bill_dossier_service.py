"""
services/bill_dossier_service.py
================================
Task 8.27 — Legislative Intelligence Enrichment & Bill Dossier 2.0.

Core orchestration service that synthesizes:
- Bill Identity & Status (Central, State, and Live Knowledge)
- Chronological Evidence-Based Timeline (Phase 3)
- Structured 'What Changed?' View (Phase 4)
- Plain-Language Non-Expert Explanations (Phase 5)
- Multi-Persona Factual Stakeholder Perspectives (Phase 6)
- Macro Sector Directory & Industry Mappings (Phase 7)
- Corporate Intelligence Connections & Linkage Reasons (Phase 8)
- Model Status Firewall & Clear Epistemic Labelling (Phase 9)
- Document Viewer Metadata & SHA-256 Provenance (Phase 10)
- Grounded AI Explanations with Strict Separation (Phases 12 & 13)

Strict Invariants:
1. Zero stock predictions generated for State bills or live knowledge bills.
2. Fact, Interpretation, and Prediction remain strictly separated.
3. No buy/sell/hold investment recommendations or ranking of stakeholders.
4. Historical records preserved without overwrite.
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any, Optional

from config.logging_config import get_logger
from config.settings import settings
from schemas.bill_dossier import (
    BillChangeSummary,
    BillDocumentItem,
    DocumentChangeDetail,
    DossierContent,
    DossierIdentity,
    DossierImpactContext,
    DossierProvenance,
    DossierStatus,
    EnrichedBillDossier,
    ExposureType,
    LegislativeChangeDetail,
    LinkedCompanyExposureItem,
    ModelStatus,
    PlainLanguageExplanation,
    SectorExposureItem,
    StakeholderPersona,
    StakeholderPersonaView,
    TimelineEvent,
    TimelineStage,
)
from schemas.monitoring import LiveKnowledgeRecord
from schemas.unified_bill_record import UnifiedBillRecord
from services.company_intelligence_service import (
    CompanyIntelligenceService,
    _CENTRAL_QUANTITATIVE_ISINS,
)
from services.industry_intelligence_service import IndustryIntelligenceService
from services.monitoring.source_url_validator import SourceURLValidator
from services.unified_legislative_discovery import (
    _CENTRAL_NON_LEGISLATIVE_IDS,
    UnifiedLegislativeDiscoveryService,
)
from storage.knowledge_repository import KnowledgeRepository
from storage.live_knowledge_repository import LiveKnowledgeRepository
from storage.monitoring_repository import MonitoringRepository
from storage.state_knowledge_repository import StateKnowledgeRepository

logger = get_logger(__name__)

# Expected size of the frozen Central production set (docs/production_baseline.json).
_EXPECTED_CENTRAL_PRODUCTION_BILLS = 20


@lru_cache(maxsize=1)
def get_frozen_central_production_bill_ids() -> frozenset[str]:
    """
    Derive the frozen Central production bill IDs from the authoritative
    metadata store (``data/bills/metadata``) minus the auxiliary records.

    Fail-safe: if metadata is unavailable the set is empty, so no bill is
    ever over-claimed as MODELLED.
    """
    metadata_dir = Path(settings.BILLS_DIR) / "metadata"
    ids: set[str] = set()
    if metadata_dir.is_dir():
        for path in metadata_dir.glob("*.json"):
            try:
                bill_id = json.loads(path.read_text(encoding="utf-8")).get("bill_id") or path.stem
            except (OSError, ValueError):
                bill_id = path.stem
            ids.add(str(bill_id).strip())
    production = frozenset(ids - set(_CENTRAL_NON_LEGISLATIVE_IDS))
    if len(production) != _EXPECTED_CENTRAL_PRODUCTION_BILLS:
        logger.warning(
            "Frozen Central production set size mismatch | expected=%d actual=%d dir=%s",
            _EXPECTED_CENTRAL_PRODUCTION_BILLS,
            len(production),
            metadata_dir,
        )
    return production


class BillDossierService:
    """
    High-level intelligence orchestration service constructing Enriched Bill Dossiers.
    """

    def __init__(
        self,
        discovery_service: Optional[UnifiedLegislativeDiscoveryService] = None,
        company_intel_service: Optional[CompanyIntelligenceService] = None,
        industry_service: Optional[IndustryIntelligenceService] = None,
        live_knowledge_repo: Optional[LiveKnowledgeRepository] = None,
        monitoring_repo: Optional[MonitoringRepository] = None,
        central_knowledge_repo: Optional[KnowledgeRepository] = None,
        state_knowledge_repo: Optional[StateKnowledgeRepository] = None,
        url_validator: Optional[SourceURLValidator] = None,
    ) -> None:
        self.discovery_service = discovery_service or UnifiedLegislativeDiscoveryService()
        self.company_intel_service = company_intel_service or CompanyIntelligenceService()
        self.industry_service = industry_service or IndustryIntelligenceService()
        storage_path = Path(getattr(settings, "storage_path", "storage"))
        self.live_knowledge_repo = live_knowledge_repo or LiveKnowledgeRepository(storage_dir=storage_path)
        self.monitoring_repo = monitoring_repo or MonitoringRepository()
        self.central_knowledge_repo = central_knowledge_repo or KnowledgeRepository()
        self.state_knowledge_repo = state_knowledge_repo or StateKnowledgeRepository()
        self.url_validator = url_validator or SourceURLValidator()

    # ------------------------------------------------------------------
    # Bill Record Resolution
    # ------------------------------------------------------------------

    def resolve_bill(self, bill_id: str) -> Optional[UnifiedBillRecord]:
        """
        Resolve a bill by ID across Central, State, Live Knowledge stores, and
        the auditable historical identity reconciliation alias layer (C-3).
        """
        clean_id = bill_id.strip()

        # 1. Check Unified Discovery (Central + State catalog, including reconciled aliases)
        rec = self.discovery_service.get_bill_by_id(clean_id)
        if rec:
            try:
                from services.monitoring.identity_reconciliation import (
                    get_identity_reconciliation_registry,
                )

                err = get_identity_reconciliation_registry().get_erratum(rec.bill_id)
                if err:
                    prov = dict(rec.provenance or {})
                    prov["identity_reconciliation_id"] = str(err.get("reconciliation_id", ""))
                    prov["reconciled_canonical_bill_id"] = str(err.get("canonical_bill_id", ""))
                    prov["reconciled_official_bill_number"] = str(err.get("corrected_bill_number", ""))
                    prov["reconciliation_authoritative_source"] = str(err.get("authoritative_source", ""))
                    rec.provenance = prov
            except Exception:
                pass
            return rec

        # 2. Check Live Knowledge Base
        live_rec = (
            self.live_knowledge_repo.get(clean_id)
            or self.live_knowledge_repo.get_by_canonical_bill_id(clean_id)
            or self.live_knowledge_repo.get_by_bill_number(clean_id)
        )
        if live_rec:
            return self._live_record_to_unified(live_rec)

        return None

    @staticmethod
    def _clean_house_label(house: Optional[str], is_central: bool, state: Optional[str]) -> str:
        raw = (house or "").strip()
        low = raw.lower().replace("-", "_").replace(" ", "_")
        if low == "vidhan_sabha":
            return f"{state} Legislative Assembly (Vidhan Sabha)" if state else "Legislative Assembly (Vidhan Sabha)"
        if low == "vidhan_parishad":
            return f"{state} Legislative Council (Vidhan Parishad)" if state else "Legislative Council (Vidhan Parishad)"
        if raw:
            return raw
        return "Parliament" if is_central else (f"{state} Legislative Assembly" if state else "Legislative Assembly")

    @staticmethod
    def _clean_ministry_label(ministry: Optional[str]) -> Optional[str]:
        if not ministry:
            return None
        cleaned = ministry.strip()
        if cleaned.lower() == "medium small and medium enterprises (msme)":
            return "Micro, Small and Medium Enterprises (MSME)"
        return cleaned

    @staticmethod
    def _is_unclassified_domain(value: Optional[str]) -> bool:
        if not value:
            return True
        low = value.strip().lower()
        return low in {
            "",
            "other / unclassified",
            "other/unclassified",
            "unclassified",
            "unknown",
            "general",
            "general legislative",
        }

    @staticmethod
    def _format_instrument_label(doc_type: Optional[str], status: Optional[str], gazette_date: Optional[str]) -> str:
        dt = (doc_type or "").strip().upper()
        st = (status or "").strip().lower()
        if dt == "ORDINANCE" or st == "ordinance_in_force":
            return "Executive Ordinance"
        if dt == "CONSTITUTION_AMENDMENT_BILL":
            return "Constitutional Amendment Bill"
        if dt == "RULE":
            return "Subordinate Rule"
        if dt == "REGULATION":
            return "Regulation"
        if dt == "GAZETTE_NOTIFICATION":
            return "Gazette Notification"
        if dt == "ACT":
            return "Enacted Act"
        if st in ("notified", "enacted") or gazette_date:
            return "Enacted Amendment (Gazette Notified)" if dt == "AMENDMENT_BILL" else "Enacted Act (Gazette Notified)"
        if dt == "AMENDMENT_BILL":
            return "Amendment Bill"
        if dt == "BILL":
            return "Bill"
        return "Government Bill"

    def _live_record_to_unified(self, lr: LiveKnowledgeRecord) -> UnifiedBillRecord:
        """Convert a LiveKnowledgeRecord into UnifiedBillRecord with firewall intact."""
        is_central = lr.jurisdiction.lower() == "central"
        clean_house = self._clean_house_label(lr.house, is_central=is_central, state=lr.state)
        clean_ministry = self._clean_ministry_label(lr.ministry)
        raw_status = (lr.bill_status_text or "").strip().lower()
        if not raw_status:
            raw_status = "notified" if lr.gazette_date else ("assented" if lr.assent_date else ("passed" if lr.passage_date else "discovered"))

        # Preserve authentic instrument, date, and language metadata without mutating schema
        prov: dict[str, str] = {
            "title": "AUTHORITATIVE_SOURCE",
            "bill_number": "AUTHORITATIVE_SOURCE" if lr.bill_number else "UNAVAILABLE",
            "jurisdiction": "AUTHORITATIVE_SOURCE",
            "status": "LIVE_DISCOVERY",
            "source_category": lr.source_category,
            "authority_name": lr.authority_name or "Official Portal",
            "document_type": lr.document_type or "BILL",
            "language": lr.language or "en",
            "event_category": lr.event_category or "NEWLY_DISCOVERED",
        }
        if lr.publication_date:
            prov["publication_date"] = lr.publication_date
        if lr.gazette_date:
            prov["gazette_date"] = lr.gazette_date
        if lr.effective_date:
            prov["effective_date"] = lr.effective_date

        # Keep only confirmed, classified domains/tags; never inject "Other / Unclassified"
        confirmed_sectors = [
            s.strip()
            for s in (lr.tags or [])
            if s and not self._is_unclassified_domain(s)
        ]
        if not confirmed_sectors and lr.policy_domain and not self._is_unclassified_domain(lr.policy_domain):
            confirmed_sectors = [lr.policy_domain.strip()]

        clean_domain = (
            lr.policy_domain.strip()
            if lr.policy_domain and not self._is_unclassified_domain(lr.policy_domain)
            else None
        )

        return UnifiedBillRecord(
            bill_id=lr.canonical_bill_id or lr.record_id,
            jurisdiction=lr.jurisdiction,
            state=lr.state,
            title=lr.title,
            short_title=lr.short_title or lr.title,
            bill_number=lr.bill_number,
            legislature=lr.authority_name or ("Parliament of India" if is_central else f"{lr.state} Legislature"),
            house=clean_house,
            session=None,
            ministry=clean_ministry,
            year=lr.year or datetime.now(timezone.utc).year,
            introduction_date=lr.introduction_date,
            passage_date=lr.passage_date,
            assent_date=lr.assent_date,
            status=raw_status,
            policy_domain=clean_domain,
            economic_sectors=confirmed_sectors,
            secondary_sectors=[],
            stakeholders=[],
            summary=(lr.summary or "").strip(),
            company_exposure_count=0,
            listed_company_exposure_count=0,
            market_relevance="LOW",
            modeling_eligibility="NOT_ELIGIBLE",  # Live bills NEVER eligible automatically
            data_sufficiency="PARTIAL" if lr.summary else "MINIMAL",
            source_url=lr.source_url,
            pdf_url=lr.document_url,
            source_type=lr.source_category,
            data_quality="LIVE_DISCOVERED",
            provenance=prov,
            created_at=lr.discovered_at,
        )

    # ------------------------------------------------------------------
    # Phase 9: Model Status & Firewall Classification
    # ------------------------------------------------------------------

    def get_model_status_info(self, bill: UnifiedBillRecord) -> tuple[str, str, str, bool]:
        """
        Determine exact model status, label, explanation, and prediction availability.

        Returns: (model_status, label, description, prediction_available)
        """
        clean_id = bill.bill_id.strip()

        # Invariant: State bills NEVER have stock predictions
        if bill.is_state:
            return (
                ModelStatus.NOT_ELIGIBLE.value,
                "NOT ELIGIBLE FOR STOCK MODEL",
                "State assembly legislation is strictly isolated from Central stock market models. "
                "Quantitative stock predictions remain exactly 0.",
                False,
            )

        # Central non-legislative bills
        if clean_id in _CENTRAL_NON_LEGISLATIVE_IDS:
            return (
                ModelStatus.NOT_ELIGIBLE.value,
                "NOT ELIGIBLE FOR STOCK MODEL",
                "Non-legislative auxiliary record; excluded from quantitative predictive models.",
                False,
            )

        # Frozen Central 20 Production Bills
        if bill.is_central and clean_id in get_frozen_central_production_bill_ids():
            return (
                ModelStatus.MODELLED.value,
                "MODELLED — CENTRAL QUANTITATIVE",
                "Validated production bill in the frozen analytical dataset (20 bills / 47 companies / 940 pairs).",
                True,
            )

        # Other Central Bills or Live Discoveries
        # Check if stored as KNOWLEDGE_ONLY in live repository
        live_rec = (
            self.live_knowledge_repo.get(clean_id)
            or self.live_knowledge_repo.get_by_canonical_bill_id(clean_id)
        )
        if live_rec:
            ams = live_rec.analytical_model_status or ModelStatus.KNOWLEDGE_ONLY.value
            if ams == ModelStatus.PENDING_REVIEW.value:
                return (
                    ModelStatus.PENDING_REVIEW.value,
                    "LIVE — PENDING REVIEW",
                    "Newly discovered legislative measure queued for analytical methodology review.",
                    False,
                )
            return (
                ModelStatus.KNOWLEDGE_ONLY.value,
                "LIVE — KNOWLEDGE ONLY",
                "Live legislative intelligence record. Strictly firewalled from quantitative stock predictions.",
                False,
            )

        return (
            ModelStatus.KNOWLEDGE_ONLY.value,
            "LIVE — KNOWLEDGE ONLY",
            "Legislative intelligence record maintained for qualitative statutory analysis.",
            False,
        )

    # ------------------------------------------------------------------
    # Phase 3: Chronological Evidence-Based Timeline
    # ------------------------------------------------------------------

    def build_timeline(self, bill: UnifiedBillRecord) -> list[TimelineEvent]:
        """
        Build chronological timeline of meaningful events supported strictly by evidence.
        Never infers future or undocumented stages, and filters out internal pipeline
        ingestion noise (duplicate NEW_BILL captures, case-only status diffs, and raw
        source_name/url backfill diffs) from official legislative milestones.
        """
        events: list[TimelineEvent] = []
        norm_status = (bill.status or "").lower().replace("-", "_").replace(" ", "_")
        prov = dict(bill.provenance or {})
        doc_type = (prov.get("document_type") or "").upper()
        pub_date = prov.get("publication_date") or None
        gazette_date = prov.get("gazette_date") or None
        effective_date = prov.get("effective_date") or None
        clean_house = self._clean_house_label(bill.house, is_central=bill.is_central, state=bill.state)
        clean_authority = bill.legislature or ("Parliament of India" if bill.is_central else f"{bill.state or 'State'} Legislature")

        # 0. PUBLISHED (when official portal publishes pre-introduction bill text, e.g., Kerala 16th KLA)
        if pub_date:
            events.append(
                TimelineEvent(
                    event_id=f"{bill.bill_id}_published",
                    stage=TimelineStage.INTRODUCED.value,
                    stage_label="Official Bill Text Published",
                    date=pub_date,
                    source_authority=clean_authority,
                    description=f"Official bill text published by {clean_authority}.",
                    evidence_type="FACT",
                    document_url=bill.pdf_url or bill.source_url,
                    chamber=clean_house,
                    verified=True,
                )
            )

        # 1. ORDINANCE PROMULGATED / IN FORCE (Executive Ordinance lifecycle)
        if doc_type == "ORDINANCE" or norm_status == "ordinance_in_force":
            events.append(
                TimelineEvent(
                    event_id=f"{bill.bill_id}_ordinance",
                    stage=TimelineStage.NOTIFIED.value,
                    stage_label="Executive Ordinance in Force",
                    date=effective_date or gazette_date or bill.introduction_date,
                    source_authority=clean_authority,
                    description=(
                        "Temporary executive Ordinance currently in force. Under the Constitution of India, "
                        "an Ordinance must be laid before the legislature and replaced by an Act within six weeks "
                        "of reassembly or it ceases to operate."
                    ),
                    evidence_type="OFFICIAL_RECORD",
                    document_url=bill.pdf_url or bill.source_url,
                    chamber=clean_house,
                    verified=True,
                )
            )

        # 2. INTRODUCED
        if bill.introduction_date:
            events.append(
                TimelineEvent(
                    event_id=f"{bill.bill_id}_introduced",
                    stage=TimelineStage.INTRODUCED.value,
                    stage_label="Tabled & Formally Introduced",
                    date=bill.introduction_date,
                    source_authority=clean_authority,
                    description=f"Bill formally tabled in {clean_house}.",
                    evidence_type="FACT",
                    document_url=bill.pdf_url or bill.source_url,
                    chamber=clean_house,
                    verified=True,
                )
            )

        # 3. REFERRED / COMMITTEE REVIEW (if supported by status text or knowledge)
        if any(k in norm_status for k in ("referred", "in_committee", "select_committee", "standing_committee")):
            events.append(
                TimelineEvent(
                    event_id=f"{bill.bill_id}_committee",
                    stage=TimelineStage.COMMITTEE_REVIEW.value,
                    stage_label="Referred to Parliamentary / Assembly Committee",
                    date=None,  # Do not invent unverified committee date
                    source_authority=clean_authority,
                    description="Bill referred for detailed committee scrutiny and stakeholder examination.",
                    evidence_type="OFFICIAL_RECORD",
                    document_url=bill.source_url,
                    chamber=clean_house,
                    verified=True,
                )
            )

        # 4. PASSED (including notified/assented/enacted statutes or explicit passage_date)
        is_passed = bool(bill.passage_date) or any(
            p in norm_status
            for p in ["passed", "passed_lok_sabha", "passed_rajya_sabha", "passed_both", "assented", "enacted", "notified"]
        )
        if is_passed and doc_type != "ORDINANCE" and norm_status != "ordinance_in_force":
            chamber_pass_desc = "Passed by Legislature"
            if "passed_lok_sabha" in norm_status:
                chamber_pass_desc = "Passed by Lok Sabha (Lower House)"
            elif "passed_rajya_sabha" in norm_status:
                chamber_pass_desc = "Passed by Rajya Sabha (Upper House)"
            elif "passed_both" in norm_status or "assented" in norm_status or "enacted" in norm_status or "notified" in norm_status:
                chamber_pass_desc = (
                    f"Passed by {clean_house}"
                    if bill.is_state
                    else "Passed by Both Legislative Chambers"
                )

            events.append(
                TimelineEvent(
                    event_id=f"{bill.bill_id}_passed",
                    stage=TimelineStage.PASSED.value,
                    stage_label="Legislative Passage",
                    date=bill.passage_date,
                    source_authority=clean_authority,
                    description=chamber_pass_desc,
                    evidence_type="FACT" if bill.passage_date else "OFFICIAL_RECORD",
                    document_url=bill.source_url,
                    chamber=clean_house,
                    verified=True,
                )
            )

        # 5. ASSENT (Governor or President)
        if bill.assent_date or "assented" in norm_status or "enacted" in norm_status or "notified" in norm_status:
            authority = "Governor Assent" if bill.is_state else "Presidential Assent"
            events.append(
                TimelineEvent(
                    event_id=f"{bill.bill_id}_assent",
                    stage=TimelineStage.ASSENT.value,
                    stage_label=f"Constitutional Assent ({authority})",
                    date=bill.assent_date,
                    source_authority=f"Head of State ({authority})",
                    description="Formal constitutional assent granted to the enacted statute.",
                    evidence_type="FACT" if bill.assent_date else "OFFICIAL_RECORD",
                    document_url=bill.pdf_url or bill.source_url,
                    chamber=None,
                    verified=True,
                )
            )

        # 6. NOTIFIED (Gazette)
        if gazette_date or "notified" in norm_status or "enacted" in norm_status:
            events.append(
                TimelineEvent(
                    event_id=f"{bill.bill_id}_notified",
                    stage=TimelineStage.NOTIFIED.value,
                    stage_label="Official Gazette Notification",
                    date=gazette_date,
                    source_authority="Official State Gazette" if bill.is_state else "Official Gazette of India",
                    description="Statute published in the Official Gazette for public commencement.",
                    evidence_type="FACT" if gazette_date else "OFFICIAL_RECORD",
                    document_url=bill.pdf_url or bill.source_url,
                    chamber=None,
                    verified=True,
                )
            )

        # 7. WITHDRAWN / SUPERSEDED
        if "withdrawn" in norm_status or "lapsed" in norm_status:
            events.append(
                TimelineEvent(
                    event_id=f"{bill.bill_id}_withdrawn",
                    stage=TimelineStage.WITHDRAWN.value,
                    stage_label="Withdrawn / Lapsed",
                    date=None,
                    source_authority=clean_authority,
                    description="Measure formally withdrawn or lapsed by legislative procedure.",
                    evidence_type="OFFICIAL_RECORD",
                    document_url=bill.source_url,
                    chamber=clean_house,
                    verified=True,
                )
            )
        elif "superseded" in norm_status:
            events.append(
                TimelineEvent(
                    event_id=f"{bill.bill_id}_superseded",
                    stage=TimelineStage.SUPERSEDED.value,
                    stage_label="Superseded by Newer Measure",
                    date=None,
                    source_authority=clean_authority,
                    description="Provisions superseded by subsequent legislative measure.",
                    evidence_type="OFFICIAL_RECORD",
                    document_url=bill.source_url,
                    chamber=clean_house,
                    verified=True,
                )
            )

        # 8. SEANCE TRACKING ANCHOR (single clean record — clearly separated by stage=DISCOVERED)
        if bill.created_at:
            events.append(
                TimelineEvent(
                    event_id=f"{bill.bill_id}_discovered",
                    stage=TimelineStage.DISCOVERED.value,
                    stage_label="First Tracked by Seance",
                    date=bill.created_at[:10] if len(bill.created_at) >= 10 else None,
                    source_authority=clean_authority,
                    description=f"Official record indexed from {clean_authority}.",
                    evidence_type="FACT",
                    document_url=bill.source_url,
                    chamber=clean_house,
                    verified=True,
                )
            )

        # 9. Genuine substantive monitoring change events (filter out internal backfill & case-only noise)
        change_events = self.monitoring_repo.list_events(bill_id=bill.bill_id, limit=20)
        seen_updates: set[tuple[str, str, str]] = set()
        _NOISY_BACKFILL_FIELDS = {"source", "source_name", "url", "remarks", "source_url"}
        for ce in change_events:
            ev_type_val = ce.event_type.value if hasattr(ce.event_type, "value") else str(ce.event_type)
            if ev_type_val == "NEW_BILL":
                # Already captured cleanly by the single DISCOVERED anchor above
                continue
            fname = (ce.field_name or "").strip().lower()
            old_s = str(ce.old_value).strip() if ce.old_value is not None else ""
            new_s = str(ce.new_value).strip() if ce.new_value is not None else ""
            if fname in _NOISY_BACKFILL_FIELDS and (not old_s or old_s.lower() == "none"):
                continue
            if old_s.lower().replace("_", " ").replace(":", "") == new_s.lower().replace("_", " ").replace(":", ""):
                continue
            if fname == "status" and old_s.lower() == "passed" and new_s.lower() == "passed_both":
                continue
            sig = (ev_type_val, fname, new_s)
            if sig in seen_updates:
                continue
            seen_updates.add(sig)
            ce_desc = f"Official {fname or 'record'} updated from '{old_s or 'unpublished'}' to '{new_s}'."
            events.append(
                TimelineEvent(
                    event_id=ce.event_id,
                    stage=TimelineStage.UPDATED.value,
                    stage_label=f"Substantive Update ({ev_type_val.replace('_', ' ').title()})",
                    date=ce.detected_at[:10] if ce.detected_at else None,
                    source_authority=clean_authority,
                    description=ce_desc,
                    evidence_type="FACT",
                    document_url=ce.source_reference or bill.source_url,
                    chamber=clean_house,
                    verified=True,
                )
            )

        # Sort chronologically: logical stage order with official dates preserved cleanly
        stage_order = {
            TimelineStage.INTRODUCED.value: 20,
            TimelineStage.REFERRED.value: 30,
            TimelineStage.COMMITTEE_REVIEW.value: 40,
            TimelineStage.PASSED.value: 50,
            TimelineStage.ASSENT.value: 60,
            TimelineStage.NOTIFIED.value: 70,
            TimelineStage.DISCOVERED.value: 80,
            TimelineStage.UPDATED.value: 85,
            TimelineStage.SUPERSEDED.value: 90,
            TimelineStage.WITHDRAWN.value: 100,
        }

        def _sort_key(ev: TimelineEvent) -> tuple[int, str, int]:
            is_tracking = 1 if ev.stage in (TimelineStage.DISCOVERED.value, TimelineStage.UPDATED.value) else 0
            order_rank = 15 if ev.event_id.endswith("_published") else stage_order.get(ev.stage, 99)
            return (is_tracking, ev.date or "9999-99-99", order_rank)

        return sorted(events, key=_sort_key)

    # ------------------------------------------------------------------
    # Phase 4: "What Changed?" Structured Summary
    # ------------------------------------------------------------------

    def build_change_summary(self, bill: UnifiedBillRecord) -> BillChangeSummary:
        """
        Build structured change summary distinguishing DOCUMENT CHANGE from LEGISLATIVE STATUS CHANGE.
        """
        doc_changes: list[DocumentChangeDetail] = []
        leg_changes: list[LegislativeChangeDetail] = []

        # Pull recorded events from MonitoringRepository, deduplicating noise
        events = self.monitoring_repo.list_events(bill_id=bill.bill_id, limit=50)
        seen_leg_sigs: set[tuple[str, str, str]] = set()
        for ev in events:
            ev_type_str = ev.event_type.value if hasattr(ev.event_type, "value") else str(ev.event_type)
            if ev_type_str in ("DOCUMENT_CHANGED", "METADATA_CHANGED") and "pdf" in (ev.field_name or "").lower():
                doc_changes.append(
                    DocumentChangeDetail(
                        document_url=str(ev.new_value or bill.pdf_url or ""),
                        previous_hash=str(ev.old_value) if "hash" in (ev.field_name or "") else None,
                        new_hash=str(ev.new_value) if "hash" in (ev.field_name or "") else None,
                        detected_at=ev.detected_at,
                        change_type="DOCUMENT_CONTENT_HASH_CHANGE" if "hash" in (ev.field_name or "") else "DOCUMENT_URL_UPDATED",
                        notes="Official document binary or link updated; verified independently from procedural stage.",
                    )
                )
            elif ev_type_str in ("STATUS_CHANGED", "DATE_CHANGED", "NEW_BILL"):
                if isinstance(ev.new_value, dict):
                    formatted_new = str(ev.new_value.get("title") or ev.bill_title or bill.title)
                elif ev.new_value is not None:
                    formatted_new = str(ev.new_value)
                else:
                    formatted_new = None
                old_s = str(ev.old_value).strip() if ev.old_value is not None else ""
                new_s = (formatted_new or "").strip()
                # Skip case-only or punctuation-only monitoring noise (e.g. 'passed' -> 'Passed')
                if ev_type_str == "STATUS_CHANGED":
                    if old_s.lower().replace("_", " ").replace(":", "") == new_s.lower().replace("_", " ").replace(":", ""):
                        continue
                    if old_s.lower() == "passed" and new_s.lower() == "passed_both":
                        continue
                sig = (ev_type_str, (ev.field_name or "").lower(), new_s.lower())
                if sig in seen_leg_sigs:
                    continue
                seen_leg_sigs.add(sig)
                clean_src = bill.legislature or (ev.source_id or "Official Portal")
                leg_changes.append(
                    LegislativeChangeDetail(
                        field_name=ev.field_name or ("discovery" if ev_type_str == "NEW_BILL" else "status"),
                        old_value=str(ev.old_value) if ev.old_value is not None else None,
                        new_value=formatted_new,
                        detected_at=ev.detected_at,
                        source_authority=clean_src,
                        change_type="LEGISLATIVE_DISCOVERY" if ev_type_str == "NEW_BILL" else "LEGISLATIVE_STATUS_CHANGE",
                        description=(
                            f"Initial legislative record indexed from {clean_src}."
                            if ev_type_str == "NEW_BILL"
                            else f"Official attribute '{ev.field_name}' updated from '{old_s or 'unpublished'}' to '{new_s}'."
                        ),
                    )
                )

        # Check Live Knowledge store for duplicate discoveries or document hash diffs
        live_rec = (
            self.live_knowledge_repo.get(bill.bill_id)
            or self.live_knowledge_repo.get_by_canonical_bill_id(bill.bill_id)
        )
        if live_rec and live_rec.document_hash_sha256:
            # Document is tracked with SHA-256
            pass

        has_changes = (len(doc_changes) + len(leg_changes)) > 0
        total_changes = len(doc_changes) + len(leg_changes)
        last_dt = None
        if events:
            last_dt = events[0].detected_at

        if not has_changes:
            summary_text = (
                f"Baseline version active for '{bill.short_title or bill.title}'. "
                "No subsequent revisions, amendments, or document hash changes have been officially detected."
            )
        else:
            summary_text = (
                f"{len(leg_changes)} legislative procedural changes and {len(doc_changes)} "
                "document metadata updates detected across official monitoring runs."
            )

        return BillChangeSummary(
            has_changes=has_changes,
            total_changes=total_changes,
            last_change_detected_at=last_dt,
            document_changes=doc_changes,
            legislative_changes=leg_changes,
            summary_text=summary_text,
        )

    # ------------------------------------------------------------------
    # Phase 5: Plain-Language Explanation
    # ------------------------------------------------------------------

    def build_plain_language_explanation(
        self,
        bill: UnifiedBillRecord,
        provisions: list[str],
        knowledge_obj: Optional[Any] = None,
    ) -> PlainLanguageExplanation:
        """
        Build plain-language explanation structured into 5 non-expert questions.
        Strictly grounded in verified record data: never leaks 'Other / Unclassified',
        never calls a pending Bill 'enacted', and never fabricates statutory obligations
        when clause-level extraction has not been performed.
        """
        clean_sectors = [
            s.strip()
            for s in (bill.economic_sectors or [])
            if s and not self._is_unclassified_domain(s)
        ]
        sectors_str = ", ".join(clean_sectors) if clean_sectors else ""
        jurisdiction_label = "Central Parliament" if bill.is_central else f"{bill.state or 'State'} State Legislature"
        prov = dict(bill.provenance or {})
        doc_type = (prov.get("document_type") or "").upper()
        lang_code = (prov.get("language") or "en").lower()
        gazette_date = prov.get("gazette_date")
        norm_status = (bill.status or "").lower().replace("-", "_").replace(" ", "_")
        instrument_label = self._format_instrument_label(doc_type, norm_status, gazette_date)

        lang_names = {"kn": "Kannada", "ml": "Malayalam", "te": "Telugu", "hi": "Hindi"}
        lang_label = lang_names.get(lang_code)

        # 1. WHAT IS THIS BILL?
        clean_sum = (bill.summary or "").strip()
        if clean_sum and len(clean_sum) > 40 and not clean_sum.lower().startswith("live legislative discovery recorded from"):
            what_is = clean_sum
        else:
            lang_note = (
                f" Its official title and text are published in {lang_label}; English clause translation is not yet available."
                if lang_label
                else ""
            )
            domain_clause = f" within {sectors_str}" if sectors_str else ""
            what_is = (
                f"{bill.title} is an official {instrument_label.lower()} recorded by "
                f"{bill.legislature or jurisdiction_label}{domain_clause}.{lang_note}"
            )

        # 2. WHAT DOES IT CHANGE?
        extracted_provisions = list(provisions or [])
        if not extracted_provisions and knowledge_obj and getattr(knowledge_obj, "key_provisions", None):
            extracted_provisions = list(knowledge_obj.key_provisions or [])

        if extracted_provisions:
            key_pts = [f"• {p.strip()}" for p in extracted_provisions[:4]]
            what_changes = "Key statutory changes documented in the official text include:\n" + "\n".join(key_pts)
        elif clean_sum and len(clean_sum) > 40 and not clean_sum.lower().startswith("live legislative discovery recorded from"):
            what_changes = (
                "Clause-by-clause statutory extraction has not yet been completed for this newly tracked measure. "
                "See the official summary above or consult the official bill text (PDF) for exact wording of proposed changes."
            )
        else:
            what_changes = (
                "Structured clause-by-clause changes have not yet been extracted from the official text. "
                + (
                    f"Because the portal publishes this measure in {lang_label}, consult the official document (PDF) to verify exact statutory amendments."
                    if lang_label
                    else "Consult the linked official document (PDF) to inspect the specific clauses and legal modifications."
                )
            )

        # 3. WHO COULD BE AFFECTED?
        if bill.stakeholders:
            who_affected = f"Documented stakeholder groups linked to this measure include: {', '.join(bill.stakeholders)}."
            if sectors_str:
                who_affected += f" Relevant policy/sector scope: {sectors_str}."
        elif sectors_str:
            who_affected = (
                f"Potentially relevant to entities, administrators, and citizens operating within {sectors_str} "
                f"under {jurisdiction_label}. Specific affected groups should be confirmed against the official text once clause extraction is complete."
            )
        else:
            who_affected = (
                f"Affected groups have not yet been formally classified for this {instrument_label.lower()} "
                f"from {bill.legislature or jurisdiction_label}. Review the official document to confirm applicability."
            )

        # 4. WHY COULD IT MATTER ECONOMICALLY?
        if sectors_str:
            why_matter = (
                f"Potential economic or institutional relevance lies within {sectors_str} depending on the final enacted clauses "
                f"and commencement rules. This qualitative context does not constitute a stock-price forecast or guarantee of market impact."
            )
        else:
            why_matter = (
                "Economic or sector-level significance is not yet confirmed because structured statutory text analysis "
                "has not been completed for this newly tracked record. No quantitative market-impact projection is implied."
            )

        # 5. WHAT IS STILL UNKNOWN?
        unknowns: list[str] = []
        if doc_type == "ORDINANCE" or norm_status == "ordinance_in_force":
            if not (gazette_date or bill.introduction_date):
                unknowns.append("Official promulgation/gazette publication date on the source listing")
            unknowns.append("Whether Parliament will pass a replacement Act within six weeks of reassembly or allow the Ordinance to lapse")
        elif norm_status in ("notified", "enacted") or gazette_date:
            if not prov.get("effective_date"):
                unknowns.append("Separate commencement date if different from Gazette notification")
            unknowns.append("Subordinate rules, circulars, or operational guidelines framed under the enacted statute")
        else:
            if norm_status in ("published", "introduced", "pending", "in_committee", "discovered"):
                unknowns.append("Whether the measure will pass legislative voting in its current form (still a proposal, not yet law)")
            if not bill.passage_date and norm_status not in ("passed", "passed_both", "assented"):
                unknowns.append("Final floor voting outcome and possible committee or House amendments")
            if not bill.assent_date and norm_status not in ("assented", "enacted", "notified"):
                unknowns.append("Constitutional assent and Official Gazette commencement date")
            unknowns.append("Subordinate procedural rules or delegated executive notifications post-enactment")
        if not extracted_provisions:
            unknowns.append("Clause-by-clause statutory obligation extraction")

        what_unknown = "Items remaining unconfirmed from official records: " + "; ".join(unknowns) + "."

        sources = []
        if bill.source_url:
            sources.append(bill.source_url)
        if bill.pdf_url:
            sources.append(bill.pdf_url)
        if not sources:
            sources.append(bill.legislature or "Official Parliamentary Records")

        return PlainLanguageExplanation(
            what_is_this_bill=what_is,
            what_does_it_change=what_changes,
            who_could_be_affected=who_affected,
            why_could_it_matter_economically=why_matter,
            what_is_still_unknown=what_unknown,
            grounded_sources=sources,
            epistemic_level="INTERPRETATION",
        )

    # ------------------------------------------------------------------
    # Phase 6: Stakeholder Perspectives
    # ------------------------------------------------------------------

    def build_stakeholder_views(
        self,
        bill: UnifiedBillRecord,
        is_modelled: bool,
    ) -> dict[str, StakeholderPersonaView]:
        """
        Build factual stakeholder perspectives across 5 standard personas.
        Strictly grounded in legislative status and instrument type.
        Never calls a pending bill 'enacted', never leaks 'Other / Unclassified',
        and never provides Buy/Sell/Hold or investment recommendations.
        """
        clean_sectors = [
            s.strip()
            for s in (bill.economic_sectors or [])
            if s and not self._is_unclassified_domain(s)
        ]
        sectors_str = ", ".join(clean_sectors) if clean_sectors else "an as-yet unclassified policy domain"
        leg_str = bill.legislature or ("Parliament of India" if bill.is_central else f"{bill.state} Assembly")
        prov = dict(bill.provenance or {})
        doc_type = (prov.get("document_type") or "").upper()
        gazette_date = prov.get("gazette_date")
        norm_status = (bill.status or "").lower().replace("-", "_").replace(" ", "_")
        instrument_label = self._format_instrument_label(doc_type, norm_status, gazette_date)

        # Legal force status phrasing (Proposal vs Passed vs Ordinance vs Enacted)
        if doc_type == "ORDINANCE" or norm_status == "ordinance_in_force":
            legal_force_fact = (
                f"{instrument_label} currently in force as temporary executive law; must be approved or replaced by the legislature to remain permanent."
            )
            biz_status_note = (
                "Because an Ordinance takes immediate temporary effect while in force, review the official text to verify whether any immediate obligations apply to your operations."
            )
        elif norm_status in ("notified", "enacted") or gazette_date:
            legal_force_fact = (
                f"{instrument_label} officially enacted and notified in the Gazette by {leg_str}."
            )
            biz_status_note = (
                "This measure has been Gazette-notified. Verify exact commencement dates, applicability thresholds, and any subordinate rules in the official PDF."
            )
        elif norm_status == "assented" or bill.assent_date:
            legal_force_fact = (
                f"{instrument_label} has received constitutional assent in {leg_str}; verify Official Gazette commencement."
            )
            biz_status_note = (
                "Constitutional assent is recorded; confirm Official Gazette notification and commencement date before assuming compliance deadlines."
            )
        elif "passed" in norm_status:
            legal_force_fact = (
                f"{instrument_label} passed by {leg_str}; awaiting constitutional assent and Gazette notification before taking full effect as law."
            )
            biz_status_note = (
                "Passed by the legislative chamber but not yet confirmed as Gazette-notified law. Track assent and commencement rules rather than assuming immediate enforcement."
            )
        else:
            legal_force_fact = (
                f"{instrument_label} currently at '{norm_status.replace('_', ' ')}' stage in {leg_str} — it is still a legislative proposal and has NOT become law."
            )
            biz_status_note = (
                "Still a proposal (not yet enacted law). No new statutory filing or compliance obligation is confirmed in force yet; monitor committee scrutiny and floor amendments."
            )

        # Prediction statement
        if is_modelled:
            pred_text = (
                "Eligible Central quantitative event-study horizons (T-1, T0, T+1, T+3, T+5) are available in the full Bill Dossier. "
                "Statistical signals carry uncertainty and are never guaranteed outcomes."
            )
        elif bill.is_state:
            pred_text = (
                "Quantitative stock-price predictions are NOT AVAILABLE (0 predictions). "
                "State Assembly legislation provides qualitative statutory intelligence only."
            )
        else:
            pred_text = (
                "Quantitative stock-price predictions are NOT AVAILABLE for this newly tracked Central record "
                "(Live Knowledge Layer — strictly isolated from the frozen quantitative model)."
            )

        views: dict[str, StakeholderPersonaView] = {
            StakeholderPersona.INVESTOR.value: StakeholderPersonaView(
                persona=StakeholderPersona.INVESTOR.value,
                persona_title="Investor",
                icon="💼",
                fact=f"{legal_force_fact} Policy scope: {sectors_str}.",
                interpretation=(
                    f"Evaluate potential policy relevance across {sectors_str} strictly alongside confirmed legislative status. "
                    "Distinguish official parliamentary/assembly milestones from earlier media commentary or market anticipation, "
                    "which never confirm passage or enactment."
                ),
                prediction=pred_text,
                caveats="Factual legislative analysis only. Does NOT provide Buy, Sell, Hold recommendations, target prices, or personalized investment advice.",
            ),
            StakeholderPersona.BUSINESS_OWNER.value: StakeholderPersonaView(
                persona=StakeholderPersona.BUSINESS_OWNER.value,
                persona_title="Business Owner",
                icon="🏢",
                fact=f"{legal_force_fact} Governing authority: {bill.ministry or leg_str}.",
                interpretation=(
                    f"{biz_status_note} "
                    + (
                        f"Potentially relevant area: {sectors_str}."
                        if clean_sectors
                        else "Specific affected business sectors are not yet classified from structured clauses."
                    )
                ),
                prediction="Qualitative operational readiness context only; exact costs or compliance requirements depend on final enacted clauses and subordinate rules.",
                caveats="Informational overview only; consult official legal text and compliance counsel before operational changes.",
            ),
            StakeholderPersona.EMPLOYEE_PROFESSIONAL.value: StakeholderPersonaView(
                persona=StakeholderPersona.EMPLOYEE_PROFESSIONAL.value,
                persona_title="Employee / Professional",
                icon="👷",
                fact=f"{legal_force_fact} Policy scope: {sectors_str}.",
                interpretation=(
                    "Review the official text to verify whether workplace standards, licensing, or service terms apply once enacted."
                ),
                prediction="Qualitative statutory scope only; zero equity price implication.",
                caveats="Descriptive analysis grounded strictly in available official records.",
            ),
            StakeholderPersona.COMMON_CITIZEN.value: StakeholderPersonaView(
                persona=StakeholderPersona.COMMON_CITIZEN.value,
                persona_title="General Public",
                icon="👥",
                fact=legal_force_fact,
                interpretation=(
                    (
                        f"Covers public policy matters within {sectors_str}. "
                        if clean_sectors
                        else "Subject-matter classification is still pending full text extraction. "
                    )
                    + "Practical day-to-day effects depend on the final approved wording and official commencement date."
                ),
                prediction="Plain-language civic and public-impact tracking only; zero stock-market prediction.",
                caveats="Grounded in official legislative records; never presents a proposed bill as already enacted law.",
            ),
            StakeholderPersona.RESEARCHER.value: StakeholderPersonaView(
                persona=StakeholderPersona.RESEARCHER.value,
                persona_title="Analyst / Researcher",
                icon="🔬",
                fact=(
                    f"{instrument_label} tracked under reference '{bill.bill_number or 'Not assigned on portal'}' "
                    f"from {leg_str} (status: {norm_status.replace('_', ' ')})."
                ),
                interpretation=(
                    "Trace official text directly via linked PDF and portal provenance. Official legislative milestones "
                    "are separated from monitoring capture timestamps and analytical model eligibility."
                ),
                prediction="Methodological and provenance-verified legislative tracking; independent of speculative return claims.",
                caveats="Structured research context grounded strictly in authoritative portal and gazette metadata.",
            ),
        }

        return views

    # ------------------------------------------------------------------
    # Phase 7 & 8: Sector, Industry & Corporate Exposure
    # ------------------------------------------------------------------

    def build_sector_exposures(self, bill: UnifiedBillRecord) -> list[SectorExposureItem]:
        """
        Build sector exposure items connected to Macro Sector Directory.
        Skips 'Other / Unclassified' placeholders and avoids awkward duplicate suffixes.
        """
        items: list[SectorExposureItem] = []
        all_sectors = [
            s.strip()
            for s in list(bill.economic_sectors or [])
            if s and not self._is_unclassified_domain(s)
        ]
        for sec in bill.secondary_sectors or []:
            if sec and not self._is_unclassified_domain(sec) and sec.strip() not in all_sectors:
                all_sectors.append(sec.strip())

        if not all_sectors:
            return []

        for idx, sec in enumerate(all_sectors):
            is_primary = idx == 0
            exp_type = ExposureType.DIRECT.value if is_primary else ExposureType.INDIRECT.value

            try:
                inds = self.industry_service.list_industries(sector=sec)
                ind_names = [i.name for i in inds[:5]]
            except Exception:
                ind_names = []

            if not ind_names:
                ind_names = [sec] if sec.lower().endswith("services") else [f"{sec} Operations"]

            items.append(
                SectorExposureItem(
                    sector=sec,
                    industries=ind_names,
                    relevance="HIGH" if is_primary else "MEDIUM",
                    business_activities=[f"{sec} Operations", f"{sec} Compliance"],
                    exposure_type=exp_type,
                    transmission_channel=(
                        f"Policy domain tagged to {sec}; verify exact clause-level impact in the official bill text."
                    ),
                )
            )

        return items

    def build_company_exposures(
        self,
        bill: UnifiedBillRecord,
        is_modelled: bool,
    ) -> list[LinkedCompanyExposureItem]:
        """
        Build evidence-grounded company exposures with explicit linkage reasons.
        Preserves strict boundary: company intelligence != market prediction.
        """
        raw_views = self.company_intel_service.get_companies_for_bill(bill.bill_id)
        linked: list[LinkedCompanyExposureItem] = []

        for v in raw_views:
            # Determine linkage reasons
            reasons: list[str] = []
            if v.business_activity:
                reasons.append("regulated_activity")
            if v.exposure_type:
                reasons.append("product_service_exposure")
            if v.direct_indirect and v.direct_indirect.upper() == "INDIRECT":
                reasons.append("supply_chain_exposure")
            if v.geographic_scope:
                reasons.append("geographic_scope")
            if v.sector:
                reasons.append("sector_exposure")
            if v.has_evidence:
                reasons.append("documented_corporate_relevance")

            if not reasons:
                reasons = ["documented_corporate_relevance"]

            # Exposure type mapping
            e_type = ExposureType.DIRECT.value
            if v.direct_indirect and v.direct_indirect.upper() == "INDIRECT":
                e_type = ExposureType.INDIRECT.value
            elif v.direct_indirect and v.direct_indirect.upper() == "POTENTIAL":
                e_type = ExposureType.POTENTIAL.value

            is_quant = v.company_id in _CENTRAL_QUANTITATIVE_ISINS
            has_preds = is_quant and is_modelled

            ev_summary = ""
            if v.evidence:
                ev_summary = v.evidence[0].claim if hasattr(v.evidence[0], "claim") else str(v.evidence[0])

            linked.append(
                LinkedCompanyExposureItem(
                    company_id=v.company_id,
                    company_name=v.company_name,
                    isin=v.company_id if v.company_id.startswith("INE") else None,
                    ticker_nse=None,
                    sector=v.sector or "General",
                    industry=v.sub_sector or "General",
                    linkage_reasons=reasons,
                    exposure_type=e_type,
                    exposure_direction=v.exposure_direction or "neutral",
                    exposure_strength=v.exposure_strength or "MEDIUM",
                    mechanism=v.mechanism or "Regulatory Compliance",
                    evidence_summary=ev_summary,
                    source_urls=list(v.source_urls),
                    is_quant_eligible=is_quant,
                    has_market_predictions=has_preds,
                )
            )

        return linked

    # ------------------------------------------------------------------
    # Phase 10: Document Viewer Integration
    # ------------------------------------------------------------------

    def build_documents(self, bill: UnifiedBillRecord) -> list[BillDocumentItem]:
        """
        Build document items supporting in-platform viewer and official access.
        Never fabricates a document.
        """
        docs: list[BillDocumentItem] = []

        # 1. Primary official PDF where available
        if bill.pdf_url:
            # Check if live knowledge has document hash
            live_rec = (
                self.live_knowledge_repo.get(bill.bill_id)
                or self.live_knowledge_repo.get_by_canonical_bill_id(bill.bill_id)
            )
            doc_hash = live_rec.document_hash_sha256 if live_rec else None

            docs.append(
                BillDocumentItem(
                    document_id=f"{bill.bill_id}_primary_pdf",
                    title=f"Official Bill Text — {bill.short_title or bill.title}",
                    url=bill.pdf_url,
                    hash_sha256=doc_hash,
                    format="PDF",
                    retrieved_at=live_rec.document_retrieved_at if live_rec else bill.created_at,
                    retrieval_status="AVAILABLE",
                    provenance="AUTHORITATIVE",
                    page_count=None,
                    source_authority=bill.legislature or "Parliament of India",
                )
            )

        # 2. Official Portal / Source Link
        if bill.source_url:
            docs.append(
                BillDocumentItem(
                    document_id=f"{bill.bill_id}_official_source",
                    title=f"Official Parliamentary Portal Reference",
                    url=bill.source_url,
                    hash_sha256=None,
                    format="HTML",
                    retrieved_at=bill.created_at,
                    retrieval_status="AVAILABLE",
                    provenance="AUTHORITATIVE",
                    page_count=None,
                    source_authority=bill.legislature or "Official Portal",
                )
            )

        # If no documents at all
        if not docs:
            docs.append(
                BillDocumentItem(
                    document_id=f"{bill.bill_id}_source_link",
                    title="Official Source Portal",
                    url=None,
                    hash_sha256=None,
                    format="PORTAL",
                    retrieved_at=None,
                    retrieval_status="OFFICIAL_PORTAL_ONLY",
                    provenance="AUTHORITATIVE",
                    page_count=None,
                    source_authority=bill.legislature or "Official Authority",
                )
            )

        return docs

    # ------------------------------------------------------------------
    # Complete Dossier Assembly
    # ------------------------------------------------------------------

    def get_dossier(self, bill_id: str) -> Optional[EnrichedBillDossier]:
        """
        Retrieve and assemble the full Enriched Legislative Dossier for a bill.
        """
        bill = self.resolve_bill(bill_id)
        if not bill:
            return None

        # Determine Model Status & Firewall
        model_status, status_label, status_desc, pred_avail = self.get_model_status_info(bill)

        # Central knowledge or State knowledge
        provisions: list[str] = []
        obligations: list[str] = []
        affected_activities: list[str] = []
        implementation_info: Optional[str] = None
        knowledge_obj = None

        if bill.is_central:
            kr = self.central_knowledge_repo.get(bill.bill_id)
            if kr:
                knowledge_obj = kr
                provisions = list(getattr(kr, "key_provisions", None) or [])
                obligations = list(getattr(kr, "compliance_requirements", None) or [])
                affected_activities = [kr.primary_sector] if getattr(kr, "primary_sector", None) else []
        elif bill.is_state:
            skr = self.state_knowledge_repo.get(bill.bill_id)
            if skr:
                knowledge_obj = skr
                if skr.economic_profile and hasattr(skr.economic_profile, "key_provisions"):
                    provisions = list(skr.economic_profile.key_provisions or [])
                if skr.impact_assessment and hasattr(skr.impact_assessment, "compliance_obligations"):
                    obligations = list(skr.impact_assessment.compliance_obligations or [])

        # Sub-components
        prov_map = dict(bill.provenance or {})
        resolved_bill_type = self._format_instrument_label(
            prov_map.get("document_type"),
            bill.status,
            prov_map.get("gazette_date"),
        )
        identity = DossierIdentity(
            bill_id=bill.bill_id,
            title=bill.title,
            short_title=bill.short_title or bill.title,
            bill_number=bill.bill_number,
            jurisdiction=bill.jurisdiction,
            state=bill.state,
            house=self._clean_house_label(bill.house, is_central=bill.is_central, state=bill.state),
            legislature=bill.legislature,
            ministry=self._clean_ministry_label(bill.ministry),
            bill_type=resolved_bill_type,
            year=bill.year,
        )

        status = DossierStatus(
            current_status=bill.status,
            current_legislative_stage=bill.status.replace("_", " ").title(),
            introduction_date=bill.introduction_date,
            passage_date=bill.passage_date,
            assent_date=bill.assent_date,
            latest_verified_update=bill.created_at,
            status_history=[],
        )

        plain_lang = self.build_plain_language_explanation(bill, provisions, knowledge_obj)
        content = DossierContent(
            executive_summary=bill.summary,
            plain_language=plain_lang,
            key_provisions=provisions,
            obligations=obligations,
            affected_activities=affected_activities,
            implementation_info=implementation_info,
        )

        impact_context = DossierImpactContext(
            affected_sectors=list(bill.economic_sectors),
            affected_industries=list(bill.secondary_sectors),
            economic_themes=list(bill.economic_sectors),
            potentially_exposed_business_activities=affected_activities,
            company_exposure_count=bill.company_exposure_count,
            listed_company_exposure_count=bill.listed_company_exposure_count,
            market_relevance=bill.market_relevance,
        )

        provenance = DossierProvenance(
            official_source=bill.source_type,
            source_authority=bill.legislature or "Parliamentary Authority",
            source_url=bill.source_url,
            document_url=bill.pdf_url,
            document_hash=None,
            discovered_at=bill.created_at,
            verified_at=bill.created_at,
            last_updated_at=bill.created_at,
            data_quality=bill.data_quality,
            provenance_map=dict(bill.provenance or {}),
        )

        timeline = self.build_timeline(bill)
        changes = self.build_change_summary(bill)
        stakeholders = self.build_stakeholder_views(bill, is_modelled=pred_avail)
        sector_exposures = self.build_sector_exposures(bill)
        company_exposures = self.build_company_exposures(bill, is_modelled=pred_avail)
        documents = self.build_documents(bill)

        return EnrichedBillDossier(
            identity=identity,
            status=status,
            content=content,
            impact_context=impact_context,
            provenance=provenance,
            model_status=model_status,
            model_status_label=status_label,
            model_status_description=status_desc,
            prediction_available=pred_avail,
            timeline=timeline,
            change_summary=changes,
            stakeholder_views=stakeholders,
            sector_exposures=sector_exposures,
            company_exposures=company_exposures,
            documents=documents,
            ai_explanation=None,
        )
