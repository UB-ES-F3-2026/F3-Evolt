"""Moviments a Firestore (TR01.1). Mateixos mètodes que `repositories/movement.py`.

- Col·lecció `movements`, un document per moviment amb l'id `mov-NN`.
- Firestore no té autoincrement: el número (id i `reference`) i el `seq` surten
  dels comptadors `next_movement_number` i `next_movement_seq`.
- Les dates es desen com a instants (UTC) i es tornen amb l'hora de Madrid.
- Es llegeixen els moviments del compte i els filtres, l'ordre i la paginació
  es fan aquí, amb les mateixes funcions que la memòria (`MovementFilters.matches`
  i `Movement.sort_key`). Un compte en té pocs, i així la cerca sense accents
  (§10.2) dona exactament el mateix resultat i no cal cap índex compost.
"""

from datetime import date, datetime

from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.data.seed import movement_id, movement_reference
from app.models import (
    KIND_TOPUP,
    KIND_TRANSFER_OUT,
    MADRID_TZ,
    MOVEMENT_STATUS_COMPLETED,
    Fx,
    Movement,
    MovementFilters,
)
from app.repositories.firestore import _tx

MOVEMENTS = "movements"
NUMBER_COUNTER = "next_movement_number"
SEQ_COUNTER = "next_movement_seq"


class FirestoreMovementRepository:
    def __init__(self, client: firestore.Client) -> None:
        self._client = client
        self._movements = client.collection(MOVEMENTS)

    def list_by_account(
        self,
        account_id: int,
        offset: int,
        limit: int,
        filters: MovementFilters | None = None,
    ) -> list[Movement]:
        """Del més recent al més antic; amb la mateixa data, primer el `seq` més gran (P4)."""
        if offset < 0 or limit < 1:
            raise ValueError("paginació invàlida: offset ha de ser ≥ 0 i limit ha de ser ≥ 1")
        ordered = sorted(self._filtered(account_id, filters), key=Movement.sort_key, reverse=True)
        return ordered[offset : offset + limit]

    def get_by_account(self, account_id: int, movement_id: str) -> Movement | None:
        """None si no existeix o és d'un altre compte, com a la memòria (§10.3)."""
        if not _tx.safe_doc_id(movement_id):
            return None
        snapshot = _tx.get(self._movements.document(movement_id))
        if not snapshot.exists or snapshot.to_dict()["account_id"] != account_id:
            return None
        return movement_from_dict(snapshot.id, snapshot.to_dict())

    def count_by_account(self, account_id: int, filters: MovementFilters | None = None) -> int:
        return len(self._filtered(account_id, filters))

    def list_matching(self, account_id: int, filters: MovementFilters) -> list[Movement]:
        """Sense paginar, com a la memòria (T34.1)."""
        return self._filtered(account_id, filters)

    def add(
        self,
        *,
        account_id: int,
        amount: int,
        concept: str,
        date: datetime,
        type: str,
        icon: str,
        kind: str,
        counterparty: str | None = None,
        status: str = MOVEMENT_STATUS_COMPLETED,
        commission: int | None = None,
        fx: Fx | None = None,
        eur_amount: int | None = None,
    ) -> Movement:
        """Crea el moviment amb el següent número i `seq`.

        El model es valida abans de gastar cap número, com a la memòria.
        """
        draft = Movement(
            id=movement_id(0),
            account_id=account_id,
            amount=amount,
            concept=concept,
            date=date,
            type=type,
            icon=icon,
            kind=kind,
            seq=0,
            counterparty=counterparty,
            status=status,
            reference=movement_reference(0),
            commission=commission,
            fx=fx,
            eur_amount=eur_amount,
        )
        number = _tx.allocate(self._client, NUMBER_COUNTER)
        seq = _tx.allocate(self._client, SEQ_COUNTER)
        draft.id, draft.seq, draft.reference = movement_id(number), seq, movement_reference(number)
        _tx.create(self._movements.document(draft.id), movement_to_dict(draft))
        return draft

    def set_manual_category(self, movement: Movement, category: str) -> None:
        """Desa la categoria triada a mà al document del moviment (T33.2, §18.12)."""
        _tx.update(self._movements.document(movement.id), {"manual_category": category})
        movement.manual_category = category

    def remove(self, movement: Movement) -> None:
        """Desfà un moviment acabat de crear (T18.1).

        Dins d'una transacció no cal: si l'operació falla, Firestore no n'escriu
        res. El número gastat no es torna: un forat a la numeració és inofensiu.
        """
        if not _tx.in_transaction():
            _tx.delete(self._movements.document(movement.id))

    def sum_topups_on_day(self, account_id: int, day: date) -> int:
        """Recàrregues del dia natural de Madrid, com a la memòria."""
        return sum(
            movement.amount
            for movement in self._by_account(account_id)
            if movement.kind == KIND_TOPUP and movement.date.astimezone(MADRID_TZ).date() == day
        )

    def sum_transfers_sent_on_day(self, account_id: int, day: date) -> int:
        """Enviaments fets en el dia natural de Madrid, com a la memòria (T14.1)."""
        return sum(
            # Un pagament carregat als euros compta el seu import en euros sense
            # la comissió (§21.5); una transferència normal en euros no té
            # `eur_amount` i compta l'`amount`. Format explícit, no `or`: un
            # valor falsi mai ha de caure a l'altre cas en silenci.
            movement.eur_amount if movement.eur_amount is not None else movement.amount
            for movement in self._by_account(account_id)
            if movement.kind == KIND_TRANSFER_OUT and movement.date.astimezone(MADRID_TZ).date() == day
        )

    def _filtered(self, account_id: int, filters: MovementFilters | None) -> list[Movement]:
        movements = self._by_account(account_id)
        if filters is None:
            return movements
        return [movement for movement in movements if filters.matches(movement)]

    def _by_account(self, account_id: int) -> list[Movement]:
        query = self._movements.where(filter=FieldFilter("account_id", "==", account_id))
        return [movement_from_dict(s.id, s.to_dict()) for s in _tx.query(query)]


