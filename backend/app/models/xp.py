"""Canvis d'XP: una fila de l'«Historial d'XP» (US-24, criteri 7; docs/api.md §20.1)."""

from dataclasses import dataclass
from datetime import datetime

XP_GAIN = "gain"
XP_LOSS = "loss"
XP_TYPES = frozenset({XP_GAIN, XP_LOSS})

# Per què han canviat els XP (llista tancada de §20.1).
XP_FIRST_POT = "first_pot"
XP_CONTRIBUTION = "contribution"
XP_GOAL_ACHIEVED = "goal_achieved"
XP_WITHDRAWAL = "withdrawal"
XP_BUDGET_MONTH = "budget_month"
XP_REASONS = frozenset({XP_FIRST_POT, XP_CONTRIBUTION, XP_GOAL_ACHIEVED, XP_WITHDRAWAL, XP_BUDGET_MONTH})

# Conceptes de l'historial (§20.1). `<nom>` és el de la guardiola en aquell moment.
FIRST_POT_CONCEPT = "Primera guardiola"
CONTRIBUTION_CONCEPT = "Aportació a {name}"
AUTOMATIC_CONTRIBUTION_CONCEPT = "Aportació automàtica a {name}"
GOAL_ACHIEVED_CONCEPT = "Objectiu assolit · {name}"
# `<mes>` en minúscula: «Pressupostos complerts a novembre» (§18.9).
BUDGET_MONTH_CONCEPT = "Pressupostos complerts a {month}"
WITHDRAWAL_CONCEPT = "Retirada de {name}"


@dataclass
class XpEntry:
    """Un canvi d'XP d'un usuari.

    Camps de l'API: id, amount, type, reason, concept, date (§20.1).
    Camps interns (mai a les respostes, §20.13):
      - user_id: de qui són els XP.
      - seq: ordre de creació. Desempata dues entrades amb la mateixa data (P4).
      - pot_id: la guardiola, a les entrades que en tenen una.
      - reversed: a les `contribution`, si una retirada ja les ha restades (P140).
      - notified: a les `budget_month`, si ja han sortit al `pendingXp` de `GET /api/home`
        (P141, §20.8). Neixen a `False`.
      - level_up: a les `budget_month`, si en donar-les l'usuari va pujar de nivell.
    """

    id: str
    user_id: int
    amount: int
    type: str
    reason: str
    concept: str
    date: datetime
    seq: int
    pot_id: str | None = None
    reversed: bool = False
    notified: bool = False
    level_up: bool = False

    def __post_init__(self) -> None:
        if not isinstance(self.id, str) or not self.id:
            raise TypeError("id ha de ser un string no buit")
        if not isinstance(self.amount, int) or isinstance(self.amount, bool):
            raise TypeError("amount ha de ser un enter")
        if self.amount <= 0:
            raise ValueError("amount ha de ser > 0; el sentit el dona type")
        if self.type not in XP_TYPES:
            raise ValueError(f"type no vàlid: {self.type!r}")
        if self.reason not in XP_REASONS:
            raise ValueError(f"reason no vàlid: {self.reason!r}")
        if not self.concept:
            raise ValueError("concept no pot ser buit")
        if self.date.tzinfo is None:
            raise ValueError("date ha de portar zona horària")
        if self.reversed and self.reason != XP_CONTRIBUTION:
            raise ValueError("només una aportació es pot restar")

    @property
    def signed_amount(self) -> int:
        """Els XP amb signe: positius si es guanyen, negatius si es perden."""
        return self.amount if self.type == XP_GAIN else -self.amount

    def sort_key(self) -> tuple[datetime, int]:
        """Clau d'ordenació. Fes servir reverse=True: més recent primer."""
        return (self.date, self.seq)
