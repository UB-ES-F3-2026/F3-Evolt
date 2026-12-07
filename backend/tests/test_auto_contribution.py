"""Tests de la T21.2: programar l'aportació automàtica i fer les pendents (docs/api.md §19.1
a §19.3 i §19.6 a §19.8).

Proves AU-01 a AU-29 de docs/proves-estalvi.md, més el model, i XP-23 de
docs/proves-gamificacio.md (els XP de les aportacions automàtiques, US-23). Les proves programen amb el
rellotge a T1 i el mouen endavant per fer les aportacions. El seed es construeix a T1,
perquè els moviments del seed quedin abans de les aportacions automàtiques.

Executar des de backend/:  python -m pytest tests/test_auto_contribution.py
"""

import threading
import time
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.data.seed import DEMO_IDENTIFIER, EMPTY_IDENTIFIER, SEED_PASSWORD, SeedData, build_seed
from app.main import create_app
from app.models import (
    AUTO_ACTIVE,
    FREQUENCY_MONTHLY,
    FREQUENCY_WEEKLY,
    MADRID_TZ,
    AutoContribution,
    XpEntry,
)
from app.repositories import (
    AccountRepository,
    AutoContributionRepository,
    MovementRepository,
    OutboxRepository,
    PotRepository,
    UserRepository,
    XpRepository,
)
from app.repositories.atomic import MemoryAtomic
from app.services import auto_contribution_service, pot_service, topup_service
from app.services.auto_contribution_service import run_pending
from app.services.auto_schedule import first_date, next_period

# T1 de docs/proves-estalvi.md: un dimecres.
T1 = datetime(2026, 11, 25, 10, 0, 0, tzinfo=MADRID_TZ)
EMPTY = {"X-User-Id": "2"}
MONTHLY_DAY_1 = {"amount": 2500, "frequency": "monthly", "day": 1}
POT_NOT_FOUND = {"code": "POT_NOT_FOUND", "message": "No s'ha trobat la guardiola."}
VALIDATION_ERROR = {"code": "VALIDATION_ERROR", "message": "Les dades de la petició no són vàlides."}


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


def _schedule(client: TestClient, body: dict, pot_id: str = "pot-01", headers: dict | None = None):
    return client.post(f"/api/pots/{pot_id}/auto-contribution", json=body, headers=headers)


def _auto(client: TestClient, pot_id: str = "pot-01", headers: dict | None = None) -> dict | None:
    response = client.get(f"/api/pots/{pot_id}/auto-contribution", headers=headers)
    assert response.status_code == 200, response.json()
    return response.json()["autoContribution"]


def _home(client: TestClient, headers: dict | None = None) -> dict:
    return client.get("/api/home", headers=headers).json()


def _pots(client: TestClient, headers: dict | None = None) -> dict[str, dict]:
    return {pot["id"]: pot for pot in client.get("/api/pots", headers=headers).json()["items"]}


def _history(client: TestClient, pot_id: str, headers: dict | None = None) -> list[dict]:
    return client.get(f"/api/pots/{pot_id}/movements", headers=headers).json()["items"]


def _outbox(client: TestClient, to: str, type: str) -> list[dict]:
    return [m for m in client.get("/api/dev/outbox", params={"to": to}).json()["messages"] if m["type"] == type]


def _new_pot(client: TestClient, name: str, headers: dict | None = None, target: int | None = None) -> str:
    response = client.post("/api/pots", json={"name": name, "target": target}, headers=headers)
    assert response.status_code == 201
    return response.json()["pot"]["id"]


# --- Consultar i programar (§19.2 i §19.3) ----------------------------------------------


def test_au01_a_pot_without_auto_contribution(client: TestClient, seed: SeedData) -> None:
    # AU-01 (criteri 1): la targeta diu «Encara no n'has programat cap.».
    assert _auto(client) is None


