"""
api/auth/provider.py
====================
Authentication provider interfaces, JWT verification, and session lifecycle for Task 8.19.

Establishes a clean architectural boundary between:
1. Development/testing authentication (header-driven via X-Tenant-ID / X-User-ID)
2. Production authentication (strictly token-driven via Authorization Bearer headers)

Ensures that:
- Production deployments reject raw unverified headers (header spoofing prevention).
- Clean session creation, validation, expiry, and revocation (logout).
- Explicit documentation of IdP status flags:
  AUTH_IMPLEMENTED: READY
  AUTH_PROVIDER_REQUIRED: TRUE
  AUTH_PROVIDER_CONFIGURED: PARTIAL
  AUTH_PROVIDER_NOT_CONFIGURED: EXTERNAL_IDP_SSO
"""

from __future__ import annotations

from abc import ABC, abstractmethod
import base64
from dataclasses import dataclass, field
import hashlib
import hmac
import json
import re
import threading
import time
from typing import Any, Optional

from config.logging_config import get_logger
from config.settings import (
    MANDATORY_SECURITY_SETTINGS,
    PROVENANCE_APPROVED_PROVIDER,
    PROVENANCE_DEPLOYMENT_ENV,
    PROVENANCE_DEV_DEFAULT,
    PROVENANCE_DEV_EPHEMERAL,
    PROVENANCE_DOTENV,
    PROVENANCE_RUNTIME_OVERRIDE,
    settings,
)
from api.errors import UnauthorizedError
from infrastructure.cache.provider import (
    compute_token_sha256,
    get_cache_provider,
    normalize_auth_token,
)

logger = get_logger(__name__)

# Strictly enforced JWT verification & production config policy (Tasks 1.20B-A2 / A3)
VALID_ENVIRONMENTS = frozenset({"development", "staging", "production"})
SUPPORTED_JWT_ALGORITHMS = frozenset({"HS256"})
VALID_ROLES = frozenset({"OWNER", "ADMIN", "MEMBER", "VIEWER"})
VALID_AUTH_PROVIDERS = frozenset({"development", "production", "jwt", "oauth2"})

MIN_PRODUCTION_SECRET_LENGTH = 32
MIN_DEVELOPMENT_SECRET_LENGTH = 16
DEV_EXPLICIT_JWT_ISSUER = "legis_saas_auth_engine"
DEV_EXPLICIT_JWT_AUDIENCE = "legis_saas_dev_api"

FORBIDDEN_JWT_SECRETS = frozenset({
    "legis_saas_default_secret_key_2026",
    "change_this_jwt_secret_in_production_32chars",
    "local_jwt_secret_key_for_testing_and_development_2026",
    "change_this_to_a_strong_random_secret_in_production",
    "local_development_secret_key_change_in_production_min32chars",
    "change_this_csrf_secret_in_production",
    "local_csrf_secret_key_development_only",
    "secret",
    "changeme",
    "default",
    "password",
    "jwt_secret",
    "jwt_secret_key",
    "your_jwt_secret",
    "your_secret_key",
})
FORBIDDEN_SECRET_SUBSTRINGS = (
    "change_this",
    "changeme",
    "placeholder",
    "your_secret",
    "your_jwt",
    "default_secret",
    "example_secret",
    "replace_me",
)

_B64URL_RE = re.compile(r"^[A-Za-z0-9_-]+$")
_SAFE_USER_RE = re.compile(r"^[A-Za-z0-9_.@-]{1,128}$")
_SAFE_TENANT_RE = re.compile(r"^[A-Za-z0-9_.-]{1,128}$")
_INVALID_TOKEN_LITERALS = frozenset({"invalid_token", "null", "undefined"})

# In-memory revocation registry storing SHA-256 token digests -> expiry epoch (never raw tokens)
_revoked_tokens_lock = threading.Lock()
_revoked_token_digests: dict[str, float] = {}


def clear_revoked_tokens_for_testing() -> None:
    """Clear in-memory revoked token digest registry (for isolated test suites)."""
    with _revoked_tokens_lock:
        _revoked_token_digests.clear()


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _decode_b64url_json(segment: str, *, label: str) -> dict[str, Any]:
    """Strictly decode a canonical base64url segment into a JSON dictionary."""
    if not segment or not _B64URL_RE.match(segment):
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message=f"Malformed JWT {label} encoding.",
        )
    try:
        padded = segment + "=" * ((4 - len(segment) % 4) % 4)
        raw_bytes = base64.urlsafe_b64decode(padded.encode("ascii"))
        if _b64url_encode(raw_bytes) != segment:
            raise ValueError("Non-canonical base64url encoding")
        parsed = json.loads(raw_bytes.decode("utf-8"))
    except Exception as exc:
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message=f"Malformed JWT {label} payload.",
        ) from exc

    if not isinstance(parsed, dict):
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message=f"JWT {label} must decode to a JSON object.",
        )
    return parsed


