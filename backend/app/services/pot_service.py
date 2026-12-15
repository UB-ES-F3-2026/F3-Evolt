"""Guardioles: llistar, crear, aportar, retirar i historial (US-17 a US-19, docs/api.md §9 i §11),
i les compartides: convidar, acceptar, rebutjar i abandonar (US-32, §23).

Ordre de les validacions en crear (s'aturen al primer error, §9.3 i §23.3):
  1. Format del cos (`name` string, `target` enter estricte o null, `color` de la
     llista tancada, `shared` booleà, `inviteeIds` llista de strings i cap convidat
     sense `shared`) → el router, VALIDATION_ERROR.
  2. Nom buit o només amb espais → aquí, INVALID_POT_NAME.
  3. `target ≤ 0` → aquí, INVALID_TARGET.
  4. Compartida amb més de 4 convidats → aquí, TOO_MANY_MEMBERS.
  5. Compartida sense convidats, amb un de repetit, amb el mateix usuari o amb un
     usuari que no existeix o és pendent → aquí, INVALID_INVITEES.
Tot o res: primer es valida tot i només al final s'escriu.

Ordre de les validacions en aportar (T18.1, §9.4):
  1. Format del cos (`amount` enter estricte) → el router, VALIDATION_ERROR.
  2. La guardiola no existeix o l'usuari no en pot entrar → aquí, POT_NOT_FOUND.
  3. `amount ≤ 0` → aquí, INVALID_AMOUNT.
  4. `amount` més gran que el saldo del compte → aquí, INSUFFICIENT_BALANCE.
Una aportació fa quatre escriptures: o es fan totes, o no en queda cap.

Ordre de les validacions en retirar (T19.2, §11.2 i §23.6):
  1. Format del cos (`amount` enter estricte) → el router, VALIDATION_ERROR.
  2. La guardiola no existeix o l'usuari no en pot entrar → aquí, POT_NOT_FOUND.
  3. `amount ≤ 0` → aquí, INVALID_AMOUNT.
  4. Normal: `amount` més gran que el saldo de la guardiola → INSUFFICIENT_POT_BALANCE.
     Compartida: més gran que el que ha aportat qui retira → WITHDRAWAL_OVER_CONTRIBUTION.
Una retirada també fa quatre escriptures, i també tot o res.

Qui pot entrar a una guardiola (§23.6): qui l'ha creada i, si és compartida, els membres
que han acceptat. Per a la resta (un convidat pendent, qui ha rebutjat o abandonat, o un
altre usuari) no existeix: POT_NOT_FOUND, sempre amb el mateix cos.

Amb Firestore, totes les lectures d'una operació van abans de la primera escriptura: per
això la resposta d'una compartida es construeix amb el que s'ha llegit abans, més el que
s'acaba d'escriure.

XP (T23.2, §20.4): crear la primera guardiola, aportar i retirar també canvien els
XP de l'usuari, a la mateixa operació. Les regles són a `xp_service`: aquí es
decideixen amb les lectures, abans d'escriure res, i s'escriuen al final.
"""

import threading
from collections.abc import Callable, Iterable
from dataclasses import dataclass, replace
from datetime import datetime

from app.models import (
    AUTO_ACTIVE,
    DEFAULT_POT_COLOR,
    KIND_OTHER,
    MAX_POT_INVITEES,
    MEMBER_ACTIVE,
    MEMBER_PENDING,
    POT_CONTRIBUTION_CONCEPT,
    POT_WITHDRAWAL_CONCEPT,
    SAVINGS_ICON,
    TYPE_EXPENSE,
    TYPE_INCOME,
    Movement,
    Pot,
    PotMember,
    PotMovement,
    User,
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
    CREATOR_CANNOT_LEAVE,
    INSUFFICIENT_BALANCE,
    INSUFFICIENT_POT_BALANCE,
    INVALID_AMOUNT,
    INVALID_INVITEES,
    INVALID_POT_NAME,
    INVALID_TARGET,
    INVITATION_NOT_FOUND,
    POT_NOT_FOUND,
    TOO_MANY_MEMBERS,
    ApiError,
)
from app.services.notifications import send_pot_invitation, send_pot_invitation_rejected
from app.services.pot_shares import check_withdrawal_limit, contributed_by, ordered_members
from app.services.user_search import UserSummary, find_active_user
from app.services.xp_service import (
    XpResult,
    apply,
    plan_contribution,
    plan_first_pot,
    plan_leave,
    plan_withdrawal,
)

