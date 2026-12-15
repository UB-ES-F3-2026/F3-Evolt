"""Tests de T34.1: despeses del mes per categoria (docs/api.md §18.5).

Proves AN-01 a AN-16 de docs/proves-moviments.md, més els mesos de Madrid (§18.12).

Executar des de backend/:  python -m pytest tests/test_analysis.py
"""

from collections import Counter
from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient

from app.data.seed import DEMO_IDENTIFIER, EMPTY_USER_ID, SEED_PASSWORD, SeedData, build_seed
from app.main import create_app
from app.models import MADRID_TZ
from app.services import (
    analysis_service,
    exchange_service,
    pot_service,
    topup_service,
    transfer_service,
)
from app.services.analysis_service import change_percent, ordered_categories, percent_of_total
from app.services.months import (
    is_available,
    month_days,
    month_of,
    months_before,
    oldest_month,
    previous_month,
)

# T0 de docs/proves-moviments.md: les dates del seed són relatives a aquest dia.
T0 = datetime(2026, 11, 3, 10, 0, 0, tzinfo=MADRID_TZ)
USER_2 = {"X-User-Id": str(EMPTY_USER_ID)}
VALIDATION_BODY = {"code": "VALIDATION_ERROR", "message": "Les dades de la petició no són vàlides."}

# Les despeses de novembre a T0 (AN-01), amb `mov-30`, que és pendent, a `food`.
NOVEMBER = {
    "month": "2026-11",
    "previousMonth": "2026-10",
    "isCurrentMonth": True,
    "isOldestMonth": False,
    "total": 7940,
    "changePercent": -93,
    "categories": [
        {"category": "shopping", "amount": 4590, "percentOfTotal": 58, "changePercent": -75},
        {"category": "food", "amount": 2350, "percentOfTotal": 30, "changePercent": -76},
        {"category": "other", "amount": 1000, "percentOfTotal": 13, "changePercent": -75},
    ],
}


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> datetime:
    """Rellotge a T0 a l'anàlisi i als serveis que creen moviments."""
    for service in (analysis_service, topup_service, pot_service, transfer_service, exchange_service):
        monkeypatch.setattr(service, "now_madrid", lambda: T0)
    return T0


@pytest.fixture
def seed(client: TestClient, clock: datetime) -> SeedData:
    """Seed construït a T0. Els repositoris el llegeixen a cada petició."""
    fixed = build_seed(now=T0)
    client.app.state.seed = fixed
    return fixed


def _analysis(client: TestClient, headers: dict[str, str] | None = None, **params) -> dict:
    response = client.get("/api/analysis", params=params, headers=headers)
    assert response.status_code == 200
    return response.json()


def _rows(body: dict) -> list[tuple]:
    return [
        (item["category"], item["amount"], item["percentOfTotal"], item["changePercent"]) for item in body["categories"]
    ]


# --- GET /api/analysis (§18.5) -----------------------------------------------------------


def test_an01_the_current_month_counts_the_pending_expense_too(client: TestClient, seed: SeedData) -> None:
    # AN-01 (US-34, criteris 1 a 3): `food` ja inclou `mov-30`, que és pendent.
    assert _analysis(client) == NOVEMBER


def test_an02_asking_for_the_current_month_is_the_same(client: TestClient, seed: SeedData) -> None:
    # AN-02
    assert _analysis(client, month="2026-11") == NOVEMBER


def test_an03_october_against_september(client: TestClient, seed: SeedData) -> None:
    # AN-03 (criteri 4): `null` a les categories que setembre no té; les dues fletxes actives.
    body = _analysis(client, month="2026-10")

    assert {key: body[key] for key in body if key != "categories"} == {
        "month": "2026-10",
        "previousMonth": "2026-09",
        "isCurrentMonth": False,
        "isOldestMonth": False,
        "total": 106470,
        "changePercent": 1307,
    }
    assert _rows(body) == [
        ("home", 65000, 61, None),
        ("shopping", 18435, 17, 361),
        ("food", 9830, 9, 628),
        ("leisure", 4940, 5, None),
        ("transport", 4290, 4, 93),
        ("other", 3975, 4, None),
    ]


