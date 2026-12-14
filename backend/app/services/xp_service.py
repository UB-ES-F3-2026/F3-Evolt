"""XP per les accions d'estalvi (US-23, docs/api.md §20.4) i nivells (US-24, §20.5).
Un sol lloc per a les regles.

Crear la primera guardiola, aportar, assolir l'objectiu, retirar i els pressupostos
complerts (T35.1, §18.9) fan servir aquest mòdul (skill `middle-services`). Cada acció ho fa en dos passos:

1. `plan_*` llegeix el que cal (el total de l'usuari i el seu historial) i decideix
   quins canvis toquen. Només llegeix: dins d'una transacció de Firestore, totes
   les lectures han d'anar abans de la primera escriptura.
2. `apply` escriu els canvis que s'han decidit, al final de l'acció, i deixa a
   `undo` com es desfà cada escriptura, com la resta d'escriptures de l'acció.

El nivell desat és el més alt assolit: puja quan els XP arriben al mínim d'un nivell
i no baixa mai, encara que es perdin XP (§20.5).
"""

from collections.abc import Callable
from dataclasses import dataclass, field, replace
from datetime import date as Date
from datetime import datetime, timedelta

from app.models import (
    AUTOMATIC_CONTRIBUTION_CONCEPT,
    BUDGET_MONTH_CONCEPT,
    CONTRIBUTION_CONCEPT,
    FIRST_POT_CONCEPT,
    GOAL_ACHIEVED_CONCEPT,
    MADRID_TZ,
    WITHDRAWAL_CONCEPT,
    XP_BUDGET_MONTH,
    XP_CONTRIBUTION,
    XP_FIRST_POT,
    XP_GAIN,
    XP_GOAL_ACHIEVED,
    XP_LOSS,
    XP_WITHDRAWAL,
    Pot,
    User,
    XpEntry,
    xp_rules,
)
from app.repositories import PotRepository, UserRepository, XpRepository
from app.services.months import month_name
from app.services.pot_progress import pot_progress


@dataclass(frozen=True)
class XpChange:
    """Un canvi d'XP decidit però encara no escrit."""

    amount: int
    type: str
    reason: str
    concept: str
    pot_id: str | None = None
    # A una retirada: l'aportació que resta, que quedarà marcada com a restada (P140).
    reverses: str | None = None


@dataclass(frozen=True)
class XpPlan:
    """Els canvis d'XP d'una acció, en l'ordre en què passen (§20.3)."""

    user_id: int
    total_before: int
    changes: tuple[XpChange, ...] = ()
    level_before: int = 1
    # La guardiola que acaba de donar els XP de l'objectiu, que no en tornarà a donar.
    goal_pot_id: str | None = None


@dataclass(frozen=True)
class XpResult:
    """La clau `xp` de la resposta (§20.3): els canvis escrits, el total i el nivell nous,
    i si la petició ha fet pujar de nivell. També és la forma del `pendingXp` d'Inici."""

    changes: list[XpEntry] = field(default_factory=list)
    total: int = 0
    level: int = 1
    level_up: bool = False


@dataclass(frozen=True)
class XpStatus:
    """Els XP i el nivell per a «Perfil» i Inici (`XpStatus`, §20.2).

    Al nivell màxim, `next_level`, `next_level_xp` i `remaining_xp` són `None` i la barra és plena.
    """

    total: int
    level: int
    next_level: int | None
    next_level_xp: int | None
    remaining_xp: int | None
    percentage: int


def reached_level(level_before: int, total: int) -> int:
    """El nivell desat després d'un canvi: puja si els XP hi arriben, i mai baixa (§20.5)."""
    return max(level_before, xp_rules.level_for(total))


def level_percentage(level: int, total: int) -> int:
    """La part plena de la barra: el progrés dins del nivell, de 0 a 100 (§20.5, NV-09).

    Fa servir el progrés de les guardioles, amb els mitjos cap amunt i com a màxim 99 sense
    arribar al nivell següent. Per sota del mínim del nivell (s'han perdut XP), 0.
    """
    if level == xp_rules.MAX_LEVEL:
        return 100
    minimum = xp_rules.LEVEL_THRESHOLDS[level]
    width = xp_rules.LEVEL_THRESHOLDS[level + 1] - minimum
    return pot_progress(max(0, total - minimum), width).percentage or 0


def xp_status(total: int, level: int) -> XpStatus:
    """L'`XpStatus` d'uns XP i un nivell desat (§20.2). El frontend no en calcula res."""
    if level == xp_rules.MAX_LEVEL:
        return XpStatus(total=total, level=level, next_level=None, next_level_xp=None, remaining_xp=None, percentage=100)
    next_level_xp = xp_rules.LEVEL_THRESHOLDS[level + 1]
    return XpStatus(
        total=total,
        level=level,
        next_level=level + 1,
        next_level_xp=next_level_xp,
        remaining_xp=next_level_xp - total,
        percentage=level_percentage(level, total),
    )