# Les rutes síncrones de FastAPI corren en un pool de fils: sense aquest pany, dues
# aportacions o retirades alhora podrien llegir el mateix saldo, deixar-lo negatiu o
# perdre'n una. És el mateix pany per a totes les operacions que mouen diners o membres
# d'una guardiola (§11.2 i §23.6): s'apliquen una darrere l'altra. Protegeix
# «validar + escriure» en memòria; amb Firestore ho fa una transacció.
_POT_MONEY_LOCK = threading.Lock()


@dataclass(frozen=True)
class MemberView:
    """Una fila de «Aportacions» (`PotMember` de §23.2). La forma JSON la decideix el router."""

    user: UserSummary
    status: str
    contributed: int
    is_creator: bool
    is_me: bool


@dataclass(frozen=True)
class PotView:
    """Una guardiola tal com la veu l'usuari de la sessió (§9.1 i §23.1).

    En una normal, `my_contribution` i `members` són `None`.
    """

    pot: Pot
    is_creator: bool
    my_contribution: int | None
    members: list[MemberView] | None


@dataclass(frozen=True)
class PotInvitation:
    """Una invitació pendent (`PotInvitation` de §23.4)."""

    pot: Pot
    sender: UserSummary
    date: datetime


@dataclass(frozen=True)
class PotList:
    """`GET /api/pots`: les guardioles i les invitacions pendents (§23.4)."""

    items: list[PotView]
    invitations: list[PotInvitation]


@dataclass(frozen=True)
class PotCreationResult:
    """Resultat de crear una guardiola: la guardiola i els XP (§20.8)."""

    pot: PotView
    xp: XpResult


@dataclass(frozen=True)
class ContributionResult:
    """Resultat de l'aportació. La forma JSON la decideix el router."""

    balance: int
    pot: PotView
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
    pot: PotView
    movement: Movement
    xp: XpResult


@dataclass(frozen=True)
class LeaveResult:
    """Resultat d'abandonar (§23.7). `movement` és `None` si no hi havia aportat res."""

    balance: int
    movement: Movement | None
    xp: XpResult


@dataclass(frozen=True)
class _SharedData:
    """El que cal llegir per respondre amb una compartida: membres, historial i noms."""

    members: list[PotMember]
    entries: list[PotMovement]
    summaries: dict[int, UserSummary]


_NOT_SHARED = _SharedData(members=[], entries=[], summaries={})


def list_pots(user_id: int, pots: PotRepository, users: UserRepository) -> PotList:
    """Guardioles de l'usuari, de la més antiga a la més nova, i les seves invitacions (§9.2 i §23.4).

    Un usuari sense guardioles ni invitacions rep dues llistes buides: és l'estat buit de US-17.
    """
    items = [_view(user_id, pot, _read_shared(pot, pots, users)) for pot in pots.list_for_user(user_id)]
    invitations = []
    for row in sorted(pots.list_invitations(user_id), key=lambda m: (m.invited_at, m.seq), reverse=True):
        pot = pots.get(row.pot_id)
        creator = users.get(pot.user_id) if pot is not None else None
        if pot is None or creator is None:
            # Una fila sense guardiola o sense qui l'ha creada no es pot mostrar.
            raise LookupError(f"Invitació de {row.user_id} a {row.pot_id} sense guardiola")
        invitations.append(PotInvitation(pot=pot, sender=UserSummary.from_user(creator), date=row.invited_at))
    return PotList(items=items, invitations=invitations)


