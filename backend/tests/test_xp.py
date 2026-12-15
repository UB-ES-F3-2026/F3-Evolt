"""Tests de la T23.2: XP per les accions d'estalvi (docs/api.md §20.1, §20.3, §20.4, §20.11 i §20.13).

Proves XP-01 a XP-22 i XP-24 de docs/proves-gamificacio.md. XP-21 i XP-25 fan servir
`GET /api/xp` i són a `test_levels.py` (T24.1); XP-23 és a test_auto_contribution.py, amb
l'aportació automàtica (US-21).

Els tests de l'API corren amb el rellotge real, perquè també passin amb Firestore: les
entrades d'XP del seed són de fa 10 dies o més, així que avui es comporten com a T0.
Els que necessiten una hora concreta criden el servei amb `now`, sobre la memòria.

Executar des de backend/:  python -m pytest tests/test_xp.py
"""

import threading
import time
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.data.seed import DEMO_USER_ID, EMPTY_USER_ID, SeedData, build_seed
from app.models import MADRID_TZ, XP_CONTRIBUTION, XpEntry, xp_rules
from app.repositories import (
    AccountRepository,
    AutoContributionRepository,
    MovementRepository,
    OutboxRepository,
    PotRepository,
    UserRepository,
    XpRepository,
)
from app.services.pot_service import contribute, withdraw
from app.services.xp_service import capped_loss

EMPTY_USER = {"X-User-Id": str(EMPTY_USER_ID)}
XP_KEYS = {"changes", "total", "level", "levelUp"}
ENTRY_KEYS = {"id", "amount", "type", "reason", "concept", "date"}
# T0 de docs/proves-gamificacio.md: un dimarts.
T0 = datetime(2026, 11, 3, 10, 0, 0, tzinfo=MADRID_TZ)


def _repositories(client: TestClient) -> tuple[UserRepository, XpRepository]:
    """Els repositoris actius, per llegir camps interns com `reversed` i `pot_id`."""
    firestore = getattr(client.app.state, "firestore", None)
    if firestore is not None:
        from app.repositories.firestore import FirestoreUserRepository, FirestoreXpRepository

        return FirestoreUserRepository(firestore), FirestoreXpRepository(firestore)
    return UserRepository(client.app.state.seed), XpRepository(client.app.state.seed)


def _total(client: TestClient, user_id: int = DEMO_USER_ID) -> int:
    users, _ = _repositories(client)
    return users.get(user_id).xp


def _history(client: TestClient, user_id: int = DEMO_USER_ID) -> list[XpEntry]:
    _, entries = _repositories(client)
    return entries.list_by_user(user_id)


def _contribute(client: TestClient, pot_id: str, amount: int, headers: dict[str, str] | None = None):
    response = client.post(f"/api/pots/{pot_id}/contributions", json={"amount": amount}, headers=headers)
    assert response.status_code == 201, response.json()
    return response.json()


def _withdraw(client: TestClient, pot_id: str, amount: int):
    response = client.post(f"/api/pots/{pot_id}/withdrawals", json={"amount": amount})
    assert response.status_code == 201, response.json()
    return response.json()


def _changes(body: dict) -> list[tuple[str, int, str, str, str]]:
    """Els canvis d'una resposta, sense la data: (id, amount, type, reason, concept)."""
    return [
        (change["id"], change["amount"], change["type"], change["reason"], change["concept"])
        for change in body["xp"]["changes"]
    ]


def _memory(now: datetime = T0):
    """Seed a `now` i els repositoris que reben els serveis, per als tests amb una hora concreta."""
    seed = build_seed(now=now)
    repositories = (
        AccountRepository(seed),
        PotRepository(seed),
        MovementRepository(seed),
        UserRepository(seed),
        XpRepository(seed),
    )
    return seed, repositories


def _auto(seed: SeedData) -> tuple[AutoContributionRepository, OutboxRepository]:
    """Els repositoris amb què l'aportació pausa l'automàtica en arribar a l'objectiu (US-21, §19.7)."""
    return AutoContributionRepository(seed), OutboxRepository(seed)


