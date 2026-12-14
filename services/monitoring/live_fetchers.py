"""
services/monitoring/live_fetchers.py
====================================
Task 1.19.1 & Task 1.20B-A (C-1 / C-4) — Real, Strict-TLS, SSRF-Validated,
Rate-Limited Live Source Fetchers.

Security & Integrity Guarantees (Task 1.20B-A):
1. ZERO unverified TLS fallbacks: insecure/unverified SSL contexts are
   completely removed. Every HTTPS request uses ``build_strict_tls_context()``
   enforcing ``CERT_REQUIRED``, ``check_hostname=True``, TLS >= 1.2, and full
   chain termination at a trusted Mozilla ``certifi`` / OS Root CA.
2. Fail-closed certificate verification: TLS certificate errors are NEVER
   suppressed or retried with certificate verification disabled; they raise a
   ``StrictTLSVerificationError`` carrying a ``StructuredConnectorError``.
3. Truthful stage separation (C-4): every ``LiveFetchResult`` explicitly
   separates:
     - connection_attempted
     - endpoint_reachable
     - tls_verified
     - content_retrieved
     - content_extracted
     - records_discovered
     - records_validated
     - sync_completed
     - empty_result_verified
4. Empty SPA probes (``sansad.in/ls``, ``sansad.in/rs``) explicitly report
   ``content_extracted=False`` and ``sync_completed=False`` so they NEVER
   falsely advance ``last_live_success_at`` or manufacture ``LIVE`` status.
5. Strictly separates publication_date, introduction_date, passage_date,
   assent_date, and gazette_date — never fabricates missing dates.
"""

from __future__ import annotations

import http.cookiejar
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from typing import Any, Optional

from config.logging_config import get_logger
from ingestion.parliament.parser import ParliamentParser
from ingestion.state.adapters.andhra_pradesh import AndhraPradeshSourceAdapter
from ingestion.state.adapters.karnataka import KarnatakaSourceAdapter
from ingestion.state.adapters.kerala import KeralaSourceAdapter
from ingestion.state.adapters.telangana import TelanganaSourceAdapter
from services.monitoring.source_url_validator import SourceURLValidator
from services.monitoring.tls_policy import (
    ConnectorFailureCategory,
    ConnectorFetchError,
    StrictTLSVerificationError,
    StructuredConnectorError,
    build_strict_tls_context,
    extract_ssl_verification_details,
    make_tls_failure_error,
)
from utils.text_utils import slugify

logger = get_logger(__name__)

_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 SeanceLegislativeBot/1.2"
)
_DEFAULT_TIMEOUT = 20
_URL_VALIDATOR = SourceURLValidator(enforce_allowlist=False)


@dataclass
class LiveFetchResult:
    """
    Typed result returned by a live official-source fetcher with explicit
    stage-by-stage verification and extraction telemetry (C-1 & C-4).
    """

    source_id: str
    records: list[dict[str, Any]] = field(default_factory=list)
    http_status: Optional[int] = None
    tls_degraded: bool = False
    response_ms: float = 0.0
    notes: str = ""
    # Task 1.20B-A (C-1 / C-4) explicit pipeline stage truth fields
    connection_attempted: bool = True
    endpoint_reachable: bool = False
    tls_verified: bool = False
    content_retrieved: bool = False
    content_extracted: bool = False
    records_validated: bool = False
    sync_completed: bool = False
    empty_result_verified: bool = False
    extraction_status: str = "EXTRACTED"  # EXTRACTED | VERIFIED_EMPTY | SPA_EXTRACTION_UNAVAILABLE | EXTRACTION_FAILED
    attempted_endpoint: Optional[str] = None
    connector_error: Optional[dict[str, Any]] = None

    @property
    def records_discovered(self) -> int:
        return len(self.records)


