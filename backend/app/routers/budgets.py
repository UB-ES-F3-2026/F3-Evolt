"""Endpoints dels pressupostos per categoria (T35.1 · US-35, docs/api.md §18.6 i §18.7)."""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, StrictInt

from app.repositories import AccountRepository, BudgetRepository, MovementRepository
from app.repositories.atomic import Atomic
from app.routers.current_user import current_user_id
from app.routers.dependencies import account_repository, atomic, budget_repository, movement_repository
from app.routers.schemas import Category, Month
from app.services.budget_service import Budget, MonthBudgets, month_budgets, remove_budget, set_budget

router = APIRouter(tags=["budgets"])


class BudgetRequest(BaseModel):
    """Cos de `POST /api/budgets/{category}`: `{ amount }`.

    `StrictInt` (P5): `"1000"`, `10.5` o `true` no es converteixen, sinó que fallen amb un
    `422 VALIDATION_ERROR`. `amount ≤ 0` és un enter vàlid: el rebutja el servei (INVALID_AMOUNT).
    """

    amount: StrictInt


class BudgetResponse(BaseModel):
    """L'objecte `Budget`: `{ category, amount, spent, percent, level }` (§18.6)."""

    category: str
    # Sense valor per defecte: `null` ha de sortir sempre al JSON.
    amount: int | None
    spent: int
    percent: int | None
    level: str | None

    @classmethod
    def from_budget(cls, budget: Budget) -> "BudgetResponse":
        return cls(
            category=budget.category,
            amount=budget.amount,
            spent=budget.spent,
            percent=budget.percent,
            level=budget.level,
        )


class MonthBudgetsResponse(BaseModel):
    """Cos de `GET /api/budgets`: `{ month, editable, items }`."""

    month: str
    editable: bool
    items: list[BudgetResponse]

    @classmethod
    def from_month(cls, budgets: MonthBudgets) -> "MonthBudgetsResponse":
        return cls(
            month=budgets.month,
            editable=budgets.editable,
            items=[BudgetResponse.from_budget(item) for item in budgets.items],
        )


class StatusResponse(BaseModel):
    status: str


@router.get("/budgets")
def get_budgets(
    user_id: Annotated[int, Depends(current_user_id)],
    accounts: Annotated[AccountRepository, Depends(account_repository)],
    movements: Annotated[MovementRepository, Depends(movement_repository)],
    budgets: Annotated[BudgetRepository, Depends(budget_repository)],
    # Mal format, també `month=` buit → 422 VALIDATION_ERROR (P114).
    month: Month | None = None,
) -> MonthBudgetsResponse:
    return MonthBudgetsResponse.from_month(month_budgets(user_id, month, accounts, movements, budgets))


@router.post("/budgets/{category}")
def post_budget(
    # Una categoria que no és de la llista → 422 VALIDATION_ERROR, abans que l'import (PR-10).
    category: Category,
    body: BudgetRequest,
    user_id: Annotated[int, Depends(current_user_id)],
    accounts: Annotated[AccountRepository, Depends(account_repository)],
    movements: Annotated[MovementRepository, Depends(movement_repository)],
    budgets: Annotated[BudgetRepository, Depends(budget_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> BudgetResponse:
    budget = run.run(lambda: set_budget(user_id, category, body.amount, accounts, movements, budgets))
    return BudgetResponse.from_budget(budget)


@router.post("/budgets/{category}/delete")
def post_budget_delete(
    category: Category,
    user_id: Annotated[int, Depends(current_user_id)],
    budgets: Annotated[BudgetRepository, Depends(budget_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> StatusResponse:
    run.run(lambda: remove_budget(user_id, category, budgets))
    return StatusResponse(status="ok")
