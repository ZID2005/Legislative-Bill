"""
api/dependencies.py
===================
Dependency injection providers for services, repositories,
and multi-tenant user authentication.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional
import uuid
from fastapi import Depends, Header, Request

from config.logging_config import get_logger
from config.settings import (
    MANDATORY_SECURITY_SETTINGS,
    PROVENANCE_DEV_DEFAULT,
    PROVENANCE_DEV_EPHEMERAL,
    PROVENANCE_DOTENV,
    settings,
)
from api.errors import ForbiddenError, UnauthorizedError
from schemas.audit_log import AuditLogEntry
from schemas.anticipation import AnticipationScore
from schemas.decision import DecisionSupportRecord
from schemas.prediction import PredictionRecord
from services.ai.ai_explanation_service import AIExplanationService
from services.bill_dossier_service import BillDossierService
from services.company_intelligence_service import CompanyIntelligenceService
from services.industry_intelligence_service import IndustryIntelligenceService
from services.monitoring.monitoring_runner import MonitoringRunner
from services.monitoring.scheduler import LegislativeScheduler
from services.monitoring.source_registry import MonitoringSourceRegistry
from services.notification_center_service import NotificationCenterService
from services.state_knowledge_service import StateKnowledgeService
from services.unified_legislative_discovery import UnifiedLegislativeDiscoveryService
from services.watchlist_service import WatchlistService
from storage.alert_event_repository import AlertEventRepository
from storage.alert_group_repository import AlertGroupRepository
from storage.alert_preference_repository import AlertPreferenceRepository
from services.alert_digest_service import AlertDigestService
from storage.anticipation_repository import AnticipationRepository
from storage.decision_repository import DecisionRepository
from storage.monitoring_repository import MonitoringRepository
from storage.prediction_repository import PredictionRepository
from storage.report_repository import ReportRepository
from storage.knowledge_repository import KnowledgeRepository
from storage.state_bill_repository import StateBillRepository
from storage.state_corporate_exposure_repository import StateCorporateExposureRepository
from storage.company_exposure_repository import CompanyExposureRepository
from storage.state_knowledge_repository import StateKnowledgeRepository
from storage.tenant_repository import TenantRepository
from storage.user_repository import UserRepository
from storage.audit_log_repository import AuditLogRepository
from storage.portfolio_repository import PortfolioRepository
from services.decision_intelligence_service import DecisionIntelligenceService
from services.ai_usage_service import AIUsageService
from services.entitlement_service import EntitlementService
from services.account_service import AccountService
from services.anticipation_evidence.evidence_repository import AnticipationEvidenceRepository
from services.anticipation_evidence.evidence_service import AnticipationEvidenceService

logger = get_logger(__name__)


from api.auth.provider import (
    CurrentUser,
    ProductionAuthProvider,
    VALID_AUTH_PROVIDERS,
    VALID_ENVIRONMENTS,
    extract_bearer_token,
    get_auth_provider,
    is_explicit_development_env,
    verify_jwt_token,
)


def get_current_user(
    authorization: Optional[str] = Header(None, alias="Authorization"),
    x_tenant_id: Optional[str] = Header(None, alias="X-Tenant-ID"),
    x_user_id: Optional[str] = Header(None, alias="X-User-ID"),
) -> CurrentUser:
    """
    Dependency extracting current user and tenant identity via configured AuthProvider.

    Security & Architecture Rules:
    1. In production (or when AUTH_PROVIDER=jwt), a valid Bearer token is mandatory.
    2. In development / testing, allows X-Tenant-ID and X-User-ID headers to test
       multi-tenant boundary enforcement, falling back to ('default_user', 'default_tenant').
    3. Never accepts arbitrary tenant_id in query parameters for user-owned resources.
    """
    provider = get_auth_provider()
    return provider.authenticate(
        authorization=authorization,
        x_tenant_id=x_tenant_id,
        x_user_id=x_user_id,
    )


def require_role(allowed_roles: list[str]):
    """Enforce that the authenticated user possesses one of the allowed roles."""
    allowed_upper = [r.upper() for r in allowed_roles]

    def _role_checker(current_user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        user_roles_upper = [r.upper() for r in current_user.roles]
        if not any(r in allowed_upper for r in user_roles_upper):
            raise ForbiddenError(
                code="INSUFFICIENT_PERMISSIONS",
                message=f"Action requires one of roles: {allowed_roles}. Current role: {current_user.role}",
                details={"required_roles": allowed_roles, "user_role": current_user.role},
            )
        return current_user

    return _role_checker


def require_owner(current_user: CurrentUser = Depends(require_role(["OWNER"]))) -> CurrentUser:
    return current_user


def require_admin(current_user: CurrentUser = Depends(require_role(["OWNER", "ADMIN"]))) -> CurrentUser:
    return current_user


def require_member(current_user: CurrentUser = Depends(require_role(["OWNER", "ADMIN", "MEMBER"]))) -> CurrentUser:
    return current_user


# ---------------------------------------------------------------------------
# Service & Repository Singletons
# ---------------------------------------------------------------------------

_discovery_service: Optional[UnifiedLegislativeDiscoveryService] = None
_company_intelligence_service: Optional[CompanyIntelligenceService] = None
_prediction_repository: Optional[PredictionRepository] = None
_decision_repository: Optional[DecisionRepository] = None
_anticipation_repository: Optional[AnticipationRepository] = None
_report_repository: Optional[ReportRepository] = None
_state_knowledge_service: Optional[StateKnowledgeService] = None
_state_bill_repository: Optional[StateBillRepository] = None
_state_knowledge_repository: Optional[StateKnowledgeRepository] = None
_central_knowledge_repository: Optional[KnowledgeRepository] = None
_state_corporate_repository: Optional[StateCorporateExposureRepository] = None
_watchlist_service: Optional[WatchlistService] = None
_alert_event_repository: Optional[AlertEventRepository] = None
_alert_group_repository: Optional[AlertGroupRepository] = None
_notification_center_service: Optional[NotificationCenterService] = None
_monitoring_runner: Optional[MonitoringRunner] = None
_monitoring_repository: Optional[MonitoringRepository] = None
_monitoring_source_registry: Optional[MonitoringSourceRegistry] = None
_legislative_scheduler: Optional[LegislativeScheduler] = None
_ai_explanation_service: Optional[AIExplanationService] = None

# In-memory caches for static/frozen artifacts to guarantee sub-5ms latency
_cached_predictions: Optional[list[PredictionRecord]] = None
_cached_predictions_by_id: Optional[dict[str, PredictionRecord]] = None
_cached_decisions_by_id: Optional[dict[str, DecisionSupportRecord]] = None


def get_discovery_service() -> UnifiedLegislativeDiscoveryService:
    global _discovery_service
    if _discovery_service is None:
        _discovery_service = UnifiedLegislativeDiscoveryService()
    return _discovery_service


def get_company_intelligence_service() -> CompanyIntelligenceService:
    global _company_intelligence_service
    if _company_intelligence_service is None:
        _company_intelligence_service = CompanyIntelligenceService()
    return _company_intelligence_service


def get_prediction_repository() -> PredictionRepository:
    global _prediction_repository
    if _prediction_repository is None:
        _prediction_repository = PredictionRepository()
    return _prediction_repository


def get_decision_repository() -> DecisionRepository:
    global _decision_repository
    if _decision_repository is None:
        _decision_repository = DecisionRepository()
    return _decision_repository


def get_anticipation_repository() -> AnticipationRepository:
    global _anticipation_repository
    if _anticipation_repository is None:
        _anticipation_repository = AnticipationRepository()
    return _anticipation_repository


_anticipation_evidence_repository: Optional[AnticipationEvidenceRepository] = None
_anticipation_evidence_service: Optional[AnticipationEvidenceService] = None


def get_anticipation_evidence_repository() -> AnticipationEvidenceRepository:
    global _anticipation_evidence_repository
    if _anticipation_evidence_repository is None:
        _anticipation_evidence_repository = AnticipationEvidenceRepository()
    return _anticipation_evidence_repository


def get_anticipation_evidence_service() -> AnticipationEvidenceService:
    global _anticipation_evidence_service
    if _anticipation_evidence_service is None:
        _anticipation_evidence_service = AnticipationEvidenceService(
            evidence_repo=get_anticipation_evidence_repository(),
            anticipation_repo=get_anticipation_repository(),
        )
    return _anticipation_evidence_service


def get_report_repository() -> ReportRepository:
    global _report_repository
    if _report_repository is None:
        _report_repository = ReportRepository()
    return _report_repository


def get_state_knowledge_service() -> StateKnowledgeService:
    global _state_knowledge_service
    if _state_knowledge_service is None:
        _state_knowledge_service = StateKnowledgeService()
    return _state_knowledge_service


def get_state_bill_repository() -> StateBillRepository:
    global _state_bill_repository
    if _state_bill_repository is None:
        _state_bill_repository = StateBillRepository()
    return _state_bill_repository


def get_state_knowledge_repository() -> StateKnowledgeRepository:
    global _state_knowledge_repository
    if _state_knowledge_repository is None:
        _state_knowledge_repository = StateKnowledgeRepository()
    return _state_knowledge_repository


def get_central_knowledge_repository() -> KnowledgeRepository:
    global _central_knowledge_repository
    if _central_knowledge_repository is None:
        _central_knowledge_repository = KnowledgeRepository()
    return _central_knowledge_repository


def get_state_corporate_repository() -> StateCorporateExposureRepository:
    global _state_corporate_repository
    if _state_corporate_repository is None:
        _state_corporate_repository = StateCorporateExposureRepository()
    return _state_corporate_repository


def get_watchlist_service() -> WatchlistService:
    global _watchlist_service
    if _watchlist_service is None:
        _watchlist_service = WatchlistService()
    return _watchlist_service


def get_alert_event_repository() -> AlertEventRepository:
    global _alert_event_repository
    if _alert_event_repository is None:
        _alert_event_repository = AlertEventRepository()
    return _alert_event_repository


def get_alert_group_repository() -> AlertGroupRepository:
    global _alert_group_repository
    if _alert_group_repository is None:
        _alert_group_repository = AlertGroupRepository()
    return _alert_group_repository


def get_notification_center_service() -> NotificationCenterService:
    global _notification_center_service
    if _notification_center_service is None:
        _notification_center_service = NotificationCenterService()
    return _notification_center_service


_alert_preference_repository: Optional[AlertPreferenceRepository] = None


def get_alert_preference_repository() -> AlertPreferenceRepository:
    global _alert_preference_repository
    if _alert_preference_repository is None:
        _alert_preference_repository = AlertPreferenceRepository()
    return _alert_preference_repository


_alert_digest_service: Optional[AlertDigestService] = None


def get_alert_digest_service() -> AlertDigestService:
    global _alert_digest_service
    if _alert_digest_service is None:
        _alert_digest_service = AlertDigestService()
    return _alert_digest_service


def get_monitoring_runner() -> MonitoringRunner:
    global _monitoring_runner
    if _monitoring_runner is None:
        _monitoring_runner = MonitoringRunner()
    return _monitoring_runner


def get_monitoring_repository() -> MonitoringRepository:
    global _monitoring_repository
    if _monitoring_repository is None:
        _monitoring_repository = MonitoringRepository()
    return _monitoring_repository


def get_monitoring_source_registry() -> MonitoringSourceRegistry:
    global _monitoring_source_registry
    if _monitoring_source_registry is None:
        _monitoring_source_registry = MonitoringSourceRegistry()
    return _monitoring_source_registry


def get_legislative_scheduler() -> LegislativeScheduler:
    global _legislative_scheduler
    if _legislative_scheduler is None:
        _legislative_scheduler = LegislativeScheduler()
    return _legislative_scheduler


def get_scheduler() -> LegislativeScheduler:
    """Return the singleton LegislativeScheduler for observability queries."""
    return get_legislative_scheduler()


_industry_intelligence_service: Optional[IndustryIntelligenceService] = None


def get_industry_intelligence_service() -> IndustryIntelligenceService:
    global _industry_intelligence_service
    if _industry_intelligence_service is None:
        _industry_intelligence_service = IndustryIntelligenceService()
    return _industry_intelligence_service


def get_ai_explanation_service() -> AIExplanationService:
    global _ai_explanation_service
    if _ai_explanation_service is None:
        _ai_explanation_service = AIExplanationService()
    return _ai_explanation_service


_bill_dossier_service: Optional[BillDossierService] = None


def get_bill_dossier_service() -> BillDossierService:
    global _bill_dossier_service
    if _bill_dossier_service is None:
        _bill_dossier_service = BillDossierService(
            discovery_service=get_discovery_service(),
            company_intel_service=get_company_intelligence_service(),
            industry_service=get_industry_intelligence_service(),
            central_knowledge_repo=get_central_knowledge_repository(),
            state_knowledge_repo=get_state_knowledge_repository(),
        )
    return _bill_dossier_service


# ---------------------------------------------------------------------------
# High-Performance In-Memory Index for Frozen Central Artifacts
# ---------------------------------------------------------------------------


def get_cached_predictions() -> tuple[list[PredictionRecord], dict[str, PredictionRecord]]:
    """
    Return all 4,700 frozen Central prediction records indexed in memory.
    Avoids 4,700 file system reads on repeated API requests.
    """
    global _cached_predictions, _cached_predictions_by_id
    if _cached_predictions is None:
        repo = get_prediction_repository()
        records = repo.load_all()
        by_id = {r.prediction_id: r for r in records}
        _cached_predictions = records
        _cached_predictions_by_id = by_id
        logger.info("Indexed %d prediction records in API memory", len(records))
    assert _cached_predictions_by_id is not None
    return _cached_predictions, _cached_predictions_by_id


def get_cached_decisions_by_id() -> dict[str, DecisionSupportRecord]:
    """
    Return all 4,700 frozen Central decision records indexed by decision_id in memory.
    """
    global _cached_decisions_by_id
    if _cached_decisions_by_id is None:
        repo = get_decision_repository()
        records = repo.load_all()
        _cached_decisions_by_id = {r.decision_id: r for r in records}
        logger.info("Indexed %d decision support records in API memory", len(records))
    return _cached_decisions_by_id


_cached_anticipation_scores: Optional[list[AnticipationScore]] = None


def get_cached_anticipation_scores() -> list[AnticipationScore]:
    """
    Return all 940 frozen Central anticipation scores indexed in memory.
    Avoids 940 filesystem reads on repeated API requests.
    """
    global _cached_anticipation_scores
    if _cached_anticipation_scores is None:
        repo = get_anticipation_repository()
        records = repo.get_all_scores()
        _cached_anticipation_scores = records
        logger.info("Indexed %d anticipation score records in API memory", len(records))
    return _cached_anticipation_scores


# ---------------------------------------------------------------------------
# SaaS Multi-Tenant Singletons (Task 8.19)
# ---------------------------------------------------------------------------

_tenant_repository: Optional[TenantRepository] = None
_user_repository: Optional[UserRepository] = None
_audit_log_repository: Optional[AuditLogRepository] = None
_ai_usage_service: Optional[AIUsageService] = None
_entitlement_service: Optional[EntitlementService] = None
_account_service: Optional[AccountService] = None


def get_tenant_repository() -> TenantRepository:
    global _tenant_repository
    if _tenant_repository is None:
        _tenant_repository = TenantRepository()
    return _tenant_repository


def get_user_repository() -> UserRepository:
    global _user_repository
    if _user_repository is None:
        _user_repository = UserRepository()
    return _user_repository


def get_audit_log_repository() -> AuditLogRepository:
    global _audit_log_repository
    if _audit_log_repository is None:
        _audit_log_repository = AuditLogRepository()
    return _audit_log_repository


def get_request_correlation_id(request: Request) -> str:
    """Resolve the HTTP correlation identifier for request and audit linking."""
    state_req_id = getattr(request.state, "request_id", None)
    if isinstance(state_req_id, str) and state_req_id.strip():
        return state_req_id.strip()
    hdr_req_id = request.headers.get("X-Request-ID")
    if hdr_req_id and hdr_req_id.strip():
        return hdr_req_id.strip()
    generated = str(uuid.uuid4())
    request.state.request_id = generated
    return generated


def resolve_privileged_audit_repo(
    audit_repo: Optional[AuditLogRepository],
    monitoring_runner: Optional[MonitoringRunner] = None,
) -> Optional[AuditLogRepository]:
    """
    Preserve explicit DI overrides or test stubs while keeping production audit
    storage isolated when an isolated test MonitoringRunner is injected.
    """
    if type(audit_repo) is AuditLogRepository and monitoring_runner is not None:
        m_repo = getattr(monitoring_runner, "_repo", None)
        m_root = getattr(m_repo, "_root", None)
        if isinstance(m_root, Path):
            try:
                prod_audit_dir = settings.AUDIT_DIR.resolve()
                prod_storage_root = (Path(settings.PROJECT_ROOT) / "storage").resolve()
                m_resolved = m_root.resolve()
                audit_resolved = audit_repo._root_dir.resolve()
            except Exception as exc:
                logger.debug("Privileged audit repository path resolution skipped: %s", exc)
                return audit_repo

            if (
                audit_resolved == prod_audit_dir
                and prod_storage_root not in m_resolved.parents
                and m_resolved != prod_storage_root
            ):
                try:
                    return AuditLogRepository(root_dir=m_resolved.parent / "audit")
                except Exception as exc:
                    logger.error("Isolated privileged audit repository unavailable: %s", exc)
                    return None
    return audit_repo


def _record_rejected_privileged_audit(
    audit_repo: Optional[AuditLogRepository],
    *,
    tenant_id: str,
    user_id: str,
    request_id: str,
    ip_address: Optional[str],
    authorization_outcome: str,
    failure_category: str,
    endpoint: str = "/api/v1/monitoring/sync-live",
    extra_details: Optional[dict[str, Any]] = None,
) -> None:
    """Persist audit event for rejected privileged monitoring attempts without silent swallowing."""
    if audit_repo is None:
        return
    is_sync_live = endpoint.endswith("/sync-live")
    action_name = "MONITORING_SYNC_LIVE" if is_sync_live else "MONITORING_OPERATIONAL_ACCESS"
    resource_name = "monitoring_sync_live" if is_sync_live else "monitoring_operations"

    details: dict[str, Any] = {
        "authz_outcome": authorization_outcome,
        "result_category": "REJECTED",
        "failure_category": failure_category,
        "endpoint": endpoint,
    }
    if extra_details:
        details.update(extra_details)

    try:
        audit_repo.log(
            AuditLogEntry(
                tenant_id=tenant_id,
                user_id=user_id,
                action=action_name,
                resource=resource_name,
                resource_id=request_id,
                status="FAILURE",
                request_id=request_id,
                ip_address=ip_address,
                details=details,
            )
        )
    except Exception as audit_exc:
        logger.error(
            "Failed to persist security audit record for rejected monitoring request "
            "req_id=%s tenant=%s endpoint=%s category=%s: %s",
            request_id,
            tenant_id,
            endpoint,
            failure_category,
            audit_exc,
        )


def require_monitoring_admin(
    request: Request,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    x_tenant_id: Optional[str] = Header(None, alias="X-Tenant-ID"),
    x_user_id: Optional[str] = Header(None, alias="X-User-ID"),
    audit_repo: AuditLogRepository = Depends(get_audit_log_repository),
    monitoring_runner: MonitoringRunner = Depends(get_monitoring_runner),
) -> CurrentUser:
    """
    Task 1.20B-A2 / 1.20B-D2 — Centralized, fail-closed cryptographic authentication,
    tenant isolation, and administrative RBAC enforcement for ALL operational
    monitoring endpoints (quarantine, live-knowledge, runs, changes, events,
    sources, scheduler, status, overview, source-health, bill-versions, check,
    sync-live, and monitoring AI context).

    Enforces in ALL deployment modes (development, production, missing/invalid config):
    1. Mandatory single Bearer JWT extracted strictly (rejects plaintext colon
       tokens, mixed headers, anonymous requests, and unverified headers).
    2. Centralized fail-closed JWT signature, issuer, audience, expiry, nbf,
       identity, role, and revocation verification BEFORE trusting claims.
       Never falls back to DevelopmentAuthProvider identity on missing/invalid auth.
    3. Verified tenant isolation (X-Tenant-ID mismatch -> HTTP 403 + tenant audit).
    4. Explicit OWNER or ADMIN role enforcement -> HTTP 403 + tenant audit.
    """
    request_id = get_request_correlation_id(request)
    endpoint_path = request.url.path or "/api/v1/monitoring/sync-live"
    client_ip = request.client.host if request.client else None
    eff_audit_repo = resolve_privileged_audit_repo(audit_repo, monitoring_runner)

    try:
        if getattr(settings, "APPROVED_CONFIG_PROVIDER_ERROR", None):
            raise UnauthorizedError(
                code="AUTH_MISCONFIGURED",
                message="Unapproved configuration provider configured.",
            )

        env_cfg = (getattr(settings, "ENV", "") or "").strip().lower()
        if not env_cfg or env_cfg not in VALID_ENVIRONMENTS:
            raise UnauthorizedError(
                code="AUTH_MISCONFIGURED",
                message="Runtime environment configuration is missing or unrecognized.",
            )

        provider_cfg = (getattr(settings, "AUTH_PROVIDER", "") or "").strip().lower()
        if (
            provider_cfg not in VALID_AUTH_PROVIDERS
            or (env_cfg != "development" and provider_cfg == "development")
        ):
            raise UnauthorizedError(
                code="AUTH_MISCONFIGURED",
                message="Authentication provider configuration is missing or unrecognized.",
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
                for key in MANDATORY_SECURITY_SETTINGS:
                    src = provenance.get(key, {}).get("source", "")
                    if src in disallowed_non_dev:
                        raise UnauthorizedError(
                            code="AUTH_MISCONFIGURED",
                            message=f"{key} must be sourced from deployment environment or an approved configuration provider.",
                        )

        raw_token = extract_bearer_token(authorization)
        provider = get_auth_provider()
        if isinstance(provider, ProductionAuthProvider):
            current_user = provider.authenticate(authorization=authorization)
        else:
            current_user = verify_jwt_token(raw_token)

        if (
            not current_user.is_authenticated
            or current_user.token_issuer == "development_provider"
            or not current_user.user_id
            or not current_user.tenant_id
            or current_user.tenant_id.strip().lower() == "anonymous"
        ):
            raise UnauthorizedError(
                code="INVALID_AUTH_CONTEXT",
                message="Valid authenticated user and tenant context are required.",
            )
    except UnauthorizedError as exc:
        _record_rejected_privileged_audit(
            eff_audit_repo,
            tenant_id="_unauthenticated_security",
            user_id="_unauthenticated",
            request_id=request_id,
            ip_address=client_ip,
            authorization_outcome="DENIED_UNAUTHENTICATED",
            failure_category=exc.code,
            endpoint=endpoint_path,
        )
        raise

    # Tenant isolation check against cryptographically verified tenant_id
    if x_tenant_id and x_tenant_id.strip() and x_tenant_id.strip() != current_user.tenant_id:
        _record_rejected_privileged_audit(
            eff_audit_repo,
            tenant_id=current_user.tenant_id,
            user_id=current_user.user_id,
            request_id=request_id,
            ip_address=client_ip,
            authorization_outcome="DENIED_FORBIDDEN",
            failure_category="TENANT_ISOLATION_VIOLATION",
            endpoint=endpoint_path,
            extra_details={
                "actor_role": current_user.role,
                "requested_tenant_id": x_tenant_id.strip()[:64],
            },
        )
        raise ForbiddenError(
            code="TENANT_ISOLATION_VIOLATION",
            message="Requested tenant header does not match authenticated organization context.",
            details={"reason": "tenant_context_mismatch"},
        )

    allowed_roles = ("OWNER", "ADMIN")
    user_roles_upper = [r.upper() for r in current_user.roles]
    if not any(r in allowed_roles for r in user_roles_upper):
        _record_rejected_privileged_audit(
            eff_audit_repo,
            tenant_id=current_user.tenant_id,
            user_id=current_user.user_id,
            request_id=request_id,
            ip_address=client_ip,
            authorization_outcome="DENIED_FORBIDDEN",
            failure_category="INSUFFICIENT_PERMISSIONS",
            endpoint=endpoint_path,
            extra_details={
                "actor_role": current_user.role,
                "required_roles": list(allowed_roles),
            },
        )
        msg = (
            "Privileged legislative synchronization requires ADMIN or OWNER role."
            if endpoint_path.endswith("/sync-live")
            else "Operational monitoring access requires ADMIN or OWNER role."
        )
        raise ForbiddenError(
            code="INSUFFICIENT_PERMISSIONS",
            message=msg,
            details={"required_roles": list(allowed_roles)},
        )

    return current_user


def get_ai_usage_service() -> AIUsageService:
    global _ai_usage_service
    if _ai_usage_service is None:
        _ai_usage_service = AIUsageService()
    return _ai_usage_service


def get_entitlement_service() -> EntitlementService:
    global _entitlement_service
    if _entitlement_service is None:
        _entitlement_service = EntitlementService(tenant_repo=get_tenant_repository())
    return _entitlement_service


def get_account_service() -> AccountService:
    global _account_service
    if _account_service is None:
        wl_svc = get_watchlist_service()
        _account_service = AccountService(
            tenant_repo=get_tenant_repository(),
            user_repo=get_user_repository(),
            audit_repo=get_audit_log_repository(),
            watchlist_repo=wl_svc.watchlist_repo,
            alert_rule_repo=wl_svc.alert_rule_repo,
            alert_pref_repo=wl_svc.alert_pref_repo,
        )
    return _account_service


# ---------------------------------------------------------------------------
# Decision Intelligence & Portfolio Singletons (Task 8.28)
# ---------------------------------------------------------------------------

_company_exposure_repository: Optional[CompanyExposureRepository] = None
_portfolio_repository: Optional[PortfolioRepository] = None
_decision_intelligence_service: Optional[DecisionIntelligenceService] = None


def get_company_exposure_repository() -> CompanyExposureRepository:
    global _company_exposure_repository
    if _company_exposure_repository is None:
        _company_exposure_repository = CompanyExposureRepository()
    return _company_exposure_repository


get_state_corporate_exposure_repository = get_state_corporate_repository


def get_portfolio_repository() -> PortfolioRepository:
    global _portfolio_repository
    if _portfolio_repository is None:
        _portfolio_repository = PortfolioRepository()
    return _portfolio_repository


def get_decision_intelligence_service() -> DecisionIntelligenceService:
    global _decision_intelligence_service
    if _decision_intelligence_service is None:
        _decision_intelligence_service = DecisionIntelligenceService(
            portfolio_repo=get_portfolio_repository(),
            watchlist_service=get_watchlist_service(),
            discovery_service=get_discovery_service(),
            company_service=get_company_intelligence_service(),
            industry_service=get_industry_intelligence_service(),
            dossier_service=get_bill_dossier_service(),
            monitoring_repo=get_monitoring_repository(),
            state_bill_repo=get_state_bill_repository(),
            company_exposure_repo=get_company_exposure_repository(),
            state_exposure_repo=get_state_corporate_repository(),
        )
    return _decision_intelligence_service


