# CI/CD

This repo has one GitHub Actions pipeline ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)).
It runs the backend checks (in memory and on the Firestore emulator) and the frontend checks on every PR and push to `develop`, `main` and `story/**` branches,
and a final gate job `ci` that is the **required status check for merging**.

- Workflow: GitHub Actions, defined in `.github/workflows/ci.yml` (workflow name `CI`, gate job `ci`).
- Environments: **Node 22** for the frontend, **Python 3.12** and **Ruff 0.17.3** for the backend, and **Java 21** with **firebase-tools 15.32.1** for the Firestore emulator.
- Permissions: the workflow requests only `contents: read` (least privilege; no secrets needed).
- Deploy: a second workflow ([`deploy.yml`](../.github/workflows/deploy.yml))
  triggers on push to `main`; deploy jobs are gated by `DEPLOY_ENABLED` (see
  [`docs/deploy.md`](deploy.md)).

---

## Pipeline map

```
                            ┌──────────────┐
        PR / push ─────────►│    checkout  │
        to develop / main   └──────┬───────┘
        or story/**                │
              ┌────────────────────┼─────────────────────┐
              ▼                    ▼                     ▼
        ┌───────────┐       ┌────────────┐        ┌───────────┐
        │  backend  │       │ firestore  │        │ frontend  │
        │  (py3.12) │       │ (py3.12 +  │        │ (node 22) │
        │   ruff    │       │  java 21)  │        │   lint    │
        │ compileall│       │  pytest on │        │ type-check│
        │   pytest  │       │  emulator  │        │   test    │
        │ (memory)  │       │            │        │   build   │
        └─────┬─────┘       └──────┬─────┘        └─────┬─────┘
              └────────────────────┼─────────────────────┘
                                   ▼
                            ┌───────────┐
                            │    ci     │   ← gate: all three must be green
                            └───────────┘

            push to main (green ci) ──► Deploy  (see docs/deploy.md)
```

- PR / push to `develop`, `main` or a `story/**` branch → the three jobs `backend`, `firestore` and `frontend` run in parallel. Story branches get the same checks, so a story is green before it reaches `develop` (skill `gitflow`).
- All three finish → the **gate job `ci`** marks the whole pipeline pass/fail.
- Push to `main` → after green `ci`, the deploy flow takes over (later effort).
- Manual runs (`workflow_dispatch`) and reusable runs (`workflow_call`) are supported.
  `workflow_dispatch` only appears once the workflow exists on the default branch
  (`main`); `pull_request`/`push` already work from `develop`.
- Trigger reference (what fires when): see the *Triggers* table in `README.md`.

## How to read a run

- **In the browser:** repo → *Actions* tab → pick the run → the `ci` job shows
  the overall state; click the red step inside `backend` / `frontend` to see the logs.
- **From the terminal:**

```bash
gh pr checks                 # status of every check on the current PR
gh run list --limit 5        # recent runs
gh run view --log-failed     # only the failing steps of the last run
```

**What "green/red" means:** the required check is `ci`. If `backend`,
`firestore` or `frontend` fails, `ci` fails with it (it waits with `if: always()` and then
asserts the three results are `success`). Merge is blocked while `ci` is red.

## Check ↔ local command

Every CI step maps to a command you run locally first:

| CI job | Step | Local command (run from repo root) |
|--------|------|------------------------------------|
| backend | Ruff | `cd backend && .venv/bin/ruff check .` (or `uvx ruff check .`) |
| backend | Compile check | `cd backend && .venv/bin/python -m compileall -q app` |
| backend | pytest | `cd backend && .venv/bin/python -m pytest tests/ -q` |
| firestore | pytest (Firestore emulator) | `cd backend && TEST_STORAGE=firestore npx firebase-tools@15.32.1 emulators:exec --only firestore --project demo-evolt "python -m pytest tests/ -q"` (see [Firestore job](#firestore-job)) |
| frontend | Lint | `cd frontend && npm run lint` |
| frontend | Type check | `cd frontend && npm run type-check` |
| frontend | Unit tests | `cd frontend && npm run test` |
| frontend | Build | `cd frontend && npm run build` |
| frontend | (all four above) | `cd frontend && npm run check` |
| ci | gate | everything above green |

If it works locally, it almost certainly works in CI — same commands, slightly
different versions (**CI pins Node 22 and Python 3.12; your local versions may
be newer** — a tiny local-only difference is possible but rare).

## Adding or editing a check

Rules for changing `.github/workflows/ci.yml`:

1. **Step vs job:** a *step* is one extra line inside an existing job
   (e.g. add `mypy` to the `backend` job before `pytest`). A *job* is a new
   parallel lane (e.g. a `docs` job).
2. **If you add a job, add it to `ci.needs`** — otherwise the gate can go green
   while your new job fails (it only asserts what it waits for).
3. **Never rename `ci`.** It is THE required status check name; renaming breaks
   branch protection silently.
4. **Never add `paths:` filters**, and if you must, update branch protection
   (with `paths:` filters the required `ci` check is never reported for
   unrelated PRs, so they stay blocked forever — see
   [`docs/branch-protection.md`](branch-protection.md)).
5. Keep `permissions: contents: read`; add threat minimization, not power.
6. No secrets in `ci.yml`; secrets belong to deploy workflows only
   (see [`docs/deploy.md`](deploy.md)).

## Reproduce CI locally

Before pushing, run what CI runs:

```bash
# frontend — all four checks in one line
cd frontend && npm run check

# backend — ruff + compile check + pytest
cd backend
.venv/bin/ruff check .
.venv/bin/python -m compileall -q app
.venv/bin/python -m pytest tests/ -q
```

Notes:

- `npm run check` = `npm run lint && npm run type-check && npm run test && npm run build`.
- CI installs with `npm ci` (clean, lockfile-driven). If your local run passes
  but CI fails right after `npm ci`, your `package-lock.json` is out of sync;
  `rm -rf node_modules && npm ci && npm run lint` reproduces it.
- CI pins **Node 22 / Python 3.12 / Ruff 0.17.3**; check your local versions
  with `node --version` / `python --version` if results differ.
- Ruff is a dev tool, not a runtime dependency; it is installed only in CI.
  Locally: `.venv/bin/pip install ruff==0.17.3` once, or `uvx ruff check .`.
  Full Ruff guide: [`backend/README.md`](../backend/README.md).
- ESLint is **type-aware** (`recommendedTypeChecked`). Known findings that are
  not fixed yet are kept as **warnings**, so `npm run lint` still exits 0;
  only errors fail the job.
- **Node ≥ 25 on your machine:** Node ships an experimental global
  `localStorage` that shadows jsdom and makes 5 `useBalanceVisibility` tests
  fail. CI (Node 22) is unaffected; locally run
  `NODE_OPTIONS=--no-webstorage npm run test` (or use Node 22/24).

## Failure triage

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| `ci` red, `backend` green, `frontend` red | One frontend step failed | Red step in the run → same command locally |
| `Lint` fails only on CI | ESLint version differs (`~` vs `^`), or local uncommitted files | `npm ci`, re-run locally |
| `npm ci` fails in CI | `package-lock.json` out of sync | Re-install locally with the lock (`rm -rf node_modules && npm ci`), commit the lock |
| `Ruff` fails only on CI | Local code was not linted, or Ruff version differs | `cd backend && uvx ruff check .`; CI pins 0.17.3 |
| `pytest` fails only on CI | Local data state (in-memory seed) or Python version | Read the failing test; CI uses Python 3.12 |
| `ci` red although both jobs green | Gate run was from an older definition / manual skip | Re-run; never rename `ci` |
| Both jobs red right after checkout | YAML syntax broken | `python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"` |
| No run at all | Push touched only filtered paths — **must not happen**: the workflow has no `paths:` filters | Remove the filter |

## Firestore job

The `backend` job runs the tests in memory, which is fast but does not use the
repositories that production uses (`STORAGE=firestore`, docs/api.md §8.13). The
`firestore` job (TR05.4) runs **the same `pytest` suite on the Firestore emulator**,
so a change that only breaks with Firestore turns `ci` red before it reaches `develop`.

**What it does**, in `.github/workflows/ci.yml`:

1. Installs Python 3.12 and `backend/requirements.txt` (as `backend`), Java 21
   (`actions/setup-java`, the emulator is a Java program) and Node 22.
2. Caches the emulator download (`~/.cache/firebase/emulators`), keyed by the
   firebase-tools version.
3. Runs `npx firebase-tools@15.32.1 emulators:exec --only firestore --project demo-evolt "python -m pytest tests/ -q"`
   with `TEST_STORAGE=firestore`. `emulators:exec` starts the emulator with the
   repo's `firebase.json`, sets `FIRESTORE_EMULATOR_HOST` for the command and stops
   the emulator when pytest ends; the job fails if pytest fails.

**Why it is safe:**

- `demo-evolt` is a `demo-` project: the emulator never contacts the real Firebase
  project (`evolt-dev-…` in `.firebaserc`), and the job needs no credentials or secrets.
- firebase-tools is not a dependency of the repo: it runs with `npx` and an **exact
  version** (`FIREBASE_TOOLS_VERSION` in the job), so `package.json` and
  `requirements.txt` do not change. Update the version on purpose, in its own PR.

**What runs where.** With `TEST_STORAGE=firestore` (see `backend/tests/conftest.py`),
each API test gets its own emulator project with a fresh seed. Tests that read or
patch the in-memory data directly are skipped (the `seed` fixture with `client`, and
`@pytest.mark.memory_only`), and `tests/test_firestore.py`, which is skipped in the
`backend` job, runs here. So a test that needs to work on both storages should check
the state **through the API** (or the active repository), not through `app.state.seed`.

**Run it locally** (Java 21 and Node needed), from `backend/`:

```bash
TEST_STORAGE=firestore npx firebase-tools@15.32.1 emulators:exec --only firestore --project demo-evolt "python -m pytest tests/ -q"
```

On Windows PowerShell, set `$env:TEST_STORAGE = "firestore"` first. If port 8080 is
already taken (another emulator open), stop it first: `firebase.json` fixes the port.
The full suite takes longer than in memory (every test talks to the emulator), so
the job has `timeout-minutes: 20`.

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| `firestore` red, `backend` green | The test or the code only works in memory | Run the failing test locally with the command above; read the state through the API, not `app.state.seed` |
| `Could not start Firestore Emulator, port taken` | Another emulator open locally | Stop it, then run again |
| `DEADLINE_EXCEEDED` in a test | The emulator was slow or paused (a laptop that went to sleep) | Run again; in CI, re-run the job |

## Kanban automation

`.github/workflows/project-status.yml` (name `Kanban`) moves the issues a PR links to across the
[Kanban Evolt](https://github.com/orgs/UB-ES-F3-2026/projects/4) board, so nobody has to drag cards.
The logic is in `.github/scripts/project-status.mjs`, and its tests run in the `frontend` CI job.

**A PR links an issue** with `Refs #N`, `Closes #N`, `Fixes #N` or `Resolves #N` in its body.
A bare `#N` or `issue #N` does not count, because PRs also cite other issues (dependencies, reviews).

| PR event | Task issue (`T…`, docs, fixes) | Story issue (`US-…`) |
|---|---|---|
| Opened or ready for review | → **In review** | Story PR (base `develop` or `main`) → **In review**; task PR → **In progress** |
| Opened as draft, or back to draft | → **In progress** | Task PR → **In progress** |
| Merged | → **Done** | Story PR → **Done**; task PR → **In progress** |
| Closed without merging | nothing | nothing |

A card never leaves **Done**, and a story never goes back from **In review**. An issue that is
not on the board is added. The workflow does not close issues: the team closes them after
filling in the hours and the AI note.

**Token.** `GITHUB_TOKEN` cannot write an organization project, so the job needs the repository
secret `PROJECT_TOKEN`. Without it, the job only logs a notice and stays green. If the board
cannot be updated (a missing permission, a rate limit), the job shows a warning and also stays
green: a board problem never looks like a broken build.

1. A team member with write access to the board creates a token. A fine-grained token has
   resource owner `UB-ES-F3-2026`, repository `F3-Evolt`, and the permissions
   *Organization → Projects: Read and write*, *Pull requests: Read* and *Issues: Read*. A classic
   token needs the `project` and `repo` scopes.
2. `gh secret set PROJECT_TOKEN` (paste the token; it is never printed or committed).

**Replay a PR locally** (read-only with `--dry-run`):

```bash
PROJECT_TOKEN=$(gh auth token) node .github/scripts/project-status.mjs --pr 205 --dry-run
```

## Related docs

- See [`docs/branch-protection.md`](branch-protection.md): required status check `ci`, no pushes straight to `develop`/`main`.
- See [`docs/deploy.md`](deploy.md): what runs after `main` is green, the `DEPLOY_ENABLED` gate and the secrets/variables to set.
