"""Tests de la T41.1: pausar, reprendre, editar i eliminar l'aportació automàtica (docs/api.md
§19.4, §19.5 i §19.9).

Proves GA-01 a GA-17 de docs/proves-estalvi.md. Com a les de la T21.2, el seed es construeix a
T1 i les proves mouen el rellotge per fer (o no) les aportacions.

Executar des de backend/:  python -m pytest tests/test_auto_contribution_manage.py
"""

from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.data.seed import DEMO_IDENTIFIER, SEED_PASSWORD, SeedData, build_seed
from app.main import create_app
from app.models import AUTO_ACTIVE, FREQUENCY_MONTHLY, MADRID_TZ, AutoContribution
from app.services import auto_contribution_service, pot_service, topup_service

# T1 de docs/proves-estalvi.md: un dimecres.
T1 = datetime(2026, 11, 25, 10, 0, 0, tzinfo=MADRID_TZ)
EMPTY = {"X-User-Id": "2"}
MONTHLY_DAY_1 = {"amount": 2500, "frequency": "monthly", "day": 1}
SCHEDULED = {
    "potId": "pot-01",
    "amount": 2500,
    "frequency": "monthly",
    "day": 1,
    "status": "active",
    "pausedReason": None,
    "nextDate": "2026-12-01T00:00:00+01:00",
}
POT_NOT_FOUND = {"code": "POT_NOT_FOUND", "message": "No s'ha trobat la guardiola."}
NOT_FOUND = {"code": "AUTO_CONTRIBUTION_NOT_FOUND", "message": "Aquesta guardiola no té cap aportació automàtica."}
VALIDATION_ERROR = {"code": "VALIDATION_ERROR", "message": "Les dades de la petició no són vàlides."}
AUTO_ENTRY = "Aportació automàtica"


class Clock:
    """El rellotge de les proves: comença a T1 i es mou amb `at`."""

    def __init__(self) -> None:
        self.now = T1

    def at(self, iso: str) -> None:
        self.now = datetime.fromisoformat(iso)


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    clock = Clock()
    for service in (auto_contribution_service, pot_service, topup_service):
        monkeypatch.setattr(service, "now_madrid", lambda: clock.now)
    return clock


@pytest.fixture
def seed(client: TestClient, clock: Clock) -> SeedData:
    """Seed a T1. Els repositoris el llegeixen a cada petició."""
    fixed = build_seed(now=T1)
    client.app.state.seed = fixed
    return fixed


def _url(pot_id: str, action: str = "") -> str:
    return f"/api/pots/{pot_id}/auto-contribution" + (f"/{action}" if action else "")


def _schedule(client: TestClient, body: dict, pot_id: str = "pot-01"):
    return client.post(_url(pot_id), json=body)


def _do(client: TestClient, action: str, pot_id: str = "pot-01", body: dict | None = None, headers=None):
    """Pausar, reprendre, editar o eliminar. Editar porta cos; les altres tres, cap."""
    return client.post(_url(pot_id, action), json=body, headers=headers)


def _auto(client: TestClient, pot_id: str = "pot-01") -> dict | None:
    response = client.get(_url(pot_id))
    assert response.status_code == 200, response.json()
    return response.json()["autoContribution"]


def _home(client: TestClient) -> dict:
    return client.get("/api/home").json()


def _pots(client: TestClient) -> dict[str, dict]:
    return {pot["id"]: pot for pot in client.get("/api/pots").json()["items"]}


def _auto_entries(client: TestClient, pot_id: str = "pot-01") -> list[dict]:
    items = client.get(f"/api/pots/{pot_id}/movements").json()["items"]
    return [entry for entry in items if entry["concept"] == AUTO_ENTRY]


def _state(seed: SeedData) -> tuple:
    """Tot el que pot canviar una aportació automàtica: si no canvia, no s'ha fet res."""
    return (
        list(seed.auto_contributions),
        [(account.id, account.balance) for account in seed.accounts.values()],
        [(pot.id, pot.balance) for pot in seed.pots],
        len(seed.movements),
        len(seed.pot_movements),
    )


