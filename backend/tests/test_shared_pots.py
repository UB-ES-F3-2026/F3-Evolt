"""Tests de T32.2: guardioles compartides (docs/api.md §23).

Proves GC-01 a GC-38 de docs/proves-estalvi.md, més les regles de `pot_shares` i el model
`PotMember`. GC-32 a GC-34 són els XP (US-23, P186); GC-35, l'aportació automàtica (US-21,
P187); GC-36 és a `test_firestore.py`.

Executar des de backend/:  python -m pytest tests/test_shared_pots.py
"""

import threading
import time
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.data.seed import DEMO_IDENTIFIER, SEED_PASSWORD, SeedData
from app.main import create_app
from app.models import MADRID_TZ, MEMBER_ACTIVE, MEMBER_PENDING, TYPE_EXPENSE, TYPE_INCOME, Pot, PotMember, PotMovement
from app.repositories import AccountRepository, MovementRepository, PotRepository, UserRepository, XpRepository
from app.services import pot_service, topup_service
from app.services.errors import ApiError
from app.services.pot_service import leave_pot, withdraw
from app.services.pot_shares import contributed_by, ordered_members, saved_by

# T0 de docs/proves-estalvi.md.
T0 = datetime(2026, 11, 3, 10, 0, 0, tzinfo=MADRID_TZ)
DEMO, EMPTY, ALICIA, IZAN, MARTI = 1, 2, 3, 5, 8
LISBON = {
    "name": "Viatge a Lisboa",
    "target": 120000,
    "color": "teal",
    "shared": True,
    "inviteeIds": ["usr-05", "usr-03", "usr-08"],
}
SUMMARIES = {
    DEMO: {"id": "usr-01", "name": "Usuari demo", "username": "demo"},
    ALICIA: {"id": "usr-03", "name": "Alicia", "username": "aliciaa415"},
    IZAN: {"id": "usr-05", "name": "Izan", "username": "izanfarreny47"},
    MARTI: {"id": "usr-08", "name": "Martí", "username": "sudo-itramplay"},
}
POT_NOT_FOUND = {"code": "POT_NOT_FOUND", "message": "No s'ha trobat la guardiola."}
INVITATION_NOT_FOUND = {"code": "INVITATION_NOT_FOUND", "message": "Aquesta invitació ja no existeix."}
CREATOR_CANNOT_LEAVE = {"code": "CREATOR_CANNOT_LEAVE", "message": "Qui ha creat la guardiola no la pot abandonar."}
INVALID_INVITEES = {"code": "INVALID_INVITEES", "message": "Revisa els convidats."}
AUTO_CONTRIBUTION_NOT_ALLOWED = {
    "code": "AUTO_CONTRIBUTION_NOT_ALLOWED",
    "message": "Una guardiola compartida no pot tenir aportació automàtica.",
}
VALIDATION_BODY = {"code": "VALIDATION_ERROR", "message": "Les dades de la petició no són vàlides."}


@pytest.fixture(autouse=True)
def clock(monkeypatch: pytest.MonkeyPatch) -> datetime:
    """Rellotge a T0 a les guardioles i a les recàrregues de l'escenari."""
    for service in (pot_service, topup_service):
        monkeypatch.setattr(service, "now_madrid", lambda: T0)
    return T0


def _as(user_id: int) -> dict[str, str]:
    return {"X-User-Id": str(user_id)}


def _create(client: TestClient, body: dict, user_id: int = DEMO):
    return client.post("/api/pots", json=body, headers=_as(user_id))


def _accept(client: TestClient, user_id: int, pot_id: str = "pot-04"):
    return client.post(f"/api/pots/{pot_id}/accept", headers=_as(user_id))


def _reject(client: TestClient, user_id: int, pot_id: str = "pot-04"):
    return client.post(f"/api/pots/{pot_id}/reject", headers=_as(user_id))


def _leave(client: TestClient, user_id: int, pot_id: str = "pot-04"):
    return client.post(f"/api/pots/{pot_id}/leave", headers=_as(user_id))


def _contribute(client: TestClient, user_id: int, amount: int, pot_id: str = "pot-04"):
    return client.post(f"/api/pots/{pot_id}/contributions", json={"amount": amount}, headers=_as(user_id))


def _withdraw(client: TestClient, user_id: int, amount: int, pot_id: str = "pot-04"):
    return client.post(f"/api/pots/{pot_id}/withdrawals", json={"amount": amount}, headers=_as(user_id))


def _top_up(client: TestClient, user_id: int, amount: int) -> None:
    assert client.post("/api/topups", json={"amount": amount}, headers=_as(user_id)).status_code == 201


def _pots(client: TestClient, user_id: int) -> dict:
    response = client.get("/api/pots", headers=_as(user_id))
    assert response.status_code == 200
    return response.json()


