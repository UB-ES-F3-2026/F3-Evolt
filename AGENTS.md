# AGENTS.md — F3-Evolt AI & Engineering Standards

> Team AI workflow. Humans own architecture, product and final decisions.
> AI accelerates implementation, tests, docs and refactors **inside these rules**.

Product context lives in `docs/P1/` (backlog, US, roles).
The API contract shared by backend and frontend is `docs/api.md`.
This file is the **coding standard** every AI tool and teammate follows.

---

## 1. Who we are

Junior developers with real knowledge of patterns. We want:

- **Clear over clever** — code that is easy to trace
- **Real solutions** — not hacky / “cutre” shortcuts
- **Simple where possible, clear always**
- Backend + frontend experience on the team → shared contracts matter

---

## 2. Architecture (non-negotiable)

### 2.1 Stack

| Part | Technology |
|------|------------|
| **Frontend** | Vue 3 + TypeScript (strict), Vite, Vue Router, Vitest. No Pinia. |
| **Backend** | Python + FastAPI, pytest. Data lives in memory (seeded at start-up) by default, or in Cloud Firestore with `STORAGE=firestore` (TR01.1). |
| **Contract** | `docs/api.md`. It changes only through a reviewed PR (one reviewer, §5). |

### 2.2 Project layout

Two apps in one repo. Inside each one, folders are named after the **layer**.

```
backend/
  app/
    main.py
    config.py       # deploy settings read from the environment (CORS origins, dev routes)
    middleware/     # cross-cutting HTTP middleware (CORS, errors, simulation)
    models/         # data classes
    repositories/   # access to the data (in memory; Firestore in repositories/firestore/)
    services/       # business logic
    routers/        # endpoints
    data/seed.py    # hardcoded data
  tests/

frontend/src/
  models/        # Model: data and JSON mapping
  services/      # Model: API calls (services/<domain>/ + shared at root)
  viewmodels/    # ViewModel: state and logic of each screen (viewmodels/<domain>/ + shared at root)
  views/         # View: screens, one folder per domain (views/<domain>/)
  components/    # View: reusable pieces
  router/        # accessGuard + routes/<domain>.ts
  mocks/
```

There are no feature folders (`features/<x>/`) and no `shared/` folder: `components/`, `models/` and `services/` are already shared by every screen.

**Page separation lives in the router layer plus domain subfolders inside the layers:** one route module per domain in `router/routes/<domain>.ts` (`home.ts`, `movements.ts`, `pots.ts`, …), each view lazy-loaded at the route level (`component: () => import('@/views/<domain>/XxxView.vue')`). Inside each layer, files are grouped by domain — `views/<domain>/`, `viewmodels/<domain>/` (11 domains: `home`, `movements`, `topup`, `exchange`, `pots`, `payments`, `requests`, `currencies`, `auth`, `account`, `analysis`) and `services/<domain>/` (only the domains that own a single-domain service; `home` and `currencies` have none); co-located tests move with their source files. This domain-subfolder layout is the **team-agreed convention** (recorded via the page-separation refactor); `features/<x>/`, new top-level folders and `shared/` remain forbidden, and a domain folder may gain subfolders when the domain grows. Services used by exactly one domain live in `services/<domain>/`; services used by 2+ domains (`apiClient`, `session`, `homeService`, `usersService`, `subaccountsService`, `movementsService`) and the cross-domain composables (`useBalanceVisibility`, `useGoBack`, `usePasswordFields`, `useSessionMenuViewModel`) stay at the layer root. Route paths and names are a **contract** (backend links like `/nova-contrasenya`, `router.push({ name })`): never rename them. `router/index.ts` only aggregates the `routes/*` modules and wires the guards and session hooks — never re-center routes there. The full page map (domain → route → view → ViewModel) is in [`docs/pages.md`](docs/pages.md).

### 2.3 MVVM in the frontend (Model · ViewModel · View)

