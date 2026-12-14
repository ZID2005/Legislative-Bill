"""
services/monitoring/knowledge_classifier.py
===========================================
Task 1.19.1 — Deterministic Knowledge-Layer Legislative Document Classifier
and Quarantine Gate.

Validates and classifies incoming legislative discovery records from Central
Parliament and State Legislature connectors WITHOUT fabricating missing dates,
jurisdictions, or statuses.

Key Guarantees:
1. Never silently assigns an unknown jurisdiction to "central".
2. Distinguishes Bills, Amendment Bills, Constitution Amendment Bills, Acts,
   Ordinances, Subordinate Rules/Regulations, and Gazette Notifications.
3. Normalizes Unicode homoglyphs (e.g. Greek ΤΑΧΑΤΙΟΝ -> TAXATION).
4. Detects non-English/regional script titles (Kannada, Malayalam, Telugu, Hindi)
   and flags language transparently rather than silently dropping them.
5. Quarantines malformed, unverified-jurisdiction, or non-legislative documents
   with explicit auditable reasons instead of silently discarding them.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Optional

from knowledge.engine import RuleEngine
from knowledge.state_taxonomy import StateTaxonomyEngine, normalize_homoglyphs
from schemas.bill import Bill, BillHouse, BillJurisdiction, BillStatus
from utils.state_normalizer import normalize_state
from utils.text_utils import clean_text, extract_bill_year

_HTML_GARBAGE_RE = re.compile(r"<\s*/?\s*(?:table|tr|td|div|script|html|body|style)\b", re.IGNORECASE)
_SOFT_404_RE = re.compile(r"invalid\s+url|page\s+not\s+found|404\s+error|access\s+denied", re.IGNORECASE)
_BILL_NUMBER_RE = re.compile(
    r"(?:L\.[AC]\.\s*)?Bill\s*(?:No\.?\s*)?(\d+)(?:\s*(?:of|/)\s*(\d{4}))?",
    re.IGNORECASE,
)
_ACT_NUMBER_RE = re.compile(r"Act\s*(?:No\.?\s*)?(\d+)(?:\s*(?:of|/)\s*(\d{4}))?", re.IGNORECASE)
_ORDINANCE_NUMBER_RE = re.compile(r"Ordinance\s*(?:No\.?\s*)?(\d+)(?:\s*(?:of|/)\s*(\d{4}))?", re.IGNORECASE)

# Script ranges for Indian languages
_KANNADA_RE = re.compile(r"[\u0C80-\u0CFF]")
_MALAYALAM_RE = re.compile(r"[\u0D00-\u0D7F]")
_TELUGU_RE = re.compile(r"[\u0C00-\u0C7F]")
_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_LATIN_RE = re.compile(r"[A-Za-z]")

# Legislative markers in regional scripts
_KANNADA_BILL_MARKERS = ("ವಿಧೇಯಕ", "ಮಸೂದೆ", "ಅಧಿನಿಯಮ")
_MALAYALAM_BILL_MARKERS = ("ബിൽ", "ബില്ല്", "ആക്റ്റ്", "നിയമം")
_TELUGU_BILL_MARKERS = ("బిల్లు", "చట్టం")
_HINDI_BILL_MARKERS = ("विधेयक", "अधिनियम", "अध्यादेश")

_VALID_JURISDICTIONS = frozenset({"central", "state"})

_rule_engine_singleton: Optional[RuleEngine] = None
_state_taxonomy_singleton: Optional[StateTaxonomyEngine] = None


def _get_rule_engine() -> RuleEngine:
    global _rule_engine_singleton
    if _rule_engine_singleton is None:
        _rule_engine_singleton = RuleEngine()
    return _rule_engine_singleton


def _get_state_taxonomy() -> StateTaxonomyEngine:
    global _state_taxonomy_singleton
    if _state_taxonomy_singleton is None:
        _state_taxonomy_singleton = StateTaxonomyEngine()
    return _state_taxonomy_singleton


def detect_language(text: str) -> str:
    """Detect primary script/language of a legislative title."""
    if not text:
        return "unknown"
    has_latin = bool(_LATIN_RE.search(text))
    has_kn = bool(_KANNADA_RE.search(text))
    has_ml = bool(_MALAYALAM_RE.search(text))
    has_te = bool(_TELUGU_RE.search(text))
    has_hi = bool(_DEVANAGARI_RE.search(text))

    regional = [code for code, present in (("kn", has_kn), ("ml", has_ml), ("te", has_te), ("hi", has_hi)) if present]
    if has_latin and not regional:
        return "en"
    if regional and not has_latin:
        return regional[0]
    if has_latin and regional:
        return "en"  # English title present (often bilingual)
    return "unknown"


def classify_document_type(title: str, status_text: Optional[str] = None) -> str:
    """
    Deterministically classify legislative document type from official title and status.

    Returns one of:
      CONSTITUTION_AMENDMENT_BILL | AMENDMENT_BILL | BILL | ACT |
      ORDINANCE | RULES | GAZETTE_NOTIFICATION | UNKNOWN
    """
    norm_title = normalize_homoglyphs(title or "").strip()
    lower = norm_title.lower()
    st_lower = (status_text or "").strip().lower()

    if not norm_title:
        return "UNKNOWN"

    # Subordinate legislation / Rules (must NOT be misclassified as a Bill)
    if re.search(r"\b(?:central\s+)?rules\b", lower) or re.search(r"\bregulations\b", lower) or st_lower == "rules":
        if "bill" not in lower:
            return "RULES"

    if re.search(r"\bordinance\b", lower) or "ordinance" in st_lower:
        return "ORDINANCE"

    if re.search(r"\bgazette\s+notification\b|\bremoval\s+of\s+difficulties\s+order\b|\border,\s*\d{4}\b", lower):
        if "bill" not in lower:
            return "GAZETTE_NOTIFICATION"

    if re.search(r"\bconstitution\b.*\bamendment\b.*\bbill\b", lower):
        return "CONSTITUTION_AMENDMENT_BILL"

    if re.search(r"\bamendment\b.*\bbill\b|\bamending\b.*\bbill\b", lower) or (
        "bill" in lower and "amendment" in lower
    ):
        return "AMENDMENT_BILL"

    if re.search(r"\bbill\b|\bvidheyak\b", lower):
        return "BILL"

    # Regional script bills (Kannada / Malayalam / Telugu / Hindi)
    if any(m in norm_title for m in _KANNADA_BILL_MARKERS + _MALAYALAM_BILL_MARKERS + _TELUGU_BILL_MARKERS + _HINDI_BILL_MARKERS):
        if "ತಿದ್ದುಪಡಿ" in norm_title or "ഭേദഗതി" in norm_title or "సవరణ" in norm_title:
            return "AMENDMENT_BILL"
        return "BILL"

    if re.search(r"\bact(?:,\s*\d{4})?\b", lower):
        return "ACT"

    return "UNKNOWN"


def normalize_legislative_status(
    raw_status: Optional[str],
    introduction_date: Optional[str] = None,
    passage_date: Optional[str] = None,
    assent_date: Optional[str] = None,
    gazette_date: Optional[str] = None,
) -> str:
    """Normalize raw portal status into canonical legislative stage label."""
    s = (raw_status or "").strip().lower()
    if gazette_date or "notified" in s or "gazette" in s:
        return "notified"
    if assent_date or "assent" in s or "enacted" in s:
        return "assented"
    if "negatived" in s or "rejected" in s or "defeated" in s:
        return "negatived"
    if "withdrawn" in s or "lapsed" in s:
        return "withdrawn"
    if "committee" in s or "referred" in s or "select committee" in s or "standing committee" in s:
        return "in_committee"
    if passage_date or "passed" in s:
        return "passed"
    if "pending" in s:
        return "pending"
    if "introduced" in s or introduction_date:
        return "introduced"
    if "published" in s:
        return "published"
    if "ordinance" in s:
        return "ordinance_in_force"
    if "rules" in s:
        return "rules_notified"
    return "discovered"


@dataclass
class KnowledgeClassificationResult:
    """Output of deterministic legislative document recognition & classification."""

    clean_title: str
    jurisdiction: str                # "central" | "state" | "unknown"
    state: Optional[str]
    document_type: str
    bill_number: Optional[str]
    year: Optional[int]
    legislative_status: str
    policy_domain: Optional[str]
    sectors: list[str] = field(default_factory=list)
    language: str = "en"
    recognition_status: str = "RECOGNIZED"  # RECOGNIZED | UNCERTAIN | REJECTED
    confidence: float = 1.0
    reason: str = ""
    should_quarantine: bool = False
    quarantine_reason: Optional[str] = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "clean_title": self.clean_title,
            "jurisdiction": self.jurisdiction,
            "state": self.state,
            "document_type": self.document_type,
            "bill_number": self.bill_number,
            "year": self.year,
            "legislative_status": self.legislative_status,
            "policy_domain": self.policy_domain,
            "sectors": self.sectors,
            "language": self.language,
            "recognition_status": self.recognition_status,
            "confidence": self.confidence,
            "reason": self.reason,
            "should_quarantine": self.should_quarantine,
            "quarantine_reason": self.quarantine_reason,
        }


class LegislativeDocumentClassifier:
    """
    Validates, normalizes, and classifies discovered legislative documents
    before persistence into LiveKnowledgeRepository.
    """

    def classify(self, record: dict[str, Any]) -> KnowledgeClassificationResult:
        raw_title = str(record.get("title") or record.get("bill_title") or "").strip()
        normalized_title = clean_text(normalize_homoglyphs(raw_title))
        raw_status = record.get("status") or record.get("bill_status_text")
        raw_jurisdiction = str(record.get("jurisdiction") or "").strip().lower()
        raw_state = record.get("state")
        norm_state = normalize_state(str(raw_state)) if raw_state else None
        if raw_state and not norm_state:
            norm_state = clean_text(str(raw_state))

        # 1. Malformed HTML / soft-404 / empty title rejection -> QUARANTINE (auditable)
        if not normalized_title or len(normalized_title) < 4:
            return KnowledgeClassificationResult(
                clean_title=normalized_title,
                jurisdiction=raw_jurisdiction if raw_jurisdiction in _VALID_JURISDICTIONS else "unknown",
                state=norm_state,
                document_type="UNKNOWN",
                bill_number=record.get("bill_number"),
                year=None,
                legislative_status="unknown",
                policy_domain=None,
                language="unknown",
                recognition_status="REJECTED",
                confidence=0.0,
                reason="Empty or too-short document title.",
                should_quarantine=True,
                quarantine_reason="MALFORMED_OR_EMPTY_TITLE",
            )

        if _HTML_GARBAGE_RE.search(raw_title) or _SOFT_404_RE.search(normalized_title):
            return KnowledgeClassificationResult(
                clean_title=normalized_title[:200],
                jurisdiction=raw_jurisdiction if raw_jurisdiction in _VALID_JURISDICTIONS else "unknown",
                state=norm_state,
                document_type="UNKNOWN",
                bill_number=record.get("bill_number"),
                year=None,
                legislative_status="unknown",
                policy_domain=None,
                language="unknown",
                recognition_status="REJECTED",
                confidence=0.0,
                reason="Malformed HTML markup or portal error string detected in title.",
                should_quarantine=True,
                quarantine_reason="MALFORMED_DOCUMENT_CONTENT",
            )

        # 2. Jurisdiction validation — NEVER silently assign unknown -> central
        if raw_jurisdiction not in _VALID_JURISDICTIONS:
            return KnowledgeClassificationResult(
                clean_title=normalized_title,
                jurisdiction="unknown",
                state=norm_state,
                document_type=classify_document_type(normalized_title, raw_status),
                bill_number=record.get("bill_number"),
                year=extract_bill_year(
                    title=normalized_title,
                    introduction_date=record.get("introduction_date"),
                    metadata=record,
                    url=str(record.get("source_url") or record.get("url") or ""),
                ),
                legislative_status=normalize_legislative_status(raw_status),
                policy_domain=None,
                language=detect_language(normalized_title),
                recognition_status="UNCERTAIN",
                confidence=0.25,
                reason="Jurisdiction missing or unrecognized; refused to silently assign to Central.",
                should_quarantine=True,
                quarantine_reason="UNKNOWN_JURISDICTION",
            )

        if raw_jurisdiction == "state" and not norm_state:
            return KnowledgeClassificationResult(
                clean_title=normalized_title,
                jurisdiction="state",
                state=None,
                document_type=classify_document_type(normalized_title, raw_status),
                bill_number=record.get("bill_number"),
                year=extract_bill_year(
                    title=normalized_title,
                    introduction_date=record.get("introduction_date"),
                    metadata=record,
                    url=str(record.get("source_url") or record.get("url") or ""),
                ),
                legislative_status=normalize_legislative_status(raw_status),
                policy_domain=None,
                language=detect_language(normalized_title),
                recognition_status="UNCERTAIN",
                confidence=0.35,
                reason="State jurisdiction declared without identifiable Indian state.",
                should_quarantine=True,
                quarantine_reason="MISSING_STATE_NAME",
            )

        # 3. Document type, language, bill number, year, stage
        language = detect_language(normalized_title)
        doc_type = classify_document_type(normalized_title, raw_status)
        bill_number = record.get("bill_number")
        if not bill_number:
            m = _BILL_NUMBER_RE.search(normalized_title) or _ACT_NUMBER_RE.search(normalized_title) or _ORDINANCE_NUMBER_RE.search(normalized_title)
            if m:
                bill_number = m.group(0).strip()

        year_val = record.get("year")
        if year_val is not None:
            try:
                year_val = int(year_val)
            except (ValueError, TypeError):
                year_val = None
        if year_val is None:
            year_val = extract_bill_year(
                title=normalized_title,
                introduction_date=record.get("introduction_date") or record.get("publication_date"),
                metadata=record,
                url=str(record.get("source_url") or record.get("url") or ""),
            )

        legislative_status = normalize_legislative_status(
            raw_status=raw_status,
            introduction_date=record.get("introduction_date"),
            passage_date=record.get("passage_date"),
            assent_date=record.get("assent_date"),
            gazette_date=record.get("gazette_date"),
        )

        # 4. Reject non-bill subordinate Rules / unrecognized items to Quarantine (auditable!)
        if doc_type == "RULES":
            return KnowledgeClassificationResult(
                clean_title=normalized_title,
                jurisdiction=raw_jurisdiction,
                state=norm_state if raw_jurisdiction == "state" else None,
                document_type="RULES",
                bill_number=bill_number,
                year=year_val,
                legislative_status=legislative_status,
                policy_domain=None,
                language=language,
                recognition_status="REJECTED",
                confidence=0.90,
                reason="Subordinate Rules/Regulations are not primary parliamentary Bills; archived to quarantine for audit.",
                should_quarantine=True,
                quarantine_reason="NON_BILL_SUBORDINATE_RULES",
            )

        if doc_type == "UNKNOWN":
            return KnowledgeClassificationResult(
                clean_title=normalized_title,
                jurisdiction=raw_jurisdiction,
                state=norm_state if raw_jurisdiction == "state" else None,
                document_type="UNKNOWN",
                bill_number=bill_number,
                year=year_val,
                legislative_status=legislative_status,
                policy_domain=None,
                language=language,
                recognition_status="UNCERTAIN",
                confidence=0.40,
                reason="Document title does not match recognized legislative Bill, Act, Ordinance, or Gazette patterns.",
                should_quarantine=True,
                quarantine_reason="UNRECOGNIZED_DOCUMENT_TYPE",
            )

        # 5. Domain / Sector classification via Knowledge Layer
        policy_domain: Optional[str] = None
        sectors: list[str] = []
        try:
            temp_bill = Bill(
                bill_id=str(record.get("bill_id") or "live-candidate"),
                title=normalized_title,
                year=year_val,
                ministry=str(record.get("ministry") or ""),
                house=BillHouse.VIDHAN_SABHA if raw_jurisdiction == "state" else BillHouse.LOK_SABHA,
                status=BillStatus.INTRODUCED,
                url=str(record.get("source_url") or record.get("url") or ""),
                bill_number=str(bill_number or ""),
                summary=str(record.get("summary") or ""),
                jurisdiction=BillJurisdiction.STATE if raw_jurisdiction == "state" else BillJurisdiction.CENTRAL,
                state=norm_state if raw_jurisdiction == "state" else None,
            )
            if raw_jurisdiction == "central":
                kr = _get_rule_engine().generate_record(temp_bill)
                policy_domain = kr.policy_domain if kr.policy_domain != "Unknown Policy Domain" else None
                if kr.primary_sector and kr.primary_sector != "All Sectors":
                    sectors = [kr.primary_sector] + [s for s in kr.secondary_sectors if s != kr.primary_sector]
            else:
                cat, _ = _get_state_taxonomy().classify(temp_bill, text=str(record.get("summary") or ""))
                policy_domain = cat
                if cat and cat != "Other / Unclassified":
                    sectors = [cat]
        except Exception:
            policy_domain = None

        # Regional-script titles with no English title are still valid legislative records
        # (from official KLA/Karnataka portals), marked RECOGNIZED with moderate confidence
        # so they are visible with language tag rather than silently dropped!
        confidence = 0.95 if language == "en" else 0.78
        reason = (
            f"Recognized as {doc_type} ({raw_jurisdiction}"
            + (f"/{norm_state}" if norm_state else "")
            + f", lang={language})"
        )

        return KnowledgeClassificationResult(
            clean_title=normalized_title,
            jurisdiction=raw_jurisdiction,
            state=norm_state if raw_jurisdiction == "state" else None,
            document_type=doc_type,
            bill_number=bill_number,
            year=year_val,
            legislative_status=legislative_status,
            policy_domain=policy_domain,
            sectors=sectors,
            language=language,
            recognition_status="RECOGNIZED",
            confidence=confidence,
            reason=reason,
            should_quarantine=False,
            quarantine_reason=None,
        )
