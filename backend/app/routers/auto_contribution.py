"""Endpoints de l'aportació automàtica (T21.2 · US-21, docs/api.md §19.2 i §19.3)."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, StrictInt, model_validator
from pydantic.alias_generators import to_camel

from app.models import FREQUENCY_MONTHLY, FREQUENCY_WEEKLY, AutoContribution, last_day
from app.repositories import AutoContributionRepository, PotRepository
from app.repositories.atomic import Atomic
from app.routers.current_user import current_user_id
from app.routers.dependencies import atomic, auto_contribution_repository, pot_repository
from app.services.auto_contribution_service import get_auto_contribution, schedule

router = APIRouter(tags=["auto-contribution"])


class AutoContributionResponse(BaseModel):
    """Objecte `AutoContribution` (§19.1), sense el camp intern `user_id`. Les claus hi són sempre."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    pot_id: str
    amount: int
    frequency: str
    day: int
    status: str
    paused_reason: str | None
    next_date: str | None

    @classmethod
    def from_auto(cls, auto: AutoContribution) -> "AutoContributionResponse":
        return cls(
            pot_id=auto.pot_id,
            amount=auto.amount,
            frequency=auto.frequency,
            day=auto.day,
            status=auto.status,
            paused_reason=auto.paused_reason,
            # isoformat() conserva el desplaçament de Madrid (+01:00 / +02:00) que demana §1.
            next_date=auto.next_date.isoformat() if auto.next_date is not None else None,
        )


class AutoContributionEnvelope(BaseModel):
    """Cos de `GET /api/pots/{potId}/auto-contribution`: `{ autoContribution }`, `null` si no n'hi ha."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    auto_contribution: AutoContributionResponse | None


class ScheduleRequest(BaseModel):
    """Cos de la petició: `{ amount, frequency, day }` (§19.3), amb enters estrictes (P5).

    Un dia fora del rang de la freqüència és un error de format (`VALIDATION_ERROR`).
    """

    amount: StrictInt
    frequency: Literal[FREQUENCY_WEEKLY, FREQUENCY_MONTHLY]
    day: StrictInt

    @model_validator(mode="after")
    def _day_in_range(self) -> "ScheduleRequest":
        if not 1 <= self.day <= last_day(self.frequency):
            raise ValueError("day fora del rang de la freqüència")
        return self


@router.get("/pots/{pot_id}/auto-contribution")
def get_pot_auto_contribution(
    pot_id: str,
    user_id: Annotated[int, Depends(current_user_id)],
    pots: Annotated[PotRepository, Depends(pot_repository)],
    autos: Annotated[AutoContributionRepository, Depends(auto_contribution_repository)],
) -> AutoContributionEnvelope:
    # Les pendents ja s'han fet a `current_user_id`: la resposta té l'estat del moment.
    auto = get_auto_contribution(user_id, pot_id, pots, autos)
    return AutoContributionEnvelope(auto_contribution=AutoContributionResponse.from_auto(auto) if auto else None)


@router.post("/pots/{pot_id}/auto-contribution", status_code=status.HTTP_201_CREATED)
def post_pot_auto_contribution(
    pot_id: str,
    body: ScheduleRequest,
    user_id: Annotated[int, Depends(current_user_id)],
    pots: Annotated[PotRepository, Depends(pot_repository)],
    autos: Annotated[AutoContributionRepository, Depends(auto_contribution_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> AutoContributionResponse:
    auto = run.run(lambda: schedule(user_id, pot_id, body.amount, body.frequency, body.day, pots, autos))
    return AutoContributionResponse.from_auto(auto)
