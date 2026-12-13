"""Editar el perfil (T36.2 · US-36, docs/api.md §22.1 a §22.4).

- El nom visible: d'1 a 40 caràcters, sense els espais dels extrems (§22.2).
- L'email o el telèfon amb què s'entra: es demana un codi de 6 xifres que arriba
  a la dada nova (§22.3) i, amb el codi correcte, la dada canvia (§22.4). Les
  regles del codi són les de la US-02 (§8.1): caduca als 10 minuts i el 5è codi
  incorrecte el bloqueja.
- Cap d'aquests canvis tanca cap sessió.
"""

import re
import secrets
from dataclasses import replace
from datetime import datetime

from app.models import CODE_LENGTH, IDENTIFIER_PHONE, User, now_madrid
from app.repositories import IdentifierChangeCodeRepository, OutboxRepository, UserRepository
from app.services.errors import (
    ALREADY_REGISTERED,
    CODE_EXPIRED,
    INVALID_CODE,
    INVALID_NAME,
    SAME_IDENTIFIER,
    TOO_MANY_ATTEMPTS,
    VALIDATION_ERROR,
    ApiError,
)
from app.services.identifier import Identifier, InvalidIdentifier, normalize_identifier
from app.services.notifications import send_code_to
from app.services.verification_service import CODE_VALIDITY, MAX_FAILED_ATTEMPTS

MAX_NAME_LENGTH = 40

# Exactament 6 xifres 0-9 (re.ASCII: sense ell, `\d` accepta xifres d'altres alfabets).
_CODE_FORMAT = re.compile(rf"\d{{{CODE_LENGTH}}}", re.ASCII)


def get_profile(user_id: int, users: UserRepository) -> User:
    """L'usuari de la sessió, per al `Profile` (§22.1). No canvia res."""
    return users.get(user_id)


def update_name(user_id: int, raw_name: str, users: UserRepository) -> User:
    """Desa el nom visible i retorna l'usuari amb el nom nou (§22.2).

    Ordre, s'atura al primer error:
      1. Sense els espais dels extrems, més de 40 caràcters → VALIDATION_ERROR
         (la pantalla no ho deixa escriure; decisió del PO a la PR #382).
      2. Buit o només espais → INVALID_NAME.
    Desar el mateix nom respon igual i no canvia res.
    """
    name = raw_name.strip()
    if len(name) > MAX_NAME_LENGTH:
        raise ApiError(VALIDATION_ERROR)
    if not name:
        raise ApiError(INVALID_NAME)
    user = users.get(user_id)
    if user.name == name:
        return user
    users.set_name(user_id, name)
    # Sense tornar a llegir: a Firestore, dins d'una transacció no es pot llegir després d'escriure.
    return replace(user, name=name)


def request_identifier_change(
    user_id: int,
    raw_identifier: str,
    users: UserRepository,
    codes: IdentifierChangeCodeRepository,
    outbox: OutboxRepository,
    now: datetime | None = None,
) -> str:
    """«Enviar codi» i «Envia'm un codi nou» (§22.3). Retorna la dada nova normalitzada.

    Ordre, s'atura al primer error:
      1. Identificador no vàlid → VALIDATION_ERROR.
      2. És el meu identificador → SAME_IDENTIFIER.
      3. És l'identificador d'un altre compte (pendent o actiu) o el telèfon d'un
         altre usuari → ALREADY_REGISTERED (P166).
    El codi nou substitueix l'anterior (intents a zero i 10 minuts nous) i va a la
    bústia **de la dada nova**. El compte encara no canvia.
    """
    now = now or now_madrid()
    identifier = _normalize(raw_identifier)
    user = users.get(user_id)
    if identifier.value == user.identifier:
        raise ApiError(SAME_IDENTIFIER)
    if _taken_by_someone_else(identifier, user_id, users):
        raise ApiError(ALREADY_REGISTERED)

    # `secrets` i no `random`: el codi és una credencial (§22.10), com a la US-02.
    code = f"{secrets.randbelow(10**CODE_LENGTH):0{CODE_LENGTH}d}"
    codes.replace(user_id, identifier.value, identifier.type, code, now)
    send_code_to(identifier.value, identifier.type, code, now, outbox)
    return identifier.value


def confirm_identifier_change(
    user_id: int,
    raw_identifier: str,
    code: str,
    users: UserRepository,
    codes: IdentifierChangeCodeRepository,
    now: datetime | None = None,
) -> User:
    """«Verifica'l» (§22.4): amb el codi correcte, canvia la dada i retorna l'usuari.

    El mateix ordre que el registre (§8.6), s'atura al primer error:
      1. Identificador no vàlid o codi que no són 6 xifres → VALIDATION_ERROR (no compta).
      2. Cap canvi pendent cap a aquesta dada → INVALID_CODE (no compta).
      3. Codi bloquejat per 5 errors → TOO_MANY_ATTEMPTS, encara que ara sigui correcte.
      4. Codi caducat → CODE_EXPIRED (no compta).
      5. Codi incorrecte → suma un intent: al 5è, TOO_MANY_ATTEMPTS; si no, INVALID_CODE.
      6. Un altre compte s'ha quedat la dada mentrestant → ALREADY_REGISTERED, i el codi deixa de servir.
    Cap sessió es tanca; la contrasenya i el bloqueig de login no canvien.
    """
    now = now or now_madrid()
    identifier = _normalize(raw_identifier)
    if not _CODE_FORMAT.fullmatch(code):
        raise ApiError(VALIDATION_ERROR)

    user = users.get(user_id)
    pending = codes.get(user_id)
    if pending is None or pending.new_identifier != identifier.value:
        raise ApiError(INVALID_CODE)
    if pending.failed_attempts >= MAX_FAILED_ATTEMPTS:
        raise ApiError(TOO_MANY_ATTEMPTS)
    if now - pending.created_at >= CODE_VALIDITY:
        raise ApiError(CODE_EXPIRED)
    # compare_digest: triga el mateix encara que el codi sigui incorrecte.
    if not secrets.compare_digest(code, pending.code):
        failed = codes.record_failure(user_id)
        raise ApiError(TOO_MANY_ATTEMPTS if failed >= MAX_FAILED_ATTEMPTS else INVALID_CODE)
    if _taken_by_someone_else(identifier, user_id, users):
        codes.delete(user_id)
        raise ApiError(ALREADY_REGISTERED)

    users.change_identifier(user_id, pending.new_identifier, pending.new_identifier_type)
    codes.delete(user_id)
    # Sense tornar a llegir (a Firestore, cap lectura després d'escriure): els mateixos canvis
    # que `change_identifier`, també el `phone` si la dada nova és un telèfon.
    phone = pending.new_identifier if pending.new_identifier_type == IDENTIFIER_PHONE else user.phone
    return replace(
        user, identifier=pending.new_identifier, identifier_type=pending.new_identifier_type, phone=phone
    )


def _normalize(raw_identifier: str) -> Identifier:
    try:
        return normalize_identifier(raw_identifier)
    except InvalidIdentifier:
        raise ApiError(VALIDATION_ERROR) from None


def _taken_by_someone_else(identifier: Identifier, user_id: int, users: UserRepository) -> bool:
    """Si un altre compte entra amb aquesta dada o, si és un telèfon, la té a la cerca (§22.3, P166)."""
    owner = users.find_by_identifier(identifier.value)
    if owner is not None and owner.id != user_id:
        return True
    if identifier.type == IDENTIFIER_PHONE:
        phone_owner = users.find_by_phone(identifier.value)
        return phone_owner is not None and phone_owner.id != user_id
    return False
