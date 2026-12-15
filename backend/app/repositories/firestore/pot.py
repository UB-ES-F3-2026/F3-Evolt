"""Guardioles a Firestore (TR01.1). Mateixos mètodes que `repositories/pot.py`.

- Col·lecció `pots`, un document per guardiola amb l'id `pot-NN`.
- Col·lecció `pot_movements`, l'historial, amb l'id `pmov-NN`.
- Els números surten dels comptadors `next_pot_number` i `next_pot_movement_number`.
- Col·lecció `pot_members`, els membres i els convidats de les compartides (T32.2, §23.12),
  un document per guardiola i usuari amb l'id `<potId>_<userId>`: dues acceptacions alhora
  escriuen el mateix document. El `seq` surt del comptador `next_pot_member_seq`.
- Els documents d'abans de la T32.2 es llegeixen amb `shared: False` i, a l'historial,
  sense `user_id` (són de qui va crear la guardiola).
"""

from dataclasses import replace
from datetime import datetime

from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.data.seed import pot_id as make_pot_id
from app.data.seed import pot_movement_id
from app.models import MEMBER_ACTIVE, MEMBER_PENDING, Pot, PotMember, PotMovement
from app.repositories.firestore import _tx

POTS = "pots"
POT_MOVEMENTS = "pot_movements"
POT_COUNTER = "next_pot_number"
POT_MOVEMENT_COUNTER = "next_pot_movement_number"
POT_MEMBERS = "pot_members"
POT_MEMBER_COUNTER = "next_pot_member_seq"


class FirestorePotRepository:
    def __init__(self, client: firestore.Client) -> None:
        self._client = client
        self._pots = client.collection(POTS)
        self._entries = client.collection(POT_MOVEMENTS)
        self._members = client.collection(POT_MEMBERS)

    def list_by_user(self, user_id: int) -> list[Pot]:
        """En ordre de creació, com a la memòria. S'ordena aquí: un usuari en té poques."""
        snapshots = _tx.query(self._pots.where(filter=FieldFilter("user_id", "==", user_id)))
        ordered = sorted(snapshots, key=lambda s: s.to_dict()["number"])
        return [pot_from_dict(s.to_dict()) for s in ordered]

    def list_for_user(self, user_id: int) -> list[Pot]:
        """Les creades i les compartides on és `member`, en ordre de creació, com a la memòria."""
        own = _tx.query(self._pots.where(filter=FieldFilter("user_id", "==", user_id)))
        rows = _tx.query(self._members.where(filter=FieldFilter("user_id", "==", user_id)))
        joined = [
            _tx.get(self._pots.document(row.to_dict()["pot_id"]))
            for row in rows
            if row.to_dict()["status"] == MEMBER_ACTIVE
        ]
        snapshots = {s.id: s for s in [*own, *joined] if s.exists}
        ordered = sorted(snapshots.values(), key=lambda s: s.to_dict()["number"])
        return [pot_from_dict(s.to_dict()) for s in ordered]

    def add(
        self, *, user_id: int, name: str, balance: int, target: int | None, color: str, shared: bool = False
    ) -> Pot:
        pot = Pot(
            id=make_pot_id(0), user_id=user_id, name=name, balance=balance, target=target, color=color, shared=shared
        )
        number = _tx.allocate(self._client, POT_COUNTER)
        pot.id = make_pot_id(number)
        _tx.create(self._pots.document(pot.id), pot_to_dict(pot, number))
        return pot

    def remove(self, pot: Pot) -> None:
        """Desfà una creació, com `remove_movement`: dins d'una transacció no cal."""
        if not _tx.in_transaction():
            _tx.delete(self._pots.document(pot.id))

    def get(self, pot_id: str) -> Pot | None:
        if not _tx.safe_doc_id(pot_id):
            return None
        snapshot = _tx.get(self._pots.document(pot_id))
        return pot_from_dict(snapshot.to_dict()) if snapshot.exists else None

    def get_by_user(self, user_id: int, pot_id: str) -> Pot | None:
        """None si no existeix o és d'un altre usuari, com a la memòria (§9.4)."""
        if not _tx.safe_doc_id(pot_id):
            return None
        snapshot = _tx.get(self._pots.document(pot_id))
        if not snapshot.exists or snapshot.to_dict()["user_id"] != user_id:
            return None
        return pot_from_dict(snapshot.to_dict())

    def set_balance(self, pot_id: str, balance_cents: int) -> None:
        if not isinstance(balance_cents, int) or isinstance(balance_cents, bool):
            raise TypeError("balance_cents ha de ser un enter en cèntims")
        if balance_cents < 0:
            raise ValueError("una guardiola no pot tenir saldo negatiu")
        _tx.update(self._pots.document(pot_id), {"balance": balance_cents})

    def set_goal_xp_awarded(self, pot_id: str, awarded: bool) -> None:
        _tx.update(self._pots.document(pot_id), {"goal_xp_awarded": awarded})

    def list_movements(self, pot_id: str) -> list[PotMovement]:
        """De la més recent a la més antiga; amb la mateixa data, primer la creada més tard (P4)."""
        snapshots = _tx.query(self._entries.where(filter=FieldFilter("pot_id", "==", pot_id)))
        entries = [pot_movement_from_dict(s.id, s.to_dict()) for s in snapshots]
        return sorted(entries, key=PotMovement.sort_key, reverse=True)

    def add_movement(
        self, *, pot_id: str, amount: int, concept: str, date: datetime, type: str, user_id: int | None = None
    ) -> PotMovement:
        entry = PotMovement(
            id=pot_movement_id(0),
            pot_id=pot_id,
            amount=amount,
            concept=concept,
            date=date,
            type=type,
            seq=0,
            user_id=user_id,
        )
        number = _tx.allocate(self._client, POT_MOVEMENT_COUNTER)
        entry.id, entry.seq = pot_movement_id(number), number
        _tx.create(self._entries.document(entry.id), pot_movement_to_dict(entry))
        return entry

    def remove_movement(self, entry: PotMovement) -> None:
        """Com `FirestoreMovementRepository.remove`: dins d'una transacció no cal."""
        if not _tx.in_transaction():
            _tx.delete(self._entries.document(entry.id))

    # --- Membres de les guardioles compartides (T32.2, §23.12) ---------------------------

    def list_members(self, pot_id: str) -> list[PotMember]:
        rows = _tx.query(self._members.where(filter=FieldFilter("pot_id", "==", pot_id)))
        return [member_from_dict(row.to_dict()) for row in rows]

    def get_member(self, pot_id: str, user_id: int) -> PotMember | None:
        if not _tx.safe_doc_id(pot_id):
            return None
        snapshot = _tx.get(self._member_ref(pot_id, user_id))
        return member_from_dict(snapshot.to_dict()) if snapshot.exists else None

    def list_invitations(self, user_id: int) -> list[PotMember]:
        rows = _tx.query(self._members.where(filter=FieldFilter("user_id", "==", user_id)))
        members = [member_from_dict(row.to_dict()) for row in rows]
        return [member for member in members if member.status == MEMBER_PENDING]

    def add_member(
        self, *, pot_id: str, user_id: int, status: str, invited_at: datetime, joined_at: datetime | None
    ) -> PotMember:
        member = PotMember(
            pot_id=pot_id, user_id=user_id, status=status, invited_at=invited_at, joined_at=joined_at, seq=0
        )
        member = replace(member, seq=_tx.allocate(self._client, POT_MEMBER_COUNTER))
        _tx.create(self._member_ref(pot_id, user_id), member_to_dict(member))
        return member

    def accept_member(self, member: PotMember, joined_at: datetime) -> PotMember:
        accepted = replace(
            member, status=MEMBER_ACTIVE, joined_at=joined_at, seq=_tx.allocate(self._client, POT_MEMBER_COUNTER)
        )
        _tx.set_doc(self._member_ref(member.pot_id, member.user_id), member_to_dict(accepted))
        return accepted

    def remove_member(self, member: PotMember) -> None:
        _tx.delete(self._member_ref(member.pot_id, member.user_id))

    def discard_member(self, member: PotMember) -> None:
        """Desfà un `add_member`: dins d'una transacció no cal, Firestore no n'escriu res."""
        if not _tx.in_transaction():
            self.remove_member(member)

    def restore_member(self, member: PotMember) -> None:
        """Desfà un `accept_member` o un `remove_member`, com `discard_member`."""
        if not _tx.in_transaction():
            _tx.set_doc(self._member_ref(member.pot_id, member.user_id), member_to_dict(member))

    def _member_ref(self, pot_id: str, user_id: int) -> firestore.DocumentReference:
        return self._members.document(f"{pot_id}_{user_id}")


