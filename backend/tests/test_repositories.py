"""Tests de T07.4: repositoris en memòria.

Executar des de backend/:  python -m pytest tests/
"""

from datetime import UTC, date, datetime, timedelta

import pytest

from app.data.seed import (
    DEMO_USER_ID,
    EMPTY_USER_ID,
    MADRID_TZ,
    TOPUP_CONCEPT,
    build_seed,
)
from app.models import KIND_OTHER, KIND_TOPUP, TYPE_EXPENSE, TYPE_INCOME, OutboxMessage
from app.repositories import (
    AccountRepository,
    ClosedOutboxRepository,
    IdentifierChangeCodeRepository,
    MovementRepository,
    OutboxRepository,
    PasswordResetTokenRepository,
    PotRepository,
    SessionRepository,
    UserRepository,
    VerificationCodeRepository,
)

# Data fixa perquè els tests no depenguin del dia en què s'executen.
NOW = datetime(2026, 10, 13, 15, 0, 0, tzinfo=MADRID_TZ)


@pytest.fixture
def seed():
    return build_seed(now=NOW)


def _movement_kwargs(**overrides):
    """Arguments per defecte de MovementRepository.add()."""
    data = dict(
        account_id=DEMO_USER_ID,
        amount=1000,
        concept="Prova",
        date=NOW,
        type=TYPE_EXPENSE,
        icon="other",
        kind=KIND_OTHER,
    )
    data.update(overrides)
    return data


def _page(repository, account_id, offset, limit):
    """Ids d'una pàgina, per comparar llistes senceres d'un cop."""
    return [movement.id for movement in repository.list_by_account(account_id, offset, limit)]


# --- AccountRepository ----------------------------------------------------------


def test_get_account_by_demo_user(seed):
    account = AccountRepository(seed).get_by_user(DEMO_USER_ID)
    assert account is not None
    assert account.user_id == DEMO_USER_ID
    assert account.balance > 0
    assert account.balance == sum(m.signed_amount for m in seed.movements)


def test_get_account_by_empty_user(seed):
    account = AccountRepository(seed).get_by_user(EMPTY_USER_ID)
    assert account is not None
    assert account.balance == 0


def test_get_account_unknown_user_returns_none(seed):
    assert AccountRepository(seed).get_by_user(999) is None


def test_set_balance_writes_through_the_repository(seed):
    accounts = AccountRepository(seed)
    accounts.set_balance(DEMO_USER_ID, 12345)
    assert accounts.get_by_user(DEMO_USER_ID).balance == 12345
    assert accounts.get_by_user(EMPTY_USER_ID).balance == 0
    # Objecte viu: el canvi es veu sobre el seed original, no sobre una còpia.
    assert seed.accounts[DEMO_USER_ID].balance == 12345


@pytest.mark.parametrize("balance_cents", [12.5, "100", True, None])
def test_set_balance_rejects_non_int(seed, balance_cents):
    accounts = AccountRepository(seed)
    original = seed.accounts[DEMO_USER_ID].balance
    with pytest.raises(TypeError):
        accounts.set_balance(DEMO_USER_ID, balance_cents)
    assert seed.accounts[DEMO_USER_ID].balance == original


def test_set_balance_unknown_user_raises(seed):
    accounts = AccountRepository(seed)
    with pytest.raises(KeyError):
        accounts.set_balance(999, 1000)


# --- PotRepository --------------------------------------------------------------


def test_list_pots_by_demo_user(seed):
    pots = PotRepository(seed).list_by_user(DEMO_USER_ID)
    assert [(pot.name, pot.balance) for pot in pots] == [
        ("Vacances", 15000),
        ("Emergències", 10000),
        ("Regal d'aniversari", 5000),
    ]
    assert all(pot.user_id == DEMO_USER_ID for pot in pots)


def test_list_pots_by_empty_user_returns_empty(seed):
    assert PotRepository(seed).list_by_user(EMPTY_USER_ID) == []