# --- Guanyar XP (US-23, criteri 1) -------------------------------------------------------


def test_xp01_a_contribution_gives_ten_xp(client: TestClient) -> None:
    # XP-01: l'entrada té la data de l'aportació, la mateixa que el moviment.
    body = _contribute(client, "pot-01", 3000)

    assert set(body["xp"]) == XP_KEYS
    assert _changes(body) == [("xp-09", 10, "gain", "contribution", "Aportació a Vacances")]
    assert body["xp"]["changes"][0]["date"] == body["movement"]["date"]
    assert set(body["xp"]["changes"][0]) == ENTRY_KEYS
    assert body["xp"]["total"] == 130
    assert _total(client) == 130


def test_xp02_the_first_pot_of_a_user_gives_fifty_xp(client: TestClient) -> None:
    # XP-02: l'usuari 2 no té cap guardiola.
    response = client.post("/api/pots", json={"name": "Viatge a Roma", "target": 60000}, headers=EMPTY_USER)

    assert response.status_code == 201
    body = response.json()
    assert body["pot"] == {
        "id": "pot-04",
        "name": "Viatge a Roma",
        "balance": 0,
        "target": 60000,
        "color": "purple",
        "percentage": 0,
        "goalStatus": "in_progress",
        # Els camps de les compartides (§23.1), amb els valors d'una normal.
        "shared": False,
        "isCreator": True,
        "myContribution": None,
        "members": None,
    }
    assert _changes(body) == [("xp-09", 50, "gain", "first_pot", "Primera guardiola")]
    assert body["xp"]["changes"][0]["date"][-6:] in {"+01:00", "+02:00"}
    assert body["xp"]["total"] == 50
    assert _history(client, EMPTY_USER_ID)[0].pot_id == "pot-04"


def test_xp03_only_the_first_pot_gives_xp(client: TestClient) -> None:
    # XP-03
    client.post("/api/pots", json={"name": "Viatge a Roma", "target": 60000}, headers=EMPTY_USER)

    body = client.post("/api/pots", json={"name": "Cotxe"}, headers=EMPTY_USER).json()

    assert body["xp"] == {"changes": [], "total": 50, "level": 1, "levelUp": False}


def test_xp04_seed_users_with_pots_get_no_first_pot_xp(client: TestClient) -> None:
    # XP-04: l'usuari 1 ja té tres guardioles.
    body = client.post("/api/pots", json={"name": "Viatge"}).json()

    assert body["xp"] == {"changes": [], "total": 120, "level": 2, "levelUp": False}
    assert len(_history(client)) == 8


def test_xp05_only_three_contributions_a_day_give_xp(client: TestClient) -> None:
    # XP-05: la quarta es fa igual, però sense XP.
    bodies = [_contribute(client, "pot-01", 100) for _ in range(4)]

    assert [body["xp"]["total"] for body in bodies] == [130, 140, 150, 150]
    assert [change[0] for body in bodies[:3] for change in _changes(body)] == ["xp-09", "xp-10", "xp-11"]
    assert bodies[3]["xp"] == {"changes": [], "total": 150, "level": 2, "levelUp": False}
    assert bodies[3]["pot"]["balance"] == 15400


def test_xp06_the_day_is_counted_in_madrid_time() -> None:
    # XP-06: 00:30 del 4/11 a Madrid encara és el 3/11 en UTC, però ja és un altre dia.
    seed, repositories = _memory()
    late = datetime(2026, 11, 3, 23, 30, 0, tzinfo=MADRID_TZ)
    for _ in range(3):
        contribute(DEMO_USER_ID, "pot-01", 100, *repositories, *_auto(seed), now=late)

    result = contribute(
        DEMO_USER_ID, "pot-01", 100, *repositories, *_auto(seed), now=datetime(2026, 11, 4, 0, 30, tzinfo=MADRID_TZ)
    )

    assert [entry.amount for entry in result.xp.changes] == [10]
    assert result.xp.total == 160


