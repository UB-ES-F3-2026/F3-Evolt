"""Endpoints de les guardioles (US-17 a US-19, docs/api.md §9.2 a §9.5 i §11.2) i de les
compartides (US-32, §23).

Des de la T23.2, crear, aportar i retirar porten també la clau `xp` (§20.3).
"""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, StrictStr, field_validator, model_validator
from pydantic.alias_generators import to_camel

from app.models import POT_COLORS, PotMovement, XpEntry
from app.repositories import (
    AccountRepository,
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
    movement_repository,
    outbox_repository,
    pot_repository,
    user_repository,
    xp_repository,
)
from app.routers.schemas import MovementResponse
from app.routers.users import UserSummaryResponse
from app.services.pot_progress import GoalStatus, pot_progress
from app.services.pot_service import (
    ContributionResult,
    LeaveResult,
    MemberView,
    PotCreationResult,
    PotInvitation,
    PotView,
    WithdrawalResult,
    accept_invitation,
    contribute,
    create_pot,
    leave_pot,
    list_pot_movements,
    list_pots,
    reject_invitation,
    withdraw,
)
from app.services.xp_service import XpResult

router = APIRouter(tags=["pots"])


class PotMemberResponse(BaseModel):
    """Objecte `PotMember` (§23.2): d'un altre membre, només el nom i el que ha aportat."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    user: UserSummaryResponse
    status: str
    contributed: int
    is_creator: bool
    is_me: bool

    @classmethod
    def from_member(cls, member: MemberView) -> "PotMemberResponse":
        return cls(
            user=UserSummaryResponse.from_summary(member.user),
            status=member.status,
            contributed=member.contributed,
            is_creator=member.is_creator,
            is_me=member.is_me,
        )


class PotResponse(BaseModel):
    """Objecte `Pot` del contracte (§9.1 i §23.1), sense el camp intern `user_id`.

    `percentage` i `goalStatus` (§11.1) no es desen: surten del saldo d'aquest moment.
    Totes les claus hi són sempre, també quan valen `null`.
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    id: str
    name: str
    balance: int
    target: int | None
    color: str
    percentage: int | None
    goal_status: GoalStatus | None
    shared: bool
    is_creator: bool
    my_contribution: int | None
    members: list[PotMemberResponse] | None

    @classmethod
    def from_view(cls, view: PotView) -> "PotResponse":
        pot = view.pot
        progress = pot_progress(pot.balance, pot.target)
        return cls(
            id=pot.id,
            name=pot.name,
            balance=pot.balance,
            target=pot.target,
            color=pot.color,
            percentage=progress.percentage,
            goal_status=progress.goal_status,
            shared=pot.shared,
            is_creator=view.is_creator,
            my_contribution=view.my_contribution,
            members=None if view.members is None else [PotMemberResponse.from_member(m) for m in view.members],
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


class PotInvitationResponse(BaseModel):
    """Objecte `PotInvitation` (§23.4): sense el saldo ni els membres."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    pot_id: str
    name: str
    target: int | None
    color: str
    sender: UserSummaryResponse = Field(alias="from")
    date: str

    @classmethod
    def from_invitation(cls, invitation: PotInvitation) -> "PotInvitationResponse":
        return cls(
            pot_id=invitation.pot.id,
            name=invitation.pot.name,
            target=invitation.pot.target,
            color=invitation.pot.color,
            sender=UserSummaryResponse.from_summary(invitation.sender),
            # isoformat() conserva el desplaçament de Madrid (+02:00 / +01:00) que demana §1.
            date=invitation.date.isoformat(),
        )


class PotListResponse(BaseModel):
    """Cos de `GET /api/pots`: `{ items, invitations }` (§23.4)."""

    items: list[PotResponse]
    invitations: list[PotInvitationResponse]


class PotAcceptedResponse(BaseModel):
    """Cos de `POST /api/pots/{potId}/accept`: `{ pot }` (§23.5)."""

    pot: PotResponse


class StatusResponse(BaseModel):
    """Cos de `POST /api/pots/{potId}/reject`: `{ "status": "ok" }` (§23.5)."""

    status: Literal["ok"] = "ok"


class LeaveResponse(BaseModel):
    """Cos de `POST /api/pots/{potId}/leave`: `{ balance, movement, xp }` (§23.7 i §20.3)."""

    balance: int
    # Sense valor per defecte: `movement: null` ha de sortir sempre al JSON.
    movement: MovementResponse | None
    xp: XpResponse

    @classmethod
    def from_result(cls, result: LeaveResult) -> "LeaveResponse":
        movement = None if result.movement is None else MovementResponse.from_movement(result.movement)
        return cls(balance=result.balance, movement=movement, xp=XpResponse.from_result(result.xp))


class CreatePotRequest(BaseModel):
    """Cos de la petició: `{ name, target?, color?, shared?, inviteeIds? }` (§9.3 i §23.3).

    Tipus estrictes, com el `amount` de la recàrrega (P5): `"300"`, `300.0` o
    `300.5` a `target`, o un número a `name`, són un `422 VALIDATION_ERROR`.
    `target`, `color`, `shared` i `inviteeIds` poden faltar o valer `null`.
    """

    name: StrictStr
    target: StrictInt | None = None
    color: StrictStr | None = None
    shared: StrictBool | None = None
    invitee_ids: list[StrictStr] | None = Field(default=None, alias="inviteeIds")

    @model_validator(mode="after")
    def _invitees_only_when_shared(self) -> "CreatePotRequest":
        # Convidats en una guardiola normal: error de format, no de negoci (§23.3, pas 1).
        if not self.shared and self.invitee_ids:
            raise ValueError("inviteeIds només amb shared: true")
        return self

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
        return cls(pot=PotResponse.from_view(result.pot), xp=XpResponse.from_result(result.xp))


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
            pot=PotResponse.from_view(result.pot),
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
            pot=PotResponse.from_view(result.pot),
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
    users: Annotated[UserRepository, Depends(user_repository)],
) -> PotListResponse:
    found = list_pots(user_id, pots, users)
    return PotListResponse(
        items=[PotResponse.from_view(view) for view in found.items],
        invitations=[PotInvitationResponse.from_invitation(item) for item in found.invitations],
    )


@router.post("/pots", status_code=status.HTTP_201_CREATED, response_model_by_alias=True)
def post_pot(
    body: CreatePotRequest,
    user_id: Annotated[int, Depends(current_user_id)],
    pots: Annotated[PotRepository, Depends(pot_repository)],
    users: Annotated[UserRepository, Depends(user_repository)],
    outbox: Annotated[OutboxRepository, Depends(outbox_repository)],
    xp_entries: Annotated[XpRepository, Depends(xp_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> PotCreatedResponse:
    # Amb Firestore, els comptadors, la guardiola, els convidats, els avisos i els XP van junts.
    result = run.run(
        lambda: create_pot(
            user_id,
            body.name,
            body.target,
            body.color,
            pots,
            users,
            outbox,
            xp_entries,
            shared=bool(body.shared),
            invitee_ids=body.invitee_ids,
        )
    )
    return PotCreatedResponse.from_result(result)


@router.post("/pots/{pot_id}/accept")
def post_accept(
    pot_id: str,
    user_id: Annotated[int, Depends(current_user_id)],
    pots: Annotated[PotRepository, Depends(pot_repository)],
    users: Annotated[UserRepository, Depends(user_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> PotAcceptedResponse:
    view = run.run(lambda: accept_invitation(user_id, pot_id, pots, users))
    return PotAcceptedResponse(pot=PotResponse.from_view(view))


@router.post("/pots/{pot_id}/reject")
def post_reject(
    pot_id: str,
    user_id: Annotated[int, Depends(current_user_id)],
    pots: Annotated[PotRepository, Depends(pot_repository)],
    users: Annotated[UserRepository, Depends(user_repository)],
    outbox: Annotated[OutboxRepository, Depends(outbox_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> StatusResponse:
    run.run(lambda: reject_invitation(user_id, pot_id, pots, users, outbox))
    return StatusResponse()


@router.post("/pots/{pot_id}/leave")
def post_leave(
    pot_id: str,
    user_id: Annotated[int, Depends(current_user_id)],
    accounts: Annotated[AccountRepository, Depends(account_repository)],
    pots: Annotated[PotRepository, Depends(pot_repository)],
    movements: Annotated[MovementRepository, Depends(movement_repository)],
    users: Annotated[UserRepository, Depends(user_repository)],
    xp_entries: Annotated[XpRepository, Depends(xp_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> LeaveResponse:
    # El retorn, l'historial, la baixa del membre i els XP, tot o res (§23.7).
    result = run.run(lambda: leave_pot(user_id, pot_id, accounts, pots, movements, users, xp_entries))
    return LeaveResponse.from_result(result)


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
    run: Annotated[Atomic, Depends(atomic)],
) -> ContributionResponse:
    # Les escriptures de l'aportació i dels XP, tot o res (TR01.1, §20.4).
    result = run.run(lambda: contribute(user_id, pot_id, body.amount, accounts, pots, movements, users, xp_entries))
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
