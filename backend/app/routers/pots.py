"""Endpoints de les guardioles (US-17 a US-19, docs/api.md §9.2 a §9.5 i §11.2).

Des de la T23.2, crear, aportar i retirar porten també la clau `xp` (§20.3).
"""

from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, StrictInt, StrictStr, field_validator
from pydantic.alias_generators import to_camel

from app.models import POT_COLORS, Pot, PotMovement, XpEntry
from app.repositories import (
    AccountRepository,
    AutoContributionRepository,
    MovementRepository,
    OutboxRepository,
    PotRepository,
    UserRepository,
    XpRepository,
)
from app.repositories.atomic import Atomic
from app.routers.current_user import current_user_id
from app.routers.dependencies import (
    account_repository,
    atomic,
    auto_contribution_repository,
    movement_repository,
    outbox_repository,
    pot_repository,
    user_repository,
    xp_repository,
)
from app.routers.schemas import MovementResponse
from app.services.pot_progress import GoalStatus, pot_progress
from app.services.pot_service import (
    ContributionResult,
    PotCreationResult,
    WithdrawalResult,
    contribute,
    create_pot,
    list_pot_movements,
    list_pots,
    withdraw,
)
from app.services.xp_service import XpResult

router = APIRouter(tags=["pots"])


class PotResponse(BaseModel):
    """Objecte `Pot` del contracte (§9.1), sense el camp intern `user_id`.

    `percentage` i `goalStatus` (§11.1) no es desen: surten del saldo d'aquest moment.
    Les dues claus hi són sempre, també quan valen `null`.
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    id: str
    name: str
    balance: int
    target: int | None
    color: str
    percentage: int | None
    goal_status: GoalStatus | None

    @classmethod
    def from_pot(cls, pot: Pot) -> "PotResponse":
        progress = pot_progress(pot.balance, pot.target)
        return cls(
            id=pot.id,
            name=pot.name,
            balance=pot.balance,
            target=pot.target,
            color=pot.color,
            percentage=progress.percentage,
            goal_status=progress.goal_status,
        )


class XpEntryResponse(BaseModel):
    """Objecte `XpEntry` (§20.1), sense els camps interns `user_id`, `seq`, `pot_id` i `reversed`."""

    id: str
    amount: int
    type: str
    reason: str
    concept: str
    date: str

    @classmethod
    def from_entry(cls, entry: XpEntry) -> "XpEntryResponse":
        return cls(
            id=entry.id,
            amount=entry.amount,
            type=entry.type,
            reason=entry.reason,
            concept=entry.concept,
            # isoformat() conserva el desplaçament de Madrid que demana §1.
            date=entry.date.isoformat(),
        )


class XpResponse(BaseModel):
    """La clau `xp` de les accions (§20.3): els canvis que ha fet la petició i el total nou.

    `changes` va en l'ordre en què han passat i és buit si no n'hi ha cap. El `level`
    i el `levelUp` els afegeix la T24.1.
    """

    changes: list[XpEntryResponse]
    total: int

    @classmethod
    def from_result(cls, result: XpResult) -> "XpResponse":
        return cls(changes=[XpEntryResponse.from_entry(entry) for entry in result.changes], total=result.total)


class PotListResponse(BaseModel):
    """Cos de `GET /api/pots`: `{ items }`."""

    items: list[PotResponse]


class CreatePotRequest(BaseModel):
    """Cos de la petició: `{ name, target?, color? }` (§9.3).

    Tipus estrictes, com el `amount` de la recàrrega (P5): `"300"`, `300.0` o
    `300.5` a `target`, o un número a `name`, són un `422 VALIDATION_ERROR`.
    `target` i `color` poden faltar o valer `null`.
    """

    name: StrictStr
    target: StrictInt | None = None
    color: StrictStr | None = None

    @field_validator("color")
    @classmethod
    def _color_in_closed_list(cls, color: str | None) -> str | None:
        # Un color fora de la llista és un error de format (VALIDATION_ERROR), no de negoci.
        if color is not None and color not in POT_COLORS:
            raise ValueError("color fora de la llista tancada")
        return color


class PotCreatedResponse(BaseModel):
    """Cos de la resposta `201` de `POST /api/pots`: `{ pot, xp }` (§20.8, P136).

    Abans de la T23.2 era el `Pot` sol. Ara crear una guardiola pot canviar dues
    coses, la guardiola i els XP, com l'aportació, que respon diverses claus.
    """

    pot: PotResponse
    xp: XpResponse

    @classmethod
    def from_result(cls, result: PotCreationResult) -> "PotCreatedResponse":
        return cls(pot=PotResponse.from_pot(result.pot), xp=XpResponse.from_result(result.xp))


class ContributionRequest(BaseModel):
    """Cos de la petició: `{ amount }` en cèntims (§9.4).

    `StrictInt` (P5): `"30"`, `30.0`, `30.5` o `true` són un `422 VALIDATION_ERROR`.
    """

    amount: StrictInt


class ContributionResponse(BaseModel):
    """Cos de la resposta `201`: `{ balance, pot, movement, xp }` (§9.4 i §20.3)."""

    balance: int
    pot: PotResponse
    movement: MovementResponse
    xp: XpResponse

    @classmethod
    def from_result(cls, result: ContributionResult) -> "ContributionResponse":
        return cls(
            balance=result.balance,
            pot=PotResponse.from_pot(result.pot),
            movement=MovementResponse.from_movement(result.movement),
            xp=XpResponse.from_result(result.xp),
        )


class WithdrawalRequest(BaseModel):
    """Cos de la petició: `{ amount }` en cèntims (§11.2), estricte com l'aportació (P5)."""

    amount: StrictInt


