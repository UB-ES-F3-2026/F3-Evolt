"""Aportació automàtica d'una guardiola (T21.2 · US-21, docs/api.md §19.1 i §19.11)."""

from dataclasses import dataclass
from datetime import datetime

FREQUENCY_WEEKLY = "weekly"
FREQUENCY_MONTHLY = "monthly"
FREQUENCIES = frozenset({FREQUENCY_WEEKLY, FREQUENCY_MONTHLY})
# El dia de la setmana va de 1 (dilluns) a 7 (diumenge), com a ISO 8601. El del mes, com a
# màxim el 28, perquè el mateix dia existeixi tots els mesos (§19.1).
LAST_WEEK_DAY = 7
LAST_MONTH_DAY = 28

AUTO_ACTIVE = "active"
AUTO_PAUSED = "paused"
AUTO_STATUSES = frozenset({AUTO_ACTIVE, AUTO_PAUSED})
PAUSED_BY_USER = "user"
PAUSED_GOAL_ACHIEVED = "goal_achieved"
PAUSED_REASONS = frozenset({PAUSED_BY_USER, PAUSED_GOAL_ACHIEVED})

# Conceptes del moviment del compte i de l'entrada de l'historial (§19.6, P129).
AUTO_CONTRIBUTION_MOVEMENT_CONCEPT = "Aportació automàtica a {name}"
AUTO_CONTRIBUTION_ENTRY_CONCEPT = "Aportació automàtica"


def last_day(frequency: str) -> int:
    """L'últim `day` que admet una freqüència: 7 cada setmana i 28 cada mes."""
    return LAST_WEEK_DAY if frequency == FREQUENCY_WEEKLY else LAST_MONTH_DAY


@dataclass(frozen=True)
class AutoContribution:
    """L'aportació automàtica d'una guardiola. Com a màxim una per guardiola: la clau és `pot_id`.

    Camps de l'API: pot_id, amount, frequency, day, status, paused_reason i next_date.
    Camp intern: user_id, de qui és la guardiola.
    `next_date` són les 00:00 de Madrid del dia programat, o `None` si està pausada.
    """

    pot_id: str
    user_id: int
    amount: int
    frequency: str
    day: int
    status: str
    paused_reason: str | None
    next_date: datetime | None

    def __post_init__(self) -> None:
        if not isinstance(self.amount, int) or isinstance(self.amount, bool) or self.amount <= 0:
            raise ValueError("amount ha de ser un enter > 0")
        if self.frequency not in FREQUENCIES:
            raise ValueError(f"frequency no vàlida: {self.frequency!r}")
        if not 1 <= self.day <= last_day(self.frequency):
            raise ValueError(f"day fora de rang: {self.day!r}")
        if self.status not in AUTO_STATUSES:
            raise ValueError(f"status no vàlid: {self.status!r}")
        active = self.status == AUTO_ACTIVE
        if active != (self.paused_reason is None) or active != (self.next_date is not None):
            raise ValueError("una activa té next_date i no té motiu de pausa; una pausada, al revés")
        if self.paused_reason is not None and self.paused_reason not in PAUSED_REASONS:
            raise ValueError(f"paused_reason no vàlid: {self.paused_reason!r}")
        if self.next_date is not None and self.next_date.tzinfo is None:
            raise ValueError("next_date ha de portar zona horària")
