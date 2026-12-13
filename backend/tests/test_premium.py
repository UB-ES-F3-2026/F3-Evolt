"""Tests de T29.1: el client premium i el límit mensual sense comissió (US-29, docs/api.md §21.4, §21.7 i §21.8).

Proves PM-01 a PM-08 i PM-12 a PM-15 de docs/proves-multidivisa.md (T28.1, PR #381),
més la regla de la comissió, els models i el repositori en memòria. PM-09 a PM-11
són dels pagaments des dels euros (T42.1) i el camp `fx` de PM-13, també.
El de Firestore és a tests/test_firestore.py.

El client premium és l'usuari 9 del seed (P159): 10.000,00 € i cap subcompte. Els
exemples parteixen d'un subcompte en dòlars nou (`sub-01`) i del rellotge fixat al
28/11/2026, per poder provar el canvi de mes.

Executar des de backend/:  python -m pytest tests/test_premium.py
"""

import ast
import inspect
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.data.seed import (
    DEMO_USER_ID,
    PREMIUM_BALANCE,
    PREMIUM_IDENTIFIER,
    PREMIUM_USER_ID,
    SEED_PASSWORD,
    build_seed,
)
from app.models import (
    MADRID_TZ,
    PLAN_PREMIUM,
    PLAN_STANDARD,
    TYPE_EXPENSE,
    Movement,
    PremiumQuote,
    PremiumUsage,
    SubaccountMovement,
    User,
    currency,
    euro_amount,
    month_start,
    premium_commission,
    premium_quote,
)
from app.models.currency import PREMIUM_MONTHLY_LIMIT
from app.repositories import PremiumUsageRepository
from app.services import exchange_service, transfer_service

PREMIUM = {"X-User-Id": str(PREMIUM_USER_ID)}
DEMO = {"X-User-Id": str(DEMO_USER_ID)}
# Dins del mes de novembre de 2026, com els exemples del contracte (§21).
T0 = datetime(2026, 11, 28, 10, 0, 0, tzinfo=MADRID_TZ)


class Clock:
    def __init__(self) -> None:
        self.now = T0


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    clock = Clock()
    monkeypatch.setattr(exchange_service, "now_madrid", lambda: clock.now)
    # Els pagaments des dels euros també daten i miren el mes amb `now_madrid` (§21.3).
    monkeypatch.setattr(transfer_service, "now_madrid", lambda: clock.now)
    return clock


def _create_usd(client: TestClient, headers: dict[str, str] = PREMIUM) -> None:
    assert client.post("/api/subaccounts", json={"currency": "USD"}, headers=headers).status_code == 201


def _quote(client: TestClient, from_currency: str, to_currency: str, amount, headers: dict[str, str] = PREMIUM):
    params = {"fromCurrency": from_currency, "toCurrency": to_currency, "amount": amount}
    return client.get("/api/exchanges/quote", params=params, headers=headers)


def _exchange(client: TestClient, from_currency: str, to_currency: str, amount: int, headers=PREMIUM):
    body = {"fromCurrency": from_currency, "toCurrency": to_currency, "amount": amount}
    return client.post("/api/exchanges", json=body, headers=headers)


def _transfer_quote(client: TestClient, amount: int = 15000, headers: dict[str, str] = PREMIUM):
    """El quote d'un pagament de `amount` en dòlars (§21.2), preguntat a l'API."""
    return client.get("/api/transfers/quote", params={"currency": "USD", "amount": amount}, headers=headers)


def _pay_from_euros(
    client: TestClient, amount: int = 15000, *, expected_charge: int, headers: dict[str, str] = PREMIUM
):
    """Un pagament de `amount` en dòlars carregat als euros (§21.3 amb `source: "main"`)."""
    body = {
        "toUserId": "usr-05",
        "amount": amount,
        "currency": "USD",
        "source": "main",
        "expectedCharge": expected_charge,
    }
    return client.post("/api/transfers", json=body, headers=headers)


def _premium(remaining: int, over: int) -> dict[str, int]:
    return {"monthlyLimit": 500000, "remainingThisMonth": remaining, "overLimit": over}


