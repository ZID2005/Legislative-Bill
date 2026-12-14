"""
ingestion/state/adapters/telangana.py
=====================================
Source adapter for the Telangana Legislature (Assembly & Council).
Official portal: https://legislature.telangana.gov.in.

Task 1.20B-A (C-2):
- Replaces title-only deduplication with authoritative legislative identity
  resolution combining jurisdiction, chamber, official Bill number, legislative
  year, official Act number, official source identifier, source URL, and
  document type.
- Preserves original official titles and all authoritative identifiers/URLs.
- Retains distinct same-title bills (e.g., L.A. Bill No. 26 of 2026 vs
  L.A. Bill No. 1 of 2026 / Act No. 3 of 2026, both titled "The Telangana
  Municipalities (Fourth Amendment) Bill, 2026").
- Logs every deduplication decision (both KEEP_SEPARATE and DEDUPLICATED) with
  its matching evidence and exposes ``last_dedup_decisions`` for auditability.
"""

from __future__ import annotations

import hashlib
import re
import urllib.parse
from typing import Any, Optional

from bs4 import BeautifulSoup

from config.logging_config import get_logger
from ingestion.parliament.connector import ParliamentConnector
from ingestion.state.base_adapter import BaseStateSourceAdapter
from schemas.bill import BillHouse
from schemas.state_source import StateBillSource
from services.monitoring.bill_identity import (
    evaluate_deduplication_decision,
    normalize_bill_title,
)
from utils.text_utils import clean_text

logger = get_logger(__name__)

_ACT_NO_RE = re.compile(r"(Act\s*No\.?\s*\d+\s*of\s*\d{4})", re.IGNORECASE)


def _extract_official_source_id(pdf_url: Optional[str], sl_no: Optional[str], bill_no: Optional[str]) -> Optional[str]:
    """Derive a stable official source reference identifier from document URL or row keys."""
    if pdf_url:
        parsed = urllib.parse.urlparse(pdf_url)
        qs = urllib.parse.parse_qs(parsed.query)
        q_val = qs.get("q", [None])[0]
        if q_val:
            return f"ts-preview:{hashlib.sha256(q_val.encode('utf-8')).hexdigest()[:16]}"
        path_part = parsed.path.strip("/")
        if path_part:
            return f"ts-doc:{path_part}"
    if bill_no:
        return f"ts-bill:{re.sub(r'[^a-z0-9]+', '-', bill_no.lower()).strip('-')}"
    if sl_no and sl_no.isdigit():
        return f"ts-row:{sl_no}"
    return None


def _derive_document_type(title: str, act_number: Optional[str]) -> str:
    low = (title or "").lower()
    if "amendment" in low and "bill" in low:
        return "AMENDMENT_BILL"
    if "bill" in low:
        return "BILL"
    if act_number or "act" in low:
        return "ACT"
    return "BILL"