def madrid_day(moment: datetime) -> Date:
    """El dia natural de Madrid d'un instant (§1): el que compta per al màxim diari."""
    return moment.astimezone(MADRID_TZ).date()


def contributions_with_xp_on(entries: list[XpEntry], day: Date) -> int:
    """Aportacions amb XP d'aquell dia. Una de restada continua comptant (P138)."""
    return sum(1 for entry in entries if entry.reason == XP_CONTRIBUTION and madrid_day(entry.date) == day)


def reaches_goal(pot: Pot, new_balance: int) -> bool:
    """Si l'aportació fa passar la guardiola de sota l'objectiu a l'objectiu (P139).

    Una guardiola sense objectiu, o que ja l'ha donat una vegada, no en dona més.
    """
    return (
        pot.target is not None
        and not pot.goal_xp_awarded
        and pot.balance < pot.target <= new_balance
    )


def capped_loss(total: int, amount: int) -> int:
    """Els XP que es poden restar d'un total: mai per sota de 0 (§20.4)."""
    return min(total, amount)


def _user(user_id: int, users: UserRepository) -> User:
    user = users.get(user_id)
    if user is None:
        # `current_user_id` ja rebutja els usuaris inexistents: arribar aquí és un
        # error de programació i ha d'acabar en INTERNAL_ERROR.
        raise LookupError(f"L'usuari {user_id} no existeix")
    return user


def _empty_plan(user: User) -> XpPlan:
    return XpPlan(user_id=user.id, total_before=user.xp, level_before=user.level)


def plan_first_pot(user_id: int, had_pots: bool, users: UserRepository) -> XpPlan:
    """+50 si l'usuari no tenia cap guardiola en crear-ne una (P137).

    Com que les guardioles no es poden eliminar, no tenir-ne cap vol dir no haver-ne
    creat mai cap. L'entrada porta la guardiola nova, que `apply` rep com a `pot_id`.
    """
    user = _user(user_id, users)
    if had_pots:
        return _empty_plan(user)
    change = XpChange(amount=xp_rules.FIRST_POT_XP, type=XP_GAIN, reason=XP_FIRST_POT, concept=FIRST_POT_CONCEPT)
    return replace(_empty_plan(user), changes=(change,))


def plan_contribution(
    user_id: int,
    pot: Pot,
    new_balance: int,
    date: datetime,
    users: UserRepository,
    xp_entries: XpRepository,
    automatic: bool = False,
) -> XpPlan:
    """+10 fins al màxim diari, i +100 si l'aportació arriba a l'objectiu (P138, P139).

    L'objectiu no compta per al màxim i es dona encara que l'aportació ja no doni XP.
    Va després de l'aportació, amb la mateixa data.
    """
    user = _user(user_id, users)
    changes: list[XpChange] = []
    if contributions_with_xp_on(xp_entries.list_by_user(user_id), madrid_day(date)) < xp_rules.DAILY_CONTRIBUTIONS_WITH_XP:
        concept = AUTOMATIC_CONTRIBUTION_CONCEPT if automatic else CONTRIBUTION_CONCEPT
        changes.append(
            XpChange(
                amount=xp_rules.CONTRIBUTION_XP,
                type=XP_GAIN,
                reason=XP_CONTRIBUTION,
                concept=concept.format(name=pot.name),
                pot_id=pot.id,
            )
        )
    goal_pot_id = None
    if reaches_goal(pot, new_balance):
        changes.append(
            XpChange(
                amount=xp_rules.GOAL_ACHIEVED_XP,
                type=XP_GAIN,
                reason=XP_GOAL_ACHIEVED,
                concept=GOAL_ACHIEVED_CONCEPT.format(name=pot.name),
                pot_id=pot.id,
            )
        )
        goal_pot_id = pot.id
    return replace(_empty_plan(user), changes=tuple(changes), goal_pot_id=goal_pot_id)


def plan_withdrawal(
    user_id: int,
    pot: Pot,
    date: datetime,
    users: UserRepository,
    xp_entries: XpRepository,
) -> XpPlan:
    """Resta l'aportació amb XP més recent de la guardiola, si fa menys de 7 dies (P140).

    Només es mira la més recent que encara no s'ha restat: si és de fa 7 dies o més,
    la retirada no resta res. Les aportacions sense XP no tenen entrada, així que
    se salten soles. Els XP de l'objectiu no es resten mai.
    """
    user = _user(user_id, users)
    latest = next(
        (
            entry
            for entry in xp_entries.list_by_user(user_id)
            if entry.reason == XP_CONTRIBUTION and entry.pot_id == pot.id and not entry.reversed
        ),
        None,
    )
    if latest is None or date - latest.date >= timedelta(days=xp_rules.WITHDRAWAL_WINDOW_DAYS):
        return _empty_plan(user)
    amount = capped_loss(user.xp, latest.amount)
    if amount == 0:
        return _empty_plan(user)
    change = XpChange(
        amount=amount,
        type=XP_LOSS,
        reason=XP_WITHDRAWAL,
        concept=WITHDRAWAL_CONCEPT.format(name=pot.name),
        pot_id=pot.id,
        reverses=latest.id,
    )
    return replace(_empty_plan(user), changes=(change,))


