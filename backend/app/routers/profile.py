"""Editar el perfil (T36.2 · US-36, docs/api.md §22.1 a §22.4).

Rutes protegides: sense sessió, `401 UNAUTHENTICATED` (§8.2). El router només
llegeix la petició, crida el servei i converteix l'usuari en el `Profile`.
"""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, StrictStr
from pydantic.alias_generators import to_camel

from app.models import User
from app.repositories import IdentifierChangeCodeRepository, OutboxRepository, UserRepository
from app.repositories.atomic import Atomic
from app.routers.current_user import current_user_id
from app.routers.dependencies import (
    atomic,
    identifier_change_code_repository,
    outbox_repository,
    user_repository,
)
from app.services.profile_service import (
    confirm_identifier_change,
    get_profile,
    request_identifier_change,
    update_name,
)
from app.services.user_search import public_user_id

router = APIRouter(tags=["profile"])


class ProfileResponse(BaseModel):
    """L'objecte `Profile` (§22.1), amb les claus en camelCase. Mai hi surten la contrasenya,
    el hash ni cap codi."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    id: str
    name: str | None
    username: str
    identifier: str
    identifier_type: str

    @classmethod
    def from_user(cls, user: User) -> "ProfileResponse":
        return cls(
            id=public_user_id(user.id),
            # Sense nom (els registrats a la US-01), `null`: l'avatar fa servir l'@usuari.
            name=user.name or None,
            username=user.visible_username,
            identifier=user.identifier,
            identifier_type=user.identifier_type,
        )


class UpdateNameRequest(BaseModel):
    """Cos de la petició: `{ name }`. Un número en lloc del text és `422 VALIDATION_ERROR`."""

    name: StrictStr


class IdentifierCodeRequest(BaseModel):
    """Cos de la petició: `{ identifier }`, la dada nova."""

    identifier: StrictStr


class IdentifierCodeResponse(BaseModel):
    """Cos `{ identifier }`: la dada nova normalitzada, que mostra «Verifica'l»."""

    identifier: str


class ConfirmIdentifierRequest(BaseModel):
    """Cos de la petició: `{ identifier, code }`. El codi és un string, com a §8.6."""

    identifier: StrictStr
    code: StrictStr


@router.get("/profile")
def get_my_profile(
    user_id: Annotated[int, Depends(current_user_id)],
    users: Annotated[UserRepository, Depends(user_repository)],
) -> ProfileResponse:
    return ProfileResponse.from_user(get_profile(user_id, users))


@router.post("/profile")
def post_profile(
    body: UpdateNameRequest,
    user_id: Annotated[int, Depends(current_user_id)],
    users: Annotated[UserRepository, Depends(user_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> ProfileResponse:
    return ProfileResponse.from_user(run.run(lambda: update_name(user_id, body.name, users)))


@router.post("/profile/identifier/code")
def post_identifier_code(
    body: IdentifierCodeRequest,
    user_id: Annotated[int, Depends(current_user_id)],
    users: Annotated[UserRepository, Depends(user_repository)],
    codes: Annotated[IdentifierChangeCodeRepository, Depends(identifier_change_code_repository)],
    outbox: Annotated[OutboxRepository, Depends(outbox_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> IdentifierCodeResponse:
    """Tot o res (TR01.1): el codi i el missatge de la bústia."""
    identifier = run.run(lambda: request_identifier_change(user_id, body.identifier, users, codes, outbox))
    return IdentifierCodeResponse(identifier=identifier)


@router.post("/profile/identifier")
def post_identifier(
    body: ConfirmIdentifierRequest,
    user_id: Annotated[int, Depends(current_user_id)],
    users: Annotated[UserRepository, Depends(user_repository)],
    codes: Annotated[IdentifierChangeCodeRepository, Depends(identifier_change_code_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> ProfileResponse:
    """Tot o res (TR01.1): dos codis incorrectes alhora compten com a dos intents, i dos
    usuaris que verifiquen la mateixa dada alhora no se la poden quedar tots dos (§22.10)."""
    user = run.run(lambda: confirm_identifier_change(user_id, body.identifier, body.code, users, codes))
    return ProfileResponse.from_user(user)
