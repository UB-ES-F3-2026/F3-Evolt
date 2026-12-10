"""Enviar diners a un altre usuari (T14.1 · US-14, docs/api.md §13.4, §13.5 i §13.9),
també en divisa des del subcompte (T28.2 · US-28, §21.1 a §21.6) i des dels euros
(T42.1 · US-42, §21.3 amb `source: "main"`).

Ordre de les validacions (s'aturen al primer error, P70 i §21.3):
  1. Format del cos → el router, VALIDATION_ERROR.
  2. El destinatari no existeix o està pendent → RECIPIENT_NOT_FOUND.
  3. El destinatari és l'usuari de la sessió → SELF_TRANSFER.
  4. En divisa: qui envia no té cap subcompte en aquesta divisa → SUBACCOUNT_NOT_FOUND.
  5. `amount ≤ 0` → INVALID_AMOUNT.
  6. Més que el saldo de l'origen → INSUFFICIENT_BALANCE (euros) o
     INSUFFICIENT_SUBACCOUNT_BALANCE (subcompte).
  7. Enviat avui + import en euros > límit diari → TRANSFER_LIMIT_EXCEEDED. El límit
     compta l'import en euros SENSE la comissió (§21.5, P155).
  8. Només amb `source: "main"`: el càrrec calculat ara ja no és l'`expectedCharge`
     confirmat → QUOTE_CHANGED (409, US-42 criteri 7), amb `details.quote` = el dict
     de `quote_as_dict` per a la quote nova.

Tot o res: es valida tot abans d'escriure, i les escriptures (dos saldos, dos
moviments o entrades d'historial, l'ús premium si el pagament surt dels euros i dos
avisos) es fan totes o cap, com l'aportació (`pot_service.contribute`).
"""

import threading
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import datetime

from app.models import (
    KIND_TRANSFER_IN,
    KIND_TRANSFER_OUT,
    MADRID_TZ,
    MAIN_CURRENCY,
    MAIN_SUBACCOUNT_ID,
    TYPE_EXPENSE,
    TYPE_INCOME,
    Fx,
    Movement,
    PremiumQuote,
    Subaccount,
    User,
    month_start,
    now_madrid,
    premium_commission,
    rate_bps,
)
from app.models.currency import to_euro_cents
from app.repositories import (
    AccountRepository,
    MovementRepository,
    OutboxRepository,
    PremiumUsageRepository,
    SubaccountRepository,
    UserRepository,
)
from app.services.errors import (
    INSUFFICIENT_BALANCE,
    INSUFFICIENT_SUBACCOUNT_BALANCE,
    INVALID_AMOUNT,
    QUOTE_CHANGED,
    RECIPIENT_NOT_FOUND,
    SELF_TRANSFER,
    SUBACCOUNT_NOT_FOUND,
    TRANSFER_LIMIT_EXCEEDED,
    VALIDATION_ERROR,
    ApiError,
)
from app.services.notifications import send_transfer_received, send_transfer_sent
from app.services.subaccount_service import AccountInCurrency
from app.services.user_search import UserSummary, find_active_user

# US-14 i §13.5: com a màxim 1.000,00 € enviats per dia natural a Madrid. Arribar just
# al límit està permès. És una regla diferent del límit de recàrrega (P71), encara que
# avui valguin el mateix: per això té la seva pròpia constant.
MAX_DAILY_TRANSFER = 100_000

# Concepte quan qui envia no n'escriu cap (P72).
TRANSFER_SENT_CONCEPT = "Transferència enviada"
TRANSFER_RECEIVED_CONCEPT = "Transferència rebuda"
TRANSFER_ICON = "transfer"

# Origen d'un pagament en divisa (§21.1).
SOURCE_SUBACCOUNT = "subaccount"
SOURCE_MAIN = "main"

# Dos enviaments alhora podrien llegir el mateix saldo o el mateix límit. El router
# ja ho fa dins d'`atomic.run(...)`; el pany protegeix també les crides directes al
# servei, com a l'aportació.
_TRANSFER_LOCK = threading.RLock()


