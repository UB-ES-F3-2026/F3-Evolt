"""Formes JSON del contracte compartides entre routers (docs/api.md §3).

`MovementResponse` és el mateix objecte a `GET /api/home`, `GET /api/movements` i
`POST /api/topups`: viu aquí una sola vegada perquè els tres routers l'importin.
`Month` és el paràmetre `month` de l'anàlisi i dels pressupostos (§18.5 i §18.6), i
`Category`, una categoria dels moviments i dels pressupostos (§18.3, §18.4 i §18.7).
Les formes dels XP (§20.1 a §20.3) les fan servir les guardioles, Inici i `/api/xp`.
"""

import re
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict
from pydantic.alias_generators import to_camel

from app.models import (
    CATEGORY_FOOD,
    CATEGORY_HOME,
    CATEGORY_LEISURE,
    CATEGORY_OTHER,
    CATEGORY_SHOPPING,
    CATEGORY_TRANSPORT,
    Fx,
    Movement,
    XpEntry,
)
from app.services.xp_service import XpResult, XpStatus

_MONTH_FORMAT = re.compile(r"\d{4}-(0[1-9]|1[0-2])")


def _parse_month(value: object) -> str:
    """Un mes amb el format `YYYY-MM` (P114). Un `ValueError` aquí és un `422 VALIDATION_ERROR`.

    Si es pot demanar aquell mes (ni futur ni massa antic) ho decideix el servei.
    """
    if not isinstance(value, str) or not _MONTH_FORMAT.fullmatch(value):
        raise ValueError("mes fora del format YYYY-MM")
    return value


Month = Annotated[str, BeforeValidator(_parse_month)]

# Les categories de §18.1. Un valor que no hi és, també el text buit, és un 422 VALIDATION_ERROR.
Category = Literal[
    CATEGORY_FOOD,
    CATEGORY_TRANSPORT,
    CATEGORY_SHOPPING,
    CATEGORY_HOME,
    CATEGORY_LEISURE,
    CATEGORY_OTHER,
]


class FxResponse(BaseModel):
    """L'objecte `fx` del contracte (§21.4, P154), en camelCase com la resta de l'API."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    currency: str
    amount: int
    rate_bps: int

    @classmethod
    def from_fx(cls, fx: Fx | None) -> "FxResponse | None":
        return None if fx is None else cls(
            currency=fx.currency,
            amount=fx.amount,
            rate_bps=fx.rate_bps,
        )


class MovementResponse(BaseModel):
    """Objecte `Movement` del contracte (§3 i §18.2): sense els camps interns (`kind`, `seq`,
    `account_id`, `manual_category`, `eur_amount`). El `fx` ve de §21.4 (P154)."""

    id: str
    amount: int
    concept: str
    date: str
    type: str
    icon: str
    counterparty: str | None
    status: str
    reference: str
    fx: FxResponse | None
    # §21.4 (P154, T29.1): la comissió inclosa a l'`amount` d'un canvi des dels euros, o `null`.
    commission: int | None
    # Sense valor per defecte: la clau surt sempre, també amb `null` (§18.2).
    category: str | None

    @classmethod
    def from_movement(cls, movement: Movement) -> "MovementResponse":
        return cls(
            id=movement.id,
            amount=movement.amount,
            concept=movement.concept,
            # isoformat() conserva el desplaçament de Madrid (+02:00 / +01:00) que demana §1.
            date=movement.date.isoformat(),
            type=movement.type,
            icon=movement.icon,
            counterparty=movement.counterparty,
            status=movement.status,
            reference=movement.reference,
            fx=FxResponse.from_fx(movement.fx),
            commission=movement.commission,
            category=movement.category,
        )


class XpEntryResponse(BaseModel):
    """Objecte `XpEntry` (§20.1), sense els camps interns `user_id`, `seq`, `pot_id`,
    `reversed`, `notified` i `level_up`."""

    id: str
    amount: int
    type: str
    reason: str
    concept: str
    date: str

    @classmethod
    def from_entry(cls, entry: XpEntry) -> "XpEntryResponse":
        return cls(
            id=entry.id,
            amount=entry.amount,
            type=entry.type,
            reason=entry.reason,
            concept=entry.concept,
            # isoformat() conserva el desplaçament de Madrid que demana §1.
            date=entry.date.isoformat(),
        )


class XpResponse(BaseModel):
    """La clau `xp` de les accions i el `pendingXp` d'Inici (§20.3 i §20.8).

    `changes` va en l'ordre en què han passat i és buit si no n'hi ha cap.
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    changes: list[XpEntryResponse]
    total: int
    level: int
    level_up: bool

    @classmethod
    def from_result(cls, result: XpResult) -> "XpResponse":
        return cls(
            changes=[XpEntryResponse.from_entry(entry) for entry in result.changes],
            total=result.total,
            level=result.level,
            level_up=result.level_up,
        )


class XpStatusResponse(BaseModel):
    """Objecte `XpStatus` (§20.2). Les sis claus hi són sempre, també amb `null` al nivell 5."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    total: int
    level: int
    next_level: int | None
    next_level_xp: int | None
    remaining_xp: int | None
    percentage: int

    @classmethod
    def from_status(cls, status: XpStatus) -> "XpStatusResponse":
        return cls(
            total=status.total,
            level=status.level,
            next_level=status.next_level,
            next_level_xp=status.next_level_xp,
            remaining_xp=status.remaining_xp,
            percentage=status.percentage,
        )