def test_xp07_reaching_the_goal_gives_both_notices_in_order(client: TestClient) -> None:
    # XP-07: l'exemple 1 de §20.3. Regal d'aniversari passa de 5000 a 8000.
    body = _contribute(client, "pot-03", 3000)

    assert _changes(body) == [
        ("xp-09", 10, "gain", "contribution", "Aportació a Regal d'aniversari"),
        ("xp-10", 100, "gain", "goal_achieved", "Objectiu assolit · Regal d'aniversari"),
    ]
    assert body["xp"]["changes"][1]["date"] == body["xp"]["changes"][0]["date"]
    assert body["xp"]["total"] == 230


def test_xp08_the_goal_gives_xp_only_once_per_pot(client: TestClient) -> None:
    # XP-08: tornar per sota de l'objectiu i tornar-hi no en dona més.
    _contribute(client, "pot-03", 3000)

    withdrawal = _withdraw(client, "pot-03", 1000)
    contribution = _contribute(client, "pot-03", 1000)

    assert _changes(withdrawal) == [("xp-11", 10, "loss", "withdrawal", "Retirada de Regal d'aniversari")]
    assert withdrawal["xp"]["total"] == 220
    assert _changes(contribution) == [("xp-12", 10, "gain", "contribution", "Aportació a Regal d'aniversari")]
    assert contribution["xp"]["total"] == 230


def test_xp09_the_goal_is_given_even_over_the_daily_limit(client: TestClient) -> None:
    # XP-09: l'aportació ja no dona XP pel màxim diari, però l'objectiu sí (P139).
    for _ in range(3):
        _contribute(client, "pot-01", 100)

    body = _contribute(client, "pot-03", 3000)

    assert _changes(body) == [("xp-12", 100, "gain", "goal_achieved", "Objectiu assolit · Regal d'aniversari")]
    assert body["xp"]["total"] == 250


def test_xp10_a_pot_without_target_never_gives_the_goal(client: TestClient) -> None:
    # XP-10: Emergències no té objectiu.
    body = _contribute(client, "pot-02", 50000)

    assert [change[3] for change in _changes(body)] == ["contribution"]


def test_xp11_jumping_over_the_goal_also_reaches_it(client: TestClient) -> None:
    # XP-11: de 5000 a 10000, per sobre dels 8000; després ja hi és.
    first = _contribute(client, "pot-03", 5000)
    second = _contribute(client, "pot-03", 100)

    assert [change[3] for change in _changes(first)] == ["contribution", "goal_achieved"]
    assert [change[3] for change in _changes(second)] == ["contribution"]


# --- Perdre XP en retirar (US-23, criteri 7) -------------------------------------------


def test_xp12_a_withdrawal_within_seven_days_takes_the_xp_back() -> None:
    # XP-12: 6 dies, 23 h 59 min 59 s després de l'aportació.
    seed, repositories = _memory()
    contribute(DEMO_USER_ID, "pot-01", 3000, *repositories, *_auto(seed), now=T0)
    later = T0 + timedelta(days=7) - timedelta(seconds=1)

    result = withdraw(DEMO_USER_ID, "pot-01", 1000, *repositories, now=later)

    [change] = result.xp.changes
    assert (change.id, change.amount, change.type, change.reason, change.concept, change.date) == (
        "xp-10",
        10,
        "loss",
        "withdrawal",
        "Retirada de Vacances",
        later,
    )
    assert result.xp.total == 120


def test_xp13_after_seven_days_exactly_nothing_is_taken() -> None:
    # XP-13: amb 7 dies o més ja no es resta.
    seed, repositories = _memory()
    contribute(DEMO_USER_ID, "pot-01", 3000, *repositories, *_auto(seed), now=T0)

    result = withdraw(DEMO_USER_ID, "pot-01", 1000, *repositories, now=T0 + timedelta(days=7))

    assert result.xp.changes == []
    assert result.xp.total == 130