def _lisbon_pot(client: TestClient, user_id: int) -> dict:
    return next(pot for pot in _pots(client, user_id)["items"] if pot["id"] == "pot-04")


def _home(client: TestClient, user_id: int) -> dict:
    return client.get("/api/home", headers=_as(user_id)).json()


def _history(client: TestClient, user_id: int, pot_id: str = "pot-04"):
    return client.get(f"/api/pots/{pot_id}/movements", headers=_as(user_id))


def _xp_total(client: TestClient, user_id: int) -> int:
    """El total d'XP desat: encara no surt a cap ruta de lectura (`GET /api/xp` és de la US-24)."""
    firestore = getattr(client.app.state, "firestore", None)
    if firestore is not None:
        from app.repositories.firestore import FirestoreUserRepository

        return FirestoreUserRepository(firestore).get(user_id).xp
    return UserRepository(client.app.state.seed).get(user_id).xp


def _xp_changes(body: dict) -> list[tuple[str, str, int, str]]:
    """Els canvis d'XP d'una resposta: (reason, type, amount, concept)."""
    return [(c["reason"], c["type"], c["amount"], c["concept"]) for c in body["xp"]["changes"]]


def _outbox(client: TestClient, to: str) -> list[dict]:
    return client.get("/api/dev/outbox", params={"to": to}).json()["messages"]


def _member(user_id: int, status: str = MEMBER_ACTIVE, contributed: int = 0, viewer: int = DEMO) -> dict:
    return {
        "user": SUMMARIES[user_id],
        "status": status,
        "contributed": contributed,
        "isCreator": user_id == DEMO,
        "isMe": user_id == viewer,
    }


def _rows(pot: dict) -> list[tuple[str, str, int]]:
    return [(row["user"]["id"], row["status"], row["contributed"]) for row in pot["members"]]


def _lisbon(client: TestClient) -> None:
    """Escenari Lisboa: pas 1 (crear), 2 (Izan i Alicia accepten), 3 (recàrregues) i 4 (aportacions)."""
    assert _create(client, LISBON).status_code == 201
    assert _accept(client, IZAN).status_code == 200
    assert _accept(client, ALICIA).status_code == 200
    _top_up(client, IZAN, 15000)
    _top_up(client, ALICIA, 10000)
    for user_id, amount in ((DEMO, 20000), (IZAN, 15000), (ALICIA, 10000)):
        assert _contribute(client, user_id, amount).status_code == 201


# --- Crear (§23.3) ----------------------------------------------------------------------


def test_gc01_create_a_shared_pot_with_three_invitees(client: TestClient) -> None:
    # GC-01 (criteris 1 i 2): qui la crea és l'únic membre; els convidats, pendents.
    response = _create(client, LISBON)

    assert response.status_code == 201
    assert response.json()["pot"] == {
        "id": "pot-04",
        "name": "Viatge a Lisboa",
        "balance": 0,
        "target": 120000,
        "color": "teal",
        "percentage": 0,
        "goalStatus": "in_progress",
        "shared": True,
        "isCreator": True,
        "myContribution": 0,
        "members": [
            _member(DEMO),
            _member(IZAN, MEMBER_PENDING),
            _member(ALICIA, MEMBER_PENDING),
            _member(MARTI, MEMBER_PENDING),
        ],
    }


def test_gc02_every_invitee_gets_a_notice(client: TestClient) -> None:
    # GC-02 (criteri 2, §23.9)
    _create(client, LISBON)

    for to in ("izan@evolt.test", "alicia@evolt.test", "marti@evolt.test"):
        [message] = _outbox(client, to)
        assert (message["type"], message["text"], message["channel"]) == (
            "pot_invitation",
            "Usuari demo et convida a la guardiola «Viatge a Lisboa».",
            "email",
        )
        assert {"code", "link"}.isdisjoint(message)


def test_gc03_the_invitee_sees_the_invitation_but_not_the_pot(client: TestClient) -> None:
    # GC-03 (§23.4): sense saldo ni membres.
    _create(client, LISBON)

    assert _pots(client, IZAN) == {
        "items": [],
        "invitations": [
            {
                "potId": "pot-04",
                "name": "Viatge a Lisboa",
                "target": 120000,
                "color": "teal",
                "from": SUMMARIES[DEMO],
                "date": "2026-11-03T10:00:00+01:00",
            }
        ],
    }


def test_gc04_the_creator_sees_the_new_pot_last(client: TestClient) -> None:
    # GC-04
    before = _pots(client, DEMO)["items"]
    _create(client, LISBON)

    body = _pots(client, DEMO)

    assert [pot["id"] for pot in body["items"]] == ["pot-01", "pot-02", "pot-03", "pot-04"]
    assert body["items"][:3] == before
    assert body["invitations"] == []


