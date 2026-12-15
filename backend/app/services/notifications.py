"""Missatges a la bústia simulada (docs/api.md §8.12).

L'únic lloc que decideix el canal (email o SMS) i el text de cada missatge:
el codi de verificació (T02.1), l'avís de bloqueig (T03.2), l'enllaç de
recuperació (T04.1), els avisos d'enviament (T14.2, §13.7), els de les
sol·licituds (T15.2, §14.6, i T40.1, §15.6), el de les transferències d'un
altre banc (T12.2, §16.4), els de l'aportació automàtica (T21.2, §19.8), l'avís de
contrasenya canviada (T37.1, §22.5), els de pressupost (T35.1, §18.8) i els de les
guardioles compartides (T32.2, §23.9).

També és l'únic lloc que mira les preferències de la US-38 (T38.1, §22.7): abans
de desar un missatge, `_deliver` comprova si qui el rep té activat el seu tipus.
"""

from datetime import datetime

from app.models import (
    CATEGORY_NAMES_WITH_OF,
    CHANNEL_EMAIL,
    CHANNEL_SMS,
    IDENTIFIER_EMAIL,
    MESSAGE_ACCOUNT_LOCKED,
    MESSAGE_AUTO_CONTRIBUTION_FAILED,
    MESSAGE_AUTO_CONTRIBUTION_PAUSED,
    MESSAGE_BUDGET_EXCEEDED,
    MESSAGE_BUDGET_WARNING,
    MESSAGE_INCOMING_TRANSFER,
    MESSAGE_MONEY_REQUEST,
    MESSAGE_MONEY_REQUEST_REJECTED,
    MESSAGE_PASSWORD_CHANGED,
    MESSAGE_PASSWORD_RESET,
    MESSAGE_POT_INVITATION,
    MESSAGE_POT_INVITATION_REJECTED,
    MESSAGE_TRANSFER_RECEIVED,
    MESSAGE_TRANSFER_SENT,
    MESSAGE_VERIFICATION_CODE,
    PREFERENCE_BUDGETS,
    PREFERENCE_PAYMENTS,
    PREFERENCE_REQUESTS,
    PREFERENCE_SAVINGS,
    OutboxMessage,
    User,
)
from app.models.currency import MAIN_CURRENCY
from app.repositories import OutboxRepository
from app.services.errors import VALIDATION_ERROR, ApiError
from app.services.identifier import InvalidIdentifier, normalize_identifier
from app.services.money_text import format_amount, format_euros

# Preferència de la US-38 que filtra cada tipus de missatge (§22.7). Un tipus que no hi
# és és de Seguretat i arriba sempre: `verification_code`, `account_locked` i
# `password_reset`. Un tipus nou s'afegeix aquí amb la seva preferència.
PREFERENCE_OF_TYPE = {
    MESSAGE_TRANSFER_SENT: PREFERENCE_PAYMENTS,
    MESSAGE_TRANSFER_RECEIVED: PREFERENCE_PAYMENTS,
    MESSAGE_INCOMING_TRANSFER: PREFERENCE_PAYMENTS,
    MESSAGE_MONEY_REQUEST: PREFERENCE_REQUESTS,
    MESSAGE_MONEY_REQUEST_REJECTED: PREFERENCE_REQUESTS,
    MESSAGE_AUTO_CONTRIBUTION_FAILED: PREFERENCE_SAVINGS,
    MESSAGE_AUTO_CONTRIBUTION_PAUSED: PREFERENCE_SAVINGS,
    MESSAGE_BUDGET_WARNING: PREFERENCE_BUDGETS,
    MESSAGE_BUDGET_EXCEEDED: PREFERENCE_BUDGETS,
    MESSAGE_POT_INVITATION: PREFERENCE_SAVINGS,
    MESSAGE_POT_INVITATION_REJECTED: PREFERENCE_SAVINGS,
}


def _channel(user: User) -> str:
    """Un email rep un email; un telèfon, un SMS (§8.3)."""
    return CHANNEL_EMAIL if user.identifier_type == IDENTIFIER_EMAIL else CHANNEL_SMS


def _visible_name(user: User) -> str:
    """El nom visible d'un altre usuari: el `name` o, si no en té, l'`@username` (§13.7)."""
    return user.name or f"@{user.visible_username}"


