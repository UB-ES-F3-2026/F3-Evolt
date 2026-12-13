"""Repositori dels pressupostos, dels seus avisos i dels mesos que ja han donat XP (T35.1, docs/api.md §18.12).

Llegeix i escriu les dades en memòria del SeedData. No decideix quin import val
cada mes ni quan s'envia un avís: això és feina de `services/budget_service.py`.
"""

from app.data.seed import SeedData


class BudgetRepository:
    """Pressupostos de cada usuari i categoria, i els avisos ja enviats de cada mes."""

    def __init__(self, seed: SeedData) -> None:
        self._seed = seed

    def list_amounts(self, user_id: int) -> dict[str, dict[str, int | None]]:
        """Les entrades per mes de cada categoria que l'usuari ha tocat mai, per categoria."""
        return {
            category: dict(amounts)
            for (owner, category), amounts in self._seed.budgets.items()
            if owner == user_id
        }

    def get_amounts(self, user_id: int, category: str) -> dict[str, int | None]:
        """Les entrades per mes d'una categoria, p. ex. `{"2026-11": 3000}`; `{}` si no n'hi ha cap."""
        return dict(self._seed.budgets.get((user_id, category), {}))

    def set_amounts(self, user_id: int, category: str, amounts: dict[str, int | None]) -> None:
        """Substitueix totes les entrades per mes d'una categoria (`None`: aquell mes es va treure)."""
        self._seed.budgets[(user_id, category)] = dict(amounts)

    def notices_sent(self, user_id: int, month: str, category: str) -> frozenset[str]:
        """Els tipus d'avís (`budget_warning`, `budget_exceeded`) ja enviats aquell mes (§18.8)."""
        return self._seed.budget_notices.get((user_id, month, category), frozenset())

    def set_notices_sent(self, user_id: int, month: str, category: str, types: frozenset[str]) -> None:
        """Substitueix els tipus enviats aquell mes. Amb els d'abans, desfà un canvi."""
        self._seed.budget_notices[(user_id, month, category)] = types

    def xp_checked_months(self, user_id: int) -> frozenset[str]:
        """Els mesos acabats que ja s'han mirat per a l'XP del mes complert (§18.9)."""
        return frozenset(month for owner, month in self._seed.budget_xp_months if owner == user_id)

    def set_xp_checked(self, user_id: int, month: str, checked: bool) -> None:
        """Marca un mes com a mirat; amb `False`, desfà la marca d'una operació que ha fallat."""
        if checked:
            self._seed.budget_xp_months.add((user_id, month))
        else:
            self._seed.budget_xp_months.discard((user_id, month))
