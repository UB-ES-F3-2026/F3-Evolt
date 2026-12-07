"""XP per les accions d'estalvi (US-23, docs/api.md §20.4). Un sol lloc per a les regles.

Crear la primera guardiola, aportar, assolir l'objectiu, retirar i els pressupostos
complerts (T35.1, §18.9) fan servir aquest mòdul (skill `middle-services`). Cada acció ho fa en dos passos:

1. `plan_*` llegeix el que cal (el total de l'usuari i el seu historial) i decideix
   quins canvis toquen. Només llegeix: dins d'una transacció de Firestore, totes
   les lectures han d'anar abans de la primera escriptura.
2. `apply` escriu els canvis que s'han decidit, al final de l'acció, i deixa a
   `undo` com es desfà cada escriptura, com la resta d'escriptures de l'acció.
"""

from collections.abc import Callable
from dataclasses import dataclass, field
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
    XpEntry,
    xp_rules,
)
from app.repositories import PotRepository, UserRepository, XpRepository
from app.services.months import month_name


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
    # La guardiola que acaba de donar els XP de l'objectiu, que no en tornarà a donar.
    goal_pot_id: str | None = None


@dataclass(frozen=True)
class XpResult:
    """El que diu la clau `xp` de la resposta: els canvis escrits i el total nou (§20.3)."""

    changes: list[XpEntry] = field(default_factory=list)
    total: int = 0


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


def _total(user_id: int, users: UserRepository) -> int:
    user = users.get(user_id)
    if user is None:
        # `current_user_id` ja rebutja els usuaris inexistents: arribar aquí és un
        # error de programació i ha d'acabar en INTERNAL_ERROR.
        raise LookupError(f"L'usuari {user_id} no existeix")
    return user.xp


def plan_first_pot(user_id: int, had_pots: bool, users: UserRepository) -> XpPlan:
    """+50 si l'usuari no tenia cap guardiola en crear-ne una (P137).

    Com que les guardioles no es poden eliminar, no tenir-ne cap vol dir no haver-ne
    creat mai cap. L'entrada porta la guardiola nova, que `apply` rep com a `pot_id`.
    """
    total = _total(user_id, users)
    if had_pots:
        return XpPlan(user_id=user_id, total_before=total)
    change = XpChange(amount=xp_rules.FIRST_POT_XP, type=XP_GAIN, reason=XP_FIRST_POT, concept=FIRST_POT_CONCEPT)
    return XpPlan(user_id=user_id, total_before=total, changes=(change,))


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
    total = _total(user_id, users)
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
    return XpPlan(user_id=user_id, total_before=total, changes=tuple(changes), goal_pot_id=goal_pot_id)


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
    total = _total(user_id, users)
    latest = next(
        (
            entry
            for entry in xp_entries.list_by_user(user_id)
            if entry.reason == XP_CONTRIBUTION and entry.pot_id == pot.id and not entry.reversed
        ),
        None,
    )
    if latest is None or date - latest.date >= timedelta(days=xp_rules.WITHDRAWAL_WINDOW_DAYS):
        return XpPlan(user_id=user_id, total_before=total)
    amount = capped_loss(total, latest.amount)
    if amount == 0:
        return XpPlan(user_id=user_id, total_before=total)
    change = XpChange(
        amount=amount,
        type=XP_LOSS,
        reason=XP_WITHDRAWAL,
        concept=WITHDRAWAL_CONCEPT.format(name=pot.name),
        pot_id=pot.id,
        reverses=latest.id,
    )
    return XpPlan(user_id=user_id, total_before=total, changes=(change,))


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
    return XpPlan(user_id=user_id, total_before=_total(user_id, users), changes=changes)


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
    if plan.goal_pot_id is not None:
        pots.set_goal_xp_awarded(plan.goal_pot_id, True)
        undo.append(lambda: pots.set_goal_xp_awarded(plan.goal_pot_id, False))
    return XpResult(changes=written, total=total)
