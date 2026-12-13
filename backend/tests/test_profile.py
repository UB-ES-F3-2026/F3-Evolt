"""Tests de T36.2: editar el nom visible i canviar l'email o el telèfon (US-36, docs/api.md §22.1 a §22.4).

Proves EP-01 a EP-34 de docs/proves-perfil.md. Les que depenen del temps fixen el
rellotge al servei (T0 = 2026-11-28 10:00 a Madrid); la resta van per l'API amb
una sessió de veritat (`ALLOW_X_USER_ID=0`, com al desplegament).

Executar des de backend/:  python -m pytest tests/test_profile.py
"""

from collections.abc import Iterator
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from httpx import Response

from app.data.seed import DEMO_IDENTIFIER, DEMO_USER_ID, MADRID_TZ, SEED_PASSWORD, build_seed
from app.main import create_app
from app.repositories import IdentifierChangeCodeRepository, OutboxRepository, UserRepository
from app.services.errors import CODE_EXPIRED, INVALID_CODE, ApiError
from app.services.profile_service import confirm_identifier_change, request_identifier_change

T0 = datetime(2026, 11, 28, 10, 0, 0, tzinfo=MADRID_TZ)
NEW_EMAIL = "usuari.demo@evolt.test"
NEW_PHONE = "+34612345678"
HUABIN = "huabin@evolt.test"
IZAN = "izan@evolt.test"
PROFILE = {
    "id": "usr-01",
    "name": "Usuari demo",
    "username": "demo",
    "identifier": "demo@evolt.test",
    "identifierType": "email",
}
WRONG_CODE_MESSAGE = "El codi no és correcte o ha caducat."


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    """App amb ALLOW_X_USER_ID=0: només s'entra amb el token de la sessió."""
    monkeypatch.setenv("ALLOW_X_USER_ID", "0")
    with TestClient(create_app()) as app_client:
        yield app_client


def _login(client: TestClient, identifier: str = DEMO_IDENTIFIER, password: str = SEED_PASSWORD) -> Response:
    return client.post("/api/auth/login", json={"identifier": identifier, "password": password})


def _session(client: TestClient, identifier: str = DEMO_IDENTIFIER) -> dict[str, str]:
    return {"Authorization": f"Bearer {_login(client, identifier).json()['token']}"}


def _outbox(client: TestClient, to: str) -> list[dict]:
    return client.get("/api/dev/outbox", params={"to": to}).json()["messages"]


def _ask_code(client: TestClient, headers: dict[str, str], identifier: str = NEW_EMAIL) -> Response:
    return client.post("/api/profile/identifier/code", json={"identifier": identifier}, headers=headers)


def _confirm(client: TestClient, headers: dict[str, str], code: object, identifier: str = NEW_EMAIL) -> Response:
    return client.post("/api/profile/identifier", json={"identifier": identifier, "code": code}, headers=headers)


def _last_code(client: TestClient, to: str = NEW_EMAIL) -> str:
    """El codi més recent: la bústia va del més recent al més antic (§8.12)."""
    return _outbox(client, to)[0]["code"]


def _wrong(code: str) -> str:
    """Un codi de 6 xifres diferent del correcte."""
    return f"{(int(code) + 1) % 1_000_000:06d}"


# --- EP-01 · Sense sessió ------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("GET", "/api/profile", None),
        ("POST", "/api/profile", {"name": "Huabin Fu"}),
        ("POST", "/api/profile/identifier/code", {"identifier": NEW_EMAIL}),
        ("POST", "/api/profile/identifier", {"identifier": NEW_EMAIL, "code": "123456"}),
    ],
)
def test_ep01_routes_need_a_session(client: TestClient, method: str, path: str, body: dict | None) -> None:
    response = client.request(method, path, json=body)

    assert response.status_code == 401
    assert response.json() == {"code": "UNAUTHENTICATED", "message": "Cal iniciar sessió."}


# --- EP-02 a EP-08 · El nom visible --------------------------------------------------


def test_ep02_get_profile_of_the_session_user(client: TestClient) -> None:
    response = client.get("/api/profile", headers=_session(client))

    assert response.status_code == 200
    assert response.json() == PROFILE


def test_ep03_save_the_new_name(client: TestClient) -> None:
    headers = _session(client)

    response = client.post("/api/profile", json={"name": "Huabin Fu"}, headers=headers)

    assert response.status_code == 200
    assert response.json() == {**PROFILE, "name": "Huabin Fu"}
    assert client.get("/api/profile", headers=headers).json() == {**PROFILE, "name": "Huabin Fu"}