class WithdrawalResponse(BaseModel):
    """Cos de la resposta `201`: `{ balance, pot, movement, xp }` (§11.2 i §20.3)."""

    balance: int
    pot: PotResponse
    movement: MovementResponse
    xp: XpResponse

    @classmethod
    def from_result(cls, result: WithdrawalResult) -> "WithdrawalResponse":
        return cls(
            balance=result.balance,
            pot=PotResponse.from_pot(result.pot),
            movement=MovementResponse.from_movement(result.movement),
            xp=XpResponse.from_result(result.xp),
        )


class PotMovementResponse(BaseModel):
    """Entrada de l'historial (§9.5), sense els camps interns `pot_id` i `seq`."""

    id: str
    amount: int
    concept: str
    date: str
    type: str

    @classmethod
    def from_entry(cls, entry: PotMovement) -> "PotMovementResponse":
        return cls(
            id=entry.id,
            amount=entry.amount,
            concept=entry.concept,
            # isoformat() conserva el desplaçament de Madrid (+02:00 / +01:00) que demana §1.
            date=entry.date.isoformat(),
            type=entry.type,
        )


class PotMovementListResponse(BaseModel):
    """Cos de `GET /api/pots/{potId}/movements`: `{ items }`."""

    items: list[PotMovementResponse]


@router.get("/pots")
def get_pots(
    user_id: Annotated[int, Depends(current_user_id)],
    pots: Annotated[PotRepository, Depends(pot_repository)],
) -> PotListResponse:
    return PotListResponse(items=[PotResponse.from_pot(pot) for pot in list_pots(user_id, pots)])


@router.post("/pots", status_code=status.HTTP_201_CREATED)
def post_pot(
    body: CreatePotRequest,
    user_id: Annotated[int, Depends(current_user_id)],
    pots: Annotated[PotRepository, Depends(pot_repository)],
    users: Annotated[UserRepository, Depends(user_repository)],
    xp_entries: Annotated[XpRepository, Depends(xp_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> PotCreatedResponse:
    # Amb Firestore, els comptadors, la guardiola nova i els XP van junts (TR01.1, §20.4).
    result = run.run(lambda: create_pot(user_id, body.name, body.target, body.color, pots, users, xp_entries))
    return PotCreatedResponse.from_result(result)


@router.post("/pots/{pot_id}/contributions", status_code=status.HTTP_201_CREATED)
def post_contribution(
    pot_id: str,
    body: ContributionRequest,
    user_id: Annotated[int, Depends(current_user_id)],
    accounts: Annotated[AccountRepository, Depends(account_repository)],
    pots: Annotated[PotRepository, Depends(pot_repository)],
    movements: Annotated[MovementRepository, Depends(movement_repository)],
    users: Annotated[UserRepository, Depends(user_repository)],
    xp_entries: Annotated[XpRepository, Depends(xp_repository)],
    autos: Annotated[AutoContributionRepository, Depends(auto_contribution_repository)],
    outbox: Annotated[OutboxRepository, Depends(outbox_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> ContributionResponse:
    # Les escriptures de l'aportació i dels XP, i la pausa de l'automàtica si arriba a
    # l'objectiu (§19.7), tot o res (TR01.1, §20.4).
    result = run.run(
        lambda: contribute(user_id, pot_id, body.amount, accounts, pots, movements, users, xp_entries, autos, outbox)
    )
    return ContributionResponse.from_result(result)


@router.post("/pots/{pot_id}/withdrawals", status_code=status.HTTP_201_CREATED)
def post_withdrawal(
    pot_id: str,
    body: WithdrawalRequest,
    user_id: Annotated[int, Depends(current_user_id)],
    accounts: Annotated[AccountRepository, Depends(account_repository)],
    pots: Annotated[PotRepository, Depends(pot_repository)],
    movements: Annotated[MovementRepository, Depends(movement_repository)],
    users: Annotated[UserRepository, Depends(user_repository)],
    xp_entries: Annotated[XpRepository, Depends(xp_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> WithdrawalResponse:
    # Les escriptures de la retirada i dels XP, tot o res (TR01.1), com l'aportació.
    result = run.run(lambda: withdraw(user_id, pot_id, body.amount, accounts, pots, movements, users, xp_entries))
    return WithdrawalResponse.from_result(result)


@router.get("/pots/{pot_id}/movements")
def get_pot_movements(
    pot_id: str,
    user_id: Annotated[int, Depends(current_user_id)],
    pots: Annotated[PotRepository, Depends(pot_repository)],
) -> PotMovementListResponse:
    entries = list_pot_movements(user_id, pot_id, pots)
    return PotMovementListResponse(items=[PotMovementResponse.from_entry(entry) for entry in entries])
