"""Tests de T35.1: pressupostos per categoria i avisos del 80 % i del 100 % (docs/api.md §18.6 a §18.8).

Proves PR-01 a PR-26 de docs/proves-moviments.md. Les dels XP del mes complert (PR-27 a
PR-33, §18.9) arribaran amb els XP de la US-23.

Executar des de backend/:  python -m pytest tests/test_budgets.py
"""

import threading
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.data import seed as seed_module
from app.data.seed import DEMO_IDENTIFIER, DEMO_USER_ID, EMPTY_USER_ID, SeedData, build_seed
from app.main import create_app
from app.models import (
    BUDGET_LEVEL_EXCEEDED,
    BUDGET_LEVEL_NORMAL,
    BUDGET_LEVEL_WARNING,
    MADRID_TZ,
    MESSAGE_BUDGET_EXCEEDED,
    MESSAGE_BUDGET_WARNING,
    amount_in_month,
    budget_level,
    budget_percent,
)
from app.repositories import (
    AccountRepository,
    BudgetRepository,
    MovementRepository,
    OutboxRepository,
    SubaccountRepository,
    UserRepository,
)
from app.services import (
    analysis_service,
    budget_service,
    movement_service,
    pot_service,
    topup_service,
    transfer_service,
)
from app.services.budget_service import notice_for_expense, set_budget

# T0 de docs/proves-moviments.md: les dates del seed són relatives a aquest dia.
T0 = datetime(2026, 11, 3, 10, 0, 0, tzinfo=MADRID_TZ)
DECEMBER = datetime(2026, 12, 2, 10, 0, 0, tzinfo=MADRID_TZ)
USER_2 = {"X-User-Id": str(EMPTY_USER_ID)}
VALIDATION_ERROR = "VALIDATION_ERROR"

# El que s'ha gastat a novembre a T0 (PR-01): `mov-28` a Compres, `mov-29` (el Bizum) a
# Altres i `mov-30`, pendent, a Menjar.
SEED_SPENT = {"food": 2350, "transport": 0, "shopping": 4590, "home": 0, "leisure": 0, "other": 1000}


class Clock:
    """Rellotge que un test pot avançar (PR-12)."""

    def __init__(self) -> None:
        self.now = T0


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    """Rellotge a T0 als pressupostos, al seed i als serveis que creen o canvien despeses."""
    clock = Clock()
    for module in (
        budget_service,
        analysis_service,
        movement_service,
        transfer_service,
        topup_service,
        pot_service,
        seed_module,
    ):
        monkeypatch.setattr(module, "now_madrid", lambda: clock.now)
    return clock


@pytest.fixture
def seed(client: TestClient, clock: Clock) -> SeedData:
    """Seed construït a T0. Els repositoris el llegeixen a cada petició."""
    fixed = build_seed(now=T0)
    client.app.state.seed = fixed
    return fixed


def _budgets(client: TestClient, headers: dict[str, str] | None = None, **params) -> dict:
    response = client.get("/api/budgets", params=params, headers=headers)
    assert response.status_code == 200
    return response.json()


def _by_category(body: dict) -> dict[str, dict]:
    return {item["category"]: item for item in body["items"]}


def _set(client: TestClient, category: str, amount: object) -> dict:
    response = client.post(f"/api/budgets/{category}", json={"amount": amount})
    assert response.status_code == 200
    return response.json()


def _send(client: TestClient, amount: int, concept: str):
    return client.post("/api/transfers", json={"toUserId": "usr-02", "amount": amount, "concept": concept})


def _notices(client: TestClient) -> list[tuple[str, str]]:
    """Els avisos de pressupost de l'usuari 1, del més antic al més recent."""
    messages = client.get("/api/dev/outbox", params={"to": DEMO_IDENTIFIER}).json()["messages"]
    return [
        (message["type"], message["text"])
        for message in reversed(messages)
        if message["type"] in (MESSAGE_BUDGET_WARNING, MESSAGE_BUDGET_EXCEEDED)
    ]


# --- Funcions pures (§18.6 i §18.12) ------------------------------------------------