def test_au02_scheduling_returns_it_active_and_moves_no_money(client: TestClient, seed: SeedData) -> None:
    # AU-02 (criteris 2 i 4)
    before = (_home(client), _pots(client))

    response = _schedule(client, MONTHLY_DAY_1)

    assert (response.status_code, response.json()) == (
        201,
        {
            "potId": "pot-01",
            "amount": 2500,
            "frequency": "monthly",
            "day": 1,
            "status": "active",
            "pausedReason": None,
            "nextDate": "2026-12-01T00:00:00+01:00",
        },
    )
    assert (_home(client), _pots(client)) == before


def test_au03_reading_it_again(client: TestClient, seed: SeedData) -> None:
    # AU-03
    created = _schedule(client, MONTHLY_DAY_1).json()

    assert _auto(client) == created


@pytest.mark.parametrize(
    ("frequency", "day", "expected"),
    [
        ("monthly", 25, "2026-12-25T00:00:00+01:00"),
        ("monthly", 26, "2026-11-26T00:00:00+01:00"),
        ("monthly", 1, "2026-12-01T00:00:00+01:00"),
        ("weekly", 3, "2026-12-02T00:00:00+01:00"),
        ("weekly", 4, "2026-11-26T00:00:00+01:00"),
    ],
)
def test_au04_the_first_date_is_from_tomorrow(
    client: TestClient, seed: SeedData, frequency: str, day: int, expected: str
) -> None:
    # AU-04 (criteri 4): mai avui, encara que avui sigui el dia programat.
    pot_id = _new_pot(client, "Nova")

    response = _schedule(client, {"amount": 1000, "frequency": frequency, "day": day}, pot_id)

    assert response.json()["nextDate"] == expected


def test_au05_the_balance_is_not_checked_when_scheduling(client: TestClient, seed: SeedData) -> None:
    # AU-05 (criteri 3)
    assert _schedule(client, {**MONTHLY_DAY_1, "amount": 1000000}).status_code == 201


@pytest.mark.parametrize("amount", [0, -100])
def test_au06_a_non_positive_amount(client: TestClient, seed: SeedData, amount: int) -> None:
    # AU-06 (criteri 2)
    response = _schedule(client, {**MONTHLY_DAY_1, "amount": amount})

    assert (response.status_code, response.json()) == (
        422,
        {"code": "INVALID_AMOUNT", "message": "L'import ha de ser més gran que 0."},
    )
    assert _auto(client) is None


@pytest.mark.parametrize(
    "body",
    [
        {"amount": "2500", "frequency": "monthly", "day": 1},
        {"amount": 25.0, "frequency": "monthly", "day": 1},
        {"frequency": "monthly", "day": 1},
        {"amount": 2500, "frequency": "daily", "day": 1},
        {"amount": 2500, "day": 1},
        {"amount": 2500, "frequency": "monthly", "day": "1"},
        {"amount": 2500, "frequency": "monthly"},
    ],
)
def test_au07_a_badly_formed_body(client: TestClient, seed: SeedData, body: dict) -> None:
    # AU-07 (P5)
    response = _schedule(client, body)

    assert (response.status_code, response.json()) == (422, VALIDATION_ERROR)


@pytest.mark.parametrize(
    ("frequency", "day"), [("monthly", 0), ("monthly", 29), ("monthly", 31), ("weekly", 0), ("weekly", 8)]
)
def test_au08_a_day_out_of_range(client: TestClient, seed: SeedData, frequency: str, day: int) -> None:
    # AU-08: els dies 29, 30 i 31 no hi són.
    response = _schedule(client, {"amount": 1000, "frequency": frequency, "day": day})

    assert (response.status_code, response.json()) == (422, VALIDATION_ERROR)


def test_au08_the_last_days_of_each_frequency(client: TestClient, seed: SeedData) -> None:
    # AU-08: el 28 cada mes i el diumenge (7) cada setmana sí que es poden programar.
    monthly = _schedule(client, {"amount": 1000, "frequency": "monthly", "day": 28}, _new_pot(client, "Una"))
    weekly = _schedule(client, {"amount": 1000, "frequency": "weekly", "day": 7}, _new_pot(client, "Dues"))

    assert (monthly.status_code, weekly.status_code) == (201, 201)