@dataclass(frozen=True)
class TransferResult:
    """Resultat de l'enviament. La forma JSON la decideix el router.

    `movement` és el moviment del compte en euros de qui envia; None si paga des
    d'un subcompte (§21.3). `from_account` és l'origen amb el saldo nou.
    """

    balance: int
    movement: Movement | None
    recipient: UserSummary
    from_account: AccountInCurrency


@dataclass(frozen=True)
class TransferQuote:
    """Les xifres de `GET /api/transfers/quote` (§21.2).

    `premium`, per al client premium, és l'objecte de §21.7 calculat **com si el
    pagament vingués dels euros**, sigui quin sigui l'`source` final (§21.2 ho
    defineix sense cap condició d'origen); `None` per a l'estàndard.
    """

    currency: str
    amount: int
    rate_bps: int
    eur_amount: int
    source: str | None
    subaccount_balance: int
    commission: int
    charge: int
    premium: PremiumQuote | None = None


def display_name(user: User) -> str:
    """Nom visible d'un usuari: el `name` o, si no en té, `@username` (§13.4, P35)."""
    return user.name or f"@{user.visible_username}"


def remaining_today(
    user_id: int,
    accounts: AccountRepository,
    movements: MovementRepository,
    subaccounts: SubaccountRepository,
    now: datetime,
) -> int:
    """El que l'usuari encara pot enviar avui, en cèntims; mai menys de 0 (§13.5 i §21.5).

    Suma els enviaments en euros i l'import en euros dels pagaments des dels subcomptes.
    """
    account = _account_of(user_id, accounts)
    today = now.astimezone(MADRID_TZ).date()
    sent = movements.sum_transfers_sent_on_day(account.id, today)
    sent += subaccounts.sum_transfers_sent_on_day(user_id, today)
    return max(0, MAX_DAILY_TRANSFER - sent)


def quote_transfer(
    user_id: int,
    currency: str,
    amount: int,
    accounts: AccountRepository,
    subaccounts: SubaccountRepository,
    *,
    users: UserRepository,
    usage: PremiumUsageRepository,
    now: datetime | None = None,
    source: str | None = None,
) -> TransferQuote:
    """Les xifres d'«Enviar» i «Confirmar» d'un pagament en divisa (§21.2). No canvia res.

    `currency` ja és un codi diferent d'EUR (el router respon VALIDATION_ERROR si no).
    Des del subcompte no hi ha comissió (§21.1 «Comissió: Cap», US-28 criteri 3): la comissió
    de §12.7 només es paga quan el pagament es cobreix dels euros del compte principal.
    `premium` es calcula sempre com si el pagament vingués dels euros, també quan
    l'origen acaba sent el subcompte o `null` (§21.2 ho defineix sense condició
    d'origen: la pantalla el mostra abans de triar origen).

    `source` fixa l'origen de la cotització en lloc de triar-lo automàticament
    (`None`, el comportament del GET). Amb `SOURCE_MAIN` les xifres són sempre les
    del pagament des dels euros: comissió i càrrec sense posar-los a zero pel
    subcompte i `source = "main"` encara que el subcompte en cobreixi l'import. Existeix per al
    pas 8 de §21.3: QUOTE_CHANGED ha de re-cotitzar el pagament que el client ha
    confirmat des dels euros (PM-11), sense canviar d'origen (§21.1, P149) ni
    retornar un `charge` igual a l'`expectedCharge` confirmat. Qualsevol altre
    valor no admès és un error de programació.
    """
    if source is not None and source != SOURCE_MAIN:
        # Només cotitzem des dels euros o amb selecció automàtica (§21.1, §21.3).
        raise ValueError("source només admet None o SOURCE_MAIN")
    subaccount = _subaccount_in(user_id, currency, subaccounts)
    if amount <= 0:
        raise ApiError(INVALID_AMOUNT)
    date = now or now_madrid()
    eur_amount = to_euro_cents(amount, currency)
    fee, premium = _main_commission(_user(user_id, users), eur_amount, date, usage)
    charge = eur_amount + fee
    if source == SOURCE_MAIN:
        # Origen demanat: les xifres són les del pagament des dels euros, sense
        # autoselecció ni canvi d'origen (P149).
        quote_source = SOURCE_MAIN
    elif amount <= subaccount.balance:
        quote_source, fee, charge = SOURCE_SUBACCOUNT, 0, eur_amount
    elif charge <= _account_of(user_id, accounts).balance:
        quote_source = SOURCE_MAIN
    else:
        # Ni el subcompte ni els euros en tenen prou: `charge` conserva les xifres
        # amb comissió, que són les que la pantalla ha de mostrar (PE-06).
        quote_source = None
    return TransferQuote(
        currency=currency,
        amount=amount,
        rate_bps=rate_bps(currency),
        eur_amount=eur_amount,
        source=quote_source,
        subaccount_balance=subaccount.balance,
        commission=fee,
        charge=charge,
        premium=premium,
    )


