"""
config/settings.py
==================
Centralised, environment-aware project settings.

All configuration is loaded from environment variables (via a .env file or
the host OS).  No hardcoded secrets, paths, or API keys appear anywhere else
in the codebase — they must always be sourced from this module.

Usage
-----
    from config.settings import settings

    print(settings.PROJECT_ROOT)
    print(settings.DATA_DIR)
    print(settings.LOG_LEVEL)

Design Notes
------------
*  We use ``python-dotenv`` to load a ``.env`` file at import time so that
   developers never have to set system-wide environment variables manually.
*  All path-type settings are :class:`pathlib.Path` objects so that callers
   can use ``/`` path composition without string concatenation.
*  ``Settings`` is a frozen dataclass-like object (implemented as a plain
   class with properties) so that settings are read-only at runtime.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
import os
from pathlib import Path
import secrets
from typing import Any, MutableMapping, Optional

from dotenv import dotenv_values, load_dotenv

# ---------------------------------------------------------------------------
# Fail-closed environment, .env, and provenance resolution (Task 1.20B-A3.1)
# ---------------------------------------------------------------------------
_PROJECT_ROOT = Path(__file__).resolve().parent.parent

MANDATORY_SECURITY_SETTINGS: tuple[str, ...] = (
    "ENV",
    "AUTH_PROVIDER",
    "JWT_SECRET_KEY",
    "JWT_ALGORITHM",
    "JWT_ISSUER",
    "JWT_AUDIENCE",
)

PROVENANCE_DEPLOYMENT_ENV = "deployment_env"
PROVENANCE_APPROVED_PROVIDER = "approved_config_provider"
PROVENANCE_DOTENV = "dotenv_file"
PROVENANCE_DEV_DEFAULT = "dev_default"
PROVENANCE_DEV_EPHEMERAL = "dev_ephemeral_generated"
PROVENANCE_RUNTIME_OVERRIDE = "runtime_override"
PROVENANCE_MISSING = "missing"

APPROVED_PRODUCTION_SOURCES: frozenset[str] = frozenset({
    PROVENANCE_DEPLOYMENT_ENV,
    PROVENANCE_APPROVED_PROVIDER,
})
DISALLOWED_PRODUCTION_SOURCES: frozenset[str] = frozenset({
    PROVENANCE_DOTENV,
    PROVENANCE_DEV_DEFAULT,
    PROVENANCE_DEV_EPHEMERAL,
    PROVENANCE_MISSING,
})

_KNOWN_TEMPLATE_SECRETS: frozenset[str] = frozenset({
    "",
    "legis_saas_default_secret_key_2026",
    "change_this_jwt_secret_in_production_32chars",
    "local_jwt_secret_key_for_testing_and_development_2026",
})


@dataclass(frozen=True)
class ConfigSettingProvenance:
    """Non-secret metadata describing where a mandatory setting was resolved from."""

    name: str
    source: str
    configured: bool
    approved_for_production: bool
    provider_name: Optional[str] = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "source": self.source,
            "configured": self.configured,
            "approved_for_production": self.approved_for_production,
            "provider_name": self.provider_name,
        }


class ApprovedConfigProvider(ABC):
    """Explicitly approved non-env production secret/configuration provider."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Human-readable identifier of the approved configuration provider."""
        raise NotImplementedError

    @abstractmethod
    def get(self, key: str) -> Optional[str]:
        """Return the configuration value for ``key`` or None if absent."""
        raise NotImplementedError


class MountedSecretsDirConfigProvider(ApprovedConfigProvider):
    """
    Reads secret/config values from an explicitly mounted secrets directory
    (e.g. Kubernetes Secret volume or Docker secrets mount).
    Refuses any .env filenames or directory traversal.
    """

    def __init__(self, secrets_dir: Path) -> None:
        self._secrets_dir = secrets_dir.resolve()

    @property
    def provider_name(self) -> str:
        return "mounted_secrets_dir"

    def get(self, key: str) -> Optional[str]:
        if (
            not key
            or "/" in key
            or "\\" in key
            or ".." in key
            or key.lower().startswith(".env")
        ):
            return None
        candidate = (self._secrets_dir / key).resolve()
        if candidate.parent != self._secrets_dir:
            return None
        if candidate.name.lower().startswith(".env") or not candidate.is_file():
            return None
        try:
            return candidate.read_text(encoding="utf-8").rstrip("\r\n")
        except OSError:
            return None


def _build_approved_config_provider(
    environ: MutableMapping[str, str],
) -> tuple[Optional[ApprovedConfigProvider], Optional[str], Optional[str]]:
    """
    Construct an approved configuration provider strictly from direct deployment
    environment settings (never from .env).
    """
    raw_provider = (environ.get("APPROVED_CONFIG_PROVIDER") or "").strip().lower()
    if not raw_provider:
        return None, None, None

    if raw_provider == "mounted_secrets_dir":
        raw_dir = (environ.get("APPROVED_SECRETS_DIR") or "").strip()
        if not raw_dir:
            return (
                None,
                "mounted_secrets_dir",
                "APPROVED_SECRETS_DIR must be set when APPROVED_CONFIG_PROVIDER='mounted_secrets_dir'.",
            )
        secrets_path = Path(raw_dir)
        if not secrets_path.is_dir():
            return (
                None,
                "mounted_secrets_dir",
                "APPROVED_SECRETS_DIR does not reference an existing directory.",
            )
        return MountedSecretsDirConfigProvider(secrets_path), "mounted_secrets_dir", None

    return (
        None,
        raw_provider,
        f"APPROVED_CONFIG_PROVIDER {raw_provider!r} is not an approved configuration provider; expected 'mounted_secrets_dir' or unset.",
    )


def _read_pre_dotenv_or_provider(
    key: str,
    pre_env_values: dict[str, Optional[str]],
    approved_provider: Optional[ApprovedConfigProvider],
) -> tuple[Optional[str], Optional[str], Optional[str]]:
    """Return (raw_value, source, provider_name) without consulting .env."""
    env_raw = pre_env_values.get(key)
    if env_raw is not None:
        return env_raw, PROVENANCE_DEPLOYMENT_ENV, "os.environ"
    if approved_provider is not None:
        prov_raw = approved_provider.get(key)
        if prov_raw is not None:
            return prov_raw, PROVENANCE_APPROVED_PROVIDER, approved_provider.provider_name
    return None, None, None


