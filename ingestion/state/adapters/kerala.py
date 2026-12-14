"""
ingestion/state/adapters/kerala.py
==================================
Source adapter for the Kerala Legislative Assembly (Niyamasabha).
Official portal: https://niyamasabha.nic.in (and legacy https://niyamasabha.org).
"""

from __future__ import annotations

import re
from typing import Any, Optional
import urllib.parse
from bs4 import BeautifulSoup

from config.logging_config import get_logger
from ingestion.parliament.connector import ParliamentConnector
from ingestion.state.base_adapter import BaseStateSourceAdapter
from knowledge.state_taxonomy import normalize_homoglyphs
from schemas.bill import BillHouse
from schemas.state_source import StateBillSource
from utils.text_utils import clean_text

logger = get_logger(__name__)


class KeralaSourceAdapter(BaseStateSourceAdapter):
    """
    Adapter for scraping and parsing bills from the official Kerala Legislative Assembly portal.
    Supports both the current 16th KLA niyamasabha.org tables (bills_pub.htm & bills-psd.htm)
    and legacy niyamasabha.nic.in table formats.
    """

    def __init__(
        self,
        source: Optional[StateBillSource] = None,
        connector: Optional[ParliamentConnector] = None,
    ) -> None:
        if source is None:
            source = StateBillSource(
                state="Kerala",
                legislature="Kerala Legislative Assembly",
                source_name="kerala_niyamasabha",
                base_url="https://niyamasabha.org",
                listing_url="https://niyamasabha.org/codes/bills_pub.htm",
                detail_url_pattern="https://niyamasabha.org/codes/{page}",
                document_url_pattern="https://niyamasabha.org/codes/{file_path}",
                source_type="html_table",
                house=BillHouse.VIDHAN_SABHA,
            )
        super().__init__(source=source, connector=connector)

    def parse_published_16kla_html(
        self,
        html_content: str,
        source_url: Optional[str] = None,
        passed_map: Optional[dict[str, dict[str, Any]]] = None,
        target_year: Optional[int] = None,
        limit: Optional[int] = None,
    ) -> list[dict[str, Any]]:
        """
        Parse the official 16th KLA Bills Published table (niyamasabha.org/codes/bills_pub.htm).

        Strictly separates publication_date from introduction_date and passage_date
        (merged from bills-psd.htm when passed_map is provided).
        """
        url = source_url or self.source.listing_url
        soup = BeautifulSoup(html_content, "html.parser")
        bills: list[dict[str, Any]] = []
        passed_lookup = passed_map or {}

        for table in soup.find_all("table"):
            rows = table.find_all("tr")
            if len(rows) < 3 or "bill" not in table.get_text().lower():
                continue

            for tr in rows:
                tds = tr.find_all("td")
                if len(tds) < 3:
                    continue

                bill_no_raw = clean_text(tds[0].get_text())
                if not bill_no_raw.isdigit():
                    continue

                anchors = tds[1].find_all("a", href=True)
                eng_title = None
                eng_pdf = None
                mal_title = None
                mal_pdf = None

                for a in anchors:
                    a_txt = clean_text(normalize_homoglyphs(a.get_text(" ", strip=True)))
                    a_href = a.get("href", "").strip()
                    abs_pdf = (
                        a_href
                        if a_href.startswith("http")
                        else urllib.parse.urljoin(url, urllib.parse.quote(a_href, safe="/:%?=&-_.~"))
                    ) if a_href and not a_href.lower().startswith("javascript") else None

                    if re.search(r"[A-Za-z]{4,}", a_txt):
                        if not eng_title:
                            eng_title = a_txt
                            eng_pdf = abs_pdf
                    elif a_txt:
                        if not mal_title:
                            mal_title = a_txt
                            mal_pdf = abs_pdf

                title_text = eng_title or mal_title
                if not title_text:
                    continue

                # Clean ALL-CAPS titles to readable title case if fully uppercase ASCII
                if eng_title and eng_title.isupper():
                    title_text = self._title_case_legislative(eng_title)

                # Extract publication date(s) from col 2 — NEVER treat as introduction_date
                date_col_text = clean_text(tds[2].get_text(" ", strip=True))
                pub_dates = [
                    self._format_date(m.group(0))
                    for m in re.finditer(r"\d{1,2}[./\-]\d{1,2}[./\-]\d{4}", date_col_text)
                ]
                pub_dates = [d for d in pub_dates if d]
                publication_date = min(pub_dates) if pub_dates else None

                # Merge introduction & passing dates from bills-psd.htm if passed
                passed_info = passed_lookup.get(bill_no_raw, {})
                intro_date = passed_info.get("introduction_date")
                passage_date = passed_info.get("passage_date")

                year_match = re.search(r"\b(20\d\d)\b", title_text)
                if not year_match and (intro_date or publication_date):
                    year_match = re.search(r"^(20\d\d)", intro_date or publication_date or "")
                bill_year = int(year_match.group(1)) if year_match else None
                if target_year and bill_year and bill_year != target_year:
                    continue

                status = "passed" if passage_date else ("introduced" if intro_date else "published")
                formatted_bill_no = f"Bill No. {bill_no_raw} of {bill_year}" if bill_year else f"Bill No. {bill_no_raw}"

                record = {
                    "bill_id": f"kerala-16kla-bill-{bill_no_raw}-{bill_year or '2026'}",
                    "title": title_text,
                    "bill_number": formatted_bill_no,
                    "year": bill_year,
                    "jurisdiction": "state",
                    "state": self.source.state,
                    "legislature": self.source.legislature,
                    "house": self.source.house.value,
                    "url": url,
                    "source_url": url,
                    "pdf_url": eng_pdf or mal_pdf,
                    "publication_date": publication_date,
                    "introduction_date": intro_date,
                    "passage_date": passage_date,
                    "assent_date": None,
                    "status": status,
                    "language": "en" if eng_title else "ml",
                    "source_name": self.source.source_name,
                    "authority_name": "Kerala Legislative Assembly (16th KLA)",
                }
                bills.append(record)
                if limit and len(bills) >= limit:
                    return bills

            if bills:
                break

        logger.info("Extracted %d bills from Kerala 16th KLA bills_pub.htm", len(bills))
        return bills

    def parse_passed_16kla_html(self, html_content: str) -> dict[str, dict[str, Any]]:
        """Parse 16th KLA Bills as Passed table (bills-psd.htm) keyed by Bill No."""
        soup = BeautifulSoup(html_content, "html.parser")
        passed: dict[str, dict[str, Any]] = {}
        for table in soup.find_all("table"):
            rows = table.find_all("tr")
            if len(rows) < 3 or "bill" not in table.get_text().lower():
                continue
            for tr in rows:
                tds = tr.find_all("td")
                if len(tds) < 6:
                    continue
                sl = clean_text(tds[0].get_text())
                if not sl.isdigit():
                    continue
                bill_no = clean_text(tds[2].get_text())
                if not bill_no.isdigit():
                    continue
                intro_d = self._format_date(clean_text(tds[3].get_text()))
                pass_d = self._format_date(clean_text(tds[5].get_text()))
                passed[bill_no] = {
                    "introduction_date": intro_d,
                    "passage_date": pass_d,
                    "session": clean_text(tds[4].get_text()) or None,
                }
            if passed:
                break
        return passed

    @staticmethod
    def _title_case_legislative(raw: str) -> str:
        """Convert ALL-CAPS legislative title to clean title case preserving acronyms."""
        acronyms = {"SARAL", "GST", "KLA", "IT", "ITES", "VAT", "RERA", "PSC", "MSME"}
        minor = {"of", "and", "the", "to", "in", "for", "on", "by", "as", "under", "at", "from", "with"}
        words = raw.split()
        out = []
        for idx, w in enumerate(words):
            stripped = re.sub(r"[^A-Za-z]", "", w)
            if stripped.upper() in acronyms:
                out.append(w.upper())
            elif idx > 0 and stripped.lower() in minor and not w.startswith("("):
                out.append(w.lower())
            else:
                # Preserve parenthesized prefix e.g. (AMENDMENT) -> (Amendment)
                out.append(re.sub(r"[A-Za-z]+", lambda m: m.group(0).capitalize(), w))
        return " ".join(out)

    async def discover_bills(
        self,
        year: Optional[int] = None,
        limit: Optional[int] = None,
        category_url: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        """
        Discover Kerala bills by fetching the bill listing page.
        """
        target_url = category_url or self.source.listing_url
        logger.info("Discovering Kerala bills from %s", target_url)

        content = await self.connector.fetch(target_url)
        if not content or not isinstance(content, str):
            logger.warning("Empty response received from %s", target_url)
            return []

        return self.parse_listing_html(content, source_url=target_url, target_year=year, limit=limit)

    def parse_listing_html(
        self,
        html_content: str,
        source_url: Optional[str] = None,
        target_year: Optional[int] = None,
        limit: Optional[int] = None,
    ) -> list[dict[str, Any]]:
        """
        Parse table rows or anchor listings from Kerala Legislative Assembly HTML.
        """
        url = source_url or self.source.listing_url
        soup = BeautifulSoup(html_content, "html.parser")
        bills: list[dict[str, Any]] = []

        # 1. First attempt: Look for structured table (id='billsinformation' or class='table')
        tables = soup.find_all("table")
        for table in tables:
            rows = table.find_all("tr")
            for tr in rows:
                cols = tr.find_all("td")
                if len(cols) < 3:
                    continue

                # Col 0: Sl No, Col 1: Bill No, Col 2: Short Title
                col0_text = clean_text(cols[0].get_text())
                col1_text = clean_text(cols[1].get_text())

                # Skip header / empty details
                if "no details" in col0_text.lower() or "no details" in col1_text.lower():
                    continue

                bill_no_raw = col1_text if col1_text else col0_text
                title_col = cols[2] if len(cols) > 2 else cols[1]
                title_text = clean_text(title_col.get_text())

                if not title_text or "bill" not in title_text.lower():
                    continue

                # Col 3: Date of Introduction, Col 4: Assent Date
                intro_raw = clean_text(cols[3].get_text()) if len(cols) > 3 else ""
                assent_raw = clean_text(cols[4].get_text()) if len(cols) > 4 else ""

                intro_date = self._format_date(intro_raw)
                assent_date = self._format_date(assent_raw)

                # PDF Link in Bill column (col 5) or title column
                pdf_url = None
                for col_idx in [5, 2, 1]:
                    if len(cols) > col_idx:
                        anchor = cols[col_idx].find("a")
                        if anchor and anchor.get("href"):
                            raw_href = anchor.get("href").strip()
                            if raw_href and not raw_href.startswith("javascript"):
                                pdf_url = (
                                    raw_href
                                    if raw_href.startswith("http")
                                    else urllib.parse.urljoin(url, raw_href)
                                )
                                break

                # Extract year
                year_match = re.search(r"\b(20\d\d)\b", title_text)
                if not year_match and intro_date:
                    year_match = re.search(r"^(20\d\d)", intro_date)
                bill_year = int(year_match.group(1)) if year_match else None

                if target_year and bill_year and bill_year != target_year:
                    continue

                status = "passed_both"
                if assent_date:
                    status = "assented"
                elif "billview/2" in url:
                    status = "introduced"
                elif "billview/5" in url:
                    status = "assented"

                formatted_bill_no = f"Bill No. {bill_no_raw}" if bill_no_raw.isdigit() else bill_no_raw
                if bill_year and formatted_bill_no and " of " not in formatted_bill_no:
                    formatted_bill_no = f"{formatted_bill_no} of {bill_year}"

                record = {
                    "title": title_text,
                    "bill_number": formatted_bill_no,
                    "year": bill_year,
                    "state": self.source.state,
                    "legislature": self.source.legislature,
                    "house": self.source.house.value,
                    "url": url,
                    "source_url": url,
                    "pdf_url": pdf_url,
                    "introduction_date": intro_date,
                    "assent_date": assent_date,
                    "status": status,
                    "source_name": self.source.source_name,
                }

                if not any(b["title"] == record["title"] for b in bills):
                    bills.append(record)
                    if limit and len(bills) >= limit:
                        return bills

        # 2. Fallback: Parse anchor links or list items
        if not bills:
            anchors = soup.find_all("a")
            for a in anchors:
                text = clean_text(a.get_text())
                href = a.get("href", "").strip()

                if "bill" not in text.lower():
                    continue

                # Pattern: The [Name] Bill, [Year] (Bill No. [N] of [Year])
                m = re.search(
                    r"^(.*?Bill(?:,\s*\d{4})?)\s*(?:\((.*?Bill\s*No\.?\s*(\d+)\s*(?:of\s*(\d{4}))?)\))?",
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

                record = {
                    "title": title_clean,
                    "bill_number": full_bill_no or (f"Bill No. {m.group(3)}" if m.group(3) else None),
                    "year": bill_year,
                    "state": self.source.state,
                    "legislature": self.source.legislature,
                    "house": self.source.house.value,
                    "url": url,
                    "source_url": url,
                    "pdf_url": doc_url,
                    "status": "passed_both" if "passed" in url.lower() or "passed" in text.lower() else "introduced",
                    "source_name": self.source.source_name,
                }

                if not any(b["title"] == record["title"] for b in bills):
                    bills.append(record)
                    if limit and len(bills) >= limit:
                        break

        logger.info("Extracted %d bills from Kerala Niyamasabha portal listing", len(bills))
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