def quote_as_dict(quote: TransferQuote) -> dict[str, object]:
    """La forma JSON de la quote (§21.2), en camelCase: l'ÚNIC lloc on es construeix.

    Per què al servei: `POST /api/transfers` llança QUOTE_CHANGED des del servei amb
    `details.quote` = aquest dict (§21.3, pas 8) i el servei no pot importar routers;
    el router construeix la seva resposta amb aquest mateix dict (`model_validate`),
    i així la resposta i l'error no poden divergir (un test els compara).
    """
    premium: dict[str, object] | None = None
    if quote.premium is not None:
        premium = {
            "monthlyLimit": quote.premium.monthly_limit,
            "remainingThisMonth": quote.premium.remaining_this_month,
            "overLimit": quote.premium.over_limit,
        }
    return {
        "currency": quote.currency,
        "amount": quote.amount,
        "rateBps": quote.rate_bps,
        "eurAmount": quote.eur_amount,
        "source": quote.source,
        "subaccountBalance": quote.subaccount_balance,
        "commission": quote.commission,
        "charge": quote.charge,
        "premium": premium,
    }


def _main_commission(
    user: User, eur_amount: int, date: datetime, usage: PremiumUsageRepository
) -> tuple[int, PremiumQuote | None]:
    """La comissió d'un pagament des dels euros i l'objecte `premium` (§21.7).

    La regla viu a `app.models.premium_commission`, propietari únic per al canvi i
    per a la transferència (com `exchange_service._commission`): per a l'estàndard
    ni tan sols es llegeix l'ús del mes, no el necessita. Aquests pagaments sempre
    venen de l'EUR, per això `code=MAIN_CURRENCY`.
    """
    used = usage.total_since(user.id, month_start(date)) if user.is_premium else 0
    return premium_commission(user.is_premium, eur_amount, MAIN_CURRENCY, used)


