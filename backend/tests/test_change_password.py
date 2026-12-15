"""Tests de T37.1: POST /api/profile/password (docs/api.md §22.5, P169–P171).

Proves CC-01 a CC-13 de docs/proves-perfil.md (US-37). Tots passen per l'API,
així que també corren amb `TEST_STORAGE=firestore`.

Executar des de backend/:  python -m pytest tests/test_change_password.py
"""

from collections.abc import Iterator
from datetime import datetime
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

from app.data.seed import DEMO_IDENTIFIER, MADRID_TZ, SEED_PASSWORD
from app.main import create_app
from app.services import password_change_service, password_reset_service, session_service

# T0 de docs/proves-perfil.md. El rellotge fix fa que cap sessió caduqui per
# inactivitat (5 minuts, §8.1) encara que la suite vagi lenta.
T0 = datetime(2026, 11, 28, 10, 0, 0, tzinfo=MADRID_TZ)
NEW_PASSWORD = "Platja2026"
WRONG_PASSWORD = "Dolenta1"
CHANGED_TEXT = "La contrasenya d'Evolt s'ha canviat. Si no has estat tu, recupera-la amb «He oblidat la contrasenya»."
WRONG_BODY = {"code": "WRONG_CURRENT_PASSWORD", "message": "La contrasenya actual no és correcta."}
TOO_MANY_BODY = {"code": "TOO_MANY_PASSWORD_ATTEMPTS", "message": "La sessió s'ha tancat per massa intents."}


@pytest.fixture(autouse=True)
def _fixed_clock(monkeypatch) -> None:
    for service in (session_service, password_change_service, password_reset_service):
        monkeypatch.setattr(service, "now_madrid", lambda: T0)


def _login(client: TestClient, password: str = SEED_PASSWORD):
    return client.post("/api/auth/login", json={"identifier": DEMO_IDENTIFIER, "password": password})


def _session(client: TestClient, password: str = SEED_PASSWORD) -> dict[str, str]:
    response = _login(client, password)
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['token']}"}


def _change(client: TestClient, headers: dict[str, str], current: object, new: object):
    return client.post(
        "/api/profile/password",
        json={"currentPassword": current, "newPassword": new},
        headers=headers,
    )


def _outbox(client: TestClient) -> list[dict]:
    return client.get("/api/dev/outbox", params={"to": DEMO_IDENTIFIER}).json()["messages"]


def _changed_notices(client: TestClient) -> list[dict]:
    return [m for m in _outbox(client) if m["type"] == "password_changed"]


# --- Canvi correcte (US-37, criteris 6 i 7) -------------------------------------------


def test_cc01_change_password_returns_ok(client):
    a = _session(client)
    _session(client)

    response = _change(client, a, SEED_PASSWORD, NEW_PASSWORD)

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_cc02_this_session_stays_open_and_the_others_close(client):
    a = _session(client)
    b = _session(client)

    assert _change(client, a, SEED_PASSWORD, NEW_PASSWORD).status_code == 200

    assert client.get("/api/home", headers=a).status_code == 200
    response_b = client.get("/api/home", headers=b)
    assert response_b.status_code == 401
    assert response_b.json()["code"] == "UNAUTHENTICATED"


def test_cc03_login_works_with_the_new_password_and_not_the_old(client):
    a = _session(client)
    assert _change(client, a, SEED_PASSWORD, NEW_PASSWORD).status_code == 200

    assert _login(client, NEW_PASSWORD).status_code == 200
    old = _login(client, SEED_PASSWORD)
    assert old.status_code == 401
    assert old.json()["code"] == "INVALID_CREDENTIALS"


