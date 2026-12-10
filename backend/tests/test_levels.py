"""Tests de la T24.1: nivells, `GET /api/xp`, l'historial i els XP d'Inici (docs/api.md §20.2,
§20.3, §20.5 a §20.8).

Proves NV-01 a NV-17 de docs/proves-gamificacio.md, i XP-21 i XP-25, que esperaven
`GET /api/xp`. NV-18 a NV-20 esperen la US-35 a `develop`; aquí es prova el mecanisme del
`pendingXp` amb entrades `budget_month` posades a mà. NV-17 és a `test_firestore.py`.

Com a `test_xp.py`, els tests de l'API corren amb el rellotge real, perquè també passin amb
Firestore: les entrades d'XP del seed són de fa 10 dies o més.

Executar des de backend/:  python -m pytest tests/test_levels.py
"""

from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.data.seed import DEMO_IDENTIFIER, EMPTY_USER_ID, SEED_PASSWORD, build_seed
from app.main import create_app
from app.models import MADRID_TZ, XP_BUDGET_MONTH, XP_GAIN, XpEntry, xp_rules
from app.repositories import UserRepository, XpRepository
from app.services.xp_service import (
    level_percentage,
    list_history,
    reached_level,
    take_pending_xp,
    xp_status,
)

EMPTY_USER = {"X-User-Id": str(EMPTY_USER_ID)}
T0 = datetime(2026, 11, 3, 10, 0, 0, tzinfo=MADRID_TZ)
SEED_STATUS = {"total": 120, "level": 2, "nextLevel": 3, "nextLevelXp": 250, "remainingXp": 130, "percentage": 13}
NEW_USER_STATUS = {"total": 0, "level": 1, "nextLevel": 2, "nextLevelXp": 100, "remainingXp": 100, "percentage": 0}
SEED_HISTORY = [f"xp-{number:02d}" for number in range(8, 0, -1)]


def _xp(client: TestClient, headers: dict[str, str] | None = None) -> dict:
    response = client.get("/api/xp", headers=headers)
    assert response.status_code == 200
    return response.json()


def _history(client: TestClient, headers: dict[str, str] | None = None) -> list[dict]:
    response = client.get("/api/xp/history", headers=headers)
    assert response.status_code == 200
    return response.json()["items"]


def _contribute(client: TestClient, pot_id: str, amount: int) -> dict:
    response = client.post(f"/api/pots/{pot_id}/contributions", json={"amount": amount})
    assert response.status_code == 201, response.json()
    return response.json()


def _withdraw(client: TestClient, pot_id: str, amount: int) -> dict:
    response = client.post(f"/api/pots/{pot_id}/withdrawals", json={"amount": amount})
    assert response.status_code == 201, response.json()
    return response.json()


def _xp09(client: TestClient) -> dict:
    """XP-09: tres aportacions de 100 a Vacances (150 XP) i l'objectiu de Regal (250, nivell 3)."""
    for _ in range(3):
        _contribute(client, "pot-01", 100)
    return _contribute(client, "pot-03", 3000)


# --- GET /api/xp (§20.6) ----------------------------------------------------------------


def test_nv01_the_seed_user_is_at_level_two(client: TestClient) -> None:
    # NV-01 (US-24, criteri 3)
    assert _xp(client) == SEED_STATUS


def test_nv02_a_new_user_starts_at_level_one(client: TestClient) -> None:
    # NV-02: l'usuari 2 i un usuari acabat de registrar i verificar.
    identifier = "nou@evolt.test"
    client.post("/api/auth/register", json={"identifier": identifier, "password": "Platja2026", "acceptedTerms": True})
    code = client.get("/api/dev/outbox", params={"to": identifier}).json()["messages"][0]["code"]
    client.post("/api/auth/verify", json={"identifier": identifier, "code": code})
    token = client.post("/api/auth/login", json={"identifier": identifier, "password": "Platja2026"}).json()["token"]

    assert _xp(client, EMPTY_USER) == NEW_USER_STATUS
    assert _xp(client, {"Authorization": f"Bearer {token}"}) == NEW_USER_STATUS


def test_nv04_reaching_250_xp_goes_up_to_level_three(client: TestClient) -> None:
    # NV-04 (criteri 4): la resposta de XP-09 ja porta el nivell nou.
    body = _xp09(client)

    assert (body["xp"]["total"], body["xp"]["level"], body["xp"]["levelUp"]) == (250, 3, True)
    assert _xp(client) == {
        "total": 250,
        "level": 3,
        "nextLevel": 4,
        "nextLevelXp": 450,
        "remainingXp": 200,
        "percentage": 0,
    }


