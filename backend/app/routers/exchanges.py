"""Endpoints del canvi de divisa (US-27 i US-29, docs/api.md §12.7, §21.7 i §21.8)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr
from pydantic.alias_generators import to_camel

from app.models import PremiumQuote
from app.repositories import (
    AccountRepository,
    MovementRepository,
    PremiumUsageRepository,
    SubaccountRepository,
    UserRepository,
)
from app.repositories.atomic import Atomic
from app.routers.current_user import current_user_id
from app.routers.dependencies import (
    account_repository,
    atomic,
    movement_repository,
    premium_usage_repository,
    subaccount_repository,
    user_repository,
)
from app.routers.subaccounts import SubaccountResponse
from app.services.exchange_service import ExchangeQuote, ExchangeResult, exchange, quote_exchange

router = APIRouter(tags=["exchanges"])


class ExchangeRequest(BaseModel):
    """Cos de la petició: `{ fromCurrency, toCurrency, amount }` (§12.7).

    `StrictStr` i `StrictInt` (P5): un codi numèric (`978`), `"1000"`, `10.5` o
    `true` són un `422 VALIDATION_ERROR`. Una divisa fora de la llista no és d'aquí:
    és SUBACCOUNT_NOT_FOUND, del servei.
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    from_currency: StrictStr
    to_currency: StrictStr
    amount: StrictInt


class PremiumResponse(BaseModel):
    """L'objecte `premium` (§21.7, P158), en cèntims d'euro: `null` per al client estàndard."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    monthly_limit: int
    remaining_this_month: int
    over_limit: int

    @classmethod
    def from_quote(cls, quote: PremiumQuote | None) -> "PremiumResponse | None":
        if quote is None:
            return None
        # `model_validate` sobre el dict de `PremiumQuote.as_wire_dict`: les
        # mateixes tres claus en camelCase que el `premium` de §21.2 (P158),
        # construïdes en un sol lloc per a les dues rutes.
        return cls.model_validate(quote.as_wire_dict())


class ExchangeQuoteResponse(BaseModel):
    """Cos de la resposta `200` del resum: `{ amount, commission, charge, received, premium }` (§21.8)."""

    amount: int
    commission: int
    charge: int
    received: int
    premium: PremiumResponse | None

    @classmethod
    def from_quote(cls, quote: ExchangeQuote) -> "ExchangeQuoteResponse":
        return cls(
            amount=quote.amount,
            commission=quote.commission,
            charge=quote.charge,
            received=quote.received,
            premium=PremiumResponse.from_quote(quote.premium),
        )


class ExchangeResponse(BaseModel):
    """Cos de la resposta `201`: `{ from, to, amount, commission, received, premium }` (§12.7, §21.8)."""

    model_config = ConfigDict(populate_by_name=True)

    # `from` és paraula reservada de Python: el camp es diu `origin` i surt com a `from`.
    origin: SubaccountResponse = Field(serialization_alias="from")
    to: SubaccountResponse
    amount: int
    commission: int
    received: int
    premium: PremiumResponse | None

    @classmethod
    def from_result(cls, result: ExchangeResult) -> "ExchangeResponse":
        return cls(
            origin=SubaccountResponse.from_account(result.from_account),
            to=SubaccountResponse.from_account(result.to_account),
            amount=result.amount,
            commission=result.commission,
            received=result.received,
            premium=PremiumResponse.from_quote(result.premium),
        )


@router.get("/exchanges/quote", response_model_by_alias=True)
def get_exchange_quote(
    user_id: Annotated[int, Depends(current_user_id)],
    accounts: Annotated[AccountRepository, Depends(account_repository)],
    subaccounts: Annotated[SubaccountRepository, Depends(subaccount_repository)],
    users: Annotated[UserRepository, Depends(user_repository)],
    usage: Annotated[PremiumUsageRepository, Depends(premium_usage_repository)],
    from_currency: Annotated[str, Query(alias="fromCurrency")],
    to_currency: Annotated[str, Query(alias="toCurrency")],
    amount: Annotated[int, Query()],
) -> ExchangeQuoteResponse:
    """El resum del canvi (§21.8). Un paràmetre que falta o un `amount` que no és
    enter (`"10.5"`, `"abc"`) és `422 VALIDATION_ERROR`, del gestor de `main.py`."""
    quote = quote_exchange(
        user_id, from_currency, to_currency, amount, accounts, subaccounts, users=users, usage=usage
    )
    return ExchangeQuoteResponse.from_quote(quote)


@router.post("/exchanges", status_code=status.HTTP_201_CREATED, response_model_by_alias=True)
def post_exchange(
    body: ExchangeRequest,
    user_id: Annotated[int, Depends(current_user_id)],
    accounts: Annotated[AccountRepository, Depends(account_repository)],
    subaccounts: Annotated[SubaccountRepository, Depends(subaccount_repository)],
    movements: Annotated[MovementRepository, Depends(movement_repository)],
    users: Annotated[UserRepository, Depends(user_repository)],
    usage: Annotated[PremiumUsageRepository, Depends(premium_usage_repository)],
    run: Annotated[Atomic, Depends(atomic)],
) -> ExchangeResponse:
    # Validar i les quatre escriptures, tot o res (§12.7). Dos canvis alhora van
    # un darrere l'altre: el segon veu el saldo que ha deixat el primer.
    result = run.run(
        lambda: exchange(
            user_id,
            body.from_currency,
            body.to_currency,
            body.amount,
            accounts,
            subaccounts,
            movements,
            users=users,
            usage=usage,
        )
    )
    return ExchangeResponse.from_result(result)