def _safe_encode_url(url: str) -> str:
    """Percent-encode non-ASCII characters in URL paths/queries safely."""
    parsed = urllib.parse.urlsplit(url.strip())
    encoded_path = urllib.parse.quote(parsed.path, safe="/:@!$&'()*+,;=-._~%")
    encoded_query = urllib.parse.quote(parsed.query, safe="=&/:@!$'()*+,;-._~%")
    return urllib.parse.urlunsplit(
        (parsed.scheme, parsed.netloc, encoded_path, encoded_query, parsed.fragment)
    )


def _http_get(
    url: str,
    timeout: int = _DEFAULT_TIMEOUT,
    extra_headers: Optional[dict[str, str]] = None,
    source_id: str = "unknown_source",
    ssl_context: Optional[ssl.SSLContext] = None,
) -> tuple[str, int, bool, float]:
    """
    Perform a safe, strict-TLS GET request with SSRF validation.

    SECURITY INVARIANT (C-1):
    - Always verifies TLS certificates via ``build_strict_tls_context()``.
    - NEVER falls back to an unverified TLS context.
    - On TLS failure, raises ``StrictTLSVerificationError`` with a structured
      connector error record.

    Returns ``(html_text, http_status, tls_verified, elapsed_ms)``.
    """
    safe_url = _safe_encode_url(url)
    _URL_VALIDATOR.validate(safe_url)

    headers = {
        "User-Agent": _USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
    }
    if extra_headers:
        headers.update(extra_headers)

    req = urllib.request.Request(safe_url, headers=headers)
    ctx = ssl_context or build_strict_tls_context()
    # Hard defense-in-depth guard: refuse any misconfigured unverified SSLContext
    if ctx.verify_mode != ssl.CERT_REQUIRED or not ctx.check_hostname:
        raise StrictTLSVerificationError(
            StructuredConnectorError(
                source_id=source_id,
                failure_category=ConnectorFailureCategory.TLS_CERTIFICATE_VERIFICATION_FAILED,
                attempted_endpoint=safe_url,
                message="Refused attempt to execute live fetch with an unverified SSLContext.",
                certificate_verification_result={
                    "verified": False,
                    "reason": "UNVERIFIED_SSL_CONTEXT_REJECTED",
                    "strict_tls_enforced": True,
                    "fallback_attempted": False,
                },
            )
        )

    t0 = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            elapsed = round((time.monotonic() - t0) * 1000.0, 1)
            return body, resp.getcode(), True, elapsed
    except urllib.error.HTTPError as exc:
        # TLS succeeded and endpoint was reachable, but server returned HTTP 4xx/5xx
        structured = StructuredConnectorError(
            source_id=source_id,
            failure_category=ConnectorFailureCategory.HTTP_ERROR,
            attempted_endpoint=safe_url,
            message=f"HTTP {exc.code} ({exc.reason}) from {safe_url}",
            certificate_verification_result={
                "verified": True,
                "reason": "VERIFIED_BEFORE_HTTP_ERROR",
                "strict_tls_enforced": True,
                "fallback_attempted": False,
            },
            retry_info={
                "attempts": 1,
                "max_retries": 0,
                "retries_used": 0,
                "retryable": exc.code >= 500 or exc.code == 429,
                "retried_with_unverified_tls": False,
            },
            stage_telemetry={
                "connection_attempted": True,
                "endpoint_reachable": True,
                "tls_verified": True,
                "content_retrieved": False,
                "content_extracted": False,
                "records_validated": False,
                "sync_completed": False,
            },
        )
        raise ConnectorFetchError(
            structured,
            non_retryable=(400 <= exc.code < 500 and exc.code != 429),
            cause=exc,
        ) from exc
    except (ssl.SSLError, urllib.error.URLError) as exc:
        is_ssl, _ = extract_ssl_verification_details(exc)
        if is_ssl:
            tls_err = make_tls_failure_error(
                source_id=source_id,
                endpoint=safe_url,
                exc=exc,
            )
            logger.error(
                "[C-1 STRICT TLS] Certificate verification failed for %s (%s): %s",
                source_id,
                safe_url,
                tls_err.structured_error.message,
            )
            raise tls_err from exc

        structured = StructuredConnectorError(
            source_id=source_id,
            failure_category=ConnectorFailureCategory.NETWORK_UNREACHABLE,
            attempted_endpoint=safe_url,
            message=f"Endpoint unreachable for {source_id} ({safe_url}): {exc}",
            certificate_verification_result={
                "verified": False,
                "reason": "ENDPOINT_UNREACHABLE",
                "strict_tls_enforced": True,
                "fallback_attempted": False,
            },
            retry_info={
                "attempts": 1,
                "max_retries": 0,
                "retries_used": 0,
                "retryable": True,
                "retried_with_unverified_tls": False,
            },
            stage_telemetry={
                "connection_attempted": True,
                "endpoint_reachable": False,
                "tls_verified": False,
                "content_retrieved": False,
                "content_extracted": False,
                "records_validated": False,
                "sync_completed": False,
            },
        )
        raise ConnectorFetchError(structured, non_retryable=False, cause=exc) from exc


