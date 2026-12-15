"""Endpoint del resum de la pantalla principal (T07.5, docs/api.md §4.1 i §20.8)."""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

from app.repositories import AccountRepository, MovementRepository, PotRepository, UserRepository, XpRepository
from app.repositories.atomic import Atomic
from app.routers.current_user import current_user_id
from app.routers.dependencies import (
    account_repository,
    atomic,
    movement_repository,
    pot_repository,
    user_repository,
    xp_repository,
)
from app.routers.schemas import MovementResponse, XpResponse, XpStatusResponse
from app.services.home_service import HomeSummary, get_home_summary

router = APIRouter(tags=["home"])


class HomeResponse(BaseModel):
    """Cos de `GET /api/home`, amb les claus en camelCase (§1)."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    balance: int
    total_saved: int
    last_movements: list[MovementResponse]
    xp: XpStatusResponse
    pending_xp: XpResponse

    @classmethod
    def from_summary(cls, summary: HomeSummary) -> "HomeResponse":
        return cls(
            balance=summary.balance,
            total_saved=summary.total_saved,
            last_movements=[
                MovementResponse.from_movement(movement) for movement in summary.last_movements
            ],
            xp=XpStatusResponse.from_status(summary.xp),
            pending_xp=XpResponse.from_result(summary.pending_xp),
        )


@router.get("/home")
def get_home(
    user_id: Annotated[int, Depends(current_user_id)],
    accounts: Annotated[AccountRepository, Depends(account_repository)],
    pots: Annotated[PotRepository, Depends(pot_repository)],
    movements: Annotated[MovementRepository, Depends(movement_repository)],
    users: Annotated[UserRepository, Depends(user_repository)],
    xp_entries: Annotated[XpRepository, Depends(xp_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> HomeResponse:
    # Atòmic: marcar els XP pendents com a avisats va a la mateixa operació que els llegeix.
    summary = run.run(lambda: get_home_summary(user_id, accounts, pots, movements, users, xp_entries))
    return HomeResponse.from_summary(summary)