def wants(user: User, message_type: str) -> bool:
    """Si `user` vol rebre aquest tipus de missatge. Els de Seguretat, sempre (US-38, criteri 3)."""
    preference = PREFERENCE_OF_TYPE.get(message_type)
    return preference is None or user.notification_preferences[preference]


def _deliver(user: User, message: OutboxMessage, outbox: OutboxRepository) -> OutboxMessage | None:
    """Desa el missatge si `user` en té el tipus activat i el torna; si no, no desa res i torna None.

    Desactivar un tipus només canvia la bústia: l'operació que el crida es fa igual
    (US-38, casos especials), i els missatges que ja hi eren es queden (criteri 6).
    """
    if not wants(user, message.type):
        return None
    outbox.add(message)
    return message


def send_verification_code(user: User, code: str, now: datetime, outbox: OutboxRepository) -> None:
    send_code_to(user.identifier, user.identifier_type, code, now, outbox)


def send_code_to(identifier: str, identifier_type: str, code: str, now: datetime, outbox: OutboxRepository) -> None:
    """El codi de 6 xifres a una dada concreta: la del registre o, en canviar-la, la nova (T36.2, §22.3).

    El mateix text i el mateix tipus de missatge en tots dos casos (§8.12). És de seguretat:
    sempre arriba, sense mirar les preferències (US-38, §22.7).
    """
    outbox.add(
        OutboxMessage(
            to=identifier,
            channel=CHANNEL_EMAIL if identifier_type == IDENTIFIER_EMAIL else CHANNEL_SMS,
            type=MESSAGE_VERIFICATION_CODE,
            text=f"El teu codi d'Evolt és {code}. Caduca en 10 minuts.",
            date=now,
            code=code,
        )
    )


def send_account_locked(user: User, now: datetime, outbox: OutboxRepository) -> None:
    """Avís de bloqueig després de 5 errors de login seguits (US-03, T03.2)."""
    _deliver(
        user,
        OutboxMessage(
            to=user.identifier,
            channel=_channel(user),
            type=MESSAGE_ACCOUNT_LOCKED,
            text=(
                "Hem bloquejat el teu compte d'Evolt durant 15 minuts després de 5 intents "
                "fallits. Si no has estat tu, canvia la contrasenya."
            ),
            date=now,
        ),
        outbox,
    )


def send_password_reset(user: User, link: str, now: datetime, outbox: OutboxRepository) -> None:
    """Enllaç «He oblidat la contrasenya» (US-04, T04.1). Caduca en 30 minuts."""
    _deliver(
        user,
        OutboxMessage(
            to=user.identifier,
            channel=_channel(user),
            type=MESSAGE_PASSWORD_RESET,
            text=f"Per canviar la contrasenya d'Evolt, obre aquest enllaç. Caduca en 30 minuts: {link}",
            date=now,
            link=link,
        ),
        outbox,
    )


def send_password_changed(user: User, now: datetime, outbox: OutboxRepository) -> None:
    """Avís de seguretat en canviar la contrasenya (US-37, criteri 7; T37.1). Sense codi ni enllaç."""
    outbox.add(
        OutboxMessage(
            to=user.identifier,
            channel=_channel(user),
            type=MESSAGE_PASSWORD_CHANGED,
            text=(
                "La contrasenya d'Evolt s'ha canviat. Si no has estat tu, recupera-la amb "
                "«He oblidat la contrasenya»."
            ),
            date=now,
        )
    )


# Avisos d'enviament (US-14, T14.2, §13.7). Els noms arriben ja fets: són els noms
# visibles (el `name` o `@username`), els mateixos que el `counterparty` dels dos
# moviments, i els decideix el servei de l'enviament (T14.1). Els crida dins de la
# mateixa operació tot o res que mou els saldos: si l'enviament falla, no queda cap avís.