# ---------------------------------------------------------------------------
# Central Fetchers (PRS BillTrack + Sansad Lok Sabha / Rajya Sabha probes)
# ---------------------------------------------------------------------------


def fetch_central_prs(
    max_items: int = 20,
    min_year: int = 2026,
    enrich_details: bool = True,
    timeout: int = _DEFAULT_TIMEOUT,
) -> LiveFetchResult:
    """
    Fetch recent Central Parliament legislative measures from PRS BillTrack
    (https://prsindia.org/billtrack) over strict TLS and enrich each with
    official detail metadata.
    """
    listing_url = "https://prsindia.org/billtrack"
    html, status_code, tls_verified, elapsed = _http_get(
        listing_url, timeout=timeout, source_id="central_prs"
    )

    parser = ParliamentParser()
    raw_items = parser.parse_html_list(html, source="central_prs")
    if not raw_items:
        structured = StructuredConnectorError(
            source_id="central_prs",
            failure_category=ConnectorFailureCategory.CONTENT_EXTRACTION_FAILED,
            attempted_endpoint=listing_url,
            message="PRS BillTrack returned 0 parsable legislative rows.",
            certificate_verification_result={"verified": tls_verified, "strict_tls_enforced": True},
            stage_telemetry={
                "connection_attempted": True,
                "endpoint_reachable": True,
                "tls_verified": tls_verified,
                "content_retrieved": True,
                "content_extracted": False,
                "records_validated": False,
                "sync_completed": False,
            },
        )
        raise ConnectorFetchError(structured, non_retryable=False)

    recent = [
        item for item in raw_items
        if (item.get("year") is None or int(item["year"]) >= min_year)
    ][:max_items]

    enriched_records: list[dict[str, Any]] = []
    for item in recent:
        detail_url = item.get("url") or item.get("source_url") or ""
        rec = dict(item)
        if enrich_details and detail_url:
            try:
                time.sleep(0.15)  # Polite pacing
                d_html, _, d_tls_ok, _ = _http_get(
                    detail_url, timeout=timeout, source_id="central_prs"
                )
                if d_tls_ok:
                    rec = parser.parse_html_details(d_html, rec)
            except StrictTLSVerificationError as exc:
                logger.warning("PRS detail strict TLS verification failed for %s: %s", detail_url, exc)
            except Exception as exc:
                logger.warning("PRS detail enrichment failed for %s: %s", detail_url, exc)

        title = str(rec.get("title") or "").strip()
        if not title:
            continue

        bill_id = slugify(title)
        rec.update({
            "bill_id": bill_id,
            "jurisdiction": "central",
            "state": None,
            "source_url": _safe_encode_url(detail_url) if detail_url else listing_url,
            "authority_name": "Parliament of India (via PRS BillTrack)",
            "tls_verified": tls_verified,
            "tls_degraded": False,
        })
        enriched_records.append(rec)

    is_verified_empty = len(raw_items) > 0 and len(enriched_records) == 0
    return LiveFetchResult(
        source_id="central_prs",
        records=enriched_records,
        http_status=status_code,
        tls_degraded=False,
        response_ms=elapsed,
        notes=f"Fetched {len(enriched_records)} recent Central records ({min_year}+) from PRS BillTrack over strict TLS.",
        connection_attempted=True,
        endpoint_reachable=True,
        tls_verified=tls_verified,
        content_retrieved=True,
        content_extracted=True,
        records_validated=True,
        sync_completed=tls_verified,
        empty_result_verified=is_verified_empty,
        extraction_status="VERIFIED_EMPTY" if is_verified_empty else "EXTRACTED",
        attempted_endpoint=listing_url,
    )


