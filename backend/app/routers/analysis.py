"""Endpoint de l'anàlisi: despeses del mes per categoria (T34.1 · US-34, docs/api.md §18.5)."""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

from app.repositories import AccountRepository, MovementRepository
from app.routers.current_user import current_user_id
from app.routers.dependencies import account_repository, movement_repository
from app.routers.schemas import Month
from app.services.analysis_service import CategorySpending, MonthAnalysis, analyse_month

router = APIRouter(tags=["analysis"])


class CategorySpendingResponse(BaseModel):
    """Una entrada de `categories`: `{ category, amount, percentOfTotal, changePercent }`."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    category: str
    amount: int
    percent_of_total: int
    # Sense valor per defecte: `changePercent: null` ha de sortir sempre al JSON.
    change_percent: int | None

    @classmethod
    def from_spending(cls, spending: CategorySpending) -> "CategorySpendingResponse":
        return cls(
            category=spending.category,
            amount=spending.amount,
            percent_of_total=spending.percent_of_total,
            change_percent=spending.change_percent,
        )


class AnalysisResponse(BaseModel):
    """Cos de `GET /api/analysis`."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    month: str
    previous_month: str
    is_current_month: bool
    is_oldest_month: bool
    total: int
    change_percent: int | None
    categories: list[CategorySpendingResponse]

    @classmethod
    def from_analysis(cls, analysis: MonthAnalysis) -> "AnalysisResponse":
        return cls(
            month=analysis.month,
            previous_month=analysis.previous_month,
            is_current_month=analysis.is_current_month,
            is_oldest_month=analysis.is_oldest_month,
            total=analysis.total,
            change_percent=analysis.change_percent,
            categories=[CategorySpendingResponse.from_spending(item) for item in analysis.categories],
        )


@router.get("/analysis")
def get_analysis(
    user_id: Annotated[int, Depends(current_user_id)],
    accounts: Annotated[AccountRepository, Depends(account_repository)],
    movements: Annotated[MovementRepository, Depends(movement_repository)],
    # Mal format, també `month=` buit → 422 VALIDATION_ERROR (P114).
    month: Month | None = None,
) -> AnalysisResponse:
    return AnalysisResponse.from_analysis(analyse_month(user_id, month, accounts, movements))
