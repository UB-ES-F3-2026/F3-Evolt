"""Canviar la contrasenya amb l'actual (T37.1 · US-37, docs/api.md §22.5).

- La nova segueix la política de la US-01 (§8.4), comprovada també aquí.
- Cal la contrasenya actual. Les incorrectes seguides es compten a part dels
  errors de login, i la 5a tanca la sessió d'aquest token (P171).
- En canviar-la, aquesta sessió continua oberta, es tanquen les altres i arriba
  l'avís de seguretat a la bústia (P170).
"""

from datetime import datetime

from app.models import now_madrid
from app.repositories import OutboxRepository, SessionRepository, UserRepository
from app.repositories.atomic import DIRECT, Atomic
from app.services.errors import (
    SAME_PASSWORD,
    TOO_MANY_PASSWORD_ATTEMPTS,
    UNAUTHENTICATED,
    VALIDATION_ERROR,
    WEAK_PASSWORD,
    WRONG_CURRENT_PASSWORD,
    ApiError,
)
from app.services.notifications import send_password_changed
from app.services.password_hashing import hash_password, verify_password
from app.services.password_policy import fits_password_hash, is_strong_password

MAX_WRONG_CURRENT_PASSWORDS = 5


def change_password(
    user_id: int,
    session_token: str | None,
    current_password: str,
    new_password: str,
    users: UserRepository,
    sessions: SessionRepository,
    outbox: OutboxRepository,
    now: datetime | None = None,
    atomic: Atomic = DIRECT,
) -> None:
    """«Canviar la contrasenya» (§22.5).

    Ordre, s'atura al primer error:
      1. Alguna de les dues passa de 72 bytes → VALIDATION_ERROR (els tipus del cos
         els comprova el router). No compta com a error.
      2. La nova no compleix la política → WEAK_PASSWORD. No compta com a error.
      3. L'actual no és correcta → suma un error: WRONG_CURRENT_PASSWORD o, al 5è
         seguit, es tanca la sessió de `session_token` i TOO_MANY_PASSWORD_ATTEMPTS.
      4. La nova és igual que l'actual → SAME_PASSWORD, i el comptador a zero.
    Si tot és correcte: hash nou, comptador a zero, es tanquen totes les sessions
    de l'usuari menys la de `session_token` i s'envia l'avís `password_changed`.

    bcrypt (comprovar l'actual i fer el hash de la nova) es fa fora de l'`atomic`:
    només les lectures i escriptures de les dades hi van a dins (TR01.1).
    """
    now = now or now_madrid()
    if not (fits_password_hash(current_password) and fits_password_hash(new_password)):
        raise ApiError(VALIDATION_ERROR)
    if not is_strong_password(new_password):
        raise ApiError(WEAK_PASSWORD)

    user = users.get(user_id)
    if user is None:
        raise ApiError(UNAUTHENTICATED)
    verified_hash = user.password_hash
    if not verify_password(current_password, verified_hash):
        atomic.run(lambda: _count_wrong_current_password(user_id, session_token, users, sessions))

    if new_password == current_password:
        if user.failed_password_changes:
            atomic.run(lambda: users.set_failed_password_changes(user_id, 0))
        raise ApiError(SAME_PASSWORD)

    new_hash = hash_password(new_password)

    def write() -> None:
        # Es torna a llegir: una altra petició pot haver canviat la contrasenya
        # mentre es feia el bcrypt. Llavors l'actual que s'ha comprovat ja no ho és.
        current = users.get(user_id)
        if current is None or current.password_hash != verified_hash:
            raise ApiError(WRONG_CURRENT_PASSWORD)
        # Primer les sessions: tancar-les llegeix quines hi ha, i en una
        # transacció de Firestore les lectures van abans de les escriptures.
        sessions.delete_for_user(user_id, keep=session_token)
        users.set_password_hash(user_id, new_hash)
        users.set_failed_password_changes(user_id, 0)
        send_password_changed(current, now, outbox)

    atomic.run(write)


def _count_wrong_current_password(
    user_id: int, session_token: str | None, users: UserRepository, sessions: SessionRepository
) -> None:
    """Suma una contrasenya actual incorrecta. Sempre llança.

    Del 1r al 4t, WRONG_CURRENT_PASSWORD. El 5è torna el comptador a zero, tanca
    només la sessió d'aquest token i respon TOO_MANY_PASSWORD_ATTEMPTS. Ni la
    contrasenya, ni les altres sessions, ni el bloqueig del login canvien (P171).
    """
    # Es llegeix a dins: dos errors alhora han de comptar com a dos.
    current = users.get(user_id)
    failed = (current.failed_password_changes if current else 0) + 1
    if failed < MAX_WRONG_CURRENT_PASSWORDS:
        users.set_failed_password_changes(user_id, failed)
        raise ApiError(WRONG_CURRENT_PASSWORD)
    users.set_failed_password_changes(user_id, 0)
    if session_token:
        sessions.delete(session_token)
    raise ApiError(TOO_MANY_PASSWORD_ATTEMPTS)