def create_pot(
    user_id: int,
    name: str,
    target: int | None,
    color: str | None,
    pots: PotRepository,
    users: UserRepository,
    outbox: OutboxRepository,
    xp_entries: XpRepository,
    shared: bool = False,
    invitee_ids: list[str] | None = None,
    now: datetime | None = None,
) -> PotCreationResult:
    """Crea una guardiola de l'usuari amb saldo 0 (§9.3), compartida si cal (§23.3), i +50 XP
    si és la primera (§20.4).

    El nom es desa sense els espais del principi i del final, i es pot repetir.
    Sense `target` la guardiola no té objectiu; sense `color`, és `purple`.
    En una compartida, qui la crea n'és l'únic membre, cada convidat queda pendent i rep
    un avís a la bústia. La guardiola, els convidats, els avisos i els XP, tot o res.
    """
    clean_name = name.strip()
    if not clean_name:
        raise ApiError(INVALID_POT_NAME)
    if target is not None and target <= 0:
        raise ApiError(INVALID_TARGET)
    invitees = _validate_invitees(user_id, invitee_ids or [], users) if shared else []

    creator = users.get(user_id)
    if creator is None:
        # `current_user_id` ja rebutja els usuaris inexistents: és un error de programació.
        raise LookupError(f"L'usuari {user_id} no existeix")
    date = now or now_madrid()

    with _POT_MONEY_LOCK:
        # Els XP es decideixen abans de la primera escriptura (regla de Firestore).
        xp_plan = plan_first_pot(user_id, bool(pots.list_by_user(user_id)), users)
        members: list[PotMember] = []
        undo: list[Callable[[], None]] = []
        try:
            pot = pots.add(
                user_id=user_id,
                name=clean_name,
                balance=0,
                target=target,
                color=color or DEFAULT_POT_COLOR,
                shared=shared,
            )
            undo.append(lambda: pots.remove(pot))
            if shared:
                members.append(_add_member(pots, undo, pot.id, user_id, MEMBER_ACTIVE, date))
                for invitee in invitees:
                    members.append(_add_member(pots, undo, pot.id, invitee.id, MEMBER_PENDING, date))
                for invitee in invitees:
                    message = send_pot_invitation(creator, invitee, pot.name, date, outbox)
                    if message is not None:  # None: l'invitat té «Estalvi» desactivat (US-38)
                        undo.append(lambda message=message: outbox.remove(message))
            xp = apply(xp_plan, date, users, pots, xp_entries, undo, pot_id=pot.id)
        except Exception:
            _undo_all(undo)
            raise

    summaries = {user.id: UserSummary.from_user(user) for user in [creator, *invitees]}
    view = _view(user_id, pot, _SharedData(members=members, entries=[], summaries=summaries))
    return PotCreationResult(pot=view, xp=xp)


def accept_invitation(
    user_id: int, pot_id: str, pots: PotRepository, users: UserRepository, now: datetime | None = None
) -> PotView:
    """El convidat passa a membre, darrere dels que ja han acceptat (§23.5)."""
    with _POT_MONEY_LOCK:
        member, pot = _pending_invitation(user_id, pot_id, pots)
        data = _read_shared(pot, pots, users)
        accepted = pots.accept_member(member, now or now_madrid())

    members = [accepted if row.user_id == user_id else row for row in data.members]
    return _view(user_id, pot, replace(data, members=members))


