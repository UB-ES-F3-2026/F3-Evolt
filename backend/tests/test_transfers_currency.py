"""Tests de T28.2: pagar en divisa des del subcompte (US-28, docs/api.md §21.1 a §21.6).

Cada test porta l'id de la prova de docs/proves-multidivisa.md (PD-xx). Els imports
esperats surten del seed i de CV-01 escrits tal qual: després de canviar 100,00 € a
dòlars, l'usuari 1 té `369371` al compte en euros i `10961` (109,61 $) al `sub-01`.
L'Izan (`usr-05`) comença amb `0` i sense subcomptes. 20,00 $ són `1825` cèntims
d'euro amb el tipus fix de 12.1 (1 $ = 0,9123 €, P147).

La segona meitat (PE-xx) és de T42.1: pagar des dels euros amb `source: "main"`
(US-42, docs/proves-multidivisa.md). 150,00 $ són `13685` més la comissió `205`.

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
from app.models import (
    CURRENCIES,
    KIND_TRANSFER_OUT,
    MADRID_TZ,
    MAIN_CURRENCY,
    commission,
    premium_commission,
    rate_bps,
)
from app.models.currency import to_euro_cents, to_euro_cents_rounded_up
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
from app.services.transfer_service import MAX_DAILY_TRANSFER, quote_transfer, remaining_today, send_money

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


def _quote(
    client: TestClient, currency: str, amount: object, headers: dict[str, str] | None = None, **params: object
) -> Response:
    return client.get("/api/transfers/quote", params={"currency": currency, "amount": amount, **params}, headers=headers)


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
    # Una divisa buida passava el validador com a divisa estrangera i
    # `payment_currency` la convertia en EUR: el POST movia 150,00 € ignorant
    # `source` i `expectedCharge` en lloc de respondre 422.
    {"currency": "", "source": "main", "expectedCharge": 13890},
    # Un càrrec impossible és un error de format (422), no un QUOTE_CHANGED en bucle.
    {"source": "main", "expectedCharge": 0},
    {"source": "main", "expectedCharge": -1},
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


@pytest.mark.parametrize("source", ["altre", "", "SUBACCOUNT", "Main"])
def test_quote_transfer_rejects_a_forced_source_other_than_the_two_origins(source: str) -> None:
    # Defensa del PM-11 (§21.3 pas 8): `source` només admet els dos orígens de
    # §21.1, `None` (l'autoselecció del GET) i `SOURCE_MAIN`; des de P163 (§21.2)
    # també `SOURCE_SUBACCOUNT`, perquè «Confirmar» pugui demanar el seu origen.
    # Qualsevol altre valor és un error de programació, no una quote.
    seed = _seed_after_cv01()

    with pytest.raises(ValueError):
        quote_transfer(
            DEMO_USER_ID,
            "USD",
            15000,
            AccountRepository(seed),
            SubaccountRepository(seed),
            users=UserRepository(seed),
            usage=PremiumUsageRepository(seed),
            source=source,
        )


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


# --- Quote i pagament des dels euros (PE-01 a PE-10) --------------------------------------

# El pagament de PE-02 (§21.3, sense concepte): 150,00 $ des dels euros. Després de
# CV-01 queden 369371 cèntims d'euro (379521 − 10150 del canvi); el càrrec de
# 150,00 $ són 13685 + 205 = 13890 → 355481.
FROM_MAIN = {"toUserId": "usr-05", "amount": 15000, "currency": "USD", "source": "main", "expectedCharge": 13890}


def _pay_main(client: TestClient, **changes: object) -> Response:
    """El pagament de PE-02 des dels euros, amb els camps que calgui canviats."""
    return client.post("/api/transfers", json={**FROM_MAIN, **changes})


def test_pe01_quote_of_150_dollars_from_the_euros(client: TestClient) -> None:
    # US-42 criteri 1 i 7: les xifres de «Confirmar» les calcula el servidor (§21.2).
    _cv01(client)

    response = _quote(client, "USD", 15000)

    assert response.status_code == 200
    assert response.json() == {
        "currency": "USD",
        "amount": 15000,
        "rateBps": 9123,
        "eurAmount": 13685,
        "source": "main",
        "subaccountBalance": 10961,
        "commission": 205,
        "charge": 13890,
        "premium": None,
    }


def test_pe02_pay_150_dollars_from_the_euros(client: TestClient) -> None:
    # US-42 criteris 3 i 4: el càrrec sencer surt dels euros i el subcompte no es toca.
    _cv01(client)

    response = _pay_main(client)

    assert response.status_code == 201
    body = response.json()
    assert body["balance"] == 355481
    assert body["from"] == {"id": "main", "currency": "EUR", "balance": 355481, "isMain": True, "rateBps": 10000}
    assert body["recipient"] == {"id": "usr-05", "name": "Izan", "username": "izanfarreny47"}
    # L'exemple de §21.3 sense la `date` (el rellotge del test és real): el càrrec
    # (13890) és l'import convertit (13685) més la comissió (205).
    movement = body["movement"]
    assert movement["id"] == "mov-32"
    assert movement["reference"] == "EVT-000032"
    assert movement["amount"] == 13890
    assert movement["type"] == "expense"
    assert movement["concept"] == "Transferència enviada"
    assert movement["counterparty"] == "Izan"
    assert movement["status"] == "completed"
    assert movement["icon"] == "transfer"
    assert movement["fx"] == {"currency": "USD", "amount": 15000, "rateBps": 9123}
    assert movement["commission"] == 205
    assert movement["category"] == "other"  # CT-03: «Transferència enviada» sense paraula clau.
    assert _balances(client)["USD"] == 10961  # US-42 criteri 4: només es mouen els euros.


def test_pe03_recipient_without_dollars_gets_the_euro_amount_with_fx(client: TestClient) -> None:
    # US-42 criteri 6 (§21.4): sense subcompte en dòlars, Izan rep l'`eurAmount`
    # sense comissió, i el seu moviment en euros porta l'`fx` del pagament.
    _cv01(client)
    _pay_main(client)

    home = client.get("/api/home", headers=IZAN).json()

    assert home["balance"] == 13685
    movement = home["lastMovements"][0]
    assert (movement["type"], movement["amount"], movement["concept"], movement["counterparty"]) == (
        "income",
        13685,
        "Transferència rebuda",
        "Usuari demo",
    )
    assert movement["fx"] == {"currency": "USD", "amount": 15000, "rateBps": 9123}
    assert movement["commission"] is None
    # Mai no se li crea cap subcompte (§21.4).
    assert _balances(client, IZAN) == {"EUR": 13685}


def test_pe03b_recipient_with_dollars_gets_them_in_her_subaccount(client: TestClient) -> None:
    # US-42 criteri 6, exactament com a la US-28: qui té subcompte en dòlars el rep allà.
    _cv01(client)
    assert client.post("/api/subaccounts", json={"currency": "USD"}, headers=IZAN).json()["id"] == "sub-02"

    assert _pay_main(client).status_code == 201

    assert _balances(client, IZAN) == {"EUR": 0, "USD": 15000}
    [entry] = _history(client, "sub-02", IZAN)
    assert (entry["type"], entry["amount"], entry["counterparty"]) == ("income", 15000, "Usuari demo")
    assert client.get("/api/home", headers=IZAN).json()["lastMovements"] == []


def test_pe04_the_daily_limit_counts_the_euro_amount_without_the_commission(client: TestClient) -> None:
    # §21.5 i US-28 criteri 5 (P155): compten els 13685; la comissió de 205 no.
    _cv01(client)
    _pay_main(client)

    assert client.get("/api/transfers/limit").json() == {"dailyLimit": 100000, "remainingToday": 86315}


@pytest.mark.memory_only  # llegeix `app.state.seed`
def test_pe05_a_changed_charge_is_quote_changed_and_nothing_moves(client: TestClient) -> None:
    # US-42 criteri 7: el càrrec confirmat ja no és el calculat ara → 409 amb
    # `details.quote` = la resposta de §21.2 amb les xifres noves. Amb els tipus fixos
    # és exactament la de PE-01: el test n'és la guardia contra la divergència.
    _cv01(client)
    before = _state(_seed(client))

    response = _pay_main(client, expectedCharge=13841)

    assert response.status_code == 409
    assert response.json() == {
        "code": "QUOTE_CHANGED",
        "message": "El tipus de canvi ha canviat. Revisa l'import.",
        "details": {"quote": _quote(client, "USD", 15000).json()},
    }
    assert _state(_seed(client)) == before


@pytest.mark.memory_only  # llegeix `app.state.seed`
def test_pe06_not_enough_euros_is_insufficient_balance_before_the_daily_limit(client: TestClient) -> None:
    # US-42 criteri 2: 4.000,00 $ són 364920 € més comissió: ni el subcompte ni
    # els euros en tenen prou. El pagament respon INSUFFICIENT_BALANCE (pas 6) i no
    # TRANSFER_LIMIT_EXCEEDED: el saldo es comprova abans del límit (§21.3, pas 6 abans del pas 7).
    _cv01(client)
    before = _state(_seed(client))

    quote = _quote(client, "USD", 400000)

    assert quote.status_code == 200
    assert quote.json() == {
        "currency": "USD",
        "amount": 400000,
        "rateBps": 9123,
        "eurAmount": 364920,
        "source": None,
        "subaccountBalance": 10961,
        "commission": 5474,
        "charge": 370394,
        "premium": None,
    }

    response = _pay_main(client, amount=400000, expectedCharge=370394)

    assert response.status_code == 422
    assert response.json() == {"code": "INSUFFICIENT_BALANCE", "message": "No tens prou saldo."}
    assert _state(_seed(client)) == before


@pytest.mark.memory_only  # llegeix `app.state.seed`
def test_pe07_over_the_daily_limit_counts_the_euro_amount(client: TestClient) -> None:
    # §21.5 i US-28 criteri 5: 1.100,00 $ són 100353 € (sense comissió): passa el límit.
    # El límit salta ABANS del QUOTE_CHANGED (pas 7 abans del pas 8): amb un
    # `expectedCharge` equivocat també guanya el límit.
    _cv01(client)
    before = _state(_seed(client))

    response = _pay_main(client, amount=110000, expectedCharge=101858)

    assert response.status_code == 422
    assert response.json()["code"] == "TRANSFER_LIMIT_EXCEEDED"
    assert response.json()["details"] == {"remainingToday": 100000}
    assert _pay_main(client, amount=110000, expectedCharge=1).json()["code"] == "TRANSFER_LIMIT_EXCEEDED"
    assert _state(_seed(client)) == before


def test_pe08_minimum_commission_from_the_euros_without_touching_the_subaccount(client: TestClient) -> None:
    # US-42 criteri 2 (P149): 10,00 $ són 913 cèntims d'euro (9,13 €) —P162: l'import
    # en euros es redona cap amunt, abans `arrodonir` donava 912 i el càrrec, 962—;
    # l'1,5 % serien 14, però el mínim és 50. El subcompte en tenia prou i no se'l
    # consulta mai: l'origen triat són els euros.
    _cv01(client)

    response = _pay_main(client, amount=1000, expectedCharge=963)

    assert response.status_code == 201
    body = response.json()
    assert body["balance"] == 368408  # 369371 − 963 (després de CV-01 queden 369371)
    assert body["movement"]["commission"] == 50
    assert body["movement"]["fx"] == {"currency": "USD", "amount": 1000, "rateBps": 9123}
    assert _balances(client)["USD"] == 10961
    assert client.get("/api/transfers/limit").json()["remainingToday"] == 99087  # 100000 − 913


def test_pe09_the_payment_carries_fx_and_the_old_movements_carry_none(client: TestClient) -> None:
    # US-42 criteri 5 (§21.4, P154): el moviment del pagament porta `fx` i
    # `commission`, el del canvi de CV-01 també, i els 30 del seed, res: null.
    _cv01(client)
    _pay_main(client)

    items = client.get("/api/movements", params={"limit": 50}).json()["items"]

    assert items[0]["id"] == "mov-32"
    assert items[0]["fx"] == {"currency": "USD", "amount": 15000, "rateBps": 9123}
    assert items[0]["commission"] == 205
    assert items[1]["id"] == "mov-31"  # el costat en euros del canvi de CV-01
    assert items[1]["fx"] == {"currency": "USD", "amount": 10961, "rateBps": 9123}
    assert items[1]["commission"] == 150
    assert len(items) == 32  # els 30 del seed més els dos moviments nous
    assert all(movement["fx"] is None and movement["commission"] is None for movement in items[2:])


def test_pe10_notices_carry_the_amount_in_dollars(client: TestClient) -> None:
    # US-42 criteri 6 (§21.6, P156): l'import va en la divisa del pagament, també per
    # a qui el rep en euros; sense concepte, el text acaba a l'import (cap dos punts).
    _cv01(client)
    _pay_main(client)

    [sent] = client.get("/api/dev/outbox", params={"to": DEMO_IDENTIFIER}).json()["messages"]
    [received] = client.get("/api/dev/outbox", params={"to": IZAN_IDENTIFIER}).json()["messages"]

    assert (sent["type"], sent["text"]) == ("transfer_sent", "Has enviat 150,00 $ a Izan.")
    assert (received["type"], received["text"]) == ("transfer_received", "Usuari demo t'ha enviat 150,00 $.")


# --- Tot o res des dels euros (PE-11) ------------------------------------------------------


def _main_state(seed: SeedData) -> tuple:
    """`_state` més l'ús premium del mes: el que un pagament des dels euros no pot canviar."""
    return (*_state(seed), list(seed.premium_usage))