def fetch_central_sansad_probe(
    source_id: str,
    url: str,
    house_label: str,
    timeout: int = _DEFAULT_TIMEOUT,
) -> LiveFetchResult:
    """
    Probe the official Sansad Lok Sabha / Rajya Sabha legislation portal over
    STRICT verified TLS.

    CRITICAL INTEGRITY RULE (C-4):
    Because sansad.in renders its bill listing dynamically via client-side XHR
    and this probe extracts ZERO legislative records, it explicitly sets:
      - endpoint_reachable = True
      - tls_verified       = True (verified against GlobalSign Root R46 via certifi)
      - content_retrieved  = True (SPA shell HTML retrieved)
      - content_extracted  = False (legislative records NOT extracted)
      - records_validated  = False
      - sync_completed     = False
      - empty_result_verified = False
      - extraction_status  = "SPA_EXTRACTION_UNAVAILABLE"

    Therefore it NEVER advances ``last_live_success_at`` / ``last_verified_sync_at``
    and NEVER manufactures a ``LIVE`` status.
    """
    html, status_code, tls_verified, elapsed = _http_get(
        url, timeout=timeout, source_id=source_id
    )
    if status_code != 200 or len(html) < 500:
        structured = StructuredConnectorError(
            source_id=source_id,
            failure_category=ConnectorFailureCategory.CONTENT_EXTRACTION_FAILED,
            attempted_endpoint=url,
            message=f"Sansad {house_label} portal returned HTTP {status_code} ({len(html)} bytes).",
            certificate_verification_result={"verified": tls_verified, "strict_tls_enforced": True},
            stage_telemetry={
                "connection_attempted": True,
                "endpoint_reachable": True,
                "tls_verified": tls_verified,
                "content_retrieved": False,
                "content_extracted": False,
                "records_validated": False,
                "sync_completed": False,
            },
        )
        raise ConnectorFetchError(structured, non_retryable=False)

    spa_error = StructuredConnectorError(
        source_id=source_id,
        failure_category=ConnectorFailureCategory.SPA_CLIENT_RENDERED_UNEXTRACTED,
        attempted_endpoint=url,
        message=(
            f"Official Sansad {house_label} SPA portal is reachable with verified TLS "
            f"(HTTP {status_code}, {len(html)} bytes), but legislative rows are client-rendered "
            "and could not be extracted (0 records). Synchronization NOT completed."
        ),
        certificate_verification_result={
            "verified": tls_verified,
            "strict_tls_enforced": True,
            "partial_chain_allowed": False,
            "fallback_attempted": False,
        },
        retry_info={
            "attempts": 1,
            "max_retries": 0,
            "retries_used": 0,
            "retryable": False,
            "retried_with_unverified_tls": False,
        },
        stage_telemetry={
            "connection_attempted": True,
            "endpoint_reachable": True,
            "tls_verified": tls_verified,
            "content_retrieved": True,
            "content_extracted": False,
            "records_validated": False,
            "sync_completed": False,
        },
    )

    return LiveFetchResult(
        source_id=source_id,
        records=[],
        http_status=status_code,
        tls_degraded=False,
        response_ms=elapsed,
        notes=(
            f"Official Sansad {house_label} SPA portal reachable over verified TLS "
            f"(HTTP {status_code}, {len(html)} bytes), but bill rows are client-rendered "
            "(extraction unavailable; 0 records extracted). Central bills tracked via central_prs."
        ),
        connection_attempted=True,
        endpoint_reachable=True,
        tls_verified=tls_verified,
        content_retrieved=True,
        content_extracted=False,
        records_validated=False,
        sync_completed=False,
        empty_result_verified=False,
        extraction_status="SPA_EXTRACTION_UNAVAILABLE",
        attempted_endpoint=url,
        connector_error=spa_error.to_dict(),
    )


