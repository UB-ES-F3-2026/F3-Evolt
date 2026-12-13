"""Tests de T28.2: pagar en divisa des del subcompte (US-28, docs/api.md §21.1 a §21.6).

Cada test porta l'id de la prova de docs/proves-multidivisa.md (PD-xx). Els imports
esperats surten del seed i de CV-01 escrits tal qual: després de canviar 100,00 € a
dòlars, l'usuari 1 té `369371` al compte en euros i `10961` (109,61 $) al `sub-01`.
L'Izan (`usr-05`) comença amb `0` i sense subcomptes. 20,00 $ són `1825` cèntims
d'euro amb el tipus fix de 12.1 (1 $ = 0,9123 €, P147).

Executar des de backend/:  python -m pytest tests/test_transfers_currency.py
"""

import threading
import time
from collections.abc import Iterator
from datetime import datetime

import pytest
from fastapi.testclient import TestClient
from httpx import Response

from app.data.seed import DEMO_IDENTIFIER, DEMO_USER_ID, SeedData, build_seed
from app.main import create_app
from app.models import MADRID_TZ
from app.repositories import (
    AccountRepository,
    BudgetRepository,
    MovementRepository,
    OutboxRepository,
    PremiumUsageRepository,
    SubaccountRepository,
    UserRepository,
)
from app.services.errors import ApiError
from app.services.exchange_service import exchange
from app.services.money_text import format_amount
from app.services.transfer_service import send_money

T0 = datetime(2026, 11, 28, 18, 0, tzinfo=MADRID_TZ)
IZAN = {"X-User-Id": "5"}
IZAN_IDENTIFIER = "izan@evolt.test"
CONCERT = {"toUserId": "usr-05", "amount": 2000, "concept": "Entrades del concert", "currency": "USD", "source": "subaccount"}


def _seed(client: TestClient) -> SeedData:
    return client.app.state.seed


def _cv01(client: TestClient) -> None:
    """CV-01: l'usuari 1 crea el subcompte en dòlars i hi canvia 100,00 €."""
    assert client.post("/api/subaccounts", json={"currency": "USD"}).status_code == 201
    assert client.post("/api/exchanges", json={"fromCurrency": "EUR", "toCurrency": "USD", "amount": 10000}).status_code == 201


def _pay(client: TestClient, **changes: object) -> Response:
    return client.post("/api/transfers", json={**CONCERT, **changes})


def _quote(client: TestClient, currency: str, amount: object, headers: dict[str, str] | None = None) -> Response:
    return client.get("/api/transfers/quote", params={"currency": currency, "amount": amount}, headers=headers)


def _balances(client: TestClient, headers: dict[str, str] | None = None) -> dict[str, int]:
    return {item["currency"]: item["balance"] for item in client.get("/api/subaccounts", headers=headers).json()["items"]}


def _history(client: TestClient, subaccount_id: str, headers: dict[str, str] | None = None) -> list[dict]:
    return client.get(f"/api/subaccounts/{subaccount_id}/movements", headers=headers).json()["items"]


def _visible_state(client: TestClient) -> tuple:
    """El que un pagament rebutjat no pot canviar, llegit per l'API (val també amb Firestore)."""
    return (
        _balances(client),
        _balances(client, IZAN),
        len(_history(client, "sub-01")),
        client.get("/api/home", headers=IZAN).json()["lastMovements"],
        client.get("/api/transfers/limit").json(),
    )


# --- Quote (PD-01, PD-10, PD-11, PD-12, PD-18) ------------------------------------------


def test_pd01_quote_of_20_dollars_from_the_subaccount(client: TestClient) -> None:
    _cv01(client)

    response = _quote(client, "USD", 2000)

    assert response.status_code == 200
    assert response.json() == {
        "currency": "USD",
        "amount": 2000,
        "rateBps": 9123,
        "eurAmount": 1825,
        "source": "subaccount",
        "subaccountBalance": 10961,
        "commission": 0,
        "charge": 1825,
        "premium": None,
    }


def test_pd01_quote_says_main_or_none_when_the_subaccount_is_short(client: TestClient) -> None:
    # Les xifres de PE-01 (150,00 $): el subcompte no en té prou, els euros sí.
    _cv01(client)

    body = _quote(client, "USD", 15000).json()

    assert (body["source"], body["eurAmount"], body["commission"], body["charge"]) == ("main", 13685, 205, 13890)
    # 5.000,00 $ són 4.561,50 € més la comissió: ni el subcompte ni els euros en tenen prou.
    assert _quote(client, "USD", 500000).json()["source"] is None