@pytest.mark.memory_only
@pytest.mark.parametrize(
    "repository, write, calls_before_failing",
    [
        # L'usuari 1 és estàndard: des de la #444 no desa cap fila de `premium_usage`.
        (MovementRepository, "add", 1),  # el moviment en euros de qui rep
        (OutboxRepository, "add", 0),  # l'avís a qui envia
        (OutboxRepository, "add", 1),  # l'avís a qui rep: el de qui envia també es treu
    ],
)
def test_pe11_error_halfway_changes_nothing(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    repository: type,
    write: str,
    calls_before_failing: int,
) -> None:
    # §21.3 «tot o res», com a PD-15 però amb el pagament des dels euros: si
    # una escriptura falla, es desfan totes les anteriors i no es mou res.
    _cv01(client)
    original = getattr(repository, write)
    calls = {"n": 0}

    def fail_after(self, *args: object, **kwargs: object):
        # Només falla una crida: les de desfer, que venen després, han de funcionar.
        calls["n"] += 1
        if calls["n"] == calls_before_failing + 1:
            raise RuntimeError("escriptura fallida")
        return original(self, *args, **kwargs)

    before = _main_state(_seed(client))
    monkeypatch.setattr(repository, write, fail_after)

    response = _pay_main(client)

    assert response.status_code == 500
    assert response.json()["code"] == "INTERNAL_ERROR"
    assert _main_state(_seed(client)) == before