@pytest.mark.parametrize(
    ("spent", "amount", "percent", "level"),
    [
        (0, 3000, 0, BUDGET_LEVEL_NORMAL),
        (2350, 2938, 79, BUDGET_LEVEL_NORMAL),  # 79,99 %
        (2350, 2937, 80, BUDGET_LEVEL_WARNING),  # 80,01 %
        (2400, 3000, 80, BUDGET_LEVEL_WARNING),  # just el 80 %
        (2350, 2350, 100, BUDGET_LEVEL_WARNING),  # just el 100 % encara no és superat
        (2350, 2349, 100, BUDGET_LEVEL_EXCEEDED),  # 100,04 %
        (23810, 28000, 85, BUDGET_LEVEL_WARNING),  # l'exemple de la història
        (1000, 900, 111, BUDGET_LEVEL_EXCEEDED),
    ],
)
def test_percent_is_truncated_and_level_uses_exact_amounts(spent: int, amount: int, percent: int, level: str) -> None:
    # P117: el número i el color coincideixen sempre.
    assert (budget_percent(spent, amount), budget_level(spent, amount)) == (percent, level)


def test_amount_of_a_month_is_the_latest_entry_up_to_that_month() -> None:
    amounts = {"2026-11": 3000, "2027-01": None, "2027-02": 5000}
    assert amount_in_month(amounts, "2026-10") is None
    assert amount_in_month(amounts, "2026-11") == 3000
    assert amount_in_month(amounts, "2026-12") == 3000
    assert amount_in_month(amounts, "2027-01") is None
    assert amount_in_month(amounts, "2027-06") == 5000
    assert amount_in_month({}, "2026-11") is None


# --- GET i POST (§18.6 i §18.7) ------------------------------------------------------


def test_pr01_no_budgets_in_the_seed(client: TestClient, seed: SeedData) -> None:
    body = _budgets(client)

    assert (body["month"], body["editable"]) == ("2026-11", True)
    assert [item["category"] for item in body["items"]] == ["food", "transport", "shopping", "home", "leisure", "other"]
    assert {item["category"]: item["spent"] for item in body["items"]} == SEED_SPENT
    assert all(item["amount"] is None and item["percent"] is None and item["level"] is None for item in body["items"])


def test_pr02_set_a_budget(client: TestClient, seed: SeedData) -> None:
    assert _set(client, "food", 3000) == {
        "category": "food",
        "amount": 3000,
        "spent": 2350,
        "percent": 78,
        "level": "normal",
    }


@pytest.mark.parametrize(
    ("category", "amount", "percent", "level"),
    [("shopping", 5000, 91, "warning"), ("other", 900, 111, "exceeded")],
)
def test_pr03_pr04_setting_a_budget_sends_no_notice(
    client: TestClient, seed: SeedData, category: str, amount: int, percent: int, level: str
) -> None:
    body = _set(client, category, amount)

    assert (body["percent"], body["level"]) == (percent, level)
    assert _notices(client) == []


@pytest.mark.parametrize(
    ("amount", "percent", "level"),
    [(2350, 100, "warning"), (2349, 100, "exceeded"), (2938, 79, "normal"), (2937, 80, "warning")],
)
def test_pr05_limits_of_the_levels(client: TestClient, seed: SeedData, amount: int, percent: int, level: str) -> None:
    body = _set(client, "food", amount)
    assert (body["percent"], body["level"]) == (percent, level)


def test_the_example_of_the_contract(client: TestClient, seed: SeedData) -> None:
    # §18.6: 30,00 € a Menjar, 50,00 € a Compres i 9,00 € a Altres.
    for category, amount in (("food", 3000), ("shopping", 5000), ("other", 900)):
        _set(client, category, amount)

    assert _budgets(client)["items"] == [
        {"category": "food", "amount": 3000, "spent": 2350, "percent": 78, "level": "normal"},
        {"category": "transport", "amount": None, "spent": 0, "percent": None, "level": None},
        {"category": "shopping", "amount": 5000, "spent": 4590, "percent": 91, "level": "warning"},
        {"category": "home", "amount": None, "spent": 0, "percent": None, "level": None},
        {"category": "leisure", "amount": None, "spent": 0, "percent": None, "level": None},
        {"category": "other", "amount": 900, "spent": 1000, "percent": 111, "level": "exceeded"},
    ]