def send_money(
    sender_id: int,
    to_user_id: str,
    amount: int,
    concept: str | None,
    users: UserRepository,
    accounts: AccountRepository,
    movements: MovementRepository,
    outbox: OutboxRepository,
    subaccounts: SubaccountRepository,
    now: datetime | None = None,
    currency: str = MAIN_CURRENCY,
    source: str | None = None,
    *,
    expected_charge: int | None = None,
    usage: PremiumUsageRepository | None = None,
) -> TransferResult:
    """Passa `amount` del compte de qui envia al de qui rep (§13.4 i §21.3).

    Tres modes (§21.1):
      - Sense `currency` (o amb EUR): `amount` són cèntims d'euro i surten del compte
        en euros (§13.4).
      - Divisa amb `source: "subaccount"`: `amount` és en la unitat menor de la divisa
        i surt del subcompte, sense comissió (US-28).
      - Divisa amb `source: "main"`: `amount` surt dels euros, convertit i amb la
        comissió (US-42, T42.1). Només es comprova l'origen triat: el saldo del
        subcompte no es mira mai, encara que n'hi hagi un (P149).

    `now` permet fixar el moment als tests. Enviar o rebre no toca l'XP.
    """
    clean_concept = concept.strip() if concept else ""
    with _TRANSFER_LOCK:
        recipient = find_active_user(to_user_id, users)
        if recipient is None:
            raise ApiError(RECIPIENT_NOT_FOUND)
        if recipient.id == sender_id:
            raise ApiError(SELF_TRANSFER)
        if currency != MAIN_CURRENCY:
            if source == SOURCE_MAIN:
                return _send_from_main(
                    sender_id, recipient, amount, clean_concept, currency, expected_charge, usage,
                    users, accounts, movements, outbox, subaccounts, now,
                )
            if source != SOURCE_SUBACCOUNT:
                # Pagar des dels euros (US-42, T42.1) o res: qualsevol altre valor no existeix (§21.3, pas 1).
                raise ApiError(VALIDATION_ERROR)
            return _send_from_subaccount(
                sender_id, recipient, amount, clean_concept, currency, users, accounts, movements, outbox,
                subaccounts, now,
            )
        if amount <= 0:
            raise ApiError(INVALID_AMOUNT)

        sender = _user(sender_id, users)
        sender_account = _account_of(sender_id, accounts)
        recipient_account = _account_of(recipient.id, accounts)
        if amount > sender_account.balance:
            raise ApiError(INSUFFICIENT_BALANCE)

        date = now or now_madrid()
        left_today = remaining_today(sender_id, accounts, movements, subaccounts, date)
        if amount > left_today:
            raise ApiError(TRANSFER_LIMIT_EXCEEDED, details={"remainingToday": left_today})

        sender_name = display_name(sender)
        recipient_name = display_name(recipient)
        sender_balance = sender_account.balance
        recipient_balance = recipient_account.balance

        # Cada escriptura feta deixa aquí com es desfà. Si una falla, es desfan les
        # anteriors, de l'última a la primera, abans de deixar sortir l'error. Els avisos
        # van al final. Amb Firestore tot és una transacció; en memòria, si falla l'avís a
        # qui rep, també es treu el de qui envia (revisió de la #213).
        undo: list[Callable[[], None]] = []
        try:
            sent = movements.add(
                account_id=sender_account.id,
                amount=amount,
                concept=clean_concept or TRANSFER_SENT_CONCEPT,
                date=date,
                type=TYPE_EXPENSE,
                icon=TRANSFER_ICON,
                kind=KIND_TRANSFER_OUT,
                counterparty=recipient_name,
            )
            undo.append(lambda: movements.remove(sent))
            received = movements.add(
                account_id=recipient_account.id,
                amount=amount,
                concept=clean_concept or TRANSFER_RECEIVED_CONCEPT,
                date=date,
                type=TYPE_INCOME,
                icon=TRANSFER_ICON,
                kind=KIND_TRANSFER_IN,
                counterparty=sender_name,
            )
            undo.append(lambda: movements.remove(received))
            accounts.set_balance(sender_id, sender_balance - amount)
            undo.append(lambda: accounts.set_balance(sender_id, sender_balance))
            accounts.set_balance(recipient.id, recipient_balance + amount)
            undo.append(lambda: accounts.set_balance(recipient.id, recipient_balance))
            notice = send_transfer_sent(sender, recipient_name, amount, date, outbox)
            undo.append(lambda: outbox.remove(notice))
            send_transfer_received(recipient, sender_name, amount, clean_concept or None, date, outbox)
        except Exception:
            for undo_write in reversed(undo):
                undo_write()
            raise

        new_balance = sender_balance - amount
        return TransferResult(
            balance=new_balance,
            movement=sent,
            recipient=UserSummary.from_user(recipient),
            from_account=_main_in_euros(new_balance),
        )