@pytest.mark.memory_only
@pytest.mark.parametrize(
    "repository, write",
    [
        (SubaccountRepository, "add_movement"),  # l'entrada al subcompte de qui rep
        (SubaccountRepository, "set_balance"),  # el saldo del subcompte de qui rep
    ],
)
def test_pe11_error_halfway_with_a_recipient_subaccount_changes_nothing(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    repository: type,
    write: str,
) -> None:
    # Com a PE-11 però qui rep TÉ subcompte en dòlars (§21.4): les seves escriptures
    # (`add_movement` i `set_balance`) també es desfan si alguna falla.
    _cv01(client)
    client.post("/api/subaccounts", json={"currency": "USD"}, headers=IZAN)
    original = getattr(repository, write)
    calls = {"n": 0}

    def fail_after(self, *args: object, **kwargs: object):
        # Només falla una crida: les de desfer, que venen després, han de funcionar.
        calls["n"] += 1
        if calls["n"] == 1:
            raise RuntimeError("escriptura fallida")
        return original(self, *args, **kwargs)

    before = _main_state(_seed(client))
    monkeypatch.setattr(repository, write, fail_after)

    response = _pay_main(client)

    assert response.status_code == 500
    assert response.json()["code"] == "INTERNAL_ERROR"
    assert _main_state(_seed(client)) == before