def test_pr06_a_new_amount_replaces_the_old_one(client: TestClient, seed: SeedData) -> None:
    _set(client, "food", 3000)
    _set(client, "food", 4000)

    assert _by_category(_budgets(client))["food"]["amount"] == 4000


def test_pr07_remove_a_budget_twice(client: TestClient, seed: SeedData) -> None:
    _set(client, "food", 3000)

    for _ in range(2):
        response = client.post("/api/budgets/food/delete")
        assert (response.status_code, response.json()) == (200, {"status": "ok"})
    assert _by_category(_budgets(client))["food"]["amount"] is None


def test_removing_a_budget_that_never_existed_writes_nothing(client: TestClient, seed: SeedData) -> None:
    assert client.post("/api/budgets/home/delete").status_code == 200
    assert seed.budgets == {}


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/api/budgets/fun", {"amount": 1000}),
        ("/api/budgets/food", {}),
        ("/api/budgets/food", {"amount": "1000"}),
        ("/api/budgets/food", {"amount": 10.5}),
        ("/api/budgets/food", {"amount": True}),
        ("/api/budgets/food", {"amount": None}),
        ("/api/budgets/fun/delete", None),
        # PR-10: la categoria es comprova abans que l'import.
        ("/api/budgets/fun", {"amount": 0}),
    ],
)
def test_pr08_pr10_bad_format_is_a_validation_error(
    client: TestClient, seed: SeedData, path: str, body: dict | None
) -> None:
    response = client.post(path, json=body)

    assert (response.status_code, response.json()["code"]) == (422, VALIDATION_ERROR)
    assert seed.budgets == {}


@pytest.mark.parametrize("amount", [0, -100])
def test_pr09_amount_must_be_positive(client: TestClient, seed: SeedData, amount: int) -> None:
    response = client.post("/api/budgets/food", json={"amount": amount})

    assert response.status_code == 422
    assert response.json() == {"code": "INVALID_AMOUNT", "message": "L'import ha de ser més gran que 0."}
    assert _by_category(_budgets(client))["food"]["amount"] is None


def test_an_error_keeps_the_previous_budget(client: TestClient, seed: SeedData) -> None:
    # US-35, criteri 9: si hi ha un error, el pressupost queda com estava.
    _set(client, "food", 3000)
    assert client.post("/api/budgets/food", json={"amount": 0}).status_code == 422
    assert client.post("/api/budgets/food", json={"amount": "5000"}).status_code == 422

    assert _by_category(_budgets(client))["food"]["amount"] == 3000


def test_pr11_a_budget_does_not_apply_to_earlier_months(client: TestClient, seed: SeedData) -> None:
    _set(client, "food", 3000)

    body = _budgets(client, month="2026-10")

    assert (body["month"], body["editable"]) == ("2026-10", False)
    assert all(item["amount"] is None for item in body["items"])
    assert {item["category"]: item["spent"] for item in body["items"]} == {
        "food": 9830,
        "transport": 4290,
        "shopping": 18435,
        "home": 65000,
        "leisure": 4940,
        "other": 3975,
    }


def test_pr12_changing_or_removing_keeps_earlier_months(client: TestClient, seed: SeedData, clock: Clock) -> None:
    _set(client, "food", 3000)
    clock.now = DECEMBER

    december = _budgets(client)
    assert (december["month"], _by_category(december)["food"]["amount"]) == ("2026-12", 3000)

    _set(client, "food", 5000)
    assert _by_category(_budgets(client))["food"]["amount"] == 5000
    november = _budgets(client, month="2026-11")
    assert (november["editable"], _by_category(november)["food"]["amount"]) == (False, 3000)

    assert client.post("/api/budgets/food/delete").status_code == 200
    assert _by_category(_budgets(client))["food"]["amount"] is None
    assert _by_category(_budgets(client, month="2026-11"))["food"]["amount"] == 3000


@pytest.mark.parametrize("month", ["2026-05", "2026-12", "2026-13", "2026-1", "", "novembre"])
def test_pr13_month_out_of_range_or_badly_formed(client: TestClient, seed: SeedData, month: str) -> None:
    response = client.get("/api/budgets", params={"month": month})
    assert (response.status_code, response.json()["code"]) == (422, VALIDATION_ERROR)


