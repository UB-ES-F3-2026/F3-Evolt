"""Límit mensual del client premium a Firestore (T29.1). Mateixos mètodes que `repositories/premium_usage.py`.

Col·lecció `premium_usage`, un document per operació amb l'id `pusg-NN`, del
comptador `next_premium_usage_number`. La suma del mes llegeix els documents de
l'usuari i filtra la data aquí: així no cal cap índex compost (igualtat + rang).
"""

from datetime import datetime

from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.data.seed import premium_usage_id
from app.models import PremiumUsage
from app.repositories.firestore import _tx

PREMIUM_USAGE = "premium_usage"
PREMIUM_USAGE_COUNTER = "next_premium_usage_number"


class FirestorePremiumUsageRepository:
    def __init__(self, client: firestore.Client) -> None:
        self._client = client
        self._usage = client.collection(PREMIUM_USAGE)

    def total_since(self, user_id: int, since: datetime) -> int:
        snapshots = _tx.query(self._usage.where(filter=FieldFilter("user_id", "==", user_id)))
        return sum(
            data["eur_amount"]
            for data in (snapshot.to_dict() for snapshot in snapshots)
            if _tx.to_madrid(data["date"]) >= since
        )

    def add(self, *, user_id: int, eur_amount: int, date: datetime) -> PremiumUsage:
        # Es valida abans de gastar cap número del comptador, com a la memòria.
        usage = PremiumUsage(id=premium_usage_id(0), user_id=user_id, eur_amount=eur_amount, date=date)
        usage.id = premium_usage_id(_tx.allocate(self._client, PREMIUM_USAGE_COUNTER))
        _tx.create(self._usage.document(usage.id), premium_usage_to_dict(usage))
        return usage

    def remove(self, usage: PremiumUsage) -> None:
        """Com `FirestoreSubaccountRepository.remove_movement`: dins d'una transacció no cal."""
        if not _tx.in_transaction():
            _tx.delete(self._usage.document(usage.id))


def premium_usage_to_dict(usage: PremiumUsage) -> dict:
    return {"user_id": usage.user_id, "eur_amount": usage.eur_amount, "date": usage.date}
