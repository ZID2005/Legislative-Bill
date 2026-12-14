"""
services/monitoring/bill_identity.py
====================================
Deterministic Bill Identity & Deduplication Engine.

Audit & Hardening for TASK 8.18 & TASK 1.20B-A (C-2 & C-3):
1. A bill must not be duplicated merely because:
   - PDF URL changes
   - Page URL changes
   - Title formatting changes
   - Whitespace changes
   - Document version changes
2. Identity Resolution Precedence (Task 1.20B-A):
   - Precedence 1: Authoritative reconciliation/alias mappings + Canonical bill_id
     (guarded against contradictory substantive titles).
   - Precedence 2: Official Bill Number + Year + Chamber + Jurisdiction + State
     (honors disavowed historical baseline numbers from IdentityReconciliationRegistry
     and enforces a substantive title contradiction guard to prevent hijacking).
   - Precedence 3: Official Act Number + Year + Jurisdiction + State
     (guarded against contradictory official Bill numbers).
   - Precedence 4: Normalized Title + Year + Jurisdiction + State
     (STRICTLY BLOCKED if official Bill numbers or Act numbers contradict —
     fixes C-2 same-title distinct-bill collision!).
   - Precedence 5: Ambiguous / insufficient signals -> IDENTITY_UNCERTAIN
     (quarantined rather than merged).
   - Precedence 6: Distinct authoritative signals -> NEW_BILL.
3. Official identifiers and jurisdictional context ALWAYS take precedence over
   title similarity when they conflict.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Optional

from config.logging_config import get_logger
from knowledge.state_taxonomy import normalize_homoglyphs
from utils.state_normalizer import normalize_state

logger = get_logger(__name__)


class IdentityMatchStatus(str, Enum):
    EXACT_MATCH = "EXACT_MATCH"
    STRONG_MATCH = "STRONG_MATCH"
    IDENTITY_UNCERTAIN = "IDENTITY_UNCERTAIN"
    NEW_BILL = "NEW_BILL"


@dataclass
class BillIdentityMatch:
    """Result of attempting to match a candidate bill against known bills."""

    status: IdentityMatchStatus
    matched_bill_id: Optional[str] = None
    confidence: float = 0.0
    signals_matched: list[str] = field(default_factory=list)
    reason: str = ""
    evidence: dict[str, Any] = field(default_factory=dict)

    @property
    def is_duplicate(self) -> bool:
        """True if the candidate bill is an existing known bill."""
        return self.status in (IdentityMatchStatus.EXACT_MATCH, IdentityMatchStatus.STRONG_MATCH)

    @property
    def is_uncertain(self) -> bool:
        """True if identity could not be disambiguated with high confidence."""
        return self.status == IdentityMatchStatus.IDENTITY_UNCERTAIN

    @property
    def should_create_new(self) -> bool:
        """True only if confidently classified as a genuinely new bill."""
        return self.status == IdentityMatchStatus.NEW_BILL


_PUNCTUATION_RE = re.compile(r"[\.,;:\'\"\(\)\[\]\{\}\-_/\\|]")
_WHITESPACE_RE = re.compile(r"\s+")
_PREFIX_THE_RE = re.compile(r"^the\s+", re.IGNORECASE)
_BILL_ACT_SUFFIX_RE = re.compile(r",?\s*(?:bill|act)(?:,?\s*\d{4})?$", re.IGNORECASE)
_ACT_NUMBER_RE = re.compile(
    r"act\s*(?:no\.?\s*)?(\d+)(?:\s*(?:of|/)\s*(\d{4}))?", re.IGNORECASE
)
_SPECIFIC_BILL_NO_RE = re.compile(
    r"(?:(?:l\.?\s*[ac]\.?\s*)?bill\.?\s*no\.?\s*|^\s*#?)(\d+)", re.IGNORECASE
)
_BARE_YEAR_ONLY_BILL_RE = re.compile(r"^(?:l\.?\s*[ac]\.?\s*)?bill\s+of\s+\d{4}$", re.IGNORECASE)

# Boilerplate statutory tokens excluded when testing substantive title contradiction
_TITLE_BOILERPLATE_TOKENS = frozenset({
    "the", "of", "and", "for", "to", "in", "on", "by", "as", "with", "under",
    "bill", "act", "amendment", "amending", "second", "third", "fourth", "fifth",
    "sixth", "first", "no", "laws", "law", "provisions", "repeal", "state",
    "telangana", "kerala", "karnataka", "andhra", "pradesh", "india", "central",
})


def normalize_bill_title(title: Optional[str]) -> str:
    """
    Produce a canonical normalized representation of a legislative bill title.

    Transforms:
    - "The Finance Bill, 2024" -> "finance"
    - "  THE   BANKING LAWS (AMENDMENT) BILL,   2024  " -> "banking laws amendment"
    - Strips whitespace, accents, casing, and standard statutory boilerplate.
    """
    if not title:
        return ""

    normalized = normalize_homoglyphs(str(title))
    normalized = unicodedata.normalize("NFKD", normalized)
    normalized = normalized.strip().lower()
    normalized = _PREFIX_THE_RE.sub("", normalized)
    normalized = _PUNCTUATION_RE.sub(" ", normalized)
    normalized = _BILL_ACT_SUFFIX_RE.sub("", normalized)
    normalized = _WHITESPACE_RE.sub(" ", normalized).strip()
    return normalized


def extract_substantive_title_tokens(title: Optional[str]) -> set[str]:
    """Return substantive non-boilerplate tokens from a normalized title."""
    norm = normalize_bill_title(title)
    if not norm:
        return set()
    tokens = {
        tok
        for tok in norm.split()
        if len(tok) >= 2 and not tok.isdigit() and tok not in _TITLE_BOILERPLATE_TOKENS
    }
    return tokens


def title_token_similarity(title_a: Optional[str], title_b: Optional[str]) -> float:
    """
    Compute token overlap similarity (Szymkiewicz-Simpson / overlap coefficient)
    on substantive title tokens. Returns 1.0 when normalized titles are equal.
    """
    norm_a = normalize_bill_title(title_a)
    norm_b = normalize_bill_title(title_b)
    if not norm_a or not norm_b:
        return 1.0  # Cannot claim contradiction when one title is missing
    if norm_a == norm_b:
        return 1.0
    toks_a = extract_substantive_title_tokens(title_a)
    toks_b = extract_substantive_title_tokens(title_b)
    if not toks_a or not toks_b:
        # Fall back to all tokens if everything was boilerplate (e.g. "Appropriation Bill")
        all_a = set(norm_a.split())
        all_b = set(norm_b.split())
        if not all_a or not all_b:
            return 1.0
        return len(all_a & all_b) / float(min(len(all_a), len(all_b)))
    return len(toks_a & toks_b) / float(min(len(toks_a), len(toks_b)))


def _detect_primary_script(text: str) -> str:
    if re.search(r"[A-Za-z]", text):
        return "latin"
    if re.search(r"[\u0C80-\u0CFF]", text):
        return "kannada"
    if re.search(r"[\u0D00-\u0D7F]", text):
        return "malayalam"
    if re.search(r"[\u0C00-\u0C7F]", text):
        return "telugu"
    if re.search(r"[\u0900-\u097F]", text):
        return "devanagari"
    return "other"


def titles_substantively_contradict(title_a: Optional[str], title_b: Optional[str]) -> bool:
    """
    Return True when two same-script legislative titles clearly refer to
    different substantive bills (e.g., GST Second Amendment vs GHMC Amendment).

    Cross-script pairs (e.g., English vs Malayalam/Kannada translation of the
    same numbered bill) are NOT flagged as contradictory.
    """
    if not title_a or not title_b:
        return False
    norm_a = normalize_bill_title(title_a)
    norm_b = normalize_bill_title(title_b)
    if not norm_a or not norm_b or norm_a == norm_b:
        return False

    # Do not reject legitimate bilingual translations of the same bill number
    if _detect_primary_script(norm_a) != _detect_primary_script(norm_b):
        return False

    toks_a = extract_substantive_title_tokens(title_a)
    toks_b = extract_substantive_title_tokens(title_b)
    if not toks_a or not toks_b:
        return False

    overlap = len(toks_a & toks_b) / float(min(len(toks_a), len(toks_b)))
    return overlap < 0.30


def _parse_official_bill_number(raw_num: Optional[str]) -> Optional[str]:
    """
    Extract official numeric bill number ONLY if an actual bill number is present.
    Refuses placeholder strings like "L.A. Bill of 2026" (where "2026" is a year, not a bill number!).
    """
    text = str(raw_num or "").strip()
    if not text:
        return None
    if _BARE_YEAR_ONLY_BILL_RE.match(text):
        return None
    m = _SPECIFIC_BILL_NO_RE.search(text)
    if m:
        return m.group(1).lstrip("0") or "0"
    # Bare numeric or code pattern like "12 of 2024" or "TB-2026-001"
    m_of = re.match(r"^\s*(\d+)\s*(?:of|/)\s*\d{4}\s*$", text, re.IGNORECASE)
    if m_of:
        return m_of.group(1).lstrip("0") or "0"
    if text.isdigit():
        return text.lstrip("0") or "0"
    # Structured alphanumeric bill code (e.g. TB-2026-001)
    m_any = re.search(r"(\d+)", text)
    if m_any and not re.fullmatch(r"20\d{2}", m_any.group(1)):
        return text.lower()
    return None


def _parse_official_act_number(raw_act: Optional[str]) -> Optional[tuple[str, Optional[int]]]:
    text = str(raw_act or "").strip()
    if not text:
        return None
    m = _ACT_NUMBER_RE.search(text)
    if m:
        num = m.group(1).lstrip("0") or "0"
        yr = int(m.group(2)) if m.group(2) else None
        return (num, yr)
    return None


def _normalize_chamber(raw_chamber: Optional[str], raw_bill_num: Optional[str] = None) -> Optional[str]:
    bnum = str(raw_bill_num or "").lower()
    if re.search(r"\bl\.?\s*c\.?\b", bnum):
        return "vidhan_parishad"
    if re.search(r"\bl\.?\s*a\.?\b", bnum):
        return "vidhan_sabha"
    c = str(raw_chamber or "").strip().lower()
    if not c:
        return None
    if any(k in c for k in ("parishad", "council")):
        return "vidhan_parishad"
    if any(k in c for k in ("sabha", "assembly")):
        if "lok" in c:
            return "lok_sabha"
        if "rajya" in c:
            return "rajya_sabha"
        return "vidhan_sabha"
    return c


def extract_identity_signals(record: dict[str, Any]) -> dict[str, Any]:
    """
    Extract and normalize authoritative identity signals from a bill record.
    """
    raw_num = str(record.get("bill_number") or record.get("number") or "").strip()
    clean_num = _parse_official_bill_number(raw_num)

    year_val = record.get("year")
    if not year_val and record.get("introduction_date"):
        try:
            year_val = int(str(record["introduction_date"])[:4])
        except (ValueError, TypeError):
            year_val = None
    if not year_val and raw_num:
        ym = re.search(r"\b(20\d{2})\b", raw_num)
        if ym:
            year_val = int(ym.group(1))

    raw_j = record.get("jurisdiction")
    raw_jurisdiction = str(raw_j).lower().strip() if raw_j is not None and str(raw_j).strip() else "unknown"
    raw_state = record.get("state")
    clean_state = normalize_state(raw_state) if raw_state else None

    raw_title = str(record.get("title") or record.get("bill_title") or "")
    norm_title = normalize_bill_title(raw_title)

    house_val = _normalize_chamber(record.get("house") or record.get("chamber"), raw_num)
    act_parsed = _parse_official_act_number(record.get("act_number"))
    act_key: Optional[str] = None
    if act_parsed:
        a_num, a_yr = act_parsed
        eff_yr = a_yr or (int(year_val) if year_val else None)
        act_key = f"{a_num}-{eff_yr}" if eff_yr else a_num

    aliases = [str(a).strip().lower() for a in (record.get("aliases") or []) if str(a).strip()]
    canonical_id = record.get("canonical_bill_id")
    if canonical_id and str(canonical_id).strip().lower() not in aliases:
        aliases.append(str(canonical_id).strip().lower())

    disavowed: set[tuple[str, int]] = set()
    for d in record.get("disavowed_bill_numbers") or []:
        if isinstance(d, dict) and d.get("bill_number_digits") and d.get("year"):
            disavowed.add((str(d["bill_number_digits"]), int(d["year"])))

    return {
        "bill_id": record.get("bill_id") or record.get("id"),
        "canonical_bill_id": canonical_id,
        "aliases": aliases,
        "bill_number": clean_num,
        "raw_bill_number": raw_num or None,
        "act_number": act_key,
        "raw_act_number": record.get("act_number"),
        "year": int(year_val) if year_val else None,
        "jurisdiction": raw_jurisdiction,
        "state": clean_state,
        "house": house_val,
        "raw_title": raw_title.strip(),
        "norm_title": norm_title,
        "official_doc_id": record.get("official_source_id") or record.get("official_document_id") or record.get("doc_id"),
        "source_url": record.get("source_url") or record.get("url"),
        "pdf_url": record.get("pdf_url") or record.get("document_url"),
        "document_type": str(record.get("document_type") or "").upper() or None,
        "sponsoring_authority": record.get("sponsoring_authority") or record.get("department") or record.get("sponsor"),
        "disavowed_bill_numbers": disavowed,
    }


def evaluate_deduplication_decision(
    existing: dict[str, Any],
    candidate: dict[str, Any],
) -> tuple[bool, str, dict[str, Any]]:
    """
    Determine whether ``candidate`` is a genuine duplicate of ``existing`` within
    a feed or across feeds, returning ``(is_duplicate, reason, evidence)``.

    CRITICAL RULES (C-2 & C-3):
    1. Distinct official Bill numbers (same jurisdiction/state/year) -> NEVER duplicate,
       even when titles are 100% identical!
    2. Distinct official Act numbers -> NEVER duplicate!
    3. Identical authoritative identifiers (jurisdiction + state + chamber +
       bill_number + year) without conflicting Act number or contradictory title -> DUPLICATE.
    4. Normalized title alone is NEVER sufficient to merge records that carry
       distinct official identifiers.
    """
    e = extract_identity_signals(existing)
    c = extract_identity_signals(candidate)

    evidence: dict[str, Any] = {
        "existing_title": e["raw_title"],
        "candidate_title": c["raw_title"],
        "same_normalized_title": bool(e["norm_title"] and e["norm_title"] == c["norm_title"]),
        "existing_bill_number": e["raw_bill_number"],
        "candidate_bill_number": c["raw_bill_number"],
        "existing_bill_digits": e["bill_number"],
        "candidate_bill_digits": c["bill_number"],
        "existing_act_number": e["raw_act_number"],
        "candidate_act_number": c["raw_act_number"],
        "existing_year": e["year"],
        "candidate_year": c["year"],
        "jurisdiction": c["jurisdiction"],
        "state": c["state"],
        "existing_chamber": e["house"],
        "candidate_chamber": c["house"],
        "existing_doc_id": e["official_doc_id"],
        "candidate_doc_id": c["official_doc_id"],
        "existing_source_url": e["source_url"],
        "candidate_source_url": c["source_url"],
        "existing_doc_type": e["document_type"],
        "candidate_doc_type": c["document_type"],
    }

    # Different jurisdiction, state, year, or chamber -> distinct legislative entities
    if e["jurisdiction"] != c["jurisdiction"] or e["state"] != c["state"]:
        return False, "DIFFERENT_JURISDICTION_OR_STATE", evidence
    if e["year"] and c["year"] and e["year"] != c["year"]:
        return False, "DIFFERENT_LEGISLATIVE_YEAR", evidence
    if e["house"] and c["house"] and e["house"] != c["house"]:
        return False, "DIFFERENT_LEGISLATIVE_CHAMBER", evidence

    # Rule 1: Distinct official Bill numbers ALWAYS keep records separate
    if e["bill_number"] and c["bill_number"] and e["bill_number"] != c["bill_number"]:
        return False, "DISTINCT_OFFICIAL_BILL_NUMBERS", evidence

    # Rule 2: Distinct official Act numbers ALWAYS keep records separate
    if e["act_number"] and c["act_number"] and e["act_number"] != c["act_number"]:
        return False, "DISTINCT_OFFICIAL_ACT_NUMBERS", evidence

    # Rule 3: Matching official Bill Number + Year (same jurisdiction/state/chamber)
    if e["bill_number"] and c["bill_number"] and e["bill_number"] == c["bill_number"]:
        if e["year"] == c["year"]:
            if titles_substantively_contradict(e["raw_title"], c["raw_title"]):
                return False, "BILL_NUMBER_COLLISION_CONTRADICTORY_TITLE", evidence
            return True, "MATCHING_OFFICIAL_BILL_NUMBER_AND_YEAR", evidence

    # Rule 4: Matching official Act Number (when Bill numbers do not conflict)
    if e["act_number"] and c["act_number"] and e["act_number"] == c["act_number"]:
        if not titles_substantively_contradict(e["raw_title"], c["raw_title"]):
            return True, "MATCHING_OFFICIAL_ACT_NUMBER", evidence

    # Rule 5: Matching official source document ID + normalized title
    if (
        e["official_doc_id"]
        and c["official_doc_id"]
        and e["official_doc_id"] == c["official_doc_id"]
        and e["norm_title"] == c["norm_title"]
    ):
        return True, "MATCHING_OFFICIAL_SOURCE_DOCUMENT_ID", evidence

    # Rule 6: Fallback ONLY when BOTH records lack official Bill & Act numbers
    # AND match on title, year, document type, and PDF/source reference
    if (
        not e["bill_number"]
        and not c["bill_number"]
        and not e["act_number"]
        and not c["act_number"]
        and e["norm_title"]
        and e["norm_title"] == c["norm_title"]
        and e["year"] == c["year"]
        and e["document_type"] == c["document_type"]
    ):
        if e["pdf_url"] and c["pdf_url"] and e["pdf_url"] != c["pdf_url"]:
            return False, "DISTINCT_DOCUMENT_URLS_SAME_TITLE", evidence
        return True, "FALLBACK_IDENTICAL_UNNUMBERED_RECORD", evidence

    return False, "DISTINCT_RECORDS", evidence


class BillIdentityService:
    """
    Authoritative identity matching and deduplication service.

    Enforces official-identifier precedence, reconciliation disavowals, and
    substantive title contradiction guards to prevent both duplicate creation
    and historical identity hijacking.
    """

    def __init__(self, known_bills: Optional[dict[str, dict[str, Any]]] = None) -> None:
        self._known_bills: dict[str, dict[str, Any]] = known_bills or {}
        self._known_signals: dict[str, dict[str, Any]] = {}
        # Pre-indexed lookup maps
        self._id_index: dict[str, str] = {}
        self._number_year_jurisdiction_index: dict[tuple[str, int, str, Optional[str]], list[str]] = {}
        self._act_number_jurisdiction_index: dict[tuple[str, str, Optional[str]], list[str]] = {}
        self._norm_title_year_index: dict[tuple[str, int, str, Optional[str]], list[str]] = {}
        self._rebuild_indices()

    def set_known_bills(self, known_bills: dict[str, dict[str, Any]]) -> None:
        self._known_bills = known_bills
        self._rebuild_indices()

    def _rebuild_indices(self) -> None:
        self._known_signals.clear()
        self._id_index.clear()
        self._number_year_jurisdiction_index.clear()
        self._act_number_jurisdiction_index.clear()
        self._norm_title_year_index.clear()

        for b_id, rec in self._known_bills.items():
            sig = extract_identity_signals(rec)
            self._known_signals[b_id] = sig
            self._id_index[b_id.lower()] = b_id
            for alias in sig["aliases"]:
                self._id_index.setdefault(alias, b_id)

            if sig["bill_number"] and sig["year"]:
                key = (sig["bill_number"], sig["year"], sig["jurisdiction"], sig["state"])
                self._number_year_jurisdiction_index.setdefault(key, []).append(b_id)

            if sig["act_number"]:
                a_key = (sig["act_number"], sig["jurisdiction"], sig["state"])
                self._act_number_jurisdiction_index.setdefault(a_key, []).append(b_id)

            if sig["norm_title"] and sig["year"]:
                t_key = (sig["norm_title"], sig["year"], sig["jurisdiction"], sig["state"])
                self._norm_title_year_index.setdefault(t_key, []).append(b_id)

    def match_candidate(self, candidate: dict[str, Any]) -> BillIdentityMatch:
        """
        Evaluate a candidate bill record against all known bills following
        strict official-identifier precedence and anti-hijack guards.
        """
        c_sig = extract_identity_signals(candidate)
        c_id = c_sig["bill_id"]

        # Guard: Never silently classify unknown jurisdiction as a clean NEW_BILL
        if c_sig["jurisdiction"] not in ("central", "state"):
            return BillIdentityMatch(
                status=IdentityMatchStatus.IDENTITY_UNCERTAIN,
                matched_bill_id=None,
                confidence=0.0,
                signals_matched=[],
                reason="Unknown or missing jurisdiction — flagged IDENTITY_UNCERTAIN instead of silently assigning Central",
            )

        # ------------------------------------------------------------------
        # Precedence 1: Direct Canonical bill_id or Reconciled Alias Match
        # (Guarded against historical misnumbering / substantive title hijack)
        # ------------------------------------------------------------------
        if c_id and c_id.lower() in self._id_index:
            matched_id = self._id_index[c_id.lower()]
            k_sig = self._known_signals[matched_id]
            disavowed = (
                bool(c_sig["bill_number"] and c_sig["year"])
                and (c_sig["bill_number"], c_sig["year"]) in k_sig["disavowed_bill_numbers"]
            )
            title_conflict = titles_substantively_contradict(k_sig["raw_title"], c_sig["raw_title"])
            bill_num_conflict = (
                bool(c_sig["bill_number"] and k_sig["bill_number"])
                and c_sig["bill_number"] != k_sig["bill_number"]
            )

            if disavowed:
                logger.info(
                    "[C-3 Identity] Ignored disavowed bill_id collision '%s' for candidate '%s' (%s)",
                    matched_id,
                    c_sig["raw_title"],
                    c_sig["raw_bill_number"],
                )
            elif title_conflict and bill_num_conflict:
                return BillIdentityMatch(
                    status=IdentityMatchStatus.IDENTITY_UNCERTAIN,
                    matched_bill_id=matched_id,
                    confidence=0.25,
                    signals_matched=["bill_id_conflict"],
                    reason=(
                        f"bill_id '{matched_id}' collides with known record '{k_sig['raw_title']}' "
                        f"({k_sig['raw_bill_number']}) while candidate has contradictory bill number "
                        f"'{c_sig['raw_bill_number']}' and title '{c_sig['raw_title']}' — quarantined."
                    ),
                    evidence={"matched_id": matched_id, "known_title": k_sig["raw_title"], "candidate_title": c_sig["raw_title"]},
                )
            elif title_conflict:
                return BillIdentityMatch(
                    status=IdentityMatchStatus.IDENTITY_UNCERTAIN,
                    matched_bill_id=matched_id,
                    confidence=0.35,
                    signals_matched=["bill_id_title_conflict"],
                    reason=(
                        f"bill_id '{matched_id}' matches existing record '{k_sig['raw_title']}' "
                        f"but candidate title '{c_sig['raw_title']}' substantively contradicts it — "
                        "refusing identity hijack; flagged IDENTITY_UNCERTAIN."
                    ),
                    evidence={"matched_id": matched_id, "known_title": k_sig["raw_title"], "candidate_title": c_sig["raw_title"]},
                )
            else:
                return BillIdentityMatch(
                    status=IdentityMatchStatus.EXACT_MATCH,
                    matched_bill_id=matched_id,
                    confidence=1.0,
                    signals_matched=["bill_id"],
                    reason=f"Exact match on canonical/aliased bill_id '{matched_id}'",
                )

        # ------------------------------------------------------------------
        # Precedence 2: Official Bill Number + Year + Jurisdiction + State
        # (With chamber compatibility, disavowal check, and title guard)
        # ------------------------------------------------------------------
        if c_sig["bill_number"] and c_sig["year"]:
            num_key = (c_sig["bill_number"], c_sig["year"], c_sig["jurisdiction"], c_sig["state"])
            matched_ids = self._number_year_jurisdiction_index.get(num_key, [])
            compatible_matches: list[str] = []
            contradictory_matches: list[str] = []

            for m_id in matched_ids:
                k_sig = self._known_signals[m_id]
                # Skip explicitly disavowed historical baseline numbers
                if (c_sig["bill_number"], c_sig["year"]) in k_sig["disavowed_bill_numbers"]:
                    continue
                # Chamber mismatch -> distinct bill
                if c_sig["house"] and k_sig["house"] and c_sig["house"] != k_sig["house"]:
                    continue
                # Act number contradiction -> distinct bill
                if c_sig["act_number"] and k_sig["act_number"] and c_sig["act_number"] != k_sig["act_number"]:
                    contradictory_matches.append(m_id)
                    continue
                # Substantive title contradiction guard -> prevents C-3 identity hijacking!
                if titles_substantively_contradict(k_sig["raw_title"], c_sig["raw_title"]):
                    contradictory_matches.append(m_id)
                    continue
                compatible_matches.append(m_id)

            if len(compatible_matches) == 1:
                matched_id = compatible_matches[0]
                return BillIdentityMatch(
                    status=IdentityMatchStatus.EXACT_MATCH,
                    matched_bill_id=matched_id,
                    confidence=0.98,
                    signals_matched=["bill_number", "year", "jurisdiction", "state"],
                    reason=f"Exact match on official bill number '{c_sig['bill_number']}' and year {c_sig['year']}",
                )
            elif len(compatible_matches) > 1:
                return BillIdentityMatch(
                    status=IdentityMatchStatus.IDENTITY_UNCERTAIN,
                    matched_bill_id=None,
                    confidence=0.40,
                    signals_matched=["bill_number_multiple"],
                    reason=f"Official bill number '{c_sig['bill_number']}' ({c_sig['year']}) matched {len(compatible_matches)} known records — flagged IDENTITY_UNCERTAIN.",
                )
            elif contradictory_matches:
                m_id = contradictory_matches[0]
                k_sig = self._known_signals[m_id]
                return BillIdentityMatch(
                    status=IdentityMatchStatus.IDENTITY_UNCERTAIN,
                    matched_bill_id=m_id,
                    confidence=0.30,
                    signals_matched=["bill_number_title_conflict"],
                    reason=(
                        f"Official bill number '{c_sig['bill_number']}' ({c_sig['year']}) collided with "
                        f"'{m_id}' ('{k_sig['raw_title']}') whose title/Act number contradicts candidate "
                        f"'{c_sig['raw_title']}' — refusing hijack; flagged IDENTITY_UNCERTAIN."
                    ),
                    evidence={
                        "colliding_bill_id": m_id,
                        "known_title": k_sig["raw_title"],
                        "candidate_title": c_sig["raw_title"],
                        "bill_number": c_sig["raw_bill_number"],
                    },
                )

        # ------------------------------------------------------------------
        # Precedence 3: Official Act Number + Jurisdiction + State
        # ------------------------------------------------------------------
        if c_sig["act_number"]:
            a_key = (c_sig["act_number"], c_sig["jurisdiction"], c_sig["state"])
            act_matches = self._act_number_jurisdiction_index.get(a_key, [])
            valid_act_matches: list[str] = []
            for m_id in act_matches:
                k_sig = self._known_signals[m_id]
                if c_sig["bill_number"] and k_sig["bill_number"] and c_sig["bill_number"] != k_sig["bill_number"]:
                    continue
                if titles_substantively_contradict(k_sig["raw_title"], c_sig["raw_title"]):
                    continue
                valid_act_matches.append(m_id)
            if len(valid_act_matches) == 1:
                matched_id = valid_act_matches[0]
                return BillIdentityMatch(
                    status=IdentityMatchStatus.EXACT_MATCH,
                    matched_bill_id=matched_id,
                    confidence=0.96,
                    signals_matched=["act_number", "jurisdiction", "state"],
                    reason=f"Exact match on official Act number '{c_sig['raw_act_number']}'",
                )

        # ------------------------------------------------------------------
        # Precedence 4: Normalized Title + Year + Jurisdiction + State
        # STRICT RULE (C-2): Title similarity MUST NOT override contradictory
        # official Bill numbers or Act numbers!
        # ------------------------------------------------------------------
        if c_sig["norm_title"] and c_sig["year"]:
            title_key = (c_sig["norm_title"], c_sig["year"], c_sig["jurisdiction"], c_sig["state"])
            title_candidates = self._norm_title_year_index.get(title_key, [])
            compatible_title_matches: list[str] = []
            for m_id in title_candidates:
                k_sig = self._known_signals[m_id]
                # Official Bill number conflict -> NEVER merge by title! (C-2 protection)
                if c_sig["bill_number"] and k_sig["bill_number"] and c_sig["bill_number"] != k_sig["bill_number"]:
                    logger.info(
                        "[C-2 Identity] Refused title-only merge for '%s': candidate bill_number=%s != known '%s' bill_number=%s",
                        c_sig["raw_title"],
                        c_sig["bill_number"],
                        m_id,
                        k_sig["bill_number"],
                    )
                    continue
                # Official Act number conflict -> NEVER merge by title!
                if c_sig["act_number"] and k_sig["act_number"] and c_sig["act_number"] != k_sig["act_number"]:
                    continue
                # Chamber conflict -> NEVER merge by title!
                if c_sig["house"] and k_sig["house"] and c_sig["house"] != k_sig["house"]:
                    continue
                compatible_title_matches.append(m_id)

            if len(compatible_title_matches) == 1:
                matched_id = compatible_title_matches[0]
                return BillIdentityMatch(
                    status=IdentityMatchStatus.STRONG_MATCH,
                    matched_bill_id=matched_id,
                    confidence=0.90,
                    signals_matched=["norm_title", "year", "jurisdiction", "state"],
                    reason=f"Strong match on normalized title '{c_sig['norm_title']}' and year {c_sig['year']} (no conflicting official identifiers)",
                )
            elif len(compatible_title_matches) > 1:
                return BillIdentityMatch(
                    status=IdentityMatchStatus.IDENTITY_UNCERTAIN,
                    matched_bill_id=None,
                    confidence=0.45,
                    signals_matched=["norm_title_ambiguous_same_year"],
                    reason=(
                        f"Normalized title '{c_sig['norm_title']}' ({c_sig['year']}) matches "
                        f"{len(compatible_title_matches)} distinct known bills and candidate lacks a "
                        "disambiguating official bill/Act number — flagged IDENTITY_UNCERTAIN."
                    ),
                )

        # ------------------------------------------------------------------
        # Precedence 5: Ambiguity & Insufficient Signal Checks -> QUARANTINE
        # ------------------------------------------------------------------
        if c_sig["norm_title"] and not c_sig["year"]:
            matches: list[str] = []
            for (t, y, j, st), b_ids in self._norm_title_year_index.items():
                if t == c_sig["norm_title"] and j == c_sig["jurisdiction"] and st == c_sig["state"]:
                    matches.extend(b_ids)
            if len(matches) == 1:
                return BillIdentityMatch(
                    status=IdentityMatchStatus.IDENTITY_UNCERTAIN,
                    matched_bill_id=matches[0],
                    confidence=0.50,
                    signals_matched=["norm_title_only"],
                    reason="Title matches known bill but year is missing from candidate — flagged IDENTITY_UNCERTAIN to prevent duplicate",
                )
            elif len(matches) > 1:
                return BillIdentityMatch(
                    status=IdentityMatchStatus.IDENTITY_UNCERTAIN,
                    matched_bill_id=None,
                    confidence=0.30,
                    signals_matched=["norm_title_multiple"],
                    reason=f"Title matches {len(matches)} historical bills across different years — flagged IDENTITY_UNCERTAIN",
                )

        if not c_sig["norm_title"] and not c_sig["bill_number"]:
            return BillIdentityMatch(
                status=IdentityMatchStatus.IDENTITY_UNCERTAIN,
                matched_bill_id=None,
                confidence=0.0,
                signals_matched=[],
                reason="Insufficient identity signals: neither title nor bill number provided",
            )

        # ------------------------------------------------------------------
        # Precedence 6: Validated distinct authoritative signals -> NEW_BILL
        # ------------------------------------------------------------------
        return BillIdentityMatch(
            status=IdentityMatchStatus.NEW_BILL,
            matched_bill_id=None,
            confidence=0.95,
            signals_matched=["distinct_bill_number_or_title"],
            reason="Distinct authoritative signals confirm new legislative entity",
        )