def send_transfer_sent(
    sender: User,
    recipient_name: str,
    amount: int,
    now: datetime,
    outbox: OutboxRepository,
    currency: str = MAIN_CURRENCY,
) -> OutboxMessage | None:
    """Avís a qui envia: «Has enviat 20,00 € a Usuari nou.»

    En un pagament en divisa, l'import va en la seva divisa: «Has enviat 20,00 $ a Izan.» (§21.6).

    Torna el missatge perquè l'enviament el pugui treure si després falla l'avís a qui rep,
    o None si qui envia té «Pagaments» desactivat i no s'ha desat (T38.1).
    """
    message = OutboxMessage(
        to=sender.identifier,
        channel=_channel(sender),
        type=MESSAGE_TRANSFER_SENT,
        text=f"Has enviat {_money(amount, currency)} a {recipient_name}.",
        date=now,
    )
    return _deliver(sender, message, outbox)


def send_transfer_received(
    recipient: User,
    sender_name: str,
    amount: int,
    concept: str | None,
    now: datetime,
    outbox: OutboxRepository,
    currency: str = MAIN_CURRENCY,
) -> OutboxMessage | None:
    """Avís a qui rep: «Usuari demo t'ha enviat 20,00 €: El sopar de divendres.»

    Sense concepte (`None` o buit), el text acaba a l'import: «Usuari demo t'ha enviat 20,00 €.»
    En un pagament en divisa, l'import va en la seva divisa, encara que qui rep el rebi en
    euros (§21.6, P156). Torna el missatge perquè l'enviament el pugui treure si després
    falla l'avís de pressupost, o None si qui rep té «Pagaments» desactivat (US-38).
    """
    text = f"{sender_name} t'ha enviat {_money(amount, currency)}"
    text += f": {concept}." if concept else "."
    message = OutboxMessage(
        to=recipient.identifier,
        channel=_channel(recipient),
        type=MESSAGE_TRANSFER_RECEIVED,
        text=text,
        date=now,
    )
    return _deliver(recipient, message, outbox)


def send_money_request(
    requester: User, recipient: User, amount: int, concept: str, now: datetime, outbox: OutboxRepository
) -> OutboxMessage | None:
    """Avís a qui ha de pagar una sol·licitud (US-15, T15.2, docs/api.md §14.6).

    Retorna el missatge perquè una despesa dividida el pugui treure si falla (§17.2), o None
    si qui rep té «Sol·licituds» desactivat i no s'ha desat (T38.1).
    """
    requester_name = _visible_name(requester)
    message = OutboxMessage(
        to=recipient.identifier,
        channel=_channel(recipient),
        type=MESSAGE_MONEY_REQUEST,
        text=f"{requester_name} et demana {format_euros(amount)}: {concept}.",
        date=now,
    )
    return _deliver(recipient, message, outbox)


def send_money_request_rejected(rejecter: User, requester: User, now: datetime, outbox: OutboxRepository) -> None:
    """Avís a qui va fer la sol·licitud quan l'altre la rebutja (US-40, T40.1, docs/api.md §15.6)."""
    rejecter_name = rejecter.name or f"@{rejecter.visible_username}"
    _deliver(
        requester,
        OutboxMessage(
            to=requester.identifier,
            channel=_channel(requester),
            type=MESSAGE_MONEY_REQUEST_REJECTED,
            text=f"{rejecter_name} ha rebutjat la teva sol·licitud.",
            date=now,
        ),
        outbox,
    )


def send_incoming_transfer(
    recipient: User, payer: str, amount: int, now: datetime, outbox: OutboxRepository
) -> OutboxMessage | None:
    """Avís a qui rep una transferència d'un altre banc (US-12, T12.2, docs/api.md §16.4).

    None si qui rep té «Pagaments» desactivat i no s'ha desat (T38.1).
    """
    message = OutboxMessage(
        to=recipient.identifier,
        channel=_channel(recipient),
        type=MESSAGE_INCOMING_TRANSFER,
        text=f"Has rebut {format_euros(amount)} de {payer}.",
        date=now,
    )
    return _deliver(recipient, message, outbox)


