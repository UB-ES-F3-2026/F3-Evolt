"""Guardioles: llistar, crear, aportar, retirar i historial (US-17 a US-19, docs/api.md §9 i §11).

Ordre de les validacions en crear (s'aturen al primer error):
  1. Format del cos (`name` string, `target` enter estricte o null, `color` de la
     llista tancada) → el router, VALIDATION_ERROR.
  2. Nom buit o només amb espais → aquí, INVALID_POT_NAME.
  3. `target ≤ 0` → aquí, INVALID_TARGET.
Tot o res: primer es valida tot i només al final s'escriu.

Ordre de les validacions en aportar (T18.1, §9.4):
  1. Format del cos (`amount` enter estricte) → el router, VALIDATION_ERROR.
  2. La guardiola no existeix o és d'un altre usuari → aquí, POT_NOT_FOUND.
  3. `amount ≤ 0` → aquí, INVALID_AMOUNT.
  4. `amount` més gran que el saldo del compte → aquí, INSUFFICIENT_BALANCE.
Una aportació fa quatre escriptures: o es fan totes, o no en queda cap.

Ordre de les validacions en retirar (T19.2, §11.2):
  1. Format del cos (`amount` enter estricte) → el router, VALIDATION_ERROR.
  2. La guardiola no existeix o és d'un altre usuari → aquí, POT_NOT_FOUND.
  3. `amount ≤ 0` → aquí, INVALID_AMOUNT.
  4. `amount` més gran que el saldo de la guardiola → aquí, INSUFFICIENT_POT_BALANCE.
Una retirada també fa quatre escriptures, i també tot o res.

XP (T23.2, §20.4): crear la primera guardiola, aportar i retirar també canvien els
XP de l'usuari, a la mateixa operació. Les regles són a `xp_service`: aquí es
decideixen amb les lectures, abans d'escriure res, i s'escriuen al final.
"""

import threading
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import datetime

