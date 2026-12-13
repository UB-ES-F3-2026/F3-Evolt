"""Divises, tipus de canvi i total en euros (US-25, docs/api.md §12.1 i §12.11).

Un sol mòdul per a la taula de divises i els càlculs que en depenen: la
conversió, el total i la comissió del canvi (T27.1, §12.7). La US-29 (canvi
sense comissió) el podrà ampliar sense tocar els serveis. Tot es calcula amb
enters, mai amb decimals.
"""

from dataclasses import dataclass
from datetime import datetime

# La divisa del compte principal (`Account`): no es desa com a subcompte (§12.11).
MAIN_CURRENCY = "EUR"
# L'`id` del compte principal a les respostes de multidivisa (§12.2).
MAIN_SUBACCOUNT_ID = "main"
# `rateBps` de l'euro: un cèntim d'euro val 1 cèntim d'euro × 10.000 (§12.1).
EURO_RATE_BPS = 10000
# Comissió del canvi (D2, §12.7): l'1,5 % (150 punts bàsics sobre 10.000) amb un
# mínim de 0,50 €, sempre. La paga l'origen, en la seva divisa.
COMMISSION_BPS = 150
BASIS_POINTS = 10000
MIN_COMMISSION_EURO_CENTS = 50
# Límit mensual sense comissió del client premium (US-29, §21.7): 5.000,00 € per mes
# natural de Madrid, en cèntims d'euro.
PREMIUM_MONTHLY_LIMIT = 500000


@dataclass(frozen=True)
class Currency:
    """Una divisa de la llista tancada (§12.1).

    - decimals: 2 si la unitat menor és el cèntim; 0 al JPY (iens sencers).
    - rate_bps: quants cèntims d'euro val una unitat menor, × 10.000.
    """

    code: str
    name: str
    symbol: str
    decimals: int
    rate_bps: int


# Llista tancada i tipus fixos, en l'ordre de la taula de §12.1 (P50). Són els de
# frontend/src/models/currency.ts: si en canvia un, s'ha de canviar també allà.
CURRENCIES: dict[str, Currency] = {
    currency.code: currency
    for currency in (
        Currency("EUR", "Euro", "€", 2, EURO_RATE_BPS),
        Currency("USD", "Dòlar nord-americà", "$", 2, 9123),
        Currency("GBP", "Lliura esterlina", "£", 2, 11680),
        Currency("CHF", "Franc suís", "CHF", 2, 10355),
        Currency("JPY", "Ien japonès", "¥", 0, 5700),
    )
}


def rate_bps(code: str) -> int:
    """El tipus fix d'una divisa de la llista. Un codi desconegut és KeyError."""
    return CURRENCIES[code].rate_bps


def round_half_up(numerator: int, denominator: int) -> int:
    """`arrodonir(n / d)` de §12.1: `⌊(2n + d) / (2d)⌋`, la meitat cap amunt.

    Només per a imports `≥ 0` i `d > 0`, que són els únics que surten als càlculs.
    """
    return (2 * numerator + denominator) // (2 * denominator)


def to_euro_cents(balance: int, code: str) -> int:
    """El valor aproximat en cèntims d'euro d'un saldo en la unitat menor de `code`."""
    return round_half_up(balance * rate_bps(code), EURO_RATE_BPS)