A ViewModel is a Vue 3 **composable** named `useXxxViewModel` (`viewmodels/home/useHomeViewModel.ts`).

| Layer | Folders | Contains | Must not contain |
|-------|---------|----------|------------------|
| **Model** | `models/`, `services/` | Data, JSON mapping and API calls | Screen state |
| **ViewModel** | `viewmodels/` | State, validations and actions of each screen | HTML or styles |
| **View** | `views/`, `components/` | Template and styles; renders what the ViewModel exposes | Business logic or API calls |

**Rules:**

1. A `.vue` file never calls a service or `fetch`; it only uses its ViewModel.
2. A ViewModel has no template and knows nothing about layout.
3. `models/` is pure data + pure functions (no Vue reactivity, no HTTP).
4. `services/` is the only place that talks to the API, always through `services/apiClient.ts`.

Full Vue rules: skill `mvvm-patterns`.

### 2.4 Layers in the backend

```
Router  →  Service  →  Repository  →  Models / data
```

| Layer | Folder | Does | Must not |
|-------|--------|------|----------|
| **Router** | `routers/` | Read the request, call one service, return the contract's JSON | Hold business rules |
| **Service** | `services/` | Business rules: validations, limits, what changes | Read `data/seed.py` directly |
| **Repository** | `repositories/` | Read and write the data (in memory or Firestore, same methods) | Decide business rules |
| **Model** | `models/` | Data classes with the contract's fields | Import FastAPI |

Services reach the data **only** through repositories, so moving to a real database later means rewriting one folder.

`middleware/` wraps the HTTP stack for cross-cutting concerns (CORS, error normalization, T08.2 simulation). It sits outside the Router → Service → Repository chain and holds **no business rules**.

Full rules: skill `backend-clean`.

### 2.5 Clean Architecture (dependency rule)

```
Frontend:  View  →  ViewModel  →  Service  →  API
Backend:   Router  →  Service  →  Repository  →  Data
```

**Dependency rule:** each layer knows only the next one. Inner layers never import outer ones.

### 2.6 Business rules live once

- A business rule (top-up limit, daily limit, XP) is **enforced in the backend** `services/`.
- A ViewModel may repeat a check only to answer faster on screen; the backend's answer always wins.
- A rule needed by 2+ services, or a helper needed by 2+ ViewModels, goes in **one** module that both import.

Details: skill `middle-services`.

### 2.7 SOLID — how we apply it (junior-friendly)

| Principle | Practical rule |
|-----------|----------------|
| **S**ingle Responsibility | One function = one reason to change. A ViewModel serves one screen; a service function solves one use case. |
| **O**pen/Closed | Prefer adding a new service function or ViewModel over growing a huge switch. |
| **L**iskov | A mock returns exactly what the real service returns: same shape, same errors as `docs/api.md`. |
| **I**nterface Segregation | Small modules: one service file per resource, one function per endpoint. |
| **D**ependency Inversion | Each layer talks only to the next one: services never read `seed.py`, views never call `fetch`. |

### 2.8 DRY — how we apply it

- Extract when the **same business rule** appears in 2+ places (e.g. top-up limits, daily XP cap).
- Do **not** extract prematurely for two similar-but-different UI copies.
- Never duplicate a rule in two services or two ViewModels.

---

## 3. Code quality bar

### Must

- Traceable flow: View event → ViewModel action → Service → API
- One public entry per use case (easy to find, easy to test)
- Errors handled at the right layer; UI shows user-safe messages
- The frontend decides what to do from the error `code` (and `details`), never from the `message` text
- Amounts are integer cents everywhere until the presentation layer; the ViewModel formats them for display
- Each contract object (`Movement`, error codes) has one type, declared in `models/`; no `any`
- Tests for backend services and for ViewModels

### Must not

- “Quick” business logic inside a template or event handler
- `fetch` or service calls from a View
- A backend service reading `seed.py` without a repository
- God-classes / god-files
- Copy-paste of the same rule in several places
- Clever one-liners that need a comment to understand

