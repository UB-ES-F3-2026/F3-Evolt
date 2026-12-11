"""Tests de T38.1: preferències de notificacions (docs/api.md §22.6 i §22.7, P172–P174).

Proves NT-01 a NT-12 de docs/proves-perfil.md (US-38). Tots passen per l'API,
així que també corren amb `TEST_STORAGE=firestore`.

Executar des de backend/:  python -m pytest tests/test_notification_preferences.py
"""

from collections.abc import Iterator
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.data.seed import DEMO_IDENTIFIER, MADRID_TZ, SEED_PASSWORD, build_seed
from app.main import create_app
from app.services import session_service
from app.services.notifications import wants

# T0 de docs/proves-perfil.md. El rellotge fix fa que cap sessió caduqui per
# inactivitat (5 minuts, §8.1) encara que la suite vagi lenta.
T0 = datetime(2026, 11, 28, 10, 0, 0, tzinfo=MADRID_TZ)
IZAN_IDENTIFIER = "izan@evolt.test"
ALL_ON = {"payments": True, "requests": True, "savings": True, "budgets": True}
ALL_OFF = {"payments": False, "requests": False, "savings": False, "budgets": False}
REQUESTS_OFF = {"payments": True, "requests": False, "savings": True, "budgets": True}
VALIDATION_BODY = {"code": "VALIDATION_ERROR", "message": "Les dades de la petició no són vàlides."}
NEW_IDENTIFIER = "nova@evolt.test"
NEW_PASSWORD = "Platja2026"


@pytest.fixture(autouse=True)
def _fixed_clock(monkeypatch) -> None:
    monkeypatch.setattr(session_service, "now_madrid", lambda: T0)


def _session(client: TestClient, identifier: str = DEMO_IDENTIFIER, password: str = SEED_PASSWORD) -> dict[str, str]:
    response = client.post("/api/auth/login", json={"identifier": identifier, "password": password})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['token']}"}


def _get(client: TestClient, headers: dict[str, str]):
    return client.get("/api/profile/notifications", headers=headers)


def _post(client: TestClient, headers: dict[str, str], body: object):
    return client.post("/api/profile/notifications", json=body, headers=headers)


def _outbox(client: TestClient, to: str = DEMO_IDENTIFIER) -> list[dict]:
    return client.get("/api/dev/outbox", params={"to": to}).json()["messages"]


def _types(client: TestClient, to: str = DEMO_IDENTIFIER) -> list[str]:
    return [message["type"] for message in _outbox(client, to)]


def _izan_asks_for_tickets(client: TestClient) -> dict:
    """L'Izan demana 12,00 € a l'usuari 1 amb el concepte «Entrades» (NT-06)."""
    response = client.post(
        "/api/money-requests",
        json={"toUserId": "usr-01", "amount": 1200, "concept": "Entrades"},
        headers=_session(client, IZAN_IDENTIFIER),
    )
    assert response.status_code == 201
    return response.json()


# --- Llegir i desar (US-38, criteris 2, 4, 5 i 7) --------------------------------------


def test_nt01_seed_user_has_every_preference_on(client):
    response = _get(client, _session(client))

    assert response.status_code == 200
    assert response.json() == ALL_ON


def test_nt02_new_user_has_every_preference_on(client):
    register = client.post(
        "/api/auth/register",
        json={"identifier": NEW_IDENTIFIER, "password": NEW_PASSWORD, "acceptedTerms": True},
    )
    assert register.status_code == 201
    code = _outbox(client, NEW_IDENTIFIER)[0]["code"]
    assert client.post("/api/auth/verify", json={"identifier": NEW_IDENTIFIER, "code": code}).status_code == 200

    response = _get(client, _session(client, NEW_IDENTIFIER, NEW_PASSWORD))

    assert response.status_code == 200
    assert response.json() == ALL_ON


def test_nt03_save_one_switch_returns_all_four(client):
    headers = _session(client)

    response = _post(client, headers, {"requests": False})

    assert response.status_code == 200
    assert response.json() == REQUESTS_OFF
    assert _get(client, headers).json() == REQUESTS_OFF


def test_nt03_save_several_switches_at_once(client):
    headers = _session(client)

    response = _post(client, headers, {"payments": False, "budgets": False})

    assert response.json() == {"payments": False, "requests": True, "savings": True, "budgets": False}


