"""Endpoints dels XP: el nivell i l'historial (T24.1 · US-24, docs/api.md §20.6 i §20.7)."""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.repositories import UserRepository, XpRepository
from app.routers.current_user import current_user_id
from app.routers.dependencies import user_repository, xp_repository
from app.routers.schemas import XpEntryResponse, XpStatusResponse
from app.services.xp_service import get_xp_status, list_history

router = APIRouter(tags=["xp"])


class XpHistoryResponse(BaseModel):
    """Cos de `GET /api/xp/history`: `{ items }`, del més recent al més antic."""

    items: list[XpEntryResponse]


@router.get("/xp")
def get_xp(
    user_id: Annotated[int, Depends(current_user_id)],
    users: Annotated[UserRepository, Depends(user_repository)],
) -> XpStatusResponse:
    return XpStatusResponse.from_status(get_xp_status(user_id, users))


@router.get("/xp/history")
def get_xp_history(
    user_id: Annotated[int, Depends(current_user_id)],
    xp_entries: Annotated[XpRepository, Depends(xp_repository)],
) -> XpHistoryResponse:
    return XpHistoryResponse(items=[XpEntryResponse.from_entry(entry) for entry in list_history(user_id, xp_entries)])