def test_ep04_spaces_at_both_ends_are_removed(client: TestClient) -> None:
    response = client.post("/api/profile", json={"name": "  Huabin Fu "}, headers=_session(client))

    assert response.status_code == 200
    assert response.json()["name"] == "Huabin Fu"


@pytest.mark.parametrize("name", ["", "   "])
def test_ep05_empty_name_is_rejected(client: TestClient, name: str) -> None:
    headers = _session(client)

    response = client.post("/api/profile", json={"name": name}, headers=headers)

    assert response.status_code == 422
    assert response.json() == {"code": "INVALID_NAME", "message": "El nom no pot estar buit."}
    assert client.get("/api/profile", headers=headers).json()["name"] == "Usuari demo"


def test_ep06_a_name_of_40_characters_is_allowed(client: TestClient) -> None:
    name = "A" * 40

    response = client.post("/api/profile", json={"name": name}, headers=_session(client))

    assert response.status_code == 200
    assert response.json()["name"] == name


def test_ep07_a_name_of_41_characters_is_a_validation_error(client: TestClient) -> None:
    headers = _session(client)

    response = client.post("/api/profile", json={"name": "A" * 41}, headers=headers)

    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert client.get("/api/profile", headers=headers).json()["name"] == "Usuari demo"


@pytest.mark.parametrize("body", [{}, {"name": 12}])
def test_ep08_missing_or_non_text_name_is_a_validation_error(client: TestClient, body: dict) -> None:
    response = client.post("/api/profile", json=body, headers=_session(client))

    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"


# --- EP-09 a EP-11 · On surt el nom nou ----------------------------------------------


def test_ep09_search_finds_the_new_name(client: TestClient) -> None:
    client.post("/api/profile", json={"name": "Huabin Fu"}, headers=_session(client))

    response = client.get("/api/users", params={"q": "huabin fu"}, headers=_session(client, HUABIN))

    assert response.status_code == 200
    assert {"id": "usr-01", "name": "Huabin Fu", "username": "demo"} in response.json()["items"]


def test_ep10_new_transfers_and_notices_use_the_new_name(client: TestClient) -> None:
    demo = _session(client)
    client.post("/api/profile", json={"name": "Huabin Fu"}, headers=demo)

    sent = client.post("/api/transfers", json={"toUserId": "usr-05", "amount": 2000}, headers=demo)

    assert sent.status_code == 201
    latest = client.get("/api/movements", headers=_session(client, IZAN)).json()["items"][0]
    assert latest["counterparty"] == "Huabin Fu"
    assert _outbox(client, IZAN)[0]["text"] == "Huabin Fu t'ha enviat 20,00 €."


def test_ep11_old_movements_keep_the_old_name(client: TestClient) -> None:
    demo = _session(client)
    client.post("/api/transfers", json={"toUserId": "usr-05", "amount": 2000}, headers=demo)

    client.post("/api/profile", json={"name": "Huabin Fu"}, headers=demo)

    old = client.get("/api/movements", headers=_session(client, IZAN)).json()["items"][0]
    assert old["counterparty"] == "Usuari demo"


# --- EP-12 a EP-18 · Demanar el codi -------------------------------------------------


def test_ep12_the_code_goes_to_the_new_email_only(client: TestClient) -> None:
    response = _ask_code(client, _session(client), "Usuari.Demo@Evolt.test")

    assert response.status_code == 200
    assert response.json() == {"identifier": NEW_EMAIL}
    [message] = _outbox(client, NEW_EMAIL)
    assert message["channel"] == "email"
    assert message["type"] == "verification_code"
    assert len(message["code"]) == 6 and message["code"].isdigit()
    assert message["text"] == f"El teu codi d'Evolt és {message['code']}. Caduca en 10 minuts."
    assert _outbox(client, DEMO_IDENTIFIER) == []


def test_ep13_a_new_phone_gets_the_code_by_sms(client: TestClient) -> None:
    response = _ask_code(client, _session(client), "612 34 56 78")

    assert response.status_code == 200
    assert response.json() == {"identifier": NEW_PHONE}
    [message] = _outbox(client, NEW_PHONE)
    assert message["channel"] == "sms"


def test_ep14_my_own_identifier_is_rejected(client: TestClient) -> None:
    response = _ask_code(client, _session(client), "DEMO@evolt.test")

    assert response.status_code == 422
    assert response.json() == {"code": "SAME_IDENTIFIER", "message": "Aquest ja és el teu email o telèfon."}
    assert _outbox(client, DEMO_IDENTIFIER) == []