def test_nt04_preferences_are_kept_after_logging_out_and_in(client):
    headers = _session(client)
    assert _post(client, headers, {"requests": False}).status_code == 200
    assert client.post("/api/auth/logout", headers=headers).status_code == 200

    response = _get(client, _session(client))

    assert response.json() == REQUESTS_OFF


def test_nt04_preferences_belong_to_the_user_not_to_others(client):
    assert _post(client, _session(client), {"requests": False}).status_code == 200

    assert _get(client, _session(client, IZAN_IDENTIFIER)).json() == ALL_ON


@pytest.mark.parametrize(
    "body",
    [{}, {"security": False}, {"email": True}, {"payments": "no"}, {"payments": 1}, {"payments": None}, [], "requests"],
)
def test_nt05_invalid_body_is_rejected_and_changes_nothing(client, body):
    headers = _session(client)

    response = _post(client, headers, body)

    assert response.status_code == 422
    assert response.json() == VALIDATION_BODY
    assert _get(client, headers).json() == ALL_ON


def test_nt05_one_wrong_key_changes_none_of_the_others(client):
    headers = _session(client)

    response = _post(client, headers, {"requests": False, "security": False})

    assert response.status_code == 422
    assert _get(client, headers).json() == ALL_ON


# --- Quins avisos arriben (US-38, criteris 3 i 6; §22.7) -------------------------------


def test_nt06_request_exists_but_its_notice_does_not_arrive(client):
    headers = _session(client)
    assert _post(client, headers, {"requests": False}).status_code == 200
    before = _outbox(client)

    created = _izan_asks_for_tickets(client)

    assert _outbox(client) == before
    # La sol·licitud existeix igual. «Sol·licituds rebudes» (US-16) encara no és a
    # develop: es comprova a la llista de qui l'ha enviat (§14).
    sent = client.get("/api/money-requests", headers=_session(client, IZAN_IDENTIFIER)).json()
    assert created["id"] in [item["id"] for item in sent["items"]]


def test_nt07_with_requests_on_the_notice_arrives(client):
    _session(client)

    _izan_asks_for_tickets(client)

    newest = _outbox(client)[0]
    assert newest["type"] == "money_request"
    assert newest["text"] == "Izan et demana 12,00 €: Entrades."


def test_nt08_switching_back_on_keeps_old_messages_and_does_not_bring_the_missed_one(client):
    headers = _session(client)
    assert _post(client, headers, {"requests": False}).status_code == 200
    _izan_asks_for_tickets(client)
    before = _outbox(client)

    assert _post(client, headers, {"requests": True}).json() == ALL_ON

    assert _outbox(client) == before
    assert "money_request" not in _types(client)


def test_nt09_transfer_is_made_but_only_the_recipient_is_told(client):
    headers = _session(client)
    assert _post(client, headers, {"payments": False}).status_code == 200

    response = client.post(
        "/api/transfers", json={"toUserId": "usr-05", "amount": 2000, "concept": "Sopar"}, headers=headers
    )

    assert response.status_code == 201
    assert "transfer_sent" not in _types(client)
    newest = _outbox(client, IZAN_IDENTIFIER)[0]
    assert newest["type"] == "transfer_received"
    assert newest["text"] == "Usuari demo t'ha enviat 20,00 €: Sopar."


def test_nt09_with_payments_on_the_sender_is_told(client):
    headers = _session(client)

    client.post("/api/transfers", json={"toUserId": "usr-05", "amount": 2000, "concept": "Sopar"}, headers=headers)

    assert _types(client)[0] == "transfer_sent"


def test_nt10_security_messages_always_arrive(client):
    assert _post(client, _session(client), ALL_OFF).json() == ALL_OFF

    assert client.post("/api/auth/forgot-password", json={"identifier": DEMO_IDENTIFIER}).status_code == 200
    for _ in range(5):
        client.post("/api/auth/login", json={"identifier": DEMO_IDENTIFIER, "password": "Dolenta1"})

    assert _types(client)[:2] == ["account_locked", "password_reset"]



# --- Avisos que han arribat a develop després de T38.1 (§22.7) -------------------------


