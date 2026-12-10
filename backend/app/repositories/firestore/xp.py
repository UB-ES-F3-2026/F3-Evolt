"""Historial d'XP a Firestore (T23.2, docs/api.md §20.13). Mateixos mètodes que `repositories/xp.py`.

- Col·lecció `xp_entries`, un document per entrada amb l'id `xp-NN`.
- Els números surten del comptador `next_xp_number`.
"""

from datetime import datetime

from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.data.seed import xp_entry_id
from app.models import XpEntry
from app.repositories.firestore import _tx

XP_ENTRIES = "xp_entries"
XP_COUNTER = "next_xp_number"


class FirestoreXpRepository:
    def __init__(self, client: firestore.Client) -> None:
        self._client = client
        self._entries = client.collection(XP_ENTRIES)

    def list_by_user(self, user_id: int) -> list[XpEntry]:
        """De la més recent a la més antiga, com a la memòria. S'ordena aquí: un usuari en té poques."""
        snapshots = _tx.query(self._entries.where(filter=FieldFilter("user_id", "==", user_id)))
        entries = [xp_entry_from_dict(s.id, s.to_dict()) for s in snapshots]
        return sorted(entries, key=XpEntry.sort_key, reverse=True)

    def add(
        self,
        *,
        user_id: int,
        amount: int,
        type: str,
        reason: str,
        concept: str,
        date: datetime,
        pot_id: str | None = None,
    ) -> XpEntry:
        entry = XpEntry(
            id=xp_entry_id(0),
            user_id=user_id,
            amount=amount,
            type=type,
            reason=reason,
            concept=concept,
            date=date,
            seq=0,
            pot_id=pot_id,
        )
        number = _tx.allocate(self._client, XP_COUNTER)
        entry.id, entry.seq = xp_entry_id(number), number
        _tx.create(self._entries.document(entry.id), xp_entry_to_dict(entry))
        return entry

    def remove(self, entry: XpEntry) -> None:
        """Com `FirestorePotRepository.remove_movement`: dins d'una transacció no cal."""
        if not _tx.in_transaction():
            _tx.delete(self._entries.document(entry.id))

    def set_reversed(self, entry_id: str, reversed_: bool) -> None:
        _tx.update(self._entries.document(entry_id), {"reversed": reversed_})

    def set_notified(self, entry_id: str, notified: bool) -> None:
        _tx.update(self._entries.document(entry_id), {"notified": notified})

    def set_level_up(self, entry_id: str, level_up: bool) -> None:
        _tx.update(self._entries.document(entry_id), {"level_up": level_up})


def xp_entry_to_dict(entry: XpEntry) -> dict:
    return {
        "user_id": entry.user_id,
        "amount": entry.amount,
        "type": entry.type,
        "reason": entry.reason,
        "concept": entry.concept,
        "date": entry.date,
        "seq": entry.seq,
        "pot_id": entry.pot_id,
        "reversed": entry.reversed,
        "notified": entry.notified,
        "level_up": entry.level_up,
    }


def xp_entry_from_dict(entry_id: str, data: dict) -> XpEntry:
    return XpEntry(
        id=entry_id,
        user_id=data["user_id"],
        amount=data["amount"],
        type=data["type"],
        reason=data["reason"],
        concept=data["concept"],
        date=_tx.to_madrid(data["date"]),
        seq=data["seq"],
        pot_id=data.get("pot_id"),
        reversed=data.get("reversed", False),
        notified=data.get("notified", False),
        level_up=data.get("level_up", False),
    )