def test_pd01_quote_charges_no_commission_from_the_subaccount_but_from_the_euros(client: TestClient) -> None:
    # §21.1 «Comissió: Cap» i US-28 criteri 3: la comissió de §12.7 només es paga
    # des dels euros del compte principal, mai des del subcompte.
    _cv01(client)

    from_subaccount = _quote(client, "USD", 2000).json()
    from_main = _quote(client, "USD", 15000).json()

    assert (from_subaccount["source"], from_subaccount["commission"], from_subaccount["charge"]) == ("subaccount", 0, 1825)
    assert (from_main["source"], from_main["commission"], from_main["charge"]) == ("main", 205, 13890)
    assert from_main["charge"] == from_main["eurAmount"] + from_main["commission"]


# --- Pagament des del subcompte (PD-02 a PD-08) ------------------------------------------


def test_pd02_pay_20_dollars_from_the_subaccount(client: TestClient) -> None:
    _cv01(client)

    response = _pay(client)

    assert response.status_code == 201
    assert response.json() == {
        "balance": 369371,
        "movement": None,
        "recipient": {"id": "usr-05", "name": "Izan", "username": "izanfarreny47"},
        "from": {"id": "sub-01", "currency": "USD", "balance": 8961, "isMain": False, "rateBps": 9123},
    }
    assert client.get("/api/home").json()["balance"] == 369371


def test_pd03_the_payment_is_in_the_subaccount_history(client: TestClient) -> None:
    _cv01(client)
    _pay(client)

    first, second = _history(client, "sub-01")

    assert (first["amount"], first["concept"], first["type"], first["counterparty"]) == (
        2000,
        "Entrades del concert",
        "expense",
        "Izan",
    )
    assert (second["id"], second["counterparty"]) == ("smov-01", None)


def test_pd04_recipient_without_dollars_gets_18_25_euros(client: TestClient) -> None:
    _cv01(client)
    _pay(client)

    home = client.get("/api/home", headers=IZAN).json()

    assert home["balance"] == 1825
    movement = home["lastMovements"][0]
    assert (movement["type"], movement["amount"], movement["concept"], movement["counterparty"]) == (
        "income",
        1825,
        "Entrades del concert",
        "Usuari demo",
    )
    # No se li crea cap subcompte (§21.4).
    assert _balances(client, IZAN) == {"EUR": 1825}


def test_pd05_recipient_with_dollars_gets_them_in_the_subaccount(client: TestClient) -> None:
    _cv01(client)
    assert client.post("/api/subaccounts", json={"currency": "USD"}, headers=IZAN).json()["id"] == "sub-02"

    assert _pay(client).status_code == 201

    assert _balances(client, IZAN) == {"EUR": 0, "USD": 2000}
    [entry] = _history(client, "sub-02", IZAN)
    assert (entry["type"], entry["amount"], entry["counterparty"]) == ("income", 2000, "Usuari demo")
    assert client.get("/api/home", headers=IZAN).json()["lastMovements"] == []


def test_pd06_the_daily_limit_counts_the_euro_amount(client: TestClient) -> None:
    _cv01(client)
    _pay(client)

    assert client.get("/api/transfers/limit").json() == {"dailyLimit": 100000, "remainingToday": 98175}


def test_pd07_more_than_the_subaccount_balance_changes_nothing(client: TestClient) -> None:
    _cv01(client)
    before = _visible_state(client)

    response = _pay(client, amount=10962)

    assert response.status_code == 422
    assert response.json() == {
        "code": "INSUFFICIENT_SUBACCOUNT_BALANCE",
        "message": "No tens prou saldo en USD.",
        "details": {"currency": "USD"},
    }
    assert _visible_state(client) == before


def test_pd08_paying_the_whole_subaccount_balance_leaves_zero(client: TestClient) -> None:
    _cv01(client)

    response = _pay(client, amount=10961)

    assert response.status_code == 201
    assert response.json()["from"]["balance"] == 0


# --- Límit diari en euros (PD-09) ---------------------------------------------------------


def test_pd09_limit_in_euros_with_a_payment_from_the_subaccount(client: TestClient) -> None:
    _cv01(client)
    assert client.post("/api/transfers", json={"toUserId": "usr-02", "amount": 98000}).status_code == 201

    over = _pay(client, amount=2500)  # 25,00 $ són 2281 cèntims d'euro
    exact = _pay(client, amount=2192)  # 21,92 $ són exactament 2000

    assert over.status_code == 422
    assert over.json()["code"] == "TRANSFER_LIMIT_EXCEEDED"
    assert over.json()["details"] == {"remainingToday": 2000}
    assert exact.status_code == 201
    assert client.get("/api/transfers/limit").json()["remainingToday"] == 0