# --- MovementRepository: llistat i paginació ------------------------------------


def test_list_returns_newest_first(seed):
    movements = MovementRepository(seed)
    account_id = seed.accounts[DEMO_USER_ID].id
    assert _page(movements, account_id, 0, 30) == [f"mov-{number:02d}" for number in range(30, 0, -1)]
    page = movements.list_by_account(account_id, 0, 30)
    assert all(first.date >= second.date for first, second in zip(page, page[1:], strict=False))


def test_tie_on_date_puts_later_created_first(seed):
    movements = MovementRepository(seed)
    account_id = seed.accounts[DEMO_USER_ID].id
    page = movements.list_by_account(account_id, 0, 3)
    assert [movement.id for movement in page] == ["mov-30", "mov-29", "mov-28"]
    # mov-29 i mov-28 tenen la data idèntica a propòsit; guanya el seq més gran (P4).
    assert page[1].concept == "Bizum enviat" and page[1].seq == 29
    assert page[2].concept == "Supermercat" and page[2].seq == 28
    assert page[1].date == page[2].date


def test_pages_are_stable_and_contiguous(seed):
    movements = MovementRepository(seed)
    account_id = seed.accounts[DEMO_USER_ID].id
    assert _page(movements, account_id, 0, 3) + _page(movements, account_id, 3, 3) == _page(
        movements, account_id, 0, 6
    )


def test_last_page_is_partial(seed):
    movements = MovementRepository(seed)
    account_id = seed.accounts[DEMO_USER_ID].id
    assert _page(movements, account_id, 28, 5) == ["mov-02", "mov-01"]


@pytest.mark.parametrize("offset", [30, 31, 999])
def test_offset_beyond_total_returns_empty_page(seed, offset):
    movements = MovementRepository(seed)
    account_id = seed.accounts[DEMO_USER_ID].id
    # offset ≥ total no és error: pàgina buida (P3), l'error el faria el router.
    assert _page(movements, account_id, offset, 20) == []
    assert movements.count_by_account(account_id) == 30


def test_count_by_account(seed):
    movements = MovementRepository(seed)
    assert movements.count_by_account(seed.accounts[DEMO_USER_ID].id) == 30
    assert movements.count_by_account(seed.accounts[EMPTY_USER_ID].id) == 0


def test_list_by_empty_account_returns_empty(seed):
    movements = MovementRepository(seed)
    account_id = seed.accounts[EMPTY_USER_ID].id
    assert _page(movements, account_id, 0, 20) == []


@pytest.mark.parametrize("offset, limit", [(-1, 20), (0, 0), (0, -5)])
def test_list_rejects_invalid_pagination(seed, offset, limit):
    movements = MovementRepository(seed)
    account_id = seed.accounts[DEMO_USER_ID].id
    with pytest.raises(ValueError):
        movements.list_by_account(account_id, offset, limit)


# --- MovementRepository: add ----------------------------------------------------


def test_add_assigns_id_and_seq_from_counters(seed):
    movements = MovementRepository(seed)
    first = movements.add(**_movement_kwargs())
    assert (first.id, first.seq) == ("mov-31", 31)
    assert seed.next_movement_number == 32
    assert seed.next_movement_seq == 32
    second = movements.add(**_movement_kwargs())
    assert (second.id, second.seq) == ("mov-32", 32)
    assert len(seed.movements) == 32
    assert len({movement.id for movement in seed.movements}) == 32
    assert len({movement.seq for movement in seed.movements}) == 32


def test_added_movement_is_visible_and_lists_first(seed):
    movements = MovementRepository(seed)
    account_id = seed.accounts[DEMO_USER_ID].id
    added = movements.add(**_movement_kwargs())
    assert movements.count_by_account(account_id) == 31
    page = movements.list_by_account(account_id, 0, 1)
    assert page[0] is added