def _main_balance(client: TestClient, headers: dict[str, str] = PREMIUM) -> int:
    return client.get("/api/home", headers=headers).json()["balance"]


def _pm03_exchange(client: TestClient) -> None:
    """El canvi de PM-03: 4.900 € a dòlars sense comissió, amb el subcompte ja creat."""
    response = _exchange(client, "EUR", "USD", 490000)
    assert response.status_code == 201
    assert response.json()["commission"] == 0


def _pm03(client: TestClient) -> None:
    """El premium canvia 4.900 € a dòlars sense comissió (PM-02 i PM-03)."""
    _create_usd(client)
    _pm03_exchange(client)


def _pm05(client: TestClient) -> None:
    """Després de PM-03, 300 € més: passa el límit en 200 € (PM-04 i PM-05)."""
    _pm03(client)
    response = _exchange(client, "EUR", "USD", 30000)
    assert response.status_code == 201
    assert response.json()["commission"] == 300


# --- El client premium al seed (§21.7, P159) -------------------------------------------------


def test_pm01_the_premium_user_is_in_the_initial_list_and_has_10000_euros(client: TestClient) -> None:
    names = [item["name"] for item in client.get("/api/users", headers=DEMO).json()["items"]]

    assert names == ["Alicia", "Client premium", "Huabin", "Izan", "Jiajun", "Junhao", "Martí", "Usuari nou"]
    assert _main_balance(client) == 1000000


def test_pm01_the_premium_user_can_log_in(client: TestClient) -> None:
    response = client.post("/api/auth/login", json={"identifier": PREMIUM_IDENTIFIER, "password": SEED_PASSWORD})

    assert response.status_code == 200
    assert client.get("/api/users/usr-09", headers=DEMO).json() == {
        "id": "usr-09",
        "name": "Client premium",
        "username": "premium",
    }


def test_only_user_9_is_premium_and_starts_with_nothing_used() -> None:
    seed = build_seed(now=T0)

    assert {user.id for user in seed.users.values() if user.plan == PLAN_PREMIUM} == {PREMIUM_USER_ID}
    assert all(seed.users[user_id].plan == PLAN_STANDARD for user_id in range(1, 9))
    assert seed.accounts[PREMIUM_USER_ID].balance == PREMIUM_BALANCE == 1000000
    assert [sub for sub in seed.subaccounts if sub.user_id == PREMIUM_USER_ID] == []
    assert [m for m in seed.movements if m.account_id == PREMIUM_USER_ID] == []
    assert seed.premium_usage == []


# --- GET /api/exchanges/quote i POST /api/exchanges amb el límit (§21.7 i §21.8) --------------


def test_pm02_within_the_limit_there_is_no_commission(client: TestClient, clock: Clock) -> None:
    _create_usd(client)

    response = _quote(client, "EUR", "USD", 490000)

    assert response.status_code == 200
    assert response.json() == {
        "amount": 490000,
        "commission": 0,
        "charge": 490000,
        "received": 537104,
        "premium": _premium(10000, 0),
    }


def test_pm02_the_quote_changes_nothing(client: TestClient, clock: Clock) -> None:
    _create_usd(client)
    _quote(client, "EUR", "USD", 490000)

    # Si el resum hagués comptat per al límit, el segon ja tindria comissió.
    assert _quote(client, "EUR", "USD", 490000).json()["commission"] == 0
    assert _main_balance(client) == 1000000


def test_pm03_the_exchange_within_the_limit_charges_no_commission(client: TestClient, clock: Clock) -> None:
    _create_usd(client)

    response = _exchange(client, "EUR", "USD", 490000)

    assert response.status_code == 201
    body = response.json()
    assert (body["amount"], body["commission"], body["received"]) == (490000, 0, 537104)
    assert body["from"]["balance"] == 510000
    assert body["premium"] == _premium(10000, 0)
    assert _main_balance(client) == 510000


def test_pm04_the_us29_example_pays_only_for_the_part_over_the_limit(client: TestClient, clock: Clock) -> None:
    # 4.900 € + 300 € → 3,00 € de comissió (criteri 4 de la US-29).
    _pm03(client)

    assert _quote(client, "EUR", "USD", 30000).json() == {
        "amount": 30000,
        "commission": 300,
        "charge": 30300,
        "received": 32884,
        "premium": _premium(0, 20000),
    }


