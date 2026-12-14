"""
infrastructure/cache/provider.py
================================
Distributed Infrastructure & Cache Provider Boundary (Task 8.20).

Provides a unified boundary for:
1. Distributed Caching (query acceleration, API responses)
2. Distributed Rate Limiting (sliding window token bucket)
3. Session & Token Revocation (instant logout across multiple API replicas)
4. Distributed Scheduler & Worker Locks (prevents concurrent duplicate jobs)
5. Background Task Coordination

Guarantees:
- CacheProvider: Base abstract class defining the distributed contract.
- DevelopmentCacheProvider: High-performance, thread-safe in-memory cache with TTL,
  locks, and rate limiting for local development and testing.
- ProductionCacheProvider: Production Redis adapter architecture.
- If real Redis instance is not reachable/configured: REDIS_STATUS = NOT_CONFIGURED.
  Never claim Redis is operational without verification.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import os
import re
import threading
import time
from typing import Any, Optional

from config.logging_config import get_logger
from config.settings import settings

logger = get_logger(__name__)

REVOKED_TOKEN_KEY_PREFIX = "revoked:sha256:"
LEGACY_REVOKED_TOKEN_KEY_PREFIX = "revoked:"
_SHA256_HEX_RE = re.compile(r"^[0-9a-fA-F]{64}$")
_JWT_FRAGMENT_RE = re.compile(r"eyJ[A-Za-z0-9_-]{4,}(?:\.[A-Za-z0-9_-]*){0,2}")
_BEARER_FRAGMENT_RE = re.compile(r"Bearer\s+\S+", re.IGNORECASE)
_REDIS_CRED_RE = re.compile(r"(redis(?:s)?://[^@\s]*@)", re.IGNORECASE)


def normalize_auth_token(token: str) -> str:
    """
    Normalize an authorization token string by stripping surrounding whitespace
    and any leading 'Bearer ' scheme prefix without logging or mutating payload bytes.
    """
    if not isinstance(token, str):
        return ""
    cleaned = token.strip()
    while cleaned[:7].lower() == "bearer ":
        cleaned = cleaned[7:].strip()
    return cleaned


def compute_token_sha256(token: str) -> str:
    """
    Return the deterministic 64-character lowercase hex SHA-256 digest of the
    complete normalized token, or '' if the token is blank.
    """
    clean = normalize_auth_token(token)
    if not clean:
        return ""
    return hashlib.sha256(clean.encode("utf-8")).hexdigest()


def compute_token_fingerprint(token: str, *, length: int = 12) -> str:
    """
    Return a non-reversible short SHA-256 fingerprint suitable for telemetry/logs.
    Never returns characters from the raw token.
    """
    digest = compute_token_sha256(token)
    if not digest:
        return "empty"
    eff_len = max(8, min(64, int(length)))
    return digest[:eff_len]


def build_revoked_token_key(token: str) -> str:
    """
    Build the canonical Redis blacklist key using the full SHA-256 digest of the token.
    Raw token bytes are never included in the returned key.
    """
    digest = compute_token_sha256(token)
    if not digest:
        raise ValueError("Cannot build revocation blacklist key for an empty token.")
    return f"{REVOKED_TOKEN_KEY_PREFIX}{digest}"


def _migrate_single_legacy_key(
    client: Any,
    *,
    legacy_key: str,
    hashed_key: str,
) -> tuple[str, int]:
    """
    Safely migrate one legacy ``revoked:<raw_token>`` entry to ``revoked:sha256:<digest>``.

    Preserves non-expiring keys (``TTL == -1`` via ``SET``) and positive TTLs, skips
    expired keys (``TTL == -2``) without resurrecting them, and deletes ``legacy_key``
    only after the replacement write returns truthy confirmation.
    """
    raw_ttl = client.ttl(legacy_key) if hasattr(client, "ttl") else 86400
    if isinstance(raw_ttl, (int, float)):
        ttl_val = int(raw_ttl)
        if ttl_val == -2:
            return "expired", 0
        if ttl_val == -1 and callable(getattr(client, "set", None)):
            set_ok = client.set(hashed_key, "1")
            if not set_ok:
                raise RuntimeError("Redis SET returned unconfirmed response during blacklist migration.")
            client.delete(legacy_key)
            return "migrated", -1
        eff_ttl = ttl_val if ttl_val > 0 else 86400
    else:
        eff_ttl = 86400

    set_ok = client.setex(hashed_key, eff_ttl, "1")
    if not set_ok:
        raise RuntimeError("Redis SETEX returned unconfirmed response during blacklist migration.")
    client.delete(legacy_key)
    return "migrated", eff_ttl


def _sanitize_cache_log_value(text: Any, *extra_secrets: str) -> str:
    """Scrub raw tokens, Bearer headers, JWT fragments, and Redis credentials from log text."""
    rendered = str(text or "")
    for sec in extra_secrets:
        if sec:
            rendered = rendered.replace(sec, "[REDACTED]")
    rendered = _BEARER_FRAGMENT_RE.sub("Bearer [REDACTED_TOKEN]", rendered)
    rendered = _JWT_FRAGMENT_RE.sub("[REDACTED_JWT]", rendered)
    rendered = _REDIS_CRED_RE.sub("redis://[REDACTED]@", rendered)
    return rendered


# ---------------------------------------------------------------------------
# Base Cache Provider Contract
# ---------------------------------------------------------------------------


class CacheProvider(ABC):
    """
    Abstract interface for distributed caching, locking, and rate limiting.
    """

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Name of the cache provider."""
        raise NotImplementedError

    @property
    @abstractmethod
    def is_configured(self) -> bool:
        """Whether external cache infrastructure is configured."""
        raise NotImplementedError

    @property
    @abstractmethod
    def status(self) -> str:
        """Authoritative status: 'READY', 'CONFIGURED', or 'NOT_CONFIGURED'."""
        raise NotImplementedError

    @abstractmethod
    def get(self, key: str) -> Optional[str]:
        """Retrieve a cached string value. Returns None if key missing or expired."""
        raise NotImplementedError

    @abstractmethod
    def set(self, key: str, value: str, ttl_seconds: Optional[int] = None) -> bool:
        """Set a string value with optional TTL expiration in seconds."""
        raise NotImplementedError

    @abstractmethod
    def delete(self, key: str) -> bool:
        """Delete a key from the cache."""
        raise NotImplementedError

    @abstractmethod
    def exists(self, key: str) -> bool:
        """Check whether key exists and is unexpired."""
        raise NotImplementedError

    @abstractmethod
    def acquire_lock(self, lock_name: str, timeout_seconds: float = 5.0, expire_seconds: int = 60) -> bool:
        """
        Acquire a named distributed lock to prevent duplicate concurrent jobs.
        Returns True if lock acquired, False otherwise.
        """
        raise NotImplementedError

    @abstractmethod
    def release_lock(self, lock_name: str) -> bool:
        """Release a previously acquired distributed lock."""
        raise NotImplementedError

    @abstractmethod
    def check_rate_limit(self, key: str, max_requests: int, window_seconds: int) -> tuple[bool, int, int]:
        """
        Check and record rate limit usage for a client or tenant.
        Returns: (allowed: bool, remaining_requests: int, reset_in_seconds: int)
        """
        raise NotImplementedError

    @abstractmethod
    def is_token_revoked(self, token: str) -> bool:
        """Check if an auth token / session has been revoked."""
        raise NotImplementedError

    @abstractmethod
    def revoke_token(self, token: str, ttl_seconds: int = 86400) -> None:
        """Add an auth token to the revoked session blacklist."""
        raise NotImplementedError

    @abstractmethod
    def health_check(self) -> dict[str, Any]:
        """Check status and latency of the cache infrastructure."""
        raise NotImplementedError