def reject_invitation(
    user_id: int,
    pot_id: str,
    pots: PotRepository,
    users: UserRepository,
    outbox: OutboxRepository,
    now: datetime | None = None,
) -> None:
    """La invitació desapareix i qui ha creat la guardiola rep un avís (§23.5 i §23.9)."""
    with _POT_MONEY_LOCK:
        member, pot = _pending_invitation(user_id, pot_id, pots)
        creator, invitee = users.get(pot.user_id), users.get(user_id)
        if creator is None or invitee is None:
            raise LookupError(f"Falta un usuari de la invitació a {pot_id}")

        undo: list[Callable[[], None]] = []
        try:
            pots.remove_member(member)
            undo.append(lambda: pots.restore_member(member))
            send_pot_invitation_rejected(creator, invitee, pot.name, now or now_madrid(), outbox)
        except Exception:
            _undo_all(undo)
            raise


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
    """Passa `amount` cèntims del compte principal a una guardiola (§9.4 i §23.6).

    En una compartida, l'import suma al saldo i al que ha aportat qui aporta, i el moviment
    només surt als moviments de qui aporta. Dona +10 XP fins al màxim diari, i +100 si arriba
    a l'objectiu (§20.4). Si arriba a l'objectiu i la guardiola té una aportació automàtica
    activa, aquesta es pausa, dins de la mateixa operació (§19.7). `now` permet fixar el
    moment als tests.
    """
    with _POT_MONEY_LOCK:
        pot = visible_pot(user_id, pot_id, pots)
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
        data = _read_shared(pot, pots, users)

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
            movement, entry = write_contribution(write, accounts, pots, movements, undo)
            if pause and auto is not None and user is not None:
                pause_for_goal(auto, user, pot.name, date, autos, outbox, undo)
            xp = apply(xp_plan, date, users, pots, xp_entries, undo)
        except Exception:
            _undo_all(undo)
            raise

        # Una còpia amb el saldo nou: la resposta ha de dir el saldo d'aquesta
        # aportació, encara que tot seguit n'arribi una altra a la mateixa guardiola.
        # No es llegeix de `pot`: amb Firestore (TR01.1) és una lectura d'abans.
        updated = replace(pot, balance=previous_pot_balance + amount)
        return ContributionResult(
            balance=previous_balance - amount,
            pot=_view(user_id, updated, replace(data, entries=[*data.entries, entry])),
            movement=movement,
            xp=xp,
        )


def write_contribution(
    write: ContributionWrite,
    accounts: AccountRepository,
    pots: PotRepository,
    movements: MovementRepository,
    undo: list[Callable[[], None]],
) -> tuple[Movement, PotMovement]:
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
        user_id=write.user_id,
    )
    undo.append(lambda: pots.remove_movement(entry))
    accounts.set_balance(write.user_id, write.previous_balance - write.amount)
    undo.append(lambda: accounts.set_balance(write.user_id, write.previous_balance))
    pots.set_balance(write.pot_id, write.previous_pot_balance + write.amount)
    undo.append(lambda: pots.set_balance(write.pot_id, write.previous_pot_balance))
    return movement, entry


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
    """Passa `amount` cèntims d'una guardiola al compte principal (§11.2 i §23.6).

    És l'aportació al revés. D'una normal es pot retirar tot el saldo; d'una compartida,
    com a màxim el que hi ha aportat qui retira. Resta els XP de l'última aportació a la
    guardiola si fa menys de 7 dies (§20.4). `now` permet fixar el moment als tests.
    """
    with _POT_MONEY_LOCK:
        pot = visible_pot(user_id, pot_id, pots)
        if pot is None:
            raise ApiError(POT_NOT_FOUND)
        if amount <= 0:
            raise ApiError(INVALID_AMOUNT)
        data = _read_shared(pot, pots, users)
        if pot.shared:
            check_withdrawal_limit(amount, contributed_by(data.entries, pot, user_id))
        elif amount > pot.balance:
            raise ApiError(INSUFFICIENT_POT_BALANCE)

        account = accounts.get_by_user(user_id)
        if account is None:
            # Com a l'aportació: arribar aquí és un error de programació (INTERNAL_ERROR).
            raise LookupError(f"L'usuari {user_id} no té compte principal")

        # Els saldos d'abans es guarden ara: en memòria, `account` i `pot` són els objectes
        # vius, i canvien en escriure.
        out = _MoveOut(user_id, account.id, account.balance, pot, pot.balance, amount, now or now_madrid())
        xp_plan = plan_withdrawal(user_id, pot, out.date, users, xp_entries)
        undo: list[Callable[[], None]] = []
        try:
            movement, entry = _move_out(out, accounts, pots, movements, undo)
            xp = apply(xp_plan, out.date, users, pots, xp_entries, undo)
        except Exception:
            _undo_all(undo)
            raise

        updated = replace(pot, balance=out.previous_pot_balance - amount)
        return WithdrawalResult(
            balance=out.previous_balance + amount,
            pot=_view(user_id, updated, replace(data, entries=[*data.entries, entry])),
            movement=movement,
            xp=xp,
        )