def revoke_token(token: str, ttl_seconds: Optional[int] = None) -> None:
    """Add a token's SHA-256 digest to the revoked session blacklist without storing or logging raw token bytes."""
    clean_token = normalize_auth_token(token)
    digest = compute_token_sha256(clean_token)
    if not digest:
        return

    eff_ttl = (
        int(ttl_seconds)
        if ttl_seconds is not None
        else int(getattr(settings, "JWT_EXPIRATION_SECONDS", 86400) or 86400)
    )
    token_fp = digest[:12]
    if eff_ttl <= 0:
        with _revoked_tokens_lock:
            _revoked_token_digests.pop(digest, None)
        return

    with _revoked_tokens_lock:
        _revoked_token_digests[digest] = time.time() + eff_ttl

    try:
        get_cache_provider().revoke_token(clean_token, ttl_seconds=eff_ttl)
    except Exception as exc:
        logger.warning(
            "Cache token revocation persistence skipped | token_fp=%s error_type=%s status=DEGRADED",
            token_fp,
            type(exc).__name__,
        )
    logger.info(
        "Session token revoked | token_fp=%s ttl_s=%d status=REVOKED",
        token_fp,
        eff_ttl,
    )


def is_token_revoked(token: str) -> bool:
    """Check if token's SHA-256 digest is revoked; fails closed on cache lookup errors."""
    clean_token = normalize_auth_token(token)
    digest = compute_token_sha256(clean_token)
    if not digest:
        return False

    now = time.time()
    with _revoked_tokens_lock:
        exp = _revoked_token_digests.get(digest)
        if exp is not None:
            if exp >= now:
                return True
            del _revoked_token_digests[digest]

    try:
        return get_cache_provider().is_token_revoked(clean_token)
    except Exception as exc:
        logger.warning(
            "Cache token revocation lookup failed; failing closed | token_fp=%s error_type=%s status=FAIL_CLOSED",
            digest[:12],
            type(exc).__name__,
        )
        return True


def is_explicit_development_env() -> bool:
    """
    Return True ONLY when runtime ENV and AUTH_PROVIDER are both explicitly set
    to 'development' and ENV did not come from .env or an implicit fallback.
    Missing, empty, or unrecognized values return False.
    """
    env_name = (getattr(settings, "ENV", "") or "").strip().lower()
    provider_name = (getattr(settings, "AUTH_PROVIDER", "") or "").strip().lower()
    if env_name != "development" or provider_name != "development":
        return False

    get_prov = getattr(settings, "get_security_config_provenance", None)
    if callable(get_prov):
        env_source = get_prov().get("ENV", {}).get("source", "")
        if env_source not in (
            PROVENANCE_DEPLOYMENT_ENV,
            PROVENANCE_APPROVED_PROVIDER,
            PROVENANCE_RUNTIME_OVERRIDE,
        ):
            return False
    return True


def is_strict_development_mode() -> bool:
    """
    Return True only when ENV and AUTH_PROVIDER are explicitly configured for
    local development and no ProductionAuthProvider override is active.
    Missing or unrecognized values fail closed (False).
    """
    if isinstance(_auth_provider_override, ProductionAuthProvider):
        return False
    return is_explicit_development_env()


def validate_jwt_secret_value(
    secret: Any,
    *,
    require_production_strength: bool,
) -> Optional[str]:
    """
    Validate a JWT HMAC signing secret without leaking the secret string in any
    error message. Returns None when valid, or an error description when invalid.
    """
    if not isinstance(secret, str) or not secret.strip():
        return "JWT_SECRET_KEY is missing or empty."

    clean = secret.strip()
    if "-----BEGIN" in secret:
        return "JWT_SECRET_KEY contains asymmetric PEM material incompatible with HS256."

    lowered = clean.lower()
    if lowered in FORBIDDEN_JWT_SECRETS or any(sub in lowered for sub in FORBIDDEN_SECRET_SUBSTRINGS):
        return "JWT_SECRET_KEY uses a forbidden default, example, or placeholder value."

    if require_production_strength and lowered.startswith("dev_runtime_only_"):
        return "JWT_SECRET_KEY uses a development-only ephemeral secret in a non-development mode."

    min_len = MIN_PRODUCTION_SECRET_LENGTH if require_production_strength else MIN_DEVELOPMENT_SECRET_LENGTH
    if len(clean) < min_len:
        return f"JWT_SECRET_KEY must be at least {min_len} characters."

    if len(set(clean)) < 6:
        return "JWT_SECRET_KEY has insufficient character entropy."

    return None


def _is_placeholder_config_value(value: str) -> bool:
    lowered = value.strip().lower()
    return any(
        tok in lowered
        for tok in ("placeholder", "change_this", "changeme", "replace_me", "your_")
    )


