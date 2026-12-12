"""Tests de T35.1: XP del mes complert (docs/api.md §18.9).

Proves PR-27 a PR-33 de docs/proves-moviments.md: donar els XP i que `GET /api/home` els
porti una sola vegada a `pendingXp` (US-24, §20.8), amb `levelUp` si fan pujar de nivell.

Executar des de backend/:  python -m pytest tests/test_budget_xp.py
"""

import threading
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.data import seed as seed_module
from app.data.seed import DEMO_USER_ID, EMPTY_USER_ID, SeedData, build_seed
from app.models import MADRID_TZ, XP_BUDGET_MONTH, XP_GAIN
from app.repositories import (
    AccountRepository,
    BudgetRepository,
    MovementRepository,
    PotRepository,
    UserRepository,
    XpRepository,
)
from app.repositories.atomic import DIRECT
from app.services import (
    analysis_service,
    budget_service,
    movement_service,
    pot_service,
    topup_service,
    transfer_service,
)
from app.services.budget_service import give_budget_month_xp, is_completed_month, months_to_check, set_budget
from app.services.months import month_name, next_month

# T0 de docs/proves-moviments.md: les dates del seed són relatives a aquest dia.
T0 = datetime(2026, 11, 3, 10, 0, 0, tzinfo=MADRID_TZ)
DECEMBER = datetime(2026, 12, 1, 9, 0, 0, tzinfo=MADRID_TZ)
JANUARY = datetime(2027, 1, 5, 9, 0, 0, tzinfo=MADRID_TZ)
FEBRUARY = datetime(2027, 2, 5, 9, 0, 0, tzinfo=MADRID_TZ)
USER_2 = {"X-User-Id": str(EMPTY_USER_ID)}
# L'usuari 1 del seed té 120 XP (§20.13).
SEED_XP = 120


class Clock:
    def __init__(self) -> None:
        self.now = T0


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    """Rellotge a T0 als pressupostos, al seed i als serveis que creen despeses o XP."""
    clock = Clock()
    for module in (
        budget_service,
        analysis_service,
        movement_service,
        transfer_service,
        topup_service,
        pot_service,
        seed_module,
    ):
        monkeypatch.setattr(module, "now_madrid", lambda: clock.now)
    return clock


@pytest.fixture
def seed(client: TestClient, clock: Clock) -> SeedData:
    fixed = build_seed(now=T0)
    client.app.state.seed = fixed
    return fixed


def _budget_entries(seed: SeedData, user_id: int = DEMO_USER_ID) -> list[tuple[int, str, str]]:
    """Les entrades `budget_month` de l'historial, en l'ordre en què es van crear."""
    entries = [entry for entry in seed.xp_entries if entry.user_id == user_id and entry.reason == XP_BUDGET_MONTH]
    return [(entry.amount, entry.type, entry.concept) for entry in sorted(entries, key=lambda entry: entry.seq)]


def _set(client: TestClient, category: str, amount: int) -> None:
    assert client.post(f"/api/budgets/{category}", json={"amount": amount}).status_code == 200


def _send(client: TestClient, amount: int, concept: str) -> None:
    body = {"toUserId": "usr-02", "amount": amount, "concept": concept}
    assert client.post("/api/transfers", json=body).status_code == 201


NOVEMBER_XP = (50, XP_GAIN, "Pressupostos complerts a novembre")


# --- Funcions pures ------------------------------------------------------------------


def test_month_names_are_lowercase_catalan() -> None:
    assert [month_name(f"2026-{number:02d}") for number in (1, 3, 11, 12)] == ["gener", "març", "novembre", "desembre"]
    assert (next_month("2026-11"), next_month("2026-12")) == ("2026-12", "2027-01")


def test_months_to_check_start_at_the_first_budget_and_skip_the_current_one() -> None:
    amounts = {"food": {"2026-10": 3000}, "home": {"2026-11": None}}

    assert months_to_check(amounts, frozenset(), "2027-01") == ["2026-10", "2026-11", "2026-12"]
    assert months_to_check(amounts, frozenset({"2026-11"}), "2027-01") == ["2026-10", "2026-12"]
    assert months_to_check(amounts, frozenset(), "2026-10") == []
    assert months_to_check({}, frozenset(), "2027-01") == []


