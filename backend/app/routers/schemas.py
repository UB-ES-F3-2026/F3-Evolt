"""Formes JSON del contracte compartides entre routers (docs/api.md §3).

`MovementResponse` és el mateix objecte a `GET /api/home`, `GET /api/movements` i
`POST /api/topups`: viu aquí una sola vegada perquè els tres routers l'importin.
`Month` és el paràmetre `month` de l'anàlisi i dels pressupostos (§18.5 i §18.6), i
`Category`, una categoria dels moviments i dels pressupostos (§18.3, §18.4 i §18.7).
"""

import re
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator

from app.models import (
    CATEGORY_FOOD,
    CATEGORY_HOME,
    CATEGORY_LEISURE,
    CATEGORY_OTHER,
    CATEGORY_SHOPPING,
    CATEGORY_TRANSPORT,
    Movement,
)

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


class MovementResponse(BaseModel):
    """Objecte `Movement` del contracte (§3 i §18.2): sense els camps interns (`kind`, `seq`,
    `account_id`, `manual_category`)."""

    id: str
    amount: int
    concept: str
    date: str
    type: str
    icon: str
    counterparty: str | None
    status: str
    reference: str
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
            category=movement.category,
        )