def _send_from_subaccount(
    sender_id: int,
    recipient: User,
    amount: int,
    clean_concept: str,
    currency: str,
    users: UserRepository,
    accounts: AccountRepository,
    movements: MovementRepository,
    outbox: OutboxRepository,
    subaccounts: SubaccountRepository,
    now: datetime | None,
) -> TransferResult:
    """Pagament en divisa des del subcompte (US-28, §21.3 amb `source: "subaccount"`).

    Surt l'import exacte del subcompte, sense comissió. Qui rep el rep al seu subcompte
    d'aquella divisa si en té, i si no, al compte en euros al tipus de canvi (§21.4).
    El límit diari compta l'import en euros (§21.5). Es crida amb `_TRANSFER_LOCK`.
    """
    origin = _subaccount_in(sender_id, currency, subaccounts)
    if amount <= 0:
        raise ApiError(INVALID_AMOUNT)
    if amount > origin.balance:
        raise ApiError(
            INSUFFICIENT_SUBACCOUNT_BALANCE,
            message=f"No tens prou saldo en {currency}.",
            details={"currency": currency},
        )

    eur_amount = to_euro_cents(amount, currency)
    date = now or now_madrid()
    left_today = remaining_today(sender_id, accounts, movements, subaccounts, date)
    if eur_amount > left_today:
        raise ApiError(TRANSFER_LIMIT_EXCEEDED, details={"remainingToday": left_today})

    # Totes les lectures abans de la primera escriptura: amb Firestore és una regla
    # de les transaccions.
    sender = _user(sender_id, users)
    sender_balance = _account_of(sender_id, accounts).balance
    destination = next((sub for sub in subaccounts.list_by_user(recipient.id) if sub.currency == currency), None)
    recipient_account = _account_of(recipient.id, accounts) if destination is None else None
    sender_name = display_name(sender)
    recipient_name = display_name(recipient)
    # Saldos d'abans, copiats: en memòria, `set_balance` canvia l'objecte que tenim aquí.
    origin_balance = origin.balance
    destination_balance = destination.balance if destination is not None else 0
    new_origin_balance = origin_balance - amount

    undo: list[Callable[[], None]] = []
    try:
        sent = subaccounts.add_movement(
            subaccount_id=origin.id,
            amount=amount,
            concept=clean_concept or TRANSFER_SENT_CONCEPT,
            date=date,
            type=TYPE_EXPENSE,
            counterparty=recipient_name,
            kind=KIND_TRANSFER_OUT,
            user_id=sender_id,
            eur_amount=eur_amount,
        )
        undo.append(lambda: subaccounts.remove_movement(sent))
        received_concept = clean_concept or TRANSFER_RECEIVED_CONCEPT
        if destination is not None:
            received_entry = subaccounts.add_movement(
                subaccount_id=destination.id,
                amount=amount,
                concept=received_concept,
                date=date,
                type=TYPE_INCOME,
                counterparty=sender_name,
                kind=KIND_TRANSFER_IN,
                user_id=recipient.id,
            )
            undo.append(lambda: subaccounts.remove_movement(received_entry))
        else:
            received = movements.add(
                account_id=recipient_account.id,
                amount=eur_amount,
                concept=received_concept,
                date=date,
                type=TYPE_INCOME,
                icon=TRANSFER_ICON,
                kind=KIND_TRANSFER_IN,
                counterparty=sender_name,
            )
            undo.append(lambda: movements.remove(received))
        subaccounts.set_balance(origin.id, new_origin_balance)
        undo.append(lambda: subaccounts.set_balance(origin.id, origin_balance))
        if destination is not None:
            subaccounts.set_balance(destination.id, destination_balance + amount)
            undo.append(lambda: subaccounts.set_balance(destination.id, destination_balance))
        else:
            recipient_balance = recipient_account.balance
            accounts.set_balance(recipient.id, recipient_balance + eur_amount)
            undo.append(lambda: accounts.set_balance(recipient.id, recipient_balance))
        notice = send_transfer_sent(sender, recipient_name, amount, date, outbox, currency=currency)
        undo.append(lambda: outbox.remove(notice))
        send_transfer_received(
            recipient, sender_name, amount, clean_concept or None, date, outbox, currency=currency
        )
    except Exception:
        for undo_write in reversed(undo):
            undo_write()
        raise

    return TransferResult(
        balance=sender_balance,
        movement=None,
        recipient=UserSummary.from_user(recipient),
        from_account=replace(AccountInCurrency.from_subaccount(origin), balance=new_origin_balance),
    )


