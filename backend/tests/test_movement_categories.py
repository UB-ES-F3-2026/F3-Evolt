"""Tests de T33.2: categoria dels moviments, canvi manual i filtre (docs/api.md §18.1 a §18.4).

Proves CT-01 a CT-22 i CF-01 a CF-10 de docs/proves-moviments.md, més el model.

Executar des de backend/:  python -m pytest tests/test_movement_categories.py
"""

from collections.abc import Iterator
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.data.seed import EMPTY_USER_ID, SeedData, build_seed
from app.main import create_app
from app.models import (
    CATEGORIES,
    KIND_EXCHANGE,
    KIND_OTHER,
    MADRID_TZ,
    MOVEMENT_STATUS_COMPLETED,
    TYPE_EXPENSE,
    TYPE_INCOME,
    Movement,
    MovementFilters,
    automatic_category,
)

# T0 de docs/proves-moviments.md: les dates del seed són relatives a aquest dia.
T0 = datetime(2026, 11, 3, 10, 0, 0, tzinfo=MADRID_TZ)
USER_2 = {"X-User-Id": str(EMPTY_USER_ID)}
EMPTY_PAGE = {"items": [], "nextOffset": None}
VALIDATION_BODY = {"code": "VALIDATION_ERROR", "message": "Les dades de la petició no són vàlides."}
NOT_FOUND_BODY = {"code": "MOVEMENT_NOT_FOUND", "message": "No s'ha trobat el moviment."}
NOT_ALLOWED_BODY = {"code": "CATEGORY_NOT_ALLOWED", "message": "Aquest moviment no té categoria."}

# La taula de les dades de partida de docs/proves-moviments.md (§18.2): les 23 despeses
# de l'usuari 1. Els 7 moviments que no hi són (els ingressos) tenen `category: null`.
SEED_CATEGORIES = {
    "mov-02": "shopping",
    "mov-04": "transport",
    "mov-05": "food",
    "mov-06": "shopping",
    "mov-08": "food",
    "mov-10": "home",
    "mov-11": "other",
    "mov-12": "transport",
    "mov-13": "shopping",
    "mov-14": "food",
    "mov-15": "shopping",
    "mov-18": "other",
    "mov-19": "food",
    "mov-20": "transport",
    "mov-21": "leisure",
    "mov-22": "food",
    "mov-23": "shopping",
    "mov-25": "leisure",
    "mov-26": "transport",
    "mov-27": "food",
    "mov-28": "shopping",
    "mov-29": "other",
    "mov-30": "food",
}
SEED_INCOMES = {"mov-01", "mov-03", "mov-07", "mov-09", "mov-16", "mov-17", "mov-24"}


def _listed(client: TestClient, headers: dict[str, str] | None = None, **params) -> dict:
    params.setdefault("limit", 50)
    return client.get("/api/movements", params=params, headers=headers).json()


def _ids(client: TestClient, **params) -> list[str]:
    return [item["id"] for item in _listed(client, **params)["items"]]


def _set_category(client: TestClient, movement_id: str, body: object, headers: dict[str, str] | None = None):
    return client.post(f"/api/movements/{movement_id}/category", json=body, headers=headers)


def _category(client: TestClient, movement_id: str) -> str | None:
    return client.get(f"/api/movements/{movement_id}").json()["category"]


# --- Camp `category` (§18.2) ------------------------------------------------------------


def test_ct01_every_seed_movement_has_the_category_of_the_table(client: TestClient) -> None:
    # CT-01
    items = _listed(client)["items"]

    assert len(items) == 30
    assert all("category" in item for item in items)
    assert {item["id"]: item["category"] for item in items if item["category"] is not None} == SEED_CATEGORIES
    assert {item["id"] for item in items if item["category"] is None} == SEED_INCOMES


def test_ct02_the_rent_keyword_beats_the_transfer_icon(client: TestClient) -> None:
    # CT-02: l'exemple de §18.2.
    body = client.get("/api/movements/mov-10").json()

    assert (body["concept"], body["icon"], body["category"]) == ("Lloguer", "transfer", "home")


def test_ct03_without_keyword_the_other_and_transfer_icons_give_other(client: TestClient) -> None:
    # CT-03
    assert (_category(client, "mov-11"), _category(client, "mov-29")) == ("other", "other")


def test_ct04_a_keyword_with_an_accent_is_found(client: TestClient) -> None:
    # CT-04: «Gimnàs»
    assert _category(client, "mov-21") == "leisure"


