"""Calendari i pausa de l'aportació automàtica (T21.2 · US-21, docs/api.md §19.3, §19.6 i §19.11).

Un sol lloc per a aquestes regles (skill `middle-services`): les fan servir programar, fer les
pendents i l'aportació manual que arriba a l'objectiu. Tot és pur llevat de `pause_for_goal`,
que escriu la pausa i l'avís per a totes dues aportacions.

El calendari treballa amb els dies de `Europe/Madrid`, no amb un desplaçament fix: amb el
canvi d'hora, la data continua sent les 00:00 de Madrid, amb `+01:00` o `+02:00` segons el dia.
"""

from collections.abc import Callable
from dataclasses import replace
from datetime import date, datetime, timedelta

from app.models import (
    AUTO_ACTIVE,
    AUTO_PAUSED,
    FREQUENCY_WEEKLY,
    MADRID_TZ,
    PAUSED_GOAL_ACHIEVED,
    AutoContribution,
    Pot,
    User,
)
from app.repositories import AutoContributionRepository, OutboxRepository
from app.services.notifications import send_auto_contribution_paused


def _midnight(day: date) -> datetime:
    return datetime(day.year, day.month, day.day, tzinfo=MADRID_TZ)


def _month_day(year: int, month: int, day: int) -> date:
    """El dia `day` d'un mes, comptant que `month` pot passar de 12. Com a màxim el 28: sempre existeix."""
    year, index = divmod(year * 12 + month - 1, 12)
    return date(year, index + 1, day)


def first_date(frequency: str, day: int, now: datetime) -> datetime:
    """La primera data: el primer dia programat **a partir de demà**, a Madrid (§19.3, criteri 4).

    Avui no es fa mai, encara que avui sigui el dia programat.
    """
    tomorrow = now.astimezone(MADRID_TZ).date() + timedelta(days=1)
    if frequency == FREQUENCY_WEEKLY:
        return _midnight(tomorrow + timedelta(days=(day - tomorrow.isoweekday()) % 7))
    this_month = _month_day(tomorrow.year, tomorrow.month, day)
    return _midnight(this_month if this_month >= tomorrow else _month_day(tomorrow.year, tomorrow.month + 1, day))


def next_period(frequency: str, day: int, current: datetime) -> datetime:
    """La data següent: 7 dies després, o el mateix dia del mes següent (§19.6, pas 3)."""
    current_day = current.astimezone(MADRID_TZ).date()
    if frequency == FREQUENCY_WEEKLY:
        return _midnight(current_day + timedelta(days=7))
    return _midnight(_month_day(current_day.year, current_day.month + 1, day))


def reaches_goal(pot: Pot, new_balance: int) -> bool:
    """Si una aportació fa passar la guardiola de sota l'objectiu a l'objectiu (§19.6, pas 4).

    Una guardiola sense objectiu no s'hi pausa mai.
    """
    return pot.target is not None and pot.balance < pot.target <= new_balance


def paused_for_goal(auto: AutoContribution) -> AutoContribution:
    """La mateixa aportació, pausada perquè la guardiola ha arribat a l'objectiu (criteri 8)."""
    return replace(auto, status=AUTO_PAUSED, paused_reason=PAUSED_GOAL_ACHIEVED, next_date=None)


def is_pending(auto: AutoContribution, now: datetime) -> bool:
    """Pendent: activa i amb la data ja arribada (`nextDate ≤ ara`, §19.6)."""
    return auto.status == AUTO_ACTIVE and auto.next_date is not None and auto.next_date <= now


def pause_for_goal(
    auto: AutoContribution,
    user: User,
    pot_name: str,
    now: datetime,
    autos: AutoContributionRepository,
    outbox: OutboxRepository,
    undo: list[Callable[[], None]],
) -> None:
    """Pausa l'aportació automàtica per objectiu assolit i envia l'avís (§19.6 pas 4 i §19.7).

    L'avís va l'últim: si abans falla alguna escriptura, no se n'envia cap.
    """
    autos.save(paused_for_goal(auto))
    undo.append(lambda: autos.restore(auto))
    send_auto_contribution_paused(user, pot_name, now, outbox)
