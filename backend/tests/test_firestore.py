"""Tests de TR01.1: repositoris de Firestore i l'app amb STORAGE=firestore.

Necessiten l'emulador de Firestore; sense, se salten (la CI i el desenvolupament
normal continuen en memòria). Des de backend/, amb l'emulador engegat:

    FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 python -m pytest tests/test_firestore.py

A més, `TEST_STORAGE=firestore` passa tota la resta de tests de l'API per
l'emulador (vegeu `conftest.py`). Aquí hi ha el que només té sentit amb Firestore:
les dades que sobreviuen als reinicis, les transaccions, els comptadors i les
proves amb dades que la resta de tests llegeixen directament de la memòria.

Cada test fa servir un projecte nou de l'emulador: les dades no es barregen.
"""

import os
import threading
import uuid
from collections.abc import Iterator
from dataclasses import replace
from datetime import date, datetime, timedelta

import pytest

if not os.environ.get("FIRESTORE_EMULATOR_HOST"):
    pytest.skip("cal l'emulador de Firestore (FIRESTORE_EMULATOR_HOST)", allow_module_level=True)

from fastapi.testclient import TestClient  # noqa: E402
from google.cloud import firestore  # noqa: E402
from google.cloud.firestore_v1.base_query import FieldFilter  # noqa: E402

from app.data.firestore_seed import is_seeded, write_seed  # noqa: E402
from app.data.seed import (  # noqa: E402
    DEMO_IDENTIFIER,
    DEMO_USER_ID,
    EMPTY_USER_ID,
    MADRID_TZ,
    PREMIUM_IDENTIFIER,
    PREMIUM_USER_ID,
    SEED_PASSWORD,
    build_seed,
)
from app.main import create_app  # noqa: E402
from app.models import (  # noqa: E402
    AUTO_ACTIVE,
    FREQUENCY_MONTHLY,
    KIND_TOPUP,
    KIND_TRANSFER_OUT,
    TYPE_EXPENSE,
    TYPE_INCOME,
    AutoContribution,
    Fx,
    Movement,
    MovementFilters,
    OutboxMessage,
)
from app.repositories import (  # noqa: E402
    AccountRepository,
    AutoContributionRepository,
    BudgetRepository,
    MovementRepository,
    OutboxRepository,
    PotRepository,
    PremiumUsageRepository,
    SubaccountRepository,
    UserRepository,
    XpRepository,
)
from app.repositories.atomic import FirestoreAtomic  # noqa: E402
from app.repositories.firestore import (  # noqa: E402
    FirestoreAccountRepository,
    FirestoreAutoContributionRepository,
    FirestoreBudgetRepository,
    FirestoreIdentifierChangeCodeRepository,
    FirestoreMovementReportRepository,
    FirestoreMovementRepository,
    FirestoreOutboxRepository,
    FirestorePasswordResetTokenRepository,
    FirestorePotRepository,
    FirestorePremiumUsageRepository,
    FirestoreSessionRepository,
    FirestoreSubaccountRepository,
    FirestoreUserRepository,
    FirestoreVerificationCodeRepository,
    FirestoreXpRepository,
)
from app.repositories.firestore.movement import movement_from_dict, movement_to_dict  # noqa: E402
from app.repositories.firestore.pot import POT_MEMBERS, POT_MOVEMENTS, POTS  # noqa: E402
from app.services import auto_contribution_service  # noqa: E402
from app.services.analysis_service import analyse_month  # noqa: E402
from app.services.auto_schedule import paused_for_goal  # noqa: E402
from app.services.budget_service import give_budget_month_xp  # noqa: E402
from app.services.errors import INVALID_AMOUNT, ApiError  # noqa: E402
from app.services.pot_shares import contributed_by  # noqa: E402
from app.services.topup_service import top_up  # noqa: E402

NOW = datetime(2026, 11, 3, 10, 0, 0, tzinfo=MADRID_TZ)


def _project() -> str:
    return f"test-{uuid.uuid4().hex[:12]}"


@pytest.fixture
def seed():
    return build_seed(now=NOW)


@pytest.fixture
def db(seed) -> firestore.Client:
    """Projecte buit de l'emulador amb el mateix seed que la memòria."""
    client = firestore.Client(project=_project())
    write_seed(client, seed)
    return client


@pytest.fixture
def project(monkeypatch) -> str:
    """Projecte de l'emulador per a l'app, amb STORAGE=firestore."""
    name = _project()
    monkeypatch.setenv("STORAGE", "firestore")
    monkeypatch.setenv("FIRESTORE_PROJECT_ID", name)
    return name


@pytest.fixture
def app_client(project) -> Iterator[TestClient]:
    with TestClient(create_app()) as client:
        yield client


def _login(client: TestClient) -> dict[str, str]:
    token = client.post("/api/auth/login", json={"identifier": DEMO_IDENTIFIER, "password": SEED_PASSWORD}).json()[
        "token"
    ]
    return {"Authorization": f"Bearer {token}"}


# --- Paritat amb la memòria: mateix seed, mateixes respostes ------------------------


def test_seed_is_written_once(db) -> None:
    assert is_seeded(db)
    assert not is_seeded(firestore.Client(project=_project()))


def test_users_and_accounts_match_memory(db, seed) -> None:
    users, memory_users = FirestoreUserRepository(db), UserRepository(seed)
    accounts, memory_accounts = FirestoreAccountRepository(db), AccountRepository(seed)

    for user_id in (DEMO_USER_ID, EMPTY_USER_ID, 999):
        assert users.get(user_id) == memory_users.get(user_id)
        assert accounts.get_by_user(user_id) == memory_accounts.get_by_user(user_id)
    assert users.find_by_identifier(DEMO_IDENTIFIER) == memory_users.find_by_identifier(DEMO_IDENTIFIER)
    assert users.find_by_identifier("ningu@x.com") is None


def test_movements_match_memory_with_filters(db, seed) -> None:
    movements, memory = FirestoreMovementRepository(db), MovementRepository(seed)
    cases = [
        None,
        MovementFilters(type="expense"),
        MovementFilters(text="bizum"),
        MovementFilters(date_from=NOW.date() - timedelta(days=7), date_to=NOW.date()),
        MovementFilters(category="food"),
        MovementFilters(category="other", type="expense"),
    ]
    for filters in cases:
        for offset, limit in ((0, 20), (20, 20), (5, 3)):
            assert movements.list_by_account(DEMO_USER_ID, offset, limit, filters) == memory.list_by_account(
                DEMO_USER_ID, offset, limit, filters
            )
        assert movements.count_by_account(DEMO_USER_ID, filters) == memory.count_by_account(DEMO_USER_ID, filters)
    assert movements.sum_topups_on_day(DEMO_USER_ID, NOW.date()) == memory.sum_topups_on_day(DEMO_USER_ID, NOW.date())


