from dataclasses import dataclass
from datetime import datetime

from app.models.currency import CURRENCIES, MAIN_CURRENCY
from app.models.movement import KIND_OTHER, KIND_TRANSFER_IN, KIND_TRANSFER_OUT, TYPES, check_commission

# Els `kind` que pot tenir una entrada de l'historial d'un subcompte (§21.4).
SUBACCOUNT_KINDS = frozenset({KIND_OTHER, KIND_TRANSFER_OUT, KIND_TRANSFER_IN})


@dataclass
class Subaccount:
    """Subcompte en una divisa que no és l'euro (US-25, docs/api.md §12.11).

    Camps de l'API: id, currency, balance (§12.2). `isMain` és sempre false i
    `rateBps` surt de la taula de divises: no es desen.
    Camps interns (mai a les respostes):
      - user_id: propietari.
      - number: ordre de creació (creixent). Ordena els subcomptes de l'usuari.
    El compte en euros és l'`Account` de l'usuari i no es desa com a subcompte:
    així el saldo no es duplica.
    """

    id: str
    user_id: int
    currency: str
    balance: int
    number: int

    def __post_init__(self) -> None:
        if not isinstance(self.id, str) or not self.id:
            raise TypeError("id ha de ser un string no buit")
        if self.currency not in CURRENCIES:
            raise ValueError(f"divisa fora de la llista: {self.currency!r}")
        if self.currency == MAIN_CURRENCY:
            raise ValueError("l'euro és el compte principal, no un subcompte")
        if not isinstance(self.balance, int) or isinstance(self.balance, bool):
            raise TypeError("balance ha de ser un enter en la unitat menor de la divisa")
        if self.balance < 0:
            raise ValueError("un subcompte no pot tenir saldo negatiu")


@dataclass
class SubaccountMovement:
    """Entrada de l'historial d'un subcompte en divisa (US-26, docs/api.md §12.6).

    Com l'historial de les guardioles (`PotMovement`, §9.8).
    Camps de l'API: id, amount, concept, date, type, counterparty, commission. `amount`
    és en la unitat menor de la divisa del subcompte, i `type` és des del punt de vista
    del subcompte: si hi entren diners, income. `counterparty` és el nom visible de
    l'altra persona d'un pagament en divisa (§21.4, P153); als canvis, None.
    Camps interns (mai a les respostes):
      - subaccount_id: subcompte al qual pertany. En eliminar el subcompte,
        l'entrada es queda desada però ja no es pot consultar (§12.5).
      - seq: ordre de creació (creixent). Desempata quan dues dates coincideixen:
        va primer el de seq més gran (P4).
      - kind: "transfer_out" i "transfer_in" als pagaments en divisa (T28.2),
        "other" als canvis. Com al `Movement` (§13.9).
      - user_id: propietari del subcompte, només als pagaments. El límit diari
        (§21.5) suma els enviaments de l'usuari encara que després elimini el
        subcompte.
      - eur_amount: l'import en cèntims d'euro d'un pagament enviat (§21.1), el
        que compta per al límit diari. None a la resta.
    Les entrades les crea el canvi (T27.1) i el pagament en divisa (T28.2).
    `commission`: la comissió inclosa a l'`amount`, en la unitat menor de la divisa, a
    l'entrada del subcompte que és l'origen d'un canvi (§21.4, P154, T29.1); `None` a la resta.
    """

    id: str
    subaccount_id: str
    amount: int
    concept: str
    date: datetime
    type: str
    seq: int
    commission: int | None = None
    counterparty: str | None = None
    kind: str = KIND_OTHER
    user_id: int | None = None
    eur_amount: int | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.id, str) or not self.id:
            raise TypeError("id ha de ser un string no buit")
        if not isinstance(self.amount, int) or isinstance(self.amount, bool):
            raise TypeError("amount ha de ser un enter en la unitat menor de la divisa")
        if self.amount <= 0:
            raise ValueError("amount ha de ser > 0; el sentit el dona type")
        if self.type not in TYPES:
            raise ValueError(f"type no vàlid: {self.type!r}")
        if self.kind not in SUBACCOUNT_KINDS:
            raise ValueError(f"kind no vàlid: {self.kind!r}")
        if self.counterparty is not None and (
            not isinstance(self.counterparty, str) or not self.counterparty.strip()
        ):
            raise ValueError("counterparty ha de ser None o un text no buit")
        if self.eur_amount is not None and (
            not isinstance(self.eur_amount, int) or isinstance(self.eur_amount, bool) or self.eur_amount <= 0
        ):
            raise ValueError("eur_amount ha de ser None o un enter > 0 en cèntims d'euro")
        if self.date.tzinfo is None:
            raise ValueError("date ha de portar zona horària")
        if self.date.microsecond != 0:
            raise ValueError("date ha de tenir precisió de segons (P7)")
        check_commission(self.commission, self.amount)

    @property
    def limit_amount(self) -> int:
        """El que compta per al límit diari d'enviament (§21.5, P155).

        L'`eur_amount` de l'entrada, que només duu un pagament enviat (T28.2).
        A diferència de `Movement.limit_amount` no hi ha cap `amount` de reserva:
        el de l'entrada és en la unitat menor de la divisa, no en cèntims d'euro.
        Una entrada de pagament sense `eur_amount` és dada trencada: comptar-ne 0
        en silenci deixaria el pagament fora del límit, així que es queixa.
        """
        if self.eur_amount is None:
            raise ValueError("un pagament enviat ha de portar eur_amount (§21.5)")
        return self.eur_amount

    def sort_key(self) -> tuple[datetime, int]:
        """Clau d'ordenació. Fes servir reverse=True: més recent primer."""
        return (self.date, self.seq)
