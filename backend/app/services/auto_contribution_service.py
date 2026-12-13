"""Aportació automàtica: consultar, programar, fer les pendents (T21.2 · US-21, docs/api.md
§19.2, §19.3 i §19.6) i pausar, reprendre, editar i eliminar (T41.1 · US-41, §19.4 i §19.5).

Ordre de les validacions en programar (s'aturen al primer error, §19.3):
  1. Format del cos (`amount` i `day` enters estrictes, `frequency` de la llista i `day`
     dins del rang de la freqüència) → el router, VALIDATION_ERROR.
  2. La guardiola no existeix o és d'un altre usuari → aquí, POT_NOT_FOUND.
  3. `amount ≤ 0` → aquí, INVALID_AMOUNT.
  4. La guardiola ja en té una → aquí, AUTO_CONTRIBUTION_EXISTS.
En programar no es comprova el saldo ni es mou cap diner. Editar fa les mateixes
validacions i, al final, AUTO_CONTRIBUTION_NOT_FOUND si la guardiola no en té cap (§19.5).

No hi ha cap tasca de fons (decisió E): les aportacions que ja toquen es fan abans de
respondre qualsevol ruta protegida de l'usuari (`run_pending`, des de `current_user_id`).
Cada aportació feta dona XP com una de manual, dins del mateix màxim diari, però sense
avís: no hi ha cap acció a la pantalla on mostrar-los (US-23, §20.4, P138 i P141).
"""

from collections.abc import Callable
from dataclasses import replace
from datetime import datetime

from app.models import (
    AUTO_ACTIVE,
    AUTO_CONTRIBUTION_ENTRY_CONCEPT,
    AUTO_CONTRIBUTION_MOVEMENT_CONCEPT,
    AUTO_PAUSED,
    PAUSED_BY_USER,
    AutoContribution,
    now_madrid,
)
from app.repositories import (
    AccountRepository,
    AutoContributionRepository,
    MovementRepository,
    OutboxRepository,
    PotRepository,
    UserRepository,
    XpRepository,
)
from app.repositories.atomic import Atomic
from app.services.auto_schedule import first_date, is_pending, next_period, pause_for_goal, reaches_goal
from app.services.errors import (
    AUTO_CONTRIBUTION_EXISTS,
    AUTO_CONTRIBUTION_NOT_ALLOWED,
    AUTO_CONTRIBUTION_NOT_FOUND,
    INVALID_AMOUNT,
    POT_NOT_FOUND,
    ApiError,
)
from app.services.notifications import send_auto_contribution_failed
from app.services.pot_service import ContributionWrite, money_lock, visible_pot, write_contribution
from app.services.xp_service import apply, plan_contribution


def get_auto_contribution(
    user_id: int, pot_id: str, pots: PotRepository, autos: AutoContributionRepository
) -> AutoContribution | None:
    """L'aportació automàtica d'una guardiola de l'usuari, o `None` si no en té (§19.2).

    Una compartida no en pot tenir (P187): els seus membres sempre reben `None`.
    """
    pot = visible_pot(user_id, pot_id, pots)
    if pot is None:
        raise ApiError(POT_NOT_FOUND)
    if pot.shared:
        return None
    return autos.get(pot_id)


def schedule(
    user_id: int,
    pot_id: str,
    amount: int,
    frequency: str,
    day: int,
    pots: PotRepository,
    autos: AutoContributionRepository,
    now: datetime | None = None,
) -> AutoContribution:
    """Programa l'aportació automàtica d'una guardiola, activa i amb la primera data (§19.3)."""
    pot = visible_pot(user_id, pot_id, pots)
    if pot is None:
        raise ApiError(POT_NOT_FOUND)
    if pot.shared:
        raise ApiError(AUTO_CONTRIBUTION_NOT_ALLOWED)
    if amount <= 0:
        raise ApiError(INVALID_AMOUNT)
    if autos.get(pot_id) is not None:
        raise ApiError(AUTO_CONTRIBUTION_EXISTS)

    auto = AutoContribution(
        pot_id=pot_id,
        user_id=user_id,
        amount=amount,
        frequency=frequency,
        day=day,
        status=AUTO_ACTIVE,
        paused_reason=None,
        next_date=first_date(frequency, day, now or now_madrid()),
    )
    autos.add(auto)
    return auto


