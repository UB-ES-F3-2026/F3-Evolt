"""Aportacions automàtiques a Firestore (T21.2 i T41.1, docs/api.md §19.11). Mateixos mètodes que
`repositories/auto_contribution.py`.

- Col·lecció `auto_contributions`, un document per guardiola amb l'id de la guardiola.
- Cada aportació pendent es fa dins d'una transacció que torna a llegir aquest document:
  si una altra petició ja ha avançat la `next_date`, Firestore repeteix la transacció i la
  repetida ja no la troba pendent.
"""

from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.models import AutoContribution
from app.repositories.firestore import _tx

AUTO_CONTRIBUTIONS = "auto_contributions"


class FirestoreAutoContributionRepository:
    def __init__(self, client: firestore.Client) -> None:
        self._autos = client.collection(AUTO_CONTRIBUTIONS)

    def get(self, pot_id: str) -> AutoContribution | None:
        if not _tx.safe_doc_id(pot_id):
            return None
        snapshot = _tx.get(self._autos.document(pot_id))
        return auto_contribution_from_dict(snapshot.to_dict()) if snapshot.exists else None

    def list_by_user(self, user_id: int) -> list[AutoContribution]:
        snapshots = _tx.query(self._autos.where(filter=FieldFilter("user_id", "==", user_id)))
        return [auto_contribution_from_dict(s.to_dict()) for s in snapshots]

    def add(self, auto: AutoContribution) -> None:
        """Falla si la guardiola ja en té una (en una transacció, en fer el commit)."""
        _tx.create(self._autos.document(auto.pot_id), auto_contribution_to_dict(auto))

    def save(self, auto: AutoContribution) -> None:
        _tx.set_doc(self._autos.document(auto.pot_id), auto_contribution_to_dict(auto))

    def restore(self, auto: AutoContribution) -> None:
        """Desfà un `save`: dins d'una transacció no cal, Firestore no n'escriu res."""
        if not _tx.in_transaction():
            self.save(auto)

    def remove(self, pot_id: str) -> None:
        if _tx.safe_doc_id(pot_id):
            _tx.delete(self._autos.document(pot_id))


def auto_contribution_to_dict(auto: AutoContribution) -> dict:
    return {
        "pot_id": auto.pot_id,
        "user_id": auto.user_id,
        "amount": auto.amount,
        "frequency": auto.frequency,
        "day": auto.day,
        "status": auto.status,
        "paused_reason": auto.paused_reason,
        "next_date": auto.next_date,
    }


def auto_contribution_from_dict(data: dict) -> AutoContribution:
    return AutoContribution(
        pot_id=data["pot_id"],
        user_id=data["user_id"],
        amount=data["amount"],
        frequency=data["frequency"],
        day=data["day"],
        status=data["status"],
        paused_reason=data.get("paused_reason"),
        next_date=_tx.to_madrid(data.get("next_date")),
    )