# --- El càrrec no pot pagar menys del que lliura ----------------------------------------------


@pytest.mark.parametrize("code", sorted(CURRENCIES))  # §12.1: EUR, CHF, GBP, JPY, USD
@pytest.mark.parametrize("amount", [1, 2, 3, 6, 7, 10, 17, 99, 100, 999, 1234, 9999, 123456, 999999])
def test_the_euro_charge_is_never_below_the_value_delivered(code: str, amount: int) -> None:
    # §21.1 (P162): l'import en euros d'un pagament es redona cap amunt, així el
    # càrrec (`eurAmount + comissió`) mai no paga menys del valor exacte del que
    # qui rep rep («charged ≥ delivered»). Amb l'arrodoniment mig cap amunt,
    # 1 £ (1,168 ¢) es cobrava 1 ¢, 6 $ (5,4738 ¢), 5 ¢, i 2 ¥ (1,14 ¢), 1 ¢:
    # es creaven diners dins del límit gratis del client premium.
    eur_amount = to_euro_cents_rounded_up(amount, code)
    assert eur_amount * 10000 >= amount * rate_bps(code)
    # El càrrec real (§21.1) d'un client estàndard: `eurAmount + comissió` amb la
    # fórmula de §12.7 (`commission`), lligant la xifra a la fórmula — no la broma
    # `x + fee >= x`, que es compleix per a qualsevol `fee ≥ 0`.
    fee, _ = premium_commission(False, eur_amount, MAIN_CURRENCY, 0)
    charge = eur_amount + fee
    assert charge == eur_amount + commission(eur_amount, MAIN_CURRENCY)


