"""Enviar diners a un altre usuari (T14.1 · US-14, docs/api.md §13.4, §13.5 i §13.9),
també en divisa des del subcompte (T28.2 · US-28, §21.1 a §21.6).

Ordre de les validacions (s'aturen al primer error, P70 i §21.3):
  1. Format del cos → el router, VALIDATION_ERROR.
  2. El destinatari no existeix o està pendent → RECIPIENT_NOT_FOUND.
  3. El destinatari és l'usuari de la sessió → SELF_TRANSFER.
  4. En divisa: qui envia no té cap subcompte en aquesta divisa → SUBACCOUNT_NOT_FOUND.
  5. `amount ≤ 0` → INVALID_AMOUNT.
  6. Més que el saldo de l'origen → INSUFFICIENT_BALANCE (euros) o
     INSUFFICIENT_SUBACCOUNT_BALANCE (subcompte).
  7. Enviat avui + import en euros > límit diari → TRANSFER_LIMIT_EXCEEDED.

Tot o res: es valida tot abans d'escriure, i les escriptures (dos saldos, dos
moviments o entrades d'historial i dos avisos) es fan totes o cap, com l'aportació
(`pot_service.contribute`). Si un enviament en euros fa passar una categoria del 80 % o
del 100 % del pressupost, l'avís de pressupost (T35.1, §18.8) va a la mateixa operació.
Els pagaments des d'un subcompte no en tenen: només les despeses del compte principal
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
    Movement,
    Subaccount,
    User,
    automatic_category,
    commission,
    now_madrid,
    rate_bps,
)
from app.models.currency import to_euro_cents
from app.repositories import (
    AccountRepository,
    BudgetRepository,
    MovementRepository,
    OutboxRepository,
    SubaccountRepository,
    UserRepository,
)
from app.services.budget_service import deliver_notice, notice_for_expense
from app.services.errors import (
    INSUFFICIENT_BALANCE,
    INSUFFICIENT_SUBACCOUNT_BALANCE,
    INVALID_AMOUNT,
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
    """Les xifres de `GET /api/transfers/quote` (§21.2). `premium` és sempre None fins a la T29.1."""

    currency: str
    amount: int
    rate_bps: int
    eur_amount: int
    source: str | None
    subaccount_balance: int
    commission: int
    charge: int
    premium: None = None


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
) -> TransferQuote:
    """Les xifres d'«Enviar» i «Confirmar» d'un pagament en divisa (§21.2). No canvia res.

    `currency` ja és un codi diferent d'EUR (el router respon VALIDATION_ERROR si no).
    Des del subcompte no hi ha comissió (§21.1 «Comissió: Cap», US-28 AC3): la comissió
    de §12.7 només es paga quan el pagament es cobreix dels euros del compte principal.
    """
    subaccount = _subaccount_in(user_id, currency, subaccounts)
    if amount <= 0:
        raise ApiError(INVALID_AMOUNT)
    eur_amount = to_euro_cents(amount, currency)
    fee = commission(eur_amount, MAIN_CURRENCY)
    charge = eur_amount + fee
    if amount <= subaccount.balance:
        source = SOURCE_SUBACCOUNT
        fee, charge = 0, eur_amount
    elif charge <= _account_of(user_id, accounts).balance:
        source = SOURCE_MAIN
    else:
        source = None
    return TransferQuote(
        currency=currency,
        amount=amount,
        rate_bps=rate_bps(currency),
        eur_amount=eur_amount,
        source=source,
        subaccount_balance=subaccount.balance,
        commission=fee,
        charge=charge,
    )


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
) -> TransferResult:
    """Passa `amount` del compte de qui envia al de qui rep (§13.4 i §21.3).

    Sense `currency` (o amb EUR), `amount` són cèntims d'euro i surten del compte en
    euros. Amb una altra divisa i `source: "subaccount"`, `amount` és en la unitat
    menor de la divisa i surt del subcompte (US-28). `now` permet fixar el moment als
    tests. Enviar o rebre no toca l'XP.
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
            if source != SOURCE_SUBACCOUNT:
                # Pagar des dels euros (`source: "main"`) és la US-42 (T42.1). Fins
                # llavors, el servidor no l'accepta.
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
        if notice is not None:  # None: qui envia té «Pagaments» desactivat (T38.1)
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
