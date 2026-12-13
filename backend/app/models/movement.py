from dataclasses import dataclass
from datetime import date, datetime

from app.models.category import CATEGORIES, automatic_category
from app.models.clock import MADRID_TZ
from app.models.currency import CURRENCIES, rate_bps
from app.models.text import fold_text

TYPE_INCOME = "income"
TYPE_EXPENSE = "expense"
TYPES = frozenset({TYPE_INCOME, TYPE_EXPENSE})

# Llista tancada d'icones (contracte, apartat 3).
ICONS = frozenset({"topup", "salary", "transfer", "shopping", "food", "transport", "savings", "other"})

# Camp intern, no exposat a l'API (contracte, apartat 6).
KIND_TOPUP = "topup"
KIND_OTHER = "other"
# Enviaments (US-14, docs/api.md §13.9): el límit diari suma els "transfer_out" d'avui,
# sense dependre del concepte, que l'escriu qui envia.
KIND_TRANSFER_OUT = "transfer_out"
KIND_TRANSFER_IN = "transfer_in"
# El costat en euros d'un canvi de divises (§12.8). No és una despesa: els diners van a un
# subcompte propi, com en una aportació, i per això no té categoria (P108, §18.1).
KIND_EXCHANGE = "exchange"
KINDS = frozenset({KIND_TOPUP, KIND_OTHER, KIND_TRANSFER_OUT, KIND_TRANSFER_IN, KIND_EXCHANGE})

# Com es mostra sempre una recàrrega de prova (docs/api.md §4.3).
TOPUP_CONCEPT = "Recàrrega"
TOPUP_ICON = "topup"

# Icona del moviment del compte que crea una aportació a una guardiola (docs/api.md §9.4).
SAVINGS_ICON = "savings"

# Llista tancada d'estats (docs/api.md §10.1). Només canvia l'etiqueta: un moviment
# pendent ja compta al saldo.
MOVEMENT_STATUS_COMPLETED = "completed"
MOVEMENT_STATUS_PENDING = "pending"
MOVEMENT_STATUSES = frozenset({MOVEMENT_STATUS_COMPLETED, MOVEMENT_STATUS_PENDING})


def check_commission(commission: int | None, amount: int) -> None:
    """La comissió d'un moviment o d'una entrada de subcompte (§21.4): `None` o un enter
    entre 0 i l'`amount`, que ja la inclou."""
    if commission is None:
        return
    if not isinstance(commission, int) or isinstance(commission, bool):
        raise TypeError("commission ha de ser None o un enter")
    if not 0 <= commission <= amount:
        raise ValueError("commission ha d'anar de 0 a l'amount")


@dataclass(frozen=True)
class Fx:
    """El `fx` d'un moviment (docs/api.md §21.4, P154): la divisa, l'import en aquella
    divisa i el tipus fix d'un moviment en euros que ve d'una altra divisa — un pagament
    carregat als euros, un pagament cobrat en euros o un canvi que toca el compte euro.
    `rate_bps` és el tipus de la `currency` (§12.1); no es comprova contra la taula.
    """

    currency: str
    amount: int
    rate_bps: int

    def __post_init__(self) -> None:
        if self.currency not in CURRENCIES:
            raise ValueError(f"currency no vàlida: {self.currency!r}")
        if not isinstance(self.amount, int) or isinstance(self.amount, bool):
            raise TypeError("amount ha de ser un enter en la unitat menor de la divisa")
        if self.amount <= 0:
            raise ValueError("amount ha de ser > 0")
        if not isinstance(self.rate_bps, int) or isinstance(self.rate_bps, bool):
            raise TypeError("rate_bps ha de ser un enter")
        if self.rate_bps <= 0:
            raise ValueError("rate_bps ha de ser > 0")

    @classmethod
    def of(cls, currency: str, amount: int) -> "Fx":
        """El `fx` d'un moviment en euros que ve d'aquesta divisa, amb el tipus fix (§12.1).

        El tipus no s'escriu a mà enlloc: surt de la taula, com el `rateBps` del
        compte (`SubaccountResponse`), i així el `fx` mai no pot portar un altre.
        """
        return cls(currency=currency, amount=amount, rate_bps=rate_bps(currency))


