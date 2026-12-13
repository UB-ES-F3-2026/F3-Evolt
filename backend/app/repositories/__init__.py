"""Repositoris en memòria (T07.4). Única capa que llegeix i escriu les dades del seed; els serveis no accedeixen mai a seed.py directament."""

from app.repositories.account import AccountRepository
from app.repositories.auto_contribution import AutoContributionRepository
from app.repositories.budget import BudgetRepository
from app.repositories.identifier_change_code import IdentifierChangeCodeRepository
from app.repositories.money_request import MoneyRequestRepository
from app.repositories.movement import MovementRepository
from app.repositories.movement_report import MovementReportRepository
from app.repositories.outbox import ClosedOutboxRepository, OutboxRepository
from app.repositories.password_reset import PasswordResetTokenRepository
from app.repositories.pot import PotRepository
from app.repositories.premium_usage import PremiumUsageRepository
from app.repositories.session import SessionRepository
from app.repositories.split_expense import SplitExpenseRepository
from app.repositories.subaccount import SubaccountRepository
from app.repositories.user import UserRepository
from app.repositories.verification_code import VerificationCodeRepository
from app.repositories.xp import XpRepository

__all__ = [
    "AutoContributionRepository",
    "IdentifierChangeCodeRepository",
    "MoneyRequestRepository",
    "ClosedOutboxRepository",
    "AccountRepository",
    "BudgetRepository",
    "MovementReportRepository",
    "MovementRepository",
    "OutboxRepository",
    "PasswordResetTokenRepository",
    "PotRepository",
    "PremiumUsageRepository",
    "SessionRepository",
    "SplitExpenseRepository",
    "SubaccountRepository",
    "UserRepository",
    "VerificationCodeRepository",
    "XpRepository",
]