@pytest.mark.parametrize(
    ("concept", "expected"),
    [
        ("SOPAR AMB AMICS", "food"),
        ("Menu", "food"),
        ("Gasolina", "transport"),
        ("Factura del gas", "home"),
        ("Bitllet d'avió", "transport"),
        ("Regal", "other"),
    ],
)
def test_ct05_keywords_ignore_case_and_accents_and_the_apostrophe_splits_words(concept: str, expected: str) -> None:
    # CT-05: «Bitllet d'avió» té la paraula «bitllet» (P109).
    assert automatic_category(concept, "other") == expected


@pytest.mark.parametrize(
    "concept",
    ["Entrenament personal", "Material ordinari", "Llumins", "Autobús", "Restaurants del port"],
)
def test_ct21_a_keyword_only_counts_as_a_whole_word(concept: str) -> None:
    # CT-21: «tren», «dinar», «llum», «bus» i «restaurant» són dins d'una paraula més
    # llarga, i les paraules senceres no en troben cap (P109, decisió del PO del 29/11).
    assert automatic_category(concept, "other") == "other"


@pytest.mark.parametrize(
    ("icon", "expected"),
    [("food", "food"), ("transport", "transport"), ("shopping", "shopping"), ("transfer", "other")],
)
def test_ct06_without_keyword_the_icon_decides(icon: str, expected: str) -> None:
    # CT-06
    assert automatic_category("Regal", icon) == expected


def _movement(
    concept: str,
    *,
    type: str = TYPE_EXPENSE,
    icon: str = "other",
    kind: str = KIND_OTHER,
    manual: str | None = None,
) -> Movement:
    return Movement(
        id="mov-99",
        account_id=1,
        amount=1000,
        concept=concept,
        date=T0,
        type=type,
        icon=icon,
        kind=kind,
        seq=99,
        counterparty=None,
        status=MOVEMENT_STATUS_COMPLETED,
        reference="EVT-000099",
        manual_category=manual,
    )


def test_ct07_incomes_contributions_and_exchanges_have_no_category_even_with_a_keyword() -> None:
    # CT-07: un canvi de divises no és una despesa (P108).
    income = _movement("Sopar", type=TYPE_INCOME, icon="salary")
    contribution = _movement("Aportació a Sopar de Nadal", icon="savings")
    exchange = _movement("Canvi EUR → USD", icon="transfer", kind=KIND_EXCHANGE)

    assert (income.category, contribution.category, exchange.category) == (None, None, None)


def test_an_exchange_cannot_keep_a_manual_category() -> None:
    # El model no accepta una categoria triada a mà en un canvi (§18.12).
    with pytest.raises(ValueError):
        _movement("Canvi EUR → USD", icon="transfer", kind=KIND_EXCHANGE, manual="other")


def test_ct08_the_manual_category_beats_the_keyword() -> None:
    # CT-08
    assert _movement("Sopar", manual="leisure").category == "leisure"


def test_ct09_new_topups_and_contributions_have_no_category(client: TestClient) -> None:
    # CT-09
    topup = client.post("/api/topups", json={"amount": 1000}).json()["movement"]
    contribution = client.post("/api/pots/pot-01/contributions", json={"amount": 1000}).json()["movement"]

    assert (topup["category"], contribution["category"]) == (None, None)


def test_ct10_a_transfer_gets_its_category_from_the_concept(client: TestClient) -> None:
    # CT-10
    with_concept = client.post(
        "/api/transfers", json={"toUserId": "usr-02", "amount": 500, "concept": "Sopar de divendres"}
    ).json()["movement"]
    without_concept = client.post("/api/transfers", json={"toUserId": "usr-02", "amount": 500}).json()["movement"]

    assert (with_concept["category"], without_concept["concept"], without_concept["category"]) == (
        "food",
        "Transferència enviada",
        "other",
    )


def test_ct11_the_home_movements_carry_the_category(client: TestClient) -> None:
    # CT-11
    last_movements = client.get("/api/home").json()["lastMovements"]

    assert len(last_movements) == 5
    assert all("category" in item for item in last_movements)
    assert last_movements[0]["id"] == "mov-30"
    assert last_movements[0]["category"] == "food"


# --- POST /api/movements/{movementId}/category (§18.3) ----------------------------------


def test_ct12_changing_the_category_returns_the_whole_movement(client: TestClient) -> None:
    # CT-12
    before = client.get("/api/movements/mov-29").json()

    response = _set_category(client, "mov-29", {"category": "leisure"})

    assert response.status_code == 200
    assert response.json() == {**before, "category": "leisure"}


def test_ct13_the_new_category_is_saved(client: TestClient) -> None:
    # CT-13
    _set_category(client, "mov-29", {"category": "leisure"})

    listed = next(item for item in _listed(client)["items"] if item["id"] == "mov-29")
    assert (_category(client, "mov-29"), listed["category"]) == ("leisure", "leisure")