def _resolve_runtime_security_config(
    environ: MutableMapping[str, str],
    dotenv_path: Path,
    *,
    approved_provider: Optional[ApprovedConfigProvider] = None,
    approved_provider_name: Optional[str] = None,
    approved_provider_error: Optional[str] = None,
    apply_dotenv: bool = True,
) -> dict[str, Any]:
    """
    Resolve mandatory security configuration fail-closed with source provenance.

    Rules (Task 1.20B-A3.1):
    - Absent ENV never defaults to 'development' and never loads from .env.
    - .env is ONLY loaded when ENV == 'development' (explicitly via deployment
      env or approved provider) and AUTH_PROVIDER is unset or 'development'.
    - Outside explicit development mode, mandatory security settings are read
      exclusively from deployment environment variables or an approved provider.
    """
    if approved_provider is None and approved_provider_name is None and approved_provider_error is None:
        approved_provider, approved_provider_name, approved_provider_error = _build_approved_config_provider(environ)

    pre_env_values: dict[str, Optional[str]] = {
        key: environ.get(key) for key in MANDATORY_SECURITY_SETTINGS
    }

    # 1. Resolve ENV strictly from deployment env or approved provider (never .env, never default)
    raw_env, raw_env_src, raw_env_prov = _read_pre_dotenv_or_provider(
        "ENV", pre_env_values, approved_provider
    )
    env_clean = raw_env.strip().lower() if isinstance(raw_env, str) and raw_env.strip() else ""
    env_prov = ConfigSettingProvenance(
        name="ENV",
        source=raw_env_src if env_clean and raw_env_src else PROVENANCE_MISSING,
        configured=bool(env_clean),
        approved_for_production=bool(env_clean and raw_env_src in APPROVED_PRODUCTION_SOURCES),
        provider_name=raw_env_prov if env_clean else None,
    )

    # 2. Inspect pre-dotenv AUTH_PROVIDER before deciding whether .env can load
    raw_auth_pre, _, _ = _read_pre_dotenv_or_provider(
        "AUTH_PROVIDER", pre_env_values, approved_provider
    )
    auth_pre_clean = raw_auth_pre.strip().lower() if isinstance(raw_auth_pre, str) else ""

    is_explicit_dev_bootstrap = env_clean == "development" and auth_pre_clean in ("", "development")

    dotenv_loaded = False
    dotenv_keys: set[str] = set()
    if is_explicit_dev_bootstrap and apply_dotenv and dotenv_path.is_file():
        before_keys = set(environ.keys())
        if environ is os.environ:
            load_dotenv(dotenv_path, override=False)
        else:
            for k, v in dotenv_values(dotenv_path).items():
                if k not in environ and v is not None:
                    environ[k] = v
        dotenv_loaded = True
        dotenv_keys = set(environ.keys()) - before_keys

    provenance: dict[str, ConfigSettingProvenance] = {"ENV": env_prov}
    resolved: dict[str, str] = {"ENV": env_clean}

    if is_explicit_dev_bootstrap:
        # AUTH_PROVIDER
        raw_ap, ap_src, ap_prov = _read_pre_dotenv_or_provider(
            "AUTH_PROVIDER", pre_env_values, approved_provider
        )
        if raw_ap is not None and raw_ap.strip():
            ap_val = raw_ap.strip().lower()
            provenance["AUTH_PROVIDER"] = ConfigSettingProvenance(
                name="AUTH_PROVIDER",
                source=ap_src or PROVENANCE_DEPLOYMENT_ENV,
                configured=True,
                approved_for_production=(ap_src in APPROVED_PRODUCTION_SOURCES),
                provider_name=ap_prov,
            )
        elif "AUTH_PROVIDER" in dotenv_keys and environ.get("AUTH_PROVIDER", "").strip():
            ap_val = environ["AUTH_PROVIDER"].strip().lower()
            provenance["AUTH_PROVIDER"] = ConfigSettingProvenance(
                name="AUTH_PROVIDER",
                source=PROVENANCE_DOTENV,
                configured=True,
                approved_for_production=False,
                provider_name=".env",
            )
        else:
            ap_val = "development"
            provenance["AUTH_PROVIDER"] = ConfigSettingProvenance(
                name="AUTH_PROVIDER",
                source=PROVENANCE_DEV_DEFAULT,
                configured=True,
                approved_for_production=False,
                provider_name="dev_default",
            )
        resolved["AUTH_PROVIDER"] = ap_val

        # JWT_SECRET_KEY
        raw_sec, sec_src, sec_prov = _read_pre_dotenv_or_provider(
            "JWT_SECRET_KEY", pre_env_values, approved_provider
        )
        if raw_sec is None and "JWT_SECRET_KEY" in dotenv_keys:
            raw_sec = environ.get("JWT_SECRET_KEY", "")
            sec_src = PROVENANCE_DOTENV
            sec_prov = ".env"
        raw_sec_str = raw_sec if isinstance(raw_sec, str) else ""

        if ap_val == "development" and raw_sec_str.strip() in _KNOWN_TEMPLATE_SECRETS:
            sec_val = f"dev_runtime_only_{secrets.token_urlsafe(32)}"
            provenance["JWT_SECRET_KEY"] = ConfigSettingProvenance(
                name="JWT_SECRET_KEY",
                source=PROVENANCE_DEV_EPHEMERAL,
                configured=True,
                approved_for_production=False,
                provider_name="dev_runtime_ephemeral",
            )
        elif raw_sec_str.strip():
            sec_val = raw_sec_str
            provenance["JWT_SECRET_KEY"] = ConfigSettingProvenance(
                name="JWT_SECRET_KEY",
                source=sec_src or PROVENANCE_DEPLOYMENT_ENV,
                configured=True,
                approved_for_production=(sec_src in APPROVED_PRODUCTION_SOURCES),
                provider_name=sec_prov,
            )
        else:
            sec_val = raw_sec_str
            provenance["JWT_SECRET_KEY"] = ConfigSettingProvenance(
                name="JWT_SECRET_KEY",
                source=PROVENANCE_MISSING,
                configured=False,
                approved_for_production=False,
                provider_name=None,
            )
        resolved["JWT_SECRET_KEY"] = sec_val

        # JWT_ALGORITHM
        raw_alg, alg_src, alg_prov = _read_pre_dotenv_or_provider(
            "JWT_ALGORITHM", pre_env_values, approved_provider
        )
        if raw_alg is not None and raw_alg.strip():
            alg_val = raw_alg.strip().upper()
            provenance["JWT_ALGORITHM"] = ConfigSettingProvenance(
                name="JWT_ALGORITHM",
                source=alg_src or PROVENANCE_DEPLOYMENT_ENV,
                configured=True,
                approved_for_production=(alg_src in APPROVED_PRODUCTION_SOURCES),
                provider_name=alg_prov,
            )
        elif "JWT_ALGORITHM" in dotenv_keys and environ.get("JWT_ALGORITHM", "").strip():
            alg_val = environ["JWT_ALGORITHM"].strip().upper()
            provenance["JWT_ALGORITHM"] = ConfigSettingProvenance(
                name="JWT_ALGORITHM",
                source=PROVENANCE_DOTENV,
                configured=True,
                approved_for_production=False,
                provider_name=".env",
            )
        else:
            alg_val = "HS256"
            provenance["JWT_ALGORITHM"] = ConfigSettingProvenance(
                name="JWT_ALGORITHM",
                source=PROVENANCE_DEV_DEFAULT,
                configured=True,
                approved_for_production=False,
                provider_name="dev_default",
            )
        resolved["JWT_ALGORITHM"] = alg_val

        # JWT_ISSUER and JWT_AUDIENCE
        for key in ("JWT_ISSUER", "JWT_AUDIENCE"):
            raw_v, v_src, v_prov = _read_pre_dotenv_or_provider(
                key, pre_env_values, approved_provider
            )
            if raw_v is not None and raw_v.strip():
                resolved[key] = raw_v.strip()
                provenance[key] = ConfigSettingProvenance(
                    name=key,
                    source=v_src or PROVENANCE_DEPLOYMENT_ENV,
                    configured=True,
                    approved_for_production=(v_src in APPROVED_PRODUCTION_SOURCES),
                    provider_name=v_prov,
                )
            elif key in dotenv_keys and environ.get(key, "").strip():
                resolved[key] = environ[key].strip()
                provenance[key] = ConfigSettingProvenance(
                    name=key,
                    source=PROVENANCE_DOTENV,
                    configured=True,
                    approved_for_production=False,
                    provider_name=".env",
                )
            else:
                resolved[key] = ""
                provenance[key] = ConfigSettingProvenance(
                    name=key,
                    source=PROVENANCE_MISSING,
                    configured=False,
                    approved_for_production=False,
                    provider_name=None,
                )
    else:
        # Strict non-development / missing / invalid ENV resolution:
        # Never consult .env, never fall back to dev defaults or ephemeral secrets.
        for key in ("AUTH_PROVIDER", "JWT_SECRET_KEY", "JWT_ALGORITHM", "JWT_ISSUER", "JWT_AUDIENCE"):
            raw_v, v_src, v_prov = _read_pre_dotenv_or_provider(
                key, pre_env_values, approved_provider
            )
            if isinstance(raw_v, str) and raw_v.strip():
                if key == "AUTH_PROVIDER":
                    val = raw_v.strip().lower()
                elif key == "JWT_ALGORITHM":
                    val = raw_v.strip().upper()
                elif key == "JWT_SECRET_KEY":
                    val = raw_v
                else:
                    val = raw_v.strip()
                resolved[key] = val
                provenance[key] = ConfigSettingProvenance(
                    name=key,
                    source=v_src or PROVENANCE_DEPLOYMENT_ENV,
                    configured=True,
                    approved_for_production=(v_src in APPROVED_PRODUCTION_SOURCES),
                    provider_name=v_prov,
                )
            else:
                resolved[key] = raw_v if (key == "JWT_SECRET_KEY" and isinstance(raw_v, str)) else ""
                provenance[key] = ConfigSettingProvenance(
                    name=key,
                    source=PROVENANCE_MISSING,
                    configured=False,
                    approved_for_production=False,
                    provider_name=None,
                )

    return {
        **resolved,
        "provenance": provenance,
        "dotenv_loaded": dotenv_loaded,
        "approved_config_provider": approved_provider_name,
        "approved_config_provider_error": approved_provider_error,
    }