def test_pm05_the_exchange_over_the_limit_charges_the_quoted_commission(client: TestClient, clock: Clock) -> None:
    _pm03(client)

    response = _exchange(client, "EUR", "USD", 30000)

    assert response.status_code == 201
    assert response.json()["commission"] == 300
    assert response.json()["premium"] == _premium(0, 20000)
    assert _main_balance(client) == 479700


def test_pm06_after_the_limit_the_commission_is_the_normal_one(client: TestClient, clock: Clock) -> None:
    _pm05(client)

    body = _quote(client, "EUR", "USD", 10000).json()

    assert body["commission"] == 150
    assert body["premium"] == _premium(0, 10000)


def test_pm07_the_limit_starts_again_on_day_1_at_midnight_in_madrid(client: TestClient, clock: Clock) -> None:
    _pm05(client)

    clock.now = datetime(2026, 11, 30, 23, 59, 59, tzinfo=MADRID_TZ)
    still_november = _quote(client, "EUR", "USD", 10000).json()
    clock.now = datetime(2026, 12, 1, 0, 0, 0, tzinfo=MADRID_TZ)
    december = _quote(client, "EUR", "USD", 10000).json()

    assert (still_november["commission"], still_november["premium"]["remainingThisMonth"]) == (150, 0)
    assert (december["commission"], december["premium"]) == (0, _premium(490000, 0))


def test_pm07_the_month_follows_madrid_not_utc(client: TestClient, clock: Clock) -> None:
    # A les 00:30 de l'1 de desembre a Madrid encara és el 30 de novembre en UTC.
    _pm05(client)
    clock.now = datetime(2026, 12, 1, 0, 30, 0, tzinfo=MADRID_TZ)

    assert _quote(client, "EUR", "USD", 10000).json()["commission"] == 0


def test_the_po_example_says_how_much_is_left(client: TestClient, clock: Clock) -> None:
    # PR #381: ha canviat 4.000 € aquest mes i ara en canvia 300 € → «Et queden 700,00 €».
    _create_usd(client)
    assert _exchange(client, "EUR", "USD", 400000).status_code == 201

    body = _quote(client, "EUR", "USD", 30000).json()

    assert (body["commission"], body["premium"]) == (0, _premium(70000, 0))


def test_pm08_the_standard_client_does_not_change(client: TestClient, clock: Clock) -> None:
    # Criteri 7 de la US-29: sempre la comissió normal i `premium: null`.
    _create_usd(client, DEMO)

    quote = _quote(client, "EUR", "USD", 10000, DEMO).json()
    response = _exchange(client, "EUR", "USD", 10000, DEMO)

    assert quote == {"amount": 10000, "commission": 150, "charge": 10150, "received": 10961, "premium": None}
    assert response.json()["commission"] == 150
    assert response.json()["premium"] is None


@pytest.mark.memory_only
def test_pm08_the_standard_exchange_writes_no_premium_usage(client: TestClient, clock: Clock) -> None:
    # Q4: el límit mensual només es desa per al client premium; l'estàndard no en
    # pot treure cap profit, així que no se li escriu cap fila.
    _create_usd(client, DEMO)
    seed = client.app.state.seed

    assert _exchange(client, "EUR", "USD", 10000, DEMO).status_code == 201

    assert seed.premium_usage == []


def test_pm12_from_dollars_the_commission_is_on_the_dollars_over_the_limit(client: TestClient, clock: Clock) -> None:
    # L'import en euros és 18246; en passa 8246; la base en dòlars és 9039 i la comissió, 136.
    _pm03(client)

    response = _exchange(client, "USD", "EUR", 20000)

    assert response.status_code == 201
    body = response.json()
    assert (body["commission"], body["received"]) == (136, 18246)
    assert body["premium"] == _premium(0, 8246)
    assert body["from"]["balance"] == 537104 - 20136
    assert body["to"]["balance"] == 510000 + 18246


