"""Pressupostos mensuals per categoria i els seus avisos (T35.1 · US-35, docs/api.md §18.6 a §18.8).

- Un pressupost val per al mes en què es posa i els següents, fins que es canvia o es
  treu. Posar, canviar o treure només escriu l'entrada del mes actual: els mesos
  anteriors conserven el seu (P116, `amount_in_month`).
- El gastat es calcula com a l'anàlisi (§18.5), amb la mateixa `spending_by_category`.
- Els avisos del 80 % i del 100 % surten amb les despeses, com a màxim un de cada per
  categoria i mes. Qui afegeix la despesa (l'enviament o el canvi de categoria) crida
  `notice_for_expense` abans d'escriure i `deliver_notice` al final, dins de la mateixa
  operació: amb Firestore, les lectures d'una transacció van abans de les escriptures.

- Els XP del mes complert (§18.9) es donen abans de respondre la primera ruta protegida
  d'un mes nou (`give_budget_month_xp`, des de `current_user_id`), un cop per mes.
"""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime

from app.models import (
    BUDGET_LEVEL_EXCEEDED,
    BUDGET_LEVEL_WARNING,
    CATEGORIES,
    MESSAGE_BUDGET_EXCEEDED,
    MESSAGE_BUDGET_WARNING,
    User,
    amount_in_month,
    budget_level,
    budget_percent,
    now_madrid,
)
from app.repositories import (
    AccountRepository,
    BudgetRepository,
    MovementRepository,
    OutboxRepository,
    PotRepository,
    UserRepository,
    XpRepository,
)
from app.repositories.atomic import Atomic
from app.services import xp_service
from app.services.analysis_service import month_spending
from app.services.errors import INVALID_AMOUNT, VALIDATION_ERROR, ApiError
from app.services.months import is_available, month_of, next_month
from app.services.notifications import send_budget_notice


@dataclass(frozen=True)
class Budget:
    """L'objecte `Budget` de §18.6. La forma JSON la decideix el router."""

    category: str
    # `None` si la categoria no té pressupost aquell mes; llavors `percent` i `level` també.
    amount: int | None
    spent: int
    percent: int | None
    level: str | None

    @classmethod
    def of(cls, category: str, amount: int | None, spent: int) -> "Budget":
        if amount is None:
            return cls(category=category, amount=None, spent=spent, percent=None, level=None)
        return cls(
            category=category,
            amount=amount,
            spent=spent,
            percent=budget_percent(spent, amount),
            level=budget_level(spent, amount),
        )


@dataclass(frozen=True)
class MonthBudgets:
    """La resposta de `GET /api/budgets`."""

    month: str
    # Només el mes actual es pot canviar (US-35, criteri 8).
    editable: bool
    # Les 6 categories en l'ordre de §18.1, tant si tenen pressupost com si no.
    items: list[Budget]


@dataclass(frozen=True)
class BudgetNotice:
    """Un avís de pressupost que ja s'ha decidit i encara no s'ha desat (§18.8)."""

    user_id: int
    month: str
    category: str
    type: str
    # El gastat aquell mes, ja amb la despesa nova, i el pressupost: els dos imports del text.
    spent: int
    amount: int
    # Els tipus que quedaran enviats aquell mes després d'aquest avís.
    sent: frozenset[str]


def month_budgets(
    user_id: int,
    month: str | None,
    accounts: AccountRepository,
    movements: MovementRepository,
    budgets: BudgetRepository,
    now: datetime | None = None,
) -> MonthBudgets:
    """Els pressupostos del mes demanat (per defecte, l'actual) amb el que s'hi ha gastat (§18.6).

    Un mes futur o més antic que el cinquè anterior → VALIDATION_ERROR, com a l'anàlisi
    (P114). El format `YYYY-MM` ja el comprova el router.
    """
    current = month_of(now or now_madrid())
    month = month or current
    if not is_available(month, current):
        raise ApiError(VALIDATION_ERROR)

    spent = month_spending(_account_id(user_id, accounts), month, movements)
    amounts = budgets.list_amounts(user_id)
    return MonthBudgets(
        month=month,
        editable=month == current,
        items=[
            Budget.of(category, amount_in_month(amounts.get(category, {}), month), spent[category])
            for category in CATEGORIES
        ],
    )


