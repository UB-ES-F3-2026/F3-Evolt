"""Imports per als textos que escriu el backend (docs/api.md §13.7, §14.6 i §21.6).

La regla de format viu aquí una sola vegada: la fan servir el missatge del límit de
recàrrega i els avisos de la bústia simulada.
"""

from app.models.currency import CURRENCIES


def format_euros(cents: int) -> str:
    """Import en format català: `100000` → `"1.000,00 €"`, `2500` → `"25,00 €"`."""
    euros, rest = divmod(cents, 100)
    return f"{euros:,}".replace(",", ".") + f",{rest:02d} €"


def format_amount(amount: int, currency: str) -> str:
    """Import en la unitat menor d'una divisa, amb el símbol al final (§21.6, US-28 criteri 2).

    `2000` USD → `"20,00 $"`; el ien no té decimals: `2000` JPY → `"2.000 ¥"`.
    """
    info = CURRENCIES[currency]
    if info.decimals == 0:
        return f"{amount:,}".replace(",", ".") + f" {info.symbol}"
    units, rest = divmod(amount, 100)
    return f"{units:,}".replace(",", ".") + f",{rest:02d} {info.symbol}"