def pause(user_id: int, pot_id: str, pots: PotRepository, autos: AutoContributionRepository) -> AutoContribution:
    """Pausa l'aportació per l'usuari (§19.4, criteri 2). Si ja estava pausada, també per
    objectiu, no canvia res.

    Les que ja tocaven s'han fet abans, a `current_user_id`: pausar no salta cap dia passat.
    """
    auto = _scheduled(user_id, pot_id, pots, autos)
    if auto.status == AUTO_PAUSED:
        return auto
    paused = replace(auto, status=AUTO_PAUSED, paused_reason=PAUSED_BY_USER, next_date=None)
    autos.save(paused)
    return paused


def resume(
    user_id: int,
    pot_id: str,
    pots: PotRepository,
    autos: AutoContributionRepository,
    now: datetime | None = None,
) -> AutoContribution:
    """Reprèn l'aportació, també la pausada per objectiu (§19.4, criteri 3).

    La propera és el primer dia programat a partir de demà: els dies en pausa no es
    recuperen mai (criteri 2). Si ja era activa, no canvia res, ni tan sols la data.
    """
    auto = _scheduled(user_id, pot_id, pots, autos)
    if auto.status == AUTO_ACTIVE:
        return auto
    resumed = replace(
        auto,
        status=AUTO_ACTIVE,
        paused_reason=None,
        next_date=first_date(auto.frequency, auto.day, now or now_madrid()),
    )
    autos.save(resumed)
    return resumed


def edit(
    user_id: int,
    pot_id: str,
    amount: int,
    frequency: str,
    day: int,
    pots: PotRepository,
    autos: AutoContributionRepository,
    now: datetime | None = None,
) -> AutoContribution:
    """Canvia l'import, la freqüència i el dia (§19.5, criteri 4). No fa cap aportació.

    Activa: la propera es torna a calcular amb la regla del primer dia, encara que només
    canviï l'import. Pausada: continua pausada i amb el mateix motiu; editar no la reprèn.
    """
    if visible_pot(user_id, pot_id, pots) is None:
        raise ApiError(POT_NOT_FOUND)
    if amount <= 0:
        raise ApiError(INVALID_AMOUNT)
    auto = autos.get(pot_id)
    if auto is None:
        raise ApiError(AUTO_CONTRIBUTION_NOT_FOUND)

    active = auto.status == AUTO_ACTIVE
    edited = replace(
        auto,
        amount=amount,
        frequency=frequency,
        day=day,
        next_date=first_date(frequency, day, now or now_madrid()) if active else None,
    )
    autos.save(edited)
    return edited


def delete(user_id: int, pot_id: str, pots: PotRepository, autos: AutoContributionRepository) -> None:
    """Elimina l'aportació de la guardiola (§19.5, criteri 5).

    Les aportacions ja fetes no es toquen: els moviments, l'historial i els saldos es queden.
    Després se'n pot tornar a programar una de nova.
    """
    _scheduled(user_id, pot_id, pots, autos)
    autos.remove(pot_id)


def _scheduled(user_id: int, pot_id: str, pots: PotRepository, autos: AutoContributionRepository) -> AutoContribution:
    """L'aportació d'una guardiola de l'usuari. Primer es mira la guardiola i després
    l'aportació (§19.4): POT_NOT_FOUND i després AUTO_CONTRIBUTION_NOT_FOUND.

    Per a un membre d'una compartida la guardiola existeix (§23.6) però no en pot tenir cap.
    """
    if visible_pot(user_id, pot_id, pots) is None:
        raise ApiError(POT_NOT_FOUND)
    auto = autos.get(pot_id)
    if auto is None:
        raise ApiError(AUTO_CONTRIBUTION_NOT_FOUND)
    return auto


