"""Repositori de guardioles (T07.4).

Llegeix i escriu les dades en memòria del SeedData. No decideix regles de
negoci: això és feina dels serveis.
"""

import threading
from dataclasses import replace
from datetime import datetime

from app.data.seed import SeedData, pot_id, pot_movement_id
from app.models import MEMBER_ACTIVE, MEMBER_PENDING, Pot, PotMember, PotMovement

# Les rutes síncrones de FastAPI corren en un pool de fils: sense aquest pany, dues
# creacions alhora podrien llegir el mateix comptador i donar el mateix id a dues
# guardioles. Amb Firestore (#106) el comptador anirà dins d'una transacció.
_ADD_LOCK = threading.Lock()


class PotRepository:
    """Guardioles (T07.4)."""

    def __init__(self, seed: SeedData) -> None:
        self._seed = seed

    def list_by_user(self, user_id: int) -> list[Pot]:
        """Guardioles que ha creat un usuari, en l'ordre del seed (T07.4).

        Usuaris sense guardioles → []. Retorna objectes vius: els canvis de
        saldo s'han de fer a través dels mètodes del repositori.
        Les compartides on només és membre no hi són: les dona `list_for_user`.
        """
        return [pot for pot in self._seed.pots if pot.user_id == user_id]

    def list_for_user(self, user_id: int) -> list[Pot]:
        """Les que ha creat i les compartides on és membre (`member`), en ordre de creació (§23.4).

        Les guardioles on només està convidat no hi surten.
        """
        joined = {
            member.pot_id
            for member in self._seed.pot_members
            if member.user_id == user_id and member.status == MEMBER_ACTIVE
        }
        return [pot for pot in self._seed.pots if pot.user_id == user_id or pot.id in joined]

    def add(
        self,
        *,
        user_id: int,
        name: str,
        balance: int,
        target: int | None,
        color: str,
        shared: bool = False,
    ) -> Pot:
        """Crea i desa una guardiola amb un id nou, i la retorna (T17.2).

        Les noves van al final, així `list_by_user` les dona en ordre de creació
        (§9.2). Tot o res: si la construcció del Pot falla (__post_init__), no es
        desa res i el comptador no avança.
        """
        with _ADD_LOCK:
            number = self._seed.next_pot_number
            pot = Pot(
                id=pot_id(number),
                user_id=user_id,
                name=name,
                balance=balance,
                target=target,
                color=color,
                shared=shared,
            )
            self._seed.next_pot_number = number + 1
            self._seed.pots.append(pot)
        return pot

    def remove(self, pot: Pot) -> None:
        """Treu una guardiola acabada de crear, per desfer una creació que ha fallat (T23.2 i T32.2).

        Si és l'última que s'ha creat, el comptador torna enrere i no queda cap forat.
        """
        self._seed.pots.remove(pot)
        if pot.id == pot_id(self._seed.next_pot_number - 1):
            self._seed.next_pot_number -= 1

    def get(self, pot_id: str) -> Pot | None:
        """Guardiola amb aquest id, sigui de qui sigui, o None (T32.2).

        Qui la pot veure ho decideix el servei (§23.6): qui l'ha creada i els membres.
        """
        return next((pot for pot in self._seed.pots if pot.id == pot_id), None)

    def get_by_user(self, user_id: int, pot_id: str) -> Pot | None:
        """Guardiola amb aquest id si és de l'usuari, o None (T18.1).

        Dona None tant si no existeix com si és d'un altre usuari: el contracte no
        distingeix els dos casos (§9.4). Retorna l'objecte viu del seed.
        """
        return next(
            (pot for pot in self._seed.pots if pot.id == pot_id and pot.user_id == user_id),
            None,
        )

    def set_balance(self, pot_id: str, balance_cents: int) -> None:
        """Assigna el saldo d'una guardiola (T18.1).

        És un SET i no un delta, com `AccountRepository.set_balance`: l'aritmètica
        la decideix el servei. Invariant: el saldo és la suma de l'historial, i qui
        canvia el saldo manté aquesta coherència. Un id desconegut és error de
        programació (KeyError).
        """
        if not isinstance(balance_cents, int) or isinstance(balance_cents, bool):
            raise TypeError("balance_cents ha de ser un enter en cèntims")
        if balance_cents < 0:
            raise ValueError("una guardiola no pot tenir saldo negatiu")
        for pot in self._seed.pots:
            if pot.id == pot_id:
                pot.balance = balance_cents
                return
        raise KeyError(pot_id)

    def set_goal_xp_awarded(self, pot_id: str, awarded: bool) -> None:
        """Marca (o desmarca, per desfer) que la guardiola ja ha donat els XP de l'objectiu (§20.4).

        Un id desconegut és un error de programació (KeyError).
        """
        for pot in self._seed.pots:
            if pot.id == pot_id:
                pot.goal_xp_awarded = awarded
                return
        raise KeyError(pot_id)

    def list_movements(self, pot_id: str) -> list[PotMovement]:
        """Historial d'una guardiola, de la més recent a la més antiga (T18.1, §9.5).

        Si dues entrades tenen la mateixa data, va primer la creada més tard (P4).
        """
        entries = [entry for entry in self._seed.pot_movements if entry.pot_id == pot_id]
        return sorted(entries, key=PotMovement.sort_key, reverse=True)

    def add_movement(
        self,
        *,
        pot_id: str,
        amount: int,
        concept: str,
        date: datetime,
        type: str,
        user_id: int | None = None,
    ) -> PotMovement:
        """Crea i desa una entrada de l'historial, i la retorna (T18.1).

        `user_id` és qui aporta o retira (§23.12). No toca el saldo de la guardiola: el
        manté el servei. Tot o res: si la construcció falla (__post_init__), no es desa
        res i el comptador no avança.
        """
        number = self._seed.next_pot_movement_number
        entry = PotMovement(
            id=pot_movement_id(number),
            pot_id=pot_id,
            amount=amount,
            concept=concept,
            date=date,
            type=type,
            seq=number,
            user_id=user_id,
        )
        self._seed.next_pot_movement_number = number + 1
        self._seed.pot_movements.append(entry)
        return entry

    def remove_movement(self, entry: PotMovement) -> None:
        """Treu una entrada acabada de crear, per desfer una aportació que ha fallat (T18.1).

        Si és l'última que s'ha creat, el comptador torna enrere i no queda cap forat.
        """
        self._seed.pot_movements.remove(entry)
        if entry.seq == self._seed.next_pot_movement_number - 1:
            self._seed.next_pot_movement_number = entry.seq

    # --- Membres de les guardioles compartides (T32.2, §23.12) ---------------------------

    def list_members(self, pot_id: str) -> list[PotMember]:
        """Membres i convidats pendents d'una guardiola. L'ordre de la llista el decideix el servei."""
        return [member for member in self._seed.pot_members if member.pot_id == pot_id]

    def get_member(self, pot_id: str, user_id: int) -> PotMember | None:
        return next(
            (m for m in self._seed.pot_members if m.pot_id == pot_id and m.user_id == user_id),
            None,
        )

    def list_invitations(self, user_id: int) -> list[PotMember]:
        """Les files pendents d'un usuari: les invitacions que encara no ha respost (§23.4)."""
        return [m for m in self._seed.pot_members if m.user_id == user_id and m.status == MEMBER_PENDING]

    def add_member(
        self,
        *,
        pot_id: str,
        user_id: int,
        status: str,
        invited_at: datetime,
        joined_at: datetime | None,
    ) -> PotMember:
        """Desa un membre o un convidat nou amb el `seq` següent."""
        member = PotMember(
            pot_id=pot_id,
            user_id=user_id,
            status=status,
            invited_at=invited_at,
            joined_at=joined_at,
            seq=self._seed.next_pot_member_seq,
        )
        self._seed.next_pot_member_seq += 1
        self._seed.pot_members.append(member)
        return member

    def accept_member(self, member: PotMember, joined_at: datetime) -> PotMember:
        """Passa un convidat a membre, amb un `seq` nou: va després dels que ja han acceptat (§23.2)."""
        accepted = replace(member, status=MEMBER_ACTIVE, joined_at=joined_at, seq=self._seed.next_pot_member_seq)
        self._seed.next_pot_member_seq += 1
        self._put_member(accepted)
        return accepted

    def remove_member(self, member: PotMember) -> None:
        """Esborra la fila: en rebutjar la invitació o en abandonar la guardiola (§23.12)."""
        self._seed.pot_members = [m for m in self._seed.pot_members if not _same_member(m, member)]

    def discard_member(self, member: PotMember) -> None:
        """Desfà un `add_member`, si l'operació falla després."""
        self.remove_member(member)

    def restore_member(self, member: PotMember) -> None:
        """Desfà un `accept_member` o un `remove_member`: torna la fila tal com era."""
        self._put_member(member)

    def _put_member(self, member: PotMember) -> None:
        self.remove_member(member)
        self._seed.pot_members.append(member)


def _same_member(one: PotMember, other: PotMember) -> bool:
    return one.pot_id == other.pot_id and one.user_id == other.user_id