def test_analysis_matches_memory(db, seed) -> None:
    # T34.1 (§18.5): la lectura sense paginar i l'anàlisi de cada mes, igual que a la memòria.
    accounts, movements = FirestoreAccountRepository(db), FirestoreMovementRepository(db)
    memory_accounts, memory = AccountRepository(seed), MovementRepository(seed)
    expenses = MovementFilters(date_from=date(2026, 10, 1), date_to=date(2026, 11, 30), type=TYPE_EXPENSE)

    read = sorted(movements.list_matching(DEMO_USER_ID, expenses), key=Movement.sort_key)
    assert read == sorted(memory.list_matching(DEMO_USER_ID, expenses), key=Movement.sort_key)
    assert len(read) == 20
    for user_id in (DEMO_USER_ID, EMPTY_USER_ID):
        for month in (None, "2026-10", "2026-09", "2026-06"):
            assert analyse_month(user_id, month, accounts, movements, now=NOW) == analyse_month(
                user_id, month, memory_accounts, memory, now=NOW
            )
    assert analyse_month(DEMO_USER_ID, None, accounts, movements, now=NOW).total == 7940


def test_pots_and_history_match_memory(db, seed) -> None:
    pots, memory = FirestorePotRepository(db), PotRepository(seed)

    assert pots.list_by_user(DEMO_USER_ID) == memory.list_by_user(DEMO_USER_ID)
    assert pots.list_by_user(EMPTY_USER_ID) == []
    assert pots.get_by_user(DEMO_USER_ID, "pot-01") == memory.get_by_user(DEMO_USER_ID, "pot-01")
    assert pots.get_by_user(EMPTY_USER_ID, "pot-01") is None
    assert pots.list_movements("pot-01") == memory.list_movements("pot-01")


def test_xp_history_matches_memory(db, seed) -> None:
    # T23.2: les 8 entrades del seed de l'usuari 1 (P146), i cap de l'usuari 2.
    entries = FirestoreXpRepository(db)

    assert entries.list_by_user(DEMO_USER_ID) == XpRepository(seed).list_by_user(DEMO_USER_ID)
    assert entries.list_by_user(EMPTY_USER_ID) == []


def test_documents_from_before_the_xp_are_read_with_the_defaults(db) -> None:
    # §20.13: una guardiola sense `goal_xp_awarded` encara no ha donat l'objectiu, i una
    # entrada sense `reversed` no s'ha restat.
    db.collection("pots").document("pot-03").update({"goal_xp_awarded": firestore.DELETE_FIELD})
    db.collection("xp_entries").document("xp-08").update({"reversed": firestore.DELETE_FIELD})

    assert FirestorePotRepository(db).get_by_user(DEMO_USER_ID, "pot-03").goal_xp_awarded is False
    assert FirestoreXpRepository(db).list_by_user(DEMO_USER_ID)[0].reversed is False


def test_nv17_a_user_from_before_the_levels_gets_the_level_of_their_xp(db) -> None:
    # NV-17 (§20.13): sense `level` i amb 300 XP, el nivell 3. Una entrada sense
    # `notified` ni `level_up` és com una de nova.
    db.collection("users").document(str(EMPTY_USER_ID)).update({"level": firestore.DELETE_FIELD, "xp": 300})
    db.collection("xp_entries").document("xp-08").update(
        {"notified": firestore.DELETE_FIELD, "level_up": firestore.DELETE_FIELD}
    )

    entry = FirestoreXpRepository(db).list_by_user(DEMO_USER_ID)[0]
    assert FirestoreUserRepository(db).get(EMPTY_USER_ID).level == 3
    assert (entry.notified, entry.level_up) == (False, False)


def test_the_level_is_stored_with_the_xp(db, seed) -> None:
    # T24.1: el nivell desat es llegeix igual que a la memòria i es pot canviar.
    users = FirestoreUserRepository(db)

    users.set_level(DEMO_USER_ID, 3)

    assert UserRepository(seed).get(DEMO_USER_ID).level == 2
    assert users.get(DEMO_USER_ID).level == 3


@pytest.mark.parametrize("pot_id", ["pot-99", "a/b", "..", "__x__", "", "x" * 1501, "é" * 751])
def test_unknown_or_unsafe_pot_id_is_not_found(db, pot_id: str) -> None:
    # Un id de l'URL amb `/` no pot convertir-se en un altre camí de Firestore.
    assert FirestorePotRepository(db).get_by_user(DEMO_USER_ID, pot_id) is None


def test_dates_keep_the_madrid_offset(db) -> None:
    [newest] = FirestoreMovementRepository(db).list_by_account(DEMO_USER_ID, 0, 1)
    assert newest.date.tzinfo is not None
    assert newest.date.utcoffset() == newest.date.astimezone(MADRID_TZ).utcoffset()


# --- Comptadors i transaccions ------------------------------------------------------


def test_new_ids_continue_the_seed(db) -> None:
    atomic = FirestoreAtomic(db)
    movements, pots = FirestoreMovementRepository(db), FirestorePotRepository(db)

    movement = atomic.run(
        lambda: movements.add(
            account_id=DEMO_USER_ID,
            amount=100,
            concept="Recàrrega",
            date=NOW,
            type=TYPE_INCOME,
            icon="topup",
            kind=KIND_TOPUP,
        )
    )
    pot = atomic.run(lambda: pots.add(user_id=DEMO_USER_ID, name="Viatge", balance=0, target=None, color="blue"))

    assert (movement.id, movement.seq, movement.reference) == ("mov-31", 31, "EVT-000031")
    assert pot.id == "pot-04"


def test_unexpected_error_writes_nothing_and_spends_no_number(db) -> None:
    atomic = FirestoreAtomic(db)
    movements = FirestoreMovementRepository(db)

    def fails_after_writing():
        movements.add(
            account_id=DEMO_USER_ID,
            amount=100,
            concept="Recàrrega",
            date=NOW,
            type=TYPE_INCOME,
            icon="topup",
            kind=KIND_TOPUP,
        )
        raise RuntimeError("escriptura fallida")

    with pytest.raises(RuntimeError):
        atomic.run(fails_after_writing)

    assert movements.count_by_account(DEMO_USER_ID) == 30
    after = atomic.run(lambda: top_up(DEMO_USER_ID, 100, FirestoreAccountRepository(db), movements, now=NOW))
    assert after.movement.id == "mov-31"


def test_business_error_keeps_what_was_written(db) -> None:
    # Com a la memòria: el que el servei escriu abans d'un ApiError queda (p. ex. un intent fallit).
    atomic = FirestoreAtomic(db)
    outbox = FirestoreOutboxRepository(db)

    def writes_then_rejects():
        outbox.add(OutboxMessage(to="a@x.com", channel="email", type="verification_code", text="t", date=NOW))
        raise ApiError(INVALID_AMOUNT)

    with pytest.raises(ApiError):
        atomic.run(writes_then_rejects)

    assert len(outbox.list("a@x.com")) == 1