@pytest.mark.parametrize(
    "overrides",
    [
        {"amount": 0},
        {"icon": "pizza"},
        {"kind": KIND_TOPUP, "type": TYPE_EXPENSE},
        {"date": NOW.replace(microsecond=1)},
    ],
)
def test_add_invalid_data_stores_nothing(seed, overrides):
    movements = MovementRepository(seed)
    with pytest.raises((ValueError, TypeError)):
        movements.add(**_movement_kwargs(**overrides))
    # Tot o res: res desat i comptadors intactes.
    assert movements.count_by_account(seed.accounts[DEMO_USER_ID].id) == 30
    assert len(seed.movements) == 30
    assert seed.next_movement_number == 31
    assert seed.next_movement_seq == 31


# --- MovementRepository: sum_topups_on_day --------------------------------------


def test_sum_topups_on_day_matches_seed_topups(seed):
    movements = MovementRepository(seed)
    account_id = seed.accounts[DEMO_USER_ID].id
    assert movements.sum_topups_on_day(account_id, (NOW - timedelta(days=30)).date()) == 20000
    assert movements.sum_topups_on_day(account_id, (NOW - timedelta(days=15)).date()) == 15000
    # El dia anterior té moviments, però cap recàrrega.
    assert movements.sum_topups_on_day(account_id, (NOW - timedelta(days=1)).date()) == 0
    # El seed no té cap recàrrega avui (§6).
    assert movements.sum_topups_on_day(account_id, NOW.date()) == 0


def test_sum_topups_ignores_other_kind_with_topup_concept(seed):
    movements = MovementRepository(seed)
    account_id = seed.accounts[DEMO_USER_ID].id
    movements.add(
        **_movement_kwargs(
            kind=KIND_OTHER,
            concept=TOPUP_CONCEPT,
            icon="transfer",
            type=TYPE_INCOME,
            date=NOW,
        )
    )
    # Es filtra per kind, mai pel text del concepte (§6).
    assert movements.sum_topups_on_day(account_id, NOW.date()) == 0


def test_sum_topups_counts_only_the_given_account(seed):
    movements = MovementRepository(seed)
    demo_account = seed.accounts[DEMO_USER_ID].id
    empty_account = seed.accounts[EMPTY_USER_ID].id
    movements.add(
        **_movement_kwargs(
            account_id=empty_account,
            kind=KIND_TOPUP,
            icon="topup",
            type=TYPE_INCOME,
            date=NOW,
        )
    )
    assert movements.sum_topups_on_day(demo_account, NOW.date()) == 0
    assert movements.sum_topups_on_day(empty_account, NOW.date()) == 1000


@pytest.mark.parametrize(
    "moment, expected",
    [
        (datetime(2026, 10, 13, 0, 0, 0, tzinfo=MADRID_TZ), 1000),
        (datetime(2026, 10, 13, 23, 59, 59, tzinfo=MADRID_TZ), 1000),
        (datetime(2026, 10, 12, 23, 59, 59, tzinfo=MADRID_TZ), 0),
        (datetime(2026, 10, 14, 0, 0, 0, tzinfo=MADRID_TZ), 0),
    ],
)
def test_sum_topups_day_boundaries(seed, moment, expected):
    movements = MovementRepository(seed)
    account_id = seed.accounts[DEMO_USER_ID].id
    movements.add(**_movement_kwargs(kind=KIND_TOPUP, icon="topup", type=TYPE_INCOME, date=moment))
    assert movements.sum_topups_on_day(account_id, NOW.date()) == expected


def test_sum_topups_handles_dst_and_foreign_offsets(seed):
    movements = MovementRepository(seed)
    account_id = seed.accounts[DEMO_USER_ID].id
    # El 25/10/2026 Madrid passa de +02:00 a +01:00.
    morning = datetime(2026, 10, 25, 0, 30, tzinfo=MADRID_TZ)
    evening = datetime(2026, 10, 25, 23, 30, tzinfo=MADRID_TZ)
    # 23:30 UTC = 26/10 00:30 a Madrid: un altre dia, malgrat la mateixa data UTC.
    utc_instant = datetime(2026, 10, 25, 23, 30, tzinfo=UTC)
    for moment in (morning, evening, utc_instant):
        movements.add(**_movement_kwargs(kind=KIND_TOPUP, icon="topup", type=TYPE_INCOME, date=moment))
    assert movements.sum_topups_on_day(account_id, date(2026, 10, 25)) == 2000
    assert movements.sum_topups_on_day(account_id, date(2026, 10, 26)) == 1000


