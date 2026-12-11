"""Preferències de notificacions (US-38, T38.1, docs/api.md §22.6).

Fitxer propi perquè no xoqui amb el router del perfil (T36.2) ni amb el de la
contrasenya (T37.1).
"""

from typing import Annotated

from fastapi import APIRouter, Body, Depends
from pydantic import StrictBool

from app.repositories import UserRepository
from app.repositories.atomic import Atomic
from app.routers.current_user import current_user_id
from app.routers.dependencies import atomic, user_repository
from app.services.notification_preferences_service import get_preferences, update_preferences

router = APIRouter(tags=["profile"])


@router.get("/profile/notifications")
def get_notification_preferences(
    user_id: Annotated[int, Depends(current_user_id)],
    users: Annotated[UserRepository, Depends(user_repository)],
) -> dict[str, bool]:
    """`NotificationPreferences`: les quatre claus, sempre (§22.6)."""
    return get_preferences(user_id, users)


@router.post("/profile/notifications")
def post_notification_preferences(
    user_id: Annotated[int, Depends(current_user_id)],
    # StrictBool: "no", 1 o null no són booleans → 422 VALIDATION_ERROR (§22.6).
    changes: Annotated[dict[str, StrictBool], Body()],
    users: Annotated[UserRepository, Depends(user_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> dict[str, bool]:
    """Desa un o més interruptors i torna les quatre preferències ja desades."""
    return update_preferences(user_id, changes, users, atomic=run)