def _paused_for_goal(client: TestClient, clock: Clock) -> None:
    """AU-19: cada dijous 15,00 € a Regal d'aniversari, que arriba a l'objectiu (8000) el 3/12."""
    _schedule(client, {"amount": 1500, "frequency": "weekly", "day": 4}, "pot-03")
    clock.at("2026-12-17T10:00:00+01:00")
    assert _pots(client)["pot-03"]["balance"] == 8000
    assert (_auto(client, "pot-03")["status"], _auto(client, "pot-03")["pausedReason"]) == ("paused", "goal_achieved")


# --- Pausar i reprendre (§19.4) ----------------------------------------------------------


def test_ga01_pausing_it(client: TestClient, seed: SeedData) -> None:
    # GA-01 (criteri 2)
    _schedule(client, MONTHLY_DAY_1)

    response = _do(client, "pause")

    assert (response.status_code, response.json()) == (
        200,
        {**SCHEDULED, "status": "paused", "pausedReason": "user", "nextDate": None},
    )
    assert _auto(client) == response.json()


def test_ga02_nothing_is_done_while_paused(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # GA-02 (criteri 2): ni la de l'1/12 ni la de l'1/1.
    _schedule(client, MONTHLY_DAY_1)
    _do(client, "pause")
    clock.at("2027-01-15T10:00:00+01:00")

    home = _home(client)

    assert (home["balance"], home["totalSaved"]) == (379521, 30000)
    assert _auto_entries(client) == []


def test_ga03_resuming_it_does_not_recover_the_paused_days(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # GA-03 (criteri 2): la propera és el primer dia 1 a partir de demà.
    _schedule(client, MONTHLY_DAY_1)
    _do(client, "pause")
    clock.at("2027-01-15T10:00:00+01:00")
    _home(client)

    response = _do(client, "resume")

    assert (response.status_code, response.json()) == (200, {**SCHEDULED, "nextDate": "2027-02-01T00:00:00+01:00"})
    assert _auto_entries(client) == []
    assert _home(client)["balance"] == 379521


def test_ga04_pausing_does_the_pending_one_first(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # GA-04: pausar no salta l'aportació d'un dia que ja ha passat.
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2026-12-01T10:00:00+01:00")

    response = _do(client, "pause")

    assert (response.status_code, response.json()["status"], response.json()["nextDate"]) == (200, "paused", None)
    assert _pots(client)["pot-01"]["balance"] == 17500
    assert [entry["date"] for entry in _auto_entries(client)] == ["2026-12-01T00:00:00+01:00"]


def test_ga05_pausing_a_paused_one_changes_nothing(client: TestClient, seed: SeedData) -> None:
    # GA-05
    _schedule(client, MONTHLY_DAY_1)
    paused = _do(client, "pause").json()

    response = _do(client, "pause")

    assert (response.status_code, response.json()) == (200, paused)


def test_pausing_one_paused_for_the_goal_keeps_the_reason(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # §19.4: pausar una pausada per objectiu tampoc no canvia res.
    _paused_for_goal(client, clock)

    response = _do(client, "pause", "pot-03")

    assert (response.status_code, response.json()["pausedReason"]) == (200, "goal_achieved")


def test_ga06_resuming_an_active_one_changes_nothing(client: TestClient, seed: SeedData) -> None:
    # GA-06: ni tan sols la `nextDate`.
    _schedule(client, MONTHLY_DAY_1)

    response = _do(client, "resume")

    assert (response.status_code, response.json()) == (200, SCHEDULED)


def test_ga07_resuming_one_paused_for_the_goal(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # GA-07 (criteri 3): la guardiola ja era a l'objectiu, així que no es torna a pausar.
    _paused_for_goal(client, clock)

    response = _do(client, "resume", "pot-03")
    clock.at("2026-12-24T10:00:00+01:00")
    pot = _pots(client)["pot-03"]

    assert (response.status_code, response.json()["status"], response.json()["pausedReason"]) == (200, "active", None)
    assert response.json()["nextDate"] == "2026-12-24T00:00:00+01:00"
    assert pot["balance"] == 9500
    assert {key: _auto(client, "pot-03")[key] for key in ("status", "nextDate")} == {
        "status": "active",
        "nextDate": "2026-12-31T00:00:00+01:00",
    }


# --- Editar (§19.5) ----------------------------------------------------------------------


def test_ga08_editing_the_amount_recalculates_the_next_date(client: TestClient, seed: SeedData) -> None:
    # GA-08 (criteri 4): cap aportació ni cap canvi de saldo.
    _schedule(client, MONTHLY_DAY_1)
    before = (_home(client), _pots(client))

    response = _do(client, "edit", body={"amount": 4000, "frequency": "monthly", "day": 1})

    assert (response.status_code, response.json()) == (200, {**SCHEDULED, "amount": 4000})
    assert (_home(client), _pots(client)) == before
    assert _auto(client) == response.json()


def test_ga09_editing_the_frequency(client: TestClient, seed: SeedData) -> None:
    # GA-09: cada dijous, i demà és dijous.
    _schedule(client, MONTHLY_DAY_1)

    response = _do(client, "edit", body={"amount": 2500, "frequency": "weekly", "day": 4})

    assert (response.status_code, response.json()) == (
        200,
        {**SCHEDULED, "frequency": "weekly", "day": 4, "nextDate": "2026-11-26T00:00:00+01:00"},
    )


def test_ga10_editing_a_paused_one_does_not_resume_it(client: TestClient, seed: SeedData) -> None:
    # GA-10
    _schedule(client, MONTHLY_DAY_1)
    _do(client, "pause")

    response = _do(client, "edit", body={"amount": 4000, "frequency": "monthly", "day": 15})

    assert (response.status_code, response.json()) == (
        200,
        {**SCHEDULED, "amount": 4000, "day": 15, "status": "paused", "pausedReason": "user", "nextDate": None},
    )


def test_editing_one_paused_for_the_goal_keeps_the_reason(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # §19.5: continua pausada amb el mateix `pausedReason`.
    _paused_for_goal(client, clock)

    response = _do(client, "edit", "pot-03", {"amount": 500, "frequency": "weekly", "day": 4})

    assert {key: response.json()[key] for key in ("amount", "status", "pausedReason", "nextDate")} == {
        "amount": 500,
        "status": "paused",
        "pausedReason": "goal_achieved",
        "nextDate": None,
    }


@pytest.mark.parametrize(
    ("body", "status", "expected"),
    [
        ({"amount": 0, "frequency": "monthly", "day": 1}, 422, "INVALID_AMOUNT"),
        ({"amount": -100, "frequency": "monthly", "day": 1}, 422, "INVALID_AMOUNT"),
        ({"amount": 2500, "frequency": "monthly", "day": 29}, 422, "VALIDATION_ERROR"),
        ({"amount": 2500, "frequency": "weekly", "day": 8}, 422, "VALIDATION_ERROR"),
        ({"amount": 2500, "frequency": "daily", "day": 1}, 422, "VALIDATION_ERROR"),
        ({"amount": "2500", "frequency": "monthly", "day": 1}, 422, "VALIDATION_ERROR"),
        ({"frequency": "monthly", "day": 1}, 422, "VALIDATION_ERROR"),
    ],
)
def test_ga11_an_invalid_edit_changes_nothing(
    client: TestClient, seed: SeedData, body: dict, status: int, expected: str
) -> None:
    # GA-11 (criteri 6)
    _schedule(client, MONTHLY_DAY_1)

    response = _do(client, "edit", body=body)

    assert (response.status_code, response.json()["code"]) == (status, expected)
    assert _auto(client) == SCHEDULED


def test_editing_checks_the_pot_then_the_amount_then_the_auto_contribution(client: TestClient, seed: SeedData) -> None:
    # §19.5: els passos 1 a 3 de §19.3, i després AUTO_CONTRIBUTION_NOT_FOUND.
    zero = {"amount": 0, "frequency": "monthly", "day": 1}

    assert _do(client, "edit", "pot-99", zero).json() == POT_NOT_FOUND
    assert _do(client, "edit", body=zero).json()["code"] == "INVALID_AMOUNT"
    assert _do(client, "edit", body=MONTHLY_DAY_1).json() == NOT_FOUND


# --- Eliminar (§19.5) --------------------------------------------------------------------


def test_ga12_deleting_keeps_the_done_contributions(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # GA-12 (criteri 5): el moviment, l'entrada de l'historial i els saldos es queden.
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2026-12-01T00:00:00+01:00")
    done = _home(client)

    response = _do(client, "delete")
    home = _home(client)

    assert (response.status_code, response.json()) == (200, {"status": "ok"})
    assert _auto(client) is None
    assert (home["balance"], _pots(client)["pot-01"]["balance"]) == (377021, 17500)
    assert home["lastMovements"] == done["lastMovements"]
    assert home["lastMovements"][0]["concept"] == "Aportació automàtica a Vacances"
    assert [entry["date"] for entry in _auto_entries(client)] == ["2026-12-01T00:00:00+01:00"]


def test_ga13_no_contribution_after_deleting_it(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # GA-13
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2026-12-01T00:00:00+01:00")
    _do(client, "delete")
    clock.at("2027-01-15T10:00:00+01:00")

    assert _home(client)["balance"] == 377021
    assert len(_auto_entries(client)) == 1


def test_ga14_a_new_one_can_be_scheduled_after_deleting_it(client: TestClient, seed: SeedData) -> None:
    # GA-14
    _schedule(client, MONTHLY_DAY_1)
    _do(client, "delete")

    response = _schedule(client, {"amount": 1000, "frequency": "weekly", "day": 1})

    assert (response.status_code, response.json()["amount"]) == (201, 1000)


# --- Errors (§19.9) ----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("action", "body"), [("pause", None), ("resume", None), ("edit", MONTHLY_DAY_1), ("delete", None)]
)
def test_ga15_a_pot_without_auto_contribution(client: TestClient, seed: SeedData, action: str, body) -> None:
    # GA-15
    response = _do(client, action, body=body)

    assert (response.status_code, response.json()) == (404, NOT_FOUND)


@pytest.mark.parametrize(
    ("action", "body"), [("pause", None), ("resume", None), ("edit", MONTHLY_DAY_1), ("delete", None)]
)
def test_ga16_an_unknown_pot_or_another_user_pot(client: TestClient, seed: SeedData, action: str, body) -> None:
    # GA-16: el mateix cos per a les dues; l'aportació de l'usuari 1 no canvia.
    _schedule(client, MONTHLY_DAY_1)

    unknown = _do(client, action, "pot-99", body)
    another = _do(client, action, "pot-01", body, headers=EMPTY)

    assert (unknown.status_code, unknown.json()) == (404, POT_NOT_FOUND)
    assert (another.status_code, another.json()) == (404, POT_NOT_FOUND)
    assert _auto(client) == SCHEDULED


@pytest.mark.memory_only
@pytest.mark.parametrize(
    ("action", "body"), [("pause", None), ("edit", {**MONTHLY_DAY_1, "amount": 4000}), ("delete", None)]
)
def test_ga17_a_simulated_error_changes_nothing(monkeypatch: pytest.MonkeyPatch, action: str, body) -> None:
    # GA-17 (criteri 6): la simulació de T08.2 falla abans d'arribar a la ruta.
    monkeypatch.setenv("SIMULATE_ERROR_RATE", "100")
    with TestClient(create_app()) as failing:
        seed = failing.app.state.seed
        seed.auto_contributions.append(
            AutoContribution(
                pot_id="pot-01",
                user_id=1,
                amount=2500,
                frequency=FREQUENCY_MONTHLY,
                day=1,
                status=AUTO_ACTIVE,
                paused_reason=None,
                next_date=datetime(2026, 12, 1, tzinfo=MADRID_TZ),
            )
        )
        before = _state(seed)

        response = _do(failing, action, body=body)

        assert (response.status_code, response.json()["code"]) == (500, "INTERNAL_ERROR")
        assert _state(seed) == before


@pytest.mark.parametrize("action", ["pause", "resume", "edit", "delete"])
def test_the_routes_need_a_session(monkeypatch: pytest.MonkeyPatch, action: str) -> None:
    # §19: rutes protegides (§8.2).
    monkeypatch.setenv("ALLOW_X_USER_ID", "false")

    with TestClient(create_app()) as strict:
        response = _do(strict, action, body=MONTHLY_DAY_1 if action == "edit" else None)
        token = strict.post("/api/auth/login", json={"identifier": DEMO_IDENTIFIER, "password": SEED_PASSWORD}).json()[
            "token"
        ]
        with_token = _do(strict, action, headers={"Authorization": f"Bearer {token}"})

    assert (response.status_code, response.json()["code"]) == (401, "UNAUTHENTICATED")
    assert (with_token.status_code, with_token.json()["code"]) == (
        (422, "VALIDATION_ERROR") if action == "edit" else (404, "AUTO_CONTRIBUTION_NOT_FOUND")
    )