def movement_to_dict(movement: Movement) -> dict:
    # `fx` és part de l'API (§21.4). `eur_amount` és intern, però cal
    # persistir-lo: amb `STORAGE=firestore`, si no, el límit diari (§21.5)
    # comptaria malament després d'un reinici.
    fx = None
    if movement.fx is not None:
        fx = {
            "currency": movement.fx.currency,
            "amount": movement.fx.amount,
            "rate_bps": movement.fx.rate_bps,
        }
    return {
        "account_id": movement.account_id,
        "amount": movement.amount,
        "concept": movement.concept,
        "date": movement.date,
        "type": movement.type,
        "icon": movement.icon,
        "kind": movement.kind,
        "seq": movement.seq,
        "counterparty": movement.counterparty,
        "status": movement.status,
        "reference": movement.reference,
        "commission": movement.commission,
        "manual_category": movement.manual_category,
        "fx": fx,
        "eur_amount": movement.eur_amount,
    }


def movement_from_dict(movement_id_: str, data: dict) -> Movement:
    return Movement(
        id=movement_id_,
        account_id=data["account_id"],
        amount=data["amount"],
        concept=data["concept"],
        date=_tx.to_madrid(data["date"]),
        type=data["type"],
        icon=data["icon"],
        kind=data["kind"],
        seq=data["seq"],
        counterparty=data.get("counterparty"),
        status=data["status"],
        reference=data["reference"],
        # Els moviments desats abans de la T29.1 no en tenen: `None` (§21.4).
        commission=data.get("commission"),
        # Els documents d'abans de la T33.2 no porten el camp.
        manual_category=data.get("manual_category"),
        # Els documents d'abans de la T42.1 (§21.4) no porten `fx` ni
        # `eur_amount`: els vells són transferències en euros sense canvi.
        fx=Fx(**data["fx"]) if data.get("fx") else None,
        eur_amount=data.get("eur_amount"),
    )