def test_cc04_security_notice_arrives_in_the_outbox(client):
    a = _session(client)
    assert _change(client, a, SEED_PASSWORD, NEW_PASSWORD).status_code == 200

    notices = _changed_notices(client)
    assert len(notices) == 1
    notice = notices[0]
    assert notice["channel"] == "email"
    assert notice["text"] == CHANGED_TEXT
    assert notice.get("code") is None
    assert notice.get("link") is None
    for message in _outbox(client):
        assert NEW_PASSWORD not in message["text"]
        assert SEED_PASSWORD not in message["text"]


# --- Errors (US-37, criteris 3 i 4) ---------------------------------------------------


@pytest.mark.parametrize("weak", ["platja2026", "Platja", "PlatjaNova"])
def test_cc05_weak_new_password_is_rejected_and_nothing_changes(client, weak):
    a = _session(client)

    response = _change(client, a, SEED_PASSWORD, weak)

    assert response.status_code == 422
    assert response.json() == {
        "code": "WEAK_PASSWORD",
        "message": "La contrasenya ha de tenir 8 caràcters, una majúscula i un número.",
    }
    assert _login(client, SEED_PASSWORD).status_code == 200
    assert _changed_notices(client) == []


def test_cc06_wrong_current_password_changes_nothing(client):
    a = _session(client)

    response = _change(client, a, WRONG_PASSWORD, NEW_PASSWORD)

    assert response.status_code == 422
    assert response.json() == WRONG_BODY
    assert _login(client, SEED_PASSWORD).status_code == 200
    assert _login(client, NEW_PASSWORD).status_code == 401
    assert _changed_notices(client) == []


def test_cc07_policy_is_checked_before_the_current_password_and_does_not_count(client):
    a = _session(client)

    response = _change(client, a, WRONG_PASSWORD, "platja")

    assert response.status_code == 422
    assert response.json()["code"] == "WEAK_PASSWORD"
    # No compta com a error: després de 5 WEAK_PASSWORD més, un error encara és el 1r.
    for _ in range(5):
        assert _change(client, a, WRONG_PASSWORD, "platja").status_code == 422
    assert _change(client, a, WRONG_PASSWORD, NEW_PASSWORD).json() == WRONG_BODY


def test_cc08_same_password_is_rejected(client):
    a = _session(client)

    response = _change(client, a, SEED_PASSWORD, SEED_PASSWORD)

    assert response.status_code == 422
    assert response.json() == {
        "code": "SAME_PASSWORD",
        "message": "La contrasenya nova ha de ser diferent de l'actual.",
    }
    assert _changed_notices(client) == []


@pytest.mark.parametrize(
    "body",
    [
        {"currentPassword": SEED_PASSWORD},
        {"currentPassword": 2026, "newPassword": NEW_PASSWORD},
        {"currentPassword": SEED_PASSWORD, "newPassword": "Platja2026" + "a" * 63},
        {"currentPassword": "E" * 73, "newPassword": NEW_PASSWORD},
    ],
    ids=["sense-newPassword", "currentPassword-numero", "nova-73-bytes", "actual-73-bytes"],
)
def test_cc09_malformed_body_is_a_validation_error(client, body):
    a = _session(client)

    response = client.post("/api/profile/password", json=body, headers=a)

    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert _login(client, SEED_PASSWORD).status_code == 200


# --- Errors seguits de la contrasenya actual (US-37, criteri 5; P171) -----------------


def test_cc10_fifth_wrong_current_password_closes_only_this_session(client):
    a = _session(client)
    b = _session(client)

    for _ in range(4):
        response = _change(client, a, WRONG_PASSWORD, NEW_PASSWORD)
        assert response.status_code == 422
        assert response.json() == WRONG_BODY
    fifth = _change(client, a, WRONG_PASSWORD, NEW_PASSWORD)

    assert fifth.status_code == 401
    assert fifth.json() == TOO_MANY_BODY
    home_a = client.get("/api/home", headers=a)
    assert home_a.status_code == 401
    assert home_a.json()["code"] == "UNAUTHENTICATED"
    assert client.get("/api/home", headers=b).status_code == 200
    assert _login(client, SEED_PASSWORD).status_code == 200