def test_pd09_a_euro_transfer_also_counts_the_subaccount_payments(client: TestClient) -> None:
    _cv01(client)
    _pay(client)  # compta 1825

    response = client.post("/api/transfers", json={"toUserId": "usr-02", "amount": 98176})

    assert response.json()["code"] == "TRANSFER_LIMIT_EXCEEDED"
    assert response.json()["details"] == {"remainingToday": 98175}


# --- Errors (PD-10 a PD-13) ---------------------------------------------------------------


@pytest.mark.parametrize(
    "request_kind",
    ["quote", "pay-usd", "pay-btc"],
)
def test_pd10_without_a_subaccount_in_that_currency_is_not_found(client: TestClient, request_kind: str) -> None:
    if request_kind == "quote":
        response = _quote(client, "USD", 2000)
    else:
        response = _pay(client, currency="USD" if request_kind == "pay-usd" else "BTC")

    assert response.status_code == 404
    assert response.json()["code"] == "SUBACCOUNT_NOT_FOUND"


PD11_BAD_BODIES = [
    {"source": None},  # USD sense source
    {"source": "altre"},
    {"currency": "EUR", "source": "main"},
    {"source": "main"},  # sense expectedCharge
    {"currency": 840},
    {"source": "main", "expectedCharge": "1875"},
]


@pytest.mark.parametrize("changes", PD11_BAD_BODIES)
def test_pd11_badly_formed_currency_payment_is_a_validation_error(client: TestClient, changes: dict) -> None:
    _cv01(client)
    body = {**CONCERT, **changes}
    if changes.get("source", "x") is None:
        del body["source"]

    response = client.post("/api/transfers", json=body)

    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize("params", [{"currency": "EUR", "amount": 100}, {"currency": "USD"}, {"currency": "USD", "amount": "abc"}, {"amount": 100}])
def test_pd11_badly_formed_quote_is_a_validation_error(client: TestClient, params: dict) -> None:
    _cv01(client)

    response = client.get("/api/transfers/quote", params=params)

    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"


def test_pd12_zero_amount_is_invalid(client: TestClient) -> None:
    _cv01(client)

    assert _pay(client, amount=0).json()["code"] == "INVALID_AMOUNT"
    assert _quote(client, "USD", 0).json()["code"] == "INVALID_AMOUNT"


def test_pd13_self_transfer_is_checked_before_the_subaccount(client: TestClient) -> None:
    response = _pay(client, toUserId="usr-01", currency="BTC")

    assert response.status_code == 422
    assert response.json()["code"] == "SELF_TRANSFER"


# --- Concurrència i tot o res (PD-14, PD-15) ----------------------------------------------


def _seed_after_cv01() -> SeedData:
    seed = build_seed(now=T0)
    accounts, subaccounts, movements = AccountRepository(seed), SubaccountRepository(seed), MovementRepository(seed)
    subaccounts.add(user_id=DEMO_USER_ID, currency="USD")
    # La T29.1 (US-29) hi va afegir `users` i `usage`: el límit del client premium.
    exchange(
        DEMO_USER_ID, "EUR", "USD", 10000, accounts, subaccounts, movements,
        users=UserRepository(seed), usage=PremiumUsageRepository(seed), now=T0,
    )
    return seed


def _service(seed: SeedData, amount: int):
    return send_money(
        DEMO_USER_ID,
        "usr-05",
        amount,
        "Entrades del concert",
        UserRepository(seed),
        AccountRepository(seed),
        MovementRepository(seed),
        OutboxRepository(seed),
        SubaccountRepository(seed),
        BudgetRepository(seed),
        now=T0,
        currency="USD",
        source="subaccount",
    )