@pytest.mark.memory_only
def test_ct14_the_same_category_as_the_automatic_one_is_saved_as_manual(client: TestClient) -> None:
    # CT-14
    response = _set_category(client, "mov-30", {"category": "food"})

    saved = next(movement for movement in client.app.state.seed.movements if movement.id == "mov-30")
    assert response.status_code == 200
    assert response.json()["category"] == "food"
    assert saved.manual_category == "food"


def test_ct15_an_income_cannot_have_a_category(client: TestClient) -> None:
    # CT-15
    response = _set_category(client, "mov-01", {"category": "food"})

    assert response.status_code == 422
    assert response.json() == NOT_ALLOWED_BODY
    assert _category(client, "mov-01") is None


def test_ct16_a_pot_contribution_cannot_have_a_category(client: TestClient) -> None:
    # CT-16
    contribution = client.post("/api/pots/pot-01/contributions", json={"amount": 1000}).json()["movement"]

    response = _set_category(client, contribution["id"], {"category": "food"})

    assert response.status_code == 422
    assert response.json() == NOT_ALLOWED_BODY


def test_ct17_a_missing_movement_and_one_of_another_user_give_the_same_404(client: TestClient) -> None:
    # CT-17
    missing = _set_category(client, "mov-99", {"category": "food"})
    other_user = _set_category(client, "mov-29", {"category": "food"}, headers=USER_2)

    assert (missing.status_code, other_user.status_code) == (404, 404)
    assert missing.json() == other_user.json() == NOT_FOUND_BODY
    assert _category(client, "mov-29") == "other"


@pytest.mark.parametrize("body", [{"category": "fun"}, {"category": 3}, {}, {"category": None}, {"category": ""}])
def test_ct18_a_body_without_a_valid_category_is_a_validation_error(client: TestClient, body: object) -> None:
    # CT-18 (més `null` i el text buit)
    response = _set_category(client, "mov-29", body)

    assert response.status_code == 422
    assert response.json() == VALIDATION_BODY
    assert _category(client, "mov-29") == "other"


@pytest.mark.parametrize("movement_id", ["mov-99", "mov-01"])
def test_ct19_the_body_is_checked_before_the_movement_and_its_type(client: TestClient, movement_id: str) -> None:
    # CT-19
    response = _set_category(client, movement_id, {"category": "fun"})

    assert response.status_code == 422
    assert response.json() == VALIDATION_BODY


def test_ct20_the_dev_reset_clears_the_manual_categories(client: TestClient) -> None:
    # CT-20
    _set_category(client, "mov-29", {"category": "leisure"})

    client.post("/api/dev/reset")

    assert _category(client, "mov-29") == "other"


def test_ct22_an_exchange_from_euros_has_no_category(client: TestClient) -> None:
    # CT-22: el canvi de divises no és una despesa (P108, decisió del PO del 29/11).
    client.post("/api/subaccounts", json={"currency": "USD"})
    client.post("/api/exchanges", json={"fromCurrency": "EUR", "toCurrency": "USD", "amount": 10000})

    exchange = _listed(client, limit=1)["items"][0]
    response = _set_category(client, exchange["id"], {"category": "other"})

    assert (exchange["concept"], exchange["category"]) == ("Canvi EUR → USD", None)
    assert _ids(client, category="other") == ["mov-29", "mov-18", "mov-11"]
    assert (response.status_code, response.json()) == (422, NOT_ALLOWED_BODY)


def test_the_category_route_needs_a_session(monkeypatch: pytest.MonkeyPatch) -> None:
    # §18: rutes protegides (§8.2).
    monkeypatch.setenv("ALLOW_X_USER_ID", "false")

    with TestClient(create_app()) as strict:
        response = _set_category(strict, "mov-29", {"category": "leisure"})
        login = strict.post("/api/auth/login", json={"identifier": "demo@evolt.test", "password": "Evolt2026"})
        auth = {"Authorization": f"Bearer {login.json()['token']}"}
        filtered = strict.get("/api/movements", params={"category": "food"})
        with_token = _set_category(strict, "mov-29", {"category": "leisure"}, headers=auth)

    assert (response.status_code, filtered.status_code) == (401, 401)
    assert response.json() == {"code": "UNAUTHENTICATED", "message": "Cal iniciar sessió."}
    assert with_token.status_code == 200


# --- Filtre `category` (§18.4) ----------------------------------------------------------


