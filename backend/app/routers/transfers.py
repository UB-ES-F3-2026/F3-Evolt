"""Endpoints dels enviaments (T14.1 · US-14, docs/api.md §13.4 i §13.5) i dels pagaments
en divisa (T28.2 · US-28, §21.2 i §21.3) i del pagament en divisa des dels euros
(T42.1 · US-42, §21.3 amb `source: "main"`)."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr, model_validator
from pydantic.alias_generators import to_camel

from app.models import MAIN_CURRENCY, now_madrid
from app.repositories import (
    AccountRepository,
    BudgetRepository,
    MovementRepository,
    OutboxRepository,
    PremiumUsageRepository,
    SubaccountRepository,
    UserRepository,
)
from app.repositories.atomic import Atomic
from app.routers.current_user import current_user_id
from app.routers.dependencies import (
    account_repository,
    atomic,
    budget_repository,
    movement_repository,
    outbox_repository,
    premium_usage_repository,
    subaccount_repository,
    user_repository,
)
from app.routers.exchanges import PremiumResponse
from app.routers.schemas import MovementResponse
from app.routers.subaccounts import SubaccountResponse
from app.routers.users import UserSummaryResponse
from app.services.errors import VALIDATION_ERROR, ApiError
from app.services.transfer_service import (
    MAX_DAILY_TRANSFER,
    SOURCE_MAIN,
    TransferResult,
    quote_as_dict,
    quote_transfer,
    remaining_today,
    send_money,
)

router = APIRouter(tags=["transfers"])

# El concepte, com a màxim 140 caràcters (§13.4). Es compta abans de treure els espais.
MAX_CONCEPT_LENGTH = 140


class TransferRequest(BaseModel):
    """Cos de la petició: `{ toUserId, amount, concept?, currency?, source?, expectedCharge? }`.

    `StrictInt` i `StrictStr` (P5): `"2000"`, `20.0` o `toUserId: 2` no es converteixen,
    sinó que fallen i el handler respon `422 VALIDATION_ERROR`. Els tres últims camps són
    dels pagaments en divisa (§21.3, pas 1).
    """

    to_user_id: StrictStr = Field(alias="toUserId")
    amount: StrictInt
    concept: StrictStr | None = Field(default=None, max_length=MAX_CONCEPT_LENGTH)
    currency: StrictStr | None = None
    source: Literal["subaccount", "main"] | None = None
    # `ge=1`: un càrrec impossible és un 422 de format, no un QUOTE_CHANGED en bucle
    # (el càrrec d'un pagament en divisa sempre és ≥ 1: §21.1).
    expected_charge: StrictInt | None = Field(default=None, alias="expectedCharge", ge=1)

    @model_validator(mode="after")
    def _currency_fields(self) -> "TransferRequest":
        """Les regles de format de §21.3 (pas 1). Un ValueError aquí és VALIDATION_ERROR."""
        if self.currency is not None and not self.currency.strip():
            # Una divisa buida passaria el validador com a divisa estrangera i
            # `payment_currency` la convertiria en EUR, ignorant `source` i
            # `expectedCharge`: un pagament en euros disfressat de pagament en divisa.
            raise ValueError("currency no pot ser buida")
        in_euros = self.currency is None or self.currency == MAIN_CURRENCY
        if in_euros:
            if {"source", "expected_charge"} & self.model_fields_set:
                raise ValueError("source i expectedCharge només van amb una divisa que no és EUR")
            return self
        if self.source is None:
            raise ValueError("un pagament en divisa necessita source")
        if self.source == SOURCE_MAIN and self.expected_charge is None:
            raise ValueError("source main necessita expectedCharge")
        return self

    @property
    def payment_currency(self) -> str:
        """La divisa del pagament: EUR només quan no n'hi ha cap (`None`).

        El `None` és l'única porta a EUR —el validador rebutja una divisa buida—,
        així aquesta propietat no pot divergir d'`_currency_fields`.
        """
        return MAIN_CURRENCY if self.currency is None else self.currency


class TransferResponse(BaseModel):
    """Cos de la resposta `201`: `{ balance, movement, recipient, from }` (§13.4 i §21.3)."""

    model_config = ConfigDict(populate_by_name=True)

    balance: int
    movement: MovementResponse | None
    recipient: UserSummaryResponse
    from_account: SubaccountResponse = Field(alias="from")

    @classmethod
    def from_result(cls, result: TransferResult) -> "TransferResponse":
        return cls(
            balance=result.balance,
            movement=MovementResponse.from_movement(result.movement) if result.movement is not None else None,
            recipient=UserSummaryResponse.from_summary(result.recipient),
            from_account=SubaccountResponse.from_account(result.from_account),
        )


class TransferQuoteResponse(BaseModel):
    """Cos de `GET /api/transfers/quote` (§21.2), amb les claus en camelCase.

    `premium` és l'objecte de §21.7 per al client premium o `null` per a l'estàndard.
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    currency: str
    amount: int
    rate_bps: int
    eur_amount: int
    source: str | None
    subaccount_balance: int
    commission: int
    charge: int
    premium: PremiumResponse | None