from app.models import (
    AUTO_ACTIVE,
    DEFAULT_POT_COLOR,
    KIND_OTHER,
    POT_CONTRIBUTION_CONCEPT,
    POT_WITHDRAWAL_CONCEPT,
    SAVINGS_ICON,
    TYPE_EXPENSE,
    TYPE_INCOME,
    Movement,
    Pot,
    PotMovement,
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
from app.services.auto_schedule import pause_for_goal, reaches_goal
from app.services.errors import (
    INSUFFICIENT_BALANCE,
    INSUFFICIENT_POT_BALANCE,
    INVALID_AMOUNT,
    INVALID_POT_NAME,
    INVALID_TARGET,
    POT_NOT_FOUND,
    ApiError,
)
from app.services.xp_service import XpResult, apply, plan_contribution, plan_first_pot, plan_withdrawal

# Les rutes síncrones de FastAPI corren en un pool de fils: sense aquest pany, dues
# aportacions o retirades alhora podrien llegir el mateix saldo, deixar-lo negatiu o
# perdre'n una. És el mateix pany per a totes dues: una aportació i una retirada de la
# mateixa guardiola també s'han d'aplicar una darrere l'altra (§11.2). Protegeix
# «validar + escriure» mentre les dades siguin en memòria; amb Firestore (#106) ho fa
# una transacció.
_POT_MONEY_LOCK = threading.Lock()


@dataclass(frozen=True)
class PotCreationResult:
    """Resultat de crear una guardiola: la guardiola i els XP (§20.8)."""

    pot: Pot
    xp: XpResult


@dataclass(frozen=True)
class ContributionResult:
    """Resultat de l'aportació. La forma JSON la decideix el router."""

    balance: int
    pot: Pot
    movement: Movement
    xp: XpResult


@dataclass(frozen=True)
class ContributionWrite:
    """Una aportació a punt d'escriure, amb els saldos d'abans de començar.

    La fan servir l'aportació manual (§9.4) i l'automàtica (§19.6), que només canvien el
    concepte i la data.
    """

    user_id: int
    account_id: int
    previous_balance: int
    pot_id: str
    previous_pot_balance: int
    amount: int
    date: datetime
    movement_concept: str
    entry_concept: str


@dataclass(frozen=True)
class WithdrawalResult:
    """Resultat de la retirada, amb la mateixa forma que l'aportació (§11.2)."""

    balance: int
    pot: Pot
    movement: Movement
    xp: XpResult


def list_pots(user_id: int, pots: PotRepository) -> list[Pot]:
    """Guardioles de l'usuari, de la més antiga a la més nova (§9.2).

    Un usuari sense guardioles rep `[]`: és l'estat buit de US-17 (criteri 2).
    """
    return pots.list_by_user(user_id)


def create_pot(
    user_id: int,
    name: str,
    target: int | None,
    color: str | None,
    pots: PotRepository,
    users: UserRepository,
    xp_entries: XpRepository,
    now: datetime | None = None,
) -> PotCreationResult:
    """Crea una guardiola de l'usuari amb saldo 0 (§9.3), i +50 XP si és la primera (§20.4).

    El nom es desa sense els espais del principi i del final, i es pot repetir.
    Sense `target` la guardiola no té objectiu; sense `color`, és `purple`.
    """
    clean_name = name.strip()
    if not clean_name:
        raise ApiError(INVALID_POT_NAME)
    if target is not None and target <= 0:
        raise ApiError(INVALID_TARGET)

    xp_plan = plan_first_pot(user_id, bool(pots.list_by_user(user_id)), users)
    date = now or now_madrid()

    undo: list[Callable[[], None]] = []
    try:
        pot = pots.add(
            user_id=user_id,
            name=clean_name,
            balance=0,
            target=target,
            color=color or DEFAULT_POT_COLOR,
        )
        undo.append(lambda: pots.remove(pot))
        xp = apply(xp_plan, date, users, pots, xp_entries, undo, pot_id=pot.id)
    except Exception:
        for undo_write in reversed(undo):
            undo_write()
        raise
    return PotCreationResult(pot=pot, xp=xp)


def contribute(
    user_id: int,
    pot_id: str,
    amount: int,
    accounts: AccountRepository,
    pots: PotRepository,
    movements: MovementRepository,
    users: UserRepository,
    xp_entries: XpRepository,
    autos: AutoContributionRepository,
    outbox: OutboxRepository,
    now: datetime | None = None,
) -> ContributionResult:
    """Passa `amount` cèntims del compte principal a una guardiola (§9.4).

    Dona +10 XP fins al màxim diari, i +100 si arriba a l'objectiu (§20.4). Si arriba a
    l'objectiu i la guardiola té una aportació automàtica activa, aquesta es pausa, dins
    de la mateixa operació (§19.7). `now` permet fixar el moment als tests.
    """
    with _POT_MONEY_LOCK:
        pot = pots.get_by_user(user_id, pot_id)
        if pot is None:
            raise ApiError(POT_NOT_FOUND)
        if amount <= 0:
            raise ApiError(INVALID_AMOUNT)

        account = accounts.get_by_user(user_id)
        if account is None:
            # `current_user_id` ja rebutja els usuaris inexistents amb un 422: arribar
            # aquí és un error de programació i ha d'acabar en INTERNAL_ERROR.
            raise LookupError(f"L'usuari {user_id} no té compte principal")
        if amount > account.balance:
            raise ApiError(INSUFFICIENT_BALANCE)

        previous_balance = account.balance
        previous_pot_balance = pot.balance
        date = now or now_madrid()
        # Es decideix abans d'escriure: en memòria, `pot` és l'objecte viu. Els XP també,
        # abans de la primera escriptura (regla de Firestore).
        auto = autos.get(pot.id)
        pause = auto is not None and auto.status == AUTO_ACTIVE and reaches_goal(pot, previous_pot_balance + amount)
        user = users.get(user_id) if pause else None
        xp_plan = plan_contribution(user_id, pot, previous_pot_balance + amount, date, users, xp_entries)
        write = ContributionWrite(
            user_id=user_id,
            account_id=account.id,
            previous_balance=previous_balance,
            pot_id=pot.id,
            previous_pot_balance=previous_pot_balance,
            amount=amount,
            date=date,
            movement_concept=f"{POT_CONTRIBUTION_CONCEPT} a {pot.name}",
            entry_concept=POT_CONTRIBUTION_CONCEPT,
        )

        # Cada escriptura feta deixa aquí com es desfà. Si una falla, es desfan les
        # anteriors, de l'última a la primera, abans de deixar sortir l'error.
        undo: list[Callable[[], None]] = []
        try:
            movement = write_contribution(write, accounts, pots, movements, undo)
            if pause and auto is not None and user is not None:
                pause_for_goal(auto, user, pot.name, date, autos, outbox, undo)
            xp = apply(xp_plan, date, users, pots, xp_entries, undo)
        except Exception:
            for undo_write in reversed(undo):
                undo_write()
            raise

        # Una còpia amb el saldo nou: la resposta ha de dir el saldo d'aquesta
        # aportació, encara que tot seguit n'arribi una altra a la mateixa guardiola.
        # No es llegeix de `pot`: amb Firestore (TR01.1) és una lectura d'abans.
        return ContributionResult(
            balance=previous_balance - amount,
            pot=replace(pot, balance=previous_pot_balance + amount),
            movement=movement,
            xp=xp,
        )


def write_contribution(
    write: ContributionWrite,
    accounts: AccountRepository,
    pots: PotRepository,
    movements: MovementRepository,
    undo: list[Callable[[], None]],
) -> Movement:
    """Les quatre escriptures d'una aportació (§9.4): el moviment, l'entrada de l'historial i
    els dos saldos.

    Cada escriptura deixa a `undo` com es desfà: qui crida les desfà totes si després en
    falla una, també una de les seves. Qui crida té el pany i ja ho ha validat tot.
    """
    movement = movements.add(
        account_id=write.account_id,
        amount=write.amount,
        concept=write.movement_concept,
        date=write.date,
        type=TYPE_EXPENSE,
        icon=SAVINGS_ICON,
        kind=KIND_OTHER,
    )
    undo.append(lambda: movements.remove(movement))
    entry = pots.add_movement(
        pot_id=write.pot_id,
        amount=write.amount,
        concept=write.entry_concept,
        date=write.date,
        type=TYPE_INCOME,
    )
    undo.append(lambda: pots.remove_movement(entry))
    accounts.set_balance(write.user_id, write.previous_balance - write.amount)
    undo.append(lambda: accounts.set_balance(write.user_id, write.previous_balance))
    pots.set_balance(write.pot_id, write.previous_pot_balance + write.amount)
    undo.append(lambda: pots.set_balance(write.pot_id, write.previous_pot_balance))
    return movement


def money_lock() -> threading.Lock:
    """El pany de les operacions que mouen diners d'una guardiola, per a l'aportació
    automàtica (§19.11): s'aplica una darrere l'altra amb les manuals i les retirades."""
    return _POT_MONEY_LOCK


def withdraw(
    user_id: int,
    pot_id: str,
    amount: int,
    accounts: AccountRepository,
    pots: PotRepository,
    movements: MovementRepository,
    users: UserRepository,
    xp_entries: XpRepository,
    now: datetime | None = None,
) -> WithdrawalResult:
    """Passa `amount` cèntims d'una guardiola al compte principal (§11.2).

    És l'aportació al revés. Es pot retirar tot el saldo: la guardiola queda a 0.
    Resta els XP de l'última aportació a la guardiola si fa menys de 7 dies (§20.4).
    `now` permet fixar el moment als tests.
    """
    with _POT_MONEY_LOCK:
        pot = pots.get_by_user(user_id, pot_id)
        if pot is None:
            raise ApiError(POT_NOT_FOUND)
        if amount <= 0:
            raise ApiError(INVALID_AMOUNT)
        if amount > pot.balance:
            raise ApiError(INSUFFICIENT_POT_BALANCE)

        account = accounts.get_by_user(user_id)
        if account is None:
            # Com a l'aportació: arribar aquí és un error de programació (INTERNAL_ERROR).
            raise LookupError(f"L'usuari {user_id} no té compte principal")

        previous_balance = account.balance
        previous_pot_balance = pot.balance
        date = now or now_madrid()
        xp_plan = plan_withdrawal(user_id, pot, date, users, xp_entries)

        # Com a l'aportació: si una escriptura falla, es desfan les anteriors.
        undo: list[Callable[[], None]] = []
        try:
            movement = movements.add(
                account_id=account.id,
                amount=amount,
                concept=f"{POT_WITHDRAWAL_CONCEPT} de {pot.name}",
                date=date,
                type=TYPE_INCOME,
                icon=SAVINGS_ICON,
                # Un ingrés que no és una recàrrega: no compta per al límit diari (§11.2).
                kind=KIND_OTHER,
            )
            undo.append(lambda: movements.remove(movement))
            entry = pots.add_movement(
                pot_id=pot.id,
                amount=amount,
                concept=POT_WITHDRAWAL_CONCEPT,
                date=date,
                # Des del punt de vista de la guardiola en surten diners (§11.3).
                type=TYPE_EXPENSE,
            )
            undo.append(lambda: pots.remove_movement(entry))
            accounts.set_balance(user_id, previous_balance + amount)
            undo.append(lambda: accounts.set_balance(user_id, previous_balance))
            pots.set_balance(pot.id, previous_pot_balance - amount)
            undo.append(lambda: pots.set_balance(pot.id, previous_pot_balance))
            xp = apply(xp_plan, date, users, pots, xp_entries, undo)
        except Exception:
            for undo_write in reversed(undo):
                undo_write()
            raise

        return WithdrawalResult(
            balance=previous_balance + amount,
            pot=replace(pot, balance=previous_pot_balance - amount),
            movement=movement,
            xp=xp,
        )


def list_pot_movements(user_id: int, pot_id: str, pots: PotRepository) -> list[PotMovement]:
    """Historial d'una guardiola de l'usuari, del més recent al més antic (§9.5)."""
    if pots.get_by_user(user_id, pot_id) is None:
        raise ApiError(POT_NOT_FOUND)
    return pots.list_movements(pot_id)
