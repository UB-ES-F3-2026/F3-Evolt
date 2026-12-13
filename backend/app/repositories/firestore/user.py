"""Usuaris a Firestore (TR01.1). Mateixos mètodes que `repositories/user.py`.

- Col·lecció `users`, un document per usuari amb el seu id.
- Col·lecció `user_identifiers`: un document per email o telèfon, que apunta a
  l'usuari. Fa que un identificador no es pugui registrar dues vegades encara
  que arribin dos registres alhora: `create` falla si el document ja existeix.
  L'id del document és el hash de l'identificador, perquè un email pot tenir
  caràcters que Firestore no admet en un id (com `/`).
- Col·lecció `usernames`: un document per `@usuari` (l'id del document és el
  mateix `@usuari`, que només té `a-z`, `0-9`, `.`, `_` i `-`). Fa que dos
  registres alhora no es quedin el mateix, com `user_identifiers` (T13.2).
- L'id nou surt del comptador `next_user_id`.
"""

import hashlib
from datetime import datetime

from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.models import (
    IDENTIFIER_PHONE,
    IDENTIFIER_TYPES,
    NOTIFICATION_PREFERENCES,
    PLAN_STANDARD,
    STATUS_ACTIVE,
    USER_STATUSES,
    User,
    default_notification_preferences,
    xp_rules,
)
from app.repositories.firestore import _tx

USERS = "users"
USER_IDENTIFIERS = "user_identifiers"
USERNAMES = "usernames"
USER_COUNTER = "next_user_id"


class FirestoreUserRepository:
    def __init__(self, client: firestore.Client) -> None:
        self._client = client
        self._users = client.collection(USERS)
        self._identifiers = client.collection(USER_IDENTIFIERS)
        self._usernames = client.collection(USERNAMES)

    def get(self, user_id: int) -> User | None:
        snapshot = _tx.get(self._users.document(str(user_id)))
        return user_from_dict(snapshot.to_dict()) if snapshot.exists else None

    def find_by_identifier(self, identifier: str) -> User | None:
        """Identificador **ja normalitzat**, com al repositori de memòria."""
        index = _tx.get(self._identifiers.document(identifier_key(identifier)))
        if not index.exists:
            return None
        return self.get(index.to_dict()["user_id"])

    def find_by_phone(self, phone: str) -> User | None:
        snapshots = _tx.query(self._users.where(filter=FieldFilter("phone", "==", phone)).limit(1))
        return user_from_dict(snapshots[0].to_dict()) if snapshots else None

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
        user = User(
            id=0,  # provisional: el model valida els camps abans de gastar cap id
            name=name,
            identifier=identifier,
            identifier_type=identifier_type,
            password_hash=password_hash,
            status=status,
            username=username,
            phone=phone,
        )
        user.id = _tx.allocate(self._client, USER_COUNTER)
        _tx.create(self._identifiers.document(identifier_key(identifier)), {"user_id": user.id})
        if username:
            # Falla en fer el commit si un altre registre ja s'ha quedat aquest @usuari.
            _tx.create(self._usernames.document(username), {"user_id": user.id})
        _tx.create(self._users.document(str(user.id)), user_to_dict(user))
        return user

    def list_active(self) -> list[User]:
        """Usuaris actius, en ordre d'id (T13.2). Es filtren al backend (§13.9)."""
        snapshots = _tx.query(self._users.where(filter=FieldFilter("status", "==", STATUS_ACTIVE)))
        return sorted((user_from_dict(snapshot.to_dict()) for snapshot in snapshots), key=lambda user: user.id)

    def is_username_taken(self, username: str) -> bool:
        """Els `usuari<id>` dels que no en tenen no hi són: és una forma reservada (§13.9)."""
        return _tx.get(self._usernames.document(username)).exists

    def set_status(self, user_id: int, status: str) -> None:
        if status not in USER_STATUSES:
            raise ValueError(f"status desconegut: {status!r}")
        _tx.update(self._users.document(str(user_id)), {"status": status})

    def set_login_state(self, user_id: int, *, failed_logins: int, locked_until: datetime | None) -> None:
        _tx.update(
            self._users.document(str(user_id)),
            {"failed_logins": failed_logins, "locked_until": locked_until},
        )

    def set_xp(self, user_id: int, xp: int) -> None:
        if not isinstance(xp, int) or isinstance(xp, bool) or xp < 0:
            raise ValueError("xp ha de ser un enter ≥ 0")
        _tx.update(self._users.document(str(user_id)), {"xp": xp})

    def set_level(self, user_id: int, level: int) -> None:
        if level not in xp_rules.LEVEL_THRESHOLDS:
            raise ValueError(f"level no vàlid: {level!r}")
        _tx.update(self._users.document(str(user_id)), {"level": level})

    def set_failed_password_changes(self, user_id: int, failed: int) -> None:
        if failed < 0:
            raise ValueError("failed_password_changes no pot ser negatiu")
        _tx.update(self._users.document(str(user_id)), {"failed_password_changes": failed})

    def set_password_hash(self, user_id: int, password_hash: str) -> None:
        if not password_hash:
            raise ValueError("password_hash no pot ser buit")
        _tx.update(self._users.document(str(user_id)), {"password_hash": password_hash})

    def set_name(self, user_id: int, name: str) -> None:
        _tx.update(self._users.document(str(user_id)), {"name": name})

    def change_identifier(self, user_id: int, identifier: str, identifier_type: str) -> None:
        """Canvia el document de `user_identifiers` i l'usuari (§22.10).

        Llegeix l'usuari abans d'escriure res (regla de les transaccions). El
        `create` del document nou falla en fer el commit si un altre compte s'ha
        quedat la dada alhora: dos usuaris no poden acabar amb la mateixa.
        """
        if identifier_type not in IDENTIFIER_TYPES:
            raise ValueError(f"identifier_type desconegut: {identifier_type!r}")
        ref = self._users.document(str(user_id))
        old_identifier = _tx.get(ref).to_dict()["identifier"]
        _tx.delete(self._identifiers.document(identifier_key(old_identifier)))
        _tx.create(self._identifiers.document(identifier_key(identifier)), {"user_id": user_id})
        changes = {"identifier": identifier, "identifier_type": identifier_type}
        if identifier_type == IDENTIFIER_PHONE:
            changes["phone"] = identifier
        _tx.update(ref, changes)

    def set_notification_preferences(self, user_id: int, preferences: dict[str, bool]) -> None:
        if set(preferences) != set(NOTIFICATION_PREFERENCES):
            raise ValueError("calen les quatre preferències de la US-38")
        _tx.update(self._users.document(str(user_id)), {"notification_preferences": dict(preferences)})