class TransferLimitResponse(BaseModel):
    """Cos de `GET /api/transfers/limit`: `{ dailyLimit, remainingToday }` (P84)."""

    dailyLimit: int
    remainingToday: int


@router.post("/transfers", status_code=status.HTTP_201_CREATED, response_model_by_alias=True)
def create_transfer(
    body: TransferRequest,
    user_id: Annotated[int, Depends(current_user_id)],
    users: Annotated[UserRepository, Depends(user_repository)],
    accounts: Annotated[AccountRepository, Depends(account_repository)],
    movements: Annotated[MovementRepository, Depends(movement_repository)],
    outbox: Annotated[OutboxRepository, Depends(outbox_repository)],
    subaccounts: Annotated[SubaccountRepository, Depends(subaccount_repository)],
    budgets: Annotated[BudgetRepository, Depends(budget_repository)],
    usage: Annotated[PremiumUsageRepository, Depends(premium_usage_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> TransferResponse:
    # Tot o res: les validacions, les escriptures (§13.9 i §21.3) i l'avís de pressupost (§18.8).
    result = run.run(
        lambda: send_money(
            user_id,
            body.to_user_id,
            body.amount,
            body.concept,
            users,
            accounts,
            movements,
            outbox,
            subaccounts,
            budgets,
            currency=body.payment_currency,
            source=body.source if body.currency not in (None, MAIN_CURRENCY) else None,
            expected_charge=body.expected_charge,
            usage=usage,
        )
    )
    return TransferResponse.from_result(result)


@router.get("/transfers/quote", response_model_by_alias=True)
def get_transfer_quote(
    currency: str,
    amount: int,
    user_id: Annotated[int, Depends(current_user_id)],
    accounts: Annotated[AccountRepository, Depends(account_repository)],
    subaccounts: Annotated[SubaccountRepository, Depends(subaccount_repository)],
    users: Annotated[UserRepository, Depends(user_repository)],
    usage: Annotated[PremiumUsageRepository, Depends(premium_usage_repository)],
    source: Literal["subaccount", "main"] | None = None,
) -> TransferQuoteResponse:
    # Sense `currency` o `amount`, o amb un `amount` que no és enter, FastAPI ja respon
    # VALIDATION_ERROR. L'EUR no té quote: és un enviament de §13.4 (§21.2). `source`
    # fixa l'origen de la cotització (§21.2, P163) i sense ell l'origen el tria el
    # servidor com sempre: l'autoselecció no canvia.
    if currency == MAIN_CURRENCY:
        raise ApiError(VALIDATION_ERROR)
    quote = quote_transfer(user_id, currency, amount, accounts, subaccounts, users=users, usage=usage, source=source)
    # `model_validate` sobre el dict del servei: AQUEST mateix dict és el
    # `details.quote` de QUOTE_CHANGED (§21.3, pas 8), i així la resposta i l'error
    # no poden divergir (un test els compara).
    return TransferQuoteResponse.model_validate(quote_as_dict(quote))


@router.get("/transfers/limit")
def get_transfer_limit(
    user_id: Annotated[int, Depends(current_user_id)],
    accounts: Annotated[AccountRepository, Depends(account_repository)],
    movements: Annotated[MovementRepository, Depends(movement_repository)],
    subaccounts: Annotated[SubaccountRepository, Depends(subaccount_repository)],
) -> TransferLimitResponse:
    left = remaining_today(user_id, accounts, movements, subaccounts, now_madrid())
    return TransferLimitResponse(dailyLimit=MAX_DAILY_TRANSFER, remainingToday=left)