# --- UserRepository i compte nou (T01.2) -----------------------------------------------


def _new_user(users, identifier="ana@x.com"):
    return users.add(
        name="",
        identifier=identifier,
        identifier_type="email",
        password_hash="$2b$12$hash",
        status="pending",
    )


def test_find_by_identifier_is_exact(seed):
    users = UserRepository(seed)

    assert users.find_by_identifier("demo@evolt.test").id == DEMO_USER_ID
    assert users.find_by_identifier("buit@evolt.test").id == EMPTY_USER_ID
    # Normalitzar és feina del servei: el repositori compara tal qual.
    assert users.find_by_identifier("DEMO@evolt.test") is None
    assert users.find_by_identifier("ningu@x.com") is None


def test_add_user_gets_a_new_id_and_is_findable(seed):
    users = UserRepository(seed)

    ana = _new_user(users)
    pau = _new_user(users, "pau@x.com")

    # El seed té 9 usuaris (T13.2 i el premium de la T29.1).
    assert (ana.id, pau.id) == (10, 11)
    assert users.get(ana.id) is ana
    assert users.find_by_identifier("pau@x.com") is pau
    assert seed.next_user_id == 12


def test_get_unknown_user_is_none(seed):
    assert UserRepository(seed).get(99) is None


def test_create_account_for_new_user_starts_at_zero(seed):
    user = _new_user(UserRepository(seed))
    accounts = AccountRepository(seed)

    account = accounts.create_for_user(user.id)

    assert account.balance == 0
    assert accounts.get_by_user(user.id) is account


def test_user_cannot_get_a_second_account(seed):
    with pytest.raises(ValueError):
        AccountRepository(seed).create_for_user(DEMO_USER_ID)


# --- SessionRepository (T03.1) ---------------------------------------------------------


def test_create_session_gets_a_random_token(seed):
    sessions = SessionRepository(seed)

    first = sessions.create(DEMO_USER_ID, NOW)
    second = sessions.create(DEMO_USER_ID, NOW)

    assert first.token != second.token
    assert len(first.token) >= 32
    assert (first.user_id, first.last_activity) == (DEMO_USER_ID, NOW)
    assert sessions.get(first.token) is first


def test_touch_and_delete_session(seed):
    sessions = SessionRepository(seed)
    session = sessions.create(DEMO_USER_ID, NOW)

    sessions.touch(session.token, NOW + timedelta(minutes=3))
    assert sessions.get(session.token).last_activity == NOW + timedelta(minutes=3)

    sessions.delete(session.token)
    sessions.delete(session.token)  # tancar-la dues vegades no falla
    assert sessions.get(session.token) is None


def test_seed_has_no_sessions(seed):
    assert seed.sessions == {}


# --- Codis de verificació i bústia (T02.1) ---------------------------------------------


def test_replace_code_invalidates_the_previous_one(seed):
    codes = VerificationCodeRepository(seed)

    codes.replace(DEMO_USER_ID, "111111", NOW)
    codes.record_failure(DEMO_USER_ID)
    codes.replace(DEMO_USER_ID, "222222", NOW + timedelta(minutes=1))

    current = codes.get(DEMO_USER_ID)
    assert (current.code, current.failed_attempts) == ("222222", 0)