def identifier_key(identifier: str) -> str:
    return hashlib.sha256(identifier.encode("utf-8")).hexdigest()


def user_to_dict(user: User) -> dict:
    return {
        "id": user.id,
        "name": user.name,
        "identifier": user.identifier,
        "identifier_type": user.identifier_type,
        "password_hash": user.password_hash,
        "status": user.status,
        "xp": user.xp,
        "level": user.level,
        "failed_logins": user.failed_logins,
        "locked_until": user.locked_until,
        "username": user.username,
        "phone": user.phone,
        "plan": user.plan,
        "failed_password_changes": user.failed_password_changes,
        "notification_preferences": dict(user.notification_preferences),
    }


def user_from_dict(data: dict) -> User:
    return User(
        id=data["id"],
        name=data["name"],
        identifier=data["identifier"],
        identifier_type=data["identifier_type"],
        password_hash=data["password_hash"],
        status=data["status"],
        xp=data.get("xp", 0),
        # Un usuari desat abans dels nivells (T24.1) té el que toca pels seus XP (NV-17).
        level=data.get("level", xp_rules.level_for(data.get("xp", 0))),
        failed_logins=data.get("failed_logins", 0),
        locked_until=_tx.to_madrid(data.get("locked_until")),
        # Els usuaris desats abans de la T13.2 no tenen aquests camps.
        username=data.get("username", ""),
        phone=data.get("phone"),
        # Els usuaris desats abans de la T29.1 no tenen pla: són estàndard (§21.7).
        plan=data.get("plan", PLAN_STANDARD),
        # Els usuaris desats abans de la T37.1 no el tenen.
        failed_password_changes=data.get("failed_password_changes", 0),
        # Els usuaris desats abans de la T38.1 no en tenen: els tenen tots activats.
        notification_preferences={
            **default_notification_preferences(),
            **data.get("notification_preferences", {}),
        },
    )