def test_xp14_each_contribution_is_taken_back_only_once(client: TestClient) -> None:
    # XP-14: l'exemple de la història, 3 aportacions i 4 retirades → −10, −10, −10 i res.
    for _ in range(3):
        _contribute(client, "pot-01", 100)

    bodies = [_withdraw(client, "pot-01", 100) for _ in range(4)]

    assert [[change[1] for change in _changes(body)] for body in bodies] == [[10], [10], [10], []]
    assert bodies[-1]["xp"]["total"] == 120
    today = [entry for entry in _history(client) if entry.reason == XP_CONTRIBUTION and entry.seq > 8]
    assert len(today) == 3
    assert all(entry.reversed for entry in today)


def test_xp15_contributions_without_xp_are_skipped(client: TestClient) -> None:
    # XP-15: la quarta aportació no tenia XP, i es resta la tercera (P140).
    for _ in range(4):
        _contribute(client, "pot-01", 100)

    body = _withdraw(client, "pot-01", 100)

    assert [(change[1], change[2]) for change in _changes(body)] == [(10, "loss")]
    assert body["xp"]["total"] == 140
    assert next(entry for entry in _history(client) if entry.id == "xp-11").reversed


def test_xp16_a_withdrawal_only_looks_at_its_own_pot(client: TestClient) -> None:
    # XP-16: l'aportació d'avui és a Vacances, i la de Regal del seed és de fa més de 7 dies.
    _contribute(client, "pot-01", 3000)

    body = _withdraw(client, "pot-03", 1000)

    assert body["xp"] == {"changes": [], "total": 130, "level": 2, "levelUp": False}


def test_xp17_xp_never_go_below_zero() -> None:
    # XP-17: la funció pura de la resta.
    assert capped_loss(5, 10) == 5
    assert capped_loss(130, 10) == 10
    assert capped_loss(0, 10) == 0


# --- El que no dona XP i el tot o res (US-23, criteris 6 i 8) ---------------------------


def test_xp18_payments_and_exchanges_give_no_xp(client: TestClient) -> None:
    # XP-18: recarregar, enviar, demanar diners i canviar divises.
    responses = [
        client.post("/api/topups", json={"amount": 1000}),
        client.post("/api/transfers", json={"toUserId": "usr-02", "amount": 1000}),
        client.post("/api/money-requests", json={"toUserId": "usr-03", "amount": 1000, "concept": "Sopar"}),
        client.post("/api/subaccounts", json={"currency": "USD"}),
        client.post("/api/exchanges", json={"fromCurrency": "EUR", "toCurrency": "USD", "amount": 10000}),
    ]

    assert all(response.status_code == 201 for response in responses), [r.json() for r in responses]
    assert all("xp" not in response.json() for response in responses)
    assert _total(client) == 120
    assert len(_history(client)) == 8


def test_xp19_a_rejected_contribution_changes_no_xp(client: TestClient) -> None:
    # XP-19 (1): 1 cèntim més que el saldo.
    response = client.post("/api/pots/pot-01/contributions", json={"amount": 379522})

    assert response.status_code == 422
    assert _total(client) == 120
    assert len(_history(client)) == 8