def test_cc10_counter_starts_again_after_the_session_closes(client):
    a = _session(client)
    for _ in range(5):
        _change(client, a, WRONG_PASSWORD, NEW_PASSWORD)

    c = _session(client)
    for _ in range(4):
        assert _change(client, c, WRONG_PASSWORD, NEW_PASSWORD).json() == WRONG_BODY
    assert _change(client, c, WRONG_PASSWORD, NEW_PASSWORD).json() == TOO_MANY_BODY


def test_cc11_counter_resets_when_the_current_password_is_correct(client):
    a = _session(client)

    for _ in range(4):
        assert _change(client, a, WRONG_PASSWORD, NEW_PASSWORD).status_code == 422
    assert _change(client, a, SEED_PASSWORD, SEED_PASSWORD).json()["code"] == "SAME_PASSWORD"
    responses = [_change(client, a, WRONG_PASSWORD, NEW_PASSWORD) for _ in range(4)]

    assert [r.status_code for r in responses] == [422, 422, 422, 422]
    assert all(r.json() == WRONG_BODY for r in responses)
    assert client.get("/api/home", headers=a).status_code == 200


def test_cc11_counter_resets_when_the_password_changes(client):
    a = _session(client)
    for _ in range(4):
        _change(client, a, WRONG_PASSWORD, NEW_PASSWORD)
    assert _change(client, a, SEED_PASSWORD, NEW_PASSWORD).status_code == 200

    responses = [_change(client, a, WRONG_PASSWORD, "Muntanya2026") for _ in range(4)]

    assert all(r.json() == WRONG_BODY for r in responses)


def test_cc11_counter_resets_when_the_password_is_recovered(client):
    """P171: també torna a zero quan la contrasenya canvia amb l'enllaç de la US-04."""
    a = _session(client)
    for _ in range(4):
        _change(client, a, WRONG_PASSWORD, NEW_PASSWORD)
    client.post("/api/auth/forgot-password", json={"identifier": DEMO_IDENTIFIER})
    link = next(m for m in _outbox(client) if m["type"] == "password_reset")["link"]
    token = parse_qs(urlsplit(link).query)["token"][0]
    assert client.post("/api/auth/reset-password", json={"token": token, "password": NEW_PASSWORD}).status_code == 200

    c = _session(client, NEW_PASSWORD)
    responses = [_change(client, c, WRONG_PASSWORD, "Muntanya2026") for _ in range(4)]

    assert all(r.json() == WRONG_BODY for r in responses)


@pytest.fixture
def strict_client(monkeypatch) -> Iterator[TestClient]:
    """App amb ALLOW_X_USER_ID=0, com al desplegament."""
    monkeypatch.setenv("ALLOW_X_USER_ID", "0")
    with TestClient(create_app()) as strict:
        yield strict


def test_cc12_without_session_is_unauthenticated(strict_client):
    response = strict_client.post(
        "/api/profile/password", json={"currentPassword": SEED_PASSWORD, "newPassword": NEW_PASSWORD}
    )

    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHENTICATED"


def test_cc12_unknown_token_is_unauthenticated(client):
    response = _change(client, {"Authorization": "Bearer no-existeix"}, SEED_PASSWORD, NEW_PASSWORD)

    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHENTICATED"


def test_cc13_wrong_current_passwords_do_not_count_for_the_login_lockout(client):
    a = _session(client)
    for _ in range(5):
        _change(client, a, WRONG_PASSWORD, NEW_PASSWORD)

    assert _login(client, SEED_PASSWORD).status_code == 200
    # I al revés: 4 errors de login no sumen als de canviar la contrasenya.
    for _ in range(4):
        assert _login(client, WRONG_PASSWORD).status_code == 401
    c = _session(client)
    assert _change(client, c, WRONG_PASSWORD, NEW_PASSWORD).json() == WRONG_BODY