def plan_budget_months(user_id: int, months: list[str], users: UserRepository) -> XpPlan:
    """+50 per cada mes complert, del més antic al més recent (§18.9, P119).

    El concepte porta el nom del mes: «Pressupostos complerts a novembre». Quins mesos són
    complerts ho decideix `budget_service`; aquí només hi ha el valor i el text.
    """
    changes = tuple(
        XpChange(
            amount=xp_rules.BUDGET_MONTH_XP,
            type=XP_GAIN,
            reason=XP_BUDGET_MONTH,
            concept=BUDGET_MONTH_CONCEPT.format(month=month_name(month)),
        )
        for month in sorted(months)
    )
    return replace(_empty_plan(_user(user_id, users)), changes=changes)


def plan_leave(
    user_id: int,
    pot: Pot,
    returned: int,
    date: datetime,
    users: UserRepository,
    xp_entries: XpRepository,
) -> XpPlan:
    """Abandonar compta com una retirada del que torna (P186, decisió del PO del 5/12).

    Si no torna res (`myContribution` a 0), no resta cap XP: una retirada de 0 € no existeix.
    """
    if returned <= 0:
        return _empty_plan(_user(user_id, users))
    return plan_withdrawal(user_id, pot, date, users, xp_entries)


def apply(
    plan: XpPlan,
    date: datetime,
    users: UserRepository,
    pots: PotRepository,
    xp_entries: XpRepository,
    undo: list[Callable[[], None]],
    pot_id: str | None = None,
) -> XpResult:
    """Escriu els canvis del pla i torna el que va a la resposta.

    `pot_id` omple la guardiola dels canvis que encara no en tenen (la primera
    guardiola, que no existeix fins que es crea). Sense canvis no s'escriu res.
    """
    total = plan.total_before
    written: list[XpEntry] = []
    for change in plan.changes:
        entry = xp_entries.add(
            user_id=plan.user_id,
            amount=change.amount,
            type=change.type,
            reason=change.reason,
            concept=change.concept,
            date=date,
            pot_id=change.pot_id or pot_id,
        )
        undo.append(lambda entry=entry: xp_entries.remove(entry))
        if change.reverses is not None:
            xp_entries.set_reversed(change.reverses, True)
            undo.append(lambda reversed_id=change.reverses: xp_entries.set_reversed(reversed_id, False))
        written.append(entry)
        total += entry.signed_amount
    if written:
        users.set_xp(plan.user_id, total)
        undo.append(lambda: users.set_xp(plan.user_id, plan.total_before))
    level = reached_level(plan.level_before, total)
    if level > plan.level_before:
        users.set_level(plan.user_id, level)
        undo.append(lambda: users.set_level(plan.user_id, plan.level_before))
    if plan.goal_pot_id is not None:
        pots.set_goal_xp_awarded(plan.goal_pot_id, True)
        undo.append(lambda: pots.set_goal_xp_awarded(plan.goal_pot_id, False))
    return XpResult(changes=written, total=total, level=level, level_up=level > plan.level_before)


def get_xp_status(user_id: int, users: UserRepository) -> XpStatus:
    """`GET /api/xp` (§20.6): els XP i el nivell de l'usuari."""
    user = _user(user_id, users)
    return xp_status(user.xp, user.level)


def list_history(user_id: int, xp_entries: XpRepository) -> list[XpEntry]:
    """`GET /api/xp/history` (§20.7): tots els canvis, del més recent al més antic."""
    return xp_entries.list_by_user(user_id)


def take_pending_xp(user_id: int, users: UserRepository, xp_entries: XpRepository) -> XpResult:
    """El `pendingXp` de `GET /api/home` (§20.8, P141): els XP dels pressupostos complerts
    que encara no s'han avisat, del mes més antic al més recent, una sola vegada.

    Primer llegeix i al final les marca com a avisades, a la mateixa operació que les dona.
    `level_up` és `True` si alguna va fer pujar de nivell quan es va donar.
    """
    user = _user(user_id, users)
    pending = sorted(
        (entry for entry in xp_entries.list_by_user(user_id) if entry.reason == XP_BUDGET_MONTH and not entry.notified),
        key=XpEntry.sort_key,
    )
    for entry in pending:
        xp_entries.set_notified(entry.id, True)
    return XpResult(
        changes=pending,
        total=user.xp,
        level=user.level,
        level_up=any(entry.level_up for entry in pending),
    )