@pytest.mark.parametrize(
    "invitees",
    [["usr-02", "usr-03", "usr-04", "usr-05", "usr-06"]],
)
def test_gc10_more_than_four_invitees_creates_nothing(client: TestClient, invitees: list[str]) -> None:
    # GC-10 (US-32, assumptes): com a màxim 5 membres comptant qui la crea.
    response = _create(client, {**LISBON, "inviteeIds": invitees})

    assert (response.status_code, response.json()) == (
        422,
        {"code": "TOO_MANY_MEMBERS", "message": "Una guardiola compartida pot tenir com a màxim 5 membres."},
    )
    assert [pot["id"] for pot in _pots(client, DEMO)["items"]] == ["pot-01", "pot-02", "pot-03"]
    assert _outbox(client, "izan@evolt.test") == []


def test_gc11_invalid_invitees_create_nothing(client: TestClient) -> None:
    # GC-11 (P179): cap convidat, repetit, el mateix usuari, inexistent o pendent de verificar.
    registered = client.post(
        "/api/auth/register", json={"identifier": "nou@evolt.test", "password": "Platja2026", "acceptedTerms": True}
    )
    assert (registered.status_code, registered.json()["status"]) == (201, "pending")
    # El compte pendent és usr-10, el primer després dels 9 del seed.
    cases = [[], None, ["usr-05", "usr-05"], ["usr-01"], ["usr-99"], ["usr-10"]]

    responses = [_create(client, {**LISBON, "inviteeIds": invitees}) for invitees in cases]

    assert [(r.status_code, r.json()) for r in responses] == [(422, INVALID_INVITEES)] * len(cases)
    assert [pot["id"] for pot in _pots(client, DEMO)["items"]] == ["pot-01", "pot-02", "pot-03"]


@pytest.mark.parametrize(
    "changes",
    [
        {"shared": "sí"},
        {"inviteeIds": "usr-05"},
        {"inviteeIds": [5]},
        {"shared": False, "inviteeIds": ["usr-05"]},
    ],
)
def test_gc12_a_badly_formed_share_is_a_validation_error(client: TestClient, changes: dict) -> None:
    # GC-12 (§23.3, pas 1)
    response = _create(client, {**LISBON, **changes})

    assert (response.status_code, response.json()) == (422, VALIDATION_BODY)


def test_gc13_the_name_is_checked_before_the_invitees(client: TestClient) -> None:
    # GC-13 (§23.3, ordre de les validacions)
    response = _create(
        client, {**LISBON, "name": "  ", "inviteeIds": ["usr-02", "usr-03", "usr-04", "usr-05", "usr-06"]}
    )

    assert (response.status_code, response.json()["code"]) == (422, "INVALID_POT_NAME")


def test_gc14_a_normal_pot_has_the_values_of_a_not_shared_one(client: TestClient) -> None:
    # GC-14 (§23.1)
    response = _create(client, {"name": "Viatge", "target": 30000, "color": "teal"})

    body = response.json()["pot"]
    assert response.status_code == 201
    assert (body["shared"], body["isCreator"], body["myContribution"], body["members"]) == (False, True, None, None)
    assert _pots(client, DEMO)["invitations"] == []


# --- Acceptar i rebutjar (§23.5) --------------------------------------------------------


def test_gc05_accepting_makes_the_invitee_a_member(client: TestClient) -> None:
    # GC-05 (criteri 3): just després de qui l'ha creada.
    _create(client, LISBON)

    response = _accept(client, IZAN)

    assert response.status_code == 200
    pot = response.json()["pot"]
    assert (pot["isCreator"], pot["myContribution"]) == (False, 0)
    assert pot["members"] == [
        _member(DEMO, viewer=IZAN),
        _member(IZAN, viewer=IZAN),
        _member(ALICIA, MEMBER_PENDING, viewer=IZAN),
        _member(MARTI, MEMBER_PENDING, viewer=IZAN),
    ]
    listed = _pots(client, IZAN)
    assert ([item["id"] for item in listed["items"]], listed["invitations"]) == (["pot-04"], [])


def test_gc05_members_are_listed_in_the_order_they_accepted(client: TestClient) -> None:
    # §23.2 (P178): Alicia accepta abans que Izan, encara que la van convidar després.
    _create(client, LISBON)
    _accept(client, ALICIA)
    _accept(client, IZAN)

    assert [row[0] for row in _rows(_lisbon_pot(client, DEMO))] == ["usr-01", "usr-03", "usr-05", "usr-08"]


def test_gc06_an_answered_invitation_no_longer_exists(client: TestClient) -> None:
    # GC-06
    _create(client, LISBON)
    _accept(client, IZAN)

    again, rejected = _accept(client, IZAN), _reject(client, IZAN)

    assert [(r.status_code, r.json()) for r in (again, rejected)] == [(404, INVITATION_NOT_FOUND)] * 2