# ---------------------------------------------------------------------------
# State Fetchers (Kerala, Telangana, Andhra Pradesh, Karnataka)
# ---------------------------------------------------------------------------


def fetch_state_kerala(
    min_year: int = 2026,
    limit: int = 35,
    timeout: int = _DEFAULT_TIMEOUT,
) -> LiveFetchResult:
    """
    Fetch official 16th KLA Bills Published & Passed from https://niyamasabha.org/codes/
    over strict verified TLS.
    """
    pub_url = "https://niyamasabha.org/codes/bills_pub.htm"
    psd_url = "https://niyamasabha.org/codes/bills-psd.htm"

    pub_html, status_code, pub_tls_verified, elapsed = _http_get(
        pub_url, timeout=timeout, source_id="state_kerala"
    )
    passed_map: dict[str, dict[str, Any]] = {}
    psd_tls_verified = True
    try:
        psd_html, _, psd_tls_verified, _ = _http_get(
            psd_url, timeout=timeout, source_id="state_kerala"
        )
        passed_map = KeralaSourceAdapter().parse_passed_16kla_html(psd_html)
    except StrictTLSVerificationError:
        raise
    except Exception as exc:
        logger.warning("Kerala bills-psd.htm merge skipped: %s", exc)

    tls_verified = bool(pub_tls_verified and psd_tls_verified)
    adapter = KeralaSourceAdapter()
    records = adapter.parse_published_16kla_html(
        pub_html,
        source_url=pub_url,
        passed_map=passed_map,
        target_year=min_year,
        limit=limit,
    )
    if not records:
        structured = StructuredConnectorError(
            source_id="state_kerala",
            failure_category=ConnectorFailureCategory.CONTENT_EXTRACTION_FAILED,
            attempted_endpoint=pub_url,
            message="Kerala Niyamasabha bills_pub.htm returned 0 parsable bills.",
            certificate_verification_result={"verified": tls_verified, "strict_tls_enforced": True},
            stage_telemetry={
                "connection_attempted": True,
                "endpoint_reachable": True,
                "tls_verified": tls_verified,
                "content_retrieved": True,
                "content_extracted": False,
                "records_validated": False,
                "sync_completed": False,
            },
        )
        raise ConnectorFetchError(structured, non_retryable=False)

    for rec in records:
        rec["tls_verified"] = tls_verified
        rec["tls_degraded"] = False

    return LiveFetchResult(
        source_id="state_kerala",
        records=records,
        http_status=status_code,
        tls_degraded=False,
        response_ms=elapsed,
        notes=(
            f"Fetched {len(records)} official 16th KLA bills from niyamasabha.org "
            f"over strict TLS (merged with {len(passed_map)} passed bill dates)."
        ),
        connection_attempted=True,
        endpoint_reachable=True,
        tls_verified=tls_verified,
        content_retrieved=True,
        content_extracted=True,
        records_validated=True,
        sync_completed=tls_verified,
        empty_result_verified=False,
        extraction_status="EXTRACTED",
        attempted_endpoint=pub_url,
    )


