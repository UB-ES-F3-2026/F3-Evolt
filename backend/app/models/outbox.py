"""Missatge de la bústia simulada (T02.1, docs/api.md §8.12).

En lloc d'enviar emails o SMS de veritat, el backend els desa aquí.
"""

from dataclasses import dataclass
from datetime import datetime

CHANNEL_EMAIL = "email"
CHANNEL_SMS = "sms"
CHANNELS = frozenset({CHANNEL_EMAIL, CHANNEL_SMS})

MESSAGE_VERIFICATION_CODE = "verification_code"
MESSAGE_ACCOUNT_LOCKED = "account_locked"  # T03.2
MESSAGE_PASSWORD_RESET = "password_reset"  # T04.1
MESSAGE_TRANSFER_SENT = "transfer_sent"  # T14.2, §13.7
MESSAGE_TRANSFER_RECEIVED = "transfer_received"  # T14.2, §13.7
MESSAGE_MONEY_REQUEST = "money_request"  # T15.2
MESSAGE_MONEY_REQUEST_REJECTED = "money_request_rejected"  # T40.1, §15.6
MESSAGE_INCOMING_TRANSFER = "incoming_transfer"  # T12.2, §16.4
MESSAGE_BUDGET_WARNING = "budget_warning"  # T35.1, §18.8
MESSAGE_BUDGET_EXCEEDED = "budget_exceeded"  # T35.1, §18.8
MESSAGE_AUTO_CONTRIBUTION_FAILED = "auto_contribution_failed"  # T21.2, §19.8
MESSAGE_AUTO_CONTRIBUTION_PAUSED = "auto_contribution_paused"  # T21.2, §19.8
MESSAGE_PASSWORD_CHANGED = "password_changed"  # T37.1, §22.5
MESSAGE_POT_INVITATION = "pot_invitation"  # T32.2, §23.9
MESSAGE_POT_INVITATION_REJECTED = "pot_invitation_rejected"  # T32.2, §23.9
MESSAGE_TYPES = frozenset(
    {
        MESSAGE_VERIFICATION_CODE,
        MESSAGE_ACCOUNT_LOCKED,
        MESSAGE_PASSWORD_RESET,
        MESSAGE_TRANSFER_SENT,
        MESSAGE_TRANSFER_RECEIVED,
        MESSAGE_MONEY_REQUEST,
        MESSAGE_MONEY_REQUEST_REJECTED,
        MESSAGE_INCOMING_TRANSFER,
        MESSAGE_BUDGET_WARNING,
        MESSAGE_BUDGET_EXCEEDED,
        MESSAGE_AUTO_CONTRIBUTION_FAILED,
        MESSAGE_AUTO_CONTRIBUTION_PAUSED,
        MESSAGE_PASSWORD_CHANGED,
        MESSAGE_POT_INVITATION,
        MESSAGE_POT_INVITATION_REJECTED,
    }
)


@dataclass(frozen=True)
class OutboxMessage:
    """Un email o SMS «enviat». `code` i `link` només en tenen alguns tipus."""

    to: str
    channel: str
    type: str
    text: str
    date: datetime
    code: str | None = None
    link: str | None = None

    def __post_init__(self) -> None:
        if self.channel not in CHANNELS:
            raise ValueError(f"channel desconegut: {self.channel!r}")
        if self.type not in MESSAGE_TYPES:
            raise ValueError(f"type desconegut: {self.type!r}")
        if self.date.tzinfo is None:
            raise ValueError("date ha de portar zona horària")
