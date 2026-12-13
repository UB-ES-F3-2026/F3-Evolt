"""Despeses d'un mes per categoria (T34.1 · US-34, docs/api.md §18.5).

Compten les despeses amb categoria: no hi ha els ingressos, les aportacions a
guardioles ni els canvis de divises, perquè `Movement.category` hi és `None` (§18.2).
Els pendents també compten, com al saldo (P36), i una despesa amb la categoria triada a
mà compta a la nova. No es desa res: es calcula a cada petició.
"""

from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime

from app.models import CATEGORIES, TYPE_EXPENSE, Movement, MovementFilters, now_madrid
from app.repositories import AccountRepository, MovementRepository
from app.services.errors import VALIDATION_ERROR, ApiError
from app.services.months import is_available, month_days, month_of, oldest_month, previous_month


@dataclass(frozen=True)
class CategorySpending:
    category: str
    amount: int
    percent_of_total: int
    # `None` si la categoria no va tenir cap despesa el mes anterior.
    change_percent: int | None


@dataclass(frozen=True)
class MonthAnalysis:
    """La resposta de `GET /api/analysis`. La forma JSON la decideix el router."""

    month: str
    previous_month: str
    is_current_month: bool
    is_oldest_month: bool
    total: int
    # `None` si el mes anterior no té despeses («Sense despeses a …»).
    change_percent: int | None
    categories: list[CategorySpending]


def percent_of_total(amount: int, total: int) -> int:
    """`amount` respecte a `total`, en % enter, els mitjos cap amunt (P113).

    Amb enters, com el progrés de la US-20: `round()` arrodoniria 62,5 a 62.
    """
    return (200 * amount + total) // (2 * total)


def change_percent(current: int, previous: int) -> int | None:
    """Variació en % enter amb signe, els mitjos lluny del zero (P113).

    Es calcula amb el valor absolut perquè −2,5 % doni −3 %, com +2,5 % dona +3 %.
    `None` si el mes anterior no té despeses: no hi ha res amb què comparar.
    """
    if previous == 0:
        return None
    difference = current - previous
    sign = (difference > 0) - (difference < 0)
    return sign * ((200 * abs(difference) + previous) // (2 * previous))


def spending_by_category(movements: Iterable[Movement]) -> Counter[str]:
    """Cèntims gastats per categoria. Els moviments sense categoria no compten."""
    spent: Counter[str] = Counter()
    for movement in movements:
        if movement.category is not None:
            spent[movement.category] += movement.amount
    return spent


def month_spending(account_id: int, month: str, movements: MovementRepository) -> Counter[str]:
    """Cèntims gastats aquell mes per categoria, amb els pendents (§18.5).

    L'únic lloc que diu què és «el que s'ha gastat un mes»: el fan servir l'anàlisi i els
    pressupostos (T35.1, §18.6), que no el copien.
    """
    first_day, last_day = month_days(month)
    filters = MovementFilters(date_from=first_day, date_to=last_day, type=TYPE_EXPENSE)
    return spending_by_category(movements.list_matching(account_id, filters))


def ordered_categories(spent: Counter[str]) -> list[str]:
    """De la que més ha gastat a la que menys; si empaten, en l'ordre de §18.1 (P113)."""
    return sorted(spent, key=lambda category: (-spent[category], CATEGORIES.index(category)))


def analyse_month(
    user_id: int,
    month: str | None,
    accounts: AccountRepository,
    movements: MovementRepository,
    now: datetime | None = None,
) -> MonthAnalysis:
    """Despeses del mes demanat (per defecte, l'actual) i la variació respecte a l'anterior.

    Un mes futur o més antic que el cinquè anterior → VALIDATION_ERROR, sense codi propi
    (P114). El format `YYYY-MM` ja el comprova el router.
    """
    current = month_of(now or now_madrid())
    month = month or current
    if not is_available(month, current):
        raise ApiError(VALIDATION_ERROR)

    account = accounts.get_by_user(user_id)
    if account is None:
        # `current_user_id` ja rebutja els usuaris inexistents: és un error de programació.
        raise LookupError(f"L'usuari {user_id} no té compte principal")

    previous = previous_month(month)
    spent = month_spending(account.id, month, movements)
    spent_before = month_spending(account.id, previous, movements)

    total = sum(spent.values())
    return MonthAnalysis(
        month=month,
        previous_month=previous,
        is_current_month=month == current,
        is_oldest_month=month == oldest_month(current),
        total=total,
        change_percent=change_percent(total, sum(spent_before.values())),
        categories=[
            CategorySpending(
                category=category,
                amount=spent[category],
                percent_of_total=percent_of_total(spent[category], total),
                change_percent=change_percent(spent[category], spent_before[category]),
            )
            for category in ordered_categories(spent)
        ],
    )
