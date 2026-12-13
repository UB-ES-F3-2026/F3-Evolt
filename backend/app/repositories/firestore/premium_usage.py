"""Límit mensual del client premium a Firestore (T29.1). Mateixos mètodes que `repositories/premium_usage.py`.

Col·lecció `premium_usage`, un document per operació amb l'id `pusg-NN`, del
comptador `next_premium_usage_number`. La suma del mes filtra també per data dins
de la consulta (igualtat + rang): sense-ho, cada canvi i cada resum llegirien tots
els mesos de l'usuari. Cal l'índex compost de `firestore.indexes.json`.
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
        # `since` és un instant, igual que el camp desat: el rang es resol a Firestore.
        query = self._usage.where(filter=FieldFilter("user_id", "==", user_id)).where(
            filter=FieldFilter("date", ">=", since)
        )
        return sum(snapshot.to_dict()["eur_amount"] for snapshot in _tx.query(query))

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