@pytest.mark.memory_only
def test_xp19_a_failed_write_changes_no_xp(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    # XP-19 (2): falla l'escriptura de l'historial de la guardiola; es desfà tot.
    def fail(*args: object, **kwargs: object) -> None:
        raise RuntimeError("escriptura fallida")

    monkeypatch.setattr(PotRepository, "add_movement", fail)

    response = client.post("/api/pots/pot-01/contributions", json={"amount": 3000})

    assert response.status_code == 500
    assert _total(client) == 120
    assert len(_history(client)) == 8


@pytest.mark.memory_only
def test_xp19_a_failure_after_the_xp_undoes_the_xp(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    # XP-19 (3): falla l'última escriptura, la marca de l'objectiu, quan els XP ja s'havien escrit.
    def fail(*args: object, **kwargs: object) -> None:
        raise RuntimeError("escriptura fallida")

    monkeypatch.setattr(PotRepository, "set_goal_xp_awarded", fail)

    response = client.post("/api/pots/pot-03/contributions", json={"amount": 3000})

    assert response.status_code == 500
    assert _total(client) == 120
    assert len(_history(client)) == 8
    monkeypatch.undo()
    retried = _contribute(client, "pot-03", 3000)
    assert [change[0] for change in _changes(retried)] == ["xp-09", "xp-10"]


def test_xp20_four_contributions_at_once_give_xp_only_three_times(monkeypatch: pytest.MonkeyPatch) -> None:
    # XP-20. L'espera dins de l'escriptura del moviment obre la finestra entre llegir
    # l'historial i escriure-hi: sense el pany, totes quatre veurien menys de 3 aportacions.
    seed, repositories = _memory()
    original_add = MovementRepository.add

    def slow_add(self: MovementRepository, **kwargs: object):
        time.sleep(0.05)
        return original_add(self, **kwargs)

    monkeypatch.setattr(MovementRepository, "add", slow_add)
    barrier = threading.Barrier(4)

    def contribute_at_once() -> None:
        barrier.wait()
        contribute(DEMO_USER_ID, "pot-01", 100, *repositories, *_auto(seed), now=T0)

    threads = [threading.Thread(target=contribute_at_once) for _ in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert seed.pots[0].balance == 15400
    assert seed.users[DEMO_USER_ID].xp == 150
    assert len(seed.xp_entries) == 11


def test_xp22_the_values_come_from_the_config_file(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    # XP-22: els XP d'una aportació surten de `models/xp_rules.py`.
    monkeypatch.setattr(xp_rules, "CONTRIBUTION_XP", 20)

    body = _contribute(client, "pot-01", 3000)

    assert [change[1] for change in _changes(body)] == [20]
    assert body["xp"]["total"] == 140


def test_xp24_reset_restores_the_seed_xp(client: TestClient) -> None:
    # XP-24: després del reinici, l'objectiu de Regal es torna a poder guanyar.
    _contribute(client, "pot-03", 3000)

    client.post("/api/dev/reset")

    assert _total(client) == 120
    assert [entry.id for entry in _history(client)][-1] == "xp-01"
    assert len(_history(client)) == 8
    again = _contribute(client, "pot-03", 3000)
    assert [change[0] for change in _changes(again)] == ["xp-09", "xp-10"]


# --- Seed i model (§20.13) -------------------------------------------------------------


def test_seed_history_adds_up_to_the_seed_xp() -> None:
    # P146: l'usuari 1 té 120 XP i un historial que hi quadra; la resta, 0 XP i res.
    seed = build_seed(now=T0)
    entries = XpRepository(seed).list_by_user(DEMO_USER_ID)

    assert sum(entry.signed_amount for entry in entries) == seed.users[DEMO_USER_ID].xp == 120
    assert [entry.id for entry in entries] == [f"xp-0{n}" for n in range(8, 0, -1)]
    assert entries[-1].date.isoformat() == "2026-10-04T10:00:00+02:00"
    assert entries[0].date.isoformat() == "2026-10-24T18:30:00+02:00"
    assert all(not entry.reversed for entry in entries)
    assert all(user.xp == 0 for user_id, user in seed.users.items() if user_id != DEMO_USER_ID)
    assert not any(pot.goal_xp_awarded for pot in seed.pots)
    assert seed.next_xp_number == 9


@pytest.mark.parametrize(
    ("overrides", "error"),
    [
        ({"amount": 0}, ValueError),
        ({"amount": True}, TypeError),
        ({"type": "plus"}, ValueError),
        ({"reason": "topup"}, ValueError),
        ({"concept": ""}, ValueError),
        ({"date": T0.replace(tzinfo=None)}, ValueError),
        ({"reason": "first_pot", "reversed": True}, ValueError),
    ],
)
def test_xp_entry_rejects_invalid_values(overrides: dict, error: type[Exception]) -> None:
    fields = {
        "id": "xp-09",
        "user_id": DEMO_USER_ID,
        "amount": 10,
        "type": "gain",
        "reason": "contribution",
        "concept": "Aportació a Vacances",
        "date": T0,
        "seq": 9,
    }
    with pytest.raises(error):
        XpEntry(**{**fields, **overrides})
