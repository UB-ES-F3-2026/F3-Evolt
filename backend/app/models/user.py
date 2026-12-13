"""Usuari de l'app (T07.3; dades d'accés de T01.2, docs/api.md §8.13)."""

import re
from dataclasses import dataclass, field
from datetime import datetime

from app.models.xp_rules import LEVEL_THRESHOLDS

# Estat del compte (US-01): neix pendent i passa a actiu en verificar el codi (US-02).
STATUS_PENDING = "pending"
STATUS_ACTIVE = "active"
USER_STATUSES = frozenset({STATUS_PENDING, STATUS_ACTIVE})

# Tipus d'identificador (docs/api.md §8.3): decideix si els missatges surten per email o per SMS.
IDENTIFIER_EMAIL = "email"
IDENTIFIER_PHONE = "phone"
IDENTIFIER_TYPES = frozenset({IDENTIFIER_EMAIL, IDENTIFIER_PHONE})

# Caràcters d'un `@usuari` (docs/api.md §13.9): minúscules, xifres, `.`, `_` i `-`.
USERNAME_PATTERN = re.compile(r"[a-z0-9._-]+")
# `@usuari` dels que no en tenen un que surti del correu: `usuari9` per a l'usuari 9.
USERNAME_FALLBACK_PREFIX = "usuari"

# Pla del client (US-29, docs/api.md §21.7): el premium té un límit mensual de canvi
# sense comissió. Tots els usuaris neixen estàndard.
PLAN_STANDARD = "standard"
PLAN_PREMIUM = "premium"
USER_PLANS = frozenset({PLAN_STANDARD, PLAN_PREMIUM})

# Preferències de notificacions (US-38, docs/api.md §22.6): un interruptor per tipus
# d'avís. «Seguretat» no hi és perquè sempre està activada (criteri 3).
PREFERENCE_PAYMENTS = "payments"
PREFERENCE_REQUESTS = "requests"
PREFERENCE_SAVINGS = "savings"
PREFERENCE_BUDGETS = "budgets"
NOTIFICATION_PREFERENCES = (PREFERENCE_PAYMENTS, PREFERENCE_REQUESTS, PREFERENCE_SAVINGS, PREFERENCE_BUDGETS)


def default_notification_preferences() -> dict[str, bool]:
    """Un usuari nou, i tots els del seed, els tenen tots activats (US-38, criteri 4)."""
    return dict.fromkeys(NOTIFICATION_PREFERENCES, True)


@dataclass
class User:
    """Usuari amb les seves credencials.

    `identifier` ja està normalitzat (email en minúscules, telèfon amb prefix) i
    `password_hash` és el hash de bcrypt: la contrasenya en clar no es desa mai.
    `failed_logins` compta els errors de login seguits i `locked_until` diu fins
    quan està bloquejat el compte, o `None` si no ho està (T03.2, §8.1).

    `name` és el nom visible: buit vol dir que no en té (els registrats a US-01).
    `username` és l'`@usuari` sense l'`@`, únic; buit en els usuaris d'abans de la
    T13.2, que fan servir `usuari<id>` (§13.9). `phone` és el telèfon normalitzat,
    o `None` si no en té (US-13). `notification_preferences` té sempre les quatre
    claus de `NOTIFICATION_PREFERENCES` (US-38, §22.10).

    `failed_password_changes` compta les contrasenyes actuals incorrectes seguides
    de «Canviar la contrasenya» (US-37, §22.5). És un comptador diferent de
    `failed_logins`: equivocar-se en un no compta per a l'altre.
    """

    id: int
    name: str
    identifier: str
    identifier_type: str
    password_hash: str
    status: str = STATUS_PENDING
    xp: int = 0  # Les recàrregues no el modifiquen (US-09, criteri 6).
    level: int = 1  # El nivell més alt assolit: mai baixa (US-24, §20.5).
    failed_logins: int = 0
    locked_until: datetime | None = None
    username: str = ""
    phone: str | None = None
    plan: str = PLAN_STANDARD
    failed_password_changes: int = 0
    notification_preferences: dict[str, bool] = field(default_factory=default_notification_preferences)

    def __post_init__(self) -> None:
        if self.xp < 0:
            raise ValueError("xp no pot ser negatiu")
        if self.level not in LEVEL_THRESHOLDS:
            raise ValueError(f"level no vàlid: {self.level!r}")
        if not self.identifier:
            raise ValueError("identifier no pot ser buit")
        if self.identifier_type not in IDENTIFIER_TYPES:
            raise ValueError(f"identifier_type desconegut: {self.identifier_type!r}")
        if not self.password_hash:
            raise ValueError("password_hash no pot ser buit")
        if self.failed_logins < 0:
            raise ValueError("failed_logins no pot ser negatiu")
        if self.failed_password_changes < 0:
            raise ValueError("failed_password_changes no pot ser negatiu")
        if self.locked_until is not None and self.locked_until.tzinfo is None:
            raise ValueError("locked_until ha de portar zona horària")
        if self.status not in USER_STATUSES:
            raise ValueError(f"status desconegut: {self.status!r}")
        if self.username and not USERNAME_PATTERN.fullmatch(self.username):
            raise ValueError(f"username no vàlid: {self.username!r}")
        if self.phone is not None and not self.phone.startswith("+"):
            raise ValueError("phone ha d'estar normalitzat, amb el prefix (+34…)")
        if self.plan not in USER_PLANS:
            raise ValueError(f"plan desconegut: {self.plan!r}")
        if set(self.notification_preferences) != set(NOTIFICATION_PREFERENCES):
            raise ValueError("notification_preferences ha de tenir les quatre claus de la US-38")

    @property
    def is_premium(self) -> bool:
        """Si té el límit mensual sense comissió de la US-29 (§21.7)."""
        return self.plan == PLAN_PREMIUM

    @property
    def visible_username(self) -> str:
        """L'`@usuari` que es mostra: el desat o, si no en té (usuaris d'abans de la T13.2), `usuari<id>`."""
        return self.username or f"{USERNAME_FALLBACK_PREFIX}{self.id}"