def test_an04_without_expenses_the_month_before_the_change_is_null(client: TestClient, seed: SeedData) -> None:
    # AN-04 (criteri 7): agost no té despeses, «Sense despeses a agost».
    body = _analysis(client, month="2026-09")

    assert (body["total"], body["changePercent"]) == (7569, None)
    assert _rows(body) == [("shopping", 3999, 53, None), ("transport", 2220, 29, None), ("food", 1350, 18, None)]


def test_an05_the_fifth_month_before_is_the_oldest_and_has_no_expenses(client: TestClient, seed: SeedData) -> None:
    # AN-05 (criteris 2 i 6): «‹» desactivat i «Aquest mes encara no tens despeses.».
    assert _analysis(client, month="2026-06") == {
        "month": "2026-06",
        "previousMonth": "2026-05",
        "isCurrentMonth": False,
        "isOldestMonth": True,
        "total": 0,
        "changePercent": None,
        "categories": [],
    }


@pytest.mark.parametrize("month", ["2026-05", "2026-12"])
def test_an06_an_older_or_future_month_is_a_validation_error(client: TestClient, clock: datetime, month: str) -> None:
    # AN-06 (P114): més antic que el cinquè mes anterior, i futur.
    response = client.get("/api/analysis", params={"month": month})

    assert (response.status_code, response.json()) == (422, VALIDATION_BODY)


@pytest.mark.parametrize("month", ["2026-13", "2026-1", "11-2026", "", "2026-00", "2026-11-01"])
def test_an07_a_badly_formatted_month_is_a_validation_error(client: TestClient, clock: datetime, month: str) -> None:
    # AN-07 (P114): les quatre de la prova, més el mes 00 i un dia sencer.
    response = client.get("/api/analysis", params={"month": month})

    assert (response.status_code, response.json()) == (422, VALIDATION_BODY)


def test_an08_a_user_without_movements_has_an_empty_month(client: TestClient, seed: SeedData) -> None:
    # AN-08 (criteri 6)
    body = _analysis(client, headers=USER_2)

    assert (body["month"], body["total"], body["changePercent"], body["categories"]) == ("2026-11", 0, None, [])


def test_an09_a_category_chosen_by_hand_counts_in_the_new_one(client: TestClient, seed: SeedData) -> None:
    # AN-09 (US-34, casos especials): CT-12 passa `mov-29` a `leisure`.
    client.post("/api/movements/mov-29/category", json={"category": "leisure"})

    body = _analysis(client)

    assert body["total"] == 7940
    assert _rows(body) == [("shopping", 4590, 58, -75), ("food", 2350, 30, -76), ("leisure", 1000, 13, -80)]


def test_an10_a_transfer_sent_is_an_expense_of_the_month(client: TestClient, seed: SeedData) -> None:
    # AN-10: «Sopar» va a `food`.
    sent = client.post("/api/transfers", json={"toUserId": "usr-02", "amount": 500, "concept": "Sopar"})

    body = _analysis(client)

    assert sent.status_code == 201
    assert (body["total"], body["changePercent"]) == (8440, -92)
    assert _rows(body) == [("shopping", 4590, 54, -75), ("food", 2850, 34, -71), ("other", 1000, 12, -75)]


def test_an11_top_ups_and_pot_contributions_do_not_count(client: TestClient, seed: SeedData) -> None:
    # AN-11 (issue #341): els ingressos i les aportacions a guardioles no són despeses de l'anàlisi.
    topped_up = client.post("/api/topups", json={"amount": 1000})
    contributed = client.post("/api/pots/pot-01/contributions", json={"amount": 1000})

    assert (topped_up.status_code, contributed.status_code) == (201, 201)
    assert _analysis(client) == NOVEMBER


