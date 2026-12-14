"""
tests/test_task_1_20b_c_dossier_intelligence_quality.py
=======================================================
Task 1.20B-C — Targeted regression tests verifying legislative intelligence
quality corrections in BillDossierService across real live Central and State
records without altering any frozen baseline data.
"""

from __future__ import annotations

from services.bill_dossier_service import BillDossierService


def test_pending_central_constitutional_amendment_not_called_enacted_rules() -> None:
    svc = BillDossierService()
    dossier = svc.get_dossier(
        "the-constitution-132nd-amendment-bill-2026-delimitation-bills-of-november-2026"
    )
    assert dossier is not None
    assert dossier.identity.bill_type == "Constitutional Amendment Bill"
    assert dossier.prediction_available is False
    assert dossier.model_status == "KNOWLEDGE_ONLY"

    citizen = dossier.stakeholder_views["COMMON_CITIZEN"]
    assert "enacted rules" not in citizen.fact.lower()
    assert "not become law" in citizen.fact.lower() or "proposal" in citizen.fact.lower()


def test_central_ordinance_distinguished_from_bill_and_has_ordinance_timeline() -> None:
    svc = BillDossierService()
    dossier = svc.get_dossier("the-income-tax-amendment-ordinance-2026")
    assert dossier is not None
    assert dossier.identity.bill_type == "Executive Ordinance"
    assert dossier.prediction_available is False

    stages = [ev.stage_label for ev in dossier.timeline]
    assert any("Ordinance" in s for s in stages)
    # No noisy case-only or source-backfill timeline updates
    for ev in dossier.timeline:
        assert "Update Detected (NEW_BILL)" not in ev.stage_label
        assert "Field 'source' updated" not in ev.description


def test_telangana_gazetted_state_bill_preserves_dates_clean_house_and_firewall() -> None:
    svc = BillDossierService()
    dossier = svc.get_dossier("telangana-vs-bill-28-2026")
    assert dossier is not None
    assert dossier.prediction_available is False
    assert dossier.model_status == "NOT_ELIGIBLE"
    assert "vidhan_sabha" not in (dossier.identity.house or "").lower()
    assert "Gazette Notified" in dossier.identity.bill_type

    by_stage = {ev.stage: ev for ev in dossier.timeline}
    assert "PASSED" in by_stage and by_stage["PASSED"].date == "2026-09-12"
    assert "ASSENT" in by_stage and by_stage["ASSENT"].date == "2026-10-17"
    assert "NOTIFIED" in by_stage and by_stage["NOTIFIED"].date == "2026-10-17"

    # Official Gazette notification must appear AFTER Introduction chronologically
    stage_order = [ev.stage for ev in dossier.timeline]
    assert stage_order.index("INTRODUCED") < stage_order.index("NOTIFIED")
    for ev in dossier.timeline:
        assert "vidhan_sabha" not in (ev.description or "").lower()
        assert "state_telangana" not in (ev.source_authority or "").lower()


def test_karnataka_kannada_bill_never_leaks_other_unclassified() -> None:
    svc = BillDossierService()
    dossier = svc.get_dossier("karnataka-vs-bill-01-2026")
    assert dossier is not None
    assert dossier.prediction_available is False
    assert dossier.sector_exposures == []

    pl = dossier.content.plain_language
    assert pl is not None
    for text in [
        pl.what_is_this_bill,
        pl.what_does_it_change,
        pl.who_could_be_affected,
        pl.why_could_it_matter_economically,
        pl.what_is_still_unknown,
    ]:
        assert "other / unclassified" not in (text or "").lower()

    assert "kannada" in pl.what_is_this_bill.lower()
    for sv in dossier.stakeholder_views.values():
        assert "other / unclassified" not in (sv.fact or "").lower()
        assert "other / unclassified" not in (sv.interpretation or "").lower()


def test_msme_ministry_typo_normalized_without_modifying_records() -> None:
    svc = BillDossierService()
    dossier = svc.get_dossier(
        "the-micro-small-and-medium-enterprises-development-amendment-bill-2026"
    )
    assert dossier is not None
    assert dossier.identity.ministry == "Micro, Small and Medium Enterprises (MSME)"
    # No duplicate "Services Services" in sector industries
    for sec in dossier.sector_exposures:
        for ind in sec.industries:
            assert "services services" not in ind.lower()
