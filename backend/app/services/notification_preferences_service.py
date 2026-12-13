"""Preferències de notificacions (US-38, T38.1, docs/api.md §22.6).

Llegeix i desa els quatre interruptors de l'usuari. Quins avisos filtra cada
interruptor ho decideix `services/notifications.py` (§22.7).
"""

from app.models import NOTIFICATION_PREFERENCES
from app.repositories import UserRepository
from app.repositories.atomic import DIRECT, Atomic
from app.services.errors import VALIDATION_ERROR, ApiError


def get_preferences(user_id: int, users: UserRepository) -> dict[str, bool]:
    """Les quatre preferències de l'usuari, en l'ordre de la US-38."""
    preferences = users.get(user_id).notification_preferences
    return {key: preferences[key] for key in NOTIFICATION_PREFERENCES}


def update_preferences(
    user_id: int,
    changes: dict[str, bool],
    users: UserRepository,
    *,
    atomic: Atomic = DIRECT,
) -> dict[str, bool]:
    """Desa un o més interruptors (criteri 5) i torna les quatre preferències.

    Les claus que no hi són no canvien. Cap canvi, una clau que no és de les quatre
    (també `security`, que no es pot desactivar) o un valor que no és boolean →
    VALIDATION_ERROR, i no es desa res (§22.6). Llegir i desar van dins de la mateixa
    operació tot o res, perquè dos tocs alhora no es trepitgin.
    """
    if not changes or not set(changes) <= set(NOTIFICATION_PREFERENCES):
        raise ApiError(VALIDATION_ERROR)
    if any(not isinstance(value, bool) for value in changes.values()):
        raise ApiError(VALIDATION_ERROR)

    def save() -> dict[str, bool]:
        preferences = {**get_preferences(user_id, users), **changes}
        users.set_notification_preferences(user_id, preferences)
        return preferences

    return atomic.run(save)