_SECURITY_CONFIG = _resolve_runtime_security_config(
    os.environ,
    _PROJECT_ROOT / ".env",
)


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------


def _env(key: str, default: str | None = None) -> str:
    """Return an environment variable or a default; raise if neither exists."""
    value = os.getenv(key, default)
    if value is None:
        raise EnvironmentError(
            f"Required environment variable '{key}' is not set.  "
            f"Add it to your .env file (see .env.example)."
        )
    return value


def _env_path(key: str, default: str | None = None) -> Path:
    """Return an environment variable interpreted as an absolute path."""
    raw = _env(key, default)
    p = Path(raw)
    return p if p.is_absolute() else _PROJECT_ROOT / p


def _env_bool(key: str, default: bool = False) -> bool:
    """Return an environment variable interpreted as a boolean."""
    return os.getenv(key, str(default)).strip().lower() in {"1", "true", "yes"}


def _env_int(key: str, default: int = 0) -> int:
    """Return an environment variable interpreted as an integer."""
    return int(os.getenv(key, str(default)))


# ---------------------------------------------------------------------------
# Settings class
# ---------------------------------------------------------------------------


class Settings:
    """
    Singleton-style settings object.

    All attributes are computed once at import time.  Access them via the
    module-level ``settings`` instance::

        from config.settings import settings

    Attributes
    ----------
    PROJECT_ROOT : Path
        Absolute path to the repository root.
    DATA_DIR : Path
        Root directory for all data artefacts.
    RAW_DIR : Path
        Raw (unmodified) source data.
    PROCESSED_DIR : Path
        Cleaned and transformed data ready for modelling.
    BILLS_DIR : Path
        Downloaded bill PDFs and associated metadata.
    COMPANIES_DIR : Path
        BSE/NSE company master records.
    MARKET_DIR : Path
        Historical price/volume data from exchanges.
    EXTERNAL_DIR : Path
        Third-party supplementary datasets.
    LOGS_DIR : Path
        Runtime log files.
    LOG_LEVEL : str
        Python logging level (DEBUG, INFO, WARNING, ERROR, CRITICAL).
    LOG_FORMAT : str
        Log record format string.
    ENV : str
        Runtime environment tag: 'development', 'staging', or 'production'.
    DEBUG : bool
        Convenience flag; True when ENV == 'development'.
    PRS_BASE_URL : str
        Base URL for the PRS Legislative Research website.
    LOK_SABHA_BASE_URL : str
        Base URL for the Lok Sabha website.
    RAJYA_SABHA_BASE_URL : str
        Base URL for the Rajya Sabha website.
    DB_URL : str
        Database connection URL (SQLite by default for MVP).
    REQUEST_TIMEOUT_SECONDS : int
        HTTP request timeout for scrapers.
    REQUEST_DELAY_SECONDS : float
        Polite delay between successive HTTP requests.
    """

    # ------------------------------------------------------------------
    # Core paths
    # ------------------------------------------------------------------
    PROJECT_ROOT: Path = _PROJECT_ROOT

    DATA_DIR: Path = _env_path("DATA_DIR", str(_PROJECT_ROOT / "data"))
    RAW_DIR: Path = _env_path("RAW_DIR", str(_PROJECT_ROOT / "data" / "raw"))
    PROCESSED_DIR: Path = _env_path("PROCESSED_DIR", str(_PROJECT_ROOT / "data" / "processed"))
    BILLS_DIR: Path = _env_path("BILLS_DIR", str(_PROJECT_ROOT / "data" / "bills"))
    STATE_BILLS_DIR: Path = _env_path("STATE_BILLS_DIR", str(_PROJECT_ROOT / "data" / "state_bills"))
    COMPANIES_DIR: Path = _env_path("COMPANIES_DIR", str(_PROJECT_ROOT / "data" / "companies"))
    MARKET_DIR: Path = _env_path("MARKET_DIR", str(_PROJECT_ROOT / "data" / "market"))
    EXTERNAL_DIR: Path = _env_path("EXTERNAL_DIR", str(_PROJECT_ROOT / "data" / "external"))
    LOGS_DIR: Path = _env_path("LOGS_DIR", str(_PROJECT_ROOT / "logs"))
    STAT_RESULTS_DIR: Path = _env_path("STAT_RESULTS_DIR", str(_PROJECT_ROOT / "data" / "statistical_results"))

    # ------------------------------------------------------------------
    # Feature Engineering (Task 5.1)
    # ------------------------------------------------------------------
    # Root directory for feature dataset artefacts (Parquet + CSV)
    FEATURES_DIR: Path = _env_path("FEATURES_DIR", str(_PROJECT_ROOT / "data" / "features"))
    # Filename (without extension) for the master feature dataset
    FEATURE_DATASET_NAME: str = _env("FEATURE_DATASET_NAME", "master_feature_dataset")
    # Root directory for fused datasets (Task 5.3)
    FUSED_DIR: Path = _env_path("FUSED_DIR", str(_PROJECT_ROOT / "data" / "fused"))

    # ------------------------------------------------------------------
    # NLP Embedding Engine (Task 5.2)
    # ------------------------------------------------------------------
    EMBEDDINGS_DIR: Path = _env_path("EMBEDDINGS_DIR", str(_PROJECT_ROOT / "data" / "embeddings"))
    DEFAULT_EMBEDDING_MODEL: str = os.getenv("DEFAULT_EMBEDDING_MODEL", "finbert")
    DEFAULT_POOLING_STRATEGY: str = os.getenv("DEFAULT_POOLING_STRATEGY", "mean")

    # Model mapping from user-friendly name to Hugging Face model IDs
    MODEL_MAPPING: dict[str, str] = {
        "finbert": "ProsusAI/finbert",
        "legal-roberta": "lexlms/legal-roberta-base"
    }

    # Model dimensions
    EMBEDDING_DIMENSIONS: dict[str, int] = {
        "finbert": 768,
        "legal-roberta": 768
    }

    # ------------------------------------------------------------------
    # Logging
    # ------------------------------------------------------------------
    LOG_LEVEL: str = _env("LOG_LEVEL", "INFO").upper()
    LOG_FORMAT: str = _env(
        "LOG_FORMAT",
        "%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
    )

    # ------------------------------------------------------------------
    # Runtime environment (fail-closed: never default missing ENV to dev)
    # ------------------------------------------------------------------
    ENV: str = _SECURITY_CONFIG["ENV"]
    DEBUG: bool = (
        ENV == "development" and _SECURITY_CONFIG["AUTH_PROVIDER"] == "development"
    )

    # ------------------------------------------------------------------
    # External data sources (URLs)
    # ------------------------------------------------------------------
    PRS_BASE_URL: str = _env("PRS_BASE_URL", "https://prsindia.org")
    LOK_SABHA_BASE_URL: str = _env("LOK_SABHA_BASE_URL", "https://loksabha.nic.in")
    RAJYA_SABHA_BASE_URL: str = _env("RAJYA_SABHA_BASE_URL", "https://rajyasabha.nic.in")

    # ------------------------------------------------------------------
    # Database
    # ------------------------------------------------------------------
    DB_URL: str = _env("DB_URL", f"sqlite:///{_PROJECT_ROOT / 'data' / 'legislative_intel.db'}")

    # ------------------------------------------------------------------
    # HTTP / scraping behaviour
    # ------------------------------------------------------------------
    REQUEST_TIMEOUT_SECONDS: int = _env_int("REQUEST_TIMEOUT_SECONDS", 30)
    REQUEST_DELAY_SECONDS: float = float(_env("REQUEST_DELAY_SECONDS", "1.5"))

    # ------------------------------------------------------------------
    # Future: API keys (read from env, never hardcoded)
    # ------------------------------------------------------------------
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
    NSE_API_KEY: str = os.getenv("NSE_API_KEY", "")
    BSE_API_KEY: str = os.getenv("BSE_API_KEY", "")

    # ------------------------------------------------------------------
    # Future: Model configuration stubs
    # ------------------------------------------------------------------
    MODEL_DIR: Path = _env_path("MODEL_DIR", str(_PROJECT_ROOT / "models" / "artefacts"))
    RANDOM_SEED: int = _env_int("RANDOM_SEED", 42)
    TEST_SIZE: float = float(_env("TEST_SIZE", "0.2"))

    # ------------------------------------------------------------------
    # ML Training Engine (Task 6.1)
    # ------------------------------------------------------------------
    # Root directory for ML-ready datasets (training + research splits)
    ML_DATA_DIR: Path = _env_path("ML_DATA_DIR", str(_PROJECT_ROOT / "data" / "ml"))
    # Root directory for trained model artefacts per target
    ML_MODELS_DIR: Path = _env_path("ML_MODELS_DIR", str(_PROJECT_ROOT / "models"))
    # Feature-selection mode to load as input to training
    ML_DEFAULT_MODE: str = _env("ML_DEFAULT_MODE", "structured")
    # Number of chronological folds for TimeSeriesSplit
    ML_N_SPLITS: int = _env_int("ML_N_SPLITS", 5)
    # Random seed for reproducibility
    ML_RANDOM_SEED: int = _env_int("ML_RANDOM_SEED", 42)
    # Root directory for ML model evaluation reports (Task 6.2)
    ML_EVAL_DIR: Path = _env_path("ML_EVAL_DIR", str(_PROJECT_ROOT / "evaluation"))

    # ------------------------------------------------------------------
    # Explainability Engine (Task 6.3)
    # ------------------------------------------------------------------
    # Root directory for SHAP explanations, feature importance, and plots
    EXPLAINABILITY_DIR: Path = _env_path(
        "EXPLAINABILITY_DIR", str(_PROJECT_ROOT / "explainability")
    )

    # ------------------------------------------------------------------
    # Historical Backtesting Engine (Task 6.4)
    # ------------------------------------------------------------------
    # Root directory for backtest run outputs, metrics, and plots
    BACKTEST_DIR: Path = _env_path(
        "BACKTEST_DIR", str(_PROJECT_ROOT / "data" / "backtests")
    )
    DEFAULT_TRANSACTION_COST: float = float(
        os.getenv("DEFAULT_TRANSACTION_COST", "0.0010")
    )  # 10 bps
    DEFAULT_BROKERAGE: float = float(
        os.getenv("DEFAULT_BROKERAGE", "0.0005")
    )  # 5 bps
    DEFAULT_SLIPPAGE: float = float(
        os.getenv("DEFAULT_SLIPPAGE", "0.0005")
    )  # 5 bps

    # ------------------------------------------------------------------
    # Statistical Significance Settings
    # ------------------------------------------------------------------
    STAT_SIGNIFICANCE_ALPHA: float = float(os.getenv("STAT_SIGNIFICANCE_ALPHA", "0.05"))
    STAT_SIGNIFICANCE_T_THRESHOLD: float = float(os.getenv("STAT_SIGNIFICANCE_T_THRESHOLD", "1.96"))
    EFFECT_SIZE_MEDIUM_THRESHOLD: float = float(os.getenv("EFFECT_SIZE_MEDIUM_THRESHOLD", "0.02"))
    EFFECT_SIZE_LARGE_THRESHOLD: float = float(os.getenv("EFFECT_SIZE_LARGE_THRESHOLD", "0.05"))

    # ------------------------------------------------------------------
    # Label Generation Settings (Task 4.4)
    # ------------------------------------------------------------------

    # Directory where LabelRecord JSON files are persisted
    LABELS_DIR: Path = _env_path("LABELS_DIR", str(_PROJECT_ROOT / "data" / "labels"))

    # Direction label thresholds (fraction, e.g. 0.02 = 2%)
    # CAR > +LABEL_POSITIVE_CAR_THRESHOLD AND significant → POSITIVE
    LABEL_POSITIVE_CAR_THRESHOLD: float = float(os.getenv("LABEL_POSITIVE_CAR_THRESHOLD", "0.02"))
    # CAR < −LABEL_NEGATIVE_CAR_THRESHOLD AND significant → NEGATIVE
    LABEL_NEGATIVE_CAR_THRESHOLD: float = float(os.getenv("LABEL_NEGATIVE_CAR_THRESHOLD", "0.02"))

    # Market-moving label threshold (fraction)
    # True if significant AND |CAR| > threshold
    LABEL_MARKET_MOVING_CAR_THRESHOLD: float = float(
        os.getenv("LABEL_MARKET_MOVING_CAR_THRESHOLD", "0.02")
    )

    # Impact-strength CAR range boundaries (absolute CAR fractions)
    # |CAR| < LOW_MAX                     → LOW
    # LOW_MAX  ≤ |CAR| < MEDIUM_MAX       → MEDIUM
    # MEDIUM_MAX ≤ |CAR| < HIGH_MAX       → HIGH
    # |CAR| ≥ HIGH_MAX                    → VERY_HIGH
    LABEL_STRENGTH_LOW_MAX: float = float(os.getenv("LABEL_STRENGTH_LOW_MAX", "0.01"))
    LABEL_STRENGTH_MEDIUM_MAX: float = float(os.getenv("LABEL_STRENGTH_MEDIUM_MAX", "0.03"))
    LABEL_STRENGTH_HIGH_MAX: float = float(os.getenv("LABEL_STRENGTH_HIGH_MAX", "0.06"))

    # Confidence label p-value thresholds
    # HIGH   : p_value ≤ CONFIDENCE_HIGH_PVALUE  AND effect_size == "Large"
    # MEDIUM : p_value ≤ CONFIDENCE_MEDIUM_PVALUE OR  effect_size in {Medium, Large}
    # LOW    : everything else
    LABEL_CONFIDENCE_HIGH_PVALUE: float = float(
        os.getenv("LABEL_CONFIDENCE_HIGH_PVALUE", "0.01")
    )
    LABEL_CONFIDENCE_MEDIUM_PVALUE: float = float(
        os.getenv("LABEL_CONFIDENCE_MEDIUM_PVALUE", "0.05")
    )

    # ------------------------------------------------------------------
    # Anticipation Bias / Pre-Event Analysis Engine (Task 6.5)
    # ------------------------------------------------------------------
    # Root directory for anticipation scores, statistics, and validation reports
    ANTICIPATION_DIR: Path = _env_path(
        "ANTICIPATION_DIR", str(_PROJECT_ROOT / "data" / "anticipation")
    )
    # Pre-event analysis windows (trading-day offsets)
    ANTICIPATION_WINDOWS: list[str] = [
        "[-30,-21]",
        "[-20,-11]",
        "[-10,-6]",
        "[-5,-3]",
        "[-2,-1]",
    ]
    ANTICIPATION_CUMULATIVE_WINDOW: str = "[-30,-1]"

    # Configurable detection thresholds
    ANTICIPATION_Z_THRESHOLD: float = float(
        os.getenv("ANTICIPATION_Z_THRESHOLD", "1.96")
    )
    ANTICIPATION_CAR_MAGNITUDE_THRESHOLD: float = float(
        os.getenv("ANTICIPATION_CAR_MAGNITUDE_THRESHOLD", "0.02")
    )  # 2.0%
    ANTICIPATION_SUSTAINED_DIRECTION_RATIO: float = float(
        os.getenv("ANTICIPATION_SUSTAINED_DIRECTION_RATIO", "0.70")
    )  # 70%
    ANTICIPATION_IMMEDIATE_CAR_THRESHOLD: float = float(
        os.getenv("ANTICIPATION_IMMEDIATE_CAR_THRESHOLD", "0.015")
    )  # 1.5%
    ANTICIPATION_FLAG_THRESHOLD: float = float(
        os.getenv("ANTICIPATION_FLAG_THRESHOLD", "0.50")
    )

    # Classification thresholds
    ANTICIPATION_STRONG_THRESHOLD: float = float(
        os.getenv("ANTICIPATION_STRONG_THRESHOLD", "0.75")
    )
    ANTICIPATION_MODERATE_THRESHOLD: float = float(
        os.getenv("ANTICIPATION_MODERATE_THRESHOLD", "0.50")
    )
    ANTICIPATION_WEAK_THRESHOLD: float = float(
        os.getenv("ANTICIPATION_WEAK_THRESHOLD", "0.25")
    )

    # Observation thresholds
    ANTICIPATION_MIN_OBSERVATIONS_PER_WINDOW: int = _env_int(
        "ANTICIPATION_MIN_OBSERVATIONS_PER_WINDOW", 2
    )
    ANTICIPATION_MIN_CUMULATIVE_OBSERVATIONS: int = _env_int(
        "ANTICIPATION_MIN_CUMULATIVE_OBSERVATIONS", 15
    )

    # ------------------------------------------------------------------
    # Anticipation Evidence Enrichment & Media Diffusion (Task 8.29)
    # ------------------------------------------------------------------
    ANTICIPATION_EVIDENCE_DIR: Path = _env_path(
        "ANTICIPATION_EVIDENCE_DIR", str(_PROJECT_ROOT / "data" / "anticipation_evidence")
    )

    # ------------------------------------------------------------------
    # Final Prediction & Decision Engine (Task 7.1)
    # ------------------------------------------------------------------
    PREDICTIONS_DIR: Path = _env_path(
        "PREDICTIONS_DIR", str(_PROJECT_ROOT / "data" / "predictions")
    )
    PREDICTION_DEFAULT_EVENT_WINDOW: str = os.getenv(
        "PREDICTION_DEFAULT_EVENT_WINDOW", "[-20,+20]"
    )

    # ------------------------------------------------------------------
    # Decision Support & Risk Scoring Engine (Task 7.2)
    # ------------------------------------------------------------------
    DECISION_SUPPORT_DIR: Path = _env_path(
        "DECISION_SUPPORT_DIR", str(_PROJECT_ROOT / "data" / "decision_support")
    )
    DECISION_VERSION: str = os.getenv("DECISION_VERSION", "v1.0")

    # ------------------------------------------------------------------
    # Stakeholder Reporting Engine (Task 7.3)
    # ------------------------------------------------------------------
    REPORTS_DIR: Path = _env_path(
        "REPORTS_DIR", str(_PROJECT_ROOT / "data" / "reports")
    )
    REPORT_VERSION: str = os.getenv("REPORT_VERSION", "v1.0")

    # Impact scoring weights & parameters
    DECISION_WEIGHT_DIRECTION_POLARITY: float = float(
        os.getenv("DECISION_WEIGHT_DIRECTION_POLARITY", "0.50")
    )
    DECISION_WEIGHT_IMPACT_STRENGTH: float = float(
        os.getenv("DECISION_WEIGHT_IMPACT_STRENGTH", "0.50")
    )
    DECISION_ANTICIPATION_DISCOUNT_FACTOR: float = float(
        os.getenv("DECISION_ANTICIPATION_DISCOUNT_FACTOR", "0.30")
    )

    # Risk scoring composite component weights (sum to 1.0)
    DECISION_RISK_UNCERTAINTY_WEIGHT: float = float(
        os.getenv("DECISION_RISK_UNCERTAINTY_WEIGHT", "0.30")
    )
    DECISION_RISK_ANTICIPATION_WEIGHT: float = float(
        os.getenv("DECISION_RISK_ANTICIPATION_WEIGHT", "0.25")
    )
    DECISION_RISK_TAIL_MAGNITUDE_WEIGHT: float = float(
        os.getenv("DECISION_RISK_TAIL_MAGNITUDE_WEIGHT", "0.25")
    )
    DECISION_RISK_DIRECTIONAL_CONFLICT_WEIGHT: float = float(
        os.getenv("DECISION_RISK_DIRECTIONAL_CONFLICT_WEIGHT", "0.20")
    )

    # Risk category threshold boundaries
    RISK_THRESHOLD_VERY_LOW: float = float(
        os.getenv("RISK_THRESHOLD_VERY_LOW", "0.20")
    )
    RISK_THRESHOLD_LOW: float = float(
        os.getenv("RISK_THRESHOLD_LOW", "0.40")
    )
    RISK_THRESHOLD_MODERATE: float = float(
        os.getenv("RISK_THRESHOLD_MODERATE", "0.60")
    )
    RISK_THRESHOLD_HIGH: float = float(
        os.getenv("RISK_THRESHOLD_HIGH", "0.80")
    )

    # -----------------------------------------------------------------------
    # Task 8.10 — Groq AI Intelligence & Explanation Layer
    # -----------------------------------------------------------------------
    GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")
    GROQ_MODEL: str = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
    GROQ_TIMEOUT: float = float(os.getenv("GROQ_TIMEOUT", "30.0"))
    GROQ_MAX_TOKENS: int = int(os.getenv("GROQ_MAX_TOKENS", "1024"))
    GROQ_TEMPERATURE: float = float(os.getenv("GROQ_TEMPERATURE", "0.2"))
    AI_CACHE_DIR: Path = _env_path("AI_CACHE_DIR", "data/ai_cache")

    # -----------------------------------------------------------------------
    # Task 8.11 — Live Legislative Monitoring & Automatic Update Scheduler
    # -----------------------------------------------------------------------
    # Master switch — set to true to enable background scheduled monitoring
    LEGISLATIVE_MONITOR_ENABLED: bool = _env_bool("LEGISLATIVE_MONITOR_ENABLED", False)
    # How often to check Central sources (hours); default 24h
    CENTRAL_MONITOR_INTERVAL: int = _env_int("CENTRAL_MONITOR_INTERVAL", 24)
    # How often to check State sources (hours); default 48h
    STATE_MONITOR_INTERVAL: int = _env_int("STATE_MONITOR_INTERVAL", 48)
    # Maximum retries per source before marking as FAILED
    MONITOR_MAX_RETRIES: int = _env_int("MONITOR_MAX_RETRIES", 3)
    # Per-source HTTP timeout in seconds
    MONITOR_TIMEOUT: int = _env_int("MONITOR_TIMEOUT", 60)
    # Root directory for monitoring run records, change events, and bill versions
    MONITORING_DIR: Path = _env_path("MONITORING_DIR", str(_PROJECT_ROOT / "storage" / "monitoring"))

    # -----------------------------------------------------------------------
    # Task 8.13 — Watchlists & Alerts Foundation
    # -----------------------------------------------------------------------
    WATCHLIST_DIR: Path = _env_path("WATCHLIST_DIR", str(_PROJECT_ROOT / "storage" / "watchlists"))
    PORTFOLIO_DIR: Path = _env_path("PORTFOLIO_DIR", str(_PROJECT_ROOT / "storage" / "portfolios"))
    ALERTS_DIR: Path = _env_path("ALERTS_DIR", str(_PROJECT_ROOT / "storage" / "alerts"))
    USERS_DIR: Path = _env_path("USERS_DIR", str(_PROJECT_ROOT / "storage" / "users"))
    TENANTS_DIR: Path = _env_path("TENANTS_DIR", str(_PROJECT_ROOT / "storage" / "tenants"))
    AUDIT_DIR: Path = _env_path("AUDIT_DIR", str(_PROJECT_ROOT / "storage" / "audit"))
    AI_USAGE_DIR: Path = _env_path("AI_USAGE_DIR", str(_PROJECT_ROOT / "storage" / "ai_usage"))
    # Task 8.13.5 — Alert Aggregation & Digest Pipeline
    ALERT_GROUPS_DIR: Path = _env_path("ALERT_GROUPS_DIR", str(_PROJECT_ROOT / "storage" / "alerts" / "groups"))
    ALERT_DIGESTS_DIR: Path = _env_path("ALERT_DIGESTS_DIR", str(_PROJECT_ROOT / "storage" / "alerts" / "digests"))
    ALERT_AGGREGATION_WINDOW_HOURS: int = _env_int("ALERT_AGGREGATION_WINDOW_HOURS", 24)
    # Task 8.13.7 — Outbound Delivery Providers & Webhooks
    ALERT_DELIVERIES_DIR: Path = _env_path("ALERT_DELIVERIES_DIR", str(_PROJECT_ROOT / "storage" / "alerts" / "deliveries"))
    WEBHOOK_TIMEOUT: int = _env_int("WEBHOOK_TIMEOUT", 10)
    WEBHOOK_MAX_RETRIES: int = _env_int("WEBHOOK_MAX_RETRIES", 3)
    WEBHOOK_RETRY_BACKOFF: float = float(os.getenv("WEBHOOK_RETRY_BACKOFF", "0.5"))

    # -----------------------------------------------------------------------
    # Task 8.14.2 — FastAPI REST Service & API Layer
    # -----------------------------------------------------------------------
    API_V1_STR: str = _env("API_V1_STR", "/api/v1")
    API_TITLE: str = "Indian Parliamentary Intelligence & Market Impact API"
    API_VERSION: str = "1.0.0"
    API_CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "API_CORS_ORIGINS",
            "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8000,http://127.0.0.1:8000",
        ).split(",")
        if origin.strip()
    ]

    # Task 8.17 — Rate Limiting Settings
    RATE_LIMIT_ENABLED: bool = _env_bool("RATE_LIMIT_ENABLED", False)
    RATE_LIMIT_DEFAULT_RPM: int = _env_int("RATE_LIMIT_DEFAULT_RPM", 120)
    RATE_LIMIT_AI_RPM: int = _env_int("RATE_LIMIT_AI_RPM", 30)
    RATE_LIMIT_MONITORING_RPM: int = _env_int("RATE_LIMIT_MONITORING_RPM", 10)

    # Task 8.31E-A — Groq AI Assistant Settings
    GROQ_API_KEY: str = _env("GROQ_API_KEY", "")
    GROQ_MODEL: str = _env("GROQ_MODEL", "openai/gpt-oss-120b")
    GROQ_TIMEOUT: float = float(os.getenv("GROQ_TIMEOUT", "30.0"))
    GROQ_MAX_TOKENS: int = _env_int("GROQ_MAX_TOKENS", 1024)
    GROQ_TEMPERATURE: float = float(os.getenv("GROQ_TEMPERATURE", "0.2"))

    # -----------------------------------------------------------------------
    # Task 1.20B-A3 / A3.1 — Fail-Closed Authentication, JWT & Provenance
    # -----------------------------------------------------------------------
    AUTH_PROVIDER: str = _SECURITY_CONFIG["AUTH_PROVIDER"]
    JWT_SECRET_KEY: str = _SECURITY_CONFIG["JWT_SECRET_KEY"]
    JWT_ALGORITHM: str = _SECURITY_CONFIG["JWT_ALGORITHM"]
    JWT_ISSUER: str = _SECURITY_CONFIG["JWT_ISSUER"]
    JWT_AUDIENCE: str = _SECURITY_CONFIG["JWT_AUDIENCE"]
    DOTENV_LOADED: bool = bool(_SECURITY_CONFIG["dotenv_loaded"])
    APPROVED_CONFIG_PROVIDER: Optional[str] = _SECURITY_CONFIG["approved_config_provider"]
    APPROVED_CONFIG_PROVIDER_ERROR: Optional[str] = _SECURITY_CONFIG["approved_config_provider_error"]
    _INITIAL_SECURITY_PROVENANCE: dict[str, ConfigSettingProvenance] = _SECURITY_CONFIG["provenance"]

    def get_security_config_provenance(self) -> dict[str, dict[str, Any]]:
        """
        Return non-secret provenance metadata for each mandatory security setting.
        Never includes actual secret values or prefixes.
        """
        out: dict[str, dict[str, Any]] = {}
        for key in MANDATORY_SECURITY_SETTINGS:
            val = getattr(self, key, "")
            if not isinstance(val, str) or not val.strip():
                out[key] = ConfigSettingProvenance(
                    name=key,
                    source=PROVENANCE_MISSING,
                    configured=False,
                    approved_for_production=False,
                    provider_name=None,
                ).to_dict()
            elif key in self.__dict__:
                out[key] = ConfigSettingProvenance(
                    name=key,
                    source=PROVENANCE_RUNTIME_OVERRIDE,
                    configured=True,
                    approved_for_production=False,
                    provider_name="runtime_override",
                ).to_dict()
            else:
                out[key] = self._INITIAL_SECURITY_PROVENANCE[key].to_dict()
        return out

    def format_security_config_provenance(self) -> str:
        """Format non-secret provenance summary suitable for startup diagnostics."""
        prov = self.get_security_config_provenance()
        return ", ".join(
            f"{key}={prov[key]['source']}" for key in MANDATORY_SECURITY_SETTINGS
        )

    def ensure_directories(self) -> None:
        """Create all required project directories if they do not already exist."""
        dirs = [
            self.DATA_DIR,
            self.RAW_DIR,
            self.PROCESSED_DIR,
            self.BILLS_DIR,
            self.STATE_BILLS_DIR,
            self.COMPANIES_DIR,
            self.MARKET_DIR,
            self.EXTERNAL_DIR,
            self.LOGS_DIR,
            self.MODEL_DIR,
            self.STAT_RESULTS_DIR,
            self.LABELS_DIR,
            self.FEATURES_DIR,
            self.EMBEDDINGS_DIR,
            self.FUSED_DIR,
            # Task 6.1 — ML Training
            self.ML_DATA_DIR,
            self.ML_MODELS_DIR,
            # Task 6.2 — ML Evaluation
            self.ML_EVAL_DIR,
            # Task 6.3 — Explainability Engine
            self.EXPLAINABILITY_DIR,
            # Task 6.4 — Historical Backtesting Engine
            self.BACKTEST_DIR,
            # Task 6.5 — Anticipation Bias Engine
            self.ANTICIPATION_DIR,
            # Task 7.1 — Final Prediction Engine
            self.PREDICTIONS_DIR,
            # Task 7.2 — Decision Support Engine
            self.DECISION_SUPPORT_DIR,
            # Task 7.3 — Stakeholder Reporting Engine
            self.REPORTS_DIR,
            # Task 8.10 — AI Explanation Cache
            self.AI_CACHE_DIR,
            # Task 8.11 — Legislative Monitoring
            self.MONITORING_DIR,
            self.MONITORING_DIR / "monitoring_runs",
            self.MONITORING_DIR / "change_events",
            self.MONITORING_DIR / "bill_versions",
            self.MONITORING_DIR / "notification_events",
            # Task 8.13 — Watchlists & Alerts
            self.USERS_DIR,
            self.TENANTS_DIR,
            self.AUDIT_DIR,
            self.AI_USAGE_DIR,
            self.WATCHLIST_DIR,
            self.PORTFOLIO_DIR,
            self.ALERTS_DIR,
            self.ALERTS_DIR / "rules",
            self.ALERTS_DIR / "events",
            self.ALERTS_DIR / "notifications",
            self.ALERTS_DIR / "preferences",
            self.ALERT_GROUPS_DIR,
            self.ALERT_DIGESTS_DIR,
            self.ALERT_DELIVERIES_DIR,
        ]
        for directory in dirs:
            directory.mkdir(parents=True, exist_ok=True)

    def __repr__(self) -> str:
        return (
            f"<Settings env={self.ENV!r} "
            f"project_root={self.PROJECT_ROOT!r} "
            f"log_level={self.LOG_LEVEL!r}>"
        )


# ---------------------------------------------------------------------------
# Module-level singleton
# ---------------------------------------------------------------------------
settings = Settings()