@pytest.fixture
def seed_at_t0(client: TestClient) -> Iterator[SeedData]:
    """Seed amb el rellotge a T0, per als filtres amb dates. Els repositoris el llegeixen a cada petició."""
    fixed = build_seed(now=T0)
    client.app.state.seed = fixed
    yield fixed


def test_cf01_the_food_filter_keeps_the_order(client: TestClient) -> None:
    # CF-01
    body = _listed(client, category="food")
    food = ["mov-30", "mov-27", "mov-22", "mov-19", "mov-14", "mov-08", "mov-05"]

    assert [item["id"] for item in body["items"]] == food
    assert body["nextOffset"] is None


def test_cf02_the_home_filter(client: TestClient) -> None:
    # CF-02
    assert _ids(client, category="home") == ["mov-10"]


@pytest.mark.memory_only
def test_cf03_the_category_combines_with_the_dates(client: TestClient, seed_at_t0: SeedData) -> None:
    # CF-03: la petició de «Anàlisi» en tocar Menjar a octubre (US-34, criteri 5).
    ids = _ids(client, category="food", dateFrom="2026-10-01", dateTo="2026-10-31")

    assert ids == ["mov-27", "mov-22", "mov-19", "mov-14", "mov-08"]


def test_cf04_the_category_combines_with_the_text(client: TestClient) -> None:
    # CF-04
    assert _ids(client, category="shopping", q="super") == ["mov-28", "mov-23", "mov-13", "mov-06"]


def test_cf05_a_category_with_incomes_is_always_empty(client: TestClient) -> None:
    # CF-05
    response = client.get("/api/movements", params={"category": "food", "type": "income"})

    assert response.status_code == 200
    assert response.json() == EMPTY_PAGE


@pytest.mark.parametrize("value", ["fun", "", "FOOD"])
def test_cf06_an_unknown_or_empty_category_is_a_validation_error(client: TestClient, value: str) -> None:
    # CF-06 (més les majúscules: el valor és l'identificador exacte)
    response = client.get("/api/movements", params={"category": value})

    assert response.status_code == 422
    assert response.json() == VALIDATION_BODY


def test_cf07_the_filter_is_applied_before_paging(client: TestClient) -> None:
    # CF-07
    first = _listed(client, category="food", limit=3)
    second = _listed(client, category="food", limit=3, offset=first["nextOffset"])
    third = _listed(client, category="food", limit=3, offset=second["nextOffset"])

    assert ([item["id"] for item in first["items"]], first["nextOffset"]) == (["mov-30", "mov-27", "mov-22"], 3)
    assert ([item["id"] for item in second["items"]], second["nextOffset"]) == (["mov-19", "mov-14", "mov-08"], 6)
    assert ([item["id"] for item in third["items"]], third["nextOffset"]) == (["mov-05"], None)


def test_cf08_the_filter_uses_the_manual_category(client: TestClient) -> None:
    # CF-08
    _set_category(client, "mov-29", {"category": "leisure"})

    assert _ids(client, category="leisure") == ["mov-29", "mov-25", "mov-21"]
    assert _ids(client, category="other") == ["mov-18", "mov-11"]


def test_cf09_another_user_sees_only_their_own_movements(client: TestClient) -> None:
    # CF-09
    assert _listed(client, headers=USER_2, category="other") == EMPTY_PAGE


def test_cf10_the_home_has_no_filters(client: TestClient) -> None:
    # CF-10
    assert client.get("/api/home", params={"category": "food"}).json() == client.get("/api/home").json()


# --- Model ------------------------------------------------------------------------------


def test_the_categories_follow_the_order_of_the_story() -> None:
    # §18.1 (P107): l'ordre de la fila de filtres, de la llista i dels pressupostos.
    assert CATEGORIES == ("food", "transport", "shopping", "home", "leisure", "other")


@pytest.mark.parametrize("manual", ["fun", "Food"])
def test_a_manual_category_outside_the_list_is_rejected(manual: str) -> None:
    with pytest.raises(ValueError):
        _movement("Regal", manual=manual)


def test_only_a_movement_with_category_can_have_a_manual_one() -> None:
    # §18.1: un ingrés o una aportació no en tenen mai, tampoc triada a mà.
    with pytest.raises(ValueError):
        _movement("Nòmina", type=TYPE_INCOME, icon="salary", manual="food")
    with pytest.raises(ValueError):
        _movement("Aportació", icon="savings", manual="food")


def test_the_filter_skips_movements_without_category() -> None:
    filters = MovementFilters(category="food")

    assert filters.matches(_movement("Sopar"))
    assert not filters.matches(_movement("Sopar", type=TYPE_INCOME, icon="salary"))
    assert not filters.matches(_movement("Sopar", manual="leisure"))