def _send_from_main(
    sender_id: int,
    recipient: User,
    amount: int,
    clean_concept: str,
    currency: str,
    expected_charge: int | None,
    usage: PremiumUsageRepository | None,
    users: UserRepository,
    accounts: AccountRepository,
    movements: MovementRepository,
    outbox: OutboxRepository,
    subaccounts: SubaccountRepository,
    now: datetime | None,
) -> TransferResult:
    """Pagament en divisa carregat als euros (US-42, §21.3 amb `source: "main"`).

    Surt `import + comissió` del compte en euros (§21.1). Qui rep el rep al seu
    subcompte d'aquella divisa si en té, i si no, al compte en euros al tipus de
    canvi (§21.4). El límit diari compta l'import en euros sense la comissió
    (§21.5, P155). Es crida amb `_TRANSFER_LOCK`.
    """
    if usage is None or expected_charge is None:
        # El router sempre els passa amb `source: "main"` (§21.3, pas 1): arribar
        # aquí sense ells és un error de programació → INTERNAL_ERROR. Les peticions
        # de diners (`money_request_service`) només transfereixen euros i mai arriben.
        raise LookupError("source main necessita expected_charge i usage")

    # Pas 4: qui envia ha de TENIR un subcompte en la divisa, però el seu saldo no
    # es mira mai quan es paga des dels euros (§21.1, P149). Pas 5:
    _subaccount_in(sender_id, currency, subaccounts)
    if amount <= 0:
        raise ApiError(INVALID_AMOUNT)

    date = now or now_madrid()
    sender = _user(sender_id, users)
    sender_account = _account_of(sender_id, accounts)
    eur_amount = to_euro_cents(amount, currency)
    fee, _ = _main_commission(sender, eur_amount, date, usage)
    charge = eur_amount + fee

    # Pas 6: l'origen triat és el compte en euros; el subcompte no el comprovem (P149).
    if charge > sender_account.balance:
        raise ApiError(INSUFFICIENT_BALANCE)

    # Pas 7: pel límit diari compta l'import en euros SENSE la comissió (§21.5, P155),
    # per això `eur_amount` i no `charge`.
    left_today = remaining_today(sender_id, accounts, movements, subaccounts, date)
    if eur_amount > left_today:
        raise ApiError(TRANSFER_LIMIT_EXCEEDED, details={"remainingToday": left_today})

    # Pas 8: la pantalla ha confirmat un càrrec; si ha canviat (un canvi entremig, el
    # límit premium que es mou), res no es mou i la repintem (US-42 criteri 7). La
    # quote nova es cotitza per l'origen que el client ha confirmat, els euros
    # (`source=SOURCE_MAIN`): §21.3 pas 8 / PM-11. Així la pantalla pot mostrar el
    # nou càrrec («Se't descomptaran …») i l'usuari ho reconfirma; l'origen mai no
    # es canvia pel seu compte (§21.1, P149).
    if charge != expected_charge:
        quote = quote_transfer(
            sender_id, currency, amount, accounts, subaccounts, users=users, usage=usage, now=date,
            source=SOURCE_MAIN,
        )
        raise ApiError(QUOTE_CHANGED, details={"quote": quote_as_dict(quote)})

    # Totes les lectures abans de la primera escriptura: amb Firestore és una regla
    # de les transaccions.
    destination = next((sub for sub in subaccounts.list_by_user(recipient.id) if sub.currency == currency), None)
    recipient_account = _account_of(recipient.id, accounts) if destination is None else None
    sender_name = display_name(sender)
    recipient_name = display_name(recipient)
    # Saldos d'abans, copiats: en memòria, `set_balance` canvia l'objecte que tenim aquí.
    sender_balance = sender_account.balance
    destination_balance = destination.balance if destination is not None else 0
    recipient_balance = recipient_account.balance if recipient_account is not None else 0

    # Cada escriptura feta deixa aquí com es desfà. Si una falla, es desfan les
    # anteriors, de l'última a la primera, abans de deixar sortir l'error (com
    # `pot_service.contribute`). Els avisos van al final.
    undo: list[Callable[[], None]] = []
    try:
        # Del compte en euros surt el CÀRREC sencer (§21.4: «−138,90 €»): `amount` és
        # import + comissió, `fx` és el que pinta la pantalla («150,00 $ · 1 € = … $»),
        # `commission` és la part de l'`amount` que és comissió (0 amb el premium dins
        # del límit) i `eur_amount` és el que compta pel límit diari (§21.5).
        sent = movements.add(
            account_id=sender_account.id,
            amount=charge,
            concept=clean_concept or TRANSFER_SENT_CONCEPT,
            date=date,
            type=TYPE_EXPENSE,
            icon=TRANSFER_ICON,
            kind=KIND_TRANSFER_OUT,
            counterparty=recipient_name,
            commission=fee,
            fx=Fx(currency=currency, amount=amount, rate_bps=rate_bps(currency)),
            eur_amount=eur_amount,
        )
        undo.append(lambda: movements.remove(sent))
        received_concept = clean_concept or TRANSFER_RECEIVED_CONCEPT
        if destination is not None:
            received_entry = subaccounts.add_movement(
                subaccount_id=destination.id,
                amount=amount,
                concept=received_concept,
                date=date,
                type=TYPE_INCOME,
                counterparty=sender_name,
                kind=KIND_TRANSFER_IN,
                user_id=recipient.id,
            )
            undo.append(lambda: subaccounts.remove_movement(received_entry))
        else:
            # Exactament l'equivalent en euros al tipus fix (§21.4): `fx` present i
            # sense `eur_amount` (el pagament no compta pel límit diari de qui rep).
            received = movements.add(
                account_id=recipient_account.id,
                amount=eur_amount,
                concept=received_concept,
                date=date,
                type=TYPE_INCOME,
                icon=TRANSFER_ICON,
                kind=KIND_TRANSFER_IN,
                counterparty=sender_name,
                fx=Fx(currency=currency, amount=amount, rate_bps=rate_bps(currency)),
            )
            undo.append(lambda: movements.remove(received))
        accounts.set_balance(sender_id, sender_balance - charge)
        undo.append(lambda: accounts.set_balance(sender_id, sender_balance))
        if destination is not None:
            subaccounts.set_balance(destination.id, destination_balance + amount)
            undo.append(lambda: subaccounts.set_balance(destination.id, destination_balance))
        else:
            accounts.set_balance(recipient.id, recipient_balance + eur_amount)
            undo.append(lambda: accounts.set_balance(recipient.id, recipient_balance))
        # L'import en euros, per al límit del mes (§21.7): es desa sempre, també per
        # a l'estàndard, com a `exchange_service.exchange`.
        used = usage.add(user_id=sender_id, eur_amount=eur_amount, date=date)
        undo.append(lambda: usage.remove(used))
        # Els avisos porten l'import en la DIVISA del pagament (§21.6, P156), encara
        # que qui rep el cobri en euros.
        notice = send_transfer_sent(sender, recipient_name, amount, date, outbox, currency=currency)
        undo.append(lambda: outbox.remove(notice))
        send_transfer_received(
            recipient, sender_name, amount, clean_concept or None, date, outbox, currency=currency
        )
    except Exception:
        for undo_write in reversed(undo):
            undo_write()
        raise

    new_balance = sender_balance - charge
    return TransferResult(
        balance=new_balance,
        movement=sent,
        recipient=UserSummary.from_user(recipient),
        from_account=_main_in_euros(new_balance),
    )


