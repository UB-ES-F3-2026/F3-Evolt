# Estratègia de qualitat i mètriques · Sprints 2 i 3

Responsables: QA de l'Sprint 2, Huabin (TQA.1, #191) · QA de l'Sprint 3, Izan (TQA.2, #322) · Regles de cada test: skill `qa-strategy` (`.claude/skills/qa-strategy/SKILL.md`).

Aquest document respon les tres preguntes de la Sprint 1 Review:

1. **Quina és l'estratègia de qualitat?** Què provem, amb quina eina, on corre i què no fem i per què (§1–§3).
2. **Quines mètriques d'èxit tenim?** Cobertura, rutes, criteris d'acceptació (§4–§5).
3. **Han servit d'alguna cosa els tests?** Els defectes trobats i qui els va trobar (§6).

El §7 resumeix les tècniques de QA que fem servir i com les apliquem.

---

## 1. Objectiu

- `develop` no es trenca mai: només hi entra una història sencera, amb el CI en verd i acceptada pel PO (skill `gitflow`).
- Cada criteri d'acceptació (AC) de la targeta del Trello té almenys una prova, automàtica o manual, amb un identificador.
- Cada defecte trobat deixa un test que el detecta abans d'arreglar-lo.

## 2. Nivells de prova

Seguim el model en V: cada nivell de disseny té el seu nivell de prova.

| Nivell | Eina | On és | Què demostra | Automàtic |
|---|---|---|---|---|
| Unitari (regles de negoci) | pytest | `backend/tests/test_*_service.py`, `test_password_policy.py`… | Cada regla dels serveis: límits, validacions, què canvia i què no | CI |
| Contracte de l'API | pytest + `TestClient` | `backend/tests/` (un fitxer per recurs) | Cada ruta de `docs/api.md`: l'èxit, **cada codi d'error** i `401` sense sessió | CI |
| Integració amb l'emmagatzematge | pytest + emulador de Firestore | `test_firestore.py` i tota la suite amb `TEST_STORAGE=firestore` | Els repositoris de Firestore (els de producció) fan el mateix que els de memòria | CI (job `firestore`, TR05.4) |
| Lògica del frontend | Vitest | `frontend/src/**/*.test.ts` | ViewModels (carregant, buit, error, èxit), serveis (petició i errors), models (funcions pures), guardes del router | CI |
| Acceptació | `docs/proves-*.md` + navegador | `docs/proves-acces.md`, `proves-moviments.md`, `proves-estalvi.md`, `proves-multidivisa.md`, `proves-pagaments.md`, `proves-compte.md`, `proves-despeses.md`, `proves-gamificacio.md`, `proves-perfil.md` | Cada AC té files amb ID (`RE-07`, `OP-03`…); les files d'API són tests de pytest | API: CI · pantalla: E2E al CI, i a mà les del §5.4 |
| Extrem a extrem (fum i regressió) | Playwright | `frontend/e2e/*.e2e.ts` (llista a sota) | El flux principal de cada història en un navegador real, contra el backend real en memòria amb el seed | CI (job `e2e`) |
| Seguretat | pytest | Vegeu la llista de sota | Errors genèrics, bloqueig, sessions que caduquen, rutes protegides | CI (les regles de Firestore, a mà) |
| Estàtic i revisió | Ruff, ESLint, `vue-tsc`, CodeQL (SAST), revisió de PR | CI i GitHub | Estil, tipus, errors comuns i vulnerabilitats abans d'executar; una persona que no l'ha escrit revisa cada PR | CI + revisió obligatòria (CodeQL només a les PR cap a `develop` i `main`) |

**Proves de seguretat que ja tenim (CI):**

- Login amb error genèric: el mateix missatge si el compte no existeix o la contrasenya és incorrecta, i el mateix temps de resposta (hash fals amb bcrypt) → `test_login.py`.
- Bloqueig de 15 min als 5 errors i sessió tancada als 5 min d'inactivitat → `test_lockout_inactivity.py` (S-12 a S-22).
- Enllaç de recuperació d'un sol ús, 30 min, que tanca totes les sessions → `test_password_reset.py`.
- Contrasenyes amb bcrypt (límit de 72 bytes) i política de contrasenya → `test_password_policy.py`, `test_register.py`.
- Totes les rutes privades responen `401` sense sessió; `X-User-Id` desactivat per defecte → `test_session_auth.py`, `test_config.py`.
- CORS només per als orígens configurats → `test_cors.py`.
- Regles de Firestore que deneguen tot accés directe: provat a mà contra el projecte real (lectura anònima → `403 PERMISSION_DENIED`).

**E2E que ja tenim (CI, TQA.2):** Playwright engega el backend en memòria i el frontend sense mocks, i cada test comença amb `POST /api/dev/reset`, així que les xifres són les de `docs/proves-*.md`. Cada test porta al nom els ID de les proves de pantalla que fa.

| Fitxer | Història | Proves |
|---|---|---|
| `access.e2e.ts` | US-03 · Inici de sessió | SP-01, SP-02, SP-05, SP-06 |
| `pots.e2e.ts` | US-17, US-18 i US-19 · Guardioles | PP-01, PP-03, PP-07, AP-04, AP-06, REP-05, REP-07 |
| `payments.e2e.ts` | US-13 i US-14 · Enviar diners | ENP-01, ENP-02, ENP-04 a ENP-07 |
| `account.e2e.ts` | US-12 · Dades del compte | IBP-01 a IBP-03, IBP-05, IBP-06, IBP-08 |
| `requests.e2e.ts` | US-16 · Sol·licituds rebudes, US-39 · Pagar-ne una i US-40 · Rebutjar-ne una | SRP-01 a SRP-03, SRP-05, PGP-01 a PGP-04, RBP-01 a RBP-05 |
| `split.e2e.ts` | US-30 · Dividir una despesa i US-31 · Seguiment | DDP-01 a DDP-03, DDP-07, DDP-08, DDP-10, SGP-01 a SGP-06 |
| `movements.e2e.ts` | US-33 · Categories, US-34 · Anàlisi i US-35 · Pressupostos | CTP-01 a CTP-04, CTP-07, CTP-08, CTP-10, CTP-12 a CTP-14, ANP-01 a ANP-07, PRP-01 a PRP-08 (de la PRP-05, només la barra vermella) |
| `gamification.e2e.ts` | US-23 · XP i US-24 · Nivells i perfil | XPP-01 a XPP-03, XPP-05, NVP-01 a NVP-08 |
| `profile.e2e.ts` | US-36 · Editar el perfil, US-37 · Contrasenya i US-38 · Notificacions | EPP-01 a EPP-04, EPP-06 a EPP-13, EPP-18, CCP-01 a CCP-06, CCP-08, CCP-10, NTP-01 a NTP-04 |
| `autoContribution.e2e.ts` | US-21 · Aportació automàtica i US-41 · Pausar, editar i eliminar-la | AUP-01 a AUP-06, AUP-08 a AUP-10, GAP-01 a GAP-11 |
| `sharedPots.e2e.ts` | US-32 · Guardiola compartida | GCP-01 a GCP-14 |
| `currency.e2e.ts` | US-28 · Pagar des del subcompte, US-42 · Pagar des dels euros i US-29 · Client premium | PDP-01 a PDP-05, PDP-07 a PDP-10, PEP-01 a PEP-07, PMP-01 a PMP-04 |

Quan un altre usuari ha de fer alguna cosa abans (pagar o rebutjar una part, US-31), l'E2E ho fa per l'API amb la seva sessió (`answerReceivedRequest` a `e2e/support.ts`). La pantalla que es prova és sempre la de l'usuari de la prova. El backend de l'E2E fa servir el rellotge real: la data «propera» de l'aportació automàtica es calcula al test des d'avui, i l'AUP-07 (esperar un dia) es fa a mà. La PDP-06 ja no es pot fer: des de la US-42, si el subcompte no arriba es paga des dels euros (PEP-01).

## 3. On corre cada cosa

```
local (abans del commit)  →  CI a cada PR i push (develop, main, story/**)  →  revisió de PR  →  PO accepta la història  →  develop  →  main + Render
```

- **CI** (`.github/workflows/ci.yml`): backend (Ruff, `compileall`, pytest en memòria), frontend (ESLint, `vue-tsc`, Vitest, build), `firestore` (pytest sobre l'emulador, TR05.4) i `e2e` (Playwright amb Chromium, TQA.2). Si un E2E falla, el job desa l'informe i les traces com a artefacte `playwright-report`. Cap PR es fusiona amb el CI en vermell.
- **CodeQL** (configuració per defecte de GitHub, activa des de l'1/11): analitza Python i JavaScript/TypeScript a les PR cap a `develop` i `main` (checks «Analyze (python)», «Analyze (javascript-typescript)» i «CodeQL»). No corre a les PR cap a `story/*`.
- **Revisió:** cada PR de tasca la revisa algú que no l'ha escrita; la revisió de QA de cada història (T19.4, T20.3…) executa els AC al navegador i ho deixa escrit a la PR.
- **Després del desplegament:** `/api/health` ha de respondre (prova de fum del desplegament, TR06.3, documentada a la #144, fusionada el 22/11).

## 4. Mètriques

| Mètrica | Com es mesura | Objectiu |
|---|---|---|
| Cobertura de línies, backend i frontend | ordres del §9 | **80 %** cadascun |
| Rutes amb tests de contracte | rutes de `backend/app/routers/` vs tests | 100 % |
| AC del sprint amb una prova | taula del §5 | 100 % (automàtica o manual amb ID) |
| Defectes trobats per tests i per revisió | taula del §6 | apuntar-los tots |

### 4.1 Cobertura de `develop` (23/11/2026, commit `eda8b02`, amb les 8 històries)

**Backend:** 1.070 tests en memòria (1 omès) i 836 amb l'emulador de Firestore.

| Àmbit | Línies |
|---|---|
| **Total, només en memòria (el que corre al CI)** | **87 %** (401 de 3.078 sense cobrir) |
| Sense els repositoris de Firestore | **96 %** |
| `services/` | 98 % |
| Rutes (`routers/`) | 96 % |
| Repositoris de Firestore (`repositories/firestore/*`, `data/firestore*`) | 46 % en memòria · **94 %** amb l'emulador |
| `repositories/atomic.py` | 41 % en memòria · 98 % amb l'emulador |
| **Total, memòria + emulador** | **97 %** (80 de 3.081 sense cobrir) |

**Frontend:** 741 tests.

| Àmbit | Línies |
|---|---|
| **Total** | **74,7 %** (branques 91,3 %, funcions 83,6 %) |
| Sense les vistes (`views/`) | **89,5 %** |
| `components/` | 99,3 % |
| `mocks/` | 97,9 % |
| `models/` | 94,5 % |
| `viewmodels/` | 91,7 % |
| `services/` | 57,4 % |
| `views/` (`.vue`) | 33,4 %: algunes vistes noves ja tenen tests de component; la resta, l'E2E |
| `router/` | 6,4 % |

**Comparat amb el 19/11** (`0e31a4c`, només l'Sprint 1): backend 77 % → **87 %** (sense Firestore 95 % → 96 %), frontend 63,6 % → **74,7 %** (sense vistes 85,2 % → 89,5 %), i de 710 + 342 tests a 1.070 + 741. Les 8 històries han portat els seus tests i la cobertura ha pujat.

**Lectura:** la lògica passa de l'objectiu del 80 % (backend 96 %, frontend sense vistes 89,5 %). El total del backend arriba al 97 % quan s'hi suma l'emulador: el que falta al CI és Firestore (§8). Al frontend, el que queda baix són les vistes i el router, que ha de cobrir l'E2E (§8).

### 4.2 Rutes

Les 32 rutes de `develop` (30 de l'app i 2 de desenvolupament: `POST /api/dev/reset` i `GET /api/dev/outbox`) tenen tests que les criden: **100 %** (23/11). Al 19/11 n'eren 19.

**13/12 (`8b4db68`):** **58 rutes**, 55 de l'app i 3 de desenvolupament (`POST /api/dev/reset`, `GET /api/dev/outbox` i `POST /api/dev/incoming-transfers`). Totes surten cridades en almenys un test de `backend/tests/`: **100 %**.

**14/12 (`47e0b32`, Sprint 3 complet):** **66 rutes**, 63 de l'app i les 3 de desenvolupament. Les 8 noves són les de la US-41 (pausar, reprendre, editar i eliminar l'aportació automàtica) i les de la US-32 (acceptar, rebutjar i abandonar una guardiola compartida), i `GET /api/exchanges/quote` de la US-29. Totes tenen tests: **100 %**.

### 4.3 Proves puntuals de Q4 (21/11/2026, `develop` a `0e31a4c`)

Tres proves que encara no són al CI (§8). S'han fet una vegada a mà perquè el pla tingui dades reals.

**Dependències** (`pip-audit` i `npm audit`):

| Part | Resultat | Què fem |
|---|---|---|
| Backend (`requirements.txt`) | 0 vulnerabilitats conegudes | — |
| Frontend, dependències de producció (`npm audit --omit=dev`) | 0 | — |
| Frontend, dependències de desenvolupament | 19 (2 crítiques, 17 moderades), totes d'eines: `vitest` (via `tinypool`), `vite`, `eslint`, `typescript-eslint`, `vue-tsc`, `@vue/test-utils` | No arriben a l'app publicada (el build no les inclou). `npm audit fix` sense canvis de versió major n'arregla 9; les altres 10 demanen `vitest` 5 i `vue-tsc` 3. No es toquen abans de la demo |

**14/12 (Sprint 3):** Dependabot tenia 13 alertes obertes al frontend. 11 eren d'eines (`tinypool` via `vitest`, `@vitest/mocker`, `vite`, `cross-spawn`, `glob`, `minimatch`) i **2 de producció**: `dompurify` 3.4.17, que arriba amb `jspdf` (el PDF del rebut). El risc real era baix: `receiptPdf.ts` només fa servir `doc.text()`, mai `doc.html()`, que és l'únic que passa per `dompurify`, i les dues fallades demanen `SAFE_FOR_TEMPLATES`. `npm audit`, a més, en trobava 24 (també `playwright` i `ws`).

| Part | Abans | Què s'ha fet | Després |
|---|---|---|---|
| Backend (`pip-audit`) | 0 | — | **0** |
| Frontend, producció | 2 (`dompurify`) | `npm audit fix`: `dompurify` 3.5.1 | **0** |
| Frontend, desenvolupament | 22 | `npm audit fix` (`vite` 6.4.6, `@playwright/test` 1.66, `cross-spawn`, `ws`), `vitest` 3 → **5.1.2**, `vue-tsc` 2 → **3.4.1** i `overrides` de `glob` i `minimatch` per a `js-beautify` (via `@vue/test-utils`) | **0** |

Comprovat després del canvi: ESLint (0 errors, els 3 avisos de sempre), `vue-tsc`, Vitest (1.825 ✅), build i E2E (76 ✅).

**Testing de mutació** (`mutmut` 3 sobre `topup_service.py`, `identifier.py` i `password_policy.py`, amb tots els tests del backend):

| Mutants | Morts | Vius | Puntuació |
|---|---|---|---|
| 140 | 126 | 14 | **90 %** (126 de 128 no equivalents, el 98 %) |

Els 12 que queden vius són **equivalents** (cap test no els pot matar perquè no canvien el que veu ningú): 8 canvien el text d'`InvalidIdentifier`, que els serveis capturen i substitueixen pel seu; 1 canvia `partition` per `rpartition`, que dona el mateix perquè abans es comprova que només hi ha una `@`; 1 canvia el text intern d'un `LookupError`; 2 canvien el separador de milers de `_format_euros`, que en aquest missatge no pot sortir mai (com a màxim queden 500 €, perquè una recàrrega no passa de 500 €).

Els 2 vius que **sí** són buits dels tests (§6). Es van provar en local dos tests que els maten (91 %, el 100 % dels no equivalents), i el 14/12 ja són al repositori (`test_topup_daily_limit.py` i `test_identifier.py`; cadascun falla amb el seu mutant):
- canviar `astimezone(MADRID_TZ)` per la zona del servidor: cap test no provava el canvi de dia a mitjanit de Madrid, i el servidor (Render, CI) va en UTC;
- canviar `domain[1:-1]` per `domain[1:-2]`: cap test no provava un domini amb un sol caràcter després del punt (`ana@x.c`).

**Accessibilitat** (axe-core 4 amb Playwright, regles WCAG 2.1 A i AA, 11 pantalles amb el backend real i el login `demo@evolt.test`):

| Resultat | Detall |
|---|---|
| Només 1 tipus d'error: `color-contrast` | 58 elements a 10 de les 11 pantalles (`/pots` en té 0) |
| `--color-muted: #6c7a96` sobre blanc = **4,31:1** (cal 4,5:1) | 54 elements: etiquetes, dates, textos d'ajuda |
| `--color-income: #16a34a` sobre blanc = **3,29:1** | 4 elements: imports positius |
| Amb `#64728c` (4,85:1) i `#15803d` (5,02:1) a `style.css` | **0 errors** a les 11 pantalles (provat en local i desfet) |

La resta de regles (etiquetes dels camps, noms dels botons, `lang`, rols ARIA) passen a totes les pantalles. El canvi de colors el decideix el PO, perquè canvia els mockups.

### 4.4 Cobertura de `develop` a l'Sprint 3 (13/12 a `8b4db68` i 14/12 a `47e0b32`)

El 13/12, amb 16 de les 20 històries de l'Sprint 3 a `develop`; el 14/12, amb totes 20 (hi han entrat la US-29, la US-32, la US-41 i la US-42). Ordres del §9, en memòria (el que corre al CI).

| Àmbit | 23/11 (§4.1) | 13/12 | 14/12 |
|---|---|---|---|
| Tests del backend | 1.070 | 1.643 (1 omès) | **1.984** (1 omès) |
| **Backend, total** | 87 % | 88 % (599 de 4.869 línies sense cobrir) | **88 %** (659 de 5.517) |
| Backend sense els repositoris de Firestore | 96 % | 96 % | **96,1 %** |
| `services/` | 98 % | 97,7 % | **97,8 %** |
| Rutes (`routers/`) | 96 % | 95,9 % | **96,1 %** |
| Repositoris de Firestore, en memòria | 46 % | 44,7 % | 44,1 % (el job `firestore` del CI, TR05.4, els prova a part: 1.491 tests a `47e0b32`) |
| Tests del frontend | 741 | 1.561 | **1.825** |
| **Frontend, total** | 74,7 % | 84,5 % (branques 92,7 %, funcions 86,3 %) | **87,5 %** (branques 92,7 %, funcions 86,8 %) |
| Frontend sense les vistes | 89,5 % | 91,0 % | **91,8 %** |

**Lectura:** tots dos passen de l'objectiu del 80 %. El frontend puja 13 punts en l'Sprint 3 perquè les vistes noves ja porten tests de component. La lògica del backend es manté al 96–98 % amb 900 tests més que a l'Sprint 2.

## 5. Traçabilitat AC → prova (Sprint 2)

Font dels AC: les targetes del Trello (checklist «Acceptance Criteria»). Estat a 23/11.

Les proves de multidivisa (US-25, US-26 i US-27) són a `docs/proves-multidivisa.md`, amb el contracte de la #193 (ja a `develop` amb la US-25). Les marques `[PROPOSTA]` de §12, §13 i §14 de `docs/api.md` ja no hi són (#219 i #241).

| Història | AC al Trello | Proves definides | Codi | Provat per QA |
|---|---|---|---|---|
| US-19 Retirar diners | 7 | RE-01…RE-21 (API), REP-01…REP-12 (pantalla) a la #177 | **A `develop`** (#231, 23/11): contracte #177, backend #195, frontend #190 i #232 (REP-12), tests amb Firestore #230 | **Sí, de punta a punta** (§5.1, i REP-01…REP-12 a la #231) · **acceptada pel PO** |
| US-20 Progrés | 8 | O-01…O-09 (API), OP-01…OP-09 (pantalla) a la #177 | **A `develop`** (#229, 23/11): backend #194 i #203, frontend #179 | Jiajun (22/11); Huabin, OP-01…OP-09 a `d160625` i, amb la US-19 ja dins, també la OP-06 a `b3696ad` i a la regressió (§5.2); Junhao, OP-06 a `b08187c` · **acceptada pel PO** |
| US-25 Afegir subcompte | 6 | DV-01…DV-16 (API), DVP-01…DVP-07 (pantalla) a la #193 | **A `develop`** (#209, 22/11): contracte #193, backend #206, frontend #178 | Izan (#178), Huabin (#209) · **acceptada pel PO** |
| US-26 Eliminar subcompte | 6 | EL-01…EL-11 (API), ELP-01…ELP-07 (pantalla) a la #193 | **A `develop`** (#215, 22/11): backend #207, frontend #208 | Jiajun (T26.3), Alicia (backend) · **acceptada pel PO**. ELP-06 provada a la #242, ja amb la US-27 |
| US-27 Canvi de divises | 7 | CV-01…CV-23 (API), CVP-01…CVP-10 (pantalla) a la #193 | **A `develop`** (#242, 23/11): backend #222, frontend #180 | Huabin (CVP-01…CVP-10 a la #180 i la #242, en memòria i amb Firestore) · **acceptada pel PO** |
| US-13 Cercar usuari | 7 | CU-01…CU-23 (API), CUP-01…CUP-11 (pantalla) a la #196 | **A `develop`** (#205, 22/11): contracte #196, backend #197, frontend #200; pendents del PO a la #236 i la #240 | **Sí, de punta a punta** (#197 + #200) · **acceptada pel PO** |
| US-14 Enviar diners | 9 | EN-01…EN-36 (API), ENP-01…ENP-11 (pantalla) a la #196 | **A `develop`** (#239, 23/11): avisos #201, enviament #213 i #223, pantalles #233, text del límit #234 | Huabin (#201, #233, i ENP + T14.4 sobre `develop`) · **acceptada pel PO** |
| US-15 Sol·licitar diners | 10 | SO-01…SO-25 (API), SOP-01…SOP-11 (pantalla) a la #198 | **A `develop`** (#238, 23/11): contracte #198, backend #199, frontend #235 | Huabin (#199, #235 i SOP-01…SOP-11 a la #238) · **acceptada pel PO** |

A 23/11 hi ha **les 8 històries a `develop`**, totes acceptades pel PO.

### 5.1 US-19 · Retirar diners (#190 i #195, 19–20/11)

Provat al navegador amb els mocks (19/11) i, el 20/11, de punta a punta: el frontend de la #190 i el backend de la #195 fusionats en local, amb el login `demo@evolt.test`. També s'ha provat un `422` real del servidor (la guardiola buidada des d'una altra pestanya) i els errors 500 i de xarxa.

| AC del Trello | Prova | Test automàtic | Resultat |
|---|---|---|---|
| 1. «Retirar» al costat d'«Aportar»; a 0,00 € desactivat i no enfocable | Navegador | `usePotViewModel.test` («Retirar» is enabled…) | ✅ |
| 2. «Retirar de <nom>» amb saldo, «Import», «Confirmar», «Cancel·lar» | Navegador | `useWithdrawViewModel.test` | ✅ |
| 3. Import buit sense missatge; ≤ 0 → «L'import ha de ser més gran que 0.» | Navegador (`0`, `-5`) | `useWithdrawViewModel.test` | ✅ |
| 4. Més que el saldo → «La guardiola no té prou saldo…»; retirar-ho tot es pot | Navegador (`150,01`, `150,00`) | `pots.test` (mock) | ✅ |
| 5. Tic verd «Has retirat 30,00 € de Vacances»; 1,5 s i torna al detall | Navegador | `useWithdrawViewModel.test` | ✅ |
| 6. Guardiola avall i principal amunt; «−30,00 € Retirada» i «Retirada de Vacances» | Navegador + Inici | `pots.test` (mock) | ✅ |
| 7. Errors del servidor i de xarxa; l'import es queda escrit | Navegador (500 i xarxa) | `useWithdrawViewModel.test`, `WithdrawView.test` | ✅ |

Els tres defectes que va trobar la prova del 19/11 (l'error sobre el botó, la casella vermella amb un error del servidor i la falta de «← Inici») es van arreglar a `4fb2396` i el 20/11 es van tornar a provar amb el backend real: ✅. Queda pendent del PO què fa «Cancel·lar» (REP-12): ara torna al detall.

### 5.2 Regressió de `develop` abans de la release (23/11)

Sobre `develop` a `8db6d22` (les 8 històries juntes, després de la #242), abans de pujar a `main`:

| Prova | Resultat |
|---|---|
| Backend en memòria (`pytest`, `ruff`, `compileall`) | 1.070 ✅, 1 omès |
| Backend amb l'emulador de Firestore | 831 ✅, **5 fallits**: 4 de `test_exchanges.py` i `test_en30_transfers_give_no_xp` (§6: els tests, no el codi) |
| Frontend (`vitest`, ESLint, `vue-tsc`, build) | 740 ✅ |
| Navegador amb el backend real, en memòria i amb Firestore, cada recorregut amb dades noves | Les 8 històries: cerca, enviar i rebre (ENP i T14.4), sol·licitar, divises, canvi (CVP-01…CVP-10), retirar i progrés, i les pantalles de l'Sprint 1. Tot ✅, sense errors de JavaScript ni respostes 5xx. «Canviar» ja obre la pantalla de canvi |

Abans, a `947a729` (7 històries, sense la US-27), el mateix recorregut també va sortir bé, però «Canviar» encara obria una pantalla en blanc.

### 5.3 Traçabilitat AC → prova (Sprint 3)

Les 20 històries de l'Sprint 3, ja totes a `develop` (14/12, `47e0b32`). La US-29, la US-32, la US-41 i la US-42 s'hi han afegit el 14/12, i la columna de la US-21 i de la US-28 s'ha refet amb els E2E nous. Font dels AC: `docs/us/` i la taula «Criteris d'acceptació i proves» de cada `docs/proves-*.md`.

Com s'ha fet la columna «Test automàtic» (13/12): per a cada ID de prova, els fitxers de test que el citen al nom o en un comentari (`backend/tests`, `frontend/src/**/*.test.ts` i `frontend/e2e`), incloent-hi els rangs com «PGP-01 to PGP-04». «A mà» vol dir que aquell ID només s'ha provat al navegador, a la revisió de QA o a l'acceptació del PO de la història. Són sobretot les proves que demanen canviar de mes (PRP-11), aturar el backend o llegir la bústia.

**Recompte (les 18 històries noves d'aquesta secció, sense la US-12 i la US-16):** 153 AC. **152 tenen almenys un test automàtic.** L'única que no en té és la 9 de la US-21 (eliminar la guardiola), perquè avui no es poden eliminar guardioles (`api.md` §19.10).

**US-12 · Dades del compte** (#372, 01/12 · acceptada pel PO el 27/11)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. «Dades del compte» al menú ☰ | IBP-01 | `account.e2e` |
| 2. IBAN en grups de 4, BIC i titular | IB-01, IB-02, IB-06, IBP-02, IBP-06 | `test_account`, `useAccountDetailsViewModel.test`, `AccountDetailsView.test`, `account.e2e` |
| 3. Un IBAN per usuari, sempre el mateix, amb el dígit de control correcte | IB-03, IB-04, IB-05 | `test_account` |
| 4. Tocar l'IBAN el copia sense espais; «IBAN copiat» | IBP-03 | `useAccountDetailsViewModel.test`, `AccountDetailsView.test`, `account.e2e` |
| 5. «Compartir», o copiar i «Dades copiades» | IBP-04, IBP-05 | `useAccountDetailsViewModel.test`; IBP-05 també a `AccountDetailsView.test` i `account.e2e` |
| 6. La transferència suma al saldo i surt a Inici i a Moviments | IB-08, IB-09, IB-11, IBP-08 | `test_account`, `account.e2e` |
| 7. Avís a la bústia | IB-10 | `test_account` |
| 8. Error amb «Reintentar» | IB-07, IBP-07 | `test_account` (IB-07, el `401`), `useAccountDetailsViewModel.test`, `AccountDetailsView.test` |

**US-16 · Sol·licituds rebudes** (#371, 01/12 · acceptada pel PO el 27/11)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. «Sol·licituds rebudes» al menú ☰; Inici amb els 4 botons | SRP-01, SRP-02 | `requests.e2e` |
| 2. Targeta amb les dades i l'etiqueta de color, la més nova a dalt | SR-01, SR-02, SRP-02, SRP-03 | `test_received_money_requests`, `useReceivedMoneyRequestsViewModel.test`, `ReceivedMoneyRequestsView.test`, `requests.e2e` |
| 3. «Caducada» a partir del dia 7 | SR-07, SR-08 | `test_received_money_requests` |
| 4. Només les «Pendent» tenen «Pagar» i «Rebutjar» | SRP-04 | `ReceivedMoneyRequestsView.test` (amb la US-39 i la US-40 ja a `develop`); també `requests.e2e` (PGP-03 i RBP-03: un cop pagada o rebutjada, la targeta queda sense botons) |
| 5. «Encara no has rebut cap sol·licitud.» | SR-03, SRP-05 | `test_received_money_requests`, `useReceivedMoneyRequestsViewModel.test`, `ReceivedMoneyRequestsView.test`, `requests.e2e` |
| 6. Error amb «Reintentar» | SRP-06 | `useReceivedMoneyRequestsViewModel.test`, `ReceivedMoneyRequestsView.test` |

**US-39 · Pagar una sol·licitud rebuda** (#417, 05/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. «Pagar» obre «Confirmar» ja omplert; «← Rebudes» torna sense pagar | PGP-01, PGP-02 | `PayMoneyRequestView.test`, `ReceivedMoneyRequestsView.test`, `requests.e2e`, `usePayMoneyRequestViewModel.test` |
| 2. Sense saldo, «No tens prou saldo.» i «Afegir diners»; continua «Pendent» | PG-09, PGP-05 | `PayMoneyRequestView.test`, `payMoneyRequestChecks.test`, `test_pay_money_request`, `usePayMoneyRequestViewModel.test` |
| 3. Si passa el límit diari, «Has superat el límit diari de 1.000,00 €.» | PG-10, PG-11, PGP-06 | `payMoneyRequestChecks.test`, `test_pay_money_request`, `usePayMoneyRequestViewModel.test` |
| 4. Èxit: tic verd, «Has pagat…» i torna a la llista amb «Pagada» | PG-01, PG-03, PGP-03 | `PayMoneyRequestView.test`, `payMoneyRequest.test`, `requests.e2e`, `test_pay_money_request`, `usePayMoneyRequestViewModel.test` |
| 5. A les enviades de qui la va fer, «Pagada» | PG-03, PGP-04 | `requests.e2e`, `test_pay_money_request` |
| 6. És un enviament de la US-14: moviments, límit i avisos | PG-02, PG-04, PG-05 | `payMoneyRequest.test`, `test_pay_money_request` |
| 7. Si ja no és pendent, «Aquesta sol·licitud ja no està pendent.» i no es paga res | PG-06, PG-07, PG-13, PG-14, PGP-07 | `payMoneyRequest.test`, `test_pay_money_request`, `usePayMoneyRequestViewModel.test` |
| 8. Error del servidor o de xarxa: continua «Pendent» i cap saldo canvia | PG-15, PGP-08 | `test_pay_money_request`, `usePayMoneyRequestViewModel.test` |

**US-40 · Rebutjar una sol·licitud rebuda** (#423, 06/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. Diàleg «Rebutjar sol·licitud»; «Cancel·lar», Esc o clic fora el tanquen | RBP-01, RBP-02 | `ReceivedMoneyRequestsView.test`, `moneyRequest.test`, `requests.e2e`, `useReceivedMoneyRequestsViewModel.test` |
| 2. En confirmar, «Sol·licitud rebutjada.» i la targeta «Rebutjada» sense botons | RB-01, RBP-03 | `ReceivedMoneyRequestsView.test`, `rejectMoneyRequest.test`, `requests.e2e`, `test_reject_money_request`, `useReceivedMoneyRequestsViewModel.test` |
| 3. A les enviades de qui la va fer, «Rebutjada», i l'avís a la seva bústia | RB-02, RB-03, RBP-04 | `rejectMoneyRequest.test`, `requests.e2e`, `test_reject_money_request` |
| 4. No es mou cap diner | RB-04, RBP-05 | `rejectMoneyRequest.test`, `requests.e2e`, `test_reject_money_request` |
| 5. Si ja no és pendent, «Aquesta sol·licitud ja no està pendent.» i la llista es recarrega | RB-05, RB-06, RB-08, RBP-06 | `ReceivedMoneyRequestsView.test`, `rejectMoneyRequest.test`, `test_reject_money_request`, `useReceivedMoneyRequestsViewModel.test` |
| 6. Error del servidor o de xarxa: continua «Pendent» | RB-09, RBP-07 | `ReceivedMoneyRequestsView.test`, `test_reject_money_request`, `useReceivedMoneyRequestsViewModel.test` |

**US-30 · Dividir una despesa** (#416, 03/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. «A una persona» o «Dividir una despesa» | DDP-01 | `NewMoneyRequestView.test`, `split.e2e` |
| 2. Participants amb la cerca, «Ja hi és» i màxim 9 | DD-07, DD-08, DDP-02, DDP-06 | `NewMoneyRequestView.test`, `split.e2e`, `splitExpenses.test`, `test_split_expenses`, `useSplitExpenseViewModel.test` |
| 3. Fila «Jo» i parts iguals amb els cèntims per a mi | DD-06, DDP-03 | `NewMoneyRequestView.test`, `split.e2e`, `splitExpense.test`, `test_split_expenses`, `useSplitExpenseViewModel.test` |
| 4. Imports personalitzats: la suma i les parts a 0 | DD-13, DD-14, DDP-04, DDP-05 | `splitExpenses.test`, `test_split_expenses`, `useSplitExpenseViewModel.test` |
| 5. «Enviar sol·licituds» desactivat fins que tot quadra; sense participants, «Afegeix almenys un participant.» | DD-07, DD-11, DD-12, DDP-04, DDP-10 | `NewMoneyRequestView.test`, `split.e2e`, `splitExpenses.test`, `test_split_expenses`, `useSplitExpenseViewModel.test` |
| 6. Èxit: «Has enviat 3 sol·licituds» i «Pendent de cobrar» | DD-01, DDP-07 | `split.e2e`, `splitExpenses.test`, `test_split_expense_tracking`, `test_split_expenses`, `useSplitExpenseViewModel.test` |
| 7. Avís a cada participant; no es mou cap diner | DD-02, DD-03, DD-04 | `test_split_expenses` |
| 8. Totes les sol·licituds o cap | DD-09, DD-17 | `splitExpenses.test`, `test_split_expenses` |
| 9. «← Inici» surt sense enviar | DDP-08 | `split.e2e` |
| 10. Error del servidor o de xarxa | DD-17, DDP-09 | `test_split_expenses`, `useSplitExpenseViewModel.test` |

**US-31 · Seguiment d'una despesa dividida** (#427, 07/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. Una sola targeta a «Sol·licituds enviades» | DD-05, SG-01, SG-02, SGP-01 | `split.e2e`, `splitExpenses.test`, `test_split_expense_tracking`, `test_split_expenses`, `useMoneyRequestsViewModel.test` |
| 2. «Pendent», «Completada» i «Tancada» | SG-04, SG-06, SG-08, SG-09, SGP-04, SGP-06 | `SplitExpenseView.test`, `split.e2e`, `splitExpenses.test`, `test_split_expense_tracking`, `useSplitExpenseDetailViewModel.test` |
| 3. El detall amb una fila per participant | SG-03, SGP-03 | `SplitExpenseView.test`, `split.e2e`, `splitExpenses.test`, `test_split_expense_tracking`, `useSplitExpenseDetailViewModel.test` |
| 4. «Tornar a enviar» a les rebutjades i caducades | SG-07, SG-09, SG-10, SG-13, SGP-05 | `SplitExpenseView.test`, `split.e2e`, `splitExpenses.test`, `test_split_expense_tracking`, `useSplitExpenseDetailViewModel.test` |
| 5. El detall i la targeta s'actualitzen quan algú paga | SG-04, SGP-02 | `split.e2e`, `test_split_expense_tracking` |
| 6. El pendent només suma les parts pendents | SG-05, SG-06 | `test_split_expense_tracking` |
| 7. Error en carregar el detall, amb «Reintentar» | SG-11, SG-12, SGP-07 | `SplitExpenseView.test`, `splitExpenses.test`, `test_split_expense_tracking`, `useSplitExpenseDetailViewModel.test` |
| 8. Error en «Tornar a enviar» | SG-14, SGP-07 | `SplitExpenseView.test`, `test_split_expense_tracking`, `useSplitExpenseDetailViewModel.test` |

**US-21 · Programar una aportació automàtica** (#426, 07/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. Al detall de la guardiola, sota «Aportar» i «Retirar», hi ha la targeta «Aportació automàtica ›» amb «Encara no n'has programat cap.» | AU-01, AUP-01 | `PotView.test`, `autoContribution.e2e`, `pots.test`, `test_auto_contribution`, `usePotViewModel.test` |
| 2. El formulari «Aportació automàtica» té «Import», «Freqüència» i «Dia», i el botó lila «Programar», desactivat fins que hi ha import i dia; amb import ≤ 0 surt «L'import ha de ser més gran que 0.» | AU-06, AU-07, AU-08, AUP-02, AUP-03, AUP-04 | `AutoContributionView.test`, `autoContribution.e2e`, `pots.test`, `test_auto_contribution`, `useAutoContributionViewModel.test` |
| 3. En programar no es comprova el saldo; surt «Aportació automàtica programada.» i la targeta mostra l'import, la freqüència, la propera i «Activa». Cada guardiola en té com a màxim una | AU-02, AU-03, AU-05, AU-11, AUP-05 | `AutoContributionView.test`, `PotView.test`, `autoContribution.e2e`, `pots.test`, `test_auto_contribution`, `useAutoContributionViewModel.test` |
| 4. La primera aportació és el primer dia programat a partir de demà | AU-04, AU-27, AUP-06 | `autoContribution.e2e`, `pots.test`, `test_auto_contribution` |
| 5. Un cop passat el dia programat, en obrir l'app l'import ja ha passat a la guardiola amb el concepte «Aportació automàtica» i la data del dia programat; si n'han passat diversos, una per dia, de la més antiga a la més nova | AU-12, AU-13, AU-14, AU-15, AU-16, AUP-07 | `test_auto_contribution` · a mà: AUP-07 |
| 6. El saldo es comprova en fer cada aportació; sense saldo aquella no es fa ni es reintenta, i arriba l'avís a la bústia | AU-17, AU-18 | `test_auto_contribution` |
| 7. Una aportació automàtica compta com una aportació normal: actualitza el progrés i dona XP | AU-14, AU-22, AU-23, US-23 | `gamification.e2e`, `test_auto_contribution`, `test_budgets`, `test_pot_contributions`, `test_shared_pots`, `test_xp`, `usePotViewModel.test` |
| 8. Quan la guardiola arriba a l'objectiu, l'aportació automàtica es pausa sola, amb «Pausada» i «Objectiu assolit», i l'avís a la bústia | AU-19, AU-20, AU-21, AUP-08 | `PotView.test`, `autoContribution.e2e`, `pot.test`, `test_auto_contribution`, `test_auto_contribution_manage` |
| 9. Si s'elimina la guardiola, també s'elimina la seva aportació automàtica | — | No aplica: avui no es poden eliminar guardioles (`api.md` §19.10) |
| 10. Error del servidor o de xarxa: el missatge sota el botó i no es programa res | AU-28, AUP-09, AUP-10 | `AutoContributionView.test`, `autoContribution.e2e`, `test_auto_contribution`, `useAutoContributionViewModel.test` |

**US-41 · Pausar, editar i eliminar l'aportació automàtica** (#447, 13/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. La targeta té els botons «Pausar», «Editar» i «Eliminar» (aquest en vermell) | GAP-01 | `PotView.test`, `autoContribution.e2e` |
| 2. «Pausar» canvia l'etiqueta a «Pausada» i el botó a «Reprendre»; mentre està pausada no es fa cap aportació, ni tampoc després les dels dies en pausa | GA-01, GA-02, GA-04, GA-05, GAP-02 | `PotView.test`, `autoContribution.e2e`, `test_auto_contribution_manage`, `test_firestore` |
| 3. «Reprendre» torna a «Activa» amb la regla del primer dia; també es pot reprendre una aportació pausada per objectiu | GA-03, GA-06, GA-07, GAP-03, GAP-09 | `PotView.test`, `autoContribution.e2e`, `test_auto_contribution_manage`, `test_firestore` |
| 4. «Editar» obre el formulari amb les dades actuals i «Desar»; surt «Aportació automàtica actualitzada.» i la propera es torna a calcular | GA-08, GA-09, GA-10, GA-11, GAP-04, GAP-05 | `autoContribution.e2e`, `test_auto_contribution_manage`, `test_firestore` |
| 5. «Eliminar» obre el diàleg de confirmació; en eliminar, la targeta torna a «Encara no n'has programat cap.» i les aportacions fetes es queden | GA-12, GA-13, GA-14, GAP-06, GAP-07, GAP-08 | `PotView.test`, `autoContribution.e2e`, `test_auto_contribution_manage`, `test_firestore` |
| 6. Error del servidor o de xarxa: el missatge sota el botó i l'aportació queda com estava | GA-17, GAP-10, GAP-11 | `PotView.test`, `autoContribution.e2e`, `test_auto_contribution_manage` |

**US-32 · Guardiola compartida** (#446, 13/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. «Nova guardiola» té l'interruptor «Compartida». En activar-lo surt «Convidar» amb la cerca de la US-13; cada convidat surt amb «Convidat» i «×», i amb 4 convidats la cerca diu «Màxim 5 membres» | GC-01, GC-10, GC-11, GC-12, GC-13, GCP-01, GCP-02, GCP-03, GCP-14 | `CreatePotView.test`, `sharedPots.e2e`, `test_shared_pots` |
| 2. En crear-la, cada convidat rep l'avís a la bústia i a «Guardioles» li surt a dalt la targeta «Invitació de <nom>» amb el nom, l'objectiu, «Acceptar» i «Rebutjar» | GC-02, GC-03, GC-29, GCP-04 | `sharedPots.e2e`, `test_shared_pots` |
| 3. «Acceptar» el fa membre i la guardiola surt a la llista amb «Compartida». «Rebutjar» treu la invitació i avisa qui l'ha creada | GC-04, GC-05, GC-06, GC-07, GC-08, GCP-05, GCP-06, GCP-13 | `sharedPots.e2e`, `test_shared_pots`, `usePotsViewModel.test` |
| 4. El detall mostra el total, l'objectiu, el progrés i la llista «Aportacions» amb una fila per membre; els convidats que no han respost surten amb «Pendent» i 0,00 € | GC-15, GC-16, GCP-07 | `sharedPots.e2e`, `test_shared_pots` |
| 5. Qualsevol membre pot aportar del seu saldo principal: suma al total i a la seva fila, i dona XP com qualsevol aportació | GC-15, GC-26, GC-27, GC-32, GCP-08 | `sharedPots.e2e`, `test_shared_pots` |
| 6. «Retirar» deixa retirar com a màxim el que he aportat, amb «Pots retirar fins a …» i, si m'hi passo, «Només pots retirar el que has aportat (…).» | GC-18, GC-19, GC-20, GC-33, GCP-09 | `sharedPots.e2e`, `test_shared_pots` |
| 7. Qui no l'ha creada té «Abandonar la guardiola», amb el diàleg; en abandonar, el que hi havia aportat torna al seu saldo i la guardiola ja no surt | GC-21, GC-22, GC-24, GC-34, GCP-10 | `sharedPots.e2e`, `test_shared_pots` |
| 8. Qui l'ha creada no la pot abandonar | GC-23, GCP-11 | `sharedPots.e2e`, `test_shared_pots` |
| 9. Aportar, retirar i abandonar mouen els dos saldos alhora (tot o res) i surten als moviments de cada membre | GC-17, GC-21, GC-28, GC-30, GCP-08 | `sharedPots.e2e`, `test_shared_pots` |
| 10. Error del servidor o de xarxa sota el botó; cap saldo canvia | GC-28, GCP-12 | `sharedPots.e2e`, `test_shared_pots` |

**US-23 · Guanyar XP per hàbits saludables** (#411, 02/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. Guanyo XP en crear la primera guardiola de la meva vida (+50, si ja en tenia alguna, no), aportar (+10, com a màxim 3 aportacions amb XP per dia) i assolir l'objectiu (+100, una sola vegada per guardiola) | XP-01, XP-02, XP-03, XP-04, XP-05, XP-07, XP-08, XP-10, XP-11, XPP-01, XPP-02 | `XpNotice.test`, `gamification.e2e`, `pots.test`, `test_firestore`, `test_levels`, `test_pot_contributions`, `test_xp`, `useContributeViewModel.test`, `useCreatePotViewModel.test`, `useXpNotices.test`, `xp.test` |
| 2. Els XP de cada acció i el màxim per dia són en un sol fitxer de configuració del backend | XP-22 | `test_xp` |
| 3. Quan guanyo XP surt a dalt l'avís lila «+X XP · <motiu>» durant 3 s; se'n va sol o en tocar-lo | XP-01, XPP-01, XPP-02, XPP-07 | `XpNotice.test`, `gamification.e2e`, `pots.test`, `test_levels`, `test_pot_contributions`, `test_xp`, `useContributeViewModel.test`, `useCreatePotViewModel.test`, `useXpNotices.test`, `xp.test` |
| 4. Si una aportació fa assolir l'objectiu surten els dos avisos, primer el de l'aportació i després «+100 XP · Objectiu assolit» | XP-07, XPP-03, XPP-07 | `XpNotice.test`, `gamification.e2e`, `pots.test`, `test_firestore`, `test_levels`, `test_xp`, `useContributeViewModel.test`, `useXpNotices.test`, `xp.test` |
| 5. Un cop fetes 3 aportacions amb XP en un dia, les següents es fan però no donen XP ni avís. El dia es compta en hora de Madrid | XP-05, XP-06, XP-20, XPP-04 | `pots.test`, `test_xp`, `useContributeViewModel.test`, `xp.test` |
| 6. Enviar, demanar, pagar o rebutjar sol·licituds i canviar divises no donen XP | XP-18, XPP-06 | `test_xp` · a mà: XPP-06 |
| 7. Si retiro menys de 7 dies després d'una aportació amb XP, es resten els XP d'aquella aportació (una sola vegada) amb l'avís vermell «−10 XP · Retirada de <nom>». Els XP mai baixen de 0 | XP-08, XP-12, XP-13, XP-14, XP-15, XP-16, XP-17, XPP-05 | `XpNotice.test`, `gamification.e2e`, `pots.test`, `test_levels`, `test_xp`, `useWithdrawViewModel.test`, `xp.test` |
| 8. Els XP es guarden al servidor | XP-21, XPP-08 | `test_firestore`, `test_levels`, `test_xp` · a mà: XPP-08 |

**US-24 · Nivells, perfil i historial d'XP** (#430, 09/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. Els nivells són al mateix fitxer de configuració: 1 (0 XP), 2 (100), 3 (250), 4 (450) i 5 (700). Un usuari nou comença al nivell 1 amb 0 XP | NV-02, NV-08, NVP-03 | `gamification.e2e`, `test_levels` |
| 2. Al menú ☰ hi ha «Perfil» | NVP-01 | `gamification.e2e` |
| 3. «Perfil» mostra el nivell, els XP totals, la barra amb «X / Y XP» i «Et falten…», i la fila «Historial d'XP ›». Al nivell 5, la barra plena i «Has arribat al nivell màxim» | NV-01, NV-07, NV-09, NVP-02, NVP-10 | `gamification.e2e`, `test_levels` · a mà: NVP-10 |
| 4. En arribar al mínim del nivell següent pujo sol, i després de l'avís surt la celebració; si en pujo dos de cop, diu el nivell final | XP-09, NV-04, NV-05, NV-07, NVP-04 | `gamification.e2e`, `test_levels`, `test_xp` |
| 5. A Inici surt «Nivell X» i «X / Y XP» amb una barra petita; en tocar-la s'obre «Perfil» | NV-03, NVP-05 | `gamification.e2e`, `requests.e2e`, `test_levels` |
| 6. Si perdo XP el nivell no baixa, i la barra mostra els XP que falten des del total actual | NV-06, NVP-06 | `gamification.e2e`, `test_levels` |
| 7. «Historial d'XP» mostra una fila per canvi (motiu, data i XP en verd o vermell), el més recent a dalt | NV-10, NV-12, NV-13, NVP-07 | `gamification.e2e`, `test_levels` |
| 8. Sense cap canvi, l'historial diu «Encara no has guanyat XP. Crea una guardiola per començar.» | NV-11, NVP-08 | `gamification.e2e`, `test_levels` |
| 9. Si no es pot carregar «Perfil» o l'historial, surt l'error amb «Reintentar» | NV-15, NVP-09 | `test_levels` · a mà: NVP-09 |

**US-28 · Pagar en divisa des del subcompte** (#438, 09/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. Selector «Divisa» amb EUR i els subcomptes amb el saldo; sense subcomptes no surt | PD-10, PDP-01, PDP-02 | `SendPaymentView.test`, `currency.e2e`, `test_transfers_currency`, `transfers.test`, `useSendPaymentViewModel.test` |
| 2. L'import en la divisa i «Saldo en USD»; amb 0, «Continuar» desactivat | PD-01, PD-12, PDP-03 | `SendPaymentView.test`, `currency.e2e`, `test_transfers_currency`, `transfers.test`, `useSendPaymentViewModel.test` |
| 3. «Confirmar» des del subcompte, sense comissió | PD-01, PD-02, PDP-04 | `ConfirmPaymentView.test`, `currency.e2e`, `test_transfers_currency`, `transfers.test`, `useConfirmPaymentViewModel.test`, `useSendPaymentViewModel.test` |
| 4. «No tens prou saldo en USD.» | PD-07, PD-08, PD-14, PDP-06 | `SendPaymentView.test`, `test_transfers_currency`, `transfers.test`, `useSendPaymentViewModel.test` |
| 5. El límit diari compta l'equivalent en euros | PD-06, PD-09, PDP-07 | `currency.e2e`, `test_transfers_currency`, `transfers.test`, `useSendPaymentViewModel.test` |
| 6. Tic verd amb el saldo del subcompte | PD-02, PDP-05 | `ConfirmPaymentView.test`, `currency.e2e`, `test_transfers_currency`, `transfers.test`, `useConfirmPaymentViewModel.test` |
| 7. Qui rep: al subcompte o en euros sense comissió, i l'avís | PD-04, PD-05, PD-16, PDP-09 | `currency.e2e`, `test_transfers_currency` |
| 8. L'historial del subcompte mostra «−20,00 $» amb el nom i el concepte | PD-03, PDP-08 | `SubaccountView.test`, `currency.e2e`, `test_transfers_currency`, `transfers.test`, `useSubaccountViewModel.test` |
| 9. Si el saldo o el límit canvien abans de confirmar, el mateix missatge i no s'envia res | PD-07, PD-09, PD-14, PD-15 | `test_transfers_currency`, `transfers.test` |
| 10. Error del servidor o de xarxa | PD-15, PDP-10 | `currency.e2e`, `test_transfers_currency` |

**US-42 · Pagar en divisa des dels euros** (#451, 13/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. «Confirmar» des dels euros amb el tipus, la comissió i «Se't descomptaran» | PE-01, PE-02, PE-08, PEP-01 | `ConfirmPaymentView.test`, `currency.e2e`, `test_transfers_currency`, `transfers.test`, `useConfirmPaymentViewModel.test` |
| 2. «No tens prou saldo.» si tampoc hi ha prou euros | PE-06, PEP-04 | `currency.e2e`, `test_transfers_currency`, `transfers.test` |
| 3. El premium compta per al límit mensual | PM-09, PM-11, PEP-05 | `ConfirmPaymentView.test`, `currency.e2e`, `exchange.test`, `premium.test`, `test_premium`, `test_transfers_currency`, `transfers.test`, `useConfirmPaymentViewModel.test` |
| 4. Tic verd amb el saldo en euros | PE-02, PEP-02 | `ConfirmPaymentView.test`, `currency.e2e`, `test_transfers_currency`, `transfers.test`, `useConfirmPaymentViewModel.test` |
| 5. Moviment en euros amb la divisa, el tipus i la comissió | PE-02, PE-09, PEP-03 | `currency.e2e`, `test_transfers_currency`, `transfers.test` |
| 6. Qui rep, igual que a la US-28 | PE-03, PE-10 | `test_transfers_currency` |
| 7. El tipus o la comissió canvien entre «Continuar» i «Confirmar» | PE-05, PM-11, PEP-06 | `ConfirmPaymentView.test`, `currency.e2e`, `exchange.test`, `premium.test`, `test_premium`, `test_transfers_currency`, `transfers.test`, `useConfirmPaymentViewModel.test` |
| 8. Error del servidor o de xarxa: missatge sota el botó i cap saldo canviat | PEP-07 | `currency.e2e` |

**US-29 · Canvi sense comissió per al client premium** (#439, 13/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. Usuari premium al seed; fins a 5.000,00 € al mes sense comissió | PM-01, PM-02, PM-03 | `currency.e2e`, `exchange.test`, `test_premium` |
| 2. Els pagaments des dels euros compten; els del subcompte, no | PM-09, PM-10 | `exchange.test`, `premium.test`, `test_premium`, `transfers.test`, `useConfirmPaymentViewModel.test` |
| 3. «Sense comissió» i «Et queden X €» | PM-02, PMP-01 | `ExchangeSummaryView.test`, `currency.e2e`, `exchange.test`, `test_premium`, `useExchangeSummaryViewModel.test` |
| 4. Comissió només de la part que passa el límit | PM-04, PM-05, PM-12, PMP-02 | `ExchangeSummaryView.test`, `currency.e2e`, `exchange.test`, `test_premium`, `useExchangeSummaryViewModel.test` |
| 5. Després del límit, la comissió normal fins al dia 1 a les 00:00 de Madrid | PM-06, PM-07 | `test_premium` |
| 6. Als moviments, la comissió en gris només si n'hi ha | PM-13, PMP-03 | `MovementRow.test`, `currency.e2e`, `exchange.test`, `test_premium` |
| 7. El client estàndard no canvia | PM-08, PMP-04 | `ExchangeSummaryView.test`, `currency.e2e`, `exchange.test`, `test_premium`, `useExchangeSummaryViewModel.test` |
| 8. El servidor calcula; si el límit canvia, s'aplica el que toca | PM-05, PM-11 | `exchange.test`, `premium.test`, `test_premium`, `test_transfers_currency`, `transfers.test`, `useConfirmPaymentViewModel.test` |

**US-33 · Categoritzar moviments** (#422, 05/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. Cada despesa del compte principal té una categoria de la llista fixa: Menjar, Transport, Compres, Casa, Oci i Altres. Els ingressos i les aportacions a guardioles no en tenen | CT-01, CT-07, CT-09, CT-10, CT-11, CT-22, CTP-13 | `exchange.test`, `movements.e2e`, `test_analysis`, `test_movement_categories`, `useMovementDetailViewModel.test` |
| 2. La categoria es posa sola amb les paraules clau del concepte (sense distingir majúscules ni accents) | CT-02, CT-04, CT-05, CT-21, CTP-01, CTP-02 | `movementCategory.test`, `movementDetail.test`, `movements.e2e`, `test_movement_categories` |
| 3. Si el concepte no té cap paraula clau, la categoria surt de la icona: food → Menjar, transport → Transport, shopping → Compres, i la resta (transfer, other) → Altres | CT-03, CT-06 | `test_movement_categories` |
| 4. A «Detall del moviment», sota la contrapart, hi ha la fila «Categoria» amb el nom en lila i «▾». En tocar-la s'obre la llista de les 6 categories amb la triada marcada; en triar-ne una es tanca, es desa i surt «Categoria desada.» | CT-12, CT-13, CTP-01, CTP-03, CTP-04 | `movements.e2e`, `test_analysis`, `test_movement_categories`, `useMovementDetailViewModel.test` |
| 5. Una categoria triada a mà no la torna a canviar la regla automàtica | CT-08, CT-14, CF-08 | `test_movement_categories` |
| 6. A «Moviments», sota la cerca, hi ha una fila de botons: «Totes» (per defecte) i les 6 categories. En triar-ne una, la llista només mostra les despeses d'aquella categoria, junt amb les dates, el tipus i la cerca de la US-10 | CF-01, CF-02, CF-03, CF-04, CF-07, CTP-07, CTP-08, CTP-09, CTP-12 | `movementDetail.test`, `movementFilters.test`, `movements.e2e`, `test_movement_categories` |
| 7. «Esborrar filtres» també torna la categoria a «Totes». Si no hi ha cap moviment que compleixi els filtres surt «No hi ha resultats» | CF-05, CTP-10, CTP-11 | `movementDetail.test`, `movementFilters.test`, `movements.e2e`, `test_movement_categories`, `useMovementsViewModel.test` |
| 8. Error del servidor o de xarxa en desar la categoria: surt el missatge i es queda la que hi havia | CT-15, CT-16, CT-18, CTP-05, CTP-06 | `movementDetail.test`, `test_movement_categories`, `useMovementDetailViewModel.test` |

**US-34 · Despeses del mes per categoria** (#424, 07/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. Al menú ☰ hi ha «Anàlisi», que obre la pantalla «Anàlisi» (capçalera «← Inici» · «Anàlisi») | ANP-01 | `movements.e2e` |
| 2. A dalt, la targeta del mes: «‹», el mes i «›». Per defecte, el mes actual. «›» queda desactivat al mes actual i «‹» al cinquè mes anterior | AN-01, AN-02, AN-05, AN-06, ANP-02, ANP-06 | `movements.e2e`, `test_analysis`, `useAnalysisViewModel.test` |
| 3. «Total gastat», l'import en gran i la variació respecte al mes anterior en percentatge enter: en vermell si he gastat més, en verd si menys i en gris «Igual que a …» si és el mateix | AN-01, AN-03, AN-13, ANP-03 | `movements.e2e`, `test_analysis` |
| 4. Gràfic de barres horitzontals: una fila per categoria amb despesa aquell mes, de la que més a la que menys, amb el nom, l'import, la barra lila i a sota el percentatge del total i la variació de la categoria | AN-01, AN-03, AN-14, AN-15, ANP-04 | `movements.e2e`, `test_analysis` |
| 5. En tocar una categoria s'obre «Moviments» amb aquella categoria i les dates del mes ja filtrades | CF-03, ANP-05 | `movements.e2e`, `test_movement_categories` |
| 6. Un mes sense cap despesa mostra «Aquest mes encara no tens despeses.» | AN-05, AN-08, ANP-07 | `movements.e2e`, `test_analysis` |
| 7. Si el mes anterior no té despeses, en lloc de la variació surt «Sense despeses a …» | AN-04, ANP-08 | `test_analysis` · a mà: ANP-08 |
| 8. Si no es pot carregar surt «S'ha produït un error inesperat. Torna-ho a provar més tard.» amb el botó «Reintentar» | ANP-09 | `AnalysisView.test` (el test es diu «AC8», no porta l'ID) |

**US-35 · Pressupost mensual per categoria** (#445, 12/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. A «Anàlisi», sota el gràfic, la targeta «Pressupostos del mes»: les categories amb pressupost mostren «gastat / pressupost», la barra i «X % · et queden …»; les que no en tenen, «Afegir ›» | PR-01, PR-02, PRP-01, PRP-04 | `movements.e2e`, `test_budgets` |
| 2. La barra és lila fins al 79 %, taronja del 80 % al 100 % i vermella per sobre, amb «Has superat el pressupost en …» | PR-03, PR-04, PR-05, PRP-05 | `movements.e2e`, `test_budgets` |
| 3. «Afegir ›» o tocar una fila amb pressupost obre el diàleg «Pressupost de <categoria>» amb «Import mensual», «Cancel·lar» i «Desar», i «Treure pressupost» si ja en té | PRP-02, PRP-06 | `movements.e2e` |
| 4. Import buit: «Desar» desactivat. Import ≤ 0: «L'import ha de ser més gran que 0.» En desar surt «Pressupost desat.»; «Cancel·lar», Esc o clic fora tanquen sense canviar res | PR-02, PR-06, PR-09, PRP-03, PRP-04, PRP-07 | `movements.e2e`, `test_budgets` |
| 5. «Treure pressupost» el treu sense preguntar més, surt «Pressupost tret.» i la fila torna a «Afegir ›» | PR-07, PRP-06 | `movements.e2e`, `test_budgets` |
| 6. Avisos a la bústia en arribar al 80 % i en superar el pressupost, com a màxim una vegada per categoria i mes | PR-15, PR-16, PR-17, PR-18, PR-19, PR-20, PR-22, PRP-10 | `test_budget_xp`, `test_budgets` · a mà: PRP-10 |
| 7. Un mes acabat amb almenys un pressupost i sense superar-ne cap dona +50 XP la propera vegada que obro l'app, amb l'avís «+50 XP · Pressupostos complerts a …» | PR-27, PR-28, PR-29, PR-30, PR-31, PR-32, PR-33, PRP-11 | `test_budget_xp`, `test_budgets` · a mà: PRP-11 |
| 8. Als mesos anteriors els pressupostos es veuen però no es poden canviar | PR-11, PR-12, PRP-08 | `movements.e2e`, `test_budgets` |
| 9. Error del servidor o de xarxa sota el botó del diàleg; el pressupost queda com estava | PR-08, PR-09, PRP-09 | `test_budgets` · a mà: PRP-09 |

**US-36 · Editar el perfil** (#441, 11/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. «Editar el perfil» amb l'avatar, el nom, l'@usuari no editable i «Canviar» | EP-02, EPP-01 | `EditProfileView.test`, `ProfileView.test`, `profile.e2e`, `profile.test`, `test_profile`, `useEditProfileViewModel.test` |
| 2. Nom d'1 a 40 caràcters; buit, missatge i «Desar» desactivat; desactivat si no canvia | EP-05, EP-06, EP-07, EP-08, EPP-02, EPP-03, EPP-18 | `EditProfileView.test`, `profile.e2e`, `profile.test`, `test_profile`, `useEditProfileViewModel.test` |
| 3. «Perfil actualitzat.» i el nom nou a tot arreu | EP-03, EP-04, EP-09, EP-10, EP-11, EPP-04, EPP-05 | `EditProfileView.test`, `ProfileView.test`, `profile.e2e`, `profile.test`, `test_profile`, `useEditProfileViewModel.test` · a mà: EPP-05 |
| 4. «Canviar»: dada d'un altre compte o la meva | EP-14, EP-15, EP-16, EP-17, EP-18, EPP-07, EPP-08, EPP-09 | `ChangeIdentifierView.test`, `profile.e2e`, `profile.test`, `test_profile`, `useChangeIdentifierViewModel.test` |
| 5. Codi de 6 xifres a la dada nova, 10 minuts, codi nou i codi dolent | EP-12, EP-13, EP-24, EP-25, EP-26, EP-30, EP-31, EP-32, EP-33, EPP-10, EPP-11 | `ChangeIdentifierView.test`, `VerifyIdentifierView.test`, `profile.e2e`, `profile.test`, `test_profile`, `useChangeIdentifierViewModel.test`, `useVerifyIdentifierViewModel.test` |
| 6. «Email actualitzat.» o «Telèfon actualitzat.»; s'entra amb la dada nova | EP-19, EP-20, EP-21, EP-23, EP-34, EPP-12, EPP-13, EPP-14 | `EditProfileView.test`, `VerifyIdentifierView.test`, `profile.e2e`, `profile.test`, `test_profile`, `useEditProfileViewModel.test`, `useVerifyIdentifierViewModel.test` |
| 7. 5 codis incorrectes: bloqueig i la dada antiga continua | EP-27, EP-28, EP-29, EPP-15 | `VerifyIdentifierView.test`, `profile.test`, `test_profile`, `useVerifyIdentifierViewModel.test` |
| 8. «← Perfil» torna sense desar | EPP-06 | `profile.e2e` |
| 9. Errors de servidor i de xarxa | EPP-16, EPP-17 | `ChangeIdentifierView.test`, `EditProfileView.test`, `useChangeIdentifierViewModel.test`, `useEditProfileViewModel.test`, `useVerifyIdentifierViewModel.test` |
| 10. Casos especials: no es tanca cap sessió | EP-22 | `test_profile` |

**US-37 · Canviar la contrasenya** (#442, 11/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. Formulari amb les tres caselles i el botó lila | CCP-01 | `ChangePasswordView.test`, `ProfileView.test`, `profile.e2e` |
| 2. Botó desactivat fins que les tres estan plenes | CCP-02 | `ChangePasswordView.test`, `profile.e2e`, `useChangePasswordViewModel.test` |
| 3. Regles, no coincideixen i igual que l'actual | CC-05, CC-07, CC-08, CC-09, CCP-03, CCP-04, CCP-05 | `ChangePasswordView.test`, `changePassword.test`, `profile.e2e`, `test_change_password`, `useChangePasswordViewModel.test` |
| 4. Actual incorrecta: missatge, no canvia res i es buida la casella | CC-06, CCP-06 | `ChangePasswordView.test`, `changePassword.test`, `profile.e2e`, `test_change_password`, `useChangePasswordViewModel.test` |
| 5. 5 actuals incorrectes seguides tanquen la sessió | CC-10, CC-11, CC-13, CCP-07 | `changePassword.test`, `test_change_password`, `useChangePasswordViewModel.test` |
| 6. «Contrasenya canviada.»; aquesta sessió continua i es tanquen les altres | CC-01, CC-02, CC-03, CCP-08 | `ChangePasswordView.test`, `ProfileView.test`, `changePassword.test`, `profile.e2e`, `test_change_password`, `useChangePasswordViewModel.test` |
| 7. Avís a la bústia | CC-04, CCP-09 | `changePassword.test`, `test_change_password` · a mà: CCP-09 |
| 8. «← Perfil» torna sense canviar res | CCP-10 | `profile.e2e` |
| 9. Errors de servidor i de xarxa | CCP-11 | `ChangePasswordView.test`, `useChangePasswordViewModel.test` |

**US-38 · Preferències de notificacions** (#443, 11/12)

| AC | Proves | Test automàtic |
|---|---|---|
| 1. «Notificacions» amb un interruptor per tipus | NTP-01 | `NotificationsView.test`, `ProfileView.test`, `profile.e2e` |
| 2. Pagaments, Sol·licituds, Estalvi i Pressupostos | NT-01, NTP-01 | `NotificationsView.test`, `ProfileView.test`, `profile.e2e`, `test_notification_preferences` |
| 3. «Seguretat» sempre activa | NT-05, NT-10, NTP-02 | `NotificationsView.test`, `profile.e2e`, `test_notification_preferences` |
| 4. Un usuari nou ho té tot activat | NT-01, NT-02, NT-12 | `test_notification_preferences` |
| 5. Es desa sol i «Preferències desades.» | NT-03, NTP-03 | `NotificationsView.test`, `profile.e2e`, `test_notification_preferences` |
| 6. Un tipus desactivat ja no arriba; els que hi eren es queden | NT-06, NT-07, NT-08, NT-09, NTP-06 | `test_notification_preferences` · a mà: NTP-06 |
| 7. Es guarden al servidor | NT-04, NTP-04 | `NotificationsView.test`, `profile.e2e`, `test_notification_preferences` |
| 8. Si no es pot desar, l'interruptor torna on era | NT-05, NTP-05 | `NotificationsView.test`, `test_notification_preferences` |

### 5.4 Regressió de `develop` abans de la release (Sprint 3)

Feta el 14/12 sobre `develop` a `47e0b32`, amb les 20 històries de l'Sprint 3, igual que al §5.2. **Tot en verd.**

| Prova | Resultat |
|---|---|
| Backend en memòria (`pytest`) | 1.984 ✅, 1 omès (`test_firestore.py` sense l'emulador) |
| Backend amb l'emulador de Firestore (job `firestore` del CI) | 1.491 ✅, 570 omesos (els `memory_only`, que llegeixen el seed o mouen el rellotge) |
| Backend estàtic (`ruff check`) | 0 errors |
| Frontend (`vitest`) | 1.825 ✅ en 147 fitxers |
| Frontend estàtic (ESLint, `vue-tsc`) i `npm run build` | 0 errors; 3 avisos que ja hi eren (2 a `MovementsView.vue` i 1 a `useMovementsViewModel.test.ts`); build ✅ |
| E2E (`npm run e2e`, Playwright amb Chromium, backend en memòria) | 76 ✅ en 12 fitxers (3,8 min), un o més fluxos per cadascuna de les 20 històries |
| CI de `develop` a `47e0b32` | `backend`, `frontend`, `firestore`, `e2e` i CodeQL en verd |

El recorregut al navegador són els E2E: cada història té el seu flux principal i els errors de xarxa i de servidor en un Chromium real. Queden a mà les proves que l'E2E no pot fer: esperar un dia real (AUP-07), canviar de mes (PRP-11), aturar el backend de veritat i les que el §5.3 marca «a mà». Abans de la release es repassen a preproducció (§8).

## 6. Han servit els tests? Defectes trobats

| Sprint | Defecte | Com es va trobar | On |
|---|---|---|---|
| 1 | bcrypt dins del pany global: 3,9 s per petició amb concurrència (ara 34 ms) | Revisió | #137 |
| 1 | La bústia de desenvolupament desava els tokens en clar | Revisió | #137 |
| 1 | Sense regles de Firestore: qualsevol podia llegir la base de dades | Revisió | #137 |
| 1 | `/api/dev/reset` podia quedar obert amb Firestore real | Revisió | #137 |
| 1 | Un `ApiError` desfeia la transacció i es perdia el comptador d'intents del codi | **Test** (emulador) | #137 |
| 1 | Cinc recàrregues alhora fallaven per contenció de la transacció | **Test** (emulador, concurrència) | #137 |
| 1 | «dictionary changed size during iteration» amb sessions concurrents | Revisió + **test** | #135 |
| 1 | Variable de Render mal escrita (`GOOGLE_APPLICATION_CREDENTIAL`) | Desplegament | Render |
| 2 | El tipus del JPY era 57 en lloc de 5700: tots els imports en iens, ×100 malament | **Script de QA** de les fitxes | #176 |
| 2 | US-25, US-26 i US-15 tenien dues funcionalitats; AC que contradeien els casos especials (US-14, US-15, US-27, US-20) | Revisió de QA (Definition of Ready) | #176 → #189 |
| 2 | 79,99 € de 80,00 € mostra «100 %» i «En progrés» (decisió del PO: 99 % com a màxim; arreglat a la #194) | Revisió | #177, #179 |
| 2 | El frontend recalcula el percentatge que el contracte diu que dona el backend | Revisió | #179 |
| 2 | Pantalla en blanc en anar a «Canviar» des de la US-25; llista amb l'EUR seleccionable si falla la càrrega | Revisió, després de fusionar-la a `story/us-25` | #178 → pantalla en blanc arreglada a la #180 (US-27) |
| 2 | Dues còpies del model de divises i dues rutes per al mateix (`/api/subaccounts` vs `/api/currencies`) | Revisió | #180 |
| 2 | Error del servidor en el lloc equivocat, casella vermella amb import correcte, sense camí de tornada | **Prova al navegador** (QA) | #190 |
| 2 | El CI no corria a `story/us-20` (anava 4 commits per darrere de `develop`) | Revisió | #179 |
| 2 | El contracte d'enviaments no deixava saber el límit que queda abans de confirmar, i la US-14 (D4) ho demana a «Enviar» | Revisió (frontend) | #196 |
| 2 | Els usuaris registrats amb telèfon abans de la T13.2 no tenen el camp `phone` i la cerca per telèfon no els troba | Revisió (QA) | #197 |
| 2 | `AMOUNT_TOO_SMALL` no quadra amb l'arrodoniment de l'import rebut: 0,01 $ a euros dona error, però l'arrodoniment en donaria 1 cèntim | Revisió (backend) | #193 |
| 2 | Dues PR treuen la mateixa funció `format_euros()` a dos mòduls diferents (`money_text.py` i `money_format.py`): la regla quedaria duplicada | Revisió (QA) | #199, #201 |
| 2 | Dos buits dels tests de l'Sprint 1: el canvi de dia del límit de recàrrega a mitjanit de Madrid i el límit `ana@x.c` del domini (el codi és correcte, però cap test no ho comprovava) | **Testing de mutació** (QA, §4.3) | `test_topup_daily_limit.py`, `test_identifier.py` (afegits el 14/12) |
| 2 | El text secundari (`#6c7a96`, 4,31:1) i els imports positius (`#16a34a`, 3,29:1) no arriben al contrast mínim de WCAG AA (4,5:1): 58 elements a 10 pantalles | **axe** (QA, §4.3) | `style.css`: `--color-muted: #61708b` (5,0:1) i `--color-income-text: #15803d` (5,02:1), a la US-42 i la #444 |
| 2 | Un usuari sense nom mostra l'`@usuari` dues vegades (com a nom i a sota en gris) | Revisió (PO) | #205 → arreglat a la #236 |
| 2 | La unicitat de l'`@usuari` no és igual a memòria i a Firestore: Firestore no reserva la forma `usuari<id>` | Revisió (PO) | #205 → a la #240 es prova que no pot passar i es documenta |
| 2 | CU-20 fallava amb `TEST_STORAGE=firestore`: el test llegia el seed de memòria, que amb Firestore no existeix | **Test** (suite sobre l'emulador, QA) | #214 → arreglat a la #216 |
| 2 | Tres textos diferents per a `INSUFFICIENT_BALANCE` (aportació, enviament i canvi) en lloc del de P85 | Revisió (PO) | #210 → arreglat a la #213 |
| 2 | `ConfirmDialog` no atrapa el focus: amb Tab se surt de la finestra cap al fons | Revisió (PO) | #215 → arreglat a l'Sprint 3 (`67970d9`, `0e5971c`, #431) |
| 2 | `q=@` sol tornava la llista inicial sencera, com si fos una cerca buida | Revisió (PO) | #205 → arreglat a la #240 |
| 2 | El contracte (§13.5) i l'ENP-03 deien «… Avui encara pots enviar 980,00 €.», però la US-14 diu exactament «Has superat el límit diari de 1.000,00 €.» | Revisió (frontend) | #233 → arreglat a la #234 |
| 2 | 6 tests de `test_pot_withdrawals.py` llegien el seed de memòria i fallaven amb Firestore (com CU-20) | **Test** (suite sobre l'emulador, QA) | #224 → arreglat a la #230 |
| 2 | `test_en30_transfers_give_no_xp` llegeix el seed de memòria i falla amb Firestore | **Test** (suite sobre l'emulador, QA) | #239 → arreglat a TR05.4 (#383) |
| 2 | 4 tests de `test_exchanges.py` llegeixen el seed de memòria i fallen amb Firestore | **Test** (suite sobre l'emulador, QA) | #180 → arreglats a TR05.4 (#383) |
| 2 | «Retirada cancel·lada»: el temporitzador comença abans de carregar els saldos; si la càrrega triga o falla, l'avís no es veu | Revisió (QA) | #232 (pendent) |
| 2 | A la variant de selecció de `UserRow` («Demanar diners») l'`@usuari` d'un usuari sense nom encara es repeteix | Revisió (QA) | #236, #238 (pendent) |
| 2 | «Pendent» i «Caducada» tenen la mateixa etiqueta grisa, i la T15.3 demana un color per estat | Revisió (QA) | #235 → arreglat a la #373 |
| 2 | El canvi té un segon text «No tens prou saldo» (sense punt) que repeteix el de P85 | Revisió (QA) | #180 (pendent) |
| 3 | Amb Firestore, «Dividir una despesa» i «Tornar a enviar» responien 500: el servei llegia els participants després d'escriure, dins de la transacció. El CI no ho veia perquè aquests tests llegeixen el seed i el job de Firestore se'ls salta | Revisió (Izan, a la #436), amb Firestore | #440, ja a `develop` |
| 3 | La quota d'un pagament des del subcompte cobrava comissió (50 cèntims), i el contracte diu que no n'hi ha. La fila PD-01 de la prova tenia la xifra dolenta i el test la copiava | Revisió | #408 |
| 3 | L'historial del subcompte no mostrava el nom de qui rep (PDP-08) | Revisió | #409 |
| 3 | El frontend tornava a sumar el total en euros en lloc de pintar el del servidor (§12.3): el canvi s'havia perdut en un merge de l'Sprint 2 | Revisió | #210 → #376 |
| 3 | Un merge de la US-34 va esborrar sense avisar el frontend de categories de la US-33 | Revisió | `story/us-34` → `202901d` |
| 3 | Els colors d'estat de la US-16 eren còpies a mà, i «Pendent» i «Caducada» encara tenien el mateix gris (pendent de l'Sprint 2, #235) | Revisió (Martí) | #371 → #373 |
| 3 | Si «Rebutjar» fallava, el diàleg perdia el focus i Esc ja no el tancava (US-40) | **Prova al navegador** (500 i sense connexió) | #431, ja a `develop` |
| 3 | A 360 px el diàleg del pressupost feia 378,9 px i «Desar» quedava mig tallat (US-35) | Revisió | `0e5971c` |
| 3 | Una resposta d'XP d'abans de tancar la sessió podia sortir després, al compte següent (US-24) | Revisió | #412 → #433 |
| 3 | Premium (US-29): la fórmula de la comissió duplicada, una consulta de Firestore que llegia tots els mesos i «Sense comissió» amb contrast 3,30:1 | Revisió (6 punts) | #439 → #444 |
| 3 | Un membre d'una guardiola compartida rebia `POT_NOT_FOUND` en pausar o editar l'aportació automàtica (US-32 amb la US-41) | Revisió, en ajuntar les dues històries | `4d2ab00` |
| 3 | Abandonar una guardiola compartida sense haver-hi aportat res treia XP | Revisió (PO, P186) | `7de7141` |
| 3 | `dompurify` 3.4.17 (via `jspdf`) amb 2 vulnerabilitats, a l'app publicada | **Eina** (Dependabot) | §4.3; `npm audit` a 0 |
| 3 | «Sol·licituds enviades» pintava tots els estats en gris; els mockups els pinten de color (US-39) | Revisió de les captures (QA) | #453 (oberta) |

**Recompte:** 36 defectes. 10 els va trobar una prova (tests, script, navegador, mutació o axe), 24 la revisió, 1 totes dues i 1 el desplegament. Tots es van trobar a la PR, menys els dos de la #178, que es van trobar a `story/us-25` perquè s'hi va fusionar sense revisió. Cap defecte que bloquegés no ha arribat a `develop`: els petits que el PO va acceptar com a pendents (#212 i #210) hi són anotats. Els dos de les proves puntuals del 21/11 eren a `develop` des de l'Sprint 1, i el de CU-20 hi va entrar amb la US-13: les proves de cada PR corren en memòria i no els podien veure. El mateix error de test (llegir `app.state.seed` sense `memory_only`) ha sortit en quatre històries (US-13, US-19, US-14 i US-27), sempre amb la suite sobre l'emulador. Això torna a demanar el job de Firestore al CI (§8).

**Sprint 3:** 14 defectes més (50 en total). 12 els va trobar la revisió, 1 una prova al navegador i 1 una eina (Dependabot). Tres van arribar a `develop`: el 500 de les despeses dividides amb Firestore (#440), el focus del diàleg (#431) i el total en euros perdut en un merge (#376). Els tres es van arreglar amb un test que els detecta. La lliçó es repeteix: el que només falla amb Firestore no ho veu la prova en memòria, i ara el job `firestore` del CI només ho veu si el test no llegeix el seed. Dos defectes (#376 i `202901d`) els van causar merges que van esborrar codi sense avisar.

**Pendents de l'Sprint 2 que s'han tancat:** el focus de `ConfirmDialog` (`67970d9`, `0e5971c` i #431), el color de «Pendent» i «Caducada» (#373), els 5 tests que només fallaven amb Firestore (TR05.4, #383), el contrast dels 2 colors que va trobar axe (`--color-muted: #61708b` i `--color-income-text: #15803d`) i els 2 tests que demanava el testing de mutació (14/12). En queden 3 de petits, oberts i anotats: l'avís de «Retirada cancel·lada» (#232), l'`@usuari` repetit a la selecció de `UserRow` (#236) i el segon text «No tens prou saldo» del canvi (#180).

Com és habitual, la revisió de disseny i de codi troba més defectes que les proves unitàries. Per això la revisió és obligatòria i la revisió de QA executa els AC.

## 7. Tècniques de QA

### 7.1 Taula de tècniques de QA

| Tècnica | Qui | Com | Quan | A Evolt |
|---|---|---|---|---|
| Autorevisió | Autor | Llegir tot el diff | Abans de la PR | Cada PR diu com s'ha provat, la DoD amb IA i com s'ha usat la IA (skill `pr-conventions`) |
| Tests unitaris | Autor | Automàtic | A cada commit | pytest i Vitest al CI (§2) |
| Programació en parella | Dues persones | Revisió contínua | Mentre s'escriu | Puntual (contractes i errors difícils) |
| Revisió de codi | Un altre membre | Lectura i comentaris | Abans de fusionar | Obligatòria a cada PR; la revisió de QA de cada història també executa els AC al navegador |
| Anàlisi estàtica | Eina | Sense executar | Al CI | Ruff, ESLint, `vue-tsc` i CodeQL (SAST, a les PR cap a `develop` i `main`) |
| Anàlisi dinàmica | Eina | Executant el codi | Al CI | Cobertura (§4) i tests de concurrència (els que van trobar 2 defectes del §6) |
| Assistent d'IA | Autor amb IA | Prompts de revisió i de tests | Mentre s'escriu | Permès amb mode L0/L1/L2 a cada tasca; l'autor respon de cada línia |
| Bot de revisió amb IA | Eina (consultiva) | Comentaris a la PR | En obrir la PR | No en fem servir com a filtre: bloquegen els tests i la persona revisora |
| Testing de mutació | Eina + persona | Es canvia el codi i es tornen a passar els tests | Cada nit | Una vegada a mà el 21/11, en 3 mòduls del backend: 90 %, i va trobar 2 buits dels tests (§4.3). Encara no és al CI (§8) |

### 7.2 Quadrants del testing àgil

| | Guien el desenvolupament | Critiquen el producte |
|---|---|---|
| **Negoci** | **Q2:** proves d'acceptació de `docs/proves-*.md` (una fila per AC, amb ID) i la taula AC → prova del §5 | **Q3:** la revisió de QA al navegador de cada història (§5.1) i la demo amb el PO, que accepta la història |
| **Tecnologia** | **Q1:** tests unitaris i de contracte de l'API (pytest) i de ViewModels (Vitest), a cada commit | **Q4:** seguretat (llista del §2 i CodeQL), concurrència i regles de Firestore. Accessibilitat (axe) i auditoria de dependències fetes una vegada a mà (§4.3). Falten rendiment i que corrin soles (§8) |

### 7.3 Què corre a cada punt del pipeline

| Punt | Què hi corre a Evolt | Pressupost recomanat | Temps real |
|---|---|---|---|
| PR i push (`develop`, `main`, `story/**`) | Ruff, `compileall`, pytest, ESLint, `vue-tsc`, Vitest, build, pytest amb l'emulador de Firestore i E2E | ~10 min | **~5 min** (CI de `develop`, 13–14/12; el 20/11, sense Firestore ni E2E, 75–100 s) |
| Fusió a `develop` | El mateix CI, i desplegament a preproducció | Minuts | ~5 min |
| Fusió a `main` | El mateix CI, desplegament a Render i `/api/health` | Minuts | — |
| Abans de la demo | Revisió de QA de cada història al navegador i acceptació del PO | Dies | — |
| Cada nit / producció | Res encara | Hores / continu | — |

Com més tard és el punt, més cara és la prova i menys sovint corre. El CI de cada PR es manté per sota dels 10 minuts recomanats (~5 min) encara que ja hi corren l'emulador de Firestore i l'E2E.

### 7.4 QA i branques

| Mecanisme | Què garanteix | Estat a Evolt |
|---|---|---|
| Aprovació obligatòria | Algú que no és l'autor ha mirat el canvi | ✅ a `develop` i `main` · a `story/*` és una norma de l'equip, a propòsit: una regla de PR bloquejaria el push del merge de `develop` a la història (pas 4 del gitflow, skill `ci-cd`). La #178 es va fusionar sense revisió i tenia 2 errors |
| Checks obligatoris | Lint, tests i build han passat | ✅ `ci` obligatori a `develop` i `main` |
| Branca al dia abans de fusionar | La combinació s'ha provat sobre l'últim `develop` | ✅ `strict` actiu a `develop` des del 23/11 (acord de l'equip del 17/11, proposta de QA a la #145) |
| Comentaris resolts | Cap problema bloquejant es perd | Revisió manual |
| CODEOWNERS | Les zones sensibles les revisa qui les coneix | No el fem servir |

El risc principal de les *feature branches* són les **branques que viuen massa**. Les branques `story/*` s'han de posar al dia amb `git merge origin/develop` (skill `gitflow`); el 19/11, `story/us-20` i `story/us-27` anaven 4 commits per darrere.

### 7.5 QA a l'era de la IA

Amb assistents d'IA hi ha tres riscos nous: menys comprensió del codi generat, dependències inventades i **tests que no proven res** quan el mateix assistent escriu el codi i el test (es pot tenir un 100 % de cobertura amb un test tautològic). Què fem:

| Risc | Com el controlem |
|---|---|
| Codi que ningú entén | Definition of Done amb IA a cada issue i PR: «algú de l'equip pot explicar cada línia» |
| Dependències inventades | La DoD diu «no hi ha llibreries, funcions ni columnes inventades»; `npm ci` i `pip install` fallen al CI si un paquet no existeix |
| Tests tautològics | Els valors esperats de `docs/proves-*.md` s'escriuen tal qual i **no es recalculen amb el codi que es prova** (skill `qa-strategy`). Exemple: a la #193 vam recalcular a mà totes les xifres del contracte de multidivisa abans d'escriure'n els tests |
| «La IA ja ho ha mirat» | Cap PR es fusiona sense l'aprovació d'una persona que no l'ha escrita |
| Filtració de dades | Cap secret ni dada real al repositori ni als prompts; la clau del compte de servei de Firestore només és a Render |

**Cobertura no és qualitat.** Per això a més de la cobertura mirem quins defectes han trobat els tests (§6) i hem provat el testing de mutació (§4.3): amb un 95 % de cobertura del backend (sense Firestore), encara hi havia 2 casos que cap test no comprovava.

## 8. Què no fem encara, i el pla

| Buit | Per què | Pla |
|---|---|---|
| Firestore al CI | Fet (TR05.4, #383): job `firestore` amb l'emulador a cada PR | Només veu els tests que no llegeixen el seed (`memory_only` se'ls salta). La #440 va arribar a `develop` per això (§6): els tests nous de transaccions s'han d'escriure sense llegir el seed |
| Les vistes no tenen tests unitaris (0 %) | Es proven millor en un navegador real | Fet (TQA.2), contra el backend real en memòria i al CI (§2): a l'Sprint 2, el login, les guardioles, l'enviament, les dades del compte i les sol·licituds rebudes; a l'Sprint 3, el flux principal de les 20 històries (76 E2E). Queden a mà les proves que demanen esperar un dia o canviar de mes (§5.4) |
| Preproducció | Fet (TR06.5): `develop` es desplega sol a https://f3-evolt-preprod.onrender.com, amb el seu propi Firestore | La regressió abans de la release es fa allà (`docs/deploy.md` → Pre-production) |
| Auditoria de dependències (Q4) | Feta a mà el 21/11 i el 14/12 (§4.3); el 14/12 es deixa a 0 a tot arreu, amb `vitest` 5 i `vue-tsc` 3. Dependabot avisa de les noves | `npm audit --omit=dev` i `pip-audit` al CI, informatius |
| Testing de mutació | Fet una vegada en 3 mòduls (§4.3): 90 %. Els 2 tests que faltaven ja hi són (14/12) | Passar-lo als serveis nous de l'Sprint 2 (guardioles, enviaments, divises), on hi ha més càlculs d'imports; al CI, cada nit, perquè triga minuts |
| Accessibilitat automàtica (Q4) | Feta una vegada (§4.3): només fallava el contrast de 2 colors, ja canviats a l'Sprint 3 | axe dins de l'E2E perquè no torni a passar |

## 9. Com reproduir les xifres

```bash
# backend
pip install pytest-cov
(cd backend && python -m pytest tests/ -q --cov=app --cov-report=term)
# sense Firestore:
(cd backend && python -m coverage report --omit='app/repositories/firestore/*,app/data/firestore*')

# frontend (la mateixa versió que vitest; --no-save no toca package.json)
(cd frontend && npm i --no-save @vitest/coverage-v8@$(node -p "require('vitest/package.json').version") \
  && npx vitest run --coverage --coverage.include='src/**')
# sense les vistes:
(cd frontend && npx vitest run --coverage --coverage.include='src/**' --coverage.exclude='src/views/**')

# backend sobre l'emulador de Firestore (local, vegeu el README)
firebase emulators:start --only firestore          # terminal 1, i deixar-lo engegat
(cd backend && FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 TEST_STORAGE=firestore python -m pytest tests/ -q)   # terminal 2
# Sense FIRESTORE_EMULATOR_HOST, test_firestore.py s'omet i els tests no van a l'emulador.

# dependències (§4.3)
pip install pip-audit && pip-audit -r backend/requirements.txt
(cd frontend && npm audit --omit=dev && npm audit)

# mutació (§4.3), en una còpia de backend/ per no deixar-hi la carpeta mutants/
pip install mutmut
# a la còpia, afegir a pyproject.toml:
#   [tool.mutmut]
#   source_paths = ["app/"]
#   only_mutate = ["app/services/topup_service.py", "app/services/identifier.py", "app/services/password_policy.py"]
TZ=UTC mutmut run && mutmut results    # TZ=UTC: com el CI i Render

# E2E (TQA.2): Playwright engega el backend (8010) i el frontend (5190), sense tocar els ports de dev
(cd frontend && npx playwright install chromium && npm run e2e)
# amb el Chrome que ja tens, sense descarregar Chromium:
(cd frontend && E2E_CHANNEL=chrome npm run e2e)
# El backend surt de backend/.venv a Windows i de `python` a la resta; E2E_PYTHON ho canvia.
```

L'accessibilitat es prova amb `@axe-core/playwright` (regles `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) sobre el frontend i el backend engegats en local; encara no hi ha script al repositori, perquè anirà amb l'E2E (§8).

PowerShell (Windows), per a l'emulador: `$env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; $env:TEST_STORAGE="firestore"; python -m pytest tests/ -q`, a la mateixa terminal i amb l'emulador engegat en una altra.