def test_ep15_an_identifier_of_another_account_is_rejected(client: TestClient) -> None:
    response = _ask_code(client, _session(client), HUABIN)

    assert response.status_code == 409
    assert response.json() == {"code": "ALREADY_REGISTERED", "message": "Aquest email o telèfon ja té un compte."}
    assert _outbox(client, HUABIN) == []


def test_ep16_pending_accounts_count_too(client: TestClient) -> None:
    registered = client.post(
        "/api/auth/register", json={"identifier": "ana@x.com", "password": "Platja2026", "acceptedTerms": True}
    )
    assert registered.status_code == 201

    response = _ask_code(client, _session(client), "ana@x.com")

    assert response.status_code == 409
    assert response.json()["code"] == "ALREADY_REGISTERED"


def test_ep17_the_search_phone_of_another_user_is_rejected(client: TestClient) -> None:
    response = _ask_code(client, _session(client), "611 22 33 02")

    assert response.status_code == 409
    assert response.json()["code"] == "ALREADY_REGISTERED"
    assert _outbox(client, "+34611223302") == []


@pytest.mark.parametrize("body", [{"identifier": "ana@"}, {}])
def test_ep18_invalid_or_missing_identifier_is_a_validation_error(client: TestClient, body: dict) -> None:
    response = client.post("/api/profile/identifier/code", json=body, headers=_session(client))

    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"


# --- EP-19 a EP-23 · Verificar i entrar amb la dada nova -----------------------------


def test_ep19_ep20_ep21_ep22_change_the_email(client: TestClient) -> None:
    headers = _session(client)
    _ask_code(client, headers)

    response = _confirm(client, headers, _last_code(client))

    # EP-19
    assert response.status_code == 200
    assert response.json() == {**PROFILE, "identifier": NEW_EMAIL, "identifierType": "email"}
    # EP-20: s'entra amb la dada nova i la mateixa contrasenya.
    assert _login(client, NEW_EMAIL).status_code == 200
    # EP-21: l'antiga ja no serveix.
    old = _login(client, DEMO_IDENTIFIER)
    assert old.status_code == 401
    assert old.json()["code"] == "INVALID_CREDENTIALS"
    # EP-22: la sessió d'abans del canvi continua oberta.
    assert client.get("/api/home", headers=headers).status_code == 200


def test_ep23_a_new_phone_is_also_the_search_phone(client: TestClient) -> None:
    headers = _session(client)
    _ask_code(client, headers, "612 34 56 78")

    response = _confirm(client, headers, _last_code(client, NEW_PHONE), NEW_PHONE)

    assert response.status_code == 200
    assert response.json()["identifier"] == NEW_PHONE
    assert response.json()["identifierType"] == "phone"
    found = client.get("/api/users", params={"q": "612345678"}, headers=_session(client, HUABIN)).json()["items"]
    assert [user["id"] for user in found] == ["usr-01"]


# --- EP-19, EP-24 i EP-25 · Caducitat, amb el rellotge fixat -------------------------


@pytest.fixture
def seed():
    seed = build_seed(now=T0)
    request_identifier_change(
        DEMO_USER_ID,
        NEW_EMAIL,
        UserRepository(seed),
        IdentifierChangeCodeRepository(seed),
        OutboxRepository(seed),
        now=T0,
    )
    return seed


def _confirm_at(seed, minutes: int, seconds: int = 0):
    return confirm_identifier_change(
        DEMO_USER_ID,
        NEW_EMAIL,
        seed.outbox[-1].code,
        UserRepository(seed),
        IdentifierChangeCodeRepository(seed),
        now=T0 + timedelta(minutes=minutes, seconds=seconds),
    )


def test_ep19_code_is_valid_one_minute_later(seed) -> None:
    user = _confirm_at(seed, 1)

    assert user.identifier == NEW_EMAIL
    assert user.identifier_type == "email"


def test_ep24_code_is_still_valid_at_9_59(seed) -> None:
    assert _confirm_at(seed, 9, 59).identifier == NEW_EMAIL


def test_ep25_code_expires_at_10_00(seed) -> None:
    with pytest.raises(ApiError) as error:
        _confirm_at(seed, 10)

    assert error.value.code == CODE_EXPIRED
    assert error.value.message == WRONG_CODE_MESSAGE
    assert seed.users[DEMO_USER_ID].identifier == DEMO_IDENTIFIER


# --- EP-26 a EP-34 · Codis incorrectes -----------------------------------------------