def send_budget_notice(
    user: User, type: str, category: str, spent: int, amount: int, now: datetime, outbox: OutboxRepository
) -> OutboxMessage | None:
    """Avís de pressupost (US-35, T35.1, docs/api.md §18.8).

    - `budget_warning`: «Has gastat el 80 % del pressupost de Menjar: 224,00 € de 280,00 €.»
    - `budget_exceeded`: «Has superat el pressupost d'Oci: 96,30 € de 80,00 €.»

    `spent` és el gastat aquell mes, ja amb la despesa que fa saltar l'avís; `amount`, el
    pressupost. Torna el missatge perquè l'operació el pugui treure si després falla, o None
    si qui el rep té «Pressupostos» desactivat (US-38, §22.7).
    """
    of_category = CATEGORY_NAMES_WITH_OF[category]
    if type == MESSAGE_BUDGET_EXCEEDED:
        text = f"Has superat el pressupost {of_category}: "
    elif type == MESSAGE_BUDGET_WARNING:
        text = f"Has gastat el 80 % del pressupost {of_category}: "
    else:
        raise ValueError(f"no és un avís de pressupost: {type!r}")
    message = OutboxMessage(
        to=user.identifier,
        channel=_channel(user),
        type=type,
        text=text + f"{format_euros(spent)} de {format_euros(amount)}.",
        date=now,
    )
    return _deliver(user, message, outbox)


def send_pot_invitation(
    creator: User, invitee: User, pot_name: str, now: datetime, outbox: OutboxRepository
) -> OutboxMessage | None:
    """Avís a cada convidat en crear una compartida (US-32, criteri 2, §23.9).

    Torna el missatge desat, o None si no en vol (US-38), perquè la creació el pugui
    treure si després falla.
    """
    message = OutboxMessage(
        to=invitee.identifier,
        channel=_channel(invitee),
        type=MESSAGE_POT_INVITATION,
        text=f"{_visible_name(creator)} et convida a la guardiola «{pot_name}».",
        date=now,
    )
    return _deliver(invitee, message, outbox)


def send_pot_invitation_rejected(
    creator: User, invitee: User, pot_name: str, now: datetime, outbox: OutboxRepository
) -> OutboxMessage | None:
    """Avís a qui ha creat la guardiola quan un convidat rebutja (US-32, criteri 3, §23.9)."""
    message = OutboxMessage(
        to=creator.identifier,
        channel=_channel(creator),
        type=MESSAGE_POT_INVITATION_REJECTED,
        text=f"{_visible_name(invitee)} no s'ha afegit a «{pot_name}».",
        date=now,
    )
    return _deliver(creator, message, outbox)


def send_auto_contribution_failed(user: User, pot_name: str, now: datetime, outbox: OutboxRepository) -> None:
    """Una aportació automàtica s'ha saltat per saldo insuficient (US-21, criteri 6, §19.8).

    El text és el de la història, paraula per paraula. La `date` és el moment de la petició.
    """
    _deliver(
        user,
        OutboxMessage(
            to=user.identifier,
            channel=_channel(user),
            type=MESSAGE_AUTO_CONTRIBUTION_FAILED,
            text=f"No s'ha pogut fer l'aportació automàtica a {pot_name}: saldo insuficient",
            date=now,
        ),
        outbox,
    )


def send_auto_contribution_paused(user: User, pot_name: str, now: datetime, outbox: OutboxRepository) -> None:
    """L'aportació automàtica s'ha pausat perquè la guardiola ha arribat a l'objectiu (criteri 8)."""
    _deliver(
        user,
        OutboxMessage(
            to=user.identifier,
            channel=_channel(user),
            type=MESSAGE_AUTO_CONTRIBUTION_PAUSED,
            text=f"{pot_name} ha arribat a l'objectiu: s'ha pausat l'aportació automàtica",
            date=now,
        ),
        outbox,
    )


def _money(amount: int, currency: str) -> str:
    """L'import d'un avís d'enviament: en euros, com sempre; en divisa, amb el seu símbol."""
    return format_euros(amount) if currency == MAIN_CURRENCY else format_amount(amount, currency)


def messages_for(raw_to: str | None, outbox: OutboxRepository) -> list[OutboxMessage]:
    """Missatges de la bústia; amb `raw_to`, es normalitza com al registre (§8.12).

    Un destinatari mal format → VALIDATION_ERROR, com a la resta de rutes d'accés.
    """
    if raw_to is None:
        return outbox.list()
    try:
        to = normalize_identifier(raw_to).value
    except InvalidIdentifier:
        raise ApiError(VALIDATION_ERROR) from None
    return outbox.list(to)
