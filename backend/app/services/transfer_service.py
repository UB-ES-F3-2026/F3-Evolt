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
avisos) es fan totes o cap, com l'aportació (`pot_service.contribute`). Si un
enviament que surt dels euros fa passar una categoria del 80 % o del 100 % del
pressupost, l'avís de pressupost (T35.1, §18.8) va a la mateixa operació. Els
pagaments des d'un subcompte no en tenen: només les despeses del compte principal
tenen categoria (§18.11).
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
    Account,
    Fx,
    Movement,
    PremiumQuote,
    Subaccount,
    User,
    automatic_category,
    now_madrid,
    rate_bps,
)
from app.models.currency import to_euro_cents, to_euro_cents_rounded_up
from app.repositories import (
    AccountRepository,
    BudgetRepository,
    MovementRepository,
    OutboxRepository,
    PremiumUsageRepository,
    SubaccountRepository,
    UserRepository,
)
from app.services.budget_service import deliver_notice, notice_for_expense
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
from app.services.premium import commission_for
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


def _ensure_within_daily_limit(
    figure: int,
    user_id: int,
    accounts: AccountRepository,
    movements: MovementRepository,
    subaccounts: SubaccountRepository,
    date: datetime,
) -> None:
    """TRANSFER_LIMIT_EXCEEDED si `figure` (cèntims d'euro) passaria el límit d'avui (§13.5, §21.5).

    `figure` és l'`amount` d'un enviament en euros i l'`eurAmount` d'un pagament en
    divisa, sempre sense la comissió (P155): els tres camins criden AQUESTA funció,
    així el missatge, el `details.remainingToday` i l'elecció de la xifra no es
    poden desviar entre ells.
    """
    left_today = remaining_today(user_id, accounts, movements, subaccounts, date)
    if figure > left_today:
        raise ApiError(TRANSFER_LIMIT_EXCEEDED, details={"remainingToday": left_today})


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
    subcompte i `source = "main"` encara que el subcompte en cobreixi l'import. Amb
    `SOURCE_SUBACCOUNT`, les del subcompte (import exacte, sense comissió), encara
    que n'hagi menys saldo que l'import. Existeix per al pas 8 de §21.3:
    QUOTE_CHANGED ha de re-cotitzar el pagament que el client ha confirmat des
    dels euros (PM-11), sense canviar d'origen (§21.1, P149) ni retornar un `charge`
    igual a l'`expectedCharge` confirmat; i perquè «Confirmar» pugui demanar
    l'origen que ha triat (§21.2, P163). Qualsevol altre valor no admès és un error
    de programació.
    """
    if source is not None and source not in (SOURCE_MAIN, SOURCE_SUBACCOUNT):
        # Només cotitzem per a un origen de §21.1 o amb selecció automàtica (§21.1, §21.3).
        raise ValueError("source només admet None, SOURCE_SUBACCOUNT o SOURCE_MAIN")
    subaccount = _subaccount_in(user_id, currency, subaccounts)
    if amount <= 0:
        raise ApiError(INVALID_AMOUNT)
    date = now or now_madrid()
    # Arrodoniment cap amunt (§21.1, P162): el càrrec en euros mai no paga menys del
    # valor exacte del que qui rep rep. És la xifra d'`eurAmount` de la quote (sigui
    # quin sigui l'origen), del càrrec i de l'ús premium. El pagament des del
    # subcompte en compta una altra, la de §12.1: `_send_from_subaccount`.
    eur_amount = to_euro_cents_rounded_up(amount, currency)
    fee, premium = commission_for(_user(user_id, users), eur_amount, MAIN_CURRENCY, date, usage)
    charge = eur_amount + fee
    if source == SOURCE_MAIN:
        # Origen demanat: les xifres són les del pagament des dels euros, sense
        # autoselecció ni canvi d'origen (P149).
        quote_source = SOURCE_MAIN
    elif source == SOURCE_SUBACCOUNT:
        # Origen demanat: les xifres són les del subcompte (§21.1: import exacte,
        # sense comissió), encara que n'hagi menys saldo que l'import.
        quote_source, fee, charge = SOURCE_SUBACCOUNT, 0, eur_amount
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
        premium = quote.premium.as_wire_dict()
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
    budgets: BudgetRepository,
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
    sent_concept = clean_concept or TRANSFER_SENT_CONCEPT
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
                    users, accounts, movements, outbox, subaccounts, budgets, now,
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
        _ensure_within_daily_limit(amount, sender_id, accounts, movements, subaccounts, date)

        sender_name = display_name(sender)
        recipient_name = display_name(recipient)
        sender_balance = sender_account.balance
        recipient_balance = recipient_account.balance
        # L'enviament és una despesa nova, sense categoria triada a mà: la seva categoria
        # és l'automàtica (§18.2). Es llegeix abans d'escriure res (§18.8).
        budget_notice = notice_for_expense(
            sender_id,
            sender_account.id,
            automatic_category(sent_concept, TRANSFER_ICON),
            amount,
            date,
            date,
            movements,
            budgets,
        )

        # Cada escriptura feta deixa aquí com es desfà. Si una falla, es desfan les
        # anteriors, de l'última a la primera, abans de deixar sortir l'error. Els avisos
        # van al final. Amb Firestore tot és una transacció; en memòria, si falla l'avís a
        # qui rep, també es treu el de qui envia (revisió de la #213).
        undo: list[Callable[[], None]] = []
        try:
            sent = movements.add(
                account_id=sender_account.id,
                amount=amount,
                concept=sent_concept,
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
            if notice is not None:  # None: qui envia té «Pagaments» desactivat (T38.1)
                undo.append(lambda: outbox.remove(notice))
            received_notice = send_transfer_received(
                recipient, sender_name, amount, clean_concept or None, date, outbox
            )
            undo.append(lambda: outbox.remove(received_notice))
            if budget_notice is not None:
                deliver_notice(budget_notice, sender, date, budgets, outbox)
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
    El límit diari compta l'import en euros (§21.5). L'import en euros és
    l'arrodoniment de §12.1 (la meitat cap amunt), no el sostre de §21.1. Es crida
    amb `_TRANSFER_LOCK`.
    El costat de qui rep, els avisos i el desfer compartits són els de
    `_resolve_destination`, `_credit_recipient` i `_notify_transfer`: amb
    `_send_from_main`, l'única diferència real és d'on surten els diners.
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

    # Arrodoniment de §12.1 (la meitat cap amunt), no el sostre de P162: aquí qui paga
    # dona l'import exacte en la divisa i qui rep es queda aquesta xifra en euros, així
    # que elevar-la faria que qui rep cobrés més valor del que s'ha pagat (CHF 1 →
    # 1,0355 ¢ pagats i 2 ¢ lliurats). El sostre només val quan el càrrec és en euros.
    eur_amount = to_euro_cents(amount, currency)
    date = now or now_madrid()
    _ensure_within_daily_limit(eur_amount, sender_id, accounts, movements, subaccounts, date)

    # Totes les lectures abans de la primera escriptura: amb Firestore és una regla
    # de les transaccions.
    sender = _user(sender_id, users)
    sender_balance = _account_of(sender_id, accounts).balance
    destination = _resolve_destination(recipient, currency, accounts, subaccounts)
    sender_name = display_name(sender)
    recipient_name = display_name(recipient)
    # Saldos d'abans, copiats: en memòria, `set_balance` canvia l'objecte que tenim aquí.
    origin_balance = origin.balance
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
        subaccounts.set_balance(origin.id, new_origin_balance)
        undo.append(lambda: subaccounts.set_balance(origin.id, origin_balance))
        _credit_recipient(
            destination,
            recipient=recipient,
            sender_name=sender_name,
            amount=amount,
            eur_amount=eur_amount,
            clean_concept=clean_concept,
            date=date,
            currency=currency,
            movements=movements,
            subaccounts=subaccounts,
            accounts=accounts,
            undo=undo,
        )
        _notify_transfer(
            sender, recipient, sender_name, recipient_name, amount, clean_concept, date, currency, outbox, undo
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
    budgets: BudgetRepository,
    now: datetime | None,
) -> TransferResult:
    """Pagament en divisa carregat als euros (US-42, §21.3 amb `source: "main"`).

    Surt `import + comissió` del compte en euros (§21.1). Qui rep el rep al seu
    subcompte d'aquella divisa si en té, i si no, al compte en euros al tipus de
    canvi (§21.4). El límit diari compta l'import en euros sense la comissió
    (§21.5, P155). Es crida amb `_TRANSFER_LOCK`.
    """
    if usage is None or expected_charge is None:
        # El router sempre els passa tots dos amb `source: "main"` (§21.3, pas 1): el
        # validador del cos garanteix `expectedCharge` i la injecció, l'ús. Arribar
        # aquí sense ells és un error de cablejat o de programació, i acaba en
        # INTERNAL_ERROR (500), com la resta de `LookupError` del mòdul. Els clients
        # només veuen 4xx pels seus cossos mal formats (el validador del router, PD-11).
        # Les peticions de diners (`money_request_service`) només transfereixen euros
        # i mai arriben.
        raise LookupError("source main necessita expected_charge i usage")

    date = now or now_madrid()
    # Pas 4 i 5, dins de `quote_transfer`: subcompte a la divisa i `amount > 0`.
    # Tot el que en surt —`eur_amount`, comissió i càrrec— és la quote de §21.2
    # amb `source: "main"`: els dos càlculs no es poden desviar (PM-11).
    quote = quote_transfer(
        sender_id, currency, amount, accounts, subaccounts, users=users, usage=usage, now=date, source=SOURCE_MAIN
    )
    eur_amount, fee, charge = quote.eur_amount, quote.commission, quote.charge

    sender = _user(sender_id, users)
    sender_account = _account_of(sender_id, accounts)

    # Pas 6: l'origen triat és el compte en euros; el subcompte no el comprovem (P149).
    if charge > sender_account.balance:
        raise ApiError(INSUFFICIENT_BALANCE)

    # Pas 7: pel límit diari compta l'import en euros SENSE la comissió (§21.5, P155),
    # per això `eur_amount` i no `charge`.
    _ensure_within_daily_limit(eur_amount, sender_id, accounts, movements, subaccounts, date)

    # Pas 8: la pantalla ha confirmat un càrrec; si ha canviat (un canvi entremig, el
    # límit premium que es mou), res no es mou i la repintem (US-42 criteri 7). La
    # quote nova ja és la que hem cotitat per a l'origen que el client ha confirmat,
    # els euros (`source=SOURCE_MAIN`): §21.3 pas 8 / PM-11. Així la pantalla pot
    # mostrar el nou càrrec («Se't descomptaran …») i l'usuari ho reconfirma; l'origen
    # mai no es canvia pel seu compte (§21.1, P149).
    if charge != expected_charge:
        raise ApiError(QUOTE_CHANGED, details={"quote": quote_as_dict(quote)})

    # Totes les lectures abans de la primera escriptura: amb Firestore és una regla
    # de les transaccions.
    destination = _resolve_destination(recipient, currency, accounts, subaccounts)
    sender_name = display_name(sender)
    recipient_name = display_name(recipient)
    # Saldos d'abans, copiats: en memòria, `set_balance` canvia l'objecte que tenim aquí.
    sender_balance = sender_account.balance
    # És una despesa nova del compte en euros amb la categoria automàtica, com un
    # enviament en euros: compta per al pressupost (§18.8) amb el càrrec sencer, que
    # és el que surt del compte (§21.4).
    sent_concept = clean_concept or TRANSFER_SENT_CONCEPT
    budget_notice = notice_for_expense(
        sender_id,
        sender_account.id,
        automatic_category(sent_concept, TRANSFER_ICON),
        charge,
        date,
        date,
        movements,
        budgets,
    )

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
            concept=sent_concept,
            date=date,
            type=TYPE_EXPENSE,
            icon=TRANSFER_ICON,
            kind=KIND_TRANSFER_OUT,
            counterparty=recipient_name,
            commission=fee,
            fx=Fx.of(currency, amount),
            eur_amount=eur_amount,
        )
        undo.append(lambda: movements.remove(sent))
        accounts.set_balance(sender_id, sender_balance - charge)
        undo.append(lambda: accounts.set_balance(sender_id, sender_balance))
        _credit_recipient(
            destination,
            recipient=recipient,
            sender_name=sender_name,
            amount=amount,
            eur_amount=eur_amount,
            clean_concept=clean_concept,
            date=date,
            currency=currency,
            movements=movements,
            subaccounts=subaccounts,
            accounts=accounts,
            undo=undo,
        )
        # L'import en euros, per al límit del mes (§21.7): només el client premium en
        # té, com a `exchange_service.exchange`. L'estàndard no en treu cap profit (la
        # seva comissió no depèn del mes), així que no se li desa cap fila (#444).
        if quote.premium is not None:
            used = usage.add(user_id=sender_id, eur_amount=eur_amount, date=date)
            undo.append(lambda: usage.remove(used))
        _notify_transfer(
            sender, recipient, sender_name, recipient_name, amount, clean_concept, date, currency, outbox, undo
        )
        if budget_notice is not None:
            deliver_notice(budget_notice, sender, date, budgets, outbox)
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


@dataclass(frozen=True)
class _Destination:
    """El costat de qui rep, resolt abans de la primera escriptura (§21.4).

    Qui té un subcompte en la divisa del pagament el rep allà (`subaccount`); qui
    no, al compte en euros (`account`): un dels dos, mai cap ni tots dos. Els
    saldos es copien aquí perquè el desfer tingui el valor d'abans: en memòria,
    `set_balance` canvia l'objecte.
    """

    subaccount: Subaccount | None
    account: Account | None
    subaccount_balance: int
    account_balance: int


def _resolve_destination(
    recipient: User, currency: str, accounts: AccountRepository, subaccounts: SubaccountRepository
) -> _Destination:
    """El destí del pagament (§21.4): el subcompte de qui rep en la divisa si en té, sinó els euros."""
    destination = next((sub for sub in subaccounts.list_by_user(recipient.id) if sub.currency == currency), None)
    account = _account_of(recipient.id, accounts) if destination is None else None
    return _Destination(
        subaccount=destination,
        account=account,
        subaccount_balance=destination.balance if destination is not None else 0,
        account_balance=account.balance if account is not None else 0,
    )


def _credit_recipient(
    destination: _Destination,
    *,
    recipient: User,
    sender_name: str,
    amount: int,
    eur_amount: int,
    clean_concept: str,
    date: datetime,
    currency: str,
    movements: MovementRepository,
    subaccounts: SubaccountRepository,
    accounts: AccountRepository,
    undo: list[Callable[[], None]],
) -> None:
    """El costat de qui rep i el seu saldo (§21.4), amb el desfer de cadascú.

    Qui té subcompte rep l'import exacte a l'historial del subcompte; qui no, l'`eurAmount`
    al compte en euros, amb el `fx` del pagament (la divisa i l'import d'on ve).
    Els saldos són els que copia `_resolve_destination`, abans de qualsevol escriptura.
    """
    received_concept = clean_concept or TRANSFER_RECEIVED_CONCEPT
    if destination.subaccount is not None:
        entry = subaccounts.add_movement(
            subaccount_id=destination.subaccount.id,
            amount=amount,
            concept=received_concept,
            date=date,
            type=TYPE_INCOME,
            counterparty=sender_name,
            kind=KIND_TRANSFER_IN,
            user_id=recipient.id,
        )
        undo.append(lambda: subaccounts.remove_movement(entry))
        subaccounts.set_balance(destination.subaccount.id, destination.subaccount_balance + amount)
        undo.append(lambda: subaccounts.set_balance(destination.subaccount.id, destination.subaccount_balance))
        return
    # `destination.account` hi és: `_resolve_destination` en posa un dels dos.
    received = movements.add(
        account_id=destination.account.id,
        amount=eur_amount,
        concept=received_concept,
        date=date,
        type=TYPE_INCOME,
        icon=TRANSFER_ICON,
        kind=KIND_TRANSFER_IN,
        counterparty=sender_name,
        fx=Fx.of(currency, amount),
    )
    undo.append(lambda: movements.remove(received))
    accounts.set_balance(recipient.id, destination.account_balance + eur_amount)
    undo.append(lambda: accounts.set_balance(recipient.id, destination.account_balance))


def _notify_transfer(
    sender: User,
    recipient: User,
    sender_name: str,
    recipient_name: str,
    amount: int,
    clean_concept: str,
    date: datetime,
    currency: str,
    outbox: OutboxRepository,
    undo: list[Callable[[], None]],
) -> None:
    """Els dos avisos de §21.6, amb l'import en la divisa del pagament (P156).

    El de qui envia es desfà si després falla el de qui rep, com a la resta
    d'enviaments; el de qui rep no cal desfer-lo: si falla, l'error ja desfà
    tot el que s'havia escrit.
    """
    notice = send_transfer_sent(sender, recipient_name, amount, date, outbox, currency=currency)
    if notice is not None:  # None: qui envia té «Pagaments» desactivat (T38.1)
        undo.append(lambda: outbox.remove(notice))
    send_transfer_received(recipient, sender_name, amount, clean_concept or None, date, outbox, currency=currency)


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