def test_au09_an_unknown_pot_or_another_user_pot(client: TestClient, seed: SeedData) -> None:
    # AU-09: el mateix cos en tots els casos.
    responses = [
        _schedule(client, MONTHLY_DAY_1, "pot-99"),
        _schedule(client, MONTHLY_DAY_1, headers=EMPTY),
        client.get("/api/pots/pot-01/auto-contribution", headers=EMPTY),
    ]

    assert [(r.status_code, r.json()) for r in responses] == [(404, POT_NOT_FOUND)] * 3


def test_au10_the_pot_is_checked_before_the_amount(client: TestClient, seed: SeedData) -> None:
    # AU-10 (§19.3, ordre de les validacions)
    response = _schedule(client, {**MONTHLY_DAY_1, "amount": 0}, "pot-99")

    assert (response.status_code, response.json()) == (404, POT_NOT_FOUND)


def test_au11_only_one_per_pot(client: TestClient, seed: SeedData) -> None:
    # AU-11 (criteri 3)
    created = _schedule(client, MONTHLY_DAY_1).json()

    response = _schedule(client, {"amount": 900, "frequency": "weekly", "day": 2})

    assert (response.status_code, response.json()) == (
        409,
        {"code": "AUTO_CONTRIBUTION_EXISTS", "message": "Aquesta guardiola ja té una aportació automàtica."},
    )
    assert _auto(client) == created


# --- Fer les pendents (§19.6) ------------------------------------------------------------