# ---------------------------------------------------------------------------
# Development In-Memory Cache Provider
# ---------------------------------------------------------------------------


class DevelopmentCacheProvider(CacheProvider):
    """
    Thread-safe in-memory cache, distributed lock, and rate limiter emulator.
    Requires zero external infrastructure, ideal for development, CI, and testing.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._store: dict[str, tuple[str, Optional[float]]] = {}  # key -> (value, expiry_timestamp)
        self._locks: dict[str, float] = {}  # lock_name -> expiry_timestamp
        self._rate_limits: dict[str, list[float]] = {}  # key -> list of request timestamps
        self._revoked_tokens: dict[str, float] = {}  # token -> expiry_timestamp

    @property
    def provider_name(self) -> str:
        return "DevelopmentCacheProvider (In-Memory)"

    @property
    def is_configured(self) -> bool:
        return True

    @property
    def status(self) -> str:
        return "READY"

    def _cleanup_expired(self) -> None:
        now = time.time()
        expired_keys = [k for k, (_, exp) in self._store.items() if exp is not None and exp < now]
        for k in expired_keys:
            del self._store[k]

        expired_locks = [k for k, exp in self._locks.items() if exp < now]
        for k in expired_locks:
            del self._locks[k]

        expired_revocations = [k for k, exp in self._revoked_tokens.items() if exp < now]
        for k in expired_revocations:
            del self._revoked_tokens[k]

    def get(self, key: str) -> Optional[str]:
        with self._lock:
            self._cleanup_expired()
            if key not in self._store:
                return None
            val, exp = self._store[key]
            if exp is not None and exp < time.time():
                del self._store[key]
                return None
            return val

    def set(self, key: str, value: str, ttl_seconds: Optional[int] = None) -> bool:
        with self._lock:
            exp = (time.time() + ttl_seconds) if ttl_seconds else None
            self._store[key] = (str(value), exp)
            return True

    def delete(self, key: str) -> bool:
        with self._lock:
            if key in self._store:
                del self._store[key]
                return True
            return False

    def exists(self, key: str) -> bool:
        return self.get(key) is not None

    def acquire_lock(self, lock_name: str, timeout_seconds: float = 5.0, expire_seconds: int = 60) -> bool:
        deadline = time.time() + timeout_seconds
        while time.time() <= deadline:
            with self._lock:
                now = time.time()
                # Check if current lock expired
                if lock_name in self._locks and self._locks[lock_name] < now:
                    del self._locks[lock_name]

                if lock_name not in self._locks:
                    self._locks[lock_name] = now + expire_seconds
                    return True
            time.sleep(0.05)
        return False

    def release_lock(self, lock_name: str) -> bool:
        with self._lock:
            if lock_name in self._locks:
                del self._locks[lock_name]
                return True
            return False

    def check_rate_limit(self, key: str, max_requests: int, window_seconds: int) -> tuple[bool, int, int]:
        now = time.time()
        window_start = now - window_seconds
        with self._lock:
            timestamps = self._rate_limits.get(key, [])
            # Filter timestamps outside window
            valid_timestamps = [t for t in timestamps if t >= window_start]
            if len(valid_timestamps) >= max_requests:
                oldest = valid_timestamps[0]
                reset_in = int(max(1, (oldest + window_seconds) - now))
                self._rate_limits[key] = valid_timestamps
                return False, 0, reset_in

            valid_timestamps.append(now)
            self._rate_limits[key] = valid_timestamps
            remaining = max(0, max_requests - len(valid_timestamps))
            return True, remaining, window_seconds

    def is_token_revoked(self, token: str) -> bool:
        clean = normalize_auth_token(token)
        digest = compute_token_sha256(clean)
        if not digest:
            return False
        now = time.time()
        with self._lock:
            if digest in self._revoked_tokens:
                if self._revoked_tokens[digest] >= now:
                    return True
                del self._revoked_tokens[digest]

            # Opportunistic compatibility for any legacy raw-token in-memory entry
            if clean in self._revoked_tokens:
                legacy_exp = self._revoked_tokens.pop(clean)
                if legacy_exp >= now:
                    self._revoked_tokens[digest] = legacy_exp
                    return True
            return False

    def revoke_token(self, token: str, ttl_seconds: int = 86400) -> None:
        clean = normalize_auth_token(token)
        digest = compute_token_sha256(clean)
        if not digest:
            return
        eff_ttl = int(ttl_seconds)
        if eff_ttl <= 0:
            with self._lock:
                self._revoked_tokens.pop(digest, None)
                self._revoked_tokens.pop(clean, None)
            return
        with self._lock:
            self._revoked_tokens.pop(clean, None)
            self._revoked_tokens[digest] = time.time() + eff_ttl
            logger.info(
                "Revoked session token in cache | token_fp=%s ttl_s=%d status=REVOKED",
                digest[:12],
                eff_ttl,
            )

    def health_check(self) -> dict[str, Any]:
        with self._lock:
            return {
                "provider": self.provider_name,
                "status": "HEALTHY",
                "connected": True,
                "cached_keys_count": len(self._store),
                "active_locks_count": len(self._locks),
                "revoked_tokens_count": len(self._revoked_tokens),
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }


# ---------------------------------------------------------------------------
# Production Redis Cache Provider
# ---------------------------------------------------------------------------


class ProductionCacheProvider(CacheProvider):
    """
    Production Redis cache provider supporting distributed locks, sliding rate limiting,
    and cluster-wide session revocation.
    """

    def __init__(
        self,
        redis_url: Optional[str] = None,
        host: Optional[str] = None,
        port: Optional[int] = None,
        password: Optional[str] = None,
        db: int = 0,
        timeout: float = 2.0,
        *,
        redis_client: Optional[Any] = None,
        enable_legacy_revocation_compat: bool = True,
    ) -> None:
        self._redis_url = redis_url if redis_url is not None else os.getenv("REDIS_URL", "").strip()
        self._host = host if host is not None else os.getenv("REDIS_HOST", "").strip()
        self._port = port or int(os.getenv("REDIS_PORT", "6379"))
        self._password = password if password is not None else os.getenv("REDIS_PASSWORD", "")
        self._db = db
        self._timeout = timeout
        self._client: Any = redis_client
        self._enable_legacy_revocation_compat = bool(enable_legacy_revocation_compat)

        # Determine if real Redis configuration exists
        self._is_configured = (redis_client is not None) or bool(
            self._redis_url
            and "placeholder" not in self._redis_url.lower()
            and not self._redis_url.startswith("redis://:pass@localhost")
        ) or bool(self._host and self._host not in ("localhost", "127.0.0.1", ""))

    @property
    def provider_name(self) -> str:
        return "ProductionCacheProvider (Redis)"

    @property
    def is_configured(self) -> bool:
        return self._is_configured

    @property
    def status(self) -> str:
        return "CONFIGURED" if self._is_configured else "NOT_CONFIGURED"

    def _get_client(self) -> Any:
        if not self._is_configured:
            return None
        if self._client is None:
            try:
                import redis  # type: ignore
                if self._redis_url:
                    self._client = redis.Redis.from_url(
                        self._redis_url,
                        socket_timeout=self._timeout,
                        socket_connect_timeout=self._timeout,
                        decode_responses=True,
                    )
                else:
                    self._client = redis.Redis(
                        host=self._host,
                        port=self._port,
                        password=self._password or None,
                        db=self._db,
                        socket_timeout=self._timeout,
                        socket_connect_timeout=self._timeout,
                        decode_responses=True,
                    )
            except Exception as e:
                logger.error(
                    "Failed to initialize Redis client | error_type=%s detail=%s",
                    type(e).__name__,
                    _sanitize_cache_log_value(e, self._password),
                )
                self._client = None
        return self._client

    def get(self, key: str) -> Optional[str]:
        client = self._get_client()
        if not client:
            return None
        try:
            return client.get(key)
        except Exception as e:
            logger.warning(
                "Redis get error for %s: %s",
                _sanitize_cache_log_value(key),
                _sanitize_cache_log_value(e, self._password),
            )
            return None

    def set(self, key: str, value: str, ttl_seconds: Optional[int] = None) -> bool:
        client = self._get_client()
        if not client:
            return False
        try:
            if ttl_seconds:
                return bool(client.setex(key, ttl_seconds, str(value)))
            return bool(client.set(key, str(value)))
        except Exception as e:
            logger.warning(
                "Redis set error for %s: %s",
                _sanitize_cache_log_value(key),
                _sanitize_cache_log_value(e, self._password),
            )
            return False

    def delete(self, key: str) -> bool:
        client = self._get_client()
        if not client:
            return False
        try:
            return bool(client.delete(key))
        except Exception as e:
            logger.warning(
                "Redis delete error for %s: %s",
                _sanitize_cache_log_value(key),
                _sanitize_cache_log_value(e, self._password),
            )
            return False

    def exists(self, key: str) -> bool:
        client = self._get_client()
        if not client:
            return False
        try:
            return bool(client.exists(key))
        except Exception as e:
            logger.warning(
                "Redis exists error for %s: %s",
                _sanitize_cache_log_value(key),
                _sanitize_cache_log_value(e, self._password),
            )
            return False

    def acquire_lock(self, lock_name: str, timeout_seconds: float = 5.0, expire_seconds: int = 60) -> bool:
        client = self._get_client()
        if not client:
            return False
        key = f"lock:{lock_name}"
        deadline = time.time() + timeout_seconds
        while time.time() <= deadline:
            try:
                # Redis atomic SET NX EX
                acquired = client.set(key, "1", nx=True, ex=expire_seconds)
                if acquired:
                    return True
            except Exception as e:
                logger.warning(
                    "Redis lock acquire error for %s: %s",
                    _sanitize_cache_log_value(lock_name),
                    _sanitize_cache_log_value(e, self._password),
                )
                return False
            time.sleep(0.05)
        return False

    def release_lock(self, lock_name: str) -> bool:
        client = self._get_client()
        if not client:
            return False
        try:
            return bool(client.delete(f"lock:{lock_name}"))
        except Exception as e:
            logger.warning(
                "Redis lock release error for %s: %s",
                _sanitize_cache_log_value(lock_name),
                _sanitize_cache_log_value(e, self._password),
            )
            return False

    def check_rate_limit(self, key: str, max_requests: int, window_seconds: int) -> tuple[bool, int, int]:
        client = self._get_client()
        if not client:
            # Fallback to permissive in absence of cache
            return True, max_requests, window_seconds

        rl_key = f"ratelimit:{key}"
        now = time.time()
        clear_before = now - window_seconds
        try:
            pipe = client.pipeline()
            pipe.zremrangebyscore(rl_key, 0, clear_before)
            pipe.zcard(rl_key)
            pipe.zadd(rl_key, {str(now): now})
            pipe.expire(rl_key, window_seconds)
            _, current_count, _, _ = pipe.execute()

            if current_count >= max_requests:
                return False, 0, window_seconds
            remaining = max(0, max_requests - (current_count + 1))
            return True, remaining, window_seconds
        except Exception as e:
            logger.warning(
                "Redis rate limit check error for %s: %s",
                _sanitize_cache_log_value(key),
                _sanitize_cache_log_value(e, self._password),
            )
            return True, max_requests, window_seconds

    def is_token_revoked(self, token: str) -> bool:
        clean = normalize_auth_token(token)
        digest = compute_token_sha256(clean)
        if not digest:
            return False
        if not self._is_configured:
            return False

        token_fp = digest[:12]
        hashed_key = f"{REVOKED_TOKEN_KEY_PREFIX}{digest}"
        client = self._get_client()
        if not client:
            logger.warning(
                "Redis blacklist client unavailable; failing closed | token_fp=%s status=FAIL_CLOSED",
                token_fp,
            )
            return True

        try:
            if client.exists(hashed_key):
                return True

            if self._enable_legacy_revocation_compat:
                legacy_key = f"{LEGACY_REVOKED_TOKEN_KEY_PREFIX}{clean}"
                if client.exists(legacy_key):
                    status, eff_ttl = _migrate_single_legacy_key(
                        client,
                        legacy_key=legacy_key,
                        hashed_key=hashed_key,
                    )
                    if status == "expired":
                        return False
                    logger.info(
                        "Migrated legacy Redis blacklist entry to SHA-256 key | "
                        "token_fp=%s ttl_s=%d status=MIGRATED",
                        token_fp,
                        eff_ttl,
                    )
                    return True
            return False
        except Exception as e:
            logger.warning(
                "Redis token revocation check error; failing closed | "
                "token_fp=%s error_type=%s detail=%s status=FAIL_CLOSED",
                token_fp,
                type(e).__name__,
                _sanitize_cache_log_value(e, clean, self._password),
            )
            return True

    def revoke_token(self, token: str, ttl_seconds: int = 86400) -> None:
        clean = normalize_auth_token(token)
        digest = compute_token_sha256(clean)
        if not digest:
            return
        eff_ttl = int(ttl_seconds)
        if eff_ttl <= 0:
            return
        if not self._is_configured:
            return

        token_fp = digest[:12]
        hashed_key = f"{REVOKED_TOKEN_KEY_PREFIX}{digest}"
        client = self._get_client()
        if not client:
            logger.warning(
                "Redis token revoke skipped (client unavailable) | token_fp=%s status=DEGRADED",
                token_fp,
            )
            return

        try:
            client.setex(hashed_key, eff_ttl, "1")
            logger.info(
                "Revoked token in Redis blacklist | token_fp=%s ttl_s=%d status=REVOKED",
                token_fp,
                eff_ttl,
            )
        except Exception as e:
            logger.warning(
                "Redis token revoke error | token_fp=%s error_type=%s detail=%s status=ERROR",
                token_fp,
                type(e).__name__,
                _sanitize_cache_log_value(e, clean, self._password),
            )

    def migrate_legacy_blacklist_keys(self, batch_size: int = 100) -> dict[str, int]:
        """
        Proactively migrate any pre-A4 ``revoked:<raw_token>`` Redis keys to
        ``revoked:sha256:<digest>`` keys while preserving remaining TTLs and
        emitting zero raw token characters to logs.
        """
        counts = {"scanned": 0, "migrated": 0, "already_hashed": 0, "expired": 0}
        if not self._is_configured:
            return counts
        client = self._get_client()
        if not client:
            return counts

        try:
            if hasattr(client, "scan_iter"):
                iterator = list(
                    client.scan_iter(
                        match=f"{LEGACY_REVOKED_TOKEN_KEY_PREFIX}*",
                        count=max(1, int(batch_size)),
                    )
                )
            elif hasattr(client, "keys"):
                iterator = list(client.keys(f"{LEGACY_REVOKED_TOKEN_KEY_PREFIX}*"))
            else:
                return counts

            for key in iterator:
                try:
                    key_str = key.decode("utf-8") if isinstance(key, bytes) else str(key)
                except UnicodeDecodeError:
                    logger.warning(
                        "Skipped malformed non-UTF-8 Redis blacklist key during migration | status=SKIPPED"
                    )
                    continue
                counts["scanned"] += 1
                if key_str.startswith(REVOKED_TOKEN_KEY_PREFIX):
                    suffix = key_str[len(REVOKED_TOKEN_KEY_PREFIX) :]
                    if _SHA256_HEX_RE.match(suffix):
                        counts["already_hashed"] += 1
                        continue

                if not key_str.startswith(LEGACY_REVOKED_TOKEN_KEY_PREFIX):
                    continue
                raw_token = key_str[len(LEGACY_REVOKED_TOKEN_KEY_PREFIX) :]
                digest = compute_token_sha256(raw_token)
                if not digest:
                    client.delete(key_str)
                    counts["expired"] += 1
                    continue

                hashed_key = f"{REVOKED_TOKEN_KEY_PREFIX}{digest}"
                try:
                    status, _ = _migrate_single_legacy_key(
                        client,
                        legacy_key=key_str,
                        hashed_key=hashed_key,
                    )
                except RuntimeError as key_err:
                    logger.warning(
                        "Skipped legacy Redis blacklist key write failure | "
                        "token_fp=%s error_type=%s status=DEFERRED",
                        digest[:12],
                        type(key_err).__name__,
                    )
                    continue
                if status == "expired":
                    counts["expired"] += 1
                else:
                    counts["migrated"] += 1

            logger.info(
                "Completed Redis blacklist key migration | scanned=%d migrated=%d already_hashed=%d expired=%d",
                counts["scanned"],
                counts["migrated"],
                counts["already_hashed"],
                counts["expired"],
            )
            return counts
        except Exception as e:
            logger.warning(
                "Redis blacklist migration error | error_type=%s status=ERROR",
                type(e).__name__,
            )
            return counts

    def health_check(self) -> dict[str, Any]:
        if not self._is_configured:
            return {
                "provider": self.provider_name,
                "status": "NOT_CONFIGURED",
                "connected": False,
                "message": "REDIS_URL or REDIS_HOST is not configured.",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }

        client = self._get_client()
        if not client:
            return {
                "provider": self.provider_name,
                "status": "UNAVAILABLE",
                "connected": False,
                "message": "Failed to create Redis connection client.",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }

        try:
            t0 = time.perf_counter()
            client.ping()
            latency_ms = round((time.perf_counter() - t0) * 1000, 2)
            return {
                "provider": self.provider_name,
                "status": "HEALTHY",
                "connected": True,
                "latency_ms": latency_ms,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        except Exception as e:
            return {
                "provider": self.provider_name,
                "status": "UNREACHABLE",
                "connected": False,
                "error": _sanitize_cache_log_value(e, self._password),
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }


# ---------------------------------------------------------------------------
# Provider Factory & Lifecycle
# ---------------------------------------------------------------------------

_cache_provider_instance: Optional[CacheProvider] = None


def get_cache_provider() -> CacheProvider:
    """Return the active cache provider singleton."""
    global _cache_provider_instance
    if _cache_provider_instance is None:
        is_production = settings.ENV.lower() == "production"
        has_redis_url = bool(os.getenv("REDIS_URL", "").strip() or os.getenv("REDIS_HOST", "").strip())

        if is_production or has_redis_url:
            _cache_provider_instance = ProductionCacheProvider()
            logger.info("Initialized %s | status=%s", _cache_provider_instance.provider_name, _cache_provider_instance.status)
        else:
            _cache_provider_instance = DevelopmentCacheProvider()
            logger.info("Initialized %s | status=%s", _cache_provider_instance.provider_name, _cache_provider_instance.status)

    return _cache_provider_instance


def reset_cache_provider(provider: Optional[CacheProvider] = None) -> None:
    """Reset cache provider singleton for testing."""
    global _cache_provider_instance
    _cache_provider_instance = provider