def test_record_failure_counts_and_delete_removes(seed):
    codes = VerificationCodeRepository(seed)
    codes.replace(DEMO_USER_ID, "111111", NOW)

    assert [codes.record_failure(DEMO_USER_ID) for _ in range(3)] == [1, 2, 3]
    codes.delete(DEMO_USER_ID)
    codes.delete(DEMO_USER_ID)
    assert codes.get(DEMO_USER_ID) is None


def test_set_user_status(seed):
    users = UserRepository(seed)
    user = _new_user(users)

    users.set_status(user.id, "active")

    assert users.get(user.id).status == "active"
    with pytest.raises(ValueError):
        users.set_status(user.id, "blocked")


def test_set_login_state(seed):
    # T03.2: el servei decideix els valors; el repositori només els desa.
    users = UserRepository(seed)
    user = users.get(DEMO_USER_ID)
    assert (user.failed_logins, user.locked_until) == (0, None)

    users.set_login_state(DEMO_USER_ID, failed_logins=3, locked_until=NOW)
    assert (users.get(DEMO_USER_ID).failed_logins, users.get(DEMO_USER_ID).locked_until) == (3, NOW)

    users.set_login_state(DEMO_USER_ID, failed_logins=0, locked_until=None)
    assert (users.get(DEMO_USER_ID).failed_logins, users.get(DEMO_USER_ID).locked_until) == (0, None)
    with pytest.raises(KeyError):
        users.set_login_state(999, failed_logins=0, locked_until=None)


def test_password_reset_token_replace_get_and_use(seed):
    # T04.1: un token nou per usuari esborra l'anterior.
    tokens = PasswordResetTokenRepository(seed)
    first = tokens.replace(DEMO_USER_ID, NOW)
    other_user = tokens.replace(2, NOW)
    second = tokens.replace(DEMO_USER_ID, NOW + timedelta(minutes=1))

    assert len(second.token) >= 32
    assert first.token != second.token
    assert tokens.get(first.token) is None
    assert tokens.get(second.token) is second
    assert tokens.get(other_user.token) is other_user
    assert not second.used

    tokens.mark_used(second.token)
    assert tokens.get(second.token).used


def test_set_password_hash(seed):
    users = UserRepository(seed)

    users.set_password_hash(DEMO_USER_ID, "$2b$12$nou")

    assert users.get(DEMO_USER_ID).password_hash == "$2b$12$nou"
    with pytest.raises(ValueError):
        users.set_password_hash(DEMO_USER_ID, "")


def test_set_notification_preferences(seed):
    users = UserRepository(seed)
    preferences = {"payments": True, "requests": False, "savings": True, "budgets": False}

    users.set_notification_preferences(DEMO_USER_ID, preferences)

    assert users.get(DEMO_USER_ID).notification_preferences == preferences
    assert users.get(2).notification_preferences == {"payments": True, "requests": True, "savings": True, "budgets": True}
    with pytest.raises(ValueError):
        users.set_notification_preferences(DEMO_USER_ID, {"requests": False})


def test_delete_sessions_of_a_user(seed):
    sessions = SessionRepository(seed)
    mine = [sessions.create(DEMO_USER_ID, NOW).token for _ in range(2)]
    other = sessions.create(2, NOW).token

    sessions.delete_for_user(DEMO_USER_ID)

    assert [sessions.get(t) for t in mine] == [None, None]
    assert sessions.get(other) is not None


def test_set_failed_password_changes(seed):
    # T37.1: comptador de «Canviar la contrasenya», a part dels errors de login.
    users = UserRepository(seed)
    assert users.get(DEMO_USER_ID).failed_password_changes == 0

    users.set_failed_password_changes(DEMO_USER_ID, 4)

    assert users.get(DEMO_USER_ID).failed_password_changes == 4
    assert users.get(DEMO_USER_ID).failed_logins == 0
    with pytest.raises(ValueError):
        users.set_failed_password_changes(DEMO_USER_ID, -1)
    with pytest.raises(KeyError):
        users.set_failed_password_changes(999, 0)