def test_the_quote_charges_at_least_the_value_delivered(client: TestClient) -> None:
    # El mateix per les xifres que la pantalla confirma (§21.2): els imports que
    # creaven diners amb l'arrodoniment mig cap amunt, pels quatre orígens reals.
    _cv01(client)
    for code in ("GBP", "CHF", "JPY"):
        assert client.post("/api/subaccounts", json={"currency": code}).status_code == 201

    for code, amount in [("GBP", 1), ("USD", 6), ("JPY", 2), ("CHF", 3)]:
        quote = _quote(client, code, amount).json()

        assert quote["eurAmount"] * 10000 >= amount * rate_bps(code)
        assert quote["charge"] >= quote["eurAmount"]


def test_the_quote_can_be_asked_for_a_fixed_origin(client: TestClient) -> None:
    # §21.2 (P163): «Confirmar» demana l'origen que ha triat i la resposta porta les
    # xifres d'aquell origen. Sense `source`, l'autoselecció no canvia: la pinen
    # PE-01, PE-05 i PE-06. Aquí, 10,00 $ amb el subcompte a 109,61 $.
    _cv01(client)

    auto = _quote(client, "USD", 1000).json()
    forced_main = _quote(client, "USD", 1000, source="main").json()
    forced_subaccount = _quote(client, "USD", 1000, source="subaccount").json()

    # L'autoselecció tria el subcompte, que en té prou: sense comissió...
    assert (auto["source"], auto["commission"], auto["charge"]) == ("subaccount", 0, 913)
    # ...però des dels euros la comissió és el mínim de 50 i el càrrec, 913 + 50
    # (913 per P162: 912,3 ¢ → 913; amb l'arrodoniment mig era 912 i 962).
    assert (forced_main["source"], forced_main["commission"], forced_main["charge"]) == ("main", 50, 963)
    assert (forced_subaccount["source"], forced_subaccount["commission"], forced_subaccount["charge"]) == (
        "subaccount",
        0,
        913,
    )
    assert forced_main["eurAmount"] == forced_subaccount["eurAmount"] == auto["eurAmount"] == 913


# --- Un pagament des dels euros sense càrrec confirmat -----------------------------------------


def test_sending_from_the_euros_without_a_confirmed_charge_is_an_internal_error() -> None:
    # §21.3 pas 1: el router sempre passa `expectedCharge` i l'ús amb `source: "main"`.
    # Arribar al servei sense ells només pot ser un error de cablejat o de programació,
    # així que acaba en INTERNAL_ERROR (500), com els altres LookupError del mòdul.
    # Els clients segueixen rebent 422 VALIDATION_ERROR pels seus cossos mal formats,
    # però això ho atura el validador del router (PD-11, sense canvis).
    seed = _seed_after_cv01()

    with pytest.raises(LookupError):
        send_money(
            DEMO_USER_ID,
            "usr-05",
            15000,
            "",
            UserRepository(seed),
            AccountRepository(seed),
            MovementRepository(seed),
            OutboxRepository(seed),
            SubaccountRepository(seed),
            BudgetRepository(seed),
            now=T0,
            currency="USD",
            source="main",
        )


# --- Els dos orígens a través del servei (§21.1) ----------------------------------------------


