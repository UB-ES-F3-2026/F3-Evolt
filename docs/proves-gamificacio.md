# Proves d'acceptació · Gamificació (US-23 i US-24)

Proves d'acceptació de les històries d'XP i nivells, escrites a partir dels criteris de `docs/us/US-23.md` i `docs/us/US-24.md` i del contracte de l'[apartat 20 de `docs/api.md`](api.md#20-xp-nivells-i-historial-us-23-i-us-24). Tasca: T23.1 (issue #303).

## Índex

1. [Com fer servir aquest document](#com-fer-servir-aquest-document)
2. [Dades de partida](#dades-de-partida)
3. [US-23 · Guanyar XP per hàbits saludables](#us-23--guanyar-xp-per-hàbits-saludables)
4. [US-24 · Nivells, perfil i historial d'XP](#us-24--nivells-perfil-i-historial-dxp)
5. [Criteris d'acceptació i proves](#criteris-dacceptació-i-proves)

---

## Com fer servir aquest document

Cada història té dues taules, com a [`proves-estalvi.md`](proves-estalvi.md#com-fer-servir-aquest-document):

- **API:** proves del backend. Cada fila es converteix en un test de pytest a la tasca indicada. Els esperats surten del seed.
- **Pantalla:** proves del frontend. Es comproven a mà amb l'app arrencada i, quan es pugui, amb un test de Vitest del ViewModel.

L'usuari de cada petició és el de la sessió (`Authorization: Bearer`, [`api.md` §8.2](api.md#82-sessió)). «Usuari 1» és `demo@evolt.test` i «usuari 2», `buit@evolt.test`, totes dues amb la contrasenya `Evolt2026` (P13).

## Dades de partida

- Seed acabat de carregar (`POST /api/dev/reset` o un client nou de pytest).
- **Usuari 1:** compte principal amb **3.795,21 €** (`379521`) i les tres guardioles de [`proves-estalvi.md`](proves-estalvi.md#dades-de-partida): Vacances (`pot-01`, `15000` de `100000`), Emergències (`pot-02`, `10000`, sense objectiu) i Regal d'aniversari (`pot-03`, `5000` de `8000`).
  - **120 XP**, nivell 2, i 8 entrades a l'historial d'XP ([`api.md` 20.13](api.md#2013-model-intern), P146): `xp-01`, «Primera guardiola», +50, fa 30 dies a les 10:00, i de `xp-02` a `xp-08`, set aportacions de +10 a les tres guardioles, d'una en una entre fa 28 i fa 10 dies. Totes són de fa més de 7 dies: no compten per al màxim diari de T0, i una retirada a T0 no en resta cap.
- **Usuari 2:** saldo `0`, cap guardiola, 0 XP, nivell 1 i l'historial d'XP buit.
- Rellotge fixat a **T0 = `2026-11-03T10:00:00+01:00`**, un dimarts. Amb aquesta data, la de `xp-01` és `2026-10-04T10:00:00+02:00` i la de `xp-08`, `2026-10-24T18:30:00+02:00`.
- Les entrades d'XP noves comencen a `xp-09`, de qualsevol usuari, i les guardioles noves, a `pot-04`.

---

## US-23 · Guanyar XP per hàbits saludables

### API (T23.2)

Fins que no es faci la **T24.1**, la clau `xp` de les respostes d'aquestes accions és només `{ changes, total }`: `level` i `levelUp` els afegeix la T24.1 (files NV-*), com diu [`api.md` §20.3](api.md#203-xp-a-les-respostes-de-les-accions).

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **XP-01** | Seed, T0 | Aportar `3000` a `pot-01` | `201`. A més de la resposta d'A-01, `xp: { changes: [{ id: "xp-09", amount: 10, type: "gain", reason: "contribution", concept: "Aportació a Vacances", date: "2026-11-03T10:00:00+01:00" }], total: 130 }`. |
| **XP-02** | Seed, T0 | Usuari 2: `POST /api/pots` amb `{ "name": "Viatge a Roma", "target": 60000 }` | `201` `{ pot: { id: "pot-04", name: "Viatge a Roma", balance: 0, target: 60000, color: "purple", percentage: 0, goalStatus: "in_progress" }, xp: { changes: [{ id: "xp-09", amount: 50, type: "gain", reason: "first_pot", concept: "Primera guardiola", date: "2026-11-03T10:00:00+01:00" }], total: 50 } }`. |
| **XP-03** | XP-02 fet | Usuari 2: crear la guardiola «Cotxe» | `201` amb `xp: { changes: [], total: 50 }`: només la primera dona XP. |
| **XP-04** | Seed | Usuari 1: crear la guardiola «Viatge» | `201` amb `xp.changes` buit i `total` `120`: els usuaris del seed que ja tenen guardioles no reben els +50. |
| **XP-05** | Seed, T0 | Quatre aportacions de `100` a `pot-01` | Les tres primeres donen +10 cadascuna (`total` `130`, `140` i `150`; entrades `xp-09` a `xp-11`). La quarta respon `201` amb el moviment i els saldos de sempre, però amb `xp: { changes: [], total: 150 }`. |
| **XP-06** | Seed | Tres aportacions de `100` a `pot-01` a `2026-11-03T23:30:00+01:00` i una quarta a `2026-11-04T00:30:00+01:00`, que en UTC encara és el 3/11 | La quarta dona +10 (`total` `160`): el dia es compta en hora de Madrid. |
| **XP-07** | Seed, T0 | Aportar `3000` a `pot-03` | `201` amb la resposta de l'exemple 1 de [`api.md` 20.3](api.md#203-xp-a-les-respostes-de-les-accions), llevat de `level` i `levelUp` (pendent de la T24.1): `changes` amb `xp-09` («Aportació a Regal d'aniversari», +10) i després `xp-10` («Objectiu assolit · Regal d'aniversari», +100), i `total` `230`. |
| **XP-08** | XP-07 fet | Retirar `1000` de `pot-03` (queda a `7000`) i després aportar-hi `1000` (torna a `8000`) | La retirada: `changes` amb `xp-11` (`loss`, `10`, `withdrawal`, «Retirada de Regal d'aniversari») i `total` `220`. L'aportació: `changes` amb `xp-12` (+10, `contribution`) i res més, i `total` `230`: l'objectiu només dona XP una vegada per guardiola. |
| **XP-09** | Seed, T0 | Tres aportacions de `100` a `pot-01` (`total` `150`) i després aportar `3000` a `pot-03` | L'última: `changes` només amb l'objectiu assolit (`xp-12`, +100, `goal_achieved`) i `total` `250`. L'aportació ja no dona XP pel màxim diari, però l'objectiu sí (P139). |
| **XP-10** | Seed, T0 | Aportar `50000` a `pot-02` (sense objectiu) | Només +10 (`contribution`): una guardiola sense objectiu no dona mai els XP de l'objectiu. |
| **XP-11** | Seed, T0 | Aportar `5000` a `pot-03` (de `5000` a `10000`, per sobre de l'objectiu) i després `100` més | La primera dona +10 i +100. La segona, només +10: la guardiola ja era a l'objectiu. |
| **XP-12** | Seed. A T0, aportar `3000` a `pot-01` (+10, `total` `130`) | Rellotge a `2026-11-10T09:59:59+01:00` (6 dies, 23 h 59 min 59 s després): retirar `1000` de `pot-01` | `changes: [{ id: "xp-10", amount: 10, type: "loss", reason: "withdrawal", concept: "Retirada de Vacances", date: "2026-11-10T09:59:59+01:00" }]`, `total` `120`. |
| **XP-13** | Com XP-12 | Rellotge a `2026-11-10T10:00:00+01:00` (7 dies exactes): retirar `1000` de `pot-01` | `changes` buit i `total` `130`: amb 7 dies o més ja no es resta. |
| **XP-14** | Seed, T0 | Tres aportacions de `100` a `pot-01` (`total` `150`) i després quatre retirades de `100` | Les retirades resten −10, −10, −10 i res (`changes` buit a la quarta). `total` `120`. La quarta troba `xp-07`, l'aportació del seed a Vacances, que és de fa més de 7 dies. A l'historial, les tres aportacions i tres retirades: cada aportació s'ha restat una sola vegada. |
| **XP-15** | Seed, T0 | Quatre aportacions de `100` a `pot-01` (tres amb XP, `total` `150`) i després una retirada de `100` | La retirada resta −10 (`total` `140`): la quarta aportació no tenia XP, i es resta la tercera (P140). |
| **XP-16** | Seed, T0 | Aportar `3000` a `pot-01` i retirar `1000` de `pot-03` | La retirada té `changes` buit: l'aportació era a una altra guardiola, i la de `pot-03` del seed (`xp-08`) és de fa més de 7 dies. |
| **XP-17** | Test de la funció pura de la resta | Restar 10 XP d'un total de `5` | El total queda a `0` i l'entrada resta `5`: els XP mai baixen de 0. |
| **XP-18** | Seed, T0 | Recarregar `1000`, enviar `1000` a l'usuari 2, demanar-li `1000` i canviar divises (amb els cossos vàlids de [`proves-pagaments.md`](proves-pagaments.md) i [`proves-multidivisa.md`](proves-multidivisa.md)) | Cap resposta porta `xp`. `GET /api/xp` continua donant `total` `120` i l'historial té només les 8 entrades del seed. Quan hi siguin, pagar i rebutjar sol·licituds (US-39 i US-40) tampoc. |
| **XP-19** | Seed, T0 | Aportar `379522` a `pot-01` (`INSUFFICIENT_BALANCE`). Després, amb `monkeypatch`, fer fallar l'escriptura de l'historial de la guardiola i aportar `3000` | `422` i `500`. Totes dues vegades, `GET /api/xp` dona `120` i l'historial té només les 8 entrades del seed: si l'acció falla, els XP no canvien. |
| **XP-20** | Seed, T0 | Quatre aportacions de `100` a `pot-01` alhora | Les quatre responen `201`. Exactament tres donen XP: `total` `150` i 11 entrades a l'historial (les 8 del seed i 3 de noves). |
| **XP-21** | XP-01 fet | Tancar la sessió, tornar a entrar i fer `GET /api/xp` | `total` `130`: els XP són al servidor. Amb Firestore, també després de reiniciar el backend (`tests/test_firestore.py`). |
| **XP-22** | Seed, T0. Test amb `monkeypatch` dels XP d'una aportació a `models/xp_rules.py`, posats a `20` | Aportar `3000` a `pot-01` | L'entrada és de +20 i `total` `140`. Sense el `monkeypatch`, +10: els valors surten del fitxer de configuració. |
| **XP-23** | Quan la US-21 sigui a `develop`. Seed: a `2026-11-25T10:00:00+01:00`, programar `pot-01` amb `1000` cada mes el dia 1. Rellotge a `2026-12-01T09:00:00+01:00` | `GET /api/home`; després, tres aportacions de `100` a `pot-01` | L'aportació automàtica dona +10: la primera entrada de l'historial és `{ amount: 10, type: "gain", reason: "contribution", concept: "Aportació automàtica a Vacances", date: "2026-12-01T00:00:00+01:00" }` i el `pendingXp` de `GET /api/home` té `changes` buit: les aportacions automàtiques no s'avisen (P141). De les tres aportacions manuals, només dues donen XP: l'automàtica compta per al màxim d'aquell dia. |
| **XP-24** | XP-07 fet | `POST /api/dev/reset` i `GET /api/xp` | `total` `120` i `level` `2`. L'historial torna a tenir només les 8 entrades del seed, i tornar a fer XP-07 torna a donar els +100. |
| **XP-25** | Seed | `GET /api/xp` i `GET /api/xp/history` sense sessió | `401` totes dues. |

### Pantalla (T23.3)

| Id | Què fas | Què has de veure |
|---|---|---|
| **XPP-01** | Entra com a usuari 2 i crea la guardiola «Viatge a Roma» amb objectiu 600,00 €. | A «Guardioles», on torna la pantalla en crear-la (US-17), a dalt, l'avís lila «+50 XP · Primera guardiola» (mockup `US-23-primera-guardiola`, que el mostra al detall; decisió del PO a #398). Se'n va sol al cap de 3 s. |
| **XPP-02** | Com a usuari 1, aporta 20,00 € a Vacances. | En tornar al detall, el tic verd de la US-18 i l'avís lila «+10 XP · Aportació a Vacances» (mockup `US-23-avis-xp`). Si el toques, se'n va abans dels 3 s. |
| **XPP-03** | Aporta 30,00 € a «Regal d'aniversari» (50,00 € de 80,00 €). | Primer «+10 XP · Aportació a Regal d'aniversari» i després «+100 XP · Objectiu assolit» (mockup `US-23-objectiu-assolit`). No surt la celebració: amb 230 XP continues al nivell 2. |
| **XPP-04** | El mateix dia, fes tres aportacions més i després una quarta. | Un avís per cadascuna de les tres primeres que encara donin XP. La quarta es fa (tic verd i saldos nous), però no surt cap avís. |
| **XPP-05** | Aporta 20,00 € a Vacances i, tot seguit, retira'n 10,00 €. | L'avís vermell «−10 XP · Retirada de Vacances» (mockup `US-23-retirada`). |
| **XPP-06** | Recarrega diners, envia diners i demana diners. | Cap avís d'XP. |
| **XPP-07** | Test de Vitest de l'avís, amb respostes de prova | Amb `changes` buit, cap avís. Amb dos canvis, dos avisos en el mateix ordre. Amb `type: "loss"`, en vermell i amb «−». El número surt de l'`amount`: amb `20` diu «+20 XP». Amb `goal_achieved`, «Objectiu assolit», sense el nom. |
| **XPP-08** | Després de XPP-02, tanca la sessió i entra des d'un altre navegador. | «Perfil» mostra els mateixos XP que abans de sortir. |
| **XPP-09** | Deixa un pressupost sense superar i obre l'app el mes següent (PRP-11 de [`proves-moviments.md`](proves-moviments.md)). Després, ves a «Moviments» i torna a Inici. | A Inici, a dalt, l'avís lila «+50 XP · Pressupostos complerts a <mes>» (mockup `US-35-superat`), que se'n va sol al cap de 3 s. En tornar a Inici no surt més. Com que demana canviar de mes, la regla es prova a NV-18 a NV-20. |

---

## US-24 · Nivells, perfil i historial d'XP

### API (T24.1)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **NV-01** | Seed | `GET /api/xp` (usuari 1) | `200` `{ total: 120, level: 2, nextLevel: 3, nextLevelXp: 250, remainingXp: 130, percentage: 13 }`. |
| **NV-02** | Seed | `GET /api/xp` (usuari 2), i el mateix amb un usuari acabat de registrar i verificar | `200` `{ total: 0, level: 1, nextLevel: 2, nextLevelXp: 100, remainingXp: 100, percentage: 0 }` tots dos. |
| **NV-03** | Seed | `GET /api/home` (usuari 1) | Exactament les claus `balance`, `totalSaved`, `lastMovements`, `xp` i `pendingXp`. `xp` és igual que la resposta de NV-01, i `pendingXp` és `{ changes: [], total: 120, level: 2, levelUp: false }`. |
| **NV-04** | XP-09 fet | `GET /api/xp` | `{ total: 250, level: 3, nextLevel: 4, nextLevelXp: 450, remainingXp: 200, percentage: 0 }`. Amb la T24.1, la resposta de XP-09 passarà a portar `level: 3` i `levelUp: true`. |
| **NV-05** | Test de la funció pura dels nivells | Nivell desat `1` i `total` `260`. També per l'API, amb `monkeypatch` dels XP de l'objectiu a `400`: aportar `3000` a `pot-03` a T0 (120 + 10 + 400) | Nivell `3` i `levelUp: true`: si se'n pugen dos de cop, el nivell és el final. Per l'API, del nivell 2 al 4: `xp.level` `4`, `total` `530` i `levelUp: true`. |
| **NV-06** | XP-09 fet (`total` `250`, nivell 3) | Retirar `100` de `pot-01` (resta −10) i `GET /api/xp` | `{ total: 240, level: 3, nextLevel: 4, nextLevelXp: 450, remainingXp: 210, percentage: 0 }`: amb 240 XP tocaria el nivell 2, però perdre XP no baixa el nivell, i la barra queda a `0`. |
| **NV-07** | Test de la funció pura dels nivells | Nivell desat `4` i `total` `700`, i després `720` | Tots dos: `level` `5`, `nextLevel`, `nextLevelXp` i `remainingXp` `null`, `percentage` `100` i `levelUp: true`. |
| **NV-08** | Test de la funció pura del nivell que toca pels XP | `0`, `99`, `100`, `249`, `250`, `449`, `450`, `699`, `700` i `1000` | `1`, `1`, `2`, `2`, `3`, `3`, `4`, `4`, `5` i `5`. |
| **NV-09** | Test de la funció pura del percentatge | `(level, total)`: `(2, 120)`, `(2, 180)`, `(2, 175)`, `(2, 101)`, `(2, 100)`, `(4, 699)`, `(3, 240)` i `(5, 720)` | `13` (13,3, el seed), `53`, `50`, `1` (0,67), `0`, `99` (99,6, sense arribar al nivell 5), `0` (per sota del mínim del nivell) i `100`. |
| **NV-10** | Seed, T0 | `GET /api/xp/history` (usuari 1) | `200` amb les 8 entrades de la taula del seed de [`api.md` 20.13](api.md#2013-model-intern), de `xp-08` a `xp-01`, amb les dates de la columna «A T0». La primera és `{ id: "xp-08", amount: 10, type: "gain", reason: "contribution", concept: "Aportació a Regal d'aniversari", date: "2026-10-24T18:30:00+02:00" }` i l'última, `{ id: "xp-01", amount: 50, type: "gain", reason: "first_pot", concept: "Primera guardiola", date: "2026-10-04T10:00:00+02:00" }`. |
| **NV-11** | Seed | `GET /api/xp/history` (usuari 2) | `200` `{ "items": [] }`. |
| **NV-12** | XP-07 i la retirada de XP-08 fets | `GET /api/xp/history` | Tres entrades noves a dalt, en aquest ordre: `xp-11` (`loss`, «Retirada de Regal d'aniversari»), `xp-10` («Objectiu assolit · Regal d'aniversari») i `xp-09` («Aportació a Regal d'aniversari»). Després, les 8 del seed, de `xp-08` a `xp-01`. `xp-10` i `xp-09` tenen la mateixa data, i va primer la creada més tard. |
| **NV-13** | XP-07 fet | Comparar els `changes` de la resposta de XP-07 amb les dues primeres entrades de l'historial | Són els mateixos objectes, amb els mateixos `id` i camps (en ordre invers). |
| **NV-14** | XP-02 i després XP-01 fets | `GET /api/xp/history` de cada usuari | Cada usuari veu només les seves entrades: l'usuari 2, la de XP-02 (`xp-09`); l'usuari 1, les 8 del seed i la de XP-01 (`xp-10`). |
| **NV-15** | Seed, backend amb `SIMULATE_ERROR_RATE=100` | `GET /api/xp` i `GET /api/xp/history` | `500 INTERNAL_ERROR` totes dues. |
| **NV-16** | XP-14 fet | Sumar les entrades de l'historial amb signe | `50 + 7 × 10 + 30 − 30 = 120`, el `total` de `GET /api/xp`. |
| **NV-17** | Test de Firestore (`tests/test_firestore.py`) | Llegir un usuari desat sense `level` amb `xp` `300`, i una guardiola desada sense `goal_xp_awarded` | L'usuari té el nivell `3`, el que toca pels seus XP. La guardiola, `goal_xp_awarded` a `False`. |
| **NV-18** | Quan la US-35 sigui a `develop`. A T0, `POST /api/budgets/food` amb `{ "amount": 3000 }` (PR-02 de [`proves-moviments.md`](proves-moviments.md)). Rellotge a `2026-12-01T09:00:00+01:00` | `GET /api/home` dues vegades | La primera porta `pendingXp: { changes: [{ id: "xp-09", amount: 50, type: "gain", reason: "budget_month", concept: "Pressupostos complerts a novembre", date: "2026-12-01T09:00:00+01:00" }], total: 170, level: 2, levelUp: false }`. La segona, `changes: []`. L'entrada continua a `GET /api/xp/history`. A la bústia no hi ha cap missatge nou (P141). |
| **NV-19** | Com NV-18 | `GET /api/movements` i després `GET /api/home` | `GET /api/movements` respon igual que sempre, però els XP ja s'han donat (`GET /api/xp`: `total: 170`). `GET /api/home` porta l'entrada `xp-09` a `pendingXp.changes`. |
| **NV-20** | Com NV-18, i a més, a T0, aportar `3000` a `pot-03` (230 XP, exemple 1 de [20.3](api.md#203-xp-a-les-respostes-de-les-accions)) | Al desembre, `GET /api/home` | `pendingXp.changes` amb l'entrada `budget_month` (`xp-11`), `total: 280`, `level: 3` i `levelUp: true`: la pantalla mostra l'avís i després la celebració. L'aportació no és una despesa, i Menjar no supera el pressupost. |

### Pantalla (T24.2)

| Id | Què fas | Què has de veure |
|---|---|---|
| **NVP-01** | A Inici, obre el menú ☰ i toca «Perfil». | El menú té «Perfil» (mockup `US-24-acces-menu`). S'obre «Perfil», amb la capçalera «← Inici» · «Perfil». |
| **NVP-02** | Com a usuari 1, amb el seed, obre «Perfil». | «Nivell» i «2» en gran en lila, «120 XP en total», la barra lila al 13 %, «120 / 250 XP», «Et falten 130 XP per al nivell 3» i, a baix, la fila «Historial d'XP ›» (mockup `US-24-perfil`). |
| **NVP-03** | Com a usuari 2, obre «Perfil». | «0 XP en total», la barra buida, «0 / 100 XP» i «Et falten 100 XP per al nivell 2». |
| **NVP-04** | Com a usuari 1, amb el seed, aporta tres vegades 1,00 € a Vacances i després 30,00 € a «Regal d'aniversari». | Després de l'avís «+100 XP · Objectiu assolit» (l'aportació ja no dona XP pel màxim diari), la celebració: estrella lila, «Has pujat al nivell 3!», «250 XP en total» i el botó lila «Continuar» (mockup `US-24-nivell-pujat`). «Continuar» torna al detall de «Regal d'aniversari». |
| **NVP-05** | Com a usuari 1, amb el seed, mira Inici i toca la fila del nivell. | Sota el saldo i «Total estalviat a guardioles», «Nivell 2» en lila i, a la dreta, «120 / 250 XP», amb una barra petita a sota (mockup `US-24-inici-nivell`). En tocar-la s'obre «Perfil». |
| **NVP-06** | Després de NVP-04, retira 1,00 € de Vacances i obre «Perfil». | Continua «Nivell 3», amb «240 XP en total», la barra buida, «240 / 450 XP» i «Et falten 210 XP per al nivell 4». |
| **NVP-07** | Després de NVP-06, obre «Historial d'XP». | De dalt a baix: «Retirada de Vacances» amb «−10 XP» en vermell; «Objectiu assolit · Regal d'aniversari» amb «+100 XP» i tres vegades «Aportació a Vacances» amb «+10 XP», en verd; i després les 8 entrades del seed, de «Aportació a Regal d'aniversari» fins a «Primera guardiola» amb «+50 XP», a baix de tot. Cada fila té la data, p. ex. «28 de nov. · 18:20» (mockup `US-24-historial-xp`). |
| **NVP-08** | Com a usuari 2, obre «Historial d'XP». | L'estrella i «Encara no has guanyat XP. Crea una guardiola per començar.» (mockup `US-24-historial-xp-buit`). |
| **NVP-09** | Amb el backend a `SIMULATE_ERROR_RATE=100`, obre «Perfil» i «Historial d'XP». | «S'ha produït un error inesperat. Torna-ho a provar més tard.» amb el botó «Reintentar». Sense la simulació, «Reintentar» carrega la pantalla. |
| **NVP-10** | Test de Vitest dels ViewModels de «Perfil» i d'Inici, amb un `XpStatus` de prova al nivell 5 (`total` `720`, `nextLevel: null`) | La barra plena i «Has arribat al nivell màxim». La fila mostra només «720 XP», sense «/ Y» ni «Et falten…» (decisió del PO, 29/11). |

---

## Criteris d'acceptació i proves

| Criteri d'acceptació | Proves |
|---|---|
| US-23 · Guanyo XP en crear la primera guardiola de la meva vida (+50, si ja en tenia alguna, no), aportar (+10, com a màxim 3 aportacions amb XP per dia) i assolir l'objectiu (+100, una sola vegada per guardiola) | XP-01, XP-02, XP-03, XP-04, XP-05, XP-07, XP-08, XP-10, XP-11, XPP-01, XPP-02 |
| US-23 · Els XP de cada acció i el màxim per dia són en un sol fitxer de configuració del backend | XP-22 |
| US-23 · Quan guanyo XP surt a dalt l'avís lila «+X XP · <motiu>» durant 3 s; se'n va sol o en tocar-lo | XP-01, XPP-01, XPP-02, XPP-07 |
| US-23 · Si una aportació fa assolir l'objectiu surten els dos avisos, primer el de l'aportació i després «+100 XP · Objectiu assolit» | XP-07, XPP-03, XPP-07 |
| US-23 · Un cop fetes 3 aportacions amb XP en un dia, les següents es fan però no donen XP ni avís. El dia es compta en hora de Madrid | XP-05, XP-06, XP-20, XPP-04 |
| US-23 · Enviar, demanar, pagar o rebutjar sol·licituds i canviar divises no donen XP | XP-18, XPP-06 |
| US-23 · Si retiro menys de 7 dies després d'una aportació amb XP, es resten els XP d'aquella aportació (una sola vegada) amb l'avís vermell «−10 XP · Retirada de <nom>». Els XP mai baixen de 0 | XP-08, XP-12, XP-13, XP-14, XP-15, XP-16, XP-17, XPP-05 |
| US-23 · Els XP es guarden al servidor | XP-21, XPP-08 |
| US-24 · Els nivells són al mateix fitxer de configuració: 1 (0 XP), 2 (100), 3 (250), 4 (450) i 5 (700). Un usuari nou comença al nivell 1 amb 0 XP | NV-02, NV-08, NVP-03 |
| US-24 · Al menú ☰ hi ha «Perfil» | NVP-01 |
| US-24 · «Perfil» mostra el nivell, els XP totals, la barra amb «X / Y XP» i «Et falten…», i la fila «Historial d'XP ›». Al nivell 5, la barra plena i «Has arribat al nivell màxim» | NV-01, NV-07, NV-09, NVP-02, NVP-10 |
| US-24 · En arribar al mínim del nivell següent pujo sol, i després de l'avís surt la celebració; si en pujo dos de cop, diu el nivell final | XP-09, NV-04, NV-05, NV-07, NVP-04 |
| US-24 · A Inici surt «Nivell X» i «X / Y XP» amb una barra petita; en tocar-la s'obre «Perfil» | NV-03, NVP-05 |
| US-24 · Si perdo XP el nivell no baixa, i la barra mostra els XP que falten des del total actual | NV-06, NVP-06 |
| US-24 · «Historial d'XP» mostra una fila per canvi (motiu, data i XP en verd o vermell), el més recent a dalt | NV-10, NV-12, NV-13, NVP-07 |
| US-24 · Sense cap canvi, l'historial diu «Encara no has guanyat XP. Crea una guardiola per començar.» | NV-11, NVP-08 |
| US-24 · Si no es pot carregar «Perfil» o l'historial, surt l'error amb «Reintentar» | NV-15, NVP-09 |

Proves que no surten d'un criteri, sinó del contracte: XP-09 (l'objectiu amb el màxim diari, P139), XP-13 (7 dies exactes), XP-15 (les aportacions sense XP se salten, P140), XP-19 (tot o res), XP-23 (aportacions automàtiques, P138 i P141), XP-24 (reinici de dades), XP-25 (sessió), NV-14 (dades d'altres usuaris), NV-16 (invariant de l'historial), NV-17 (documents de Firestore d'abans) i NV-18 a NV-20 i XPP-09 (l'avís dels pressupostos complerts a Inici, P141 i P144).