def test_au12_nothing_is_done_before_the_day(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # AU-12
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2026-11-30T23:59:59+01:00")

    assert _home(client)["balance"] == 379521
    assert _auto(client)["nextDate"] == "2026-12-01T00:00:00+01:00"


def test_au13_the_contribution_is_done_at_the_next_request(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # AU-13 (criteri 5): a les 00:00 del dia programat.
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2026-12-01T00:00:00+01:00")

    home = _home(client)

    assert (home["balance"], home["totalSaved"]) == (377021, 32500)
    latest = home["lastMovements"][0]
    assert {key: latest[key] for key in ("amount", "concept", "date", "type", "icon", "counterparty", "status")} == {
        "amount": 2500,
        "concept": "Aportació automàtica a Vacances",
        "date": "2026-12-01T00:00:00+01:00",
        "type": "expense",
        "icon": "savings",
        "counterparty": None,
        "status": "completed",
    }
    assert _auto(client)["nextDate"] == "2027-01-01T00:00:00+01:00"


def test_au14_the_pot_history_and_progress(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # AU-14 (criteri 7): compta com una aportació normal per al progrés.
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2026-12-01T00:00:00+01:00")

    entry = _history(client, "pot-01")[0]
    pot = _pots(client)["pot-01"]

    assert {key: entry[key] for key in ("amount", "concept", "date", "type")} == {
        "amount": 2500,
        "concept": "Aportació automàtica",
        "date": "2026-12-01T00:00:00+01:00",
        "type": "income",
    }
    assert (pot["balance"], pot["percentage"]) == (17500, 18)


def test_au15_several_pending_ones_oldest_first(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # AU-15: l'1/12, l'1/1 i l'1/2, totes a les 00:00.
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2027-02-03T09:00:00+01:00")

    pot = _pots(client)["pot-01"]
    history = _history(client, "pot-01")

    assert (pot["balance"], _home(client)["balance"]) == (22500, 372021)
    assert [entry["date"] for entry in history[:3]] == [
        "2027-02-01T00:00:00+01:00",
        "2027-01-01T00:00:00+01:00",
        "2026-12-01T00:00:00+01:00",
    ]
    assert _auto(client)["nextDate"] == "2027-03-01T00:00:00+01:00"


def test_au16_done_ones_are_not_done_again(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # AU-16
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2027-02-03T09:00:00+01:00")
    first = _pots(client)

    assert _pots(client) == first


def test_au17_without_balance_it_is_skipped_with_a_notice(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # AU-17 (criteri 6): no es torna a intentar.
    pot_id = _new_pot(client, "Viatge", EMPTY)
    _schedule(client, {"amount": 1000, "frequency": "weekly", "day": 4}, pot_id, EMPTY)
    clock.at("2026-12-03T10:00:00+01:00")

    home = _home(client, EMPTY)
    failed = _outbox(client, EMPTY_IDENTIFIER, "auto_contribution_failed")

    assert (home["balance"], _pots(client, EMPTY)[pot_id]["balance"]) == (0, 0)
    assert [m["text"] for m in failed] == ["No s'ha pogut fer l'aportació automàtica a Viatge: saldo insuficient"] * 2
    assert _auto(client, pot_id, EMPTY)["nextDate"] == "2026-12-10T00:00:00+01:00"
    _home(client, EMPTY)
    assert len(_outbox(client, EMPTY_IDENTIFIER, "auto_contribution_failed")) == 2


def test_au18_the_balance_is_checked_at_each_one(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # AU-18: el saldo es mira després de les anteriors de la mateixa tanda.
    pot_id = _new_pot(client, "Viatge", EMPTY)
    client.post("/api/topups", json={"amount": 1500}, headers=EMPTY)
    _schedule(client, {"amount": 1000, "frequency": "weekly", "day": 4}, pot_id, EMPTY)

    clock.at("2026-12-03T10:00:00+01:00")
    december_3 = (_home(client, EMPTY)["balance"], _pots(client, EMPTY)[pot_id]["balance"])
    client.post("/api/topups", json={"amount": 5000}, headers=EMPTY)
    clock.at("2026-12-10T10:00:00+01:00")
    december_10 = (_home(client, EMPTY)["balance"], _pots(client, EMPTY)[pot_id]["balance"])

    assert (december_3, december_10) == ((500, 1000), (4500, 2000))
    assert len(_outbox(client, EMPTY_IDENTIFIER, "auto_contribution_failed")) == 1


def test_au19_reaching_the_goal_pauses_it(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # AU-19 (criteri 8)
    _schedule(client, {"amount": 1500, "frequency": "weekly", "day": 4}, "pot-03")
    clock.at("2026-12-17T10:00:00+01:00")

    pot = _pots(client)["pot-03"]
    paused = _outbox(client, DEMO_IDENTIFIER, "auto_contribution_paused")

    assert (pot["balance"], pot["goalStatus"]) == (8000, "achieved")
    assert {key: _auto(client, "pot-03")[key] for key in ("status", "pausedReason", "nextDate")} == {
        "status": "paused",
        "pausedReason": "goal_achieved",
        "nextDate": None,
    }
    assert [m["text"] for m in paused] == [
        "Regal d'aniversari ha arribat a l'objectiu: s'ha pausat l'aportació automàtica"
    ]


def test_au20_a_manual_contribution_reaching_the_goal_pauses_it(client: TestClient, seed: SeedData) -> None:
    # AU-20 (§19.7, US-21 casos especials): dins de la mateixa operació.
    _schedule(client, {"amount": 1000, "frequency": "monthly", "day": 1}, "pot-03")

    response = client.post("/api/pots/pot-03/contributions", json={"amount": 3000})

    assert (response.status_code, response.json()["pot"]["balance"]) == (201, 8000)
    assert (_auto(client, "pot-03")["status"], _auto(client, "pot-03")["pausedReason"]) == ("paused", "goal_achieved")
    assert len(_outbox(client, DEMO_IDENTIFIER, "auto_contribution_paused")) == 1


def test_au21_a_pot_without_a_goal_never_pauses(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # AU-21: els sis dijous del 26/11 al 31/12.
    _schedule(client, {"amount": 1000, "frequency": "weekly", "day": 4}, "pot-02")
    clock.at("2026-12-31T10:00:00+01:00")

    assert (_pots(client)["pot-02"]["balance"], _home(client)["balance"]) == (16000, 373521)
    assert _auto(client, "pot-02")["status"] == "active"


def test_au22_the_balances_stay_consistent(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # AU-22 (§19.11, invariants)
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2026-12-01T00:00:00+01:00")

    home = _home(client)
    items = client.get("/api/movements", params={"limit": 50}).json()["items"]

    assert sum(m["amount"] if m["type"] == "income" else -m["amount"] for m in items) == home["balance"] == 377021
    assert home["balance"] + home["totalSaved"] == 409521


def test_au23_it_does_not_count_for_the_daily_top_up_limit(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # AU-23 (§19.7)
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2026-12-01T00:00:00+01:00")
    _home(client)

    statuses = [client.post("/api/topups", json={"amount": 50000}).status_code for _ in range(2)]

    assert statuses == [201, 201]


def test_au24_two_requests_at_once_do_it_once(
    client: TestClient, seed: SeedData, monkeypatch: pytest.MonkeyPatch
) -> None:
    # AU-24 (§19.6, mai dues vegades)
    _schedule(client, MONTHLY_DAY_1)
    original_add = MovementRepository.add

    def slow_add(self: MovementRepository, **kwargs: object):
        time.sleep(0.1)
        return original_add(self, **kwargs)

    monkeypatch.setattr(MovementRepository, "add", slow_add)
    repositories = (
        AccountRepository(seed),
        PotRepository(seed),
        MovementRepository(seed),
        UserRepository(seed),
        XpRepository(seed),
        AutoContributionRepository(seed),
        OutboxRepository(seed),
    )
    atomic = MemoryAtomic()
    december = datetime(2026, 12, 1, 0, 0, 0, tzinfo=MADRID_TZ)
    barrier = threading.Barrier(2)

    def run() -> None:
        barrier.wait()
        run_pending(1, *repositories, atomic, now=december)

    threads = [threading.Thread(target=run) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert next(pot for pot in seed.pots if pot.id == "pot-01").balance == 17500
    assert [m.concept for m in seed.movements].count("Aportació automàtica a Vacances") == 1


@pytest.mark.memory_only
def test_au25_a_failed_write_changes_nothing_and_the_next_request_does_it(
    client: TestClient, seed: SeedData, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    # AU-25 (§19.6, tot o res per aportació)
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2026-12-01T00:00:00+01:00")
    before = (seed.accounts[1].balance, [p.balance for p in seed.pots], len(seed.movements), len(seed.pot_movements))
    original = PotRepository.add_movement

    def fail(*args: object, **kwargs: object) -> None:
        raise RuntimeError("escriptura fallida")

    monkeypatch.setattr(PotRepository, "add_movement", fail)
    failed = client.get("/api/home")
    after_failure = (
        seed.accounts[1].balance,
        [p.balance for p in seed.pots],
        len(seed.movements),
        len(seed.pot_movements),
    )
    next_date = seed.auto_contributions[0].next_date
    monkeypatch.setattr(PotRepository, "add_movement", original)

    assert (failed.status_code, failed.json()["code"]) == (500, "INTERNAL_ERROR")
    assert after_failure == before
    assert next_date.isoformat() == "2026-12-01T00:00:00+01:00"
    assert _pots(client)["pot-01"]["balance"] == 17500
    assert _pots(client)["pot-01"]["balance"] == 17500


def test_au26_only_the_owner_requests_do_it(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # AU-26 (§19.6)
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2026-12-01T10:00:00+01:00")

    _home(client, EMPTY)
    after_other = seed.pots[0].balance
    _home(client)

    assert (after_other, seed.pots[0].balance) == (15000, 17500)


@pytest.mark.memory_only
def test_au28_a_simulated_error_schedules_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    # AU-28 (criteri 10)
    monkeypatch.setenv("SIMULATE_ERROR_RATE", "100")
    with TestClient(create_app()) as failing:
        response = _schedule(failing, MONTHLY_DAY_1)
        seed = failing.app.state.seed

    assert (response.status_code, response.json()["code"]) == (500, "INTERNAL_ERROR")
    assert seed.auto_contributions == []


def test_au29_reset_removes_them(client: TestClient, seed: SeedData) -> None:
    # AU-29
    _schedule(client, MONTHLY_DAY_1)

    client.post("/api/dev/reset")

    assert _auto(client) is None


@pytest.mark.parametrize("method", ["get", "post"])
def test_the_auto_contribution_route_needs_a_session(monkeypatch: pytest.MonkeyPatch, method: str) -> None:
    # §19: rutes protegides (§8.2).
    monkeypatch.setenv("ALLOW_X_USER_ID", "false")

    with TestClient(create_app()) as strict:
        response = getattr(strict, method)("/api/pots/pot-01/auto-contribution")
        token = strict.post("/api/auth/login", json={"identifier": DEMO_IDENTIFIER, "password": SEED_PASSWORD}).json()[
            "token"
        ]
        with_token = strict.get("/api/pots/pot-01/auto-contribution", headers={"Authorization": f"Bearer {token}"})

    assert (response.status_code, response.json()["code"]) == (401, "UNAUTHENTICATED")
    assert with_token.status_code == 200


# --- XP de les aportacions automàtiques (US-23, docs/api.md §20.4) ----------------------


def _xp_entries(seed: SeedData, user_id: int = 1) -> list[XpEntry]:
    """L'historial d'XP, del més recent al més antic. `GET /api/xp/history` és de la US-24."""
    return XpRepository(seed).list_by_user(user_id)


def _entry(entry: XpEntry) -> dict:
    """Una entrada amb les claus de l'`XpEntry` de §20.1, sense l'`id`."""
    return {
        "amount": entry.amount,
        "type": entry.type,
        "reason": entry.reason,
        "concept": entry.concept,
        "date": entry.date.isoformat(),
    }


def test_xp23_an_auto_contribution_gives_xp_and_counts_for_the_daily_max(
    client: TestClient, seed: SeedData, clock: Clock
) -> None:
    # XP-23 (US-21 criteri 7, P138 i P141). El `pendingXp` buit de `GET /api/home` es
    # comprovarà quan la US-24, que l'afegeix, i aquesta història es trobin.
    _schedule(client, {"amount": 1000, "frequency": "monthly", "day": 1})
    clock.at("2026-12-01T09:00:00+01:00")

    _home(client)
    latest = _xp_entries(seed)[0]
    manual = [client.post("/api/pots/pot-01/contributions", json={"amount": 100}).json() for _ in range(3)]

    assert _entry(latest) == {
        "amount": 10,
        "type": "gain",
        "reason": "contribution",
        "concept": "Aportació automàtica a Vacances",
        "date": "2026-12-01T00:00:00+01:00",
    }
    assert [len(body["xp"]["changes"]) for body in manual] == [1, 1, 0]
    assert seed.users[1].xp == 150


def test_xp23_a_skipped_auto_contribution_gives_no_xp(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # §20.4: només una aportació feta dona XP. Com a AU-17, l'usuari 2 no té saldo.
    pot_id = _new_pot(client, "Viatge", EMPTY)
    _schedule(client, {"amount": 1000, "frequency": "weekly", "day": 4}, pot_id, EMPTY)
    clock.at("2026-12-03T10:00:00+01:00")

    _home(client, EMPTY)

    assert [entry.reason for entry in _xp_entries(seed, 2)] == ["first_pot"]
    assert seed.users[2].xp == 50


def test_xp23_reaching_the_goal_automatically_gives_the_goal_xp(
    client: TestClient, seed: SeedData, clock: Clock
) -> None:
    # P139: també l'aportació automàtica que arriba a l'objectiu. Com a AU-19, la del 3/12
    # porta Regal d'aniversari de 6500 a 8000.
    _schedule(client, {"amount": 1500, "frequency": "weekly", "day": 4}, "pot-03")
    clock.at("2026-12-03T10:00:00+01:00")

    _home(client)

    assert [_entry(entry) for entry in _xp_entries(seed)[:3]] == [
        {
            "amount": 100,
            "type": "gain",
            "reason": "goal_achieved",
            "concept": "Objectiu assolit · Regal d'aniversari",
            "date": "2026-12-03T00:00:00+01:00",
        },
        {
            "amount": 10,
            "type": "gain",
            "reason": "contribution",
            "concept": "Aportació automàtica a Regal d'aniversari",
            "date": "2026-12-03T00:00:00+01:00",
        },
        {
            "amount": 10,
            "type": "gain",
            "reason": "contribution",
            "concept": "Aportació automàtica a Regal d'aniversari",
            "date": "2026-11-26T00:00:00+01:00",
        },
    ]
    assert seed.users[1].xp == 240


@pytest.mark.memory_only
def test_xp23_a_failed_xp_write_undoes_the_auto_contribution(
    client: TestClient, seed: SeedData, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    # §20.4, tot o res: els XP van a la mateixa operació que l'aportació (com a AU-25).
    _schedule(client, MONTHLY_DAY_1)
    clock.at("2026-12-01T00:00:00+01:00")

    def state() -> tuple:
        return (
            seed.accounts[1].balance,
            [p.balance for p in seed.pots],
            len(seed.movements),
            len(seed.pot_movements),
            seed.users[1].xp,
            len(seed.xp_entries),
        )

    before = state()
    original = XpRepository.add

    def fail(*args: object, **kwargs: object) -> None:
        raise RuntimeError("escriptura fallida")

    monkeypatch.setattr(XpRepository, "add", fail)
    failed = client.get("/api/home")
    after_failure = state()
    next_date = seed.auto_contributions[0].next_date
    monkeypatch.setattr(XpRepository, "add", original)

    assert (failed.status_code, failed.json()["code"]) == (500, "INTERNAL_ERROR")
    assert after_failure == before
    assert next_date.isoformat() == "2026-12-01T00:00:00+01:00"
    _home(client)
    assert (seed.pots[0].balance, seed.users[1].xp) == (17500, 130)


# --- Calendari i model (§19.3, §19.6 i §19.11) -------------------------------------------


@pytest.mark.parametrize(
    ("frequency", "day", "expected"),
    [
        (FREQUENCY_MONTHLY, 25, "2026-12-25T00:00:00+01:00"),
        (FREQUENCY_MONTHLY, 26, "2026-11-26T00:00:00+01:00"),
        (FREQUENCY_MONTHLY, 1, "2026-12-01T00:00:00+01:00"),
        (FREQUENCY_WEEKLY, 3, "2026-12-02T00:00:00+01:00"),
        (FREQUENCY_WEEKLY, 4, "2026-11-26T00:00:00+01:00"),
    ],
)
def test_au27_the_first_date(frequency: str, day: int, expected: str) -> None:
    # AU-27: la taula del primer dia de §19.3.
    assert first_date(frequency, day, T1).isoformat() == expected


def test_au27_one_period_later() -> None:
    # AU-27: el mes següent, i set dies després passant a l'horari d'estiu.
    december = datetime.fromisoformat("2026-12-01T00:00:00+01:00")
    march = datetime.fromisoformat("2027-03-28T00:00:00+01:00")

    assert next_period(FREQUENCY_MONTHLY, 1, december).isoformat() == "2027-01-01T00:00:00+01:00"
    assert next_period(FREQUENCY_WEEKLY, 7, march).isoformat() == "2027-04-04T00:00:00+02:00"


def test_the_first_date_crosses_the_year() -> None:
    # El 31/12, cada mes el dia 1: l'1/1 de l'any següent.
    last_day_of_year = datetime(2026, 12, 31, 12, 0, 0, tzinfo=MADRID_TZ)

    assert first_date(FREQUENCY_MONTHLY, 1, last_day_of_year).isoformat() == "2027-01-01T00:00:00+01:00"
    assert next_period(FREQUENCY_MONTHLY, 15, datetime(2026, 12, 15, tzinfo=MADRID_TZ)).isoformat() == (
        "2027-01-15T00:00:00+01:00"
    )


def test_an_active_one_has_a_date_and_a_paused_one_does_not() -> None:
    with pytest.raises(ValueError):
        AutoContribution("pot-01", 1, 2500, FREQUENCY_MONTHLY, 1, AUTO_ACTIVE, None, None)
    with pytest.raises(ValueError):
        AutoContribution("pot-01", 1, 2500, FREQUENCY_MONTHLY, 29, AUTO_ACTIVE, None, T1)