def test_a_quote_and_then_a_change_of_month_apply_what_is_due_without_error(client: TestClient, clock: Clock) -> None:
    # §21.8: el POST torna a calcular. Aquí el resum deia 150 i, ja al desembre, és 0.
    _pm05(client)
    assert _quote(client, "EUR", "USD", 10000).json()["commission"] == 150

    clock.now = datetime(2026, 12, 1, 9, 0, 0, tzinfo=MADRID_TZ)
    response = _exchange(client, "EUR", "USD", 10000)

    assert response.status_code == 201
    assert response.json()["commission"] == 0


# --- Els pagaments des dels euros (§21.3, T42.1 · PM-09 i PM-10) -------------------------------


@pytest.mark.memory_only
def test_pm09_a_payment_from_the_euros_within_the_limit_pays_no_commission_and_consumes_the_limit(
    client: TestClient, clock: Clock
) -> None:
    _create_usd(client)

    quote = _transfer_quote(client).json()

    assert quote == {
        "currency": "USD",
        "amount": 15000,
        "rateBps": 9123,
        "eurAmount": 13685,
        "source": "main",
        "subaccountBalance": 0,
        "commission": 0,
        "charge": 13685,
        "premium": _premium(486315, 0),
    }

    response = _pay_from_euros(client, expected_charge=13685)

    assert response.status_code == 201
    assert response.json()["balance"] == 986315
    assert response.json()["movement"]["commission"] == 0
    assert response.json()["movement"]["fx"] == {"currency": "USD", "amount": 15000, "rateBps": 9123}

    # El límit del mes ja compta el pagament: el segon resum encara no cobra
    # (13685 ≤ 486315), però ja no en queden 486315 sinó 472630.
    second = _transfer_quote(client).json()

    assert second["commission"] == 0
    assert second["premium"] == _premium(472630, 0)
    # US-29 criteri 2: el pagament des dels euros ha escrit la fila d'ús (§21.7).
    seed = client.app.state.seed
    assert PremiumUsageRepository(seed).total_since(PREMIUM_USER_ID, month_start(T0)) == 13685


def test_pm10_a_payment_from_the_subaccount_does_not_touch_the_premium_limit(
    client: TestClient, clock: Clock
) -> None:
    _create_usd(client)
    exchange = _exchange(client, "EUR", "USD", 10000)

    assert exchange.status_code == 201
    assert exchange.json()["commission"] == 0
    # El canvi de 100 € ha gastat 100 € del límit: el resum d'un altre canvi de
    # 100 € ja mostra el que queda després de tornar-lo a gastar.
    assert _quote(client, "EUR", "USD", 10000).json()["premium"] == _premium(480000, 0)

    payment = client.post(
        "/api/transfers",
        json={"toUserId": "usr-05", "amount": 2000, "currency": "USD", "source": "subaccount", "concept": "De prova"},
        headers=PREMIUM,
    )

    assert payment.status_code == 201
    # El subcompte tenia 10961 $ del canvi; ara, 8961 $.
    assert payment.json()["from"] == {"id": "sub-01", "currency": "USD", "balance": 8961, "isMain": False, "rateBps": 9123}

    # El pagament des del subcompte no ha tocat el límit (§21.7).
    quote = _quote(client, "EUR", "USD", 10000).json()

    assert (quote["commission"], quote["premium"]) == (0, _premium(480000, 0))