def test_the_oldest_month_can_be_read(client: TestClient, seed: SeedData) -> None:
    assert _budgets(client, month="2026-06")["month"] == "2026-06"


def test_pr14_each_user_sees_only_their_budgets(client: TestClient, seed: SeedData) -> None:
    _set(client, "food", 3000)

    items = _budgets(client, headers=USER_2)["items"]

    assert all(item["amount"] is None and item["spent"] == 0 for item in items)


def test_budgets_need_a_session(monkeypatch: pytest.MonkeyPatch) -> None:
    # Com al desplegament des de la T03.5: sense sessió, 401.
    monkeypatch.setenv("ALLOW_X_USER_ID", "0")
    with TestClient(create_app()) as strict:
        for response in (
            strict.get("/api/budgets"),
            strict.post("/api/budgets/food", json={"amount": 3000}),
            strict.post("/api/budgets/food/delete"),
        ):
            assert response.status_code == 401


# --- Avisos (§18.8) ------------------------------------------------------------------

WARNING_FOOD = "Has gastat el 80 % del pressupost de Menjar: 24,50 € de 30,00 €."


def test_pr15_warning_at_80_percent(client: TestClient, seed: SeedData) -> None:
    _set(client, "food", 3000)

    assert _send(client, 100, "Sopar").status_code == 201

    assert _by_category(_budgets(client))["food"]["spent"] == 2450
    assert _notices(client) == [(MESSAGE_BUDGET_WARNING, WARNING_FOOD)]
    [message] = [m for m in seed.outbox if m.type == MESSAGE_BUDGET_WARNING]
    assert (message.to, message.channel, message.date) == (DEMO_IDENTIFIER, "email", T0)
    assert (message.code, message.link) == (None, None)


def test_pr16_the_warning_is_sent_once(client: TestClient, seed: SeedData) -> None:
    _set(client, "food", 3000)
    _send(client, 100, "Sopar")

    assert _send(client, 100, "Dinar").status_code == 201

    assert _notices(client) == [(MESSAGE_BUDGET_WARNING, WARNING_FOOD)]


def test_pr17_exceeded_is_sent_once(client: TestClient, seed: SeedData) -> None:
    _set(client, "food", 3000)
    _send(client, 100, "Sopar")
    _send(client, 100, "Dinar")

    _send(client, 500, "Sopar")
    _send(client, 100, "Sopar")

    assert _notices(client) == [
        (MESSAGE_BUDGET_WARNING, WARNING_FOOD),
        (MESSAGE_BUDGET_EXCEEDED, "Has superat el pressupost de Menjar: 30,50 € de 30,00 €."),
    ]


def test_a_payment_from_a_subaccount_is_not_a_categorised_expense(client: TestClient, seed: SeedData) -> None:
    # Només les despeses del compte principal tenen categoria (§18.11). Pagar en dòlars
    # des del subcompte (US-28) no compta per al pressupost i no envia cap avís, encara
    # que el concepte sigui «Sopar». Tampoc el canvi d'euros a dòlars d'abans (P108).
    _set(client, "food", 2400)  # 2350 gastats: just per sota del 100 %
    assert client.post("/api/subaccounts", json={"currency": "USD"}).status_code == 201
    assert client.post("/api/exchanges", json={"fromCurrency": "EUR", "toCurrency": "USD", "amount": 10000}).status_code == 201

    body = {"toUserId": "usr-02", "amount": 2000, "concept": "Sopar", "currency": "USD", "source": "subaccount"}
    assert client.post("/api/transfers", json=body).status_code == 201

    assert _by_category(_budgets(client))["food"]["spent"] == 2350
    assert _notices(client) == []


