"""Mesos naturals a Madrid (docs/api.md §18.5, §18.6 i §18.12).

Un mes és el text `YYYY-MM` de l'API. Ho fan servir l'anàlisi (T34.1 · US-34) i els
pressupostos (T35.1 · US-35): quin mes és una data, el mes anterior i el següent, els dies
d'un mes, el seu nom i quins mesos es poden demanar. Són funcions pures: «ara» el passa qui
les crida.
"""

import calendar
from datetime import date, datetime

from app.models import MADRID_TZ

# Es pot demanar el mes actual i els 5 anteriors (US-34, assumptes; P114).
MONTHS_BEFORE_CURRENT = 5

# En minúscula, com van dins d'una frase: «Pressupostos complerts a novembre» (§18.9).
MONTH_NAMES = (
    "gener",
    "febrer",
    "març",
    "abril",
    "maig",
    "juny",
    "juliol",
    "agost",
    "setembre",
    "octubre",
    "novembre",
    "desembre",
)


def month_of(moment: datetime) -> str:
    """El mes d'una data, en hora de Madrid, també amb el canvi d'hora (AN-12)."""
    return moment.astimezone(MADRID_TZ).strftime("%Y-%m")


def months_before(month: str, count: int) -> str:
    """El mes que hi ha `count` mesos abans: `months_before("2026-01", 1)` → `"2025-12"`."""
    year, number = _parts(month)
    year, index = divmod(year * 12 + number - 1 - count, 12)
    return f"{year:04d}-{index + 1:02d}"


def previous_month(month: str) -> str:
    return months_before(month, 1)


def next_month(month: str) -> str:
    return months_before(month, -1)


def month_name(month: str) -> str:
    """El nom del mes en català i en minúscula: `"2026-11"` → `"novembre"`."""
    return MONTH_NAMES[_parts(month)[1] - 1]


def oldest_month(current: str) -> str:
    """El mes més antic que es pot demanar: el cinquè abans del mes actual."""
    return months_before(current, MONTHS_BEFORE_CURRENT)


def is_available(month: str, current: str) -> bool:
    """Si es pot demanar: ni futur ni més antic que `oldest_month` (P114).

    El text `YYYY-MM` amb zeros a l'esquerra s'ordena com les dates.
    """
    return oldest_month(current) <= month <= current


def month_days(month: str) -> tuple[date, date]:
    """El primer i l'últim dia del mes, per filtrar els moviments per dies de Madrid."""
    year, number = _parts(month)
    return date(year, number, 1), date(year, number, calendar.monthrange(year, number)[1])


def _parts(month: str) -> tuple[int, int]:
    year, number = month.split("-")
    return int(year), int(number)