def to_euro_cents_rounded_up(amount: int, code: str) -> int:
    """El valor en cèntims d'euro d'un import en la unitat menor de `code`, arrodonit cap amunt.

    `⌈amount × rateBps / 10000⌉` (§21.1, P162): el pagament des dels euros es cobra
    amb aquesta xifra, així el que surt del compte en euros mai és menys del valor
    exacte del que qui rep rep («charged ≥ delivered»). Amb l'arrodoniment mig cap
    amunt de `to_euro_cents` es creava diners: 1 £ (1,168 ¢) es cobrava 1 ¢ i 6 $
    (5,4738 ¢), 5 ¢. El saldo dels comptes i els canvis continuen amb `to_euro_cents`
    (§12.1): allà l'arrodoniment el mana el contracte.
    """
    return -(-amount * rate_bps(code) // EURO_RATE_BPS)


def total_in_euros(balances: list[tuple[int, str]]) -> int:
    """«Total ≈ … €» (US-25, §12.1): cada compte s'arrodoneix per separat i es suma.

    `balances` són parells (saldo en unitat menor, codi de divisa).
    """
    return sum(to_euro_cents(balance, code) for balance, code in balances)


def convert(amount: int, from_code: str, to_code: str) -> int:
    """`amount` unitats menors de `from_code` en unitats menors de `to_code` (§12.1).

    `arrodonir(amount × rateBps[origen] / rateBps[destí])`. Exemple: `10000` € són
    `10961` $.
    """
    return round_half_up(amount * rate_bps(from_code), rate_bps(to_code))


def reaches_one_unit(amount: int, from_code: str, to_code: str) -> bool:
    """Si el convertit **exacte**, abans d'arrodonir, arriba a una unitat menor del destí.

    És la regla d'`AMOUNT_TOO_SMALL` (§12.7, pas 5): 0,01 $ són 0,9123 cèntims
    d'euro i no hi arriben, encara que arrodonits donarien 1.
    """
    return amount * rate_bps(from_code) >= rate_bps(to_code)


def minimum_commission(code: str) -> int:
    """La comissió mínima de 0,50 € en la unitat menor de `code`, arrodonida cap amunt.

    `⌈50 × 10000 / rateBps⌉` (§12.7): així mai val menys de 0,50 €. USD → `55`, JPY → `88`.
    """
    return -(-MIN_COMMISSION_EURO_CENTS * EURO_RATE_BPS // rate_bps(code))


def commission(amount: int, code: str) -> int:
    """La comissió d'un canvi de `amount` unitats menors de `code`, en la mateixa divisa.

    `max(arrodonir(amount × 150 / 10000), mínim[origen])` (§12.7). `10000` € → `150`;
    `1000` € → `50`, el mínim.
    """
    return max(round_half_up(amount * COMMISSION_BPS, BASIS_POINTS), minimum_commission(code))


def euro_amount(amount: int, code: str) -> int:
    """L'import en euros d'una operació que surt de `code`, per al límit premium (§21.7).

    És `to_euro_cents` amb el nom del domini: l'euro té `rate_bps` 10.000, així que
    `amount` si l'origen és l'EUR i, si no, `arrodonir(amount × rateBps[origen] / 10000)`.
    Una sola conversió, o el límit i el saldo podrien comptar euros diferents.
    """
    return to_euro_cents(amount, code)


def month_start(moment: datetime) -> datetime:
    """El dia 1 a les 00:00 del mes de `moment`, que ha de ser a `Europe/Madrid` (§21.7)."""
    return moment.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


@dataclass(frozen=True)
class PremiumQuote:
    """La comissió d'una operació del client premium i l'objecte `premium` (§21.7).

    - commission: en la unitat menor de l'origen.
    - remaining_this_month: el que li queda sense comissió **després** de l'operació (mai < 0).
    - over_limit: la part de l'operació que passa el límit, en cèntims d'euro (0 si no en passa).
    """

    commission: int
    monthly_limit: int
    remaining_this_month: int
    over_limit: int

    def as_wire_dict(self) -> dict[str, object]:
        """L'objecte `premium` de §21.7 en camelCase: l'ÚNIC lloc on es construeix (P158).

        El dict de la quote de §21.2 i la resposta de §21.8 el reben d'aquí, així
        les tres claus no es poden desviar entre rutes.
        """
        return {
            "monthlyLimit": self.monthly_limit,
            "remainingThisMonth": self.remaining_this_month,
            "overLimit": self.over_limit,
        }


def premium_quote(amount: int, code: str, used_this_month: int) -> PremiumQuote:
    """La comissió del client premium que ja ha gastat `used_this_month` del límit (§21.7, P157).

    Amb `E` l'import en euros i `R` el que queda sense comissió, la decisió té dos casos:
    - `E ≤ R`: `0`.
    - Si no, l'1,5 % de la part que passa el límit amb el mínim de l'origen. La part és
      `E − R` si l'origen és l'EUR, i `arrodonir(amount × (E − R) / E)` si no. Quan `R` ja
      és 0, la part és `E` i la base, `amount`: surt la comissió normal, sense cap cas a part.

    Exemple de la US-29: ha canviat 4.900 € i ara en canvia 300 € → `R = 10000`, la part
    que passa és `20000` i la comissió, `300`.
    """
    eur = euro_amount(amount, code)
    remaining = max(PREMIUM_MONTHLY_LIMIT - used_this_month, 0)
    over = max(eur - remaining, 0)
    if over == 0:
        fee = 0
    else:
        base = over if code == MAIN_CURRENCY else round_half_up(amount * over, eur)
        fee = commission(base, code)
    return PremiumQuote(
        commission=fee,
        monthly_limit=PREMIUM_MONTHLY_LIMIT,
        remaining_this_month=max(remaining - eur, 0),
        over_limit=over,
    )


def premium_commission(
    is_premium: bool, amount: int, code: str, used_this_month: int
) -> tuple[int, PremiumQuote | None]:
    """Quina comissió paga aquesta operació (§21.7), en la unitat menor de `code`.

    Únic propietari de la regla: `app.services.premium.commission_for` és
    l'embolcall que hi porta l'ús del mes, i el servei de canvi i el de
    transferència el criden tots dos, així la regla viu en un sol lloc. Pura:
    valors a dins, valors a fora, res de repositoris. Retorna la comissió i, si el
    client és premium, l'objecte `premium` de la resposta (§21.7); si no, `None`.
    """
    if is_premium:
        quote = premium_quote(amount, code, used_this_month)
        return quote.commission, quote
    return commission(amount, code), None