def test_the_subaccount_payment_keeps_the_12_1_rounding_and_the_euros_pay_the_ceiling() -> None:
    # §21.1/§21.4 (P162): el sostre protegeix el càrrec en euros —10,00 $ es cobra
    # 913 + 50 = 963—; el pagament des del subcompte manté l'arrodoniment de §12.1
    # —20,00 $ compten i lliuren 1825, la xifra congelada de PD-04 i PD-06.
    seed = _seed_after_cv01()
    accounts, movements, subaccounts = AccountRepository(seed), MovementRepository(seed), SubaccountRepository(seed)

    _service(seed, 2000)  # des del subcompte

    # Qui rep, sense subcompte en dòlars, rep 18,25 €, i el límit diari en compta 1825.
    assert seed.accounts[5].balance == 1825
    assert remaining_today(DEMO_USER_ID, accounts, movements, subaccounts, T0) == 98175

    paid = send_money(
        DEMO_USER_ID, "usr-05", 1000, "Entrades del concert", UserRepository(seed), accounts, movements,
        OutboxRepository(seed), subaccounts, BudgetRepository(seed), now=T0, currency="USD", source="main",
        expected_charge=963, usage=PremiumUsageRepository(seed),
    )

    # Des dels euros: 10,00 $ → 913 (sostre; amb §12.1 seria 912) i càrrec 963.
    assert paid.movement is not None
    assert (paid.movement.eur_amount, paid.movement.amount) == (913, 963)
    assert seed.accounts[5].balance == 1825 + 913
    assert remaining_today(DEMO_USER_ID, accounts, movements, subaccounts, T0) == 100000 - 1825 - 913


# --- Escombratge del servei: cap retrocés per divisa (§12.1, §21.1) ---------------------------

SWEEP_AMOUNTS = [1, 6, 17, 99, 1000, 2000]


def _sweep_seed(code: str) -> SeedData:
    """Seed amb el subcompte en `code` finançat amb un canvi de 100,00 € (CV-01 per divisa).

    L'EUR no té subcompte (és el compte principal): el seu pagament és l'enviament
    pla de §13.4.
    """
    seed = build_seed(now=T0)
    accounts, subaccounts, movements = AccountRepository(seed), SubaccountRepository(seed), MovementRepository(seed)
    if code != MAIN_CURRENCY:
        subaccounts.add(user_id=DEMO_USER_ID, currency=code)
        exchange(DEMO_USER_ID, "EUR", code, 10000, accounts, subaccounts, movements,
                 users=UserRepository(seed), usage=PremiumUsageRepository(seed), now=T0)
    return seed


def _pay_from_euros(seed: SeedData, code: str, amount: int):
    """Un pagament real des dels euros (o l'enviament pla de l'EUR) amb el càrrec esperat."""
    expected = to_euro_cents_rounded_up(amount, code)
    fee = commission(expected, MAIN_CURRENCY) if code != MAIN_CURRENCY else 0
    return send_money(
        DEMO_USER_ID, "usr-05", amount, "Escombratge", UserRepository(seed), AccountRepository(seed),
        MovementRepository(seed), OutboxRepository(seed), SubaccountRepository(seed), BudgetRepository(seed),
        now=T0, currency=code, source=None if code == MAIN_CURRENCY else "main",
        expected_charge=expected + fee, usage=PremiumUsageRepository(seed),
    )


@pytest.mark.parametrize("code", sorted(CURRENCIES))  # §12.1: EUR, CHF, GBP, JPY, USD
@pytest.mark.parametrize("amount", SWEEP_AMOUNTS)
def test_a_real_payment_from_the_euros_counts_the_rounded_up_figure(code: str, amount: int) -> None:
    # §21.1, P162: el camí del servei (no només l'helper de §12.1) ha de produir el sostre
    # de §21.1/P162 per a TOTA divisa i import: un retrocés només de `_send_from_main`
    # en una divisa concreta ha de fer fallar aquí.
    seed = _sweep_seed(code)

    paid = _pay_from_euros(seed, code, amount)

    expected = to_euro_cents_rounded_up(amount, code)
    movement = paid.movement
    assert movement is not None
    if code == MAIN_CURRENCY:
        # L'EUR no es converteix: l'enviament pla no porta `eur_amount` (§13.4).
        assert movement.eur_amount is None
    else:
        assert movement.eur_amount == expected
    # Què compta pel límit diari (§21.5) és aquesta mateixa xifra...
    assert movement.limit_amount == expected
    # ...i el que surt dels euros mai no paga menys del valor exacte lliurat (P162).
    assert movement.amount * 10000 >= amount * rate_bps(code)
    accounts, movements, subaccounts = AccountRepository(seed), MovementRepository(seed), SubaccountRepository(seed)
    assert remaining_today(DEMO_USER_ID, accounts, movements, subaccounts, T0) == MAX_DAILY_TRANSFER - expected