def test_gc07_rejecting_removes_the_invitee_and_tells_the_creator(client: TestClient) -> None:
    # GC-07 (criteri 3, §23.9)
    _create(client, LISBON)

    response = _reject(client, MARTI)

    assert (response.status_code, response.json()) == (200, {"status": "ok"})
    [notice] = _outbox(client, DEMO_IDENTIFIER)
    assert (notice["type"], notice["text"]) == ("pot_invitation_rejected", "Martí no s'ha afegit a «Viatge a Lisboa».")
    assert "usr-08" not in [row[0] for row in _rows(_lisbon_pot(client, DEMO))]
    assert _pots(client, MARTI)["invitations"] == []


def test_gc38_with_savings_off_the_invitation_arrives_without_its_notices(client: TestClient) -> None:
    # GC-38 (US-38, §22.7): desactivar «Estalvi» només canvia la bústia.
    for user_id in (DEMO, MARTI):
        client.post("/api/profile/notifications", json={"savings": False}, headers=_as(user_id))

    assert _create(client, LISBON).status_code == 201
    assert _outbox(client, "marti@evolt.test") == []
    assert [row["potId"] for row in _pots(client, MARTI)["invitations"]] == ["pot-04"]

    assert _reject(client, MARTI).status_code == 200
    assert _outbox(client, DEMO_IDENTIFIER) == []
    assert _pots(client, MARTI)["invitations"] == []


@pytest.mark.parametrize("pot_id", ["pot-01", "pot-99", "abc"])
def test_gc08_without_an_invitation_the_answer_is_always_the_same(client: TestClient, pot_id: str) -> None:
    # GC-08: el mateix cos si la guardiola existeix, si no existeix o si l'id és qualsevol cosa.
    response = _accept(client, EMPTY, pot_id)

    assert (response.status_code, response.json()) == (404, INVITATION_NOT_FOUND)


def test_gc09_a_pending_invitee_cannot_use_the_pot(client: TestClient) -> None:
    # GC-09 (§23.6): per a un convidat pendent, la guardiola no existeix.
    _create(client, LISBON)
    _top_up(client, IZAN, 1000)

    responses = [
        _contribute(client, IZAN, 100),
        _withdraw(client, IZAN, 100),
        _history(client, IZAN),
        _leave(client, IZAN),
    ]

    assert [(r.status_code, r.json()) for r in responses] == [(404, POT_NOT_FOUND)] * 4
    assert _contribute(client, EMPTY, 100, "pot-01").json() == POT_NOT_FOUND


# --- Aportar, retirar i abandonar (§23.6 i §23.7) --------------------------------------


def test_gc15_the_creator_sees_each_member_contribution(client: TestClient) -> None:
    # GC-15 (criteri 4): la suma dels `contributed` és el saldo.
    _lisbon(client)

    pot = _lisbon_pot(client, DEMO)

    assert (pot["balance"], pot["percentage"], pot["goalStatus"], pot["myContribution"]) == (
        45000,
        38,
        "in_progress",
        20000,
    )
    assert _rows(pot) == [
        ("usr-01", "member", 20000),
        ("usr-05", "member", 15000),
        ("usr-03", "member", 10000),
        ("usr-08", "pending", 0),
    ]
    assert sum(row["contributed"] for row in pot["members"]) == pot["balance"]


def test_gc16_each_member_sees_their_own_contribution(client: TestClient) -> None:
    # GC-16
    _lisbon(client)

    pot = _lisbon_pot(client, IZAN)

    assert (pot["isCreator"], pot["myContribution"]) == (False, 15000)
    assert [row["user"]["id"] for row in pot["members"] if row["isMe"]] == ["usr-05"]


def test_gc17_total_saved_counts_only_my_share(client: TestClient) -> None:
    # GC-17 (P184, §23.8)
    _lisbon(client)

    home = _home(client, DEMO)

    assert (home["balance"], home["totalSaved"]) == (359521, 50000)
    assert home["balance"] + home["totalSaved"] == 409521


def test_gc18_withdrawing_more_than_my_contribution_changes_nothing(client: TestClient) -> None:
    # GC-18 (criteri 6, P182)
    _lisbon(client)
    before = (_home(client, DEMO), _history(client, DEMO).json())

    response = _withdraw(client, DEMO, 25000)

    assert (response.status_code, response.json()) == (
        422,
        {
            "code": "WITHDRAWAL_OVER_CONTRIBUTION",
            "message": "Només pots retirar el que has aportat.",
            "details": {"contributed": 20000},
        },
    )
    assert (_home(client, DEMO), _history(client, DEMO).json()) == before


