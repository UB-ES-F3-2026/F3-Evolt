"""Repositoris de Firestore (TR01.1, docs/api.md §8.13).

Mateixos mètodes que els de memòria (`app/repositories/`): els serveis no saben
on es guarden les dades. Quin es fa servir ho decideix `STORAGE`
(`app/routers/dependencies.py`).
"""

from app.repositories.firestore.account import FirestoreAccountRepository
from app.repositories.firestore.auto_contribution import FirestoreAutoContributionRepository
from app.repositories.firestore.budget import FirestoreBudgetRepository
from app.repositories.firestore.identifier_change_code import FirestoreIdentifierChangeCodeRepository
from app.repositories.firestore.money_request import FirestoreMoneyRequestRepository
from app.repositories.firestore.movement import FirestoreMovementRepository
from app.repositories.firestore.movement_report import FirestoreMovementReportRepository
from app.repositories.firestore.outbox import FirestoreOutboxRepository
from app.repositories.firestore.password_reset import FirestorePasswordResetTokenRepository
from app.repositories.firestore.pot import FirestorePotRepository
from app.repositories.firestore.premium_usage import FirestorePremiumUsageRepository
from app.repositories.firestore.session import FirestoreSessionRepository
from app.repositories.firestore.split_expense import FirestoreSplitExpenseRepository
from app.repositories.firestore.subaccount import FirestoreSubaccountRepository
from app.repositories.firestore.user import FirestoreUserRepository
from app.repositories.firestore.verification_code import FirestoreVerificationCodeRepository
from app.repositories.firestore.xp import FirestoreXpRepository

__all__ = [
    "FirestoreAccountRepository",
    "FirestoreBudgetRepository",
    "FirestoreAutoContributionRepository",
    "FirestoreIdentifierChangeCodeRepository",
    "FirestoreMoneyRequestRepository",
    "FirestoreMovementReportRepository",
    "FirestoreMovementRepository",
    "FirestoreOutboxRepository",
    "FirestorePasswordResetTokenRepository",
    "FirestorePotRepository",
    "FirestorePremiumUsageRepository",
    "FirestoreSessionRepository",
    "FirestoreSplitExpenseRepository",
    "FirestoreSubaccountRepository",
    "FirestoreUserRepository",
    "FirestoreVerificationCodeRepository",
    "FirestoreXpRepository",
]