def set_budget(
    user_id: int,
    category: str,
    amount: int,
    accounts: AccountRepository,
    movements: MovementRepository,
    budgets: BudgetRepository,
    now: datetime | None = None,
) -> Budget:
    """Posa o canvia el pressupost d'una categoria per al mes actual (§18.7).

    Ordre de les validacions (s'aturen al primer error):
      1. Format (`category` de la llista, `amount` enter) → el router, VALIDATION_ERROR.
      2. `amount ≤ 0` → INVALID_AMOUNT.
    No envia cap avís: si la categoria ja passa del 80 %, surt amb la propera despesa (§18.8).
    """
    if category not in CATEGORIES:
        raise ApiError(VALIDATION_ERROR)
    if amount <= 0:
        raise ApiError(INVALID_AMOUNT)

    month = month_of(now or now_madrid())
    spent = month_spending(_account_id(user_id, accounts), month, movements)[category]
    amounts = budgets.get_amounts(user_id, category)
    amounts[month] = amount
    budgets.set_amounts(user_id, category, amounts)
    return Budget.of(category, amount, spent)


def remove_budget(user_id: int, category: str, budgets: BudgetRepository, now: datetime | None = None) -> None:
    """Treu el pressupost del mes actual i dels següents; els anteriors el conserven (§18.7).

    Si la categoria no en tenia, no canvia res i no és un error: el resultat és el mateix.
    """
    if category not in CATEGORIES:
        raise ApiError(VALIDATION_ERROR)

    month = month_of(now or now_madrid())
    amounts = budgets.get_amounts(user_id, category)
    if amount_in_month(amounts, month) is None:
        return
    amounts[month] = None
    budgets.set_amounts(user_id, category, amounts)


def notice_for_expense(
    user_id: int,
    account_id: int,
    category: str | None,
    added: int,
    expense_date: datetime,
    now: datetime,
    movements: MovementRepository,
    budgets: BudgetRepository,
) -> BudgetNotice | None:
    """L'avís que toca si s'afegeixen `added` cèntims a `category`, o `None` (§18.8).

    Només llegeix, i s'ha de cridar abans d'escriure la despesa: `added` encara no ha de
    ser a `movements` (una despesa nova, o una despesa que encara és d'una altra categoria).

    - Sense categoria, d'un mes anterior o a una categoria sense pressupost: cap avís.
    - `exceeded` sense el `budget_exceeded` d'aquest mes: el `budget_exceeded`. El
      `budget_warning` també queda enviat, perquè una despesa que passa del 80 % i del
      100 % de cop només n'envia un.
    - Si no, `warning` sense el `budget_warning` d'aquest mes: el `budget_warning`.
    """
    month = month_of(now)
    if category is None or month_of(expense_date) != month:
        return None
    amount = amount_in_month(budgets.get_amounts(user_id, category), month)
    if amount is None:
        return None

    spent = month_spending(account_id, month, movements)[category] + added
    sent = budgets.notices_sent(user_id, month, category)
    level = budget_level(spent, amount)
    if level == BUDGET_LEVEL_EXCEEDED and MESSAGE_BUDGET_EXCEEDED not in sent:
        notice_type = MESSAGE_BUDGET_EXCEEDED
        sent = sent | {MESSAGE_BUDGET_WARNING, MESSAGE_BUDGET_EXCEEDED}
    elif level == BUDGET_LEVEL_WARNING and MESSAGE_BUDGET_WARNING not in sent:
        notice_type = MESSAGE_BUDGET_WARNING
        sent = sent | {MESSAGE_BUDGET_WARNING}
    else:
        return None
    return BudgetNotice(
        user_id=user_id,
        month=month,
        category=category,
        type=notice_type,
        spent=spent,
        amount=amount,
        sent=sent,
    )


def deliver_notice(
    notice: BudgetNotice, user: User, now: datetime, budgets: BudgetRepository, outbox: OutboxRepository
) -> None:
    """Desa l'avís a la bústia i el marca com a enviat aquell mes. Si falla, no en queda res.

    Si qui el rep té «Pressupostos» desactivat (US-38, §22.7), no es desa, però es marca
    igualment: com la resta d'avisos, el que no ha arribat no arriba més tard (NT-08).
    """
    message = send_budget_notice(user, notice.type, notice.category, notice.spent, notice.amount, now, outbox)
    try:
        budgets.set_notices_sent(notice.user_id, notice.month, notice.category, notice.sent)
    except Exception:
        outbox.remove(message)
        raise