def test_gc19_withdrawing_exactly_my_contribution(client: TestClient) -> None:
    # GC-19 (§23.6): permès, i deixa el que he aportat a 0.
    _lisbon(client)

    response = _withdraw(client, DEMO, 20000)

    body = response.json()
    assert response.status_code == 201
    assert (body["balance"], body["pot"]["balance"], body["pot"]["percentage"], body["pot"]["myContribution"]) == (
        379521,
        25000,
        21,
        0,
    )


def test_gc20_with_nothing_contributed_any_withdrawal_is_too_much(client: TestClient) -> None:
    # GC-20
    _lisbon(client)
    _withdraw(client, DEMO, 20000)

    response = _withdraw(client, DEMO, 100)

    assert (response.status_code, response.json()["details"]) == (422, {"contributed": 0})


def test_gc21_leaving_gives_back_my_contribution(client: TestClient) -> None:
    # GC-21 (criteri 7, §23.7)
    _lisbon(client)

    response = _leave(client, IZAN)

    # Els XP d'abandonar són de GC-34.
    body = {key: value for key, value in response.json().items() if key != "xp"}
    assert (response.status_code, body) == (
        200,
        {
            "balance": 15000,
            "movement": {
                "id": "mov-36",
                "amount": 15000,
                "concept": "Retirada de Viatge a Lisboa",
                "date": "2026-11-03T10:00:00+01:00",
                "type": "income",
                "icon": "savings",
                "counterparty": None,
                "status": "completed",
                "reference": "EVT-000036",
                "fx": None,
                "commission": None,
                "category": None,
            },
        },
    )
    pot = _lisbon_pot(client, DEMO)
    assert (pot["balance"], pot["percentage"]) == (30000, 25)
    assert _rows(pot) == [("usr-01", "member", 20000), ("usr-03", "member", 10000), ("usr-08", "pending", 0)]
    assert _pots(client, IZAN)["items"] == []
    latest = _history(client, DEMO).json()["items"][0]
    assert (latest["concept"], latest["amount"], latest["type"]) == ("Retirada", 15000, "expense")


def test_gc22_who_has_left_cannot_use_the_pot(client: TestClient) -> None:
    # GC-22
    _lisbon(client)
    _leave(client, IZAN)

    responses = [_contribute(client, IZAN, 100), _leave(client, IZAN)]

    assert [(r.status_code, r.json()) for r in responses] == [(404, POT_NOT_FOUND)] * 2


@pytest.mark.parametrize("pot_id", ["pot-04", "pot-01"])
def test_gc23_the_creator_cannot_leave(client: TestClient, pot_id: str) -> None:
    # GC-23 (criteri 8): ni de la compartida ni d'una normal.
    _lisbon(client)
    before = (_home(client, DEMO), _pots(client, DEMO))

    response = _leave(client, DEMO, pot_id)

    assert (response.status_code, response.json()) == (422, CREATOR_CANNOT_LEAVE)
    assert (_home(client, DEMO), _pots(client, DEMO)) == before


def test_gc24_leaving_without_contributing_moves_no_money(client: TestClient) -> None:
    # GC-24
    _create(client, LISBON)
    _accept(client, IZAN)

    response = _leave(client, IZAN)

    assert (response.status_code, response.json()) == (
        200,
        {"balance": 0, "movement": None, "xp": {"changes": [], "total": 0, "level": 1, "levelUp": False}},
    )
    assert _home(client, IZAN)["lastMovements"] == []
    assert _history(client, DEMO).json() == {"items": []}
    assert "usr-05" not in [row[0] for row in _rows(_lisbon_pot(client, DEMO))]


def test_gc25_a_pending_invitee_cannot_leave(client: TestClient) -> None:
    # GC-25
    _lisbon(client)

    assert (_leave(client, MARTI).status_code, _leave(client, MARTI).json()) == (404, POT_NOT_FOUND)


def test_gc26_another_member_contribution_does_not_change_my_numbers(client: TestClient) -> None:
    # GC-26 (P184)
    _lisbon(client)
    before = _home(client, DEMO)

    _top_up(client, IZAN, 500)
    assert _contribute(client, IZAN, 500).status_code == 201

    after = _home(client, DEMO)
    assert (after["balance"], after["totalSaved"]) == (before["balance"], before["totalSaved"])


def test_gc27_every_member_sees_the_whole_history(client: TestClient) -> None:
    # GC-27 (§23.8): les entrades de tots els membres.
    _lisbon(client)

    items = _history(client, ALICIA).json()["items"]

    assert [(i["concept"], i["type"], i["amount"]) for i in items] == [
        ("Aportació", "income", 10000),
        ("Aportació", "income", 15000),
        ("Aportació", "income", 20000),
    ]
    assert sum(item["amount"] for item in items) == 45000


