"""Pressupostos mensuals per categoria (T35.1 · US-35, docs/api.md §18.6 i §18.12).

Funcions pures: el percentatge i el color de la barra a partir del que s'ha gastat i
del pressupost, i quin import val un mes. On es desen els pressupostos ho decideixen
els repositoris; quan s'envien els avisos, `services/budget_service.py`.
"""

BUDGET_LEVEL_NORMAL = "normal"
BUDGET_LEVEL_WARNING = "warning"
BUDGET_LEVEL_EXCEEDED = "exceeded"

# A partir del 80 % del pressupost la barra és taronja i surt l'avís (US-35, criteris 2 i 6).
WARNING_PERCENT = 80


def budget_percent(spent: int, amount: int) -> int:
    """`spent` respecte a `amount`, en % enter truncat (P117): amb el 79,6 % diu 79."""
    return 100 * spent // amount


def budget_level(spent: int, amount: int) -> str:
    """El color de la barra, amb els imports exactes, sense arrodonir (P117).

    Just el 100 % (`spent == amount`) encara és `warning`: no s'ha superat.
    """
    if spent > amount:
        return BUDGET_LEVEL_EXCEEDED
    if 100 * spent >= WARNING_PERCENT * amount:
        return BUDGET_LEVEL_WARNING
    return BUDGET_LEVEL_NORMAL


def amount_in_month(amounts: dict[str, int | None], month: str) -> int | None:
    """El pressupost que val un mes: el de l'entrada més recent d'aquell mes o d'abans (§18.12).

    `amounts` són les entrades d'una categoria per mes, p. ex. `{"2026-11": 3000,
    "2026-12": None}`; `None` vol dir que aquell mes es va treure. Els mesos `YYYY-MM`
    s'ordenen com les dates.
    """
    earlier = [entry for entry in amounts if entry <= month]
    return amounts[max(earlier)] if earlier else None