def test_pd14_two_payments_at_once_never_overdraw_the_subaccount(monkeypatch: pytest.MonkeyPatch) -> None:
    # L'espera dins de la primera escriptura obre la finestra entre comprovar el saldo
    # i escriure: sense el pany, tots dos pagaments passarien la comprovació.
    seed = _seed_after_cv01()
    original_add = SubaccountRepository.add_movement

    def slow_add(self: SubaccountRepository, **kwargs: object):
        time.sleep(0.1)
        return original_add(self, **kwargs)

    monkeypatch.setattr(SubaccountRepository, "add_movement", slow_add)
    barrier = threading.Barrier(2)
    outcomes: list[str] = []

    def pay_at_once() -> None:
        barrier.wait()
        try:
            _service(seed, 6000)
            outcomes.append("ok")
        except ApiError as error:
            outcomes.append(error.code)

    threads = [threading.Thread(target=pay_at_once) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(outcomes) == ["INSUFFICIENT_SUBACCOUNT_BALANCE", "ok"]
    assert seed.subaccounts[0].balance == 4961


def _state(seed: SeedData) -> tuple:
    """Saldos, moviments, historials, bústia i comptadors: el que PD-15 no pot canviar."""
    return (
        {user_id: account.balance for user_id, account in seed.accounts.items()},
        {sub.id: sub.balance for sub in seed.subaccounts},
        [movement.id for movement in seed.movements],
        [entry.id for entry in seed.subaccount_movements],
        len(seed.outbox),
        seed.next_movement_number,
        seed.next_subaccount_movement_number,
    )


@pytest.mark.memory_only
@pytest.mark.parametrize(
    "repository, write, calls_before_failing",
    [
        (SubaccountRepository, "add_movement", 0),  # l'entrada del subcompte de qui envia
        (MovementRepository, "add", 0),  # el moviment en euros de qui rep
        (SubaccountRepository, "set_balance", 0),  # el saldo del subcompte
        (AccountRepository, "set_balance", 0),  # el saldo en euros de qui rep
        (OutboxRepository, "add", 0),  # l'avís a qui envia
        (OutboxRepository, "add", 1),  # l'avís a qui rep: el de qui envia també es treu
    ],
)
def test_pd15_error_halfway_changes_nothing(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    repository: type,
    write: str,
    calls_before_failing: int,
) -> None:
    _cv01(client)
    original = getattr(repository, write)
    calls = {"n": 0}

    def fail_after(self, *args: object, **kwargs: object):
        # Només falla una crida: les de desfer, que venen després, han de funcionar.
        calls["n"] += 1
        if calls["n"] == calls_before_failing + 1:
            raise RuntimeError("escriptura fallida")
        return original(self, *args, **kwargs)

    before = _state(_seed(client))
    monkeypatch.setattr(repository, write, fail_after)

    response = _pay(client)

    assert response.status_code == 500
    assert response.json()["code"] == "INTERNAL_ERROR"
    assert _state(_seed(client)) == before


@pytest.mark.memory_only
def test_pd15_error_halfway_with_a_recipient_subaccount_changes_nothing(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Falla el saldo del subcompte de qui rep, l'última escriptura de saldo.
    _cv01(client)
    client.post("/api/subaccounts", json={"currency": "USD"}, headers=IZAN)
    original = SubaccountRepository.set_balance
    calls = {"n": 0}

    def fail_second(self: SubaccountRepository, subaccount_id: str, balance: int) -> None:
        calls["n"] += 1
        if calls["n"] == 2:
            raise RuntimeError("escriptura fallida")
        original(self, subaccount_id, balance)

    before = _state(_seed(client))
    monkeypatch.setattr(SubaccountRepository, "set_balance", fail_second)

    assert _pay(client).status_code == 500
    assert _state(_seed(client)) == before


# --- Avisos (PD-16) -----------------------------------------------------------------------


def test_pd16_notices_carry_the_amount_in_dollars(client: TestClient) -> None:
    _cv01(client)
    _pay(client)

    [sent] = client.get("/api/dev/outbox", params={"to": DEMO_IDENTIFIER}).json()["messages"]
    [received] = client.get("/api/dev/outbox", params={"to": IZAN_IDENTIFIER}).json()["messages"]

    assert (sent["type"], sent["text"]) == ("transfer_sent", "Has enviat 20,00 $ a Izan.")
    assert (received["type"], received["text"]) == (
        "transfer_received",
        "Usuari demo t'ha enviat 20,00 $: Entrades del concert.",
    )


def test_pd16_amount_format_of_each_currency() -> None:
    # El símbol al final, i el ien sense decimals (US-28, criteri 2).
    assert format_amount(2000, "USD") == "20,00 $"
    assert format_amount(123456, "GBP") == "1.234,56 £"
    assert format_amount(2000, "CHF") == "20,00 CHF"
    assert format_amount(2000, "JPY") == "2.000 ¥"


# --- Enviament en euros amb `from` (PD-17) ------------------------------------------------


def test_pd17_euro_transfer_also_returns_from(client: TestClient) -> None:
    response = client.post("/api/transfers", json={"toUserId": "usr-02", "amount": 2000})

    assert response.status_code == 201
    body = response.json()
    assert body["balance"] == 377521
    assert body["movement"]["amount"] == 2000
    assert body["from"] == {"id": "main", "currency": "EUR", "balance": 377521, "isMain": True, "rateBps": 10000}


# --- Sessió (PD-18) -----------------------------------------------------------------------


@pytest.fixture
def strict_client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    """App amb ALLOW_X_USER_ID=0, com al desplegament."""
    monkeypatch.setenv("ALLOW_X_USER_ID", "0")
    with TestClient(create_app()) as client:
        yield client


def test_pd18_quote_needs_a_session(strict_client: TestClient) -> None:
    response = _quote(strict_client, "USD", 2000)

    assert response.status_code == 401
    assert response.json() == {"code": "UNAUTHENTICATED", "message": "Cal iniciar sessió."}
