"""Repositori del límit mensual del client premium (T29.1, docs/api.md §21.7).

Desa l'import en euros de cada canvi (i, amb la T42.1, de cada pagament des dels
euros) i en suma els d'un mes. No decideix regles de negoci: la comissió és de
`app.models.currency`.
"""

import threading
from datetime import datetime

from app.data.seed import SeedData, premium_usage_id
from app.models import PremiumUsage

# Com als altres repositoris de memòria: dues peticions alhora no reben el mateix id.
_ADD_LOCK = threading.Lock()


class PremiumUsageRepository:
    def __init__(self, seed: SeedData) -> None:
        self._seed = seed

    def total_since(self, user_id: int, since: datetime) -> int:
        """Suma dels imports en euros de l'usuari des de `since` (inclòs). Sense cap → 0."""
        return sum(
            usage.eur_amount for usage in self._seed.premium_usage if usage.user_id == user_id and usage.date >= since
        )

    def add(self, *, user_id: int, eur_amount: int, date: datetime) -> PremiumUsage:
        """Desa l'import d'una operació. Tot o res: si el model no és vàlid, no es desa res."""
        with _ADD_LOCK:
            number = self._seed.next_premium_usage_number
            usage = PremiumUsage(id=premium_usage_id(number), user_id=user_id, eur_amount=eur_amount, date=date)
            self._seed.next_premium_usage_number = number + 1
            self._seed.premium_usage.append(usage)
        return usage

    def remove(self, usage: PremiumUsage) -> None:
        """Desfà un `add` (quan falla una escriptura posterior de la mateixa operació)."""
        self._seed.premium_usage = [entry for entry in self._seed.premium_usage if entry.id != usage.id]