@dataclass
class Movement:
    """Moviment del compte principal.

    Camps de l'API: id, amount, concept, date, type, icon, counterparty, status,
    reference, commission, fx i category (calculada, §18.2).
      - commission: la comissió en cèntims d'euro inclosa a l'`amount`, al moviment
        d'un canvi que surt dels euros (§21.4, P154, T29.1): `0` si el premium no
        n'ha pagat. `None` a la resta, també a tots els moviments d'abans.
      - fx: el costat en divisa d'un moviment en euros que ve d'una altra divisa
        (§21.4, P154): `None` a tots els moviments d'abans.
    Camps interns (mai a les respostes):
      - account_id: compte al qual pertany.
      - kind: "topup" a les recàrregues, "transfer_out" i "transfer_in" als
        enviaments (§13.9), "exchange" al costat en euros d'un canvi de divises
        (§12.8) i "other" a la resta. Serveix per sumar les recàrregues o els
        enviaments d'un dia, i per treure els canvis de les categories, sense
        dependre del concepte.
      - seq: ordre de creació (creixent). Desempata quan dues dates coincideixen:
        va primer el de seq més gran (P4).
      - manual_category: la categoria triada a mà (§18.3), o None. És l'única que
        es desa: l'automàtica es calcula cada vegada (§18.2).
      - eur_amount: l'import en euros d'un pagament carregat als euros
        (`source: "main"`, §6); és el que suma el límit diari en lloc de l'
        `amount` (§21.5). Es desa però no es serialitza mai.
    """

    id: str
    account_id: int
    amount: int
    concept: str
    date: datetime
    type: str
    icon: str
    kind: str
    seq: int
    counterparty: str | None
    status: str
    reference: str
    commission: int | None = None
    manual_category: str | None = None
    fx: Fx | None = None
    eur_amount: int | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.id, str) or not self.id:
            raise TypeError("id ha de ser un string no buit (P1)")
        if not isinstance(self.amount, int) or isinstance(self.amount, bool):
            raise TypeError("amount ha de ser un enter en cèntims")
        if self.amount <= 0:
            raise ValueError("amount ha de ser > 0; el sentit el dona type")
        if self.type not in TYPES:
            raise ValueError(f"type no vàlid: {self.type!r}")
        if self.icon not in ICONS:
            raise ValueError(f"icon no vàlida: {self.icon!r}")
        if self.kind not in KINDS:
            raise ValueError(f"kind no vàlid: {self.kind!r}")
        if self.date.tzinfo is None:
            raise ValueError("date ha de portar zona horària")
        if self.date.microsecond != 0:
            raise ValueError("date ha de tenir precisió de segons (P7)")
        if self.kind == KIND_TOPUP and self.type != TYPE_INCOME:
            raise ValueError("una recàrrega sempre és income")
        if self.counterparty is not None and (
            not isinstance(self.counterparty, str) or not self.counterparty.strip()
        ):
            raise ValueError("counterparty ha de ser None o un text no buit")
        if self.status not in MOVEMENT_STATUSES:
            raise ValueError(f"status no vàlid: {self.status!r}")
        if not isinstance(self.reference, str) or not self.reference:
            raise TypeError("reference ha de ser un string no buit")
        check_commission(self.commission, self.amount)
        if self.fx is not None and not isinstance(self.fx, Fx):
            raise TypeError("fx ha de ser None o un Fx")
        if self.eur_amount is not None and (
            not isinstance(self.eur_amount, int) or isinstance(self.eur_amount, bool) or self.eur_amount <= 0
        ):
            raise ValueError("eur_amount ha de ser None o un enter > 0 en cèntims d'euro")
        if self.manual_category is not None:
            if self.manual_category not in CATEGORIES:
                raise ValueError(f"manual_category no vàlida: {self.manual_category!r}")
            if not self.has_category:
                raise ValueError("només una despesa que no és una aportació ni un canvi pot tenir categoria")

    @property
    def has_category(self) -> bool:
        """Només les despeses tenen categoria, excepte les aportacions i els canvis (§18.1, P108)."""
        return self.type == TYPE_EXPENSE and self.icon != SAVINGS_ICON and self.kind != KIND_EXCHANGE

    @property
    def category(self) -> str | None:
        """La `category` de l'API (§18.2): la triada a mà i, si no n'hi ha, l'automàtica."""
        if not self.has_category:
            return None
        return self.manual_category or automatic_category(self.concept, self.icon)

    @property
    def signed_amount(self) -> int:
        """Import amb signe, per calcular saldos. No s'exposa a l'API."""
        return self.amount if self.type == TYPE_INCOME else -self.amount

    @property
    def limit_amount(self) -> int:
        """El que compta per al límit diari d'enviament (§21.5, P155).

        L'`eur_amount` d'un pagament carregat als euros, i l'`amount` de la resta
        (una transferència normal en euros no en té). Format explícit, no `or`: un
        valor falsi mai ha de caure a l'altre cas en silenci. És l'única definició
        de la regla, que els dos repositoris de moviments fan servir.
        """
        return self.eur_amount if self.eur_amount is not None else self.amount

    def sort_key(self) -> tuple[datetime, int]:
        """Clau d'ordenació. Fes servir reverse=True: més recent primer."""
        return (self.date, self.seq)


@dataclass(frozen=True)
class MovementFilters:
    """Filtres de `GET /api/movements` (T10.3 i T33.2, docs/api.md §10.2 i §18.4).

    Sense valor, no filtren.
    """

    date_from: date | None = None
    date_to: date | None = None
    type: str | None = None
    text: str | None = None
    category: str | None = None

    def matches(self, movement: Movement) -> bool:
        """Si el moviment compleix tots els filtres.

        Les dates són dies de Madrid, amb els dos extrems inclosos. El text es busca
        com a part del concepte o de la contrapart; un text només amb espais no filtra.
        Amb categoria, els moviments sense categoria (ingressos i aportacions) no hi
        surten mai, i compta la triada a mà (§18.4).
        """
        day = movement.date.astimezone(MADRID_TZ).date()
        if self.date_from is not None and day < self.date_from:
            return False
        if self.date_to is not None and day > self.date_to:
            return False
        if self.type is not None and movement.type != self.type:
            return False
        if self.category is not None and movement.category != self.category:
            return False
        text = fold_text(self.text.strip()) if self.text else ""
        if not text:
            return True
        return any(text in fold_text(field) for field in (movement.concept, movement.counterparty or ""))