@pytest.mark.parametrize(
    ("amounts", "spent", "completed"),
    [
        ({"food": {"2026-11": 3000}}, {"food": 2350}, True),
        ({"food": {"2026-11": 2350}}, {"food": 2350}, True),  # just el 100 % no és superat
        ({"food": {"2026-11": 2349}}, {"food": 2350}, False),
        ({"food": {"2026-11": 3000}, "other": {"2026-11": 900}}, {"food": 100, "other": 1000}, False),
        ({"food": {"2026-11": None}}, {"food": 0}, False),  # tret abans d'acabar el mes
        ({"food": {"2026-12": 3000}}, {}, False),  # el pressupost és del mes següent
        ({}, {}, False),
    ],
)
def test_a_completed_month_has_a_budget_and_none_exceeded(amounts: dict, spent: dict, completed: bool) -> None:
    assert is_completed_month("2026-11", amounts, spent) is completed


# --- PR-27 a PR-33 -------------------------------------------------------------------


def test_pr27_a_completed_month_gives_50_xp_on_the_next_request(client: TestClient, seed: SeedData, clock: Clock) -> None:
    _set(client, "food", 3000)
    outbox_before = len(seed.outbox)
    clock.now = DECEMBER

    response = client.get("/api/home")

    assert response.status_code == 200
    assert seed.users[DEMO_USER_ID].xp == SEED_XP + 50
    assert _budget_entries(seed) == [NOVEMBER_XP]
    [entry] = [entry for entry in seed.xp_entries if entry.reason == XP_BUDGET_MONTH]
    assert entry.date == DECEMBER
    # La mateixa resposta ja porta l'avís «+50 XP · Pressupostos complerts a novembre».
    assert response.json()["pendingXp"] == {
        "changes": [
            {
                "id": entry.id,
                "amount": 50,
                "type": "gain",
                "reason": "budget_month",
                "concept": "Pressupostos complerts a novembre",
                "date": "2026-12-01T09:00:00+01:00",
            }
        ],
        "total": SEED_XP + 50,
        "level": 2,
        "levelUp": False,
    }
    # Aquests XP no envien cap missatge a la bústia (decisió del PO, 29/11).
    assert len(seed.outbox) == outbox_before


def test_pr28_each_month_gives_xp_only_once(client: TestClient, seed: SeedData, clock: Clock) -> None:
    _set(client, "food", 3000)
    clock.now = DECEMBER

    first = client.get("/api/home").json()["pendingXp"]
    later = [client.get("/api/home").json()["pendingXp"] for _ in range(2)]
    assert client.get("/api/movements").status_code == 200

    assert seed.users[DEMO_USER_ID].xp == SEED_XP + 50
    assert _budget_entries(seed) == [NOVEMBER_XP]
    # L'avís surt una sola vegada: les altres `GET /api/home` porten `changes` buit.
    assert len(first["changes"]) == 1
    assert all((pending["changes"], pending["levelUp"]) == ([], False) for pending in later)


def test_pr29_an_exceeded_budget_gives_no_xp(client: TestClient, seed: SeedData, clock: Clock) -> None:
    _set(client, "food", 3000)
    for amount in (100, 100, 500, 100):
        _send(client, amount, "Sopar")  # Menjar a 3150, per sobre dels 3000 (PR-17)
    clock.now = DECEMBER

    client.get("/api/home")

    assert seed.users[DEMO_USER_ID].xp == SEED_XP
    assert _budget_entries(seed) == []


def test_pr30_a_budget_removed_before_the_month_ends_gives_no_xp(
    client: TestClient, seed: SeedData, clock: Clock
) -> None:
    _set(client, "food", 3000)
    assert client.post("/api/budgets/food/delete").status_code == 200
    clock.now = DECEMBER

    client.get("/api/home")

    assert _budget_entries(seed) == []


def test_pr31_several_budgets_give_xp_once(client: TestClient, seed: SeedData, clock: Clock) -> None:
    _set(client, "food", 3000)
    _set(client, "shopping", 5000)  # 4590 gastats: al 91 %, però no superat
    clock.now = DECEMBER

    client.get("/api/home")

    assert seed.users[DEMO_USER_ID].xp == SEED_XP + 50
    assert _budget_entries(seed) == [NOVEMBER_XP]


