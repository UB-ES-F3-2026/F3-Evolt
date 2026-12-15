"""Repositori de les aportacions automàtiques (T21.2 i T41.1, docs/api.md §19.11).

Llegeix i escriu les dades en memòria del SeedData. No decideix regles de negoci.
"""

from app.data.seed import SeedData
from app.models import AutoContribution


class AutoContributionRepository:
    """Una aportació automàtica per guardiola: la clau és `pot_id`."""

    def __init__(self, seed: SeedData) -> None:
        self._seed = seed

    def get(self, pot_id: str) -> AutoContribution | None:
        return next((auto for auto in self._seed.auto_contributions if auto.pot_id == pot_id), None)

    def list_by_user(self, user_id: int) -> list[AutoContribution]:
        return [auto for auto in self._seed.auto_contributions if auto.user_id == user_id]

    def add(self, auto: AutoContribution) -> None:
        """Desa una aportació nova. Que la guardiola no en tingui cap ho comprova el servei."""
        if self.get(auto.pot_id) is not None:
            raise ValueError(f"{auto.pot_id} ja té una aportació automàtica")
        self._seed.auto_contributions.append(auto)

    def save(self, auto: AutoContribution) -> None:
        """Substitueix l'aportació de la seva guardiola (estat i propera data)."""
        self._seed.auto_contributions = [
            auto if current.pot_id == auto.pot_id else current for current in self._seed.auto_contributions
        ]

    def restore(self, auto: AutoContribution) -> None:
        """Desfà un `save`: torna l'aportació tal com era."""
        self.save(auto)

    def remove(self, pot_id: str) -> None:
        """Esborra l'aportació de la guardiola. Les aportacions ja fetes no són aquí (§19.5)."""
        self._seed.auto_contributions = [auto for auto in self._seed.auto_contributions if auto.pot_id != pot_id]
