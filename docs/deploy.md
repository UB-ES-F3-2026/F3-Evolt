# Deploy runbook (T06.3)

Hosting is **Render** (PRs #107/#108, both services live). **Today Render's native
auto-deploy publishes `main`** on both services: merging the release PR is the deploy
(see [Release with native auto-deploy](#release-with-native-auto-deploy-today)).
**Pre-production** is a second copy of both services that publishes `develop`, with its
own Firestore project (see [Environments](#environments) and
[Pre-production](#pre-production-develop), TR06.5).

The other path, deploy hooks behind CI, lives in
[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml). It stays
**provider-agnostic** (driven by repository secrets/variables) and **dormant**: it
runs on every push to `main` and stays green with all deploy jobs skipped while
`DEPLOY_ENABLED` is unset. It must stay that way while native auto-deploy is on.

---

## Environments

Two deployed environments, identical except for their branch and their data. Only one
of them is production: test on pre-production, fix there, then promote with the release PR.

| Environment | Branch | Web | API | Firestore project | Updates when |
|-------------|--------|-----|-----|-------------------|--------------|
| **Production** | `main` | https://f3-evolt.onrender.com | https://evolt-api.onrender.com | Production's (set only on Render) | Every merge to `main`, that is, the release PR at the end of the sprint |
| **Pre-production** | `develop` | https://f3-evolt-preprod.onrender.com | https://evolt-api-preprod.onrender.com | `evolt-preprod` | Every merge to `develop`: a whole story, a technical task or a fix |

- Both use Render's native auto-deploy: a merge to the branch is the deploy, a few minutes
  later. Nothing deploys a story branch or a PR.
- The data never mix: pre-production writes only to `evolt-preprod`. Accounts, movements and
  pots created there do not reach the demo.
- On the free plan, both APIs sleep when idle: the first request after a while takes longer
  (cold start). The two static sites never sleep.

## Pre-production (`develop`)

Same services as production ([`README.md`](../README.md) → Deploy), with these differences.
Both pre-production services live in their own Render workspace (the DevOps one, not
production's), connected to the organization's repo through the Render GitHub app, which
the organization owner approved. Ask DevOps for access to its dashboard; the free instance
type is enough.

**Backend: Render Web Service `evolt-api-preprod`**

| Render setting | Value |
|----------------|-------|
| Branch | `develop` |
| Root directory, build, start, health check path | The same as production: `backend`, `pip install -r requirements.txt`, `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, `/api/health` |
| Auto-deploy | On commit |
| Secret file | `firestore-key.json`: the service-account key of `evolt-preprod` (Firebase → Project settings → Service accounts). Only on Render, never in the repo or the chat |

| Variable on Render | Value |
|--------------------|-------|
| `STORAGE` | `firestore` |
| `FIRESTORE_PROJECT_ID` | `evolt-preprod`, **never** production's project |
| `GOOGLE_APPLICATION_CREDENTIALS` | `/etc/secrets/firestore-key.json` (where Render puts the secret file) |
| `FRONTEND_ORIGINS` | `https://f3-evolt-preprod.onrender.com`, or the browser blocks every request (CORS) |
| `FRONTEND_URL` | `https://f3-evolt-preprod.onrender.com`, so the password-reset link opens pre-production and not the demo |
| `ENABLE_DEV_ROUTES` | `false`. With real Firestore they never turn on anyway (`backend/app/config.py`), so `POST /api/dev/reset` and `POST /api/dev/incoming-transfers` only exist locally |
| `ENABLE_DEV_OUTBOX` | `true`, to read verification codes and notices in the acceptance tests |
| `DEV_OUTBOX_KEY` | Secret: only on Render, shared inside the team, never in the repo, the chat or a URL (`docs/api.md` §8.12) |
| `ALLOW_X_USER_ID`, `SIMULATE_*` | Unset |

**Frontend: Render Static Site `f3-evolt-preprod`**

| Render setting | Value |
|----------------|-------|
| Branch | `develop` |
| Root directory, build, publish | The same as production: `frontend`, `npm ci && npm run build`, `dist` |
| Rewrite rule | `/*` → `/index.html` (action **Rewrite**), so deep links and reloads do not 404 |
| `VITE_API_URL` | `https://evolt-api-preprod.onrender.com` (no trailing slash) |
| `VITE_USE_MOCKS` | `false` |

**Do not touch `deploy.yml` or `DEPLOY_ENABLED` for pre-production.** That path is only for
`main`; if it were switched on, production would deploy twice (see
[Known technical debt](#known-technical-debt-native-auto-deploy-vs-deploy-hook)).

**Check a deploy:** on Render, the service's **Events** tab shows the `develop` commit as
**Live**. Then:

```bash
curl https://evolt-api-preprod.onrender.com/api/health     # {"status":"ok"}
# The simulated mailbox (the key is in the team's secrets, never in the command history):
curl -H "X-Dev-Key: $DEV_OUTBOX_KEY" "https://evolt-api-preprod.onrender.com/api/dev/outbox?to=demo@evolt.test"
```

**Seed.** The first time the backend starts on the empty `evolt-preprod`, it writes the seed
by itself (`ensure_seeded`). Later seed changes do not arrive by themselves, as in
production. To put the seed back (for example, before the regression or when a story changes
`seed.py`), someone with the `evolt-preprod` key runs:

```bash
cd backend
pip install -r requirements.txt
GOOGLE_APPLICATION_CREDENTIALS=/path/to/evolt-preprod-key.json   python -m app.data.firestore_seed --project evolt-preprod --confirm evolt-preprod
```

It deletes every collection of `evolt-preprod` and writes the seed again; tell the group
first, because anyone testing there is logged out and loses what they created. Never run it
with production's project id.

**Firestore indexes.** Render does not deploy [`firestore.indexes.json`](../firestore.indexes.json).
A query that filters by equality and by a range needs its composite index there, or it fails
with `FAILED_PRECONDITION` on real Firestore (the tests in memory do not notice). Today there
is one, from US-29 (#444): `premium_usage`, `user_id` ascending + `date` ascending, created on
`evolt-preprod` on 13/12/2026. When a PR changes that file, deploy it to `evolt-preprod` as
soon as the PR reaches `develop`, and to production's project at the release:

```bash
firebase deploy --only firestore:indexes --project evolt-preprod
```

Or create it by hand: Firebase console → Firestore → **Indexes** → **Create index**, with the
same collection, fields and order, query scope **Collection**. The index takes a few minutes
to go from **Building** to **Enabled**.

## Trigger and order

```
push to main / manual (workflow_dispatch)
        │
        ▼
      ci            ← reusable CI (.github/workflows/ci.yml), must be green
        │
        ▼
deploy-backend    ← POST to the backend deploy hook (Render example)
        │
        ▼
verify-health     ← poll GET {BACKEND_HEALTH_URL}/api/health until 200
        │           (20 attempts × 15 s ≈ 5 min of waits, ~8 min worst case)
        ▼
deploy-frontend   ← npm ci + build against the real API,
        │           POST to the frontend deploy hook (Render static site example)
        ▼
(optional)        ← poll FRONTEND_URL until 200 (12 × 15 s),
                    runs only when FRONTEND_URL is set
```

- Deploy jobs never run on `develop` or PRs — only `push` to `main` and
  `workflow_dispatch`.
- `concurrency: deploy-<ref>` with `cancel-in-progress: false`: two rapid
  pushes to `main` queue up instead of interrupting a half-done deploy.

## The `DEPLOY_ENABLED` gate

Every deploy job has `if: vars.DEPLOY_ENABLED == 'true'`.

- **Unset or anything other than exactly `true`** → the three deploy jobs are
  skipped and the workflow run is **green**.
- **`true`** → the chain runs: hook → health poll → frontend build + hook.

This is **deliberate**: `main` gets pushes every sprint, but the deploy hooks
and health URL are only configured once #107/#108 land and someone creates the
Render hooks. Without the gate, every merge to `main` would be red while those
secrets are missing. Only set the variable to `true` when hosting is actually
wired up.

## Secrets and variables

Set them in **repository** settings (Settings → Secrets and variables →
Actions).

| Name | Kind | Required to enable deploys | What it is |
|------|------|--------|------------|
| `BACKEND_DEPLOY_HOOK` | **secret** | yes | Render deploy hook URL — contains a token, never logged |
| `FRONTEND_DEPLOY_HOOK` | **secret** | yes | Render static-site deploy hook URL — contains a token, never logged |
| `BACKEND_HEALTH_URL` | variable | yes | Base URL of the backend, e.g. `https://evolt-api.onrender.com`; also the frontend API base |
| `PUBLIC_API_URL` | variable | no | Only if the public API base differs from the health URL; wins over `BACKEND_HEALTH_URL` when set |
| `FRONTEND_URL` | variable | no | Enables the final "public frontend responds" check, e.g. `https://f3-evolt.onrender.com` |
| `DEPLOY_ENABLED` | variable | gate | `true` = deploy chain runs; unset = everything skips, workflow green |

Hook URLs are stored as **secrets** (they contain a token and can trigger a
deploy on anyone who knows them). Plain public URLs are **variables** so
they can be listed and audited without opening each secret.

## Example wiring: Render (backend + frontend)

The team already deployed both services on **Render** (PRs #107/#108):
backend `https://evolt-api.onrender.com`, frontend `https://f3-evolt.onrender.com`.
Use the same provider for the deploy hooks; the workflow is generic, so any
host with a deploy hook works.

**Backend — Render Web Service:**

1. New → *Web Service* → connect this repo → root `backend/`,
   environment **Python 3** (the repo pins `backend/.python-version`).
2. Build command: `pip install -r requirements.txt`
   Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
3. Render injects `$PORT`; health check path `/api/health`.
4. Environment: `FRONTEND_ORIGINS=https://f3-evolt.onrender.com`,
   `ENABLE_DEV_ROUTES=false` (see `README.md` → Deploy; owned by #92).
5. Settings → *Deploy hook* → copy the URL (looks like
   `https://api.render.com/deploy/srv-XXXXXXXXXXXX?...` — **secret**).

**Frontend — Render Static Site:**

1. New → *Static Site* → connect this repo, root directory `frontend/`.
2. Build command: `npm ci && npm run build`, publish directory `dist`.
3. Environment: `VITE_API_URL=https://evolt-api.onrender.com`,
   `VITE_USE_MOCKS=false`. Since T03.5 the user comes from the login, not from a variable.
4. Add a **Rewrite** `/*` → `/index.html` so Vue Router deep links and
   refreshes do not 404.
5. Set the branch to `main` once the release PR lands, then Settings →
   *Deploy hook* → copy the URL (**secret**).

**Set everything from the CLI:**

```bash
# secrets (never printed back)
gh secret set BACKEND_DEPLOY_HOOK   # paste the Render Web Service hook URL
gh secret set FRONTEND_DEPLOY_HOOK  # paste the Render Static Site hook URL

# variables
gh variable set BACKEND_HEALTH_URL -b "https://evolt-api.onrender.com"
gh variable set FRONTEND_URL        -b "https://f3-evolt.onrender.com"
gh variable set DEPLOY_ENABLED      -b "true"
# only if the API base differs from the health URL:
# gh variable set PUBLIC_API_URL   -b "https://api.f3-evolt.example"
```

## Known technical debt: native auto-deploy vs deploy hook

Render offers **two independent ways** to deploy, and only one of them may be
active per service, or every push to `main` deploys twice:

| Mechanism | How it fires | Gate | What it costs us |
|-----------|--------------|------|------------------|
| **Render native auto-deploy** | Render is connected to the GitHub repo and rebuilds on every push to the service's branch (`main`) | none — no CI, no health check | Zero setup, but a red commit can go live |
| **Deploy hook** (this workflow) | Actions POSTs the hook URL after `ci` is green and `/api/health` answers | `ci` job + health poll | Needs the two secrets and `DEPLOY_ENABLED=true` |

**Never enable both at the same time.** A plain `git push`/merge to `main`
would trigger Render natively *and* the workflow would POST the hook, which
means two builds and two short outages per release.

Current state (checked on Render by Izan, 23/11/2026):

- Render native auto-deploy is **on**, with branch `main`, on both services (web and API).
- The hook secrets and `DEPLOY_ENABLED` are **unset**, so the deploy jobs are
  skipped and the workflow stays green. **Leave them unset**, or each push deploys twice.
- Net effect: every merge to `main` deploys by itself, with no CI gate. That is
  acceptable because `main` only receives the release PR from `develop`, which needs a
  green `ci` and one approval (`docs/branch-protection.md`). The debt left is the gate:
  a red commit could go live if it ever reached `main`. Moving to the hooks means turning
  native auto-deploy off first, then setting the secrets and `DEPLOY_ENABLED`.

Note: calling the deployed API (`GET /api/health`, `/api/movements`, ...) does
**not** trigger a deploy. On the free plan the backend sleeps when idle, and the
first request wakes it up with the version **already deployed** (a slow first answer
is that cold start, not a deploy). Only a push to the branch (native) or a POST to the
hook deploys.

## Release with native auto-deploy (today)

1. Merge the release PR `develop` → `main` with a **merge commit** (skill `gitflow`).
2. On Render, each service's **Events** tab shows a new deploy with that `main` commit.
   Wait until both say **Live**. If one does not start, use **Manual Deploy → Deploy
   latest commit** on that service.
3. `curl https://evolt-api.onrender.com/api/health` → `{"status":"ok"}`.
4. If the release changes the seed, reseed production now
   ([Release with seed changes](#release-with-seed-changes)). If it changes
   `firestore.indexes.json`, deploy the indexes to production's project too
   ([Firestore indexes](#pre-production-develop)).
5. Smoke test on `https://f3-evolt.onrender.com`: log in with the seed user and go
   through the release PR's checklist.
6. Rollback: on Render, redeploy the previous `main` commit from the service's
   **Events** tab (both services), then fix forward on `develop`.

## Release with seed changes

With `STORAGE=firestore`, the backend writes the seed **only when the database is empty**
(`ensure_seeded` at start-up). Production was seeded in Sprint 1, so a release that changes
`backend/app/data/seed.py` does not reach production by itself. Sprint 2 is one: US-13 adds
the eight seed users with `@usuari` and phone, and the demo needs them (search and send money).

And `POST /api/dev/reset` never exists on real Firestore, on purpose.

**Run this once, right after the release reaches `main`.** It must be someone who has the
service-account key (it lives only in Render and never in the repo; for the Sprint 2
release, Izan):

```bash
cd backend
pip install -r requirements.txt
# The project id is the backend's FIRESTORE_PROJECT_ID on Render; write it twice.
GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json   python -m app.data.firestore_seed --project <project-id> --confirm <project-id>
```

- It **deletes every collection** of that project and writes the seed again: accounts
  registered in production, sessions, movements and pots are lost. Fine for the demo data.
- If `--project` and `--confirm` differ, it connects to nothing and deletes nothing.
- No restart is needed: the backend reads Firestore on every request. Everyone logs in again.
- Then check `/api/health`, log in with the seed user and search for `@izanfarreny47`.

## First deploy checklist (hook path)

Only if the team moves from native auto-deploy to the hooks.

1. Native auto-deploy turned **off** on both Render services, and hosting live per the
   example above (#107/#108; both public URLs answer).
2. Set all secrets/variables (see table).
3. `gh variable set DEPLOY_ENABLED -b "true"` — **last**.
4. Open the release PR from `develop` to `main` and merge it (or run the
   workflow manually) so a push to `main` fires the deploy chain.
5. Watch it:

   ```bash
   gh run watch $(gh run list --workflow=Deploy --limit 1 --json databaseId -q '.[0].databaseId')
   ```

6. `curl https://<BACKEND_HEALTH_URL>/api/health` → `{"status":"ok"}`.
7. Open `FRONTEND_URL`, do a pass of [`docs/demo-review.md`](demo-review.md).

## Manual re-run

```bash
gh workflow run deploy.yml --ref main
# or in the browser: Actions → Deploy → Run workflow → main
```

Note: the reusable `ci` job always runs; the deploy chain only runs if
`DEPLOY_ENABLED == 'true'`.

## Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| Deploy jobs show "skipped", run green | `DEPLOY_ENABLED` not exactly `true` | `gh variable set DEPLOY_ENABLED -b "true"` |
| `::error::BACKEND_DEPLOY_HOOK secret is not set` | Secret missing | `gh secret set BACKEND_DEPLOY_HOOK` |
| `::error::FRONTEND_DEPLOY_HOOK secret is not set` | Secret missing | `gh secret set FRONTEND_DEPLOY_HOOK` |
| `::error::BACKEND_HEALTH_URL variable is not set` | Variable missing | `gh variable set BACKEND_HEALTH_URL -b "https://…"` |
| Health poll times out (~8 min worst case) | Free tier **cold start** (first boot takes longer than the budget), wrong URL, or the app crashed | Cold start: rerun once; check the Render dashboard/logs; confirm the URL answers manually with `curl` |
| Frontend 404 on refresh / deep link | Missing SPA rewrite | Add the Rewrite `/*` → `/index.html` rule on the Render static site |
| CORS errors in the browser console | Backend allows only localhost | Configure the deployed frontend origin in the backend deploy environment (#92 owns backend config) |

## Security

- Hook URLs contain a **token** anyone could POST-to → they live in secrets,
  never in code, docs or logs. The workflow never echoes them.
- No `env:` block at workflow level: secrets exist only inside the step that
  uses them.
- If a hook leaks (in a screenshot, log, chat…): **rotate it** — Render
  regenerates the URL on demand — then update `gh secret set`.
- Whether `/api/dev/*` routes (dev reset) are exposed in the deployed backend
  is a backend-deployment decision → issue #92. Default for the demo
  environment should be documented there.

## Status

Merging to `main` produces a real deploy through Render's native auto-deploy
(checked on Render by Izan, 23/11/2026). The hook workflow is **ready** and
dormant; the gate keeps `main` green while its secrets are missing.

Pre-production publishes `develop` on https://f3-evolt-preprod.onrender.com (API
https://evolt-api-preprod.onrender.com) with its own Firestore project, `evolt-preprod`
(TR06.5, Sprint 3). Each story is still checked on its branch before its PR to `develop`,
and again on pre-production once it is merged.