### Naming (clear)

- Views: `XxxView.vue` (`HomeView.vue`)
- Components: `Xxx.vue` (`MovementRow.vue`)
- ViewModels: `useXxxViewModel` composables; actions as verbs (`load`, `submit`, `loadMore`)
- Frontend services: `xxxService.ts`, one function per endpoint
- Frontend models: nouns (`movement.ts`)
- Backend: `xxx_service.py`, `XxxRepository`, routers named after the resource (`routers/home.py`)
- Files: match their main export (`useHomeViewModel.ts`, `home_service.py`)

### Comments policy (summary)

- Comment **why**, not **what**
- No comments that restate the code
- Document non-obvious business rules and financial invariants
- Full rules: skill `comments-docs`

---

## 4. AI workflow (how we use copilots)

1. **Read** the US, its acceptance criteria and its mockup first. If they do not
   define a screen, a button, a message or a list you need, **stop and ask the PO**;
   never invent it (skill `user-stories`).
2. **Load the right skill** (lazy — only what the task needs):
   - Structure / layers → `arch-structure`
   - Vue screens / ViewModels / components → `mvvm-patterns`
   - FastAPI backend / services / repositories → `backend-clean`
   - A business rule used in more than one place → `middle-services`
   - Reusable models, components, helpers → `shared-module`
   - Naming/style → `code-style`
   - Comments → `comments-docs`
   - Writing or refining a story, or a story that does not define something → `user-stories`
   - Tests, coverage, acceptance tests → `qa-strategy`
   - Branches / gitflow → `gitflow`
   - PR → `pr-conventions`
   - Commit → `commit-conventions`
   - CI/CD, workflows, lint, branch protection, deploy → `ci-cd`
3. **Implement** in the folder of the right layer; follow the dependency rule.
4. **Self-check** against the architecture checklist in the skill.
5. **Human reviews** architecture and trade-offs before merge.

AI is a co-pilot. **Humans own** architecture, product, security and final QA.

---

## 5. Git conventions

### Branches (GitFlow)

**`develop` never breaks.** Each user story has its own branch; its tasks
integrate there, and the story reaches `develop` only when it is complete.

| Branch | Role |
|--------|------|
| `main` | Production (demo / release line) |
| `develop` | Integration, always working: receives whole stories, self-contained tasks and fixes |
| `story/us-<id>-<slug>` | One user story, from `develop`; PR into `develop` when the story is complete |
| `feature/<frontend\|backend\|devops>/<tNN-N-slug>` | One task, from its story branch; PR into the story branch |
| `fix/<slug>` | Bugfix |
| `refactor/<slug>` | Behavior-preserving cleanup (one module) |
| `hotfix/<slug>` | Urgent fix on `main` when production is broken |

Full rules: skill `gitflow`.

### Commits (Conventional Commits + US ref)

```
<type>(<scope>): <short imperative subject> US-<id>
```

| Type | When |
|------|------|
| `feat` | new user-facing capability |
| `fix` | bug fix |
| `docs` | documentation only |
| `style` | format, no logic change |
| `refactor` | code change without behavior change |
| `test` | tests only |
| `chore` | tooling, deps, config |
| `ci` | pipeline |
| `perf` | performance |

**Scopes:** `auth`, `account`, `transfers`, `savings`, `gamification`, `multidivisa`, `movements`, `backend`, `app`, `ci`, `docs`

Examples:

```
feat(savings): create pot with target US-17
fix(auth): show generic error on bad login US-03
refactor(account): extract top-up limits US-09
docs: update AI workflow in AGENTS.md
```

Rules:

- Imperative mood (“add”, not “added” / “adds”)
- One logical change per commit
- Scope = business area when possible
- Reference US when the change maps to a story
- No secrets, no build junk

Full rules: skill `commit-conventions`.

### Pull Requests

