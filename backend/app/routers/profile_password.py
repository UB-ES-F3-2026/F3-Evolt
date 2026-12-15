"""Canviar la contrasenya (T37.1 · US-37, docs/api.md §22.5).

Ruta protegida: sense sessió, `401 UNAUTHENTICATED` (§8.2).
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field, StrictStr

from app.repositories import OutboxRepository, SessionRepository, UserRepository
from app.repositories.atomic import Atomic
from app.routers.current_user import bearer_token, current_user_id
from app.routers.dependencies import atomic, outbox_repository, session_repository, user_repository
from app.services.password_change_service import change_password

router = APIRouter(tags=["profile"])


class ChangePasswordRequest(BaseModel):
    """Cos de la petició: `{ currentPassword, newPassword }`.

    «Repeteix la contrasenya nova» només és a la pantalla: no s'envia (§22.5).
    Tipus estrictes, com al registre: un número en lloc del text és `422 VALIDATION_ERROR`.
    """

    current_password: StrictStr = Field(alias="currentPassword")
    new_password: StrictStr = Field(alias="newPassword")


class StatusResponse(BaseModel):
    """Cos `{ status: "ok" }`."""

    status: str = "ok"


@router.post("/profile/password")
def post_profile_password(
    body: ChangePasswordRequest,
    user_id: Annotated[int, Depends(current_user_id)],
    users: Annotated[UserRepository, Depends(user_repository)],
    sessions: Annotated[SessionRepository, Depends(session_repository)],
    outbox: Annotated[OutboxRepository, Depends(outbox_repository)],
    run: Annotated[Atomic, Depends(atomic)],
    authorization: Annotated[str | None, Header()] = None,
) -> StatusResponse:
    """Aquesta sessió (la del token) continua oberta i es tanquen les altres.

    Tot o res (TR01.1): la contrasenya, el comptador, les sessions i l'avís.
    El servei fa el bcrypt fora de l'`atomic`.
    """
    change_password(
        user_id,
        bearer_token(authorization),
        body.current_password,
        body.new_password,
        users,
        sessions,
        outbox,
        atomic=run,
    )
    return StatusResponse()