def test_an16_a_currency_exchange_does_not_count(client: TestClient, seed: SeedData) -> None:
    # AN-16 (P108): el canvi de 100,00 € a dòlars de CT-22 no és una despesa.
    client.post("/api/subaccounts", json={"currency": "USD"})
    exchanged = client.post("/api/exchanges", json={"fromCurrency": "EUR", "toCurrency": "USD", "amount": 10000})

    assert exchanged.status_code == 201
    assert _analysis(client) == NOVEMBER


def test_the_analysis_route_needs_a_session(monkeypatch: pytest.MonkeyPatch) -> None:
    # §18: rutes protegides (§8.2).
    monkeypatch.setenv("ALLOW_X_USER_ID", "false")

    with TestClient(create_app()) as strict:
        response = strict.get("/api/analysis")
        login = strict.post("/api/auth/login", json={"identifier": DEMO_IDENTIFIER, "password": SEED_PASSWORD})
        with_token = strict.get("/api/analysis", headers={"Authorization": f"Bearer {login.json()['token']}"})

    assert (response.status_code, response.json()) == (
        401,
        {"code": "UNAUTHENTICATED", "message": "Cal iniciar sessió."},
    )
    assert with_token.status_code == 200


# --- Funcions pures: percentatges i ordre (§18.5) ----------------------------------------


@pytest.mark.parametrize(
    ("current", "previous", "expected"),
    [(61240, 56700, 8), (10000, 10000, 0), (9750, 10000, -3), (10250, 10000, 3), (0, 5000, -100), (5000, 0, None)],
)
def test_an13_the_change_rounds_half_away_from_zero(current: int, previous: int, expected: int | None) -> None:
    # AN-13 (P113): −2,5 % → −3 %, com +2,5 % → +3 %; sense mes anterior, `None`.
    assert change_percent(current, previous) == expected


def test_an14_the_percent_of_the_total_of_the_story() -> None:
    # AN-14: Menjar 238,10 € de 612,40 €.
    assert percent_of_total(23810, 61240) == 39


def test_the_percent_of_the_total_rounds_half_up() -> None:
    # P113: 62,5 % → 63 %, no l'arrodoniment bancari de `round()`.
    assert (percent_of_total(625, 1000), percent_of_total(624, 1000)) == (63, 62)


def test_an15_a_tie_keeps_the_order_of_the_list() -> None:
    # AN-15 (P113): `food` i `transport` empaten; van en l'ordre de §18.1.
    assert ordered_categories(Counter({"transport": 1000, "food": 1000, "home": 2000})) == ["home", "food", "transport"]


# --- Funcions pures: mesos de Madrid (§18.12) --------------------------------------------


@pytest.mark.parametrize(
    ("moment", "expected"),
    [
        (datetime(2026, 10, 31, 23, 59, 59, tzinfo=MADRID_TZ), "2026-10"),
        (datetime(2026, 11, 1, 0, 0, 0, tzinfo=MADRID_TZ), "2026-11"),
        (datetime.fromisoformat("2027-03-31T23:30:00+02:00"), "2027-03"),
        # El mateix instant en UTC ja és novembre a Madrid.
        (datetime.fromisoformat("2026-10-31T23:30:00+00:00"), "2026-11"),
    ],
)
def test_an12_the_month_is_counted_in_madrid_time(moment: datetime, expected: str) -> None:
    # AN-12: també amb el canvi d'hora.
    assert month_of(moment) == expected


def test_the_month_before_crosses_the_year() -> None:
    assert (previous_month("2026-01"), months_before("2026-11", 5), months_before("2027-02", 14)) == (
        "2025-12",
        "2026-06",
        "2025-12",
    )


def test_the_days_of_a_month_include_the_last_day() -> None:
    assert month_days("2028-02") == (date(2028, 2, 1), date(2028, 2, 29))
    assert month_days("2026-12") == (date(2026, 12, 1), date(2026, 12, 31))


def test_only_the_current_month_and_the_five_before_are_available() -> None:
    # US-34, assumptes (P114): de juny a novembre a T0.
    assert oldest_month("2026-11") == "2026-06"
    assert [month for month in ("2026-05", "2026-06", "2026-11", "2026-12") if is_available(month, "2026-11")] == [
        "2026-06",
        "2026-11",
    ]
