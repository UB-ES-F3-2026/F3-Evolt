"""El que ha aportat cada membre d'una guardiola compartida (T32.2 · US-32, docs/api.md §23.12).

Un sol lloc per a aquestes regles (skill `middle-services`): les fan servir la retirada,
l'abandonament, les respostes amb la llista «Aportacions» i el `totalSaved` d'Inici.

- `contributed` no es desa: és la suma amb signe de les entrades d'aquell usuari a
  l'historial de la guardiola. Les entrades sense `user_id` (les d'abans i les del seed)
  són de qui va crear la guardiola.
- Com que abandonar escriu una retirada de tot el que s'havia aportat, les entrades de qui
  ha abandonat sumen 0, i la suma dels `contributed` dels membres és sempre el saldo.
"""

from collections.abc import Iterable

from app.models import MEMBER_ACTIVE, TYPE_INCOME, Pot, PotMember, PotMovement
from app.services.errors import WITHDRAWAL_OVER_CONTRIBUTION, ApiError


def entry_owner(entry: PotMovement, pot: Pot) -> int:
    """Qui ha fet l'entrada: el seu `user_id` o, si no en té, qui va crear la guardiola."""
    return entry.user_id if entry.user_id is not None else pot.user_id


def contributed_by(entries: Iterable[PotMovement], pot: Pot, user_id: int) -> int:
    """El que hi ha aportat `user_id`: les seves aportacions menys les seves retirades."""
    return sum(
        entry.amount if entry.type == TYPE_INCOME else -entry.amount
        for entry in entries
        if entry_owner(entry, pot) == user_id
    )


def saved_by(pot: Pot, entries: Iterable[PotMovement], user_id: int) -> int:
    """El que compta al `totalSaved` d'Inici (P184): tota la guardiola si és normal, i només
    el que hi ha aportat l'usuari si és compartida."""
    return contributed_by(entries, pot, user_id) if pot.shared else pot.balance


def check_withdrawal_limit(amount: int, contributed: int) -> None:
    """En una compartida només es pot retirar el que s'hi ha aportat (criteri 6, P182)."""
    if amount > contributed:
        raise ApiError(WITHDRAWAL_OVER_CONTRIBUTION, details={"contributed": contributed})


def ordered_members(members: Iterable[PotMember], creator_id: int) -> list[PotMember]:
    """L'ordre de «Aportacions» (§23.2): qui l'ha creada, els membres en l'ordre en què han
    acceptat i els pendents en l'ordre en què se'ls ha convidat.

    Acceptar dona un `seq` nou, així que tant els membres com els pendents van per `seq`.
    """
    return sorted(
        members,
        key=lambda member: (member.user_id != creator_id, member.status != MEMBER_ACTIVE, member.seq),
    )
