"""
services/monitoring/identity_reconciliation.py
==============================================
Task 1.20B-A (C-3) — Auditable Legislative Identity Reconciliation & Alias Layer.

Protects the frozen production baseline (`docs/production_baseline.json` and
`data/state_bills/`) byte-for-byte while resolving historical misnumberings
through an explicit, versioned reconciliation registry (`config/identity_reconciliation.json`).

Guarantees:
1. Frozen baseline files are NEVER mutated.
2. Existing historical identifiers (`telangana-vs-bill-1-2026`, `telangana-vs-bill-2-2026`)
   remain permanently resolvable across watchlists, dossiers, and exposures.
3. Corrected official canonical identifiers (`telangana-vs-bill-20-2026`,
   `telangana-vs-bill-16-2026`) resolve cleanly to the SAME historical entity
   without creating duplicate entities.
4. Misnumbered historical bill numbers are explicitly disavowed so they can
   NEVER hijack genuine official bills (`L.A. Bill No. 1 of 2026` and
   `L.A. Bill No. 2 of 2026`).
5. Genuine official bills whose naive slugs collide with immutable legacy
   baseline filenames receive deterministic, collision-free canonical IDs
   (`telangana-la-bill-1-2026`, `telangana-la-bill-2-2026`).
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Optional

from config.logging_config import get_logger
from utils.state_normalizer import normalize_state

logger = get_logger(__name__)

_DEFAULT_RECONCILIATION_PATH = (
    Path(__file__).resolve().parent.parent.parent / "config" / "identity_reconciliation.json"
)


def _extract_digits(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    m = re.search(r"(\d+)", str(raw))
    return m.group(1) if m else None


class IdentityReconciliationRegistry:
    """
    Auditable registry of historical legislative identity errata, aliases,
    disavowed baseline bill numbers, and collision-free ID allocations.
    """

    def __init__(self, config_path: Optional[Path] = None) -> None:
        self._config_path = config_path or _DEFAULT_RECONCILIATION_PATH
        self._errata_by_historical_id: dict[str, dict[str, Any]] = {}
        self._errata_by_canonical_id: dict[str, dict[str, Any]] = {}
        self._errata_by_alias: dict[str, dict[str, Any]] = {}
        self._allocations_by_key: dict[tuple[str, str, str, int], dict[str, Any]] = {}
        self._allocations_by_colliding_id: dict[str, dict[str, Any]] = {}
        self._load()

    def _load(self) -> None:
        if not self._config_path.is_file():
            logger.warning("Identity reconciliation config not found at %s", self._config_path)
            return
        try:
            raw = json.loads(self._config_path.read_text(encoding="utf-8"))
        except Exception as exc:
            logger.error("Failed to load identity reconciliation config: %s", exc)
            return

        for entry in raw.get("historical_errata", []):
            h_id = str(entry.get("historical_bill_id") or "").strip().lower()
            c_id = str(entry.get("canonical_bill_id") or "").strip().lower()
            if not h_id:
                continue
            self._errata_by_historical_id[h_id] = entry
            if c_id:
                self._errata_by_canonical_id[c_id] = entry
                self._errata_by_alias[c_id] = entry
            self._errata_by_alias[h_id] = entry
            for alias in entry.get("aliases", []):
                a = str(alias).strip().lower()
                if a:
                    self._errata_by_alias[a] = entry

        for alloc in raw.get("reserved_collision_allocations", []):
            jur = str(alloc.get("jurisdiction") or "state").strip().lower()
            st = (normalize_state(alloc.get("state")) or str(alloc.get("state") or "")).strip().lower()
            num = str(alloc.get("official_bill_number_digits") or "").strip()
            yr = int(alloc.get("year") or 0)
            if num and yr:
                self._allocations_by_key[(jur, st, num, yr)] = alloc
            colliding = str(alloc.get("colliding_historical_id") or "").strip().lower()
            if colliding:
                self._allocations_by_colliding_id[colliding] = alloc

    # ------------------------------------------------------------------
    # Query & Alias Resolution API
    # ------------------------------------------------------------------

    def get_all_errata(self) -> list[dict[str, Any]]:
        return list(self._errata_by_historical_id.values())

    def get_all_allocations(self) -> list[dict[str, Any]]:
        return list(self._allocations_by_key.values())

    def get_erratum(self, bill_id: Optional[str]) -> Optional[dict[str, Any]]:
        """Look up reconciliation erratum by historical_bill_id, canonical_bill_id, or any alias."""
        if not bill_id:
            return None
        return self._errata_by_alias.get(str(bill_id).strip().lower())

    def resolve_historical_id(self, bill_id: str) -> Optional[str]:
        """
        Given a reconciled canonical ID (e.g. 'telangana-vs-bill-16-2026'),
        return the underlying historical baseline ID ('telangana-vs-bill-2-2026')
        so historical dossiers, watchlists, and exposures remain resolvable.
        """
        err = self.get_erratum(bill_id)
        if err:
            return str(err["historical_bill_id"])
        return None

    def resolve_canonical_id(self, bill_id: str) -> str:
        """
        Given a historical ID (e.g. 'telangana-vs-bill-2-2026'), return its
        reconciled canonical ID ('telangana-vs-bill-16-2026'), or return the
        input unchanged if no reconciliation applies.
        """
        err = self.get_erratum(bill_id)
        if err and err.get("canonical_bill_id"):
            return str(err["canonical_bill_id"])
        return bill_id

    def get_aliases(self, bill_id: str) -> list[str]:
        err = self.get_erratum(bill_id)
        if not err:
            return []
        return list(err.get("aliases") or [])

    def is_disavowed_bill_number(
        self,
        known_bill_id: str,
        bill_number_digits: Optional[str],
        year: Optional[int],
    ) -> bool:
        """
        Return True if ``(bill_number_digits, year)`` was an erroneous baseline
        number explicitly disavowed for ``known_bill_id``.
        """
        if not known_bill_id or not bill_number_digits or not year:
            return False
        err = self.get_erratum(known_bill_id)
        if not err:
            return False
        for d in err.get("disavowed_bill_numbers", []):
            if str(d.get("bill_number_digits")) == str(bill_number_digits) and int(d.get("year") or 0) == int(year):
                return True
        return False

    # ------------------------------------------------------------------
    # Runtime Overlay on Known Baseline Records (Non-Mutating on Disk)
    # ------------------------------------------------------------------

    def apply_to_known_record(self, record: dict[str, Any]) -> dict[str, Any]:
        """
        Return a shallow copy of a known baseline record with auditable
        reconciliation corrections overlaid in memory (never touches disk).
        """
        out = dict(record)
        b_id = str(out.get("bill_id") or out.get("id") or "").strip()
        err = self.get_erratum(b_id)
        if not err:
            return out

        out["historical_bill_id"] = err["historical_bill_id"]
        out["canonical_bill_id"] = err["canonical_bill_id"]
        out["aliases"] = list(err.get("aliases") or [])
        out["disavowed_bill_numbers"] = list(err.get("disavowed_bill_numbers") or [])
        out["reconciliation_id"] = err.get("reconciliation_id")
        out["reconciliation_reason"] = err.get("reason")
        out["reconciliation_source"] = err.get("authoritative_source")

        if err.get("corrected_bill_number"):
            out["baseline_bill_number"] = out.get("bill_number")
            out["bill_number"] = err["corrected_bill_number"]
        if err.get("corrected_act_number"):
            out["act_number"] = err["corrected_act_number"]
        if err.get("corrected_year"):
            out["year"] = int(err["corrected_year"])
        if err.get("corrected_introduction_date"):
            out["introduction_date"] = err["corrected_introduction_date"]
        if err.get("corrected_passage_date"):
            out["passage_date"] = err["corrected_passage_date"]
        if err.get("corrected_assent_date"):
            out["assent_date"] = err["corrected_assent_date"]
        if err.get("corrected_gazette_date"):
            out["gazette_date"] = err["corrected_gazette_date"]
        if err.get("corrected_status"):
            out["status"] = err["corrected_status"]
        if err.get("corrected_source_url"):
            out["source_url"] = err["corrected_source_url"]

        return out

    # ------------------------------------------------------------------
    # Collision-Safe Canonical ID Allocation for Genuine Official Bills
    # ------------------------------------------------------------------

    def allocate_candidate_bill_id(
        self,
        *,
        jurisdiction: str,
        state: Optional[str],
        rec: dict[str, Any],
        default_bill_id: str,
    ) -> str:
        """
        Prevent a genuine official bill from colliding with an immutable
        misnumbered legacy baseline ID.

        Example:
        - Genuine official Telangana `L.A. Bill No. 2 of 2026` (GHMC Amendment)
          has default slug `telangana-vs-bill-2-2026`, which is permanently
          bound in the frozen baseline to GST Second Amendment (`L.A. Bill No. 16`).
        - This method allocates `telangana-la-bill-2-2026` instead, ONLY when
          the incoming record is NOT the historical erratum's own bill.
        """
        jur = (jurisdiction or "state").strip().lower()
        st = (normalize_state(state) or str(state or "")).strip().lower()
        num_digits = _extract_digits(rec.get("bill_number") or rec.get("number"))
        yr_raw = rec.get("year")
        yr = int(yr_raw) if yr_raw else 0

        if num_digits and yr:
            alloc = self._allocations_by_key.get((jur, st, num_digits, yr))
            if alloc:
                # Confirm this candidate is NOT actually the misnumbered historical bill itself
                err = self.get_erratum(alloc.get("colliding_historical_id"))
                cand_title = str(rec.get("title") or "").strip().lower()
                err_title = str((err or {}).get("official_title") or "").strip().lower()
                if not err_title or cand_title != err_title:
                    return str(alloc["allocated_canonical_bill_id"])

        return default_bill_id


_singleton_registry: Optional[IdentityReconciliationRegistry] = None


def get_identity_reconciliation_registry() -> IdentityReconciliationRegistry:
    """Return process-wide IdentityReconciliationRegistry singleton."""
    global _singleton_registry
    if _singleton_registry is None:
        _singleton_registry = IdentityReconciliationRegistry()
    return _singleton_registry
