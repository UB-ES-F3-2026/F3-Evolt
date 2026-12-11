"""Repositori d'usuaris (T01.2).

Llegeix i escriu les dades en memòria del SeedData. No decideix regles de
negoci: normalitzar l'identificador, validar la contrasenya o rebutjar un
duplicat és feina del servei.
"""

from datetime import datetime

from app.data.seed import SeedData
from app.models import (
    IDENTIFIER_PHONE,
    IDENTIFIER_TYPES,
    NOTIFICATION_PREFERENCES,
    STATUS_ACTIVE,
    USER_STATUSES,
    User,
    xp_rules,
)


class UserRepository:
    """Usuaris i les seves credencials (T01.2)."""

    def __init__(self, seed: SeedData) -> None:
        self._seed = seed

    def get(self, user_id: int) -> User | None:
        """Usuari amb aquest id, o None si no existeix."""
        return self._seed.users.get(user_id)

    def find_by_identifier(self, identifier: str) -> User | None:
        """Usuari amb aquest identificador **ja normalitzat**, o None.

        La comparació és exacta: qui crida ha de normalitzar abans
        (`services/identifier.py`), perquè `ANA@x.com` trobi `ana@x.com`.
        """
        return next(
            (user for user in self._seed.users.values() if user.identifier == identifier),
            None,
        )

    def find_by_phone(self, phone: str) -> User | None:
        """Usuari amb aquest telèfon de la cerca (`phone`, **ja normalitzat**), o None (T36.2, §22.3)."""
        return next((user for user in self._seed.users.values() if user.phone == phone), None)

    def add(
        self,
        *,
        name: str,
        identifier: str,
        identifier_type: str,
        password_hash: str,
        status: str,
        username: str = "",
        phone: str | None = None,
    ) -> User:
        """Crea un usuari amb un id nou i el retorna.

        L'id surt del comptador del seed, així que no es repeteix ni després
        d'esborrar dades. Els camps els valida el model (`User.__post_init__`).
        Que l'`username` sigui únic ho comprova el servei abans (`is_username_taken`);
        buit vol dir que es mostra com a `usuari<id>`.
        """
        user = User(
            id=self._seed.next_user_id,
            name=name,
            identifier=identifier,
            identifier_type=identifier_type,
            password_hash=password_hash,
            status=status,
            username=username,
            phone=phone,
        )
        self._seed.users[user.id] = user
        self._seed.next_user_id += 1
        return user

    def list_active(self) -> list[User]:
        """Usuaris actius, en ordre d'id (T13.2). Els pendents no poden rebre diners."""
        return [user for _, user in sorted(self._seed.users.items()) if user.status == STATUS_ACTIVE]

    def is_username_taken(self, username: str) -> bool:
        """Si algun usuari ja té aquest `@usuari`, també els d'abans de la T13.2 (`usuari<id>`)."""
        return any(user.visible_username == username for user in self._seed.users.values())

    def set_status(self, user_id: int, status: str) -> None:
        """Canvia l'estat del compte (p. ex. `pending` → `active` en verificar, T02.1).

        L'usuari ha d'existir (KeyError) i l'estat ha de ser de la llista (ValueError).
        """
        if status not in USER_STATUSES:
            raise ValueError(f"status desconegut: {status!r}")
        self._seed.users[user_id].status = status

    def set_login_state(self, user_id: int, *, failed_logins: int, locked_until: datetime | None) -> None:
        """Desa els errors de login seguits i el bloqueig (T03.2).

        És un SET: quan sumar, bloquejar o tornar a zero ho decideix el servei.
        L'usuari ha d'existir (KeyError).
        """
        user = self._seed.users[user_id]
        user.failed_logins = failed_logins
        user.locked_until = locked_until

    def set_xp(self, user_id: int, xp: int) -> None:
        """Desa el total d'XP (T23.2). És un SET: quants se'n guanyen ho decideix el servei.

        L'usuari ha d'existir (KeyError) i el total mai és negatiu (§20.13).
        """
        if not isinstance(xp, int) or isinstance(xp, bool) or xp < 0:
            raise ValueError("xp ha de ser un enter ≥ 0")
        self._seed.users[user_id].xp = xp

    def set_level(self, user_id: int, level: int) -> None:
        """Desa el nivell més alt assolit (T24.1). Que no baixi ho decideix el servei."""
        if level not in xp_rules.LEVEL_THRESHOLDS:
            raise ValueError(f"level no vàlid: {level!r}")
        self._seed.users[user_id].level = level

    def set_failed_password_changes(self, user_id: int, failed: int) -> None:
        """Desa les contrasenyes actuals incorrectes seguides (T37.1, §22.5).

        És un SET, com `set_login_state`: quan sumar o tornar a zero ho decideix
        el servei. L'usuari ha d'existir (KeyError).
        """
        if failed < 0:
            raise ValueError("failed_password_changes no pot ser negatiu")
        self._seed.users[user_id].failed_password_changes = failed

    def set_password_hash(self, user_id: int, password_hash: str) -> None:
        """Desa el hash de la contrasenya nova (T04.1). L'usuari ha d'existir (KeyError)."""
        if not password_hash:
            raise ValueError("password_hash no pot ser buit")
        self._seed.users[user_id].password_hash = password_hash

    def set_name(self, user_id: int, name: str) -> None:
        """Desa el nom visible (T36.2, §22.2). Que no sigui buit ho valida el servei."""
        self._seed.users[user_id].name = name

    def change_identifier(self, user_id: int, identifier: str, identifier_type: str) -> None:
        """Canvia l'email o el telèfon amb què s'entra (T36.2, §22.4).

        Si la dada nova és un telèfon, també passa a ser el `phone` de la cerca;
        si és un email, el `phone` no canvia (§22.4, P168). Que la dada estigui
        lliure ho comprova el servei abans, dins del mateix `atomic`.
        L'usuari ha d'existir (KeyError).
        """
        if identifier_type not in IDENTIFIER_TYPES:
            raise ValueError(f"identifier_type desconegut: {identifier_type!r}")
        user = self._seed.users[user_id]
        user.identifier = identifier
        user.identifier_type = identifier_type
        if identifier_type == IDENTIFIER_PHONE:
            user.phone = identifier

    def set_notification_preferences(self, user_id: int, preferences: dict[str, bool]) -> None:
        """Desa les quatre preferències de la US-38 (T38.1, §22.6). L'usuari ha d'existir (KeyError).

        És un SET de les quatre: quines canvien ho decideix el servei.
        """
        if set(preferences) != set(NOTIFICATION_PREFERENCES):
            raise ValueError("calen les quatre preferències de la US-38")
        self._seed.users[user_id].notification_preferences = dict(preferences)