@pytest.mark.memory_only
def test_pm11_a_charge_that_changed_is_quote_changed_with_the_new_premium_quote(
    client: TestClient, clock: Clock
) -> None:
    _create_usd(client)

    # La quote que la pantalla confirma: feta ABANS de PM-03, amb `sub-01` buit
    # i el límit intacte, el càrrec és 13685 i surt dels euros.
    quote = _transfer_quote(client).json()

    assert quote == {
        "currency": "USD",
        "amount": 15000,
        "rateBps": 9123,
        "eurAmount": 13685,
        "source": "main",
        "subaccountBalance": 0,
        "commission": 0,
        "charge": 13685,
        "premium": _premium(486315, 0),
    }

    _pm03_exchange(client)
    # Ara el límit ja compta el canvi de PM-03: el pagament confirmat el passa en
    # 3685 i la comissió és l'1,5 % d'això, 55; el càrrec confirmat ja no val.
    seed = client.app.state.seed
    before = (seed.accounts[PREMIUM_USER_ID].balance, len(seed.movements), list(seed.premium_usage))

    response = _pay_from_euros(client, expected_charge=13685)

    assert response.status_code == 409
    assert response.json() == {
        "code": "QUOTE_CHANGED",
        "message": "El tipus de canvi ha canviat. Revisa l'import.",
        "details": {
            "quote": {
                "currency": "USD",
                "amount": 15000,
                "rateBps": 9123,
                "eurAmount": 13685,
                "source": "main",
                "subaccountBalance": 537104,
                "commission": 55,
                "charge": 13740,
                "premium": _premium(0, 3685),
            }
        },
    }
    # Asimetria intencionada (§21.3 pas 8 / PM-11, P149): el GET, que tria origen
    # ell sol, encara diu subcompte amb càrrec 13685; l'error, en canvi, re-cotitza
    # el pagament que el client ha CONFIRMAT des dels euros. El servidor mai no
    # canvia d'origen per compte seu.
    auto = _transfer_quote(client).json()
    assert (auto["source"], auto["charge"]) == ("subaccount", 13685)

    # Tot o res: l'error no ha mogut res (§21.3, pas 8).
    after = (seed.accounts[PREMIUM_USER_ID].balance, len(seed.movements), list(seed.premium_usage))
    assert after == before
    assert after[0] == 510000
    assert PremiumUsageRepository(seed).total_since(PREMIUM_USER_ID, month_start(T0)) == 490000


# --- La comissió als moviments dels canvis (§21.4, P154) -------------------------------------


def test_pm13_the_exchange_movements_carry_the_commission(client: TestClient, clock: Clock) -> None:
    _pm05(client)

    items = client.get("/api/movements", headers=PREMIUM).json()["items"]

    assert [(m["type"], m["amount"], m["commission"]) for m in items] == [
        (TYPE_EXPENSE, 30300, 300),
        (TYPE_EXPENSE, 490000, 0),
    ]
    assert client.get("/api/home", headers=PREMIUM).json()["lastMovements"][0]["commission"] == 300


def test_pm13_the_destination_has_no_commission(client: TestClient, clock: Clock) -> None:
    _pm03(client)
    assert _exchange(client, "USD", "EUR", 20000).status_code == 201

    [income, _] = client.get("/api/movements", headers=PREMIUM).json()["items"]
    history = client.get("/api/subaccounts/sub-01/movements", headers=PREMIUM).json()["items"]

    assert (income["type"], income["amount"], income["commission"]) == ("income", 18246, None)
    # L'origen és el subcompte: la comissió, en cèntims de dòlar, a la seva entrada.
    assert [(e["type"], e["amount"], e["commission"]) for e in history] == [
        ("expense", 20136, 136),
        ("income", 537104, None),
    ]


def test_pm13_the_exchange_movements_carry_fx(client: TestClient, clock: Clock) -> None:
    # §21.4: el costat en euros d'un canvi des dels euros porta `fx` amb la divisa
    # de l'altre compte i el que n'ha rebut.
    _pm05(client)

    items = client.get("/api/movements", headers=PREMIUM).json()["items"]

    assert [(m["type"], m["amount"], m["fx"], m["commission"]) for m in items] == [
        (TYPE_EXPENSE, 30300, {"currency": "USD", "amount": 32884, "rateBps": 9123}, 300),
        (TYPE_EXPENSE, 490000, {"currency": "USD", "amount": 537104, "rateBps": 9123}, 0),
    ]


def test_pm13_the_euro_income_of_a_dollar_exchange_carries_fx(client: TestClient, clock: Clock) -> None:
    # §21.4: el costat en euros que és el DESTÍ d'un canvi també porta `fx`, i la
    # comissió hi és `null` perquè es paga en la divisa de l'origen.
    _pm03(client)
    assert _exchange(client, "USD", "EUR", 20000).status_code == 201

    [income, _] = client.get("/api/movements", headers=PREMIUM).json()["items"]

    assert (income["type"], income["amount"], income["fx"], income["commission"]) == (
        "income",
        18246,
        {"currency": "USD", "amount": 20000, "rateBps": 9123},
        None,
    )


