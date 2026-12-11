"""Repositori dels canvis d'email o telèfon pendents (T36.2, docs/api.md §22.3, §22.4 i §22.10).

Llegeix i escriu les dades en memòria del SeedData. Si un codi és correcte,
caducat o bloquejat ho decideix el servei.
"""

from datetime import datetime

from app.data.seed import SeedData
from app.models import IdentifierChangeCode


class IdentifierChangeCodeRepository:
    """Canvi pendent de cada usuari (T36.2). Com a màxim un per usuari."""

    def __init__(self, seed: SeedData) -> None:
        self._seed = seed

    def replace(
        self, user_id: int, new_identifier: str, new_identifier_type: str, code: str, now: datetime
    ) -> IdentifierChangeCode:
        """Desa el canvi pendent amb un codi nou. L'anterior, si n'hi havia, deixa de servir."""
        change = IdentifierChangeCode(
            user_id=user_id,
            new_identifier=new_identifier,
            new_identifier_type=new_identifier_type,
            code=code,
            created_at=now,
        )
        self._seed.identifier_change_codes[user_id] = change
        return change

    def get(self, user_id: int) -> IdentifierChangeCode | None:
        """Canvi pendent de l'usuari, o None si no en té."""
        return self._seed.identifier_change_codes.get(user_id)

    def record_failure(self, user_id: int) -> int:
        """Suma un intent fallit al codi pendent i retorna el total."""
        change = self._seed.identifier_change_codes[user_id]
        change.failed_attempts += 1
        return change.failed_attempts

    def delete(self, user_id: int) -> None:
        """Esborra el canvi pendent (fet servir o que ja no val). Si no n'hi ha, no fa res."""
        self._seed.identifier_change_codes.pop(user_id, None)