def test_delete_sessions_of_a_user_except_one(seed):
    # T37.1: canviar la contrasenya tanca les altres sessions, no la de qui la canvia.
    sessions = SessionRepository(seed)
    kept, closed = (sessions.create(DEMO_USER_ID, NOW).token for _ in range(2))
    other = sessions.create(2, NOW).token

    sessions.delete_for_user(DEMO_USER_ID, keep=kept)

    assert sessions.get(kept) is not None
    assert sessions.get(closed) is None
    assert sessions.get(other) is not None


def test_outbox_lists_newest_first_and_filters(seed):
    outbox = OutboxRepository(seed)
    for to in ("a@x.com", "b@x.com", "a@x.com"):
        outbox.add(OutboxMessage(to=to, channel="email", type="verification_code", text="t", date=NOW))

    assert [m.to for m in outbox.list()] == ["a@x.com", "b@x.com", "a@x.com"][::-1]
    assert len(outbox.list("a@x.com")) == 2
    assert outbox.list("ningu@x.com") == []


def test_outbox_remove_takes_out_only_that_message(seed):
    # Per desfer un enviament que falla a mitges (T14.1): un missatge igual d'abans es queda.
    outbox = OutboxRepository(seed)
    first = OutboxMessage(to="a@x.com", channel="email", type="transfer_sent", text="t", date=NOW)
    second = OutboxMessage(to="a@x.com", channel="email", type="transfer_sent", text="t", date=NOW)
    outbox.add(first)
    outbox.add(second)

    outbox.remove(second)

    assert outbox.list() == [first]
    assert outbox.list()[0] is first


def test_closed_outbox_remove_does_nothing():
    outbox = ClosedOutboxRepository()
    message = OutboxMessage(to="a@x.com", channel="email", type="transfer_sent", text="t", date=NOW)

    outbox.remove(message)

    assert outbox.list() == []


# --- Perfil (T36.2, docs/api.md §22.10) -----------------------------------------------


def test_set_user_name(seed):
    users = UserRepository(seed)

    users.set_name(DEMO_USER_ID, "Huabin Fu")

    assert users.get(DEMO_USER_ID).name == "Huabin Fu"


def test_find_user_by_phone(seed):
    users = UserRepository(seed)

    assert users.find_by_phone("+34611223302").id == 4
    assert users.find_by_phone("+34600000000") is None


def test_change_identifier_to_an_email_keeps_the_phone(seed):
    users = UserRepository(seed)

    users.change_identifier(DEMO_USER_ID, "usuari.demo@evolt.test", "email")

    user = users.get(DEMO_USER_ID)
    assert (user.identifier, user.identifier_type, user.phone) == ("usuari.demo@evolt.test", "email", "+34611223307")
    assert users.find_by_identifier("usuari.demo@evolt.test").id == DEMO_USER_ID
    assert users.find_by_identifier("demo@evolt.test") is None


def test_change_identifier_to_a_phone_is_also_the_search_phone(seed):
    users = UserRepository(seed)

    users.change_identifier(DEMO_USER_ID, "+34612345678", "phone")

    assert users.get(DEMO_USER_ID).phone == "+34612345678"
    assert users.find_by_phone("+34612345678").id == DEMO_USER_ID


def test_identifier_change_codes_replace_count_and_delete(seed):
    codes = IdentifierChangeCodeRepository(seed)
    codes.replace(DEMO_USER_ID, "a@x.com", "email", "111111", NOW)
    codes.record_failure(DEMO_USER_ID)

    codes.replace(DEMO_USER_ID, "+34612345678", "phone", "012345", NOW)

    change = codes.get(DEMO_USER_ID)
    assert (change.new_identifier, change.new_identifier_type, change.code, change.failed_attempts) == (
        "+34612345678",
        "phone",
        "012345",
        0,
    )
    assert [codes.record_failure(DEMO_USER_ID) for _ in range(2)] == [1, 2]
    codes.delete(DEMO_USER_ID)
    assert codes.get(DEMO_USER_ID) is None