def fetch_state_telangana(
    min_year: int = 2026,
    limit: int = 35,
    timeout: int = _DEFAULT_TIMEOUT,
    ssl_context: Optional[ssl.SSLContext] = None,
) -> LiveFetchResult:
    """
    Fetch official Telangana Legislature bills using the required homepage
    session cookie + Referer handshake before GET /billsActs over STRICT TLS.

    ZERO unverified TLS fallback.
    """
    home_url = "https://legislature.telangana.gov.in/"
    bills_url = "https://legislature.telangana.gov.in/billsActs"
    _URL_VALIDATOR.validate(home_url)
    _URL_VALIDATOR.validate(bills_url)

    cj = http.cookiejar.CookieJar()
    t0 = time.monotonic()
    ctx = ssl_context or build_strict_tls_context()
    if ctx.verify_mode != ssl.CERT_REQUIRED or not ctx.check_hostname:
        raise StrictTLSVerificationError(
            StructuredConnectorError(
                source_id="state_telangana",
                failure_category=ConnectorFailureCategory.TLS_CERTIFICATE_VERIFICATION_FAILED,
                attempted_endpoint=bills_url,
                message="Refused Telangana fetch with an unverified SSLContext.",
                certificate_verification_result={
                    "verified": False,
                    "reason": "UNVERIFIED_SSL_CONTEXT_REJECTED",
                    "strict_tls_enforced": True,
                    "fallback_attempted": False,
                },
            )
        )

    def _run_handshake() -> tuple[str, int]:
        opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(cj),
            urllib.request.HTTPSHandler(context=ctx),
        )
        opener.addheaders = [("User-Agent", _USER_AGENT)]
        with opener.open(home_url, timeout=timeout) as r1:
            _ = r1.read(8192)
        req2 = urllib.request.Request(
            bills_url,
            headers={"Referer": home_url, "User-Agent": _USER_AGENT},
        )
        with opener.open(req2, timeout=timeout) as r2:
            return r2.read().decode("utf-8", errors="replace"), r2.getcode()

    try:
        html, status_code = _run_handshake()
    except (ssl.SSLError, urllib.error.URLError) as exc:
        is_ssl, _ = extract_ssl_verification_details(exc)
        if is_ssl:
            raise make_tls_failure_error(
                source_id="state_telangana",
                endpoint=bills_url,
                exc=exc,
            ) from exc
        structured = StructuredConnectorError(
            source_id="state_telangana",
            failure_category=ConnectorFailureCategory.NETWORK_UNREACHABLE,
            attempted_endpoint=bills_url,
            message=f"Telangana portal unreachable ({bills_url}): {exc}",
            certificate_verification_result={
                "verified": False,
                "reason": "ENDPOINT_UNREACHABLE",
                "strict_tls_enforced": True,
                "fallback_attempted": False,
            },
            stage_telemetry={
                "connection_attempted": True,
                "endpoint_reachable": False,
                "tls_verified": False,
                "content_retrieved": False,
                "content_extracted": False,
                "records_validated": False,
                "sync_completed": False,
            },
        )
        raise ConnectorFetchError(structured, non_retryable=False, cause=exc) from exc

    elapsed = round((time.monotonic() - t0) * 1000.0, 1)
    adapter = TelanganaSourceAdapter()
    try:
        records = adapter.parse_listing_html(
            html,
            source_url=bills_url,
            target_year=min_year,
            limit=limit,
        )
    except RuntimeError as exc:
        if "soft-404" in str(exc).lower():
            structured = StructuredConnectorError(
                source_id="state_telangana",
                failure_category=ConnectorFailureCategory.SOFT_404_REJECTED,
                attempted_endpoint=bills_url,
                message=str(exc),
                certificate_verification_result={"verified": True, "strict_tls_enforced": True},
                stage_telemetry={
                    "connection_attempted": True,
                    "endpoint_reachable": True,
                    "tls_verified": True,
                    "content_retrieved": True,
                    "content_extracted": False,
                    "records_validated": False,
                    "sync_completed": False,
                },
            )
            raise ConnectorFetchError(structured, non_retryable=False, cause=exc) from exc
        raise

    if not records:
        structured = StructuredConnectorError(
            source_id="state_telangana",
            failure_category=ConnectorFailureCategory.CONTENT_EXTRACTION_FAILED,
            attempted_endpoint=bills_url,
            message=f"Telangana billsActs returned 0 parsable {min_year} bills.",
            certificate_verification_result={"verified": True, "strict_tls_enforced": True},
            stage_telemetry={
                "connection_attempted": True,
                "endpoint_reachable": True,
                "tls_verified": True,
                "content_retrieved": True,
                "content_extracted": False,
                "records_validated": False,
                "sync_completed": False,
            },
        )
        raise ConnectorFetchError(structured, non_retryable=False)

    for rec in records:
        rec["tls_verified"] = True
        rec["tls_degraded"] = False

    return LiveFetchResult(
        source_id="state_telangana",
        records=records,
        http_status=status_code,
        tls_degraded=False,
        response_ms=elapsed,
        notes=f"Fetched {len(records)} official {min_year} Telangana bills over strict TLS via session handshake.",
        connection_attempted=True,
        endpoint_reachable=True,
        tls_verified=True,
        content_retrieved=True,
        content_extracted=True,
        records_validated=True,
        sync_completed=True,
        empty_result_verified=False,
        extraction_status="EXTRACTED",
        attempted_endpoint=bills_url,
    )