def test_simultaneous_topups_are_all_counted(db) -> None:
    # El cas de la #128: sense transacció, dues recàrregues alhora es podien menjar una.
    atomic = FirestoreAtomic(db)
    accounts, movements = FirestoreAccountRepository(db), FirestoreMovementRepository(db)
    before = accounts.get_by_user(EMPTY_USER_ID).balance
    threads_count = 5
    barrier = threading.Barrier(threads_count)
    errors: list[Exception] = []

    def attempt() -> None:
        barrier.wait()
        try:
            atomic.run(lambda: top_up(EMPTY_USER_ID, 1000, accounts, movements, now=NOW))
        except Exception as error:  # noqa: BLE001
            errors.append(error)

    threads = [threading.Thread(target=attempt) for _ in range(threads_count)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert errors == []
    assert accounts.get_by_user(EMPTY_USER_ID).balance == before + threads_count * 1000
    ids = [m.id for m in movements.list_by_account(EMPTY_USER_ID, 0, 50)]
    assert len(ids) == len(set(ids)) == threads_count


def test_outbox_keeps_the_order(db) -> None:
    outbox, memory = FirestoreOutboxRepository(db), OutboxRepository(build_seed(now=NOW))
    for to in ("a@x.com", "b@x.com", "a@x.com"):
        message = OutboxMessage(to=to, channel="email", type="verification_code", text=to, date=NOW, code="012345")
        outbox.add(message)
        memory.add(message)

    assert outbox.list() == memory.list()
    assert outbox.list("a@x.com") == memory.list("a@x.com")


def test_outbox_remove_outside_a_transaction(db) -> None:
    # Dins d'una transacció no cal (no s'escriu res); fora, es treu l'últim missatge igual (T14.1).
    outbox = FirestoreOutboxRepository(db)
    first = OutboxMessage(to="a@x.com", channel="email", type="transfer_sent", text="1", date=NOW)
    second = OutboxMessage(to="a@x.com", channel="email", type="transfer_sent", text="2", date=NOW)
    outbox.add(first)
    outbox.add(second)

    outbox.remove(second)

    assert outbox.list("a@x.com") == [first]


def test_tokens_are_stored_only_as_hashes(db) -> None:
    session = FirestoreSessionRepository(db).create(DEMO_USER_ID, NOW)
    reset = FirestorePasswordResetTokenRepository(db).replace(DEMO_USER_ID, NOW)

    stored = [d.id for name in ("sessions", "password_reset_tokens") for d in db.collection(name).list_documents()]
    assert session.token not in stored
    assert reset.token not in stored
    assert FirestoreSessionRepository(db).get(session.token).user_id == DEMO_USER_ID
    assert FirestorePasswordResetTokenRepository(db).get(reset.token).user_id == DEMO_USER_ID


def test_new_reset_link_replaces_the_old_one(db) -> None:
    tokens = FirestorePasswordResetTokenRepository(db)
    first = tokens.replace(DEMO_USER_ID, NOW)
    second = tokens.replace(DEMO_USER_ID, NOW)

    assert tokens.get(first.token) is None
    assert tokens.get(second.token) is not None


def test_sessions_of_one_user_close_together(db) -> None:
    sessions = FirestoreSessionRepository(db)
    mine = [sessions.create(DEMO_USER_ID, NOW).token for _ in range(2)]
    other = sessions.create(EMPTY_USER_ID, NOW).token

    sessions.delete_for_user(DEMO_USER_ID)

    assert [sessions.get(t) for t in mine] == [None, None]
    assert sessions.get(other) is not None


def test_sessions_of_one_user_close_except_the_kept_one(db) -> None:
    # T37.1: la sessió es desa pel hash del token; `keep` és el token en clar.
    sessions = FirestoreSessionRepository(db)
    kept, closed = (sessions.create(DEMO_USER_ID, NOW).token for _ in range(2))

    sessions.delete_for_user(DEMO_USER_ID, keep=kept)

    assert sessions.get(kept) is not None
    assert sessions.get(closed) is None


def test_failed_password_changes_are_stored(db) -> None:
    users = FirestoreUserRepository(db)
    assert users.get(DEMO_USER_ID).failed_password_changes == 0

    users.set_failed_password_changes(DEMO_USER_ID, 3)

    assert users.get(DEMO_USER_ID).failed_password_changes == 3
    assert users.get(DEMO_USER_ID).failed_logins == 0


def test_notification_preferences_are_stored(db) -> None:
    users = FirestoreUserRepository(db)
    preferences = {"payments": False, "requests": True, "savings": True, "budgets": True}

    users.set_notification_preferences(DEMO_USER_ID, preferences)

    assert users.get(DEMO_USER_ID).notification_preferences == preferences
    with pytest.raises(ValueError):
        users.set_notification_preferences(DEMO_USER_ID, {"payments": False})


def test_users_saved_before_t38_1_have_every_preference_on(db) -> None:
    db.collection("users").document(str(EMPTY_USER_ID)).update({"notification_preferences": firestore.DELETE_FIELD})

    preferences = FirestoreUserRepository(db).get(EMPTY_USER_ID).notification_preferences

    assert preferences == {"payments": True, "requests": True, "savings": True, "budgets": True}


def test_verification_failures_are_counted(db) -> None:
    codes = FirestoreVerificationCodeRepository(db)
    codes.replace(EMPTY_USER_ID, "012345", NOW)

    assert [codes.record_failure(EMPTY_USER_ID) for _ in range(3)] == [1, 2, 3]
    assert codes.get(EMPTY_USER_ID).code == "012345"
    codes.delete(EMPTY_USER_ID)
    assert codes.get(EMPTY_USER_ID) is None


def test_movement_detail_matches_memory(db, seed) -> None:
    movements, memory = FirestoreMovementRepository(db), MovementRepository(seed)

    for movement_id in ("mov-29", "mov-30", "mov-99", "a/b", ".."):
        assert movements.get_by_account(DEMO_USER_ID, movement_id) == memory.get_by_account(DEMO_USER_ID, movement_id)
    assert movements.get_by_account(EMPTY_USER_ID, "mov-29") is None


def test_manual_category_is_saved_and_read_back_like_memory(db, seed) -> None:
    # T33.2 (§18.12): el camp `manual_category` va al document del moviment.
    movements, memory = FirestoreMovementRepository(db), MovementRepository(seed)
    for repository in (movements, memory):
        repository.set_manual_category(repository.get_by_account(DEMO_USER_ID, "mov-29"), "leisure")

    saved = movements.get_by_account(DEMO_USER_ID, "mov-29")
    assert (saved.manual_category, saved.category) == ("leisure", "leisure")
    assert db.collection("movements").document("mov-29").get().to_dict()["manual_category"] == "leisure"
    leisure = MovementFilters(category="leisure")
    assert movements.list_by_account(DEMO_USER_ID, 0, 50, leisure) == memory.list_by_account(DEMO_USER_ID, 0, 50, leisure)


def test_fx_and_eur_amount_are_saved_and_read_back(db) -> None:
    # T42.1 (§21.4 i §21.5): el costat en divisa i l'import en euros d'un pagament carregat
    # als euros van al document del moviment, perquè el límit diari no es compti malament.
    movements = FirestoreMovementRepository(db)
    fx = Fx(currency="USD", amount=1096, rate_bps=9123)
    saved = movements.add(
        account_id=DEMO_USER_ID,
        amount=1000,
        concept="Pagament en dòlars",
        date=NOW,
        type=TYPE_EXPENSE,
        icon="shopping",
        kind=KIND_TRANSFER_OUT,
        commission=50,
        fx=fx,
        eur_amount=950,
    )

    read_back = movements.get_by_account(DEMO_USER_ID, saved.id)
    assert (read_back.commission, read_back.fx, read_back.eur_amount) == (50, fx, 950)
    assert db.collection("movements").document(saved.id).get().to_dict()["fx"] == {
        "currency": "USD",
        "amount": 1096,
        "rate_bps": 9123,
    }
    assert movement_from_dict(saved.id, movement_to_dict(saved)) == read_back


def test_a_movement_saved_before_the_categories_has_no_manual_category(db) -> None:
    # Els documents d'abans de la T33.2 no porten `manual_category`: la categoria és l'automàtica.
    db.collection("movements").document("mov-10").update({"manual_category": firestore.DELETE_FIELD})

    movement = FirestoreMovementRepository(db).get_by_account(DEMO_USER_ID, "mov-10")
    assert (movement.manual_category, movement.category) == (None, "home")


def test_report_ids_continue_from_the_counter(db) -> None:
    atomic, reports = FirestoreAtomic(db), FirestoreMovementReportRepository(db)

    first, second = (
        atomic.run(
            lambda: reports.add(movement_id="mov-30", user_id=DEMO_USER_ID, description="No el reconec", created_at=NOW)
        )
        for _ in range(2)
    )

    assert (first.id, second.id) == ("rep-01", "rep-02")
    assert db.collection("movement_reports").document("rep-01").get().to_dict()["user_id"] == DEMO_USER_ID


# --- L'app sencera amb STORAGE=firestore --------------------------------------------


def test_data_survives_a_restart(project) -> None:
    with TestClient(create_app()) as client:
        headers = _login(client)
        balance = client.post("/api/topups", json={"amount": 1000}, headers=headers).json()["balance"]

    with TestClient(create_app()) as client:
        # La sessió també sobreviu (§8.2): el mateix token encara serveix.
        response = client.get("/api/home", headers=headers)

    assert response.status_code == 200
    assert response.json()["balance"] == balance


def test_xp21_the_xp_survive_a_restart(project) -> None:
    # XP-21: després de reiniciar el backend, els XP i el nivell continuen al servidor.
    with TestClient(create_app()) as client:
        headers = _login(client)
        client.post("/api/pots/pot-01/contributions", json={"amount": 3000}, headers=headers)

    with TestClient(create_app()) as client:
        status = client.get("/api/xp", headers=headers).json()
        history = client.get("/api/xp/history", headers=headers).json()["items"]

    assert (status["total"], status["level"]) == (130, 2)
    assert history[0]["concept"] == "Aportació a Vacances"


def test_dev_reset_writes_the_seed_again(app_client) -> None:
    headers = _login(app_client)
    seed_balance = app_client.get("/api/home", headers=headers).json()["balance"]
    app_client.post("/api/topups", json={"amount": 1000}, headers=headers)

    app_client.post("/api/dev/reset")

    assert app_client.get("/api/home", headers=headers).json()["code"] == "UNAUTHENTICATED"
    assert app_client.get("/api/home", headers=_login(app_client)).json()["balance"] == seed_balance


def test_contribution_moves_the_money_and_keeps_the_history(app_client) -> None:
    headers = _login(app_client)
    before = app_client.get("/api/home", headers=headers).json()
    [pot] = [p for p in app_client.get("/api/pots", headers=headers).json()["items"] if p["id"] == "pot-01"]

    response = app_client.post("/api/pots/pot-01/contributions", json={"amount": 3000}, headers=headers)

    assert response.status_code == 201
    body = response.json()
    assert body["balance"] == before["balance"] - 3000
    assert body["pot"]["balance"] == pot["balance"] + 3000
    history = app_client.get("/api/pots/pot-01/movements", headers=headers).json()["items"]
    assert history[0]["amount"] == 3000
    home = app_client.get("/api/home", headers=headers).json()
    assert home["balance"] == body["balance"]
    assert home["lastMovements"][0]["id"] == body["movement"]["id"]


def test_contribution_writes_the_xp_in_the_same_transaction(app_client) -> None:
    # T23.2 (XP-07): l'aportació, els XP i la marca de l'objectiu queden escrits junts.
    headers = _login(app_client)

    response = app_client.post("/api/pots/pot-03/contributions", json={"amount": 3000}, headers=headers)

    assert response.status_code == 201
    assert [change["reason"] for change in response.json()["xp"]["changes"]] == ["contribution", "goal_achieved"]
    client = app_client.app.state.firestore
    assert FirestoreUserRepository(client).get(DEMO_USER_ID).xp == 230
    assert [entry.id for entry in FirestoreXpRepository(client).list_by_user(DEMO_USER_ID)[:2]] == ["xp-10", "xp-09"]
    assert FirestorePotRepository(client).get_by_user(DEMO_USER_ID, "pot-03").goal_xp_awarded is True


def test_simultaneous_contributions_never_leave_a_negative_balance(app_client) -> None:
    headers = _login(app_client)
    balance = app_client.get("/api/home", headers=headers).json()["balance"]
    amount = balance // 2 + 1  # dues alhora no hi caben
    barrier = threading.Barrier(2)
    codes: list[int] = []

    def attempt() -> None:
        barrier.wait()
        codes.append(
            app_client.post("/api/pots/pot-01/contributions", json={"amount": amount}, headers=headers).status_code
        )

    threads = [threading.Thread(target=attempt) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(codes) == [201, 422]
    assert app_client.get("/api/home", headers=headers).json()["balance"] == balance - amount


def test_register_verify_and_reset_password(app_client) -> None:
    body = {"identifier": "ana@x.com", "password": "Platja2026", "acceptedTerms": True}
    assert app_client.post("/api/auth/register", json=body).status_code == 201
    assert app_client.post("/api/auth/register", json=body).json()["code"] == "ALREADY_REGISTERED"

    [message] = app_client.get("/api/dev/outbox", params={"to": "ana@x.com"}).json()["messages"]
    verified = app_client.post("/api/auth/verify", json={"identifier": "ana@x.com", "code": message["code"]})
    assert verified.status_code == 200
    headers = {"Authorization": f"Bearer {verified.json()['token']}"}
    assert app_client.get("/api/home", headers=headers).json()["balance"] == 0

    app_client.post("/api/auth/forgot-password", json={"identifier": "ana@x.com"})
    link = app_client.get("/api/dev/outbox", params={"to": "ana@x.com"}).json()["messages"][0]["link"]
    token = link.split("token=")[1]
    assert (
        app_client.post("/api/auth/reset-password", json={"token": token, "password": "NovaClau2026"}).status_code
        == 200
    )

    assert app_client.get("/api/home", headers=headers).json()["code"] == "UNAUTHENTICATED"
    login = app_client.post("/api/auth/login", json={"identifier": "ana@x.com", "password": "NovaClau2026"})
    assert login.status_code == 200


def test_category_change_survives_a_restart(project) -> None:
    # T33.2: la categoria triada a mà és a Firestore, no a la memòria del procés.
    with TestClient(create_app()) as client:
        headers = _login(client)
        changed = client.post("/api/movements/mov-29/category", json={"category": "leisure"}, headers=headers)
    with TestClient(create_app()) as client:
        headers = _login(client)
        after_restart = client.get("/api/movements/mov-29", headers=headers).json()["category"]
        filtered = client.get("/api/movements", params={"category": "leisure"}, headers=headers).json()

    assert changed.status_code == 200
    assert after_restart == "leisure"
    assert [item["id"] for item in filtered["items"]] == ["mov-29", "mov-25", "mov-21"]


def test_movement_detail_and_report(app_client) -> None:
    headers = _login(app_client)

    detail = app_client.get("/api/movements/mov-29", headers=headers).json()
    report = app_client.post(
        "/api/movements/mov-30/reports", json={"description": "  No el reconec  "}, headers=headers
    )

    assert (detail["counterparty"], detail["reference"]) == ("Núria Soler", "EVT-000029")
    assert report.status_code == 201
    assert (report.json()["id"], report.json()["description"]) == ("rep-01", "No el reconec")
    assert app_client.get("/api/movements/mov-99", headers=headers).json()["code"] == "MOVEMENT_NOT_FOUND"


def test_lockout_is_stored(app_client) -> None:
    for _ in range(5):
        last = app_client.post("/api/auth/login", json={"identifier": DEMO_IDENTIFIER, "password": "Dolenta2026"})

    assert last.status_code == 423
    assert "lockedUntil" in last.json()["details"]
    again = app_client.post("/api/auth/login", json={"identifier": DEMO_IDENTIFIER, "password": SEED_PASSWORD})
    assert again.status_code == 423


def test_closed_outbox_writes_nothing_to_firestore(project, monkeypatch) -> None:
    # Revisió de la #137: amb la bústia tancada, el codi i l'enllaç no queden a la base de dades.
    monkeypatch.setenv("ENABLE_DEV_OUTBOX", "false")
    with TestClient(create_app()) as client:
        body = {"identifier": "ana@x.com", "password": "Platja2026", "acceptedTerms": True}
        assert client.post("/api/auth/register", json=body).status_code == 201
        client.post("/api/auth/forgot-password", json={"identifier": DEMO_IDENTIFIER})

    assert list(firestore.Client(project=project).collection("outbox").list_documents()) == []


# --- Guardioles compartides (T32.2, §23.12) ------------------------------------------


def test_gc36_documents_from_before_shared_pots_are_read_with_defaults(db) -> None:
    # GC-36: una guardiola sense `shared` és normal, i una entrada sense `user_id` és de qui la va crear.
    db.collection(POTS).document("pot-01").update({"shared": firestore.DELETE_FIELD})
    db.collection(POT_MOVEMENTS).document("pmov-01").update({"user_id": firestore.DELETE_FIELD})
    pots = FirestorePotRepository(db)

    pot = pots.get("pot-01")
    entries = pots.list_movements("pot-01")

    assert (pot.shared, [entry.user_id for entry in entries]) == (False, [None])
    assert contributed_by(entries, pot, DEMO_USER_ID) == pot.balance


def test_members_are_one_document_per_pot_and_user(project, app_client) -> None:
    # §23.12: `pot_members/<potId>_<userId>`; acceptar reescriu el mateix document.
    headers = _login(app_client)
    created = app_client.post(
        "/api/pots", json={"name": "Viatge", "shared": True, "inviteeIds": ["usr-05"]}, headers=headers
    )
    izan_token = app_client.post(
        "/api/auth/login", json={"identifier": "izan@evolt.test", "password": SEED_PASSWORD}
    ).json()["token"]
    accepted = app_client.post("/api/pots/pot-04/accept", headers={"Authorization": f"Bearer {izan_token}"})

    rows = firestore.Client(project=project).collection(POT_MEMBERS).stream()
    members = {doc.id: doc.to_dict()["status"] for doc in rows}
    assert (created.status_code, accepted.status_code) == (201, 200)
    assert members == {"pot-04_1": "member", "pot-04_5": "member"}
    assert [row["user"]["id"] for row in accepted.json()["pot"]["members"]] == ["usr-01", "usr-05"]


# --- Historial i eliminació de subcomptes (T26.1, §12.5 i §12.6) ----------------------


def test_subaccount_history_and_delete_match_memory(db, seed) -> None:
    # Les mateixes operacions a la memòria i a Firestore donen el mateix historial:
    # ids `smov-NN`, del més recent al més antic i, amb la mateixa data, primer la
    # creada més tard (P4). Eliminar el subcompte no esborra l'historial (§12.11).
    def play(repository) -> list[tuple[str, int, str, str]]:
        sub = repository.add(user_id=DEMO_USER_ID, currency="USD")
        repository.add_movement(subaccount_id=sub.id, amount=31755, concept="Canvi EUR → USD", date=NOW, type="income")
        repository.add_movement(subaccount_id=sub.id, amount=100, concept="Canvi USD → EUR", date=NOW, type="expense")
        repository.add_movement(
            subaccount_id=sub.id, amount=5, concept="Canvi EUR → USD", date=NOW - timedelta(days=1), type="income"
        )
        history = [(e.id, e.amount, e.type, e.date.isoformat()) for e in repository.list_movements(sub.id)]
        repository.delete(sub.id)
        assert repository.get_by_user(DEMO_USER_ID, sub.id) is None
        assert [e.id for e in repository.list_movements(sub.id)] == ["smov-02", "smov-01", "smov-03"]
        return history

    firestore_history = play(FirestoreSubaccountRepository(db))

    assert firestore_history == play(SubaccountRepository(seed))
    assert firestore_history[0] == ("smov-02", 100, "expense", "2026-11-03T10:00:00+01:00")


@pytest.mark.parametrize("subaccount_id", ["sub-99", "__x__", "x" * 1600])
def test_unknown_or_unsafe_subaccount_id_is_not_found(app_client, subaccount_id: str) -> None:
    # Un id que Firestore no admet (`__…`, més de 1.500 bytes) no existeix mai: 404, no un 500.
    headers = _login(app_client)
    not_found = {"code": "SUBACCOUNT_NOT_FOUND", "message": "No s'ha trobat el subcompte."}

    assert app_client.post(f"/api/subaccounts/{subaccount_id}/delete", headers=headers).json() == not_found
    assert app_client.get(f"/api/subaccounts/{subaccount_id}/movements", headers=headers).json() == not_found


def test_simultaneous_deletions_of_a_subaccount_only_one_wins(app_client) -> None:
    headers = _login(app_client)
    app_client.post("/api/subaccounts", json={"currency": "USD"}, headers=headers)
    barrier = threading.Barrier(4)
    codes: list[int] = []

    def delete() -> None:
        barrier.wait()
        codes.append(app_client.post("/api/subaccounts/sub-01/delete", headers=headers).status_code)

    threads = [threading.Thread(target=delete) for _ in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(codes) == [200, 404, 404, 404]
    assert [item["id"] for item in app_client.get("/api/subaccounts", headers=headers).json()["items"]] == ["main"]


# --- Client premium (T29.1, §21.7) ---------------------------------------------------


def test_the_premium_user_matches_memory(db, seed) -> None:
    users = FirestoreUserRepository(db)

    assert users.get(PREMIUM_USER_ID) == UserRepository(seed).get(PREMIUM_USER_ID)
    assert users.get(PREMIUM_USER_ID).is_premium
    assert not users.get(DEMO_USER_ID).is_premium


def test_premium_usage_ids_and_monthly_sum(db) -> None:
    atomic, usage = FirestoreAtomic(db), FirestorePremiumUsageRepository(db)
    november = datetime(2026, 11, 1, 0, 0, 0, tzinfo=MADRID_TZ)

    first = atomic.run(lambda: usage.add(user_id=PREMIUM_USER_ID, eur_amount=490000, date=NOW))
    atomic.run(lambda: usage.add(user_id=PREMIUM_USER_ID, eur_amount=30000, date=november - timedelta(seconds=1)))
    atomic.run(lambda: usage.add(user_id=DEMO_USER_ID, eur_amount=10000, date=NOW))

    assert first.id == "pusg-01"
    assert usage.total_since(PREMIUM_USER_ID, november) == 490000
    assert usage.total_since(DEMO_USER_ID, november) == 10000
    assert usage.total_since(EMPTY_USER_ID, november) == 0
    # Fora d'una transacció, `remove` l'esborra (com la memòria).
    usage.remove(first)
    assert usage.total_since(PREMIUM_USER_ID, november) == 0
    assert PremiumUsageRepository(build_seed(now=NOW)).total_since(PREMIUM_USER_ID, november) == 0


def test_the_monthly_sum_queries_only_the_rows_of_the_month(db, monkeypatch: pytest.MonkeyPatch) -> None:
    # Q4/S2: la suma ha de demanar a Firestore només el mes de l'usuari. Sense el rang
    # de data, cada canvi i cada resum llegirien tots els seus documents, mes a mes.
    usage = FirestorePremiumUsageRepository(db)
    november = datetime(2026, 11, 1, 0, 0, 0, tzinfo=MADRID_TZ)
    filters: list[FieldFilter] = []

    class RecordingQuery:
        """The real query, recording each `where` so the test can read the filters."""

        def __init__(self, target: firestore.Query) -> None:
            self._target = target

        def where(self, *args: object, **kwargs: object) -> "RecordingQuery":
            filters.append(kwargs["filter"])  # type: ignore[arg-type]
            return RecordingQuery(self._target.where(*args, **kwargs))

        def get(self, *args: object, **kwargs: object):
            return self._target.get(*args, **kwargs)

    usage._usage = RecordingQuery(usage._usage)  # noqa: SLF001

    usage.total_since(PREMIUM_USER_ID, november)

    assert [(f.field_path, f.op_string, f.value) for f in filters] == [
        ("user_id", "==", PREMIUM_USER_ID),
        ("date", ">=", november),
    ]


def test_documents_from_before_the_premium_are_read_with_the_defaults(db) -> None:
    # §21.4 i §21.7: un usuari sense `plan` és estàndard, i un moviment o una entrada de
    # subcompte sense `commission` no en té.
    db.collection("users").document(str(DEMO_USER_ID)).update({"plan": firestore.DELETE_FIELD})
    db.collection("movements").document("mov-29").update({"commission": firestore.DELETE_FIELD})

    assert FirestoreUserRepository(db).get(DEMO_USER_ID).is_premium is False
    assert FirestoreMovementRepository(db).get_by_account(DEMO_USER_ID, "mov-29").commission is None


def test_documents_from_before_the_fx_are_read_with_the_defaults(db) -> None:
    # §21.4: un moviment d'abans de la T42.1 no té `fx` ni `eur_amount`: cap canvi, cap pagament carregat als euros.
    db.collection("movements").document("mov-29").update(
        {"fx": firestore.DELETE_FIELD, "eur_amount": firestore.DELETE_FIELD}
    )

    movement = FirestoreMovementRepository(db).get_by_account(DEMO_USER_ID, "mov-29")
    assert (movement.fx, movement.eur_amount) == (None, None)


def test_a_premium_exchange_counts_in_the_same_transaction(app_client) -> None:
    token = app_client.post("/api/auth/login", json={"identifier": PREMIUM_IDENTIFIER, "password": SEED_PASSWORD})
    headers = {"Authorization": f"Bearer {token.json()['token']}"}
    app_client.post("/api/subaccounts", json={"currency": "USD"}, headers=headers)

    first = app_client.post(
        "/api/exchanges", json={"fromCurrency": "EUR", "toCurrency": "USD", "amount": 490000}, headers=headers
    )
    second = app_client.post(
        "/api/exchanges", json={"fromCurrency": "EUR", "toCurrency": "USD", "amount": 30000}, headers=headers
    )
    history = app_client.get("/api/subaccounts/sub-01/movements", headers=headers).json()["items"]
    movements = app_client.get("/api/movements", headers=headers).json()["items"]

    assert (first.json()["commission"], second.json()["commission"]) == (0, 300)
    assert second.json()["premium"] == {"monthlyLimit": 500000, "remainingThisMonth": 0, "overLimit": 20000}
    assert [m["commission"] for m in movements] == [300, 0]
    assert [e["commission"] for e in history] == [None, None]


def test_a_standard_exchange_writes_no_premium_usage_row(app_client) -> None:
    # Q4: el límit mensual només es desa per al client premium, així que l'estàndard
    # no deixa cap document a la col·lecció.
    headers = _login(app_client)
    assert app_client.post("/api/subaccounts", json={"currency": "USD"}, headers=headers).status_code == 201

    response = app_client.post(
        "/api/exchanges", json={"fromCurrency": "EUR", "toCurrency": "USD", "amount": 10000}, headers=headers
    )
    firestore_client = app_client.app.state.firestore

    assert response.json()["premium"] is None
    assert list(firestore_client.collection("premium_usage").list_documents()) == []


# --- Perfil (T36.2, docs/api.md §22.10) -----------------------------------------------


def test_identifier_change_codes_are_stored(db) -> None:
    codes = FirestoreIdentifierChangeCodeRepository(db)
    codes.replace(DEMO_USER_ID, "usuari.demo@evolt.test", "email", "012345", NOW)

    assert [codes.record_failure(DEMO_USER_ID) for _ in range(2)] == [1, 2]
    change = codes.get(DEMO_USER_ID)
    assert (change.new_identifier, change.code, change.created_at) == ("usuari.demo@evolt.test", "012345", NOW)
    codes.delete(DEMO_USER_ID)
    assert codes.get(DEMO_USER_ID) is None


def test_name_and_phone_match_memory(db, seed) -> None:
    users, memory = FirestoreUserRepository(db), UserRepository(seed)
    users.set_name(DEMO_USER_ID, "Huabin Fu")
    memory.set_name(DEMO_USER_ID, "Huabin Fu")

    assert users.get(DEMO_USER_ID) == memory.get(DEMO_USER_ID)
    assert users.find_by_phone("+34611223302").id == memory.find_by_phone("+34611223302").id == 4
    assert users.find_by_phone("+34600000000") is None


def test_change_identifier_moves_the_index(db) -> None:
    users = FirestoreUserRepository(db)

    FirestoreAtomic(db).run(lambda: users.change_identifier(DEMO_USER_ID, "+34612345678", "phone"))

    user = users.get(DEMO_USER_ID)
    assert (user.identifier, user.identifier_type, user.phone) == ("+34612345678", "phone", "+34612345678")
    assert users.find_by_identifier("+34612345678").id == DEMO_USER_ID
    assert users.find_by_identifier(DEMO_IDENTIFIER) is None


def test_change_identifier_fails_if_someone_took_it(db) -> None:
    users = FirestoreUserRepository(db)

    with pytest.raises(Exception):  # noqa: B017  (el `create` falla en fer el commit)
        FirestoreAtomic(db).run(lambda: users.change_identifier(DEMO_USER_ID, "huabin@evolt.test", "email"))

    assert users.get(DEMO_USER_ID).identifier == DEMO_IDENTIFIER
    assert users.find_by_identifier(DEMO_IDENTIFIER).id == DEMO_USER_ID
    assert users.find_by_identifier("huabin@evolt.test").id == 4


def test_profile_change_of_email_with_the_api(app_client) -> None:
    headers = _login(app_client)
    asked = app_client.post("/api/profile/identifier/code", json={"identifier": "usuari.demo@evolt.test"}, headers=headers)
    code = app_client.get("/api/dev/outbox", params={"to": "usuari.demo@evolt.test"}).json()["messages"][0]["code"]

    changed = app_client.post(
        "/api/profile/identifier", json={"identifier": "usuari.demo@evolt.test", "code": code}, headers=headers
    )

    assert asked.status_code == 200
    assert changed.status_code == 200
    login = app_client.post("/api/auth/login", json={"identifier": "usuari.demo@evolt.test", "password": SEED_PASSWORD})
    assert login.status_code == 200


# --- Pressupostos (T35.1, §18.12) -----------------------------------------------------


def test_budgets_and_notices_match_memory(db, seed) -> None:
    budgets, memory = FirestoreBudgetRepository(db), BudgetRepository(seed)
    for repository in (budgets, memory):
        repository.set_amounts(DEMO_USER_ID, "food", {"2026-11": 3000, "2026-12": None})
        repository.set_amounts(DEMO_USER_ID, "leisure", {"2026-11": 900})
        repository.set_notices_sent(DEMO_USER_ID, "2026-11", "food", frozenset({"budget_warning"}))

    for repository in (budgets, memory):
        assert repository.get_amounts(DEMO_USER_ID, "food") == {"2026-11": 3000, "2026-12": None}
        assert repository.get_amounts(DEMO_USER_ID, "home") == {}
        assert repository.list_amounts(DEMO_USER_ID) == {
            "food": {"2026-11": 3000, "2026-12": None},
            "leisure": {"2026-11": 900},
        }
        assert repository.list_amounts(EMPTY_USER_ID) == {}
        assert repository.notices_sent(DEMO_USER_ID, "2026-11", "food") == frozenset({"budget_warning"})
        assert repository.notices_sent(DEMO_USER_ID, "2026-12", "food") == frozenset()
    assert db.collection("budgets").document(f"{DEMO_USER_ID}-food").get().to_dict()["user_id"] == DEMO_USER_ID


def test_checked_months_match_memory(db, seed) -> None:
    # §18.9: els mesos ja mirats per a l'XP del mes complert, un document per usuari i mes.
    budgets, memory = FirestoreBudgetRepository(db), BudgetRepository(seed)
    for repository in (budgets, memory):
        repository.set_xp_checked(DEMO_USER_ID, "2026-10", True)
        repository.set_xp_checked(DEMO_USER_ID, "2026-11", True)
        repository.set_xp_checked(DEMO_USER_ID, "2026-10", False)

    for repository in (budgets, memory):
        assert repository.xp_checked_months(DEMO_USER_ID) == frozenset({"2026-11"})
        assert repository.xp_checked_months(EMPTY_USER_ID) == frozenset()


def test_budget_month_xp_is_given_once_in_a_transaction(db) -> None:
    # La T35.1 dona els XP i marca el mes a la mateixa transacció (§18.12).
    budgets, users = FirestoreBudgetRepository(db), FirestoreUserRepository(db)
    budgets.set_amounts(DEMO_USER_ID, "food", {"2026-11": 3000})
    repositories = {
        "accounts": FirestoreAccountRepository(db),
        "movements": FirestoreMovementRepository(db),
        "budgets": budgets,
        "users": users,
        "pots": FirestorePotRepository(db),
        "xp_entries": FirestoreXpRepository(db),
    }
    december = datetime(2026, 12, 1, 9, 0, 0, tzinfo=MADRID_TZ)
    xp_before = users.get(DEMO_USER_ID).xp

    given = [give_budget_month_xp(DEMO_USER_ID, atomic=FirestoreAtomic(db), now=december, **repositories) for _ in range(2)]

    assert given == [1, 0]
    assert users.get(DEMO_USER_ID).xp == xp_before + 50
    assert budgets.xp_checked_months(DEMO_USER_ID) == frozenset({"2026-11"})
    concepts = [entry.concept for entry in repositories["xp_entries"].list_by_user(DEMO_USER_ID)]
    assert concepts.count("Pressupostos complerts a novembre") == 1


def _budget_notices(client: TestClient) -> list[str]:
    messages = client.get("/api/dev/outbox", params={"to": DEMO_IDENTIFIER}).json()["messages"]
    return [message["type"] for message in messages if message["type"].startswith("budget_")]


def _food_budget_near_the_warning(client: TestClient, headers: dict[str, str]) -> None:
    """Pressupost de Menjar 10,00 € per sobre del gastat aquest mes.

    El seed es construeix amb el dia d'avui, així que el gastat depèn del dia. Abans, un
    sopar de 30,00 € sense pressupost (no envia cap avís) fa que n'hi hagi almenys 30,00 €:
    així, amb 5,00 € més ja es passa del 80 %, i amb 10,00 € més encara no se supera.
    """
    assert _send_dinner(client, headers, 3000) == 201
    items = client.get("/api/budgets", headers=headers).json()["items"]
    spent = next(item["spent"] for item in items if item["category"] == "food")
    response = client.post("/api/budgets/food", json={"amount": spent + 1000}, headers=headers)
    assert (response.status_code, response.json()["level"]) == (200, "normal" if spent < 4000 else "warning")


def _send_dinner(client: TestClient, headers: dict[str, str], amount: int) -> int:
    body = {"toUserId": "usr-02", "amount": amount, "concept": "Sopar"}
    return client.post("/api/transfers", json=body, headers=headers).status_code


def test_budget_warning_is_sent_once(app_client) -> None:
    headers = _login(app_client)
    _food_budget_near_the_warning(app_client, headers)

    assert _send_dinner(app_client, headers, 500) == 201
    assert _budget_notices(app_client) == ["budget_warning"]
    assert _send_dinner(app_client, headers, 10) == 201
    assert _budget_notices(app_client) == ["budget_warning"]


def test_simultaneous_expenses_send_one_budget_warning(app_client) -> None:
    headers = _login(app_client)
    _food_budget_near_the_warning(app_client, headers)
    barrier = threading.Barrier(2)
    codes: list[int] = []

    def attempt() -> None:
        barrier.wait()
        codes.append(_send_dinner(app_client, headers, 500))

    threads = [threading.Thread(target=attempt) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert codes == [201, 201]
    assert _budget_notices(app_client) == ["budget_warning"]


def test_budgets_survive_a_restart_and_reset_removes_them(project) -> None:
    with TestClient(create_app()) as client:
        headers = _login(client)
        assert client.post("/api/budgets/food", json={"amount": 3000}, headers=headers).status_code == 200
    with TestClient(create_app()) as client:
        headers = _login(client)
        kept = next(i for i in client.get("/api/budgets", headers=headers).json()["items"] if i["category"] == "food")
        client.post("/api/dev/reset")
        headers = _login(client)
        after_reset = client.get("/api/budgets", headers=headers).json()["items"]

    assert kept["amount"] == 3000
    assert all(item["amount"] is None for item in after_reset)


# --- Aportació automàtica (T21.2, §19.11) ----------------------------------------------


def test_auto_contributions_match_memory(db, seed) -> None:
    # §19.11: un document per guardiola, amb l'id de la guardiola; es desa i es llegeix igual.
    autos, memory = FirestoreAutoContributionRepository(db), AutoContributionRepository(seed)
    auto = AutoContribution(
        pot_id="pot-01",
        user_id=DEMO_USER_ID,
        amount=2500,
        frequency=FREQUENCY_MONTHLY,
        day=1,
        status=AUTO_ACTIVE,
        paused_reason=None,
        next_date=datetime(2026, 12, 1, tzinfo=MADRID_TZ),
    )

    for repository in (autos, memory):
        repository.add(auto)
        repository.save(paused_for_goal(auto))

    assert autos.get("pot-01") == memory.get("pot-01") == paused_for_goal(auto)
    assert autos.list_by_user(DEMO_USER_ID) == memory.list_by_user(DEMO_USER_ID)
    assert (autos.get("pot-99"), autos.get("a/b"), autos.list_by_user(EMPTY_USER_ID)) == (None, None, [])


def test_pending_auto_contributions_are_done_in_a_transaction(app_client, monkeypatch) -> None:
    # §19.6 i §19.11: programar a T1 i, a la primera petició de l'1/12, fer-la una sola vegada.
    clock = {"now": datetime(2026, 11, 25, 10, 0, 0, tzinfo=MADRID_TZ)}
    monkeypatch.setattr(auto_contribution_service, "now_madrid", lambda: clock["now"])
    headers = _login(app_client)
    scheduled = app_client.post(
        "/api/pots/pot-01/auto-contribution", json={"amount": 2500, "frequency": "monthly", "day": 1}, headers=headers
    )
    clock["now"] = datetime(2026, 12, 1, 0, 0, 0, tzinfo=MADRID_TZ)

    pots = {pot["id"]: pot for pot in app_client.get("/api/pots", headers=headers).json()["items"]}
    again = {pot["id"]: pot for pot in app_client.get("/api/pots", headers=headers).json()["items"]}
    auto = app_client.get("/api/pots/pot-01/auto-contribution", headers=headers).json()["autoContribution"]

    assert scheduled.status_code == 201
    assert (pots["pot-01"]["balance"], again["pot-01"]["balance"]) == (17500, 17500)
    assert auto["nextDate"] == "2027-01-01T00:00:00+01:00"


# --- Pausar, reprendre, editar i eliminar (T41.1, §19.4 i §19.5) -------------------------


def test_removing_an_auto_contribution_matches_memory(db, seed) -> None:
    # §19.5: eliminar-la esborra el document de la guardiola i res més.
    autos, memory = FirestoreAutoContributionRepository(db), AutoContributionRepository(seed)
    first = AutoContribution(
        pot_id="pot-01",
        user_id=DEMO_USER_ID,
        amount=2500,
        frequency=FREQUENCY_MONTHLY,
        day=1,
        status=AUTO_ACTIVE,
        paused_reason=None,
        next_date=datetime(2026, 12, 1, tzinfo=MADRID_TZ),
    )
    second = replace(first, pot_id="pot-02")

    for repository in (autos, memory):
        repository.add(first)
        repository.add(second)
        repository.remove("pot-01")
        repository.remove("pot-99")

    assert (autos.get("pot-01"), memory.get("pot-01")) == (None, None)
    assert autos.list_by_user(DEMO_USER_ID) == memory.list_by_user(DEMO_USER_ID) == [second]


def test_pausing_resuming_editing_and_deleting_on_firestore(app_client, monkeypatch) -> None:
    # GA-01 a GA-03, GA-08 i GA-12 per l'emulador: cada canvi va en una transacció i es torna a llegir igual.
    clock = {"now": datetime(2026, 11, 25, 10, 0, 0, tzinfo=MADRID_TZ)}
    monkeypatch.setattr(auto_contribution_service, "now_madrid", lambda: clock["now"])
    headers = _login(app_client)
    url = "/api/pots/pot-01/auto-contribution"
    app_client.post(url, json={"amount": 2500, "frequency": "monthly", "day": 1}, headers=headers)

    paused = app_client.post(f"{url}/pause", headers=headers).json()
    clock["now"] = datetime(2027, 1, 15, 10, 0, 0, tzinfo=MADRID_TZ)
    pots = {pot["id"]: pot for pot in app_client.get("/api/pots", headers=headers).json()["items"]}
    resumed = app_client.post(f"{url}/resume", headers=headers).json()
    edited = app_client.post(f"{url}/edit", json={"amount": 4000, "frequency": "monthly", "day": 1}, headers=headers)
    read = app_client.get(url, headers=headers).json()["autoContribution"]
    deleted = app_client.post(f"{url}/delete", headers=headers)
    after = app_client.get(url, headers=headers).json()["autoContribution"]

    assert (paused["status"], paused["pausedReason"], paused["nextDate"]) == ("paused", "user", None)
    assert pots["pot-01"]["balance"] == 15000
    assert (resumed["status"], resumed["nextDate"]) == ("active", "2027-02-01T00:00:00+01:00")
    assert edited.status_code == 200
    assert read == edited.json() == {**resumed, "amount": 4000}
    assert (deleted.status_code, deleted.json(), after) == (200, {"status": "ok"}, None)


# --- Despeses dividides (US-30 i US-31) amb Firestore ------------------------------------


def test_split_expense_and_resend_work_in_a_transaction(app_client) -> None:
    # Dividir i «Tornar a enviar» escriuen dins d'una transacció, i la resposta porta els
    # participants. Abans, la vista els llegia després d'escriure i Firestore responia 500
    # (ReadAfterWriteError): els tests de memòria no ho podien veure.
    headers = _login(app_client)
    body = {
        "concept": "Sopar d'aniversari",
        "total": 4500,
        "myShare": 1500,
        "parts": [{"toUserId": "usr-05", "amount": 1500}, {"toUserId": "usr-03", "amount": 1500}],
    }

    created = app_client.post("/api/split-expenses", json=body, headers=headers)
    assert created.status_code == 201, created.text
    split = created.json()
    izan_request = next(part["requestId"] for part in split["parts"] if part["to"]["id"] == "usr-05")
    # Izan la rebutja (US-40), i qui l'ha dividida la hi torna a enviar (US-31).
    assert app_client.post(f"/api/money-requests/{izan_request}/reject", headers={"X-User-Id": "5"}).status_code == 200
    resent = app_client.post(f"/api/split-expenses/{split['id']}/parts/usr-05/resend", headers=headers)

    assert resent.status_code == 201, resent.text
    izan_part = next(part for part in resent.json()["parts"] if part["to"]["id"] == "usr-05")
    assert (izan_part["status"], izan_part["requestId"] != izan_request) == ("pending", True)