- Title: same shape as commit: `feat(savings): create pot with target US-17`
- **Task PR:** one task, base = its **story branch**
- **Story PR:** the whole story, base **`develop`**; only after every task is in, `develop` is merged into the story branch with every test green, and the PO has accepted the story on its branch
- Technical tasks outside any story, docs and fixes: PR base `develop`, only if complete on their own
- Only `hotfix/<slug>` starts from `main`; PR base `main`, then sync `develop`
- Body: what, why, AC mapping, screenshots if UI
- Checklist: DoD + architecture checklist
- The author self-reviews first (whole diff read, tests run) and says so in the PR; then **one** teammate, never the author, reviews, approves and merges it. No second approval
- Tests pass before merge
- Required status check: the `ci` GitHub Actions job must be green
- Release: `develop` → `main` at the end of the sprint, after checking pre-production

Full rules: skills `pr-conventions` + `gitflow`.

---

## 6. Definition of Done (from course + tech bar)

1. Code committed
2. Developer tests pass
3. Acceptance criteria verified, each one mapped to a test (skill `qa-strategy`)
4. Help/doc text updated if user-facing
5. Product Owner accepts, on the story branch, before the story reaches `develop`
6. PR self-reviewed by its author, then reviewed, approved and merged by one other member
7. CI green: the `ci` GitHub Actions check passes on the PR (Ruff, pytest, ESLint, type-check, Vitest, build), and `develop` stays deployable. Environments and deploys: skill `ci-cd`.
8. No critical open bugs for that story
9. **Architecture checklist** (layers respected, no API call from a View, shared rules not duplicated)

---

## 7. Sprint / product docs

The full list of documents and what each one holds is in [`README.md` → Docs map](README.md#docs-map).

---

## 8. Quick anti-patterns

| Anti-pattern | Do instead |
|--------------|------------|
| `fetch` in a `.vue` file | View → ViewModel → service → `apiClient` |
| Business rule only in a ViewModel | Enforce it in the backend service; the ViewModel repeats it for UX |
| Backend service reading `seed.py` | Go through a repository |
| `utils.ts` with 50 unrelated helpers | A named module in `models/` |
| Same limit check in 2 files | One module, imported by both |
| Mega PR with 5 stories | One US per PR |
| “It works, don’t ask” hack | Real structure, even if slower to type |
| Task PR straight into `develop` while its story is open | Task PR into the story branch |
| Screen, button or message the story does not define | Ask the PO, refine the story, then build it |
| Test nobody can say what it proves | Name the AC or rule it proves |

---

## 9. Sprint 1 review: what went wrong and how we avoid it

The professor's feedback at the Sprint 1 review (2026-11-10), turned into rules.

| What went wrong | How we avoid it | Skill |
|-----------------|-----------------|-------|
| Screens invented while building (the pots list had no definition: names, icons, positions, colours, arrows) | Every story with UI has a mockup of each screen; nobody invents a screen | `user-stories` |
| Stories too big (listing and creating pots in one) | One functionality per story | `user-stories` |
| Undefined behaviour: what Cancel does, the exact error message, how many items a list shows, scrolling, the empty case | Definition of Ready checklist before a story enters a sprint | `user-stories` |
| Stories treated as frozen; gaps filled by guessing | Backlog refinement meetings during the sprint; a gap stops the work until the PO answers | `user-stories` |
| Every task merged into `develop` on its own, so `develop` held half-built stories | One branch per story; only whole stories reach `develop`; `develop` never breaks | `gitflow` |
| Integration coordinated over WhatsApp; it does not scale | The story branch is the integration point; CI runs on it | `gitflow`, `ci-cd` |
| Only one deployed environment | Pre-production from `develop`, production from `main` | `ci-cd` |
| No answer to "what is the quality strategy?" or "what do these tests prove?" | Test levels, rules and metrics (80 % coverage, routes, ACs, bugs caught) | `qa-strategy` |
| The PO and the Scrum Master made no commits | Every role also takes development tasks; PO and Scrum Master change every sprint | — |