def test_each_member_sees_only_their_own_movements(client: TestClient) -> None:
    # Criteri 9 (§23.8): la teva aportació només surt als teus moviments.
    _lisbon(client)

    concepts = [movement["concept"] for movement in _home(client, IZAN)["lastMovements"]]

    assert concepts == ["Aportació a Viatge a Lisboa", "Recàrrega"]


# --- Tot o res i alhora ------------------------------------------------------------------


def _memory_state(seed: SeedData) -> tuple:
    return (
        {user_id: account.balance for user_id, account in seed.accounts.items()},
        [(pot.id, pot.balance) for pot in seed.pots],
        [movement.id for movement in seed.movements],
        [entry.id for entry in seed.pot_movements],
        sorted((member.pot_id, member.user_id, member.status) for member in seed.pot_members),
        len(seed.outbox),
        seed.next_pot_number,
        [(entry.id, entry.reversed) for entry in seed.xp_entries],
        {user_id: user.xp for user_id, user in seed.users.items()},
    )


@pytest.mark.memory_only
@pytest.mark.parametrize(
    "repository, write",
    [
        (MovementRepository, "add"),
        (PotRepository, "add_movement"),
        (AccountRepository, "set_balance"),
        (PotRepository, "set_balance"),
        (PotRepository, "remove_member"),
        (XpRepository, "add"),
        (XpRepository, "set_reversed"),
        (UserRepository, "set_xp"),
    ],
)
def test_gc28_an_error_halfway_through_leaving_changes_nothing(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, repository: type, write: str
) -> None:
    # GC-28 (criteri 9): cadascuna de les escriptures d'abandonar, de la primera a l'última,
    # també les dels XP (P186).
    _lisbon(client)
    seed = client.app.state.seed
    before = _memory_state(seed)

    def fail(*args: object, **kwargs: object) -> None:
        raise RuntimeError("escriptura fallida")

    monkeypatch.setattr(repository, write, fail)
    response = _leave(client, IZAN)

    assert (response.status_code, response.json()["code"]) == (500, "INTERNAL_ERROR")
    assert _memory_state(seed) == before