@pytest.mark.parametrize(
    ("message_type", "preference"),
    [
        ("incoming_transfer", "payments"),
        ("money_request_rejected", "requests"),
        ("auto_contribution_failed", "savings"),
        ("auto_contribution_paused", "savings"),
        ("pot_invitation", "savings"),
        ("pot_invitation_rejected", "savings"),
    ],
)
def test_section_22_7_each_new_notice_follows_its_preference(message_type, preference):
    user = build_seed(now=T0).users[1]
    assert wants(user, message_type)

    user.notification_preferences[preference] = False

    assert not wants(user, message_type)


def test_section_22_7_incoming_transfer_is_made_without_its_notice_when_payments_is_off(client):
    assert _post(client, _session(client), {"payments": False}).status_code == 200
    before = _outbox(client)

    response = client.post(
        "/api/dev/incoming-transfers",
        json={"iban": "ES91 2100 0418 4502 0005 1332", "amount": 12000, "payer": "Maria Puig"},
    )

    assert response.status_code == 201
    assert _outbox(client) == before


def test_section_22_7_rejecting_does_not_tell_a_requester_with_requests_off(client):
    headers = _session(client)
    created = client.post(
        "/api/money-requests", json={"toUserId": "usr-05", "amount": 1200, "concept": "Entrades"}, headers=headers
    ).json()
    assert _post(client, headers, {"requests": False}).status_code == 200

    rejected = client.post(f"/api/money-requests/{created['id']}/reject", headers=_session(client, IZAN_IDENTIFIER))

    assert rejected.status_code == 200
    assert "money_request_rejected" not in _types(client)


# Només en memòria, com la resta de tests de les despeses dividides: amb Firestore,
# `POST /api/split-expenses` respon 500 perquè `split_view` llegeix els usuaris després
# d'escriure dins de la transacció (ReadAfterWriteError). És un error de la US-30, no del filtre.
@pytest.mark.memory_only
def test_section_22_7_split_expense_is_made_without_the_notice_of_who_has_requests_off(client):
    assert _post(client, _session(client, IZAN_IDENTIFIER), {"requests": False}).status_code == 200
    before = _outbox(client, IZAN_IDENTIFIER)
    body = {
        "concept": "Sopar",
        "total": 3000,
        "myShare": 1500,
        "parts": [{"toUserId": "usr-05", "amount": 1500}],
    }

    response = client.post("/api/split-expenses", json=body, headers=_session(client))

    assert response.status_code == 201
    assert _outbox(client, IZAN_IDENTIFIER) == before


def test_section_22_7_currency_payment_is_made_but_only_the_recipient_is_told(client):
    # El pagament en divisa de la US-28 (§21.6) fa servir els mateixos avisos que NT-09.
    headers = _session(client)
    assert client.post("/api/subaccounts", json={"currency": "USD"}, headers=headers).status_code == 201
    exchange = {"fromCurrency": "EUR", "toCurrency": "USD", "amount": 10000}
    assert client.post("/api/exchanges", json=exchange, headers=headers).status_code == 201
    assert _post(client, headers, {"payments": False}).status_code == 200
    body = {"toUserId": "usr-05", "amount": 2000, "concept": "Entrades", "currency": "USD", "source": "subaccount"}

    response = client.post("/api/transfers", json=body, headers=headers)

    assert response.status_code == 201
    assert "transfer_sent" not in _types(client)
    newest = _outbox(client, IZAN_IDENTIFIER)[0]
    assert (newest["type"], newest["text"]) == ("transfer_received", "Usuari demo t'ha enviat 20,00 $: Entrades.")


# --- Sense sessió i reset (NT-11 i NT-12) ----------------------------------------------


@pytest.fixture
def strict_client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    """App amb ALLOW_X_USER_ID=0, com al desplegament."""
    monkeypatch.setenv("ALLOW_X_USER_ID", "0")
    with TestClient(create_app()) as strict:
        yield strict


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer desconegut"}])
@pytest.mark.parametrize("method", ["GET", "POST"])
def test_nt11_without_a_session_is_unauthenticated(strict_client, method, headers):
    response = strict_client.request(
        method, "/api/profile/notifications", json={"requests": False} if method == "POST" else None, headers=headers
    )

    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHENTICATED"


def test_nt12_dev_reset_turns_every_preference_back_on(client):
    assert _post(client, _session(client), {"requests": False}).status_code == 200

    assert client.post("/api/dev/reset").status_code == 200

    assert _get(client, _session(client)).json() == ALL_ON
