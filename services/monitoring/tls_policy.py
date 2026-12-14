"""
services/monitoring/tls_policy.py
=================================
Task 1.20B-A (C-1) — Strict Fail-Closed TLS Verification Policy and Structured
Connector Error Taxonomy for Legislative Sources.

Security Guarantees:
1. ZERO unverified SSL contexts, disabled certificate validation, or insecure TLS retries.
2. Enforces ``ssl.CERT_REQUIRED``, ``check_hostname=True``, TLS >= 1.2, and
   clears ``VERIFY_X509_PARTIAL_CHAIN`` so every certificate chain MUST terminate
   cryptographically at a trusted Root CA in Mozilla's ``certifi`` bundle or
   the host OS trust store.
3. Loads verified, non-self-signed public WebPKI intermediate CA certificates
   (``config/certs/verified_intermediates.pem``) to compensate for official
   government portals that omit intermediate certificates during the TLS
   handshake (e.g. DigiCert RapidSSL / Let's Encrypt ISRG intermediates).
   Because partial-chain validation is disabled, intermediates alone can NEVER
   act as trust anchors.
4. Captures structured connector errors preserving full stage separation:
   endpoint_reachable, tls_verified, content_retrieved, content_extracted,
   records_validated.
"""

from __future__ import annotations

import ssl
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import certifi

from config.logging_config import get_logger

logger = get_logger(__name__)

_DEFAULT_INTERMEDIATES_PATH = (
    Path(__file__).resolve().parent.parent.parent
    / "config"
    / "certs"
    / "verified_intermediates.pem"
)


# ---------------------------------------------------------------------------
# Failure Category Constants
# ---------------------------------------------------------------------------


class ConnectorFailureCategory:
    TLS_CERTIFICATE_VERIFICATION_FAILED = "TLS_CERTIFICATE_VERIFICATION_FAILED"
    TLS_HANDSHAKE_ERROR = "TLS_HANDSHAKE_ERROR"
    NETWORK_UNREACHABLE = "NETWORK_UNREACHABLE"
    HTTP_ERROR = "HTTP_ERROR"
    SOFT_404_REJECTED = "SOFT_404_REJECTED"
    SPA_CLIENT_RENDERED_UNEXTRACTED = "SPA_CLIENT_RENDERED_UNEXTRACTED"
    CONTENT_EXTRACTION_FAILED = "CONTENT_EXTRACTION_FAILED"
    VALIDATION_FAILED = "VALIDATION_FAILED"


# ---------------------------------------------------------------------------
# Structured Connector Error
# ---------------------------------------------------------------------------


@dataclass
class StructuredConnectorError:
    """
    Auditable, non-sensitive structured error emitted by a legislative source
    connector whenever connection, TLS verification, retrieval, extraction, or
    validation fails.
    """

    source_id: str
    failure_category: str
    attempted_endpoint: str
    message: str
    certificate_verification_result: dict[str, Any] = field(default_factory=dict)
    timestamp: str = field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )
    retry_info: dict[str, Any] = field(
        default_factory=lambda: {
            "attempts": 1,
            "max_retries": 0,
            "retries_used": 0,
            "retryable": False,
            "retried_with_unverified_tls": False,
        }
    )
    stage_telemetry: dict[str, bool] = field(
        default_factory=lambda: {
            "connection_attempted": True,
            "endpoint_reachable": False,
            "tls_verified": False,
            "content_retrieved": False,
            "content_extracted": False,
            "records_validated": False,
            "sync_completed": False,
        }
    )

    def to_dict(self) -> dict[str, Any]:
        return {
            "source_id": self.source_id,
            "failure_category": self.failure_category,
            "certificate_verification_result": dict(self.certificate_verification_result),
            "timestamp": self.timestamp,
            "attempted_endpoint": self.attempted_endpoint,
            "retry_info": dict(self.retry_info),
            "message": self.message,
            "stage_telemetry": dict(self.stage_telemetry),
        }


class ConnectorFetchError(RuntimeError):
    """Typed connector exception carrying structured telemetry and error metadata."""

    def __init__(
        self,
        structured_error: StructuredConnectorError,
        *,
        non_retryable: bool = False,
        cause: Optional[BaseException] = None,
    ) -> None:
        super().__init__(structured_error.message)
        self.structured_error = structured_error
        self.non_retryable = non_retryable
        self.cause = cause


class StrictTLSVerificationError(ConnectorFetchError):
    """
    Raised when strict TLS certificate verification fails.

    Always fail-closed and non-retryable (never retried with certificate
    verification disabled).
    """

    def __init__(
        self,
        structured_error: StructuredConnectorError,
        *,
        cause: Optional[BaseException] = None,
    ) -> None:
        super().__init__(structured_error, non_retryable=True, cause=cause)


# ---------------------------------------------------------------------------
# Strict TLS Context Builder
# ---------------------------------------------------------------------------


