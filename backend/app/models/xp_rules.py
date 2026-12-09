"""Valors dels XP i dels nivells (US-23, criteri 2, i US-24, criteri 1; docs/api.md §20.11).

Tots els valors són en aquest fitxer, i els serveis només els llegeixen d'aquí:
canviar-ne un no demana tocar cap pantalla, perquè els avisos pinten els números
que arriben de l'API. El panell de l'administrador per canviar-los és l'EP-15.
"""

# XP de crear la primera guardiola (§20.4, P137).
FIRST_POT_XP = 50
# XP de cada aportació, a mà o automàtica, fins al màxim diari (P138).
CONTRIBUTION_XP = 10
# Aportacions que donen XP per dia natural de Madrid; les següents no en donen.
DAILY_CONTRIBUTIONS_WITH_XP = 3
# XP de l'aportació que fa arribar una guardiola a l'objectiu, un sol cop (P139).
GOAL_ACHIEVED_XP = 100
# Dies dins dels quals una retirada resta els XP de l'última aportació (P140).
WITHDRAWAL_WINDOW_DAYS = 7
# XP d'un mes amb tots els pressupostos complerts (US-35, §18.9).
BUDGET_MONTH_XP = 50
# XP mínims de cada nivell (§20.5). El nivell 1 comença a 0.
LEVEL_THRESHOLDS: dict[int, int] = {1: 0, 2: 100, 3: 250, 4: 450, 5: 700}
MAX_LEVEL = max(LEVEL_THRESHOLDS)


def level_for(total: int) -> int:
    """El nivell que toca per uns XP: el més alt amb el mínim `≤ total` (§20.5, NV-08).

    És aquí, al costat de la taula, perquè també el fa servir Firestore per llegir un
    usuari desat abans dels nivells. El nivell desat el decideix `xp_service`, que no
    el deixa baixar mai.
    """
    return max(level for level, minimum in LEVEL_THRESHOLDS.items() if minimum <= total)
