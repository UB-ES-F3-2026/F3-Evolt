"""Repositori de l'historial d'XP (T23.2, docs/api.md §20.13).

Llegeix i escriu les dades en memòria del SeedData. No decideix quan es guanyen
o es perden XP: això és feina de `services/xp_service.py`.
"""

from datetime import datetime

from app.data.seed import SeedData, xp_entry_id
from app.models import XpEntry


class XpRepository:
    """Entrades de l'historial d'XP de tots els usuaris."""

    def __init__(self, seed: SeedData) -> None:
        self._seed = seed

    def list_by_user(self, user_id: int) -> list[XpEntry]:
        """Entrades d'un usuari, de la més recent a la més antiga.

        Si dues entrades tenen la mateixa data, va primer la creada més tard (P4).
        """
        entries = [entry for entry in self._seed.xp_entries if entry.user_id == user_id]
        return sorted(entries, key=XpEntry.sort_key, reverse=True)

    def add(
        self,
        *,
        user_id: int,
        amount: int,
        type: str,
        reason: str,
        concept: str,
        date: datetime,
        pot_id: str | None = None,
    ) -> XpEntry:
        """Crea i desa una entrada amb un id nou, i la retorna.

        No toca el total de l'usuari: el manté el servei. Tot o res: si la construcció
        falla (__post_init__), no es desa res i el comptador no avança.
        """
        number = self._seed.next_xp_number
        entry = XpEntry(
            id=xp_entry_id(number),
            user_id=user_id,
            amount=amount,
            type=type,
            reason=reason,
            concept=concept,
            date=date,
            seq=number,
            pot_id=pot_id,
        )
        self._seed.next_xp_number = number + 1
        self._seed.xp_entries.append(entry)
        return entry

    def remove(self, entry: XpEntry) -> None:
        """Treu una entrada acabada de crear, per desfer una acció que ha fallat.

        Si és l'última que s'ha creat, el comptador torna enrere i no queda cap forat.
        """
        self._seed.xp_entries.remove(entry)
        if entry.seq == self._seed.next_xp_number - 1:
            self._seed.next_xp_number = entry.seq

    def set_reversed(self, entry_id: str, reversed_: bool) -> None:
        """Marca (o desmarca, per desfer) una aportació com a restada per una retirada (P140).

        Un id desconegut és un error de programació (KeyError).
        """
        for entry in self._seed.xp_entries:
            if entry.id == entry_id:
                entry.reversed = reversed_
                return
        raise KeyError(entry_id)

    def set_notified(self, entry_id: str, notified: bool) -> None:
        """Marca (o desmarca, per desfer) una entrada `budget_month` com a avisada (T24.1, P141)."""
        for entry in self._seed.xp_entries:
            if entry.id == entry_id:
                entry.notified = notified
                return
        raise KeyError(entry_id)

    def set_level_up(self, entry_id: str, level_up: bool) -> None:
        """Marca una entrada `budget_month` que, en donar-la, va fer pujar de nivell (T35.1, §20.13)."""
        for entry in self._seed.xp_entries:
            if entry.id == entry_id:
                entry.level_up = level_up
                return
        raise KeyError(entry_id)