def test_nv05_two_levels_at_once_end_at_the_final_level(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    # NV-05 (criteri 4): amb l'objectiu a 400 XP, 120 + 10 + 400 = 530, del nivell 2 al 4.
    monkeypatch.setattr(xp_rules, "GOAL_ACHIEVED_XP", 400)

    xp = _contribute(client, "pot-03", 3000)["xp"]

    assert (xp["level"], xp["total"], xp["levelUp"]) == (4, 530, True)
    assert reached_level(1, 260) == 3


def test_nv06_losing_xp_never_lowers_the_level(client: TestClient) -> None:
    # NV-06 (criteri 6): amb 240 XP tocaria el 2, però es queda al 3 amb la barra a 0.
    _xp09(client)

    xp = _withdraw(client, "pot-01", 100)["xp"]

    assert (xp["total"], xp["level"], xp["levelUp"]) == (240, 3, False)
    assert _xp(client) == {
        "total": 240,
        "level": 3,
        "nextLevel": 4,
        "nextLevelXp": 450,
        "remainingXp": 210,
        "percentage": 0,
    }


def test_a_contribution_without_a_new_level_says_so(client: TestClient) -> None:
    # XP-01 (§20.3): la clau `xp` porta sempre el nivell, també quan no en puja cap.
    xp = _contribute(client, "pot-01", 3000)["xp"]

    assert (xp["total"], xp["level"], xp["levelUp"]) == (130, 2, False)


# --- Funcions pures dels nivells (§20.5) ------------------------------------------------


def test_nv07_the_last_level_has_no_next_one() -> None:
    # NV-07: del nivell 4 amb 700 i amb 720 XP, al 5, que és el màxim.
    for total in (700, 720):
        level = reached_level(4, total)
        assert (level, level > 4) == (5, True)
        assert xp_status(total, level).__dict__ == {
            "total": total,
            "level": 5,
            "next_level": None,
            "next_level_xp": None,
            "remaining_xp": None,
            "percentage": 100,
        }


@pytest.mark.parametrize(
    ("total", "level"),
    [(0, 1), (99, 1), (100, 2), (249, 2), (250, 3), (449, 3), (450, 4), (699, 4), (700, 5), (1000, 5)],
)
def test_nv08_the_level_for_some_xp(total: int, level: int) -> None:
    # NV-08
    assert xp_rules.level_for(total) == level


@pytest.mark.parametrize(
    ("level", "total", "percentage"),
    [(2, 120, 13), (2, 180, 53), (2, 175, 50), (2, 101, 1), (2, 100, 0), (4, 699, 99), (3, 240, 0), (5, 720, 100)],
)
def test_nv09_the_bar_percentage(level: int, total: int, percentage: int) -> None:
    # NV-09: amb els mitjos cap amunt, com a màxim 99 sense arribar al nivell següent, i 0
    # per sota del mínim del nivell.
    assert level_percentage(level, total) == percentage


def test_the_mockup_profile_status() -> None:
    # §20.2, mockup `US-24-perfil`: 180 XP al nivell 2.
    assert xp_status(180, 2).__dict__ == {
        "total": 180,
        "level": 2,
        "next_level": 3,
        "next_level_xp": 250,
        "remaining_xp": 70,
        "percentage": 53,
    }


# --- GET /api/xp/history (§20.7) --------------------------------------------------------


def test_nv10_the_seed_history_newest_first_with_the_t0_dates() -> None:
    # NV-10 (criteri 7): les dates de la columna «A T0» de §20.13.
    entries = list_history(1, XpRepository(build_seed(now=T0)))

    assert [entry.id for entry in entries] == SEED_HISTORY
    assert (entries[0].concept, entries[0].date.isoformat()) == (
        "Aportació a Regal d'aniversari",
        "2026-10-24T18:30:00+02:00",
    )
    assert (entries[-1].reason, entries[-1].amount, entries[-1].date.isoformat()) == (
        "first_pot",
        50,
        "2026-10-04T10:00:00+02:00",
    )


def test_nv10_the_history_route_gives_the_contract_fields(client: TestClient) -> None:
    # NV-10, per l'API: sense els camps interns.
    items = _history(client)

    assert [item["id"] for item in items] == SEED_HISTORY
    assert {key for item in items for key in item} == {"id", "amount", "type", "reason", "concept", "date"}


def test_nv11_a_user_without_xp_has_an_empty_history(client: TestClient) -> None:
    # NV-11 (criteri 8)
    assert client.get("/api/xp/history", headers=EMPTY_USER).json() == {"items": []}


def test_nv12_new_entries_go_on_top(client: TestClient) -> None:
    # NV-12: XP-07 i la retirada de XP-08. L'objectiu i l'aportació tenen la mateixa data.
    _contribute(client, "pot-03", 3000)
    _withdraw(client, "pot-03", 1000)

    items = _history(client)

    assert [(item["id"], item["type"], item["concept"]) for item in items[:3]] == [
        ("xp-11", "loss", "Retirada de Regal d'aniversari"),
        ("xp-10", "gain", "Objectiu assolit · Regal d'aniversari"),
        ("xp-09", "gain", "Aportació a Regal d'aniversari"),
    ]
    assert [item["id"] for item in items[3:]] == SEED_HISTORY


def test_nv13_the_response_changes_are_the_history_entries(client: TestClient) -> None:
    # NV-13: els mateixos objectes, en ordre invers.
    changes = _contribute(client, "pot-03", 3000)["xp"]["changes"]

    assert _history(client)[:2] == list(reversed(changes))


def test_nv14_each_user_sees_only_their_entries(client: TestClient) -> None:
    # NV-14: XP-02 (l'usuari 2 crea la primera guardiola) i després XP-01.
    client.post("/api/pots", json={"name": "Viatge a Roma", "target": 60000}, headers=EMPTY_USER)
    _contribute(client, "pot-01", 3000)

    assert [item["id"] for item in _history(client, EMPTY_USER)] == ["xp-09"]
    assert [item["id"] for item in _history(client)] == ["xp-10", *SEED_HISTORY]


@pytest.mark.memory_only
def test_nv15_a_failure_is_an_internal_error(monkeypatch: pytest.MonkeyPatch) -> None:
    # NV-15 (criteri 9)
    monkeypatch.setenv("SIMULATE_ERROR_RATE", "100")

    with TestClient(create_app()) as failing:
        responses = [failing.get("/api/xp"), failing.get("/api/xp/history")]

    assert [(r.status_code, r.json()["code"]) for r in responses] == [(500, "INTERNAL_ERROR")] * 2


def test_nv16_the_history_adds_up_to_the_total(client: TestClient) -> None:
    # NV-16: XP-14, tres aportacions i quatre retirades. 50 + 7 × 10 + 30 − 30 = 120.
    for _ in range(3):
        _contribute(client, "pot-01", 100)
    for _ in range(4):
        _withdraw(client, "pot-01", 100)

    signed = sum(item["amount"] if item["type"] == "gain" else -item["amount"] for item in _history(client))

    assert signed == _xp(client)["total"] == 120


def test_xp21_the_xp_stay_on_the_server_after_logging_in_again(monkeypatch: pytest.MonkeyPatch) -> None:
    # XP-21: tancar la sessió i tornar a entrar.
    monkeypatch.setenv("ALLOW_X_USER_ID", "false")
    with TestClient(create_app()) as strict:
        login = {"identifier": DEMO_IDENTIFIER, "password": SEED_PASSWORD}
        first = {"Authorization": f"Bearer {strict.post('/api/auth/login', json=login).json()['token']}"}
        strict.post("/api/pots/pot-01/contributions", json={"amount": 3000}, headers=first)
        strict.post("/api/auth/logout", headers=first)
        second = {"Authorization": f"Bearer {strict.post('/api/auth/login', json=login).json()['token']}"}

        assert strict.get("/api/xp", headers=second).json()["total"] == 130


@pytest.mark.parametrize("route", ["/api/xp", "/api/xp/history"])
def test_xp25_the_xp_routes_need_a_session(monkeypatch: pytest.MonkeyPatch, route: str) -> None:
    # XP-25 (§8.2)
    monkeypatch.setenv("ALLOW_X_USER_ID", "false")

    with TestClient(create_app()) as strict:
        response = strict.get(route)

    assert (response.status_code, response.json()["code"]) == (401, "UNAUTHENTICATED")


# --- GET /api/home (§20.8) --------------------------------------------------------------


def test_nv03_home_has_the_level_and_no_pending_xp(client: TestClient) -> None:
    # NV-03 (criteri 5)
    body = client.get("/api/home").json()

    assert set(body) == {"balance", "totalSaved", "lastMovements", "xp", "pendingXp"}
    assert body["xp"] == SEED_STATUS
    assert body["pendingXp"] == {"changes": [], "total": 120, "level": 2, "levelUp": False}


def _budget_entry(number: int, month_day: datetime, level_up: bool) -> XpEntry:
    return XpEntry(
        id=f"xp-{number:02d}",
        user_id=1,
        amount=xp_rules.BUDGET_MONTH_XP,
        type=XP_GAIN,
        reason=XP_BUDGET_MONTH,
        concept="Pressupostos complerts a novembre",
        date=month_day,
        seq=number,
        level_up=level_up,
    )


@pytest.mark.memory_only
def test_pending_budget_xp_are_given_once_at_home(client: TestClient) -> None:
    # P141 i §20.8: del mes més antic al més recent, una sola vegada, i continuen a l'historial.
    # Les entrades `budget_month` les crearà la US-35 (NV-18 a NV-20); aquí es posen a mà.
    seed = client.app.state.seed
    december = datetime.now(MADRID_TZ).replace(microsecond=0)
    seed.xp_entries += [
        _budget_entry(10, december, level_up=True),
        _budget_entry(9, december - timedelta(days=31), level_up=False),
    ]

    first = client.get("/api/home").json()["pendingXp"]
    second = client.get("/api/home").json()["pendingXp"]

    assert ([change["id"] for change in first["changes"]], first["levelUp"]) == (["xp-09", "xp-10"], True)
    assert (second["changes"], second["levelUp"]) == ([], False)
    assert {"xp-09", "xp-10"} <= {item["id"] for item in _history(client)}


def test_pending_xp_never_include_actions() -> None:
    # §20.8: només hi surten entrades `budget_month`; les de les accions ja tenen el seu avís.
    seed = build_seed(now=T0)

    pending = take_pending_xp(1, UserRepository(seed), XpRepository(seed))

    assert (pending.changes, pending.total, pending.level, pending.level_up) == ([], 120, 2, False)
