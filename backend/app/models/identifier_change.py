"""Codi per canviar l'email o el telèfon (T36.2 · US-36, docs/api.md §22.3, §22.4 i §22.10)."""

from dataclasses import dataclass
from datetime import datetime

from app.models.user import IDENTIFIER_TYPES
from app.models.verification import CODE_LENGTH


@dataclass
class IdentifierChangeCode:
    """El canvi pendent d'un usuari: la dada nova i el seu codi. N'hi ha com a màxim un per usuari.

    `new_identifier` ja està normalitzat. `failed_attempts` compta els codis
    incorrectes enviats contra aquest codi; demanar-ne un de nou el torna a zero.
    """

    user_id: int
    new_identifier: str
    new_identifier_type: str
    code: str
    created_at: datetime
    failed_attempts: int = 0

    def __post_init__(self) -> None:
        if not self.new_identifier:
            raise ValueError("new_identifier no pot ser buit")
        if self.new_identifier_type not in IDENTIFIER_TYPES:
            raise ValueError(f"new_identifier_type desconegut: {self.new_identifier_type!r}")
        if len(self.code) != CODE_LENGTH or not self.code.isascii() or not self.code.isdigit():
            raise ValueError("el codi ha de tenir exactament 6 xifres")
        if self.created_at.tzinfo is None:
            raise ValueError("created_at ha de portar zona horària")
        if self.failed_attempts < 0:
            raise ValueError("failed_attempts no pot ser negatiu")
