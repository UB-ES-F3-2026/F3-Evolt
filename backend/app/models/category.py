"""Categories de les despeses (T33.2 · US-33, docs/api.md §18.1 i §18.2).

La llista és tancada i el seu ordre és el de la història: el mateix a tot arreu i el
que desempata quan un concepte té paraules clau de dues categories (P107, P109).
Quins moviments tenen categoria i la triada a mà els decideix `Movement`; aquí només
hi ha la regla automàtica, que fan servir el llistat, el detall, l'anàlisi i els
pressupostos sense copiar-la.
"""

import re

from app.models.text import fold_text

CATEGORY_FOOD = "food"
CATEGORY_TRANSPORT = "transport"
CATEGORY_SHOPPING = "shopping"
CATEGORY_HOME = "home"
CATEGORY_LEISURE = "leisure"
CATEGORY_OTHER = "other"

CATEGORIES = (
    CATEGORY_FOOD,
    CATEGORY_TRANSPORT,
    CATEGORY_SHOPPING,
    CATEGORY_HOME,
    CATEGORY_LEISURE,
    CATEGORY_OTHER,
)

# Nom de cada categoria a la pantalla i als avisos de pressupost (§18.1 i §18.8).
CATEGORY_NAMES: dict[str, str] = {
    CATEGORY_FOOD: "Menjar",
    CATEGORY_TRANSPORT: "Transport",
    CATEGORY_SHOPPING: "Compres",
    CATEGORY_HOME: "Casa",
    CATEGORY_LEISURE: "Oci",
    CATEGORY_OTHER: "Altres",
}

# El nom amb «de» o «d'», per als avisos de pressupost (columna «Als avisos» de §18.1).
CATEGORY_NAMES_WITH_OF: dict[str, str] = {
    CATEGORY_FOOD: "de Menjar",
    CATEGORY_TRANSPORT: "de Transport",
    CATEGORY_SHOPPING: "de Compres",
    CATEGORY_HOME: "de Casa",
    CATEGORY_LEISURE: "d'Oci",
    CATEGORY_OTHER: "d'Altres",
}

# Paraules clau de la US-33 (criteri 2). `other` no en té.
CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    CATEGORY_FOOD: ("restaurant", "sopar", "dinar", "esmorzar", "menú", "cafeteria", "cafè", "fruiteria"),
    CATEGORY_TRANSPORT: ("taxi", "tren", "bitllet", "abonament", "bus", "metro", "gasolina"),
    CATEGORY_SHOPPING: ("supermercat", "botiga", "llibreria", "roba"),
    CATEGORY_HOME: ("lloguer", "llum", "aigua", "gas", "internet"),
    CATEGORY_LEISURE: ("cinema", "gimnàs", "concert", "entrades"),
}

# Es comparen amb les paraules senceres del concepte, sense majúscules ni accents (P109,
# decisió del PO del 29/11): així «Entrenament» no és transport per «tren».
_FOLDED_KEYWORDS = tuple(
    (category, frozenset(fold_text(word) for word in CATEGORY_KEYWORDS[category]))
    for category in CATEGORIES
    if category in CATEGORY_KEYWORDS
)

# Una paraula és un tros de lletres i xifres entre espais i signes: «d'avió» → «d», «avio».
_WORD = re.compile(r"\w+")

# Sense paraula clau mana la icona (criteri 3). Aquestes tres icones es diuen com la seva
# categoria; la resta (`transfer` i `other`) van a `other`.
_ICON_CATEGORIES = frozenset({CATEGORY_FOOD, CATEGORY_TRANSPORT, CATEGORY_SHOPPING})


def automatic_category(concept: str, icon: str) -> str:
    """Categoria automàtica d'una despesa: primer la paraula clau i, si no n'hi ha, la icona.

    Guanya la primera categoria de la llista amb alguna paraula clau entre les paraules
    del concepte (P109). Una paraula clau dins d'una paraula més llarga no compta.
    """
    words = set(_WORD.findall(fold_text(concept)))
    for category, keywords in _FOLDED_KEYWORDS:
        if words & keywords:
            return category
    return icon if icon in _ICON_CATEGORIES else CATEGORY_OTHER