def test_pr32_every_month_not_checked_yet_gives_xp(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # El pressupost de Menjar continua al desembre, i aquell mes no té despeses.
    _set(client, "food", 3000)
    clock.now = JANUARY

    client.get("/api/home")

    assert seed.users[DEMO_USER_ID].xp == SEED_XP + 100
    assert _budget_entries(seed) == [NOVEMBER_XP, (50, XP_GAIN, "Pressupostos complerts a desembre")]


def test_the_xp_that_raise_the_level_bring_the_celebration(client: TestClient, seed: SeedData, clock: Clock) -> None:
    # Tres mesos complerts (+150) porten de 120 a 270 XP, del nivell 2 al 3 (§20.5). L'avís
    # d'Inici porta `levelUp` (§18.9: «i després la celebració»), i les entrades ho recorden.
    _set(client, "food", 3000)
    clock.now = FEBRUARY

    pending = client.get("/api/home").json()["pendingXp"]

    assert [change["concept"] for change in pending["changes"]] == [
        "Pressupostos complerts a novembre",
        "Pressupostos complerts a desembre",
        "Pressupostos complerts a gener",
    ]
    assert (pending["total"], pending["level"], pending["levelUp"]) == (SEED_XP + 150, 3, True)
    assert all(entry.level_up for entry in seed.xp_entries if entry.reason == XP_BUDGET_MONTH)


def test_pr33_without_a_budget_there_is_no_xp(client: TestClient, seed: SeedData, clock: Clock) -> None:
    _set(client, "food", 3000)  # de l'usuari 1: no compta per a l'usuari 2
    clock.now = DECEMBER

    client.get("/api/home", headers=USER_2)

    assert seed.users[EMPTY_USER_ID].xp == 0
    assert _budget_entries(seed, EMPTY_USER_ID) == []


def test_the_answer_of_the_first_request_already_has_the_new_xp(
    client: TestClient, seed: SeedData, clock: Clock
) -> None:
    # §18.9: es mira abans de respondre. Una aportació al desembre ja suma els +50 al total.
    _set(client, "food", 3000)
    clock.now = DECEMBER

    response = client.post("/api/pots/pot-01/contributions", json={"amount": 100})

    assert response.status_code == 201
    xp = response.json()["xp"]
    assert xp["total"] == SEED_XP + 50 + 10
    # Els `changes` són els de l'acció: només l'aportació.
    assert [change["reason"] for change in xp["changes"]] == ["contribution"]


def test_two_requests_at_once_give_the_xp_once(client: TestClient, seed: SeedData, clock: Clock) -> None:
    _set(client, "food", 3000)
    clock.now = DECEMBER
    barrier = threading.Barrier(2)
    codes: list[int] = []

    def attempt() -> None:
        barrier.wait()
        codes.append(client.get("/api/home").status_code)

    threads = [threading.Thread(target=attempt) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert codes == [200, 200]
    assert seed.users[DEMO_USER_ID].xp == SEED_XP + 50


def test_reset_forgets_the_checked_months(client: TestClient, seed: SeedData, clock: Clock) -> None:
    _set(client, "food", 3000)
    clock.now = DECEMBER
    client.get("/api/home")

    assert client.post("/api/dev/reset").status_code == 200

    assert client.app.state.seed.budget_xp_months == set()


# --- Servei (sense HTTP) ----------------------------------------------------------------


def _repositories(seed: SeedData) -> dict:
    return {
        "accounts": AccountRepository(seed),
        "movements": MovementRepository(seed),
        "budgets": BudgetRepository(seed),
        "users": UserRepository(seed),
        "pots": PotRepository(seed),
        "xp_entries": XpRepository(seed),
    }


def test_a_failure_while_marking_the_month_leaves_no_xp(monkeypatch: pytest.MonkeyPatch) -> None:
    # Els XP i la marca del mes van junts: si la marca falla, no queda cap XP donat.
    seed = build_seed(now=T0)
    repositories = _repositories(seed)
    set_budget(DEMO_USER_ID, "food", 3000, repositories["accounts"], repositories["movements"], repositories["budgets"], now=T0)
    entries_before = len(seed.xp_entries)

    def broken(self: BudgetRepository, user_id: int, month: str, checked: bool) -> None:
        if checked:
            raise RuntimeError("Firestore no respon")

    monkeypatch.setattr(BudgetRepository, "set_xp_checked", broken)
    with pytest.raises(RuntimeError):
        give_budget_month_xp(DEMO_USER_ID, atomic=DIRECT, now=DECEMBER, **repositories)

    assert seed.users[DEMO_USER_ID].xp == SEED_XP
    assert len(seed.xp_entries) == entries_before
    assert seed.budget_xp_months == set()


def test_months_without_xp_are_also_marked_as_checked() -> None:
    # Un mes superat no dona XP i no es torna a mirar: encara que després es canviï la
    # categoria d'una despesa d'aquell mes, ja no en donarà.
    seed = build_seed(now=T0)
    repositories = _repositories(seed)
    set_budget(DEMO_USER_ID, "other", 900, repositories["accounts"], repositories["movements"], repositories["budgets"], now=T0)

    assert give_budget_month_xp(DEMO_USER_ID, atomic=DIRECT, now=DECEMBER, **repositories) == 0

    assert seed.budget_xp_months == {(DEMO_USER_ID, "2026-11")}
