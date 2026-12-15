"""Canvis d'email o telèfon pendents a Firestore (T36.2, docs/api.md §22.10).

Mateixos mètodes que `repositories/identifier_change_code.py`. Col·lecció
`identifier_change_codes`, un document per usuari amb el seu id: com a màxim
un canvi pendent per usuari.
"""

from datetime import datetime

from google.cloud import firestore

from app.models import IdentifierChangeCode
from app.repositories.firestore import _tx

IDENTIFIER_CHANGE_CODES = "identifier_change_codes"


class FirestoreIdentifierChangeCodeRepository:
    def __init__(self, client: firestore.Client) -> None:
        self._codes = client.collection(IDENTIFIER_CHANGE_CODES)

    def replace(
        self, user_id: int, new_identifier: str, new_identifier_type: str, code: str, now: datetime
    ) -> IdentifierChangeCode:
        change = IdentifierChangeCode(
            user_id=user_id,
            new_identifier=new_identifier,
            new_identifier_type=new_identifier_type,
            code=code,
            created_at=now,
        )
        _tx.set_doc(
            self._codes.document(str(user_id)),
            {
                "new_identifier": new_identifier,
                "new_identifier_type": new_identifier_type,
                "code": code,
                "created_at": now,
                "failed_attempts": 0,
            },
        )
        return change

    def get(self, user_id: int) -> IdentifierChangeCode | None:
        snapshot = _tx.get(self._codes.document(str(user_id)))
        if not snapshot.exists:
            return None
        data = snapshot.to_dict()
        return IdentifierChangeCode(
            user_id=user_id,
            new_identifier=data["new_identifier"],
            new_identifier_type=data["new_identifier_type"],
            code=data["code"],
            created_at=_tx.to_madrid(data["created_at"]),
            failed_attempts=data["failed_attempts"],
        )

    def record_failure(self, user_id: int) -> int:
        """Suma un intent fallit i retorna el total. Dins d'`atomic`, dos intents alhora no se'n mengen cap."""
        ref = self._codes.document(str(user_id))
        failed = _tx.get(ref).to_dict()["failed_attempts"] + 1
        _tx.update(ref, {"failed_attempts": failed})
        return failed

    def delete(self, user_id: int) -> None:
        _tx.delete(self._codes.document(str(user_id)))