def test_the_standard_exchange_movement_also_shows_its_commission(client: TestClient) -> None:
    # CV-01: «Canvi EUR → USD», −101,50 €, amb 1,50 € de comissió dins.
    _create_usd(client, DEMO)
    _exchange(client, "EUR", "USD", 10000, DEMO)

    newest, older = client.get("/api/movements", headers=DEMO).json()["items"][:2]

    assert (newest["amount"], newest["commission"]) == (10150, 150)
    assert older["commission"] is None


# --- Errors del resum (§21.8 i §21.9) ----------------------------------------------------------


def test_pm14_the_quote_needs_a_session(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.main import create_app

    monkeypatch.setenv("ALLOW_X_USER_ID", "0")
    with TestClient(create_app()) as strict_client:
        response = _quote(strict_client, "EUR", "USD", 100, headers={})

    assert response.status_code == 401
    assert response.json() == {"code": "UNAUTHENTICATED", "message": "Cal iniciar sessió."}


@pytest.mark.parametrize(
    ("from_currency", "to_currency", "amount", "status", "code"),
    [
        ("EUR", "EUR", 10000, 422, "SAME_CURRENCY"),
        ("EUR", "BTC", 10000, 404, "SUBACCOUNT_NOT_FOUND"),
        ("EUR", "USD", 0, 422, "INVALID_AMOUNT"),
        ("USD", "EUR", 1, 422, "AMOUNT_TOO_SMALL"),
    ],
)
def test_pm15_the_quote_has_the_errors_of_the_exchange_up_to_step_5(
    client: TestClient, from_currency: str, to_currency: str, amount: int, status: int, code: str
) -> None:
    _create_usd(client, DEMO)

    response = _quote(client, from_currency, to_currency, amount, DEMO)

    assert response.status_code == status
    assert response.json()["code"] == code


@pytest.mark.parametrize(
    "params", [{"fromCurrency": "EUR", "toCurrency": "USD"}, {"amount": "10.5"}, {"amount": "abc"}]
)
def test_a_missing_or_bad_parameter_is_a_validation_error(client: TestClient, params: dict[str, str]) -> None:
    full = {"fromCurrency": "EUR", "toCurrency": "USD", "amount": "100"}
    query = params if "amount" not in params else {**full, **params}

    response = client.get("/api/exchanges/quote", params=query, headers=DEMO)

    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"


def test_the_quote_does_not_check_the_balance(client: TestClient) -> None:
    # §21.8: la pantalla ja el té; el POST sí que el comprova.
    _create_usd(client, DEMO)

    assert _quote(client, "EUR", "USD", 99999999, DEMO).status_code == 200
    assert _exchange(client, "EUR", "USD", 99999999, DEMO).json()["code"] == "INSUFFICIENT_BALANCE"


# --- Tot o res (§12.7): la cinquena escriptura del canvi ----------------------------------------


@pytest.mark.memory_only
def test_an_error_saving_the_euro_amount_changes_nothing(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    _create_usd(client)
    seed = client.app.state.seed
    before = (
        seed.accounts[PREMIUM_USER_ID].balance,
        [sub.balance for sub in seed.subaccounts],
        len(seed.movements),
        len(seed.subaccount_movements),
        list(seed.premium_usage),
    )

    def fail(*args: object, **kwargs: object) -> None:
        raise RuntimeError("escriptura fallida")

    monkeypatch.setattr(PremiumUsageRepository, "add", fail)
    response = _exchange(client, "EUR", "USD", 490000)

    assert response.status_code == 500
    assert response.json()["code"] == "INTERNAL_ERROR"
    after = (
        seed.accounts[PREMIUM_USER_ID].balance,
        [sub.balance for sub in seed.subaccounts],
        len(seed.movements),
        len(seed.subaccount_movements),
        list(seed.premium_usage),
    )
    assert after == before


# --- La regla de la comissió (§21.7, P157) -----------------------------------------------------


@pytest.mark.parametrize(
    ("amount", "code", "used", "expected"),
    [
        # E ≤ R: 0. L'exemple del PO: 4.000 € + 300 € → en queden 700 €.
        (30000, "EUR", 400000, (0, 70000, 0)),
        # Just fins al límit: encara és 0 i no en queda res.
        (10000, "EUR", 490000, (0, 0, 0)),
        # US-29, criteri 4: 4.900 € + 300 € → 3,00 €.
        (30000, "EUR", 490000, (300, 0, 20000)),
        # R = 0: la comissió normal.
        (10000, "EUR", 500000, (150, 0, 10000)),
        (10000, "EUR", 650000, (150, 0, 10000)),
        # La part que passa és petita: el mínim de l'origen (50 cèntims d'euro).
        (2000, "EUR", 499000, (50, 0, 1000)),
        # Des de dòlars (PM-12): base 9039 $ i 136 de comissió; mínim en dòlars, 55.
        (20000, "USD", 490000, (136, 0, 8246)),
        (1100, "USD", 499500, (55, 0, 504)),
    ],
)
def test_premium_quote(amount: int, code: str, used: int, expected: tuple[int, int, int]) -> None:
    quote = premium_quote(amount, code, used)

    assert (quote.commission, quote.remaining_this_month, quote.over_limit) == expected
    assert quote.monthly_limit == PREMIUM_MONTHLY_LIMIT == 500000


def test_the_premium_fee_is_calculated_by_the_shared_commission(monkeypatch: pytest.MonkeyPatch) -> None:
    # Q1: la regla viu una sola vegada, a `commission`; `premium_quote` només tria la
    # base (la part de l'operació que passa el límit).
    calls: list[tuple[int, str]] = []
    original = currency.commission

    def spy(amount: int, code: str) -> int:
        calls.append((amount, code))
        return original(amount, code)

    monkeypatch.setattr("app.models.currency.commission", spy)

    partial = premium_quote(30000, "EUR", 490000)  # en passa 200 €
    exhausted = premium_quote(10000, "EUR", 500000)  # no en queda res

    assert (partial.commission, exhausted.commission) == (300, 150)
    assert calls == [(20000, "EUR"), (10000, "EUR")]


def test_the_fee_of_premium_quote_is_decided_in_one_two_case_branch() -> None:
    # Q2: l'`elif remaining == 0` calculava exactament el que calcula el `else` (allà la
    # base és `amount`), així que la comissió té una sola decisió amb dos casos: lliure o no.
    tree = ast.parse(inspect.getsource(premium_quote))
    decisions = [node for node in ast.walk(tree) if isinstance(node, ast.If)]

    assert len(decisions) == 1
    assert not any(isinstance(node, ast.If) for branch in decisions[0].orelse for node in ast.walk(branch))


@pytest.mark.parametrize(
    ("is_premium", "amount", "used", "commission", "premium"),
    [
        # L'estàndard paga sempre la comissió normal i no té objecte premium (§21.7).
        (False, 10000, 0, 150, None),
        # El premium dins del límit: 0 i l'objecte mostra el que queda després.
        (True, 30000, 0, 0, (0, 500000, 470000, 0)),
        # Passa el límit en 20000: la comissió és l'1,5 % d'aquesta part.
        (True, 30000, 490000, 300, (300, 500000, 0, 20000)),
        # Sense límit: la comissió normal, però l'objecte premium el porta igual.
        (True, 10000, 500000, 150, (150, 500000, 0, 10000)),
    ],
)
def test_premium_commission_returns_the_fee_and_the_premium_object(
    is_premium: bool, amount: int, used: int, commission: int, premium: tuple[int, int, int, int] | None
) -> None:
    result = premium_commission(is_premium, amount, "EUR", used)

    if premium is None:
        assert result == (commission, None)
    else:
        assert result == (commission, PremiumQuote(*premium))


def test_euro_amount_is_the_amount_in_euros_or_converted() -> None:
    assert euro_amount(30000, "EUR") == 30000
    assert euro_amount(20000, "USD") == 18246


def test_euro_amount_delegates_to_to_euro_cents(monkeypatch: pytest.MonkeyPatch) -> None:
    # Q5: una sola conversió per al límit premium; no pot derivar-se de `to_euro_cents`.
    calls: list[tuple[int, str]] = []
    original = currency.to_euro_cents

    def spy(amount: int, code: str) -> int:
        calls.append((amount, code))
        return original(amount, code)

    monkeypatch.setattr("app.models.currency.to_euro_cents", spy)

    assert euro_amount(30000, "EUR") == 30000
    assert euro_amount(20000, "USD") == 18246
    # L'EUR també hi passa: la conversió és una, no un cas a part.
    assert calls == [(30000, "EUR"), (20000, "USD")]


@pytest.mark.parametrize(
    ("moment", "start"),
    [
        (datetime(2026, 11, 28, 10, 0, tzinfo=MADRID_TZ), datetime(2026, 11, 1, 0, 0, tzinfo=MADRID_TZ)),
        (datetime(2026, 12, 1, 0, 0, tzinfo=MADRID_TZ), datetime(2026, 12, 1, 0, 0, tzinfo=MADRID_TZ)),
        # Canvi d'hora: l'1 d'abril és a +02:00 i el 30 de març a +01:00.
        (datetime(2026, 4, 15, 12, 0, tzinfo=MADRID_TZ), datetime(2026, 4, 1, 0, 0, tzinfo=MADRID_TZ)),
        (datetime(2026, 3, 30, 12, 0, tzinfo=MADRID_TZ), datetime(2026, 3, 1, 0, 0, tzinfo=MADRID_TZ)),
    ],
)
def test_month_start_is_day_1_at_midnight_in_madrid(moment: datetime, start: datetime) -> None:
    assert month_start(moment) == start
    assert month_start(moment).utcoffset() == start.utcoffset()


# --- Models i repositori en memòria ----------------------------------------------------------


def test_users_are_standard_unless_said_otherwise() -> None:
    user = User(id=10, name="", identifier="ana@x.com", identifier_type="email", password_hash="h")

    assert (user.plan, user.is_premium) == (PLAN_STANDARD, False)
    with pytest.raises(ValueError):
        User(id=10, name="", identifier="ana@x.com", identifier_type="email", password_hash="h", plan="gold")


@pytest.mark.parametrize(("eur_amount", "date"), [(0, T0), (-100, T0), (100, datetime(2026, 11, 28, 10, 0))])
def test_premium_usage_needs_a_positive_amount_and_a_time_zone(eur_amount: int, date: datetime) -> None:
    with pytest.raises(ValueError):
        PremiumUsage(id="pusg-01", user_id=PREMIUM_USER_ID, eur_amount=eur_amount, date=date)


@pytest.mark.parametrize("commission", [-1, 10001, True, "150"])
def test_a_commission_is_none_or_between_0_and_the_amount(commission: object) -> None:
    common = {"concept": "Canvi EUR → USD", "date": T0, "type": TYPE_EXPENSE}
    with pytest.raises((TypeError, ValueError)):
        Movement(
            id="mov-99",
            account_id=1,
            amount=10000,
            icon="transfer",
            kind="other",
            seq=99,
            counterparty=None,
            status="completed",
            reference="EVT-000099",
            commission=commission,
            **common,
        )
    with pytest.raises((TypeError, ValueError)):
        SubaccountMovement(id="smov-99", subaccount_id="sub-01", amount=10000, seq=99, commission=commission, **common)


def test_the_repository_sums_the_month_of_each_user() -> None:
    seed = build_seed(now=T0)
    usage = PremiumUsageRepository(seed)

    first = usage.add(user_id=PREMIUM_USER_ID, eur_amount=490000, date=datetime(2026, 11, 2, 9, 0, tzinfo=MADRID_TZ))
    usage.add(user_id=PREMIUM_USER_ID, eur_amount=30000, date=datetime(2026, 10, 31, 23, 59, 59, tzinfo=MADRID_TZ))
    usage.add(user_id=DEMO_USER_ID, eur_amount=10000, date=T0)
    november = month_start(T0)

    assert [entry.id for entry in seed.premium_usage] == ["pusg-01", "pusg-02", "pusg-03"]
    assert usage.total_since(PREMIUM_USER_ID, november) == 490000
    assert usage.total_since(DEMO_USER_ID, november) == 10000
    assert usage.total_since(2, november) == 0

    usage.remove(first)
    assert usage.total_since(PREMIUM_USER_ID, november) == 0