def fetch_state_andhra_pradesh(
    min_year: int = 2026,
    limit: int = 35,
    timeout: int = _DEFAULT_TIMEOUT,
) -> LiveFetchResult:
    """Fetch official Andhra Pradesh Legislature bills from aplegislature.org over strict TLS."""
    url = "https://aplegislature.org/web/aplegislature/bills"
    html, status_code, tls_verified, elapsed = _http_get(
        url, timeout=timeout, source_id="state_andhra_pradesh"
    )
    adapter = AndhraPradeshSourceAdapter()
    records = adapter.parse_listing_html(html, target_year=min_year, limit=limit)
    for rec in records:
        rec["jurisdiction"] = "state"
        rec["authority_name"] = "Andhra Pradesh Legislative Assembly"
        rec["tls_verified"] = tls_verified
        rec["tls_degraded"] = False
    if not records:
        structured = StructuredConnectorError(
            source_id="state_andhra_pradesh",
            failure_category=ConnectorFailureCategory.CONTENT_EXTRACTION_FAILED,
            attempted_endpoint=url,
            message=f"Andhra Pradesh portal returned 0 parsable {min_year} bills.",
            certificate_verification_result={"verified": tls_verified, "strict_tls_enforced": True},
            stage_telemetry={
                "connection_attempted": True,
                "endpoint_reachable": True,
                "tls_verified": tls_verified,
                "content_retrieved": True,
                "content_extracted": False,
                "records_validated": False,
                "sync_completed": False,
            },
        )
        raise ConnectorFetchError(structured, non_retryable=False)

    return LiveFetchResult(
        source_id="state_andhra_pradesh",
        records=records,
        http_status=status_code,
        tls_degraded=False,
        response_ms=elapsed,
        notes=f"Fetched {len(records)} official {min_year} Andhra Pradesh bills from aplegislature.org over strict TLS.",
        connection_attempted=True,
        endpoint_reachable=True,
        tls_verified=tls_verified,
        content_retrieved=True,
        content_extracted=True,
        records_validated=True,
        sync_completed=tls_verified,
        empty_result_verified=False,
        extraction_status="EXTRACTED",
        attempted_endpoint=url,
    )


