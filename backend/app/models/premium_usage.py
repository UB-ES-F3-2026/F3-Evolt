"""Import en euros de cada operació que compta per al límit premium (US-29, docs/api.md §21.7).

Cada canvi i cada pagament des dels euros en desa un. El límit del mes suma els de
l'usuari des del dia 1 a les 00:00 de Madrid, com el límit diari suma els
`transfer_out` d'avui (§13.9).
"""

from dataclasses import dataclass
from datetime import datetime


@dataclass
class PremiumUsage:
    """`eur_amount` en cèntims d'euro, sencer (també la part que passa el límit)."""

    id: str
    user_id: int
    eur_amount: int
    date: datetime

    def __post_init__(self) -> None:
        if self.eur_amount <= 0:
            raise ValueError("eur_amount ha de ser positiu")
        if self.date.tzinfo is None:
            raise ValueError("date ha de portar zona horària")