def test_with_budgets_off_the_notice_is_not_stored_and_does_not_come_later(client: TestClient, seed: SeedData) -> None:
    # US-38 (§22.7): «Pressupostos» desactivat. La despesa es fa i l'avís es dona per enviat,
    # però no arriba a la bústia; en tornar-lo a activar, no arriba el que es va perdre.
    assert client.post("/api/profile/notifications", json={"budgets": False}).status_code == 200
    _set(client, "food", 3000)

    assert _send(client, 100, "Sopar").status_code == 201
    assert _notices(client) == []
    assert seed.budget_notices[(DEMO_USER_ID, "2026-11", "food")] == frozenset({MESSAGE_BUDGET_WARNING})

    assert client.post("/api/profile/notifications", json={"budgets": True}).status_code == 200
    assert _send(client, 100, "Dinar").status_code == 201
    assert _notices(client) == []


def test_pr18_category_change_past_both_limits_sends_only_exceeded(client: TestClient, seed: SeedData) -> None:
    _set(client, "leisure", 900)

    response = client.post("/api/movements/mov-29/category", json={"category": "leisure"})

    assert (response.status_code, response.json()["category"]) == (200, "leisure")
    assert _notices(client) == [(MESSAGE_BUDGET_EXCEEDED, "Has superat el pressupost d'Oci: 10,00 € de 9,00 €.")]
    # Després, una despesa d'Oci no envia el `budget_warning`: ja es dona per enviat.
    _send(client, 100, "Cinema")
    assert len(_notices(client)) == 1


def test_choosing_the_same_category_again_adds_nothing(client: TestClient, seed: SeedData) -> None:
    # `mov-29` ja és d'Altres: triar-la a mà no hi afegeix cap despesa (§18.8).
    _set(client, "other", 900)

    assert client.post("/api/movements/mov-29/category", json={"category": "other"}).status_code == 200

    assert _notices(client) == []


def test_pr19_notices_are_once_per_month_even_if_the_budget_changes(client: TestClient, seed: SeedData) -> None:
    _set(client, "food", 3000)
    _send(client, 100, "Sopar")

    client.post("/api/budgets/food/delete")
    _set(client, "food", 3000)
    _send(client, 10, "Sopar")

    assert _notices(client) == [(MESSAGE_BUDGET_WARNING, WARNING_FOOD)]


def test_pr20_warning_comes_with_the_next_expense(client: TestClient, seed: SeedData) -> None:
    _set(client, "shopping", 5000)  # ja és al 91 %: posar-lo no envia res

    _send(client, 100, "Supermercat")

    assert _notices(client) == [
        (MESSAGE_BUDGET_WARNING, "Has gastat el 80 % del pressupost de Compres: 46,90 € de 50,00 €.")
    ]


def test_pr21_earlier_months_send_no_notice(client: TestClient, seed: SeedData) -> None:
    _set(client, "leisure", 100)

    response = client.post("/api/movements/mov-11/category", json={"category": "leisure"})

    assert response.status_code == 200
    assert _notices(client) == []


def test_pr22_no_notice_without_a_budget(client: TestClient, seed: SeedData) -> None:
    _send(client, 100, "Taxi")

    assert _notices(client) == []
    assert seed.budget_notices == {}


def test_pr23_income_and_contributions_send_no_notice(client: TestClient, seed: SeedData) -> None:
    _set(client, "other", 900)

    assert client.post("/api/topups", json={"amount": 1000}).status_code == 201
    assert client.post("/api/pots/pot-01/contributions", json={"amount": 1000}).status_code == 201

    assert _notices(client) == []


def test_pr24_a_failed_expense_leaves_no_notice(client: TestClient, seed: SeedData) -> None:
    _set(client, "food", 3000)

    response = _send(client, 100001, "Sopar")

    assert (response.status_code, response.json()["code"]) == (422, "TRANSFER_LIMIT_EXCEEDED")
    assert _notices(client) == []
    assert seed.budget_notices == {}