def validate_auth_configuration() -> list[str]:
    """
    Validate all mandatory authentication and JWT configuration settings cleanly.
    Returns a list of non-sensitive failure reasons (empty when valid).
    """
    errors: list[str] = []

    approved_provider_err = getattr(settings, "APPROVED_CONFIG_PROVIDER_ERROR", None)
    if approved_provider_err:
        errors.append(str(approved_provider_err))

    env_name = (getattr(settings, "ENV", "") or "").strip().lower()
    if not env_name or env_name not in VALID_ENVIRONMENTS:
        errors.append(
            f"ENV setting {env_name!r} is missing or invalid; expected one of {sorted(VALID_ENVIRONMENTS)}."
        )

    provider_name = (getattr(settings, "AUTH_PROVIDER", "") or "").strip().lower()
    if not provider_name or provider_name not in VALID_AUTH_PROVIDERS:
        errors.append(
            f"AUTH_PROVIDER setting {provider_name!r} is missing or invalid; expected one of {sorted(VALID_AUTH_PROVIDERS)}."
        )

    is_explicit_dev = is_explicit_development_env()
    if env_name != "development" and provider_name == "development":
        errors.append("AUTH_PROVIDER='development' is prohibited when ENV is not 'development'.")

    if not is_explicit_dev:
        get_prov = getattr(settings, "get_security_config_provenance", None)
        if callable(get_prov):
            provenance = get_prov()
            disallowed_non_dev = (
                PROVENANCE_DOTENV,
                PROVENANCE_DEV_DEFAULT,
                PROVENANCE_DEV_EPHEMERAL,
            )
            for key in MANDATORY_SECURITY_SETTINGS:
                src = provenance.get(key, {}).get("source", "")
                if src in disallowed_non_dev:
                    errors.append(
                        f"{key} cannot be sourced from {src!r} outside explicit development mode; "
                        f"provide it via a deployment environment variable or an approved configuration provider."
                    )

    raw_alg = (getattr(settings, "JWT_ALGORITHM", "") or "").strip()
    if not raw_alg or raw_alg.lower() == "none" or raw_alg.upper() not in SUPPORTED_JWT_ALGORITHMS:
        errors.append(
            f"JWT_ALGORITHM must be one of {sorted(SUPPORTED_JWT_ALGORITHMS)}; 'none' and unsupported algorithms are rejected."
        )

    secret_val = getattr(settings, "JWT_SECRET_KEY", "")
    secret_err = validate_jwt_secret_value(
        secret_val,
        require_production_strength=not is_explicit_dev,
    )
    if secret_err:
        errors.append(secret_err)

    if not is_explicit_dev:
        issuer_val = (getattr(settings, "JWT_ISSUER", "") or "").strip()
        if not issuer_val:
            errors.append("JWT_ISSUER must be explicitly configured in non-development environments.")
        elif _is_placeholder_config_value(issuer_val):
            errors.append("JWT_ISSUER must not contain a placeholder value.")

        audience_val = (getattr(settings, "JWT_AUDIENCE", "") or "").strip()
        if not audience_val:
            errors.append("JWT_AUDIENCE must be explicitly configured in non-development environments.")
        elif _is_placeholder_config_value(audience_val):
            errors.append("JWT_AUDIENCE must not contain a placeholder value.")

    return errors


def create_session_token(
    user_id: str,
    tenant_id: str,
    role: str = "MEMBER",
    expires_in_seconds: int = 86400,
    *,
    secret_key: Optional[str] = None,
    issuer: Optional[str] = None,
    audience: Optional[str] = None,
    not_before_offset_seconds: Optional[int] = None,
    algorithm: str = "HS256",
) -> str:
    """
    Generate a cryptographically signed HMAC-SHA256 session token (JWT structure).
    """
    eff_alg = algorithm.strip().upper()
    if eff_alg not in SUPPORTED_JWT_ALGORITHMS:
        raise ValueError(f"Unsupported session signing algorithm: {algorithm!r}")

    is_dev = is_strict_development_mode()
    if secret_key is not None:
        secret = secret_key
        if not isinstance(secret, str) or len(secret.strip()) < 8:
            raise ValueError("Explicit JWT signing secret must be at least 8 characters.")
    else:
        secret = getattr(settings, "JWT_SECRET_KEY", "")
        sec_err = validate_jwt_secret_value(secret, require_production_strength=not is_dev)
        if sec_err:
            raise ValueError(sec_err)

    if issuer is not None:
        eff_issuer = issuer.strip()
    elif is_dev:
        eff_issuer = (getattr(settings, "JWT_ISSUER", "") or DEV_EXPLICIT_JWT_ISSUER).strip()
    else:
        eff_issuer = (getattr(settings, "JWT_ISSUER", "") or "").strip()

    if audience is not None:
        eff_audience = audience.strip()
    elif is_dev:
        eff_audience = (getattr(settings, "JWT_AUDIENCE", "") or DEV_EXPLICIT_JWT_AUDIENCE).strip()
    else:
        eff_audience = (getattr(settings, "JWT_AUDIENCE", "") or "").strip()

    if secret_key is None and not is_dev:
        if not eff_issuer:
            raise ValueError("Trusted JWT_ISSUER is required to issue production tokens.")
        if not eff_audience:
            raise ValueError("Trusted JWT_AUDIENCE is required to issue production tokens.")

    header = {"alg": eff_alg, "typ": "JWT"}
    now = time.time()
    payload: dict[str, Any] = {
        "sub": user_id,
        "user_id": user_id,
        "tenant_id": tenant_id,
        "tid": tenant_id,
        "role": role.upper(),
        "roles": [role.upper()],
        "iat": int(now),
        "exp": int(now + expires_in_seconds),
        "iss": eff_issuer,
    }
    if eff_audience:
        payload["aud"] = eff_audience
    if not_before_offset_seconds is not None:
        payload["nbf"] = int(now + not_before_offset_seconds)

    h_bytes = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_bytes = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_bytes}.{p_bytes}".encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    sig_b64 = _b64url_encode(sig)

    return f"{h_bytes}.{p_bytes}.{sig_b64}"