def pot_to_dict(pot: Pot, number: int) -> dict:
    return {
        "id": pot.id,
        "number": number,
        "user_id": pot.user_id,
        "name": pot.name,
        "balance": pot.balance,
        "target": pot.target,
        "color": pot.color,
        "shared": pot.shared,
        "goal_xp_awarded": pot.goal_xp_awarded,
    }


def pot_from_dict(data: dict) -> Pot:
    return Pot(
        id=data["id"],
        user_id=data["user_id"],
        name=data["name"],
        balance=data["balance"],
        target=data.get("target"),
        color=data["color"],
        shared=data.get("shared", False),
        # Una guardiola desada abans de la T23.2 no té la marca: encara no ha donat l'objectiu.
        goal_xp_awarded=data.get("goal_xp_awarded", False),
    )


def pot_movement_to_dict(entry: PotMovement) -> dict:
    return {
        "pot_id": entry.pot_id,
        "amount": entry.amount,
        "concept": entry.concept,
        "date": entry.date,
        "type": entry.type,
        "seq": entry.seq,
        "user_id": entry.user_id,
    }


def pot_movement_from_dict(entry_id: str, data: dict) -> PotMovement:
    return PotMovement(
        id=entry_id,
        pot_id=data["pot_id"],
        amount=data["amount"],
        concept=data["concept"],
        date=_tx.to_madrid(data["date"]),
        type=data["type"],
        seq=data["seq"],
        user_id=data.get("user_id"),
    )


def member_to_dict(member: PotMember) -> dict:
    return {
        "pot_id": member.pot_id,
        "user_id": member.user_id,
        "status": member.status,
        "invited_at": member.invited_at,
        "joined_at": member.joined_at,
        "seq": member.seq,
    }


def member_from_dict(data: dict) -> PotMember:
    return PotMember(
        pot_id=data["pot_id"],
        user_id=data["user_id"],
        status=data["status"],
        invited_at=_tx.to_madrid(data["invited_at"]),
        joined_at=_tx.to_madrid(data.get("joined_at")),
        seq=data["seq"],
    )
