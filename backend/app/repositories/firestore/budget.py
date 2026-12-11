"""Pressupostos i avisos de pressupost a Firestore (T35.1, docs/api.md §18.12).

Mateixos mètodes que `repositories/budget.py`.

- Col·lecció `budgets`, un document per usuari i categoria amb l'id `<user_id>-<categoria>`
  i les entrades per mes al mapa `amounts`, p. ex. `{"2026-11": 3000, "2026-12": None}`.
- Col·lecció `budget_notices`, un document per usuari, mes i categoria amb l'id
  `<user_id>-<mes>-<categoria>` i els tipus d'avís ja enviats a la llista `sent`.
- Col·lecció `budget_xp_months`, un document per usuari i mes ja mirat per a l'XP del mes
  complert (§18.9), amb l'id `<user_id>-<mes>`.

Cap mètode llegeix i escriu alhora: el servei llegeix primer i escriu al final, com
demana la transacció de Firestore.
"""

from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.repositories.firestore import _tx

BUDGETS = "budgets"
BUDGET_NOTICES = "budget_notices"
BUDGET_XP_MONTHS = "budget_xp_months"


class FirestoreBudgetRepository:
    def __init__(self, client: firestore.Client) -> None:
        self._budgets = client.collection(BUDGETS)
        self._notices = client.collection(BUDGET_NOTICES)
        self._xp_months = client.collection(BUDGET_XP_MONTHS)

    def list_amounts(self, user_id: int) -> dict[str, dict[str, int | None]]:
        snapshots = _tx.query(self._budgets.where(filter=FieldFilter("user_id", "==", user_id)))
        return {s.get("category"): dict(s.get("amounts")) for s in snapshots}

    def get_amounts(self, user_id: int, category: str) -> dict[str, int | None]:
        snapshot = _tx.get(self._budgets.document(f"{user_id}-{category}"))
        return dict(snapshot.get("amounts")) if snapshot.exists else {}

    def set_amounts(self, user_id: int, category: str, amounts: dict[str, int | None]) -> None:
        _tx.set_doc(
            self._budgets.document(f"{user_id}-{category}"),
            {"user_id": user_id, "category": category, "amounts": dict(amounts)},
        )

    def notices_sent(self, user_id: int, month: str, category: str) -> frozenset[str]:
        snapshot = _tx.get(self._notices.document(f"{user_id}-{month}-{category}"))
        return frozenset(snapshot.get("sent")) if snapshot.exists else frozenset()

    def set_notices_sent(self, user_id: int, month: str, category: str, types: frozenset[str]) -> None:
        _tx.set_doc(
            self._notices.document(f"{user_id}-{month}-{category}"),
            {"user_id": user_id, "month": month, "category": category, "sent": sorted(types)},
        )

    def xp_checked_months(self, user_id: int) -> frozenset[str]:
        snapshots = _tx.query(self._xp_months.where(filter=FieldFilter("user_id", "==", user_id)))
        return frozenset(s.get("month") for s in snapshots)

    def set_xp_checked(self, user_id: int, month: str, checked: bool) -> None:
        """Dins d'una transacció, desfer no cal: si l'operació falla, Firestore no n'escriu res."""
        ref = self._xp_months.document(f"{user_id}-{month}")
        if checked:
            _tx.set_doc(ref, {"user_id": user_id, "month": month})
        elif not _tx.in_transaction():
            _tx.delete(ref)