def months_to_check(amounts: dict[str, dict[str, int | None]], checked: frozenset[str], current: str) -> list[str]:
    """Els mesos acabats que encara no s'han mirat, del més antic al més recent (§18.9).

    Comencen al primer mes en què l'usuari va tocar un pressupost: abans no en podia tenir
    cap. El mes actual no hi és, perquè encara no s'ha acabat.
    """
    entries = [month for by_month in amounts.values() for month in by_month]
    if not entries:
        return []
    months, month = [], min(entries)
    while month < current:
        if month not in checked:
            months.append(month)
        month = next_month(month)
    return months


def is_completed_month(month: str, amounts: dict[str, dict[str, int | None]], spent: dict[str, int]) -> bool:
    """Un mes amb almenys un pressupost vigent i cap categoria `exceeded` (§18.9).

    Es mira amb els pressupostos vigents aquell mes: un de tret abans d'acabar el mes no
    hi compta. Just el 100 % encara és complert, com a `level` (P117).
    """
    budgets = {category: amount_in_month(by_month, month) for category, by_month in amounts.items()}
    in_force = {category: amount for category, amount in budgets.items() if amount is not None}
    return bool(in_force) and all(spent.get(category, 0) <= amount for category, amount in in_force.items())


def give_budget_month_xp(
    user_id: int,
    accounts: AccountRepository,
    movements: MovementRepository,
    budgets: BudgetRepository,
    users: UserRepository,
    pots: PotRepository,
    xp_entries: XpRepository,
    atomic: Atomic,
    now: datetime | None = None,
) -> int:
    """+50 XP per cada mes complert que encara no s'havia mirat (US-35, criteri 7; §18.9).

    Es crida abans de respondre qualsevol ruta protegida, perquè la resposta ja porti els XP.
    Cada mes acabat es mira una sola vegada, doni XP o no. Si l'usuari no ha obert l'app en
    tot un mes, es miren tots els que falten. Torna quants mesos han donat XP.

    Primer una lectura fora de la transacció: la gran majoria de peticions no tenen cap mes
    per mirar, i així no obren cap transacció.
    """
    moment = now or now_madrid()
    current = month_of(moment)
    if not months_to_check(budgets.list_amounts(user_id), budgets.xp_checked_months(user_id), current):
        return 0
    return atomic.run(
        lambda: _give_budget_month_xp(user_id, moment, current, accounts, movements, budgets, users, pots, xp_entries)
    )


def _give_budget_month_xp(
    user_id: int,
    moment: datetime,
    current: str,
    accounts: AccountRepository,
    movements: MovementRepository,
    budgets: BudgetRepository,
    users: UserRepository,
    pots: PotRepository,
    xp_entries: XpRepository,
) -> int:
    """Dins de l'operació atòmica: es torna a llegir tot, i dues peticions alhora no donen
    els XP d'un mes dues vegades. Primer es llegeix i al final s'escriu (Firestore)."""
    amounts = budgets.list_amounts(user_id)
    months = months_to_check(amounts, budgets.xp_checked_months(user_id), current)
    if not months:
        return 0
    account_id = _account_id(user_id, accounts)
    completed = [
        month for month in months if is_completed_month(month, amounts, month_spending(account_id, month, movements))
    ]
    plan = xp_service.plan_budget_months(user_id, completed, users)

    undo: list[Callable[[], None]] = []
    try:
        result = xp_service.apply(plan, moment, users, pots, xp_entries, undo)
        # Queden per avisar (`notified` a False) i diuen si van fer pujar de nivell, perquè el
        # `pendingXp` d'Inici porti la celebració (§18.9, §20.8 i §20.13).
        if result.level_up:
            for entry in result.changes:
                xp_entries.set_level_up(entry.id, True)
        for month in months:
            budgets.set_xp_checked(user_id, month, True)
            undo.append(lambda month=month: budgets.set_xp_checked(user_id, month, False))
    except Exception:
        for undo_write in reversed(undo):
            undo_write()
        raise
    return len(completed)


def _account_id(user_id: int, accounts: AccountRepository) -> int:
    account = accounts.get_by_user(user_id)
    if account is None:
        # `current_user_id` ja rebutja els usuaris inexistents: és un error de programació.
        raise LookupError(f"L'usuari {user_id} no té compte principal")
    return account.id