@pytest.mark.memory_only
def test_gc29_an_error_with_the_second_invitee_creates_nothing(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    # GC-29 (§23.3, tot o res): la guardiola, els convidats i els avisos van junts.
    seed = client.app.state.seed
    before = _memory_state(seed)
    original = PotRepository.add_member
    calls: list[int] = []

    def fail_on_the_second_invitee(self: PotRepository, **kwargs: object):
        calls.append(1)
        if len(calls) == 3:  # qui la crea, Izan i Alicia
            raise RuntimeError("escriptura fallida")
        return original(self, **kwargs)

    monkeypatch.setattr(PotRepository, "add_member", fail_on_the_second_invitee)
    response = _create(client, LISBON)

    assert (response.status_code, response.json()["code"]) == (500, "INTERNAL_ERROR")
    assert _memory_state(seed) == before
    assert _pots(client, IZAN) == {"items": [], "invitations": []}


@pytest.mark.memory_only
def test_gc30_withdrawing_and_leaving_at_once_never_pay_twice(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    # GC-30 (§23.6, alhora): s'apliquen una darrere l'altra.
    _lisbon(client)
    seed = client.app.state.seed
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
    )
    barrier = threading.Barrier(2)
    outcomes: list[str] = []

    def run(operation) -> None:
        barrier.wait()
        try:
            operation()
            outcomes.append("ok")
        except ApiError as error:
            outcomes.append(error.code)

    operations = [
        lambda: withdraw(IZAN, "pot-04", 15000, *repositories, now=T0),
        lambda: leave_pot(IZAN, "pot-04", *repositories, now=T0),
    ]
    threads = [threading.Thread(target=run, args=(operation,)) for operation in operations]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    # Les dues acaben: una altra excepció mataria el fil sense sortir a `outcomes`.
    assert len(outcomes) == 2 and "ok" in outcomes
    assert seed.accounts[IZAN].balance == 15000
    assert next(pot for pot in seed.pots if pot.id == "pot-04").balance == 30000


# --- XP (§23.6, §23.7 i §23.12, P186) ----------------------------------------------------


def test_gc32_the_member_who_reaches_the_goal_gets_its_xp(client: TestClient) -> None:
    # GC-32 (criteri 5): l'aportació dona XP a qui aporta, i l'objectiu, a qui hi arriba.
    _lisbon(client)
    _top_up(client, ALICIA, 50000)
    _top_up(client, ALICIA, 25000)

    body = _contribute(client, ALICIA, 75000).json()

    assert body["pot"]["balance"] == 120000
    assert _xp_changes(body) == [
        ("contribution", "gain", 10, "Aportació a Viatge a Lisboa"),
        ("goal_achieved", "gain", 100, "Objectiu assolit · Viatge a Lisboa"),
    ]
    assert body["xp"]["total"] == 120
    assert (_xp_total(client, DEMO), _xp_total(client, IZAN)) == (130, 10)

    _top_up(client, IZAN, 1000)
    later = _contribute(client, IZAN, 1000).json()

    assert (_xp_changes(later), later["xp"]["total"]) == (
        [("contribution", "gain", 10, "Aportació a Viatge a Lisboa")],
        20,
    )


def test_gc33_withdrawing_takes_away_only_my_own_contribution_xp(client: TestClient) -> None:
    # GC-33 (P140 i P186): mai la d'un altre membre, encara que sigui de la mateixa hora.
    _lisbon(client)

    response = _withdraw(client, IZAN, 1000)

    assert response.status_code == 201
    assert _xp_changes(response.json()) == [("withdrawal", "loss", 10, "Retirada de Viatge a Lisboa")]
    assert response.json()["xp"]["total"] == 0
    assert (_xp_total(client, DEMO), _xp_total(client, ALICIA)) == (130, 10)


def test_gc34_leaving_takes_away_my_last_contribution_xp(client: TestClient) -> None:
    # GC-34 (§23.7): abandonar compta com una retirada de `myContribution`.
    _lisbon(client)

    response = _leave(client, IZAN)

    assert response.status_code == 200
    assert response.json()["xp"] == {
        "changes": [
            {
                "id": "xp-12",
                "amount": 10,
                "type": "loss",
                "reason": "withdrawal",
                "concept": "Retirada de Viatge a Lisboa",
                "date": "2026-11-03T10:00:00+01:00",
            }
        ],
        "total": 0,
        "level": 1,
        "levelUp": False,
    }
    assert (_xp_total(client, DEMO), _xp_total(client, ALICIA)) == (130, 10)


def test_gc34_leaving_seven_days_later_takes_away_no_xp(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    # GC-34 amb la regla de la P140: l'aportació d'Izan ja fa 7 dies.
    _lisbon(client)
    monkeypatch.setattr(pot_service, "now_madrid", lambda: T0 + timedelta(days=7))

    response = _leave(client, IZAN)

    assert (response.status_code, response.json()["balance"]) == (200, 15000)
    assert response.json()["xp"] == {"changes": [], "total": 10, "level": 1, "levelUp": False}


def test_gc35_a_shared_pot_cannot_have_an_automatic_contribution(client: TestClient) -> None:
    # GC-35 (P187, §23.6): ni qui l'ha creada ni un membre en poden programar cap.
    _lisbon(client)
    body = {"amount": 1000, "frequency": "monthly", "day": 1}

    for user_id in (DEMO, IZAN):
        scheduled = client.post("/api/pots/pot-04/auto-contribution", json=body, headers=_as(user_id))
        read = client.get("/api/pots/pot-04/auto-contribution", headers=_as(user_id))

        assert (scheduled.status_code, scheduled.json()) == (422, AUTO_CONTRIBUTION_NOT_ALLOWED)
        assert (read.status_code, read.json()) == (200, {"autoContribution": None})


@pytest.mark.parametrize("action", ["pause", "resume", "edit", "delete"])
def test_gc35_a_shared_pot_has_no_plan_to_manage(client: TestClient, action: str) -> None:
    # GC-35 amb la US-41 (§19.4, §19.5, §23.6): la guardiola existeix per als membres, l'aportació no.
    _lisbon(client)
    body = {"amount": 1000, "frequency": "monthly", "day": 1} if action == "edit" else None

    for user_id in (DEMO, IZAN):
        response = client.post(f"/api/pots/pot-04/auto-contribution/{action}", json=body, headers=_as(user_id))

        assert (response.status_code, response.json()["code"]) == (404, "AUTO_CONTRIBUTION_NOT_FOUND")


def test_gc37_leaving_with_nothing_contributed_takes_away_no_xp(client: TestClient) -> None:
    # GC-37 (P186, decisió del PO del 5/12): abandonar només resta XP si torna diners.
    _lisbon(client)
    _top_up(client, IZAN, 1000)
    assert _contribute(client, IZAN, 1000).status_code == 201
    withdrawn = _withdraw(client, IZAN, 16000).json()
    assert (_xp_changes(withdrawn), withdrawn["xp"]["total"]) == (
        [("withdrawal", "loss", 10, "Retirada de Viatge a Lisboa")],
        10,
    )

    response = _leave(client, IZAN)

    assert response.status_code == 200
    assert response.json() == {
        "balance": 16000,
        "movement": None,
        "xp": {"changes": [], "total": 10, "level": 1, "levelUp": False},
    }
    assert _xp_total(client, IZAN) == 10


def test_p186_being_a_member_does_not_take_away_the_first_pot_xp(client: TestClient) -> None:
    # P186 (§23.12): «Primera guardiola» només compta les que l'usuari ha creat.
    _lisbon(client)

    response = _create(client, {"name": "Bici"}, IZAN)

    assert response.status_code == 201
    assert _xp_changes(response.json()) == [("first_pot", "gain", 50, "Primera guardiola")]
    assert response.json()["xp"]["total"] == 60


def test_p186_a_shared_pot_can_be_the_first_pot(client: TestClient) -> None:
    # P186 (§23.12): les compartides també compten com a primera guardiola.
    response = _create(client, {**LISBON, "inviteeIds": ["usr-05"]}, EMPTY)

    assert response.status_code == 201
    assert _xp_changes(response.json()) == [("first_pot", "gain", 50, "Primera guardiola")]
    assert response.json()["xp"]["total"] == 50


def test_gc31_reset_removes_shared_pots_and_invitations(client: TestClient) -> None:
    # GC-31 (§23.8)
    _create(client, LISBON)
    _reject(client, MARTI)

    assert client.post("/api/dev/reset").status_code == 200

    assert [pot["id"] for pot in _pots(client, DEMO)["items"]] == ["pot-01", "pot-02", "pot-03"]
    assert _pots(client, IZAN) == {"items": [], "invitations": []}


@pytest.mark.parametrize("route", ["accept", "reject", "leave"])
def test_the_new_routes_need_a_session(monkeypatch: pytest.MonkeyPatch, route: str) -> None:
    # §23: rutes protegides (§8.2).
    monkeypatch.setenv("ALLOW_X_USER_ID", "false")

    with TestClient(create_app()) as strict:
        response = strict.post(f"/api/pots/pot-01/{route}")
        login = strict.post("/api/auth/login", json={"identifier": DEMO_IDENTIFIER, "password": SEED_PASSWORD})
        with_token = strict.post(
            f"/api/pots/pot-01/{route}", headers={"Authorization": f"Bearer {login.json()['token']}"}
        )

    assert (response.status_code, response.json()["code"]) == (401, "UNAUTHENTICATED")
    # Amb sessió ja passa a les regles: pot-01 no és cap invitació, i l'usuari 1 l'ha creada.
    assert with_token.json()["code"] in {"INVITATION_NOT_FOUND", "CREATOR_CANNOT_LEAVE"}


# --- Regles de `pot_shares` i model (§23.12) ---------------------------------------------


def _entry(number: int, amount: int, type: str, user_id: int | None) -> PotMovement:
    return PotMovement(
        id=f"pmov-{number:02d}",
        pot_id="pot-04",
        amount=amount,
        concept="x",
        date=T0,
        type=type,
        seq=number,
        user_id=user_id,
    )


def test_contributed_counts_only_the_entries_of_that_user() -> None:
    pot = Pot(id="pot-04", user_id=DEMO, name="Viatge", balance=25000, target=None, color="teal", shared=True)
    entries = [
        _entry(1, 20000, TYPE_INCOME, DEMO),
        _entry(2, 15000, TYPE_INCOME, IZAN),
        _entry(3, 15000, TYPE_EXPENSE, IZAN),
        # Sense `user_id`: una entrada d'abans, de qui va crear la guardiola.
        _entry(4, 5000, TYPE_INCOME, None),
    ]

    assert (contributed_by(entries, pot, DEMO), contributed_by(entries, pot, IZAN)) == (25000, 0)
    assert saved_by(pot, entries, DEMO) == 25000
    assert saved_by(Pot(id="pot-01", user_id=DEMO, name="V", balance=900, target=None, color="blue"), [], DEMO) == 900


def test_members_order_creator_then_accepted_then_pending() -> None:
    def row(user_id: int, status: str, seq: int) -> PotMember:
        return PotMember(
            pot_id="pot-04",
            user_id=user_id,
            status=status,
            invited_at=T0,
            joined_at=T0 if status == MEMBER_ACTIVE else None,
            seq=seq,
        )

    members = [
        row(MARTI, MEMBER_PENDING, 4),
        row(ALICIA, MEMBER_ACTIVE, 6),
        row(DEMO, MEMBER_ACTIVE, 1),
        row(IZAN, MEMBER_ACTIVE, 5),
    ]

    assert [m.user_id for m in ordered_members(members, DEMO)] == [DEMO, IZAN, ALICIA, MARTI]


def test_a_pending_member_has_no_join_date() -> None:
    with pytest.raises(ValueError):
        PotMember(pot_id="pot-04", user_id=IZAN, status=MEMBER_PENDING, invited_at=T0, joined_at=T0, seq=1)
    with pytest.raises(ValueError):
        PotMember(pot_id="pot-04", user_id=IZAN, status="left", invited_at=T0, joined_at=None, seq=1)