def extract_bearer_token(authorization: Optional[str]) -> str:
    """
    Strictly extract a single JWT Bearer token from an Authorization header.
    Rejects missing headers, non-Bearer schemes, mixed multi-token headers, and
    plaintext colon-delimited tokens.
    """
    if not authorization or not isinstance(authorization, str) or not authorization.strip():
        raise UnauthorizedError(
            code="AUTH_REQUIRED",
            message="Valid Bearer token required in Authorization header.",
        )

    if not authorization.startswith("Bearer "):
        raise UnauthorizedError(
            code="INVALID_AUTH_SCHEME",
            message="Authorization header must use Bearer token authentication.",
        )

    token = authorization[7:].strip()
    if (
        not token
        or any(ch.isspace() for ch in token)
        or ":" in token
        or "," in token
        or token.lower() in _INVALID_TOKEN_LITERALS
    ):
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message="Provided authorization token is invalid, malformed, or unsupported.",
        )
    return token


def verify_jwt_token(
    token: str,
    *,
    secret_key: Optional[str] = None,
    allowed_algorithms: Optional[set[str] | frozenset[str]] = None,
    expected_issuer: Optional[str] = None,
    expected_audience: Optional[str] = None,
) -> CurrentUser:
    """
    Centralized, fail-closed JWT verifier.

    Verification sequence:
    1. Reject malformed, whitespace/colon-delimited, or revoked tokens.
    2. Validate trusted verifier configuration (secret, allowed algorithm, issuer).
    3. Decode and validate JWT header (reject alg=none or unsupported alg) BEFORE
       trusting or decoding any payload claims.
    4. Cryptographically verify HMAC-SHA256 signature BEFORE inspecting claims.
    5. Decode payload and enforce iss, aud, exp, nbf, sub/user_id, tenant_id/tid, and roles.
    """
    if (
        not token
        or not isinstance(token, str)
        or any(ch.isspace() for ch in token)
        or ":" in token
        or "," in token
        or token.lower() in _INVALID_TOKEN_LITERALS
    ):
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message="Provided authorization token is invalid, malformed, or unsupported.",
        )

    if is_token_revoked(token):
        raise UnauthorizedError(
            code="TOKEN_REVOKED",
            message="Provided authorization session has been revoked or logged out.",
        )

    parts = token.split(".")
    if len(parts) != 3 or any(not p or not _B64URL_RE.match(p) for p in parts):
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message="Authorization token must be a properly formatted three-part JWT.",
        )
    header_b64, payload_b64, sig_b64 = parts

    # Validate verifier configuration (fail closed on missing, placeholder, or unsafe config)
    is_dev = is_strict_development_mode()
    eff_secret = secret_key if secret_key is not None else getattr(settings, "JWT_SECRET_KEY", "")
    if isinstance(eff_secret, str) and "-----BEGIN" in eff_secret:
        raise UnauthorizedError(
            code="INVALID_KEY_ALGORITHM_COMBINATION",
            message="Asymmetric PEM key material cannot be paired with HMAC verification.",
        )
    sec_err = validate_jwt_secret_value(eff_secret, require_production_strength=not is_dev)
    if sec_err:
        raise UnauthorizedError(
            code="AUTH_MISCONFIGURED",
            message=sec_err,
        )

    if allowed_algorithms is not None:
        raw_algs = [str(a).strip() for a in allowed_algorithms]
    else:
        cfg_alg = (getattr(settings, "JWT_ALGORITHM", "") or "").strip()
        raw_algs = [cfg_alg] if cfg_alg else []

    if (
        not raw_algs
        or any(not a or a.lower() == "none" for a in raw_algs)
        or not {a.upper() for a in raw_algs}.issubset(SUPPORTED_JWT_ALGORITHMS)
    ):
        raise UnauthorizedError(
            code="UNSUPPORTED_ALGORITHM",
            message="Configured JWT verification algorithm is missing or unsupported.",
        )
    eff_algs = {a.upper() for a in raw_algs}

    if expected_issuer is not None:
        eff_issuer = expected_issuer.strip()
    elif is_dev:
        eff_issuer = (getattr(settings, "JWT_ISSUER", "") or DEV_EXPLICIT_JWT_ISSUER).strip()
    else:
        eff_issuer = (getattr(settings, "JWT_ISSUER", "") or "").strip()

    if not eff_issuer or _is_placeholder_config_value(eff_issuer):
        raise UnauthorizedError(
            code="AUTH_MISCONFIGURED",
            message="Trusted JWT issuer is missing or placeholder-configured.",
        )

    if expected_audience is not None:
        eff_audience = expected_audience.strip()
    elif is_dev:
        eff_audience = (getattr(settings, "JWT_AUDIENCE", "") or DEV_EXPLICIT_JWT_AUDIENCE).strip()
    else:
        eff_audience = (getattr(settings, "JWT_AUDIENCE", "") or "").strip()

    if not eff_audience or _is_placeholder_config_value(eff_audience):
        raise UnauthorizedError(
            code="AUTH_MISCONFIGURED",
            message="Trusted JWT audience is missing or placeholder-configured.",
        )

    # Decode & verify header strictly before signature and payload inspection
    header = _decode_b64url_json(header_b64, label="header")
    alg = header.get("alg")
    if not isinstance(alg, str) or not alg.strip():
        raise UnauthorizedError(
            code="UNSUPPORTED_ALGORITHM",
            message="JWT header is missing required algorithm claim.",
        )
    if alg.strip().lower() == "none" or alg not in eff_algs:
        raise UnauthorizedError(
            code="UNSUPPORTED_ALGORITHM",
            message="JWT signing algorithm is not permitted.",
        )

    typ = header.get("typ")
    if "typ" in header and typ is not None:
        if not isinstance(typ, str) or typ.upper() != "JWT":
            raise UnauthorizedError(
                code="INVALID_TOKEN",
                message="JWT header type is invalid.",
            )

    # Verify cryptographic signature BEFORE decoding payload claims
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = _b64url_encode(
        hmac.new(eff_secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    )
    if not hmac.compare_digest(expected_sig, sig_b64):
        raise UnauthorizedError(
            code="INVALID_TOKEN_SIGNATURE",
            message="Authorization token signature verification failed.",
        )

    # Cryptographic verification succeeded — now decode and validate payload claims
    claims = _decode_b64url_json(payload_b64, label="payload")

    # Issuer check (fail closed on missing or untrusted issuer)
    iss = claims.get("iss")
    if not isinstance(iss, str) or not iss.strip() or not hmac.compare_digest(iss, eff_issuer):
        raise UnauthorizedError(
            code="INVALID_ISSUER",
            message="Authorization token issuer is missing or untrusted.",
        )

    # Mandatory audience check (never optional)
    if "aud" not in claims:
        raise UnauthorizedError(
            code="INVALID_AUDIENCE",
            message="Authorization token is missing required audience claim.",
        )
    aud = claims.get("aud")
    aud_valid = False
    if isinstance(aud, str) and aud.strip():
        aud_valid = hmac.compare_digest(aud.strip(), eff_audience)
    elif isinstance(aud, list) and aud and all(isinstance(item, str) for item in aud):
        aud_valid = any(
            bool(item.strip()) and hmac.compare_digest(item.strip(), eff_audience)
            for item in aud
        )
    if not aud_valid:
        raise UnauthorizedError(
            code="INVALID_AUDIENCE",
            message="Authorization token audience does not match configured audience.",
        )

    # Temporal validation (exp mandatory, nbf/iat validated when present)
    now = time.time()
    exp = claims.get("exp")
    if not isinstance(exp, (int, float)) or isinstance(exp, bool):
        raise UnauthorizedError(
            code="MISSING_REQUIRED_CLAIMS",
            message="Authorization token is missing valid expiration claim.",
        )
    if exp <= now:
        raise UnauthorizedError(
            code="TOKEN_EXPIRED",
            message="Authorization token has expired.",
        )

    if "nbf" in claims and claims["nbf"] is not None:
        nbf = claims["nbf"]
        if not isinstance(nbf, (int, float)) or isinstance(nbf, bool):
            raise UnauthorizedError(
                code="INVALID_TOKEN",
                message="Authorization token contains malformed nbf claim.",
            )
        if nbf > now:
            raise UnauthorizedError(
                code="TOKEN_NOT_YET_VALID",
                message="Authorization token is not valid yet.",
            )

    if "iat" in claims and claims["iat"] is not None:
        iat = claims["iat"]
        if not isinstance(iat, (int, float)) or isinstance(iat, bool):
            raise UnauthorizedError(
                code="INVALID_TOKEN",
                message="Authorization token contains malformed iat claim.",
            )

    # Subject / user identity claim
    sub_raw = claims.get("sub")
    uid_raw = claims.get("user_id")
    if sub_raw is not None and not isinstance(sub_raw, str):
        raise UnauthorizedError(code="INVALID_TOKEN", message="Malformed subject claim.")
    if uid_raw is not None and not isinstance(uid_raw, str):
        raise UnauthorizedError(code="INVALID_TOKEN", message="Malformed user_id claim.")
    sub_clean = sub_raw.strip() if isinstance(sub_raw, str) else ""
    uid_clean = uid_raw.strip() if isinstance(uid_raw, str) else ""
    if sub_clean and uid_clean and sub_clean != uid_clean:
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message="Conflicting subject identifiers in token claims.",
        )
    user_id = sub_clean or uid_clean
    if not user_id or user_id.lower() in {"anonymous", "none", "null"} or not _SAFE_USER_RE.match(user_id):
        raise UnauthorizedError(
            code="MISSING_REQUIRED_CLAIMS",
            message="Authorization token is missing a valid user identity claim.",
        )

    # Tenant / organization identity claim
    t1_raw = claims.get("tenant_id")
    t2_raw = claims.get("tid")
    if t1_raw is not None and not isinstance(t1_raw, str):
        raise UnauthorizedError(code="INVALID_TOKEN", message="Malformed tenant_id claim.")
    if t2_raw is not None and not isinstance(t2_raw, str):
        raise UnauthorizedError(code="INVALID_TOKEN", message="Malformed tid claim.")
    t1_clean = t1_raw.strip() if isinstance(t1_raw, str) else ""
    t2_clean = t2_raw.strip() if isinstance(t2_raw, str) else ""
    if t1_clean and t2_clean and t1_clean != t2_clean:
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message="Conflicting tenant identifiers in token claims.",
        )
    tenant_id = t1_clean or t2_clean
    if (
        not tenant_id
        or tenant_id in {".", ".."}
        or tenant_id.lower() in {"anonymous", "none", "null"}
        or not _SAFE_TENANT_RE.match(tenant_id)
    ):
        raise UnauthorizedError(
            code="MISSING_REQUIRED_CLAIMS",
            message="Authorization token is missing a valid tenant identity claim.",
        )

    # Role claims (explicit role or roles required; no implicit default privilege)
    if "role" not in claims and "roles" not in claims:
        raise UnauthorizedError(
            code="MISSING_REQUIRED_CLAIMS",
            message="Authorization token is missing required role claims.",
        )

    parsed_roles: list[str] = []
    if "roles" in claims and claims["roles"] is not None:
        raw_roles = claims["roles"]
        if isinstance(raw_roles, str):
            raw_list = [raw_roles]
        elif isinstance(raw_roles, list) and raw_roles and all(isinstance(r, str) for r in raw_roles):
            raw_list = raw_roles
        else:
            raise UnauthorizedError(
                code="INVALID_ROLE_CLAIM",
                message="Authorization token contains invalid roles claim.",
            )
        for item in raw_list:
            up = item.strip().upper()
            if up not in VALID_ROLES:
                raise UnauthorizedError(
                    code="INVALID_ROLE_CLAIM",
                    message="Authorization token contains unrecognized role.",
                )
            if up not in parsed_roles:
                parsed_roles.append(up)

    if "role" in claims and claims["role"] is not None:
        raw_role = claims["role"]
        if not isinstance(raw_role, str) or not raw_role.strip():
            raise UnauthorizedError(
                code="INVALID_ROLE_CLAIM",
                message="Authorization token contains invalid role claim.",
            )
        role_up = raw_role.strip().upper()
        if role_up not in VALID_ROLES:
            raise UnauthorizedError(
                code="INVALID_ROLE_CLAIM",
                message="Authorization token contains unrecognized role.",
            )
        if parsed_roles and role_up not in parsed_roles:
            raise UnauthorizedError(
                code="INVALID_ROLE_CLAIM",
                message="Conflicting role claims in authorization token.",
            )
        if not parsed_roles:
            parsed_roles.append(role_up)

    if not parsed_roles:
        raise UnauthorizedError(
            code="MISSING_REQUIRED_CLAIMS",
            message="Authorization token must specify a valid role.",
        )

    return CurrentUser(
        user_id=user_id,
        tenant_id=tenant_id,
        roles=parsed_roles,
        token_issuer=iss,
        is_authenticated=True,
    )