def leave_pot(
    user_id: int,
    pot_id: str,
    accounts: AccountRepository,
    pots: PotRepository,
    movements: MovementRepository,
    users: UserRepository,
    xp_entries: XpRepository,
    now: datetime | None = None,
) -> LeaveResult:
    """Un membre surt d'una compartida i recupera el que hi ha aportat (§23.7).

    Ordre: POT_NOT_FOUND (no n'és membre) → CREATOR_CANNOT_LEAVE. Si no hi havia aportat
    res, no es mou cap import ni es resta cap XP. Si en torna, els XP són com els d'una
    retirada (P186): es resta la seva última aportació amb XP a la guardiola si fa menys
    de 7 dies. El retorn, l'historial, la baixa i els XP, tot o res.
    """
    with _POT_MONEY_LOCK:
        pot = visible_pot(user_id, pot_id, pots)
        if pot is None:
            raise ApiError(POT_NOT_FOUND)
        if pot.user_id == user_id:
            raise ApiError(CREATOR_CANNOT_LEAVE)
        member = pots.get_member(pot.id, user_id)
        mine = contributed_by(pots.list_movements(pot.id), pot, user_id)
        account = accounts.get_by_user(user_id)
        if member is None or account is None:
            raise LookupError(f"L'usuari {user_id} no és membre de {pot_id} o no té compte")

        out = _MoveOut(user_id, account.id, account.balance, pot, pot.balance, mine, now or now_madrid())
        xp_plan = plan_leave(user_id, pot, mine, out.date, users, xp_entries)
        undo: list[Callable[[], None]] = []
        try:
            movement = _move_out(out, accounts, pots, movements, undo)[0] if mine > 0 else None
            pots.remove_member(member)
            undo.append(lambda: pots.restore_member(member))
            xp = apply(xp_plan, out.date, users, pots, xp_entries, undo)
        except Exception:
            _undo_all(undo)
            raise
        return LeaveResult(balance=out.previous_balance + mine, movement=movement, xp=xp)


def list_pot_movements(user_id: int, pot_id: str, pots: PotRepository) -> list[PotMovement]:
    """Historial d'una guardiola, del més recent al més antic (§9.5). El mateix per a tots els membres."""
    if visible_pot(user_id, pot_id, pots) is None:
        raise ApiError(POT_NOT_FOUND)
    return pots.list_movements(pot_id)


# --- Ajudants ------------------------------------------------------------------------


def visible_pot(user_id: int, pot_id: str, pots: PotRepository) -> Pot | None:
    """La guardiola si l'usuari l'ha creada o n'és membre; si no, None (§23.6)."""
    pot = pots.get(pot_id)
    if pot is None or pot.user_id == user_id:
        return pot
    if not pot.shared:
        return None
    member = pots.get_member(pot_id, user_id)
    return pot if member is not None and member.status == MEMBER_ACTIVE else None


def _pending_invitation(user_id: int, pot_id: str, pots: PotRepository) -> tuple[PotMember, Pot]:
    """La invitació pendent de l'usuari i la seva guardiola, o INVITATION_NOT_FOUND (§23.5).

    El mateix cos si la guardiola no existeix, si no l'hi han convidat o si ja ha respost.
    """
    member = pots.get_member(pot_id, user_id)
    pot = pots.get(pot_id) if member is not None and member.status == MEMBER_PENDING else None
    if member is None or pot is None:
        raise ApiError(INVITATION_NOT_FOUND)
    return member, pot


def _validate_invitees(user_id: int, invitee_ids: list[str], users: UserRepository) -> list[User]:
    """Els convidats d'una compartida, en l'ordre en què s'han triat (§23.3, passos 4 i 5)."""
    if len(invitee_ids) > MAX_POT_INVITEES:
        raise ApiError(TOO_MANY_MEMBERS)
    if not invitee_ids or len(set(invitee_ids)) != len(invitee_ids):
        raise ApiError(INVALID_INVITEES)
    invitees = [find_active_user(raw_id, users) for raw_id in invitee_ids]
    if any(invitee is None or invitee.id == user_id for invitee in invitees):
        raise ApiError(INVALID_INVITEES)
    return invitees


