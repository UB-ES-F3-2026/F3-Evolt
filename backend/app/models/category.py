"""Categories de les despeses (T33.2 · US-33, docs/api.md §18.1 i §18.2).

La llista és tancada i el seu ordre és el de la història: el mateix a tot arreu i el
que desempata quan un concepte té paraules clau de dues categories (P107, P109).
Quins moviments tenen categoria i la triada a mà els decideix `Movement`; aquí només
hi ha la regla automàtica, que fan servir el llistat, el detall, l'anàlisi i els
pressupostos sense copiar-la.
"""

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

# Paraules clau de la US-33 (criteri 2). `other` no en té.
CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    CATEGORY_FOOD: ("restaurant", "sopar", "dinar", "esmorzar", "menú", "cafeteria", "cafè", "fruiteria"),
    CATEGORY_TRANSPORT: ("taxi", "tren", "bitllet", "abonament", "bus", "metro", "gasolina"),
    CATEGORY_SHOPPING: ("supermercat", "botiga", "llibreria", "roba"),
    CATEGORY_HOME: ("lloguer", "llum", "aigua", "gas", "internet"),
    CATEGORY_LEISURE: ("cinema", "gimnàs", "concert", "entrades"),
}

# Es busquen com a part del concepte sense majúscules ni accents, com la cerca de §10.2.
_FOLDED_KEYWORDS = tuple(
    (category, tuple(fold_text(word) for word in CATEGORY_KEYWORDS[category]))
    for category in CATEGORIES
    if category in CATEGORY_KEYWORDS
)

# Sense paraula clau mana la icona (criteri 3). Aquestes tres icones es diuen com la seva
# categoria; la resta (`transfer` i `other`) van a `other`.
_ICON_CATEGORIES = frozenset({CATEGORY_FOOD, CATEGORY_TRANSPORT, CATEGORY_SHOPPING})


def automatic_category(concept: str, icon: str) -> str:
    """Categoria automàtica d'una despesa: primer la paraula clau i, si no n'hi ha, la icona.

    Guanya la primera categoria de la llista amb alguna paraula clau al concepte: per
    això «Gasolina» és `transport` encara que contingui «gas», que és de `home` (P109).
    """
    folded = fold_text(concept)
    for category, keywords in _FOLDED_KEYWORDS:
        if any(keyword in folded for keyword in keywords):
            return category
    return icon if icon in _ICON_CATEGORIES else CATEGORY_OTHER