def get_auth_provider_status() -> dict[str, str]:
    """
    Return authoritative authentication readiness status.
    Explicitly distinguishes code readiness from external IdP provisioning.
    """
    active_provider = get_auth_provider().__class__.__name__
    raw_issuer = (
        getattr(settings, "OIDC_ISSUER_URL", "")
        or getattr(settings, "AUTH0_DOMAIN", "")
        or getattr(settings, "OKTA_ISSUER", "")
    )
    has_external_idp = bool(
        raw_issuer
        and "placeholder" not in raw_issuer.lower()
        and "your_" not in raw_issuer.lower()
    )

    return {
        "AUTH_IMPLEMENTED": "READY",
        "AUTH_PROVIDER_REQUIRED": "TRUE",
        "AUTH_PROVIDER_CONFIGURED": "FULL" if has_external_idp else "PARTIAL",
        "AUTH_PROVIDER_NOT_CONFIGURED": "NONE" if has_external_idp else "EXTERNAL_IDP_SSO",
        "PRODUCTION_IDP_STATUS": "CONFIGURED" if has_external_idp else "NOT_CONFIGURED",
        "ENVIRONMENT": getattr(settings, "ENV", ""),
        "ACTIVE_PROVIDER": active_provider,
    }


@dataclass
class CurrentUser:
    """Authenticated user context for multi-tenant isolation and RBAC."""

    user_id: str
    tenant_id: str
    roles: list[str] = field(default_factory=lambda: ["MEMBER"])
    token_issuer: Optional[str] = None
    is_authenticated: bool = True

    @property
    def role(self) -> str:
        """Primary role of the user."""
        return self.roles[0] if self.roles else "MEMBER"

    @property
    def is_owner(self) -> bool:
        return any(r.upper() == "OWNER" for r in self.roles)

    @property
    def is_admin(self) -> bool:
        return any(r.upper() in ("OWNER", "ADMIN") for r in self.roles)

    @property
    def is_member(self) -> bool:
        return any(r.upper() in ("OWNER", "ADMIN", "MEMBER") for r in self.roles)

    @property
    def is_viewer(self) -> bool:
        return any(r.upper() == "VIEWER" for r in self.roles)

    def to_dict(self) -> dict[str, Any]:
        return {
            "user_id": self.user_id,
            "tenant_id": self.tenant_id,
            "role": self.role,
            "roles": self.roles,
            "is_owner": self.is_owner,
            "is_admin": self.is_admin,
            "is_member": self.is_member,
            "is_viewer": self.is_viewer,
            "is_authenticated": self.is_authenticated,
            "token_issuer": self.token_issuer,
        }