def test_ep26_wrong_code_changes_nothing(client: TestClient) -> None:
    headers = _session(client)
    _ask_code(client, headers)

    response = _confirm(client, headers, _wrong(_last_code(client)))

    assert response.status_code == 422
    assert response.json() == {"code": "INVALID_CODE", "message": WRONG_CODE_MESSAGE}
    assert client.get("/api/profile", headers=headers).json() == PROFILE


def test_ep27_ep28_five_wrong_codes_block_it_and_the_old_email_still_works(client: TestClient) -> None:
    headers = _session(client)
    _ask_code(client, headers)
    code = _last_code(client)

    answers = [_confirm(client, headers, _wrong(code)) for _ in range(5)]

    # EP-27
    assert [answer.status_code for answer in answers] == [422, 422, 422, 422, 429]
    assert [answer.json()["code"] for answer in answers[:4]] == ["INVALID_CODE"] * 4
    assert answers[4].json() == {"code": "TOO_MANY_ATTEMPTS", "message": "Has fet massa intents. Demana un codi nou."}
    # EP-28: ni el correcte serveix, i la dada antiga continua funcionant.
    correct = _confirm(client, headers, code)
    assert correct.status_code == 429
    assert correct.json()["code"] == "TOO_MANY_ATTEMPTS"
    assert _login(client, DEMO_IDENTIFIER).status_code == 200


def test_ep29_a_new_code_has_five_attempts_again(client: TestClient) -> None:
    headers = _session(client)
    _ask_code(client, headers)
    for _ in range(5):
        _confirm(client, headers, _wrong(_last_code(client)))

    _ask_code(client, headers)
    response = _confirm(client, headers, _last_code(client))

    assert response.status_code == 200
    assert response.json()["identifier"] == NEW_EMAIL


def test_ep30_a_new_code_replaces_the_previous_one(client: TestClient) -> None:
    headers = _session(client)
    _ask_code(client, headers)
    first = _last_code(client)
    _ask_code(client, headers)
    second = _last_code(client)

    if first != second:  # Una vegada de cada milió, els dos codis surten iguals.
        old = _confirm(client, headers, first)
        assert old.status_code == 422
        assert old.json()["code"] == "INVALID_CODE"
    assert _confirm(client, headers, second).status_code == 200


def test_ep31_without_a_pending_change_the_code_is_invalid(client: TestClient) -> None:
    response = _confirm(client, _session(client), "123456")

    assert response.status_code == 422
    assert response.json() == {"code": "INVALID_CODE", "message": WRONG_CODE_MESSAGE}


def test_ep31_without_a_pending_change_nothing_is_counted(seed) -> None:
    codes = IdentifierChangeCodeRepository(seed)
    codes.delete(DEMO_USER_ID)

    with pytest.raises(ApiError) as error:
        confirm_identifier_change(DEMO_USER_ID, NEW_EMAIL, "123456", UserRepository(seed), codes, now=T0)

    assert error.value.code == INVALID_CODE
    assert codes.get(DEMO_USER_ID) is None


def test_ep32_the_code_only_works_for_the_identifier_it_was_asked_for(client: TestClient) -> None:
    headers = _session(client)
    _ask_code(client, headers)

    response = _confirm(client, headers, _last_code(client), IZAN)

    assert response.status_code == 422
    assert response.json()["code"] == "INVALID_CODE"
    assert client.get("/api/profile", headers=headers).json() == PROFILE


@pytest.mark.parametrize("code", ["12345", 123456])
def test_ep33_a_code_that_is_not_six_digits_is_a_validation_error(client: TestClient, code: object) -> None:
    headers = _session(client)
    _ask_code(client, headers)
    correct = _last_code(client)

    response = _confirm(client, headers, code)

    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"
    # No compta com a intent: amb 4 errors més, encara no es bloqueja.
    answers = [_confirm(client, headers, _wrong(correct)) for _ in range(4)]
    assert [answer.json()["code"] for answer in answers] == ["INVALID_CODE"] * 4


def test_ep34_someone_else_takes_the_identifier_first(client: TestClient) -> None:
    headers = _session(client)
    _ask_code(client, headers)
    code = _last_code(client)
    registered = client.post(
        "/api/auth/register", json={"identifier": NEW_EMAIL, "password": "Platja2026", "acceptedTerms": True}
    )
    assert registered.status_code == 201

    response = _confirm(client, headers, code)

    assert response.status_code == 409
    assert response.json() == {"code": "ALREADY_REGISTERED", "message": "Aquest email o telèfon ja té un compte."}
    assert client.get("/api/profile", headers=headers).json() == PROFILE
    # El codi ha deixat de servir.
    assert _confirm(client, headers, code).json()["code"] == "INVALID_CODE"