def run_pending(
    user_id: int,
    accounts: AccountRepository,
    pots: PotRepository,
    movements: MovementRepository,
    users: UserRepository,
    xp_entries: XpRepository,
    autos: AutoContributionRepository,
    outbox: OutboxRepository,
    atomic: Atomic,
    now: datetime | None = None,
) -> int:
    """Fa les aportacions pendents de l'usuari, de la data més antiga a la més nova (§19.6).

    Cadascuna, o cada salt per saldo insuficient, va en la seva operació atòmica junt amb
    l'avançament de la seva data: si una falla, les anteriors es queden fetes i la següent
    petició continua per la que ha fallat. Torna quantes n'ha tractat.
    """
    moment = now or now_madrid()
    done = 0
    while atomic.run(lambda: _run_next(user_id, moment, accounts, pots, movements, users, xp_entries, autos, outbox)):
        done += 1
    return done


def _run_next(
    user_id: int,
    moment: datetime,
    accounts: AccountRepository,
    pots: PotRepository,
    movements: MovementRepository,
    users: UserRepository,
    xp_entries: XpRepository,
    autos: AutoContributionRepository,
    outbox: OutboxRepository,
) -> bool:
    """Tracta la pendent més antiga, si n'hi ha cap. Primer ho llegeix tot i al final escriu.

    Es torna a llegir a cada pas: dues peticions alhora no fan mai la mateixa aportació,
    perquè la segona ja veu la data que ha deixat la primera.
    """
    with money_lock():
        pending = [auto for auto in autos.list_by_user(user_id) if is_pending(auto, moment)]
        if not pending:
            return False
        # Si dues coincideixen, primer la de la guardiola creada abans.
        order = {pot.id: index for index, pot in enumerate(pots.list_by_user(user_id))}
        auto = min(pending, key=lambda item: (item.next_date, order.get(item.pot_id, len(order))))
        pot = pots.get_by_user(user_id, auto.pot_id)
        account = accounts.get_by_user(user_id)
        user = users.get(user_id)
        if pot is None or account is None or user is None:
            raise LookupError(f"Falta la guardiola, el compte o l'usuari de l'aportació de {auto.pot_id}")

        date = auto.next_date
        enough = account.balance >= auto.amount
        goal = enough and reaches_goal(pot, pot.balance + auto.amount)
        # Els XP també es decideixen abans d'escriure (regla de Firestore). Una aportació
        # saltada no en dona: no s'ha fet.
        xp_plan = (
            plan_contribution(user_id, pot, pot.balance + auto.amount, date, users, xp_entries, automatic=True)
            if enough
            else None
        )
        write = ContributionWrite(
            user_id=user_id,
            account_id=account.id,
            previous_balance=account.balance,
            pot_id=pot.id,
            previous_pot_balance=pot.balance,
            amount=auto.amount,
            date=date,
            movement_concept=AUTO_CONTRIBUTION_MOVEMENT_CONCEPT.format(name=pot.name),
            entry_concept=AUTO_CONTRIBUTION_ENTRY_CONCEPT,
        )

        undo: list[Callable[[], None]] = []
        try:
            if enough:
                write_contribution(write, accounts, pots, movements, undo)
            if goal:
                pause_for_goal(auto, user, pot.name, moment, autos, outbox, undo)
            else:
                autos.save(replace(auto, next_date=next_period(auto.frequency, auto.day, date)))
                undo.append(lambda: autos.restore(auto))
                if not enough:
                    # No es torna a intentar: la data ja ha avançat.
                    send_auto_contribution_failed(user, pot.name, moment, outbox)
            if xp_plan is not None:
                apply(xp_plan, date, users, pots, xp_entries, undo)
        except Exception:
            for undo_write in reversed(undo):
                undo_write()
            raise
        return True