def _add_member(
    pots: PotRepository, undo: list[Callable[[], None]], pot_id: str, user_id: int, status: str, date: datetime
) -> PotMember:
    member = pots.add_member(
        pot_id=pot_id,
        user_id=user_id,
        status=status,
        invited_at=date,
        joined_at=date if status == MEMBER_ACTIVE else None,
    )
    undo.append(lambda: pots.discard_member(member))
    return member


@dataclass(frozen=True)
class _MoveOut:
    """Una retirada a punt d'escriure, amb els saldos d'abans de començar."""

    user_id: int
    account_id: int
    previous_balance: int
    pot: Pot
    previous_pot_balance: int
    amount: int
    date: datetime


def _move_out(
    out: _MoveOut,
    accounts: AccountRepository,
    pots: PotRepository,
    movements: MovementRepository,
    undo: list[Callable[[], None]],
) -> tuple[Movement, PotMovement]:
    """Les quatre escriptures d'una retirada (§11.2), també la d'abandonar (§23.7).

    Cada escriptura deixa a `undo` com es desfà: qui crida les desfà totes si després
    en falla una, també una de les seves.
    """
    movement = movements.add(
        account_id=out.account_id,
        amount=out.amount,
        concept=f"{POT_WITHDRAWAL_CONCEPT} de {out.pot.name}",
        date=out.date,
        type=TYPE_INCOME,
        icon=SAVINGS_ICON,
        # Un ingrés que no és una recàrrega: no compta per al límit diari (§11.2).
        kind=KIND_OTHER,
    )
    undo.append(lambda: movements.remove(movement))
    entry = pots.add_movement(
        pot_id=out.pot.id,
        amount=out.amount,
        concept=POT_WITHDRAWAL_CONCEPT,
        date=out.date,
        # Des del punt de vista de la guardiola en surten diners (§11.3).
        type=TYPE_EXPENSE,
        user_id=out.user_id,
    )
    undo.append(lambda: pots.remove_movement(entry))
    accounts.set_balance(out.user_id, out.previous_balance + out.amount)
    undo.append(lambda: accounts.set_balance(out.user_id, out.previous_balance))
    pots.set_balance(out.pot.id, out.previous_pot_balance - out.amount)
    undo.append(lambda: pots.set_balance(out.pot.id, out.previous_pot_balance))
    return movement, entry


def _undo_all(undo: Iterable[Callable[[], None]]) -> None:
    for undo_write in reversed(list(undo)):
        undo_write()


def _read_shared(pot: Pot, pots: PotRepository, users: UserRepository) -> _SharedData:
    """Membres, historial i noms d'una compartida. Una normal no en necessita cap."""
    if not pot.shared:
        return _NOT_SHARED
    members = pots.list_members(pot.id)
    summaries = {}
    for member in members:
        user = users.get(member.user_id)
        if user is None:
            raise LookupError(f"El membre {member.user_id} de {pot.id} no existeix")
        summaries[user.id] = UserSummary.from_user(user)
    return _SharedData(members=members, entries=pots.list_movements(pot.id), summaries=summaries)


def _view(viewer_id: int, pot: Pot, data: _SharedData) -> PotView:
    """La guardiola tal com la veu `viewer_id` (§23.1 i §23.2)."""
    if not pot.shared:
        return PotView(pot=pot, is_creator=pot.user_id == viewer_id, my_contribution=None, members=None)
    members = [
        MemberView(
            user=data.summaries[member.user_id],
            status=member.status,
            contributed=contributed_by(data.entries, pot, member.user_id) if member.status == MEMBER_ACTIVE else 0,
            is_creator=member.user_id == pot.user_id,
            is_me=member.user_id == viewer_id,
        )
        for member in ordered_members(data.members, pot.user_id)
    ]
    return PotView(
        pot=pot,
        is_creator=pot.user_id == viewer_id,
        my_contribution=contributed_by(data.entries, pot, viewer_id),
        members=members,
    )