@pytest.mark.parametrize("code", ["CHF", "GBP", "JPY", "USD"])  # §12.1 sense l'EUR: no té subcompte
@pytest.mark.parametrize("amount", SWEEP_AMOUNTS)
def test_a_real_subaccount_payment_counts_the_12_1_figure(code: str, amount: int) -> None:
    # §21.1/§21.4, PD-04: el camí del servei del subcompte ha de comptar i lliurar l'arrodoniment
    # de §12.1 (la meitat cap amunt), no el sostre de P162.
    seed = _sweep_seed(code)
    subaccounts = SubaccountRepository(seed)

    send_money(
        DEMO_USER_ID, "usr-05", amount, "Escombratge", UserRepository(seed), AccountRepository(seed),
        MovementRepository(seed), OutboxRepository(seed), subaccounts, BudgetRepository(seed),
        now=T0, currency=code, source="subaccount",
    )

    expected = to_euro_cents(amount, code)
    # Qui envia debita l'import exacte en divisa i registra la xifra de §12.1...
    entries = [entry for entry in seed.subaccount_movements if entry.kind == KIND_TRANSFER_OUT]
    assert [(entry.amount, entry.eur_amount) for entry in entries] == [(amount, expected)]
    # ...qui rep (sense subcompte en la divisa) rep aquesta xifra en euros...
    assert seed.accounts[5].balance == expected
    # ...i el límit diari en compta la mateixa, mai 0 en silenci (§21.5).
    accounts, movements = AccountRepository(seed), MovementRepository(seed)
    assert remaining_today(DEMO_USER_ID, accounts, movements, subaccounts, T0) == MAX_DAILY_TRANSFER - expected


# --- US-42 amb les històries que ja són a develop -------------------------------------


@pytest.mark.memory_only  # llegeix `app.state.seed`
def test_us42_a_standard_payment_from_the_euros_writes_no_premium_usage(client: TestClient) -> None:
    # #444 (Q4): només el client premium desa l'ús del mes; l'estàndard no en té cap fila,
    # tampoc quan paga en divisa des dels euros (com al canvi de la US-29).
    _cv01(client)

    assert _pay_main(client).status_code == 201

    since = datetime(2000, 1, 1, tzinfo=MADRID_TZ)
    assert PremiumUsageRepository(_seed(client)).total_since(DEMO_USER_ID, since) == 0


def test_us42_with_payments_off_only_the_recipient_is_notified(client: TestClient) -> None:
    # US-38 (§22.7): amb «Pagaments» desactivat, qui envia no rep «Has enviat…», i el
    # pagament des dels euros funciona igual (l'avís que no s'envia és None).
    _cv01(client)
    assert client.post("/api/profile/notifications", json={"payments": False}).status_code == 200

    response = _pay_main(client)

    assert response.status_code == 201
    sent = client.get("/api/dev/outbox", params={"to": DEMO_IDENTIFIER}).json()["messages"]
    received = client.get("/api/dev/outbox", params={"to": IZAN_IDENTIFIER}).json()["messages"]
    assert not any(m["text"].startswith("Has enviat 150,00 $") for m in sent)
    assert any("t'ha enviat 150,00 $" in m["text"] for m in received)


def test_us42_a_payment_from_the_euros_counts_for_the_budget(client: TestClient) -> None:
    # US-35 (§18.8): és una despesa nova del compte en euros amb la categoria automàtica
    # («Transferència enviada» → Altres), i el càrrec sencer pot fer saltar l'avís.
    _cv01(client)
    assert client.post("/api/budgets/other", json={"amount": 100}).status_code == 200

    assert _pay_main(client).status_code == 201

    messages = client.get("/api/dev/outbox", params={"to": DEMO_IDENTIFIER}).json()["messages"]
    assert [m["type"] for m in messages if m["type"].startswith("budget_")] == ["budget_exceeded"]
