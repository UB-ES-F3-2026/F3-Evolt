"""Comissió del client premium llegint el seu ús del mes (US-29, docs/api.md §21.7).

El servei de canvi i el de transferència han de fer els dos el mateix abans de
cridar la regla: mirar si l'usuari és premium, llegir el que ja ha gastat del
límit aquest mes i passar-ho a `app.models.premium_commission`. Aquest mòdul és
aquest embolcall, una sola vegada, perquè les dues rutes no es puguin desviar.
"""

from datetime import datetime

from app.models import PremiumQuote, User, month_start, premium_commission
from app.repositories import PremiumUsageRepository


def commission_for(
    user: User | None,
    amount: int,
    code: str,
    date: datetime,
    usage: PremiumUsageRepository,
) -> tuple[int, PremiumQuote | None]:
    """La comissió d'una operació de `user` i l'objecte `premium` (§21.7).

    `amount` i `code` són l'import i la divisa de l'origen de l'operació. Per a
    l'estàndard (o sense usuari) ni tan sols es llegeix l'ús del mes: no el
    necessita. Retorna la comissió i, si el client és premium, l'objecte `premium`;
    si no, `None`.
    """
    is_premium = user is not None and user.is_premium
    used = usage.total_since(user.id, month_start(date)) if is_premium else 0
    return premium_commission(is_premium, amount, code, used)
