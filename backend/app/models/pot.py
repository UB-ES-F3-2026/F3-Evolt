from dataclasses import dataclass
from datetime import datetime

from app.models.movement import TYPES

# Llista tancada de colors (docs/api.md §9.1). El to exacte el tria el frontend.
POT_COLORS = frozenset({"purple", "blue", "teal", "orange", "pink", "yellow"})
# Color d'una guardiola creada sense color (§9.3).
DEFAULT_POT_COLOR = "purple"

# Conceptes de l'historial d'una guardiola (§9.5 i §11.3).
POT_INITIAL_CONCEPT = "Saldo inicial"
POT_CONTRIBUTION_CONCEPT = "Aportació"
POT_WITHDRAWAL_CONCEPT = "Retirada"

# Guardioles compartides (US-32, §23.3 i §23.12): com a màxim 5 membres, comptant qui
# la crea, així que com a màxim 4 convidats.
MAX_POT_MEMBERS = 5
MAX_POT_INVITEES = MAX_POT_MEMBERS - 1
MEMBER_PENDING = "pending"
MEMBER_ACTIVE = "member"
MEMBER_STATUSES = frozenset({MEMBER_PENDING, MEMBER_ACTIVE})


@dataclass
class Pot:
    """Guardiola (hucha). Imports en cèntims.

    Camps de l'API: id, name, balance, target, color (§9.1) i shared (§23.1).
    Camps interns (mai a les respostes): user_id, qui l'ha creada, i `goal_xp_awarded`,
    que diu si la guardiola ja ha donat els XP de l'objectiu assolit (un sol cop, §20.4).
    En una compartida, `balance` és el total de tots els membres.
    """

    id: str
    user_id: int
    name: str
    balance: int
    target: int | None
    color: str
    shared: bool = False
    goal_xp_awarded: bool = False

    def __post_init__(self) -> None:
        if not isinstance(self.id, str) or not self.id:
            raise TypeError("id ha de ser un string no buit (P21)")
        if not isinstance(self.name, str) or not self.name.strip():
            raise ValueError("name no pot ser buit")
        if not isinstance(self.balance, int) or isinstance(self.balance, bool):
            raise TypeError("balance ha de ser un enter en cèntims")
        if self.balance < 0:
            raise ValueError("una guardiola no pot tenir saldo negatiu")
        if self.target is not None:
            if not isinstance(self.target, int) or isinstance(self.target, bool):
                raise TypeError("target ha de ser un enter en cèntims o None")
            if self.target <= 0:
                raise ValueError("target ha de ser > 0")
        if self.color not in POT_COLORS:
            raise ValueError(f"color no vàlid: {self.color!r}")
        if not isinstance(self.shared, bool):
            raise TypeError("shared ha de ser un booleà")


@dataclass
class PotMovement:
    """Entrada de l'historial d'una guardiola (§9.5).

    Camps de l'API: id, amount, concept, date, type. `type` és des del punt de vista
    de la guardiola: una aportació hi fa entrar diners (income) i una retirada
    n'hi fa sortir (expense, §11.3).
    Camps interns (mai a les respostes):
      - pot_id: guardiola a la qual pertany.
      - seq: ordre de creació (creixent). Desempata quan dues dates coincideixen:
        va primer el de seq més gran (P4).
      - user_id: qui ha aportat o retirat (§23.12). `None` a les entrades d'abans i
        a les del seed: són de qui va crear la guardiola.
    """

    id: str
    pot_id: str
    amount: int
    concept: str
    date: datetime
    type: str
    seq: int
    user_id: int | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.id, str) or not self.id:
            raise TypeError("id ha de ser un string no buit")
        if not isinstance(self.amount, int) or isinstance(self.amount, bool):
            raise TypeError("amount ha de ser un enter en cèntims")
        if self.amount <= 0:
            raise ValueError("amount ha de ser > 0; el sentit el dona type")
        if self.type not in TYPES:
            raise ValueError(f"type no vàlid: {self.type!r}")
        if self.date.tzinfo is None:
            raise ValueError("date ha de portar zona horària")
        if self.date.microsecond != 0:
            raise ValueError("date ha de tenir precisió de segons (P7)")

    def sort_key(self) -> tuple[datetime, int]:
        """Clau d'ordenació. Fes servir reverse=True: més recent primer."""
        return (self.date, self.seq)


@dataclass(frozen=True)
class PotMember:
    """Un membre o un convidat d'una guardiola compartida (§23.12). Mai surt tal qual a l'API.

    - status: `pending` mentre el convidat no ha respost, i `member` després d'acceptar.
      Qui la crea hi és com a `member` des del principi. Rebutjar i abandonar esborren la fila.
    - joined_at: quan ha acceptat (o quan la va crear); `None` mentre és pendent.
    - seq: l'ordre de la llista «Aportacions» (§23.2). Es dona en convidar i se'n dona un de
      nou en acceptar: així els membres surten en l'ordre en què han acceptat.
    """

    pot_id: str
    user_id: int
    status: str
    invited_at: datetime
    joined_at: datetime | None
    seq: int

    def __post_init__(self) -> None:
        if self.status not in MEMBER_STATUSES:
            raise ValueError(f"status no vàlid: {self.status!r}")
        if (self.status == MEMBER_PENDING) != (self.joined_at is None):
            raise ValueError("joined_at és None només mentre el convidat és pendent")
        if self.invited_at.tzinfo is None:
            raise ValueError("invited_at ha de portar zona horària")