def _subaccount_in(user_id: int, currency: str, subaccounts: SubaccountRepository) -> Subaccount:
    """El subcompte de l'usuari en aquesta divisa, o SUBACCOUNT_NOT_FOUND (§21.2 i §21.3, pas 4).

    Un codi fora de la llista tampoc té subcompte: també és SUBACCOUNT_NOT_FOUND.
    """
    subaccount = next((sub for sub in subaccounts.list_by_user(user_id) if sub.currency == currency), None)
    if subaccount is None:
        raise ApiError(SUBACCOUNT_NOT_FOUND)
    return subaccount


def _main_in_euros(balance: int) -> AccountInCurrency:
    """El compte en euros com a `Subaccount` (`main`, §12.2), per al camp `from` (§21.3)."""
    return AccountInCurrency(
        id=MAIN_SUBACCOUNT_ID,
        currency=MAIN_CURRENCY,
        balance=balance,
        is_main=True,
        rate_bps=rate_bps(MAIN_CURRENCY),
    )


def _user(user_id: int, users: UserRepository) -> User:
    user = users.get(user_id)
    if user is None:
        # `current_user_id` ja rebutja els usuaris inexistents: és un error de programació.
        raise LookupError(f"L'usuari {user_id} no existeix")
    return user


def _account_of(user_id: int, accounts: AccountRepository):
    account = accounts.get_by_user(user_id)
    if account is None:
        # Tot usuari actiu té compte principal: arribar aquí ha d'acabar en INTERNAL_ERROR.
        raise LookupError(f"L'usuari {user_id} no té compte principal")
    return account