def test_pr25_two_expenses_at_once_send_one_warning(client: TestClient, seed: SeedData) -> None:
    _set(client, "food", 3000)
    barrier = threading.Barrier(2)
    codes: list[int] = []

    def attempt() -> None:
        barrier.wait()
        codes.append(_send(client, 100, "Sopar").status_code)

    threads = [threading.Thread(target=attempt) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert codes == [201, 201]
    assert _by_category(_budgets(client))["food"]["spent"] == 2550
    assert [notice_type for notice_type, _ in _notices(client)] == [MESSAGE_BUDGET_WARNING]


def test_pr26_reset_removes_budgets_and_notices(client: TestClient, seed: SeedData) -> None:
    _set(client, "food", 3000)
    _send(client, 100, "Sopar")

    assert client.post("/api/dev/reset").status_code == 200

    assert all(item["amount"] is None for item in _budgets(client)["items"])
    _set(client, "food", 3000)
    _send(client, 100, "Sopar")
    assert _notices(client) == [(MESSAGE_BUDGET_WARNING, WARNING_FOOD)]


def test_a_notice_that_fails_undoes_the_transfer(
    client: TestClient, seed: SeedData, monkeypatch: pytest.MonkeyPatch
) -> None:
    # §18.8: l'avís es desa a la mateixa operació que la despesa. Si falla, no queda res.
    _set(client, "food", 3000)
    balance, movements, outbox = seed.accounts[DEMO_USER_ID].balance, len(seed.movements), len(seed.outbox)

    def broken(*args, **kwargs) -> None:
        raise RuntimeError("Firestore no respon")

    monkeypatch.setattr(BudgetRepository, "set_notices_sent", broken)
    failing = TestClient(client.app, raise_server_exceptions=False)
    response = failing.post("/api/transfers", json={"toUserId": "usr-02", "amount": 100, "concept": "Sopar"})

    assert response.status_code == 500
    assert (seed.accounts[DEMO_USER_ID].balance, len(seed.movements), len(seed.outbox)) == (
        balance,
        movements,
        outbox,
    )
    assert seed.budget_notices == {}


def test_a_notice_that_fails_undoes_the_category_change(
    client: TestClient, seed: SeedData, monkeypatch: pytest.MonkeyPatch
) -> None:
    _set(client, "leisure", 900)

    def broken(*args, **kwargs) -> None:
        raise RuntimeError("Firestore no respon")

    monkeypatch.setattr(BudgetRepository, "set_notices_sent", broken)
    failing = TestClient(client.app, raise_server_exceptions=False)
    response = failing.post("/api/movements/mov-29/category", json={"category": "leisure"})

    assert response.status_code == 500
    movement = next(m for m in seed.movements if m.id == "mov-29")
    assert (movement.manual_category, movement.category) == (None, "other")
    assert _notices(client) == []


# --- Servei (sense HTTP) ----------------------------------------------------------------


def test_notice_for_expense_only_reads() -> None:
    # Amb Firestore, les lectures d'una transacció van abans de les escriptures: decidir
    # l'avís no pot escriure res.
    seed = build_seed(now=T0)
    accounts, budgets, movements = AccountRepository(seed), BudgetRepository(seed), MovementRepository(seed)
    set_budget(DEMO_USER_ID, "food", 3000, accounts, movements, budgets, now=T0)
    account_id = accounts.get_by_user(DEMO_USER_ID).id
    outbox_before = list(seed.outbox)

    notice = notice_for_expense(DEMO_USER_ID, account_id, "food", 100, T0, T0, movements, budgets)

    assert notice is not None
    assert (notice.type, notice.spent, notice.amount, notice.sent) == (
        MESSAGE_BUDGET_WARNING,
        2450,
        3000,
        frozenset({MESSAGE_BUDGET_WARNING}),
    )
    assert seed.budget_notices == {}
    assert seed.outbox == outbox_before


def test_transfer_service_sends_the_notice() -> None:
    seed = build_seed(now=T0)
    budgets = BudgetRepository(seed)
    accounts, movements = AccountRepository(seed), MovementRepository(seed)
    set_budget(DEMO_USER_ID, "food", 3000, accounts, movements, budgets, now=T0)

    transfer_service.send_money(
        DEMO_USER_ID,
        "usr-02",
        100,
        "Sopar",
        UserRepository(seed),
        accounts,
        movements,
        OutboxRepository(seed),
        SubaccountRepository(seed),
        budgets,
        now=T0,
    )

    assert [message.text for message in seed.outbox if message.type == MESSAGE_BUDGET_WARNING] == [WARNING_FOOD]
    assert seed.budget_notices == {(DEMO_USER_ID, "2026-11", "food"): frozenset({MESSAGE_BUDGET_WARNING})}