class BaseAuthProvider(ABC):
    """Abstract authentication provider contract."""

    @abstractmethod
    def authenticate(
        self,
        authorization: Optional[str] = None,
        x_tenant_id: Optional[str] = None,
        x_user_id: Optional[str] = None,
    ) -> CurrentUser:
        """Authenticate request headers and return verified CurrentUser context."""
        raise NotImplementedError


class DevelopmentAuthProvider(BaseAuthProvider):
    """
    Development & Test Auth Provider.

    - Any request supplying an Authorization header MUST pass centralized
      cryptographic JWT verification (rejects forged JWTs, unsigned JWTs, and
      plaintext colon-delimited tokens even in DEV mode).
    - Only when Authorization is omitted AND runtime is strictly configured as
      development (ENV=development, AUTH_PROVIDER=development) permits scoped
      X-Tenant-ID / X-User-ID headers with non-privileged MEMBER role.
    """

    def authenticate(
        self,
        authorization: Optional[str] = None,
        x_tenant_id: Optional[str] = None,
        x_user_id: Optional[str] = None,
    ) -> CurrentUser:
        if authorization is not None:
            token = extract_bearer_token(authorization)
            return verify_jwt_token(token)

        if not is_strict_development_mode():
            raise UnauthorizedError(
                code="AUTH_REQUIRED",
                message="Valid Bearer token required in Authorization header.",
            )

        user_id = x_user_id.strip() if x_user_id and x_user_id.strip() else "default_user"
        tenant_id = x_tenant_id.strip() if x_tenant_id and x_tenant_id.strip() else "default_tenant"

        return CurrentUser(
            user_id=user_id,
            tenant_id=tenant_id,
            roles=["MEMBER"],
            token_issuer="development_provider",
            is_authenticated=False,
        )