class TelanganaSourceAdapter(BaseStateSourceAdapter):
    """
    Adapter for scraping and parsing bills from the official Telangana Legislature portal.
    """

    def __init__(
        self,
        source: Optional[StateBillSource] = None,
        connector: Optional[ParliamentConnector] = None,
        house: BillHouse = BillHouse.VIDHAN_SABHA,
    ) -> None:
        if source is None:
            source = StateBillSource(
                state="Telangana",
                legislature=(
                    "Telangana Legislative Assembly"
                    if house == BillHouse.VIDHAN_SABHA
                    else "Telangana Legislative Council"
                ),
                source_name="telangana_assembly" if house == BillHouse.VIDHAN_SABHA else "telangana_council",
                base_url="https://legislature.telangana.gov.in",
                listing_url="https://legislature.telangana.gov.in/billsActs",
                detail_url_pattern="https://legislature.telangana.gov.in/assembly",
                document_url_pattern="https://legislature.telangana.gov.in/documents/{file_name}",
                source_type="html_table",
                house=house,
            )
        super().__init__(source=source, connector=connector)
        # Auditable log of deduplication decisions from the most recent parse
        self.last_dedup_decisions: list[dict[str, Any]] = []

    async def discover_bills(
        self,
        year: Optional[int] = None,
        limit: Optional[int] = None,
        session_url: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        """
        Discover Telangana bills by fetching the legislative business page.
        """
        target_url = session_url or self.source.listing_url
        logger.info("Discovering Telangana bills from %s", target_url)

        content = await self.connector.fetch(target_url)
        if not content or not isinstance(content, str):
            logger.warning("Empty response received from %s", target_url)
            return []

        return self.parse_listing_html(content, source_url=target_url, target_year=year, limit=limit)

    def _check_and_log_dedup(
        self,
        bills: list[dict[str, Any]],
        candidate: dict[str, Any],
    ) -> bool:
        """
        Check ``candidate`` against already-extracted ``bills`` using
        authoritative legislative identity resolution (NEVER title alone).

        Returns True if ``candidate`` is a genuine duplicate (should be skipped),
        False if it is a distinct record (should be retained).
        Logs every same-title separation and every deduplication with evidence.
        """
        cand_norm_title = normalize_bill_title(candidate.get("title"))

        for existing in bills:
            is_dup, reason, evidence = evaluate_deduplication_decision(existing, candidate)
            same_title = bool(
                cand_norm_title and cand_norm_title == normalize_bill_title(existing.get("title"))
            )
            if is_dup:
                decision = {
                    "action": "DEDUPLICATED",
                    "reason": reason,
                    "evidence": evidence,
                }
                self.last_dedup_decisions.append(decision)
                logger.info(
                    "[Telangana Dedup] DEDUPLICATED (%s): bill=%r (%s, act=%s) matched existing=%r (%s, act=%s)",
                    reason,
                    candidate.get("title"),
                    candidate.get("bill_number"),
                    candidate.get("act_number"),
                    existing.get("title"),
                    existing.get("bill_number"),
                    existing.get("act_number"),
                )
                return True
            elif same_title:
                decision = {
                    "action": "KEEP_SEPARATE",
                    "reason": reason,
                    "evidence": evidence,
                }
                self.last_dedup_decisions.append(decision)
                logger.info(
                    "[Telangana Dedup] KEEP_SEPARATE (%s): identical title %r retained separately "
                    "(existing=%s / %s vs candidate=%s / %s)",
                    reason,
                    candidate.get("title"),
                    existing.get("bill_number"),
                    existing.get("act_number"),
                    candidate.get("bill_number"),
                    candidate.get("act_number"),
                )

        return False

    def parse_listing_html(
        self,
        html_content: str,
        source_url: Optional[str] = None,
        target_year: Optional[int] = None,
        limit: Optional[int] = None,
    ) -> list[dict[str, Any]]:
        """
        Parse table rows or bill items from Telangana Legislature HTML.
        Detects the portal's soft-404 ('Invalid URL, Kindly enter correct URL.')
        and raises RuntimeError instead of silently returning zero records.
        """
        self.last_dedup_decisions = []

        if html_content and "invalid url, kindly enter correct url" in html_content.lower():
            raise RuntimeError(
                "Telangana portal returned soft-404 ('Invalid URL, Kindly enter correct URL.') — "
                "homepage session cookie and Referer header are required."
            )

        url = source_url or self.source.listing_url
        soup = BeautifulSoup(html_content, "html.parser")
        bills: list[dict[str, Any]] = []

        # 1. Structured table (official 6-7 column billsActs table or legacy 2+ col table)
        tables = soup.find_all("table")
        for table in tables:
            rows = table.find_all("tr")
            for tr in rows:
                cols = tr.find_all("td")
                if len(cols) < 2:
                    continue

                col0_text = clean_text(cols[0].get_text())
                col1_text = clean_text(cols[1].get_text())

                # Skip non-bill rows
                text_block = f"{col0_text} {col1_text}"
                if "bill" not in text_block.lower():
                    continue

                # Official billsActs format: col0=SlNo, col1=English+Telugu+Urdu title+(L.A. Bill No.X of YYYY)
                bill_no: Optional[str] = None
                title_text = col1_text
                la_in_col1 = re.search(
                    r"\((L\.?\s*[AC]\.?\s*BILL\.?\s*NO\.?\s*\d+\s*OF\s*\d{4})\)",
                    col1_text,
                    re.IGNORECASE,
                )
                if col0_text.isdigit() and la_in_col1:
                    bill_no = re.sub(r"\s+", " ", la_in_col1.group(1)).strip()
                    eng_part = col1_text[: la_in_col1.start()].strip()
                    if eng_part:
                        title_text = (
                            self._title_case_legislative(eng_part)
                            if eng_part.isupper()
                            else eng_part
                        )
                elif re.search(r"\b(?:L\.A\.|L\.C\.|Bill\s*No\.?)\b", col0_text, re.IGNORECASE):
                    bill_no = col0_text
                    title_text = col1_text
                elif re.search(r"\b(?:L\.A\.|L\.C\.|Bill\s*No\.?)\b", col1_text, re.IGNORECASE):
                    if len(cols) > 2 and "bill" in clean_text(cols[2].get_text()).lower():
                        bill_no = col1_text
                        title_text = clean_text(cols[2].get_text())

                # Detect chamber accurately from bill number prefix (L.C. vs L.A.)
                if bill_no and re.search(r"\bL\.?\s*C\.?\b", bill_no, re.IGNORECASE):
                    chamber_val = BillHouse.VIDHAN_PARISHAD.value
                    legislature_name = "Telangana Legislative Council"
                else:
                    chamber_val = self.source.house.value
                    legislature_name = self.source.legislature

                # Find document link(s)
                pdf_url = None
                for c in cols:
                    anchor = c.find("a")
                    if anchor and anchor.get("href"):
                        raw_href = anchor.get("href").strip()
                        if raw_href and not raw_href.startswith("javascript"):
                            pdf_url = (
                                raw_href
                                if raw_href.startswith("http")
                                else urllib.parse.urljoin(url, raw_href)
                            )
                            break

                # Parse distinct legislative dates + official Act number from Gazette col (col6)
                intro_date = None
                passage_date = None
                assent_date = None
                gazette_date = None
                act_number: Optional[str] = None
                is_official_bills_acts_row = bool(len(cols) >= 6 and col0_text.isdigit() and la_in_col1)
                if is_official_bills_acts_row:
                    intro_date = self._format_date(clean_text(cols[2].get_text()))
                    pass_asm = self._format_date(clean_text(cols[3].get_text()))
                    pass_cnl = self._format_date(clean_text(cols[4].get_text()))
                    passage_date = pass_cnl or pass_asm
                    assent_date = self._format_date(clean_text(cols[5].get_text()))
                    if len(cols) > 6:
                        col6_text = clean_text(cols[6].get_text())
                        gazette_date = self._format_date(col6_text)
                        act_m = _ACT_NO_RE.search(col6_text)
                        if act_m:
                            act_number = re.sub(r"\s+", " ", act_m.group(1)).strip()
                            # Normalize "Act No.3 of 2026" -> "Act No. 3 of 2026"
                            act_number = re.sub(r"(?i)Act\s*No\.?\s*(\d+)", r"Act No. \1", act_number)
                else:
                    dates_found = []
                    for c in cols:
                        txt = clean_text(c.get_text())
                        if not act_number:
                            act_m = _ACT_NO_RE.search(txt)
                            if act_m:
                                act_number = re.sub(r"(?i)Act\s*No\.?\s*(\d+)", r"Act No. \1", re.sub(r"\s+", " ", act_m.group(1)).strip())
                        d_parsed = self._format_date(txt)
                        if d_parsed:
                            dates_found.append(d_parsed)
                    intro_date = dates_found[0] if len(dates_found) > 0 else None
                    assent_date = dates_found[1] if len(dates_found) > 1 else None

                # Extract year
                year_match = re.search(r"\b(20\d\d)\b", title_text)
                if not year_match and bill_no:
                    year_match = re.search(r"\b(20\d\d)\b", bill_no)
                if not year_match and intro_date:
                    year_match = re.search(r"^(20\d\d)", intro_date)
                bill_year = int(year_match.group(1)) if year_match else None

                if target_year and bill_year and bill_year != target_year:
                    continue

                if is_official_bills_acts_row:
                    if gazette_date:
                        status = "notified"
                    elif assent_date:
                        status = "assented"
                    elif passage_date or "passed" in text_block.lower():
                        status = "passed_both"
                    else:
                        status = "introduced"
                else:
                    status = "passed_both" if assent_date or "passed" in text_block.lower() else "introduced"

                official_source_id = _extract_official_source_id(pdf_url, col0_text, bill_no)
                doc_type = _derive_document_type(title_text, act_number)

                record: dict[str, Any] = {
                    "title": title_text,
                    "bill_number": bill_no or (f"L.A. Bill of {bill_year}" if bill_year else "L.A. Bill"),
                    "act_number": act_number,
                    "official_source_id": official_source_id,
                    "document_type": doc_type,
                    "year": bill_year,
                    "jurisdiction": "state",
                    "state": self.source.state,
                    "legislature": legislature_name,
                    "house": chamber_val,
                    "url": url,
                    "source_url": url,
                    "pdf_url": pdf_url,
                    "introduction_date": intro_date,
                    "passage_date": passage_date,
                    "assent_date": assent_date,
                    "gazette_date": gazette_date,
                    "status": status,
                    "source_name": self.source.source_name,
                    "authority_name": legislature_name,
                }

                if not self._check_and_log_dedup(bills, record):
                    bills.append(record)
                    if limit and len(bills) >= limit:
                        return bills

        # 2. Fallback: Parse anchors (also using robust multi-field deduplication!)
        if not bills:
            anchors = soup.find_all("a")
            for a in anchors:
                text = clean_text(a.get_text())
                href = a.get("href", "").strip()

                if "bill" not in text.lower():
                    continue

                m = re.search(
                    r"^(.*?Bill(?:,\s*\d{4})?)\s*(?:\(((?:L\.?[AC]\.?\s*)?Bill\.?\s*No\.?\s*(\d+)\s*(?:of\s*(\d{4}))?)\))?",
                    text,
                    re.IGNORECASE,
                )
                if not m:
                    continue

                title_clean = clean_text(m.group(1))
                full_bill_no = clean_text(m.group(2)) if m.group(2) else None
                raw_year = m.group(4) if m.group(4) else None

                if not raw_year:
                    ym = re.search(r"\b(20\d\d)\b", title_clean)
                    raw_year = ym.group(1) if ym else None

                bill_year = int(raw_year) if raw_year else None
                if target_year and bill_year and bill_year != target_year:
                    continue

                doc_url = None
                if href and not href.startswith("javascript"):
                    doc_url = href if href.startswith("http") else urllib.parse.urljoin(url, href)

                act_m = _ACT_NO_RE.search(text)
                act_number = (
                    re.sub(r"(?i)Act\s*No\.?\s*(\d+)", r"Act No. \1", re.sub(r"\s+", " ", act_m.group(1)).strip())
                    if act_m
                    else None
                )
                resolved_bill_no = full_bill_no or (f"L.A. Bill No. {m.group(3)}" if m.group(3) else None)
                official_source_id = _extract_official_source_id(doc_url, None, resolved_bill_no)

                record = {
                    "title": title_clean,
                    "bill_number": resolved_bill_no,
                    "act_number": act_number,
                    "official_source_id": official_source_id,
                    "document_type": _derive_document_type(title_clean, act_number),
                    "year": bill_year,
                    "jurisdiction": "state",
                    "state": self.source.state,
                    "legislature": self.source.legislature,
                    "house": self.source.house.value,
                    "url": url,
                    "source_url": url,
                    "pdf_url": doc_url,
                    "status": "passed_both" if "passed" in text.lower() or "passed" in url.lower() else "introduced",
                    "source_name": self.source.source_name,
                    "authority_name": self.source.legislature,
                }

                if not self._check_and_log_dedup(bills, record):
                    bills.append(record)
                    if limit and len(bills) >= limit:
                        break

        logger.info(
            "Extracted %d bills from Telangana Legislature listing (%d dedup decisions logged)",
            len(bills),
            len(self.last_dedup_decisions),
        )
        return bills

    @staticmethod
    def _format_date(raw_date: str) -> Optional[str]:
        """Convert DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY into YYYY-MM-DD."""
        if not raw_date:
            return None
        m = re.search(r"(\d{1,2})[./\-](\d{1,2})[./\-](\d{4})", raw_date)
        if m:
            d, mth, y = m.groups()
            return f"{y}-{int(mth):02d}-{int(d):02d}"
        return None

    @staticmethod
    def _title_case_legislative(raw: str) -> str:
        """Convert ALL-CAPS legislative title to readable title case preserving acronyms."""
        acronyms = {"GST", "VAT", "RERA", "IT", "ITES", "MSME", "L.A.", "L.C.", "GHMC"}
        minor = {"of", "and", "the", "to", "in", "for", "on", "by", "as", "under", "at", "from", "with"}
        words = raw.split()
        out = []
        for idx, w in enumerate(words):
            stripped = re.sub(r"[^A-Za-z.]", "", w)
            if stripped.upper() in acronyms:
                out.append(w.upper())
            elif idx > 0 and stripped.lower() in minor and not w.startswith("("):
                out.append(w.lower())
            else:
                out.append(re.sub(r"[A-Za-z]+", lambda m: m.group(0).capitalize(), w))
        return " ".join(out)