def build_strict_tls_context(
    *,
    include_verified_intermediates: bool = True,
    intermediates_path: Optional[Path] = None,
    extra_cafile: Optional[Path] = None,
) -> ssl.SSLContext:
    """
    Build a strict, fail-closed ``ssl.SSLContext`` for legislative HTTPS fetches.

    - Root trust store: OS default trust store + Mozilla ``certifi`` CA bundle.
    - Verified intermediates (optional, enabled by default): non-self-signed
      public WebPKI intermediate CA certificates to assist with incomplete
      server-sent chains.
    - Strict guarantees:
      * ``verify_mode == ssl.CERT_REQUIRED``
      * ``check_hostname == True``
      * ``minimum_version == ssl.TLSVersion.TLSv1_2``
      * ``VERIFY_X509_PARTIAL_CHAIN`` disabled so every chain MUST terminate at
        a trusted Root CA.
    """
    ctx = ssl.create_default_context()
    ctx.check_hostname = True
    ctx.verify_mode = ssl.CERT_REQUIRED
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2

    # Explicitly disable partial-chain trust so intermediate CA certificates can
    # NEVER bypass full-chain validation up to a trusted root anchor.
    if hasattr(ssl, "VERIFY_X509_PARTIAL_CHAIN"):
        ctx.verify_flags &= ~ssl.VERIFY_X509_PARTIAL_CHAIN

    # Load Mozilla's official CA root bundle alongside OS roots
    certifi_ca = certifi.where()
    if certifi_ca and Path(certifi_ca).is_file():
        ctx.load_verify_locations(cafile=certifi_ca)

    # Load audited, non-self-signed public WebPKI intermediate CA certificates
    if include_verified_intermediates:
        inter_file = intermediates_path or _DEFAULT_INTERMEDIATES_PATH
        if inter_file and inter_file.is_file():
            ctx.load_verify_locations(cafile=str(inter_file))

    if extra_cafile and Path(extra_cafile).is_file():
        ctx.load_verify_locations(cafile=str(extra_cafile))

    return ctx


def extract_ssl_verification_details(exc: BaseException) -> tuple[bool, dict[str, Any]]:
    """
    Inspect an exception chain and determine whether it represents a TLS
    certificate verification failure.

    Returns ``(is_tls_cert_failure, certificate_verification_result_dict)``.
    """
    chain: list[BaseException] = []
    cur: Optional[BaseException] = exc
    seen: set[int] = set()
    while cur is not None and id(cur) not in seen:
        seen.add(id(cur))
        chain.append(cur)
        reason = getattr(cur, "reason", None)
        if isinstance(reason, BaseException) and id(reason) not in seen:
            chain.append(reason)
        cur = cur.__cause__ or cur.__context__

    for item in chain:
        if isinstance(item, ssl.SSLCertVerificationError):
            return True, {
                "verified": False,
                "verify_code": getattr(item, "verify_code", None),
                "verify_message": getattr(item, "verify_message", str(item)),
                "reason": "CERTIFICATE_VERIFY_FAILED",
                "strict_tls_enforced": True,
                "partial_chain_allowed": False,
                "fallback_attempted": False,
            }

    for item in chain:
        if isinstance(item, ssl.SSLError):
            msg = str(item)
            is_cert = "CERTIFICATE_VERIFY_FAILED" in msg or "CERT" in msg.upper()
            return True, {
                "verified": False,
                "verify_code": None,
                "verify_message": msg,
                "reason": "CERTIFICATE_VERIFY_FAILED" if is_cert else "TLS_HANDSHAKE_ERROR",
                "strict_tls_enforced": True,
                "partial_chain_allowed": False,
                "fallback_attempted": False,
            }

    full_msg = str(exc)
    if "CERTIFICATE_VERIFY_FAILED" in full_msg or "SSL:" in full_msg:
        return True, {
            "verified": False,
            "verify_code": None,
            "verify_message": full_msg,
            "reason": "CERTIFICATE_VERIFY_FAILED",
            "strict_tls_enforced": True,
            "partial_chain_allowed": False,
            "fallback_attempted": False,
        }

    return False, {
        "verified": False,
        "verify_code": None,
        "verify_message": None,
        "reason": "NOT_ESTABLISHED",
        "strict_tls_enforced": True,
        "partial_chain_allowed": False,
        "fallback_attempted": False,
    }


def make_tls_failure_error(
    *,
    source_id: str,
    endpoint: str,
    exc: BaseException,
) -> StrictTLSVerificationError:
    """Construct a ``StrictTLSVerificationError`` with full structured telemetry."""
    _, cert_res = extract_ssl_verification_details(exc)
    verify_msg = cert_res.get("verify_message") or str(exc)
    verify_code = cert_res.get("verify_code")
    code_part = f" (verify_code={verify_code})" if verify_code is not None else ""
    structured = StructuredConnectorError(
        source_id=source_id,
        failure_category=ConnectorFailureCategory.TLS_CERTIFICATE_VERIFICATION_FAILED,
        attempted_endpoint=endpoint,
        message=(
            f"Strict TLS certificate verification failed for {source_id} "
            f"at {endpoint}{code_part}: {verify_msg}. "
            "Fail-closed policy active — unverified fallback is disabled."
        ),
        certificate_verification_result=cert_res,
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
            "tls_verified": False,
            "content_retrieved": False,
            "content_extracted": False,
            "records_validated": False,
            "sync_completed": False,
        },
    )
    return StrictTLSVerificationError(structured, cause=exc)