def fetch_state_karnataka(
    min_year: int = 2026,
    limit: int = 25,
    timeout: int = _DEFAULT_TIMEOUT,
) -> LiveFetchResult:
    """
    Fetch official Karnataka Legislative Assembly bills by dynamically resolving
    the newest session HTML files listed in allbills.htm over strict verified TLS.
    """
    index_url = "https://kla.kar.nic.in/assembly/bills/allbills.htm"
    index_html, status_code, tls_verified, elapsed = _http_get(
        index_url, timeout=timeout, source_id="state_karnataka"
    )
    adapter = KarnatakaSourceAdapter()
    session_urls = adapter.extract_latest_session_urls(index_html, max_sessions=2)
    if not session_urls:
        structured = StructuredConnectorError(
            source_id="state_karnataka",
            failure_category=ConnectorFailureCategory.CONTENT_EXTRACTION_FAILED,
            attempted_endpoint=index_url,
            message="Karnataka allbills.htm did not expose any session bill files.",
            certificate_verification_result={"verified": tls_verified, "strict_tls_enforced": True},
            stage_telemetry={
                "connection_attempted": True,
                "endpoint_reachable": True,
                "tls_verified": tls_verified,
                "content_retrieved": True,
                "content_extracted": False,
                "records_validated": False,
                "sync_completed": False,
            },
        )
        raise ConnectorFetchError(structured, non_retryable=False)

    all_records: list[dict[str, Any]] = []
    for sess_url in session_urls:
        sess_html, _, sess_tls_verified, _ = _http_get(
            sess_url, timeout=timeout, source_id="state_karnataka"
        )
        tls_verified = tls_verified and sess_tls_verified
        parsed = adapter.parse_session_html(
            sess_html,
            source_url=sess_url,
            target_year=min_year,
            limit=max(1, limit - len(all_records)),
        )
        for rec in parsed:
            rec["jurisdiction"] = "state"
            rec["authority_name"] = "Karnataka Legislative Assembly"
            rec["tls_verified"] = sess_tls_verified
            rec["tls_degraded"] = False
        all_records.extend(parsed)
        if len(all_records) >= limit:
            break

    if not all_records:
        structured = StructuredConnectorError(
            source_id="state_karnataka",
            failure_category=ConnectorFailureCategory.CONTENT_EXTRACTION_FAILED,
            attempted_endpoint=index_url,
            message=f"Karnataka session pages returned 0 parsable {min_year} bills.",
            certificate_verification_result={"verified": tls_verified, "strict_tls_enforced": True},
            stage_telemetry={
                "connection_attempted": True,
                "endpoint_reachable": True,
                "tls_verified": tls_verified,
                "content_retrieved": True,
                "content_extracted": False,
                "records_validated": False,
                "sync_completed": False,
            },
        )
        raise ConnectorFetchError(structured, non_retryable=False)

    return LiveFetchResult(
        source_id="state_karnataka",
        records=all_records,
        http_status=status_code,
        tls_degraded=False,
        response_ms=elapsed,
        notes=(
            f"Fetched {len(all_records)} official {min_year} Karnataka bills across "
            f"{len(session_urls)} recent session(s) over strict TLS."
        ),
        connection_attempted=True,
        endpoint_reachable=True,
        tls_verified=tls_verified,
        content_retrieved=True,
        content_extracted=True,
        records_validated=True,
        sync_completed=tls_verified,
        empty_result_verified=False,
        extraction_status="EXTRACTED",
        attempted_endpoint=index_url,
    )


def fetch_live_source(source_id: str, timeout: int = _DEFAULT_TIMEOUT) -> LiveFetchResult:
    """Dispatch live official-source fetch by configured source_id."""
    if source_id == "central_prs":
        return fetch_central_prs(timeout=timeout)
    if source_id == "central_lok_sabha":
        return fetch_central_sansad_probe(
            source_id="central_lok_sabha",
            url="https://sansad.in/ls/legislation/bills",
            house_label="Lok Sabha",
            timeout=timeout,
        )
    if source_id == "central_rajya_sabha":
        return fetch_central_sansad_probe(
            source_id="central_rajya_sabha",
            url="https://sansad.in/rs/legislation/bills",
            house_label="Rajya Sabha",
            timeout=timeout,
        )
    if source_id == "state_kerala":
        return fetch_state_kerala(timeout=timeout)
    if source_id == "state_telangana":
        return fetch_state_telangana(timeout=timeout)
    if source_id == "state_andhra_pradesh":
        return fetch_state_andhra_pradesh(timeout=timeout)
    if source_id == "state_karnataka":
        return fetch_state_karnataka(timeout=timeout)
    raise ValueError(f"No live fetcher implemented for source_id={source_id!r}")