class ProductionAuthProvider(BaseAuthProvider):
    """
    Production Auth Provider.

    Strict enforcement:
    1. Mandatory cryptographically signed Bearer JWT in Authorization header.
    2. Completely ignores raw X-Tenant-ID and X-User-ID to prevent spoofing.
    3. No plaintext structured-token or opaque bearer-hash fallback.
    """

    def __init__(
        self,
        secret_key: Optional[str] = None,
        algorithm: Optional[str] = None,
        oidc_issuer: Optional[str] = None,
        oidc_audience: Optional[str] = None,
        oidc_jwks_url: Optional[str] = None,
    ) -> None:
        self._secret_key = secret_key
        self._algorithm = algorithm
        self._oidc_issuer = oidc_issuer.strip() if isinstance(oidc_issuer, str) else None
        self._oidc_audience = oidc_audience.strip() if isinstance(oidc_audience, str) else None
        self._oidc_jwks_url = oidc_jwks_url.strip() if isinstance(oidc_jwks_url, str) else None

    @property
    def is_external_idp_configured(self) -> bool:
        issuer = (
            self._oidc_issuer
            or getattr(settings, "OIDC_ISSUER_URL", "")
            or getattr(settings, "AUTH0_DOMAIN", "")
            or getattr(settings, "OKTA_ISSUER", "")
        ).strip()
        return bool(
            issuer
            and "placeholder" not in issuer.lower()
            and "your_" not in issuer.lower()
        )

    def authenticate(
        self,
        authorization: Optional[str] = None,
        x_tenant_id: Optional[str] = None,
        x_user_id: Optional[str] = None,
    ) -> CurrentUser:
        if getattr(settings, "APPROVED_CONFIG_PROVIDER_ERROR", None):
            raise UnauthorizedError(
                code="AUTH_MISCONFIGURED",
                message="Unapproved configuration provider configured.",
            )

        env_cfg = (getattr(settings, "ENV", "") or "").strip().lower()
        provider_cfg = (getattr(settings, "AUTH_PROVIDER", "") or "").strip().lower()
        if not env_cfg or env_cfg not in VALID_ENVIRONMENTS:
            raise UnauthorizedError(
                code="AUTH_MISCONFIGURED",
                message="Runtime environment configuration is missing or unrecognized.",
            )
        if (
            not provider_cfg
            or provider_cfg not in VALID_AUTH_PROVIDERS
            or (env_cfg != "development" and provider_cfg == "development")
        ):
            raise UnauthorizedError(
                code="AUTH_MISCONFIGURED",
                message="Authentication provider configuration is missing, unrecognized, or incompatible with environment.",
            )

        if not is_explicit_development_env():
            get_prov = getattr(settings, "get_security_config_provenance", None)
            if callable(get_prov):
                provenance = get_prov()
                disallowed_non_dev = (
                    PROVENANCE_DOTENV,
                    PROVENANCE_DEV_DEFAULT,
                    PROVENANCE_DEV_EPHEMERAL,
                )
                keys_to_check = ["ENV", "AUTH_PROVIDER"]
                if self._secret_key is None:
                    keys_to_check.append("JWT_SECRET_KEY")
                if self._algorithm is None:
                    keys_to_check.append("JWT_ALGORITHM")
                if self._oidc_issuer is None:
                    keys_to_check.append("JWT_ISSUER")
                if self._oidc_audience is None:
                    keys_to_check.append("JWT_AUDIENCE")
                for key in keys_to_check:
                    src = provenance.get(key, {}).get("source", "")
                    if src in disallowed_non_dev:
                        raise UnauthorizedError(
                            code="AUTH_MISCONFIGURED",
                            message=f"{key} must be sourced from deployment environment or an approved configuration provider.",
                        )

        token = extract_bearer_token(authorization)

        eff_secret = (
            self._secret_key
            if self._secret_key is not None
            else getattr(settings, "JWT_SECRET_KEY", "")
        )
        eff_alg = (
            self._algorithm
            if self._algorithm is not None
            else getattr(settings, "JWT_ALGORITHM", "")
        )
        eff_issuer = (
            self._oidc_issuer
            if self._oidc_issuer is not None
            else getattr(settings, "JWT_ISSUER", "")
        )
        eff_audience = (
            self._oidc_audience
            if self._oidc_audience is not None
            else getattr(settings, "JWT_AUDIENCE", "")
        )

        allowed_algs = {eff_alg} if isinstance(eff_alg, str) and eff_alg.strip() else set()
        return verify_jwt_token(
            token,
            secret_key=eff_secret,
            allowed_algorithms=allowed_algs,
            expected_issuer=eff_issuer,
            expected_audience=eff_audience,
        )


_auth_provider_override: Optional[BaseAuthProvider] = None


def get_auth_provider() -> BaseAuthProvider:
    """
    Return the active authentication provider, failing closed to
    ProductionAuthProvider whenever configuration is absent, production,
    or unrecognized.
    """
    if _auth_provider_override is not None:
        return _auth_provider_override

    if is_explicit_development_env():
        return DevelopmentAuthProvider()

    return ProductionAuthProvider()


def reset_auth_provider_for_testing(provider: Optional[BaseAuthProvider] = None) -> None:
    """Test helper to switch auth provider dynamically."""
    global _auth_provider_override
    _auth_provider_override = provider
