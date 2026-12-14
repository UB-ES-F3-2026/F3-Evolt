# Proves d'acceptació · Estalvi (US-17 a US-21 i US-41)

Proves d'acceptació de les històries d'estalvi, escrites a partir dels criteris de [`docs/P1/trello-backlog.md`](P1/trello-backlog.md) i del contracte de l'[apartat 9 de `docs/api.md`](api.md#9-guardioles-us-17-i-us-18). Tasca: T17.1 (issue #71).

US-19 i US-20 (Sprint 2) segueixen l'[apartat 11 de `docs/api.md`](api.md#11-guardioles-retirar-i-progrés-us-19-i-us-20) i les històries de `docs/us/`. Tasca: T19.1 (issue #146).

US-21 i US-41 (Sprint 3) segueixen l'[apartat 19 de `docs/api.md`](api.md#19-aportació-automàtica-us-21-i-us-41) i les històries de `docs/us/`. Tasca: T21.1 (issue #296).

US-32 (Sprint 3) segueix l'[apartat 23 de `docs/api.md`](api.md#23-guardioles-compartides-us-32) i la història de `docs/us/`. Tasca: T32.1 (issue #333).

## Índex

1. [Com fer servir aquest document](#com-fer-servir-aquest-document)
2. [Dades de partida](#dades-de-partida)
3. [US-17 · Crear guardiola](#us-17--crear-guardiola)
4. [US-18 · Aportar diners a una guardiola](#us-18--aportar-diners-a-una-guardiola)
5. [US-19 · Retirar diners d'una guardiola](#us-19--retirar-diners-duna-guardiola)
6. [US-20 · Veure progrés i objectiu assolit](#us-20--veure-progrés-i-objectiu-assolit)
7. [US-21 · Programar una aportació automàtica](#us-21--programar-una-aportació-automàtica)
8. [US-41 · Pausar, editar i eliminar l'aportació automàtica](#us-41--pausar-editar-i-eliminar-laportació-automàtica)
9. [US-32 · Guardiola compartida](#us-32--guardiola-compartida)
10. [Criteris d'acceptació i proves](#criteris-dacceptació-i-proves)

---

## Com fer servir aquest document

Cada història té dues taules:

- **API:** proves del backend. Cada fila es converteix en un test de pytest a la tasca indicada. Els esperats es calculen a partir del seed, com als tests de l'Sprint 0.
- **Pantalla:** proves del frontend. Es comproven a mà amb l'app arrencada (com a [`docs/prueba-sprint0.md`](prueba-sprint0.md)) i, quan es pugui, amb un test de Vitest del ViewModel.

L'usuari de cada petició és el de la sessió (`Authorization: Bearer`, [`api.md` §8.2](api.md#82-sessió)). «Usuari 1» és `demo@evolt.test` i «usuari 2», `buit@evolt.test`, totes dues amb la contrasenya `Evolt2026` (P13). Per provar l'API a mà amb `X-User-Id`, com a l'Sprint 0, cal engegar el backend amb `ALLOW_X_USER_ID=true` ([`api.md` §8.2](api.md#transició-des-dx-user-id)).

## Dades de partida

- Seed acabat de carregar (`POST /api/dev/reset` o un client nou de pytest).
- **Usuari 1:**
  - Saldo del compte principal: **3.795,21 €** (`379521`), la suma dels seus 30 moviments.
  - Tres guardioles, que sumen **300,00 €** (`30000`):

    | `id` | Nom | Saldo | Objectiu | Color |
    |---|---|---|---|---|
    | `pot-01` | Vacances | 150,00 € (`15000`) | 1.000,00 € (`100000`) | `blue` |
    | `pot-02` | Emergències | 100,00 € (`10000`) | — (`null`) | `orange` |
    | `pot-03` | Regal d'aniversari | 50,00 € (`5000`) | 80,00 € (`8000`) | `pink` |

  - Cada guardiola té una sola entrada a l'historial: «Saldo inicial», pel seu saldo.
- **Usuari 2:** saldo 0,00 € i cap guardiola.
- Progrés de les guardioles de l'usuari 1 (US-20): Vacances 15 % i Regal d'aniversari 63 %, totes dues «En progrés»; Emergències no té objectiu.
- Rellotge fixat a **T0 = `2026-11-03T10:00:00+01:00`** a les proves que miren la data d'una aportació o d'una retirada.
- Els objectius i els colors de les guardioles del seed són una proposta del contracte (P32). Si a la revisió canvien, s'actualitzen aquí.
- Cap guardiola del seed té aportació automàtica. Les proves de la US-21 i la US-41 programen amb el rellotge a **T1 = `2026-11-25T10:00:00+01:00`**, un dimecres, i el mouen endavant per fer les aportacions ([`api.md` 19.6](api.md#196-quan-es-fan-les-aportacions)).

---

## US-17 · Crear guardiola

### API (T17.2)

Des de la US-23 (T23.2), `POST /api/pots` respon `{ pot, xp }` ([`api.md` 20.8](api.md#208-efecte-sobre-altres-rutes)): els esperats d'aquesta taula són els del `pot`, i els XP es proven a [`proves-gamificacio.md`](proves-gamificacio.md#us-23--guanyar-xp-per-hàbits-saludables).

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **P-01** | Seed | `GET /api/pots` (usuari 1) | `200` `{ items }` amb les 3 guardioles de les dades de partida, en aquest ordre: `pot-01`, `pot-02`, `pot-03`. |
| **P-02** | Seed | `GET /api/pots` (usuari 2) | `200` `{ "items": [] }`. |
| **P-03** | Seed | `POST /api/pots` amb `{ "name": "Viatge", "target": 30000 }` | `201` `{ id: "pot-04", name: "Viatge", balance: 0, target: 30000, color: "purple" }`: sense color, és el de per defecte. |
| **P-04** | P-03 fet | `GET /api/pots` | 4 guardioles. L'última és «Viatge», amb saldo `0`. |
| **P-05** | Seed | `POST /api/pots` amb `{ "name": "Fons" }` | `201` amb `target: null`: l'objectiu és opcional. |
| **P-06** | Seed | `POST /api/pots` amb `{ "name": "Viatge", "target": 30000, "color": "teal" }` | `201` amb `color: "teal"`. |
| **P-07** | Seed | `POST /api/pots` amb `{ "name": "" }` | `422 INVALID_POT_NAME`. `GET /api/pots` continua tornant 3 guardioles. |
| **P-08** | Seed | `POST /api/pots` amb `{ "name": "   " }` | `422 INVALID_POT_NAME`. |
| **P-09** | Seed | `POST /api/pots` amb `{ "name": "Viatge", "target": 0 }` | `422 INVALID_TARGET`. |
| **P-10** | Seed | `POST /api/pots` amb `{ "name": "Viatge", "target": -500 }` | `422 INVALID_TARGET`. |
| **P-11** | Seed | `POST /api/pots` amb `{ "name": "", "target": 0 }` | `422 INVALID_POT_NAME`: el nom es comprova abans que l'objectiu. |
| **P-12** | Seed | `POST /api/pots` amb `target` `"300"`, `300.5` o `300.0` | `422 VALIDATION_ERROR`. |
| **P-13** | Seed | `POST /api/pots` sense `name`, o amb `"name": 123` | `422 VALIDATION_ERROR`. |
| **P-14** | Seed | `POST /api/pots` amb `{ "name": "Viatge", "color": "red" }` | `422 VALIDATION_ERROR`: el color no és de la llista. |
| **P-15** | Seed | `POST /api/pots` amb `{ "name": "Viatge", "target": "300" }` i, després, una creació correcta | El primer, `422 VALIDATION_ERROR`; el segon, `201` amb `id: "pot-04"`: l'error no ha creat res ni ha gastat cap id. |
| **P-16** | Seed | `POST /api/pots` amb `{ "name": "  Viatge  " }` | `201` amb `name: "Viatge"`. |
| **P-17** | Seed | `POST /api/pots` amb `{ "name": "Primera" }` (usuari 2), i després `GET /api/pots` dels dos usuaris | `201`. L'usuari 2 té 1 guardiola; l'usuari 1 continua amb 3. |
| **P-18** | P-03 fet | `GET /api/home` (usuari 1) | `balance` `379521` i `totalSaved` `30000`, igual que abans: crear una guardiola no mou diners. |
| **P-19** | P-03 fet | Mirar la resposta de P-03 | Té exactament les claus `id`, `name`, `balance`, `target` i `color`. Des de la T20.1, també `percentage` i `goalStatus` (O-06). |

### Pantalla (T17.3 i T17.4)

| Id | Què fas | Què has de veure |
|---|---|---|
| **PP-01** | A «Inici», toca l'accés «Guardioles». | S'obre la pantalla «Guardioles». |
| **PP-02** | Amb l'usuari 2, obre «Guardioles». | El missatge gris «Encara no tens cap guardiola» i el botó lila «Crear guardiola». |
| **PP-03** | Amb l'usuari 1, obre «Guardioles». | La llista amb el nom i el saldo de cadascuna: Vacances 150,00 €, Emergències 100,00 € i Regal d'aniversari 50,00 €. |
| **PP-04** | Toca «Crear guardiola». | Un formulari amb les caselles «Nom» i «Objectiu (opcional)» i una fila de colors per triar. |
| **PP-05** | Deixa el nom buit, o escriu-hi només espais. | La casella «Nom» es posa vermella, surt el motiu en vermell a sota i el botó «Crear» queda desactivat. |
| **PP-06** | Escriu un nom i, a l'objectiu, `0`. Després, `-5`. | La casella «Objectiu (opcional)» es posa vermella, surt el motiu en vermell a sota i el botó «Crear» queda desactivat. |
| **PP-07** | Escriu «Viatge», objectiu `300`, tria un color i toca «Crear». | La guardiola «Viatge» surt a la llista amb saldo 0,00 €. |
| **PP-08** | Crea «Fons» sense objectiu. | Es crea i surt a la llista amb saldo 0,00 €. |
| **PP-09** | (T18.4) Amb el backend real, crea una guardiola i torna a «Inici». | El total estalviat no ha canviat: la guardiola nova té 0,00 €. |

---

## US-18 · Aportar diners a una guardiola

### API (T18.1)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **A-01** | Seed, T0 | `POST /api/pots/pot-01/contributions` amb `{ "amount": 3000 }` | `201` `{ balance: 376521, pot: { id: "pot-01", name: "Vacances", balance: 18000, … }, movement: { amount: 3000, concept: "Aportació a Vacances", date: "2026-11-03T10:00:00+01:00", type: "expense", icon: "savings" } }`. |
| **A-02** | A-01 fet | `GET /api/home` | `balance` `376521` i `totalSaved` `33000`. `balance + totalSaved` és `409521`, igual que abans de l'aportació. |
| **A-03** | A-01 fet | `GET /api/home` i `GET /api/movements` | El primer de `lastMovements` i el primer del llistat són el moviment d'A-01. |
| **A-04** | A-01 fet | `GET /api/pots/pot-01/movements` | `200` amb 2 entrades: primer l'aportació (`3000`, `"Aportació"`, `type: "income"`, data T0) i després «Saldo inicial» (`15000`). Sumen `18000`, el saldo de la guardiola. |
| **A-05** | Seed | `GET /api/pots/pot-02/movements` | Una sola entrada: «Saldo inicial», `10000`. |
| **A-06** | Seed | Aportar `379521` (tot el saldo) a `pot-01` | `201` amb `balance: 0`. La guardiola queda a `394521`. |
| **A-07** | Seed | Aportar `379522` (1 cèntim més que el saldo) a `pot-01` | `422 INSUFFICIENT_BALANCE`. No canvien el saldo del compte, el saldo de la guardiola, el nombre de moviments ni l'historial. |
| **A-08** | Seed | Aportar `0`, i després `-100` | `422 INVALID_AMOUNT` totes dues vegades. No canvia res. |
| **A-09** | Seed | Aportar `"30"`, `30.0`, o sense `amount` | `422 VALIDATION_ERROR`. |
| **A-10** | Seed | Aportar `3000` a `pot-99` | `404 POT_NOT_FOUND`. |
| **A-11** | Seed | Aportar `3000` a `pot-01` com a usuari 2 | `404 POT_NOT_FOUND`, amb **el mateix cos** que A-10. La guardiola de l'usuari 1 no canvia. |
| **A-12** | Seed | `GET /api/pots/pot-01/movements` com a usuari 2, i `GET /api/pots/pot-99/movements` | `404 POT_NOT_FOUND` tots dos. |
| **A-13** | Seed | Aportar `0` a `pot-99` | `404 POT_NOT_FOUND`: la guardiola es comprova abans que l'import. |
| **A-14** | L'usuari 2 ha creat una guardiola (saldo del compte `0`) | Aportar-hi `0`, i després `100` | Primer `422 INVALID_AMOUNT` (l'import es comprova abans que el saldo); després `422 INSUFFICIENT_BALANCE`. |
| **A-15** | P-03 fet («Viatge», objectiu `30000`) | Aportar-hi `30000` i, després, `1000` més | `201` totes dues vegades: es pot aportar a una guardiola que ja ha arribat a l'objectiu. Queda a `31000`. |
| **A-16** | Seed, backend amb `SIMULATE_ERROR_RATE=100` | Aportar `3000` a `pot-01` | `500 INTERNAL_ERROR`. Sense la simulació, `GET /api/home` i `GET /api/pots` mostren els saldos de partida. |
| **A-17** | Seed. Test amb `monkeypatch`: falla una escriptura que no és la primera (p. ex. la de l'historial) | Aportar `3000` a `pot-01` | `500 INTERNAL_ERROR`. No canvien el saldo del compte, el de la guardiola, els moviments ni l'historial: es desfà el que ja s'havia escrit. |
| **A-18** | Seed | Dues aportacions de `300000` a `pot-01` alhora | Una `201` i l'altra `422 INSUFFICIENT_BALANCE`. El saldo del compte queda a `79521`, mai negatiu. |
| **A-19** | A-01 fet | Sumar els moviments del compte de l'usuari 1 | La suma és `376521`: el saldo continua sent la suma dels seus moviments. |
| **A-20** | A-01 fet | Mirar l'XP de l'usuari 1 a les dades en memòria | Fins a l'Sprint 3 no canviava. Des de la US-23 puja 10 XP: proves XP-01 i XP-05 de [`proves-gamificacio.md`](proves-gamificacio.md#us-23--guanyar-xp-per-hàbits-saludables). |
| **A-21** | A-01 fet | Recarregar `50000` i `50000` el mateix dia | `201` totes dues: l'aportació no compta per al límit diari de recàrrega. |
| **A-22** | A-01 fet | `POST /api/dev/reset` i `GET /api/pots` | Les guardioles tornen al seed: Vacances té `15000` i una sola entrada a l'historial. |

### Pantalla (T18.2 i T18.4)

| Id | Què fas | Què has de veure |
|---|---|---|
| **AP-01** | A «Guardioles», obre «Vacances». | La pantalla de la guardiola, amb el saldo, l'historial i el botó lila «Aportar». |
| **AP-02** | Toca «Aportar». | S'obre «Aportar a Vacances». A dalt, el saldo principal disponible (3.795,21 €) i el nom i el saldo de la guardiola (Vacances, 150,00 €). |
| **AP-03** | Escriu `0`. Després, un import més gran que el saldo principal (p. ex. `4000`). | La casella es posa vermella, surt el motiu en vermell i el botó «Confirmar» queda desactivat. |
| **AP-04** | Escriu `30` i toca «Confirmar». | Surt un tic verd amb «Has aportat 30,00 € a Vacances». El saldo principal és 3.765,21 € i Vacances té 180,00 €. |
| **AP-05** | Mira l'historial de Vacances. | A dalt de tot, l'aportació en verd amb «+30,00 €» i el concepte «Aportació». |
| **AP-06** | (T18.4) Torna a «Inici». | Saldo 3.765,21 € i total estalviat 330,00 €. A «Últims moviments», el primer és «Aportació a Vacances», −30,00 € en vermell. |
| **AP-07** | Amb el backend a `SIMULATE_ERROR_RATE=100`, aporta `10`. | Surt el missatge d'error en vermell. Quan el backend torna a funcionar, cap dels dos saldos ha canviat. |
| **AP-08** | Aporta exactament tot el saldo principal. | Es fa l'aportació i el saldo principal queda a 0,00 €. |

---

## US-19 · Retirar diners d'una guardiola

### API (T19.2)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **RE-01** | Seed, T0 | `POST /api/pots/pot-01/withdrawals` amb `{ "amount": 3000 }` | `201` `{ balance: 382521, pot: { id: "pot-01", name: "Vacances", balance: 12000, percentage: 12, goalStatus: "in_progress", … }, movement: { amount: 3000, concept: "Retirada de Vacances", date: "2026-11-03T10:00:00+01:00", type: "income", icon: "savings", counterparty: null, status: "completed" } }`. |
| **RE-02** | RE-01 fet | `GET /api/home` | `balance` `382521` i `totalSaved` `27000`. `balance + totalSaved` és `409521`, igual que abans de la retirada. |
| **RE-03** | RE-01 fet | `GET /api/home`, `GET /api/movements` i `GET /api/movements?type=income` | El primer de `lastMovements` i el primer de tots dos llistats és el moviment de RE-01. |
| **RE-04** | RE-01 fet | `GET /api/pots/pot-01/movements` | `200` amb 2 entrades: primer la retirada (`3000`, `"Retirada"`, `type: "expense"`, data T0) i després «Saldo inicial» (`15000`, `income`). `15000 − 3000 = 12000`, el saldo de la guardiola. |
| **RE-05** | RE-01 fet | `GET /api/movements/<id del moviment de RE-01>` | `200` amb el detall: `concept` «Retirada de Vacances», `type: "income"`, `status: "completed"` i una `reference` nova. |
| **RE-06** | Seed | Retirar `15000` (tot el saldo) de `pot-01` | `201`. La guardiola queda a `0` (`percentage: 0`) i el compte a `394521`. |
| **RE-07** | Seed | Retirar `15001` (1 cèntim més que el saldo) de `pot-01` | `422 INSUFFICIENT_POT_BALANCE`. No canvien el saldo del compte, el saldo de la guardiola, el nombre de moviments ni l'historial. |
| **RE-08** | RE-06 fet (`pot-01` a `0`) | Retirar `100` de `pot-01` | `422 INSUFFICIENT_POT_BALANCE`. |
| **RE-09** | Seed | Retirar `0`, i després `-100` | `422 INVALID_AMOUNT` totes dues vegades. No canvia res. |
| **RE-10** | Seed | Retirar `"30"`, `30.0`, o sense `amount` | `422 VALIDATION_ERROR`. |
| **RE-11** | Seed | Retirar `3000` de `pot-99` | `404 POT_NOT_FOUND`. |
| **RE-12** | Seed | Retirar `3000` de `pot-01` com a usuari 2 | `404 POT_NOT_FOUND`, amb **el mateix cos** que RE-11. La guardiola de l'usuari 1 no canvia. |
| **RE-13** | Seed | Retirar `0` de `pot-99` | `404 POT_NOT_FOUND`: la guardiola es comprova abans que l'import. |
| **RE-14** | L'usuari 2 ha creat una guardiola (saldo `0`) | Retirar-ne `0`, i després `100` | Primer `422 INVALID_AMOUNT` (l'import es comprova abans que el saldo de la guardiola); després `422 INSUFFICIENT_POT_BALANCE`. |
| **RE-15** | Seed, backend amb `SIMULATE_ERROR_RATE=100` | Retirar `3000` de `pot-01` | `500 INTERNAL_ERROR`. Sense la simulació, `GET /api/home` i `GET /api/pots` mostren els saldos de partida. |
| **RE-16** | Seed. Test amb `monkeypatch`: falla una escriptura que no és la primera (p. ex. la de l'historial) | Retirar `3000` de `pot-01` | `500 INTERNAL_ERROR`. No canvien el saldo del compte, el de la guardiola, els moviments ni l'historial: es desfà el que ja s'havia escrit. |
| **RE-17** | Seed | Dues retirades de `10000` de `pot-01` alhora. A part, des del seed: una retirada de `15000` i una aportació de `3000` a `pot-01` alhora | Les dues retirades: una `201` i l'altra `422 INSUFFICIENT_POT_BALANCE`; la guardiola queda a `5000`, mai negativa. La retirada i l'aportació: totes dues `201`, en qualsevol ordre; la guardiola queda a `3000` i el compte a `391521`, perquè cap de les dues es perd (fan servir el mateix pany, [api.md 11.6](api.md#116-model-intern)). |
| **RE-18** | RE-01 fet | Sumar els moviments del compte de l'usuari 1 | La suma és `382521`: el saldo continua sent la suma dels seus moviments. |
| **RE-19** | RE-01 fet | Recarregar `50000` i `50000` el mateix dia | `201` totes dues: la retirada no compta per al límit diari de recàrrega. |
| **RE-20** | RE-01 fet | Mirar l'XP de l'usuari 1 a les dades en memòria | Fins a l'Sprint 3 no canviava. Des de la US-23 no canvia si la guardiola no té cap aportació amb XP dels últims 7 dies, com aquí: proves XP-12 a XP-16 de [`proves-gamificacio.md`](proves-gamificacio.md#us-23--guanyar-xp-per-hàbits-saludables). |
| **RE-21** | RE-01 fet | `POST /api/dev/reset` i `GET /api/pots` | Les guardioles tornen al seed: Vacances té `15000` i una sola entrada a l'historial. |

### Pantalla (T19.3)

| Id | Què fas | Què has de veure |
|---|---|---|
| **REP-01** | A «Guardioles», obre «Vacances». | El detall de la guardiola, amb el botó «Retirar» al costat d'«Aportar». |
| **REP-02** | Toca «Retirar». | S'obre «Retirar de Vacances». A dalt, «Saldo de la guardiola» 150,00 €; a sota, la casella «Import», el botó «Confirmar» i «Cancel·lar». |
| **REP-03** | Deixa l'import buit. Després escriu `0`. | Buit: cap missatge i «Confirmar» desactivat. Amb `0`: la casella es posa vermella, surt «L'import ha de ser més gran que 0.» en vermell i «Confirmar» queda desactivat. |
| **REP-04** | Escriu `200`. | La casella es posa vermella, surt «La guardiola no té prou saldo per aquesta retirada.» en vermell a sota i «Confirmar» queda desactivat. |
| **REP-05** | Escriu `30` i toca «Confirmar». | Surt un tic verd amb «Has retirat 30,00 € de Vacances» i «Saldo disponible: 3.825,21 € · Vacances: 120,00 €». 1,5 s després torna sol al detall, amb 120,00 €. |
| **REP-06** | Mira l'historial de Vacances. | A dalt de tot, la retirada en vermell amb «−30,00 €» i el concepte «Retirada». |
| **REP-07** | Torna a «Inici». | Saldo 3.825,21 € i total estalviat 270,00 €. A «Últims moviments», el primer és «Retirada de Vacances», +30,00 € en verd. |
| **REP-08** | Amb el backend a `SIMULATE_ERROR_RATE=100`, retira `10`. | Surt «S'ha produït un error inesperat. Torna-ho a provar més tard.» en vermell sota el botó i l'import es queda escrit. Quan el backend torna a funcionar, cap dels dos saldos ha canviat. |
| **REP-09** | Amb el backend aturat, retira `10`. | Surt «No hi ha connexió amb el servidor. Torna-ho a provar.» en vermell sota el botó i l'import es queda escrit. |
| **REP-10** | Retira exactament tot el saldo de Vacances (`150`). | Es fa la retirada i Vacances queda a 0,00 €. |
| **REP-11** | Amb Vacances a 0,00 € (REP-10), obre el detall i prova de tocar «Retirar», amb el ratolí i amb el tabulador. | «Retirar» surt desactivat, amb el fons gris; no fa res i el tabulador se'l salta. «Aportar» continua actiu. |
| **REP-12** | A «Retirar de Vacances», escriu `30` i toca «Cancel·lar». Torna-ho a fer i, aquest cop, toca «Tornar a la guardiola». | No es retira res. Surt «Retirada cancel·lada» (`/pots/pot-01/withdraw/cancelled`) amb «No s'ha retirat res i cap dels dos saldos canvia.» i, a sota, «Saldo disponible: 3.795,21 € · Vacances: 150,00 €», sense l'import escrit ni tic verd. 1,5 s després torna sola al detall de Vacances, amb 150,00 €. Amb «Tornar a la guardiola» hi torna abans. |

---

## US-20 · Veure progrés i objectiu assolit

### API (T20.1)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **O-01** | Seed | `GET /api/pots` (usuari 1) | Vacances: `percentage: 15`, `goalStatus: "in_progress"`. Emergències: `percentage: null`, `goalStatus: null`. Regal d'aniversari: `percentage: 63` (62,5 arrodonit cap amunt), `goalStatus: "in_progress"`. |
| **O-02** | Seed | Aportar `3000` a `pot-03` | El `pot` de la resposta té `balance: 8000`, `percentage: 100` i `goalStatus: "achieved"`. |
| **O-03** | O-02 fet | Aportar `2000` més a `pot-03` | `balance: 10000`, `percentage: 125` (el valor real, per sobre de 100) i `goalStatus: "achieved"`. |
| **O-04** | O-03 fet | Retirar `3000` de `pot-03` | `balance: 7000`, `percentage: 88` (87,5) i `goalStatus: "in_progress"`: la retirada torna la guardiola a «En progrés». |
| **O-05** | Seed | `POST /api/pots` amb `{ "name": "Viatge", "target": 30000 }` i amb `{ "name": "Fons" }` | Viatge: `percentage: 0` i `goalStatus: "in_progress"`. Fons, sense objectiu: `percentage: null` i `goalStatus: null`. |
| **O-06** | Seed | Mirar el `pot` de `GET /api/pots`, de `POST /api/pots`, de l'aportació i de la retirada | A totes quatre, exactament les claus `id`, `name`, `balance`, `target`, `color`, `percentage` i `goalStatus`. |
| **O-07** | Test de la funció pura del progrés | `(balance, target)`: `(5000, 8000)`, `(4990, 8000)`, `(1, 8)`, `(10, 2000)`, `(3, 2000)`, `(7999, 8000)`, `(0, 30000)` | `percentage`: `63`, `62`, `13`, `1`, `0`, `99` i `0`. `goalStatus`: `"in_progress"` a tots. `(7999, 8000)` dona `99` i no `100`: sense arribar a l'objectiu, el màxim és `99`. Amb `(8000, 8000)`, `100` i `"achieved"`. |
| **O-08** | O-02 fet | `GET /api/pots` | Regal d'aniversari surt amb `percentage: 100` i `goalStatus: "achieved"`: el progrés es calcula a cada lectura, no només a la resposta de l'aportació. |
| **O-09** | Seed | Aportar `2999` a `pot-03`, i després `1` més | Primer `balance: 7999`, `percentage: 99` i `goalStatus: "in_progress"` (99,99 %, sense arribar a l'objectiu). Després `balance: 8000`, `percentage: 100` i `goalStatus: "achieved"`. |

### Pantalla (T20.2)

| Id | Què fas | Què has de veure |
|---|---|---|
| **OP-01** | A «Guardioles», obre «Vacances». | Entre «Objectiu:» i «Aportar»: «150,00 € de 1.000,00 €», una barra lila plena un 15 % aproximadament, «15 %» escrit i l'etiqueta grisa «En progrés». |
| **OP-02** | Obre «Emergències». | Ni barra, ni percentatge, ni línia «Objectiu:»: només el saldo. |
| **OP-03** | Obre «Regal d'aniversari». | «50,00 € de 80,00 €», «63 %» i «En progrés». |
| **OP-04** | Aporta 30,00 € a Regal d'aniversari i torna al detall. | Sense recarregar a mà: la barra plena i verda, «100 %» i l'etiqueta verda «Objectiu assolit». |
| **OP-05** | Aporta-hi 20,00 € més. | «125 %», la barra plena però sense sortir de la pista, i «Objectiu assolit». |
| **OP-06** | Retira 30,00 € de Regal d'aniversari. | En tornar al detall: «88 %», la barra lila i «En progrés». |
| **OP-07** | Torna a «Guardioles». | Vacances i Regal d'aniversari tenen una barra petita i el percentatge sota el nom. Emergències només té el saldo. |
| **OP-08** | Inspecciona la barra (o fes servir el lector de pantalla). | La barra té `role="progressbar"` amb el valor, i el percentatge i l'etiqueta són text visible: el color no és l'únic senyal. |
| **OP-09** | Amb el seed, aporta 29,99 € a Regal d'aniversari. Després, 0,01 € més. | Primer «79,99 € de 80,00 €», «99 %», la barra lila i «En progrés», mai «100 %» amb «En progrés». Després «100 %», la barra verda i «Objectiu assolit». |

---

## US-21 · Programar una aportació automàtica

### API (T21.2)

Rellotge a T1 per programar; les files que fan aportacions el mouen endavant, com diu la columna «Situació inicial».

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **AU-01** | Seed, T1 | `GET /api/pots/pot-01/auto-contribution` | `200` `{ autoContribution: null }`. |
| **AU-02** | Seed, T1 | `POST /api/pots/pot-01/auto-contribution` amb `{ "amount": 2500, "frequency": "monthly", "day": 1 }` | `201` `{ potId: "pot-01", amount: 2500, frequency: "monthly", day: 1, status: "active", pausedReason: null, nextDate: "2026-12-01T00:00:00+01:00" }`. `GET /api/home` i `GET /api/pots` donen els mateixos saldos que abans: programar no mou diners. |
| **AU-03** | AU-02 fet | `GET /api/pots/pot-01/auto-contribution` | `200` amb el mateix objecte que AU-02. |
| **AU-04** | Seed, T1 | Programar cada fila de la taula del primer dia ([`api.md` 19.3](api.md#193-post-apipotspotidauto-contribution)), cadascuna en una guardiola nova de l'usuari 1 | Mensual el dia 25 → `2026-12-25T00:00:00+01:00`; el 26 → `2026-11-26T00:00:00+01:00`; l'1 → `2026-12-01T00:00:00+01:00`. Setmanal el dimecres (`3`) → `2026-12-02T00:00:00+01:00`; el dijous (`4`) → `2026-11-26T00:00:00+01:00`. Mai avui. |
| **AU-05** | Seed, T1 | Programar `pot-01` amb `1000000` (10.000,00 €, més que el saldo del compte) | `201`: en programar no es comprova el saldo. |
| **AU-06** | Seed | Programar `pot-01` amb `amount` `0`, i després `-100` | `422 INVALID_AMOUNT` totes dues vegades. `GET` continua donant `null`. |
| **AU-07** | Seed | Programar amb `amount` `"2500"`, `25.0` o sense; amb `frequency` `"daily"` o sense; amb `day` `"1"` o sense | `422 VALIDATION_ERROR` a tots. |
| **AU-08** | Seed | Programar `monthly` amb `day` `0`, `29` i `31`, i `weekly` amb `day` `0` i `8` | `422 VALIDATION_ERROR` a tots. Amb `monthly` i `28`, i amb `weekly` i `7`, cadascun en una guardiola nova, `201`. |
| **AU-09** | Seed | Programar a `pot-99`. Com a usuari 2, programar i consultar la de `pot-01` | `404 POT_NOT_FOUND` a tots, amb el mateix cos. |
| **AU-10** | Seed | Programar a `pot-99` amb `amount` `0` | `404 POT_NOT_FOUND`: la guardiola es comprova abans que l'import. |
| **AU-11** | AU-02 fet | Programar-ne una altra a `pot-01` | `409 AUTO_CONTRIBUTION_EXISTS`. `GET` dona la d'AU-02 sense cap canvi. |
| **AU-12** | AU-02 fet, rellotge a `2026-11-30T23:59:59+01:00` | `GET /api/home` | No s'ha fet res: `balance` `379521`, i la `nextDate` continua sent l'1/12. |
| **AU-13** | AU-02 fet, rellotge a `2026-12-01T00:00:00+01:00` | `GET /api/home` | `balance` `377021` i `totalSaved` `32500`. El primer de `lastMovements` és `{ amount: 2500, concept: "Aportació automàtica a Vacances", date: "2026-12-01T00:00:00+01:00", type: "expense", icon: "savings", counterparty: null, status: "completed" }`. La `nextDate` passa a `2027-01-01T00:00:00+01:00`. |
| **AU-14** | AU-13 fet | `GET /api/pots/pot-01/movements` i `GET /api/pots` | La primera entrada de l'historial és `{ amount: 2500, concept: "Aportació automàtica", date: "2026-12-01T00:00:00+01:00", type: "income" }`. Vacances té `17500` i `percentage: 18` (17,5). |
| **AU-15** | AU-02 fet, rellotge a `2027-02-03T09:00:00+01:00` | `GET /api/pots` i, després, `GET /api/pots/pot-01/movements` | Es fan tres aportacions, de la més antiga a la més nova: la de l'1/12, la de l'1/1 i la de l'1/2, totes a les 00:00. Vacances té `22500`, el compte `372021` i la `nextDate` és `2027-03-01T00:00:00+01:00`. L'historial les té a dalt, la de l'1/2 la primera. |
| **AU-16** | AU-15 fet | Tornar a fer `GET /api/pots` al mateix moment | Cap aportació nova: les pendents ja s'han fet. |
| **AU-17** | L'usuari 2 (saldo `0`) crea la guardiola «Viatge» i, a T1, hi programa `1000` cada setmana el dijous (`4`). Rellotge a `2026-12-03T10:00:00+01:00` | `GET /api/home` i `GET /api/dev/outbox?to=buit@evolt.test` | Cap aportació: el saldo i Viatge continuen a `0`. A la bústia, dos missatges `auto_contribution_failed`, el del 26/11 i el del 3/12, amb el text «No s'ha pogut fer l'aportació automàtica a Viatge: saldo insuficient». La `nextDate` és `2026-12-10T00:00:00+01:00`. Un altre `GET /api/home` no n'envia cap més: no es tornen a intentar. |
| **AU-18** | Com AU-17, però l'usuari 2 ha recarregat `1500` a T1. Rellotge a `2026-12-03T10:00:00+01:00`; després, una recàrrega de `5000` i el rellotge a `2026-12-10T10:00:00+01:00` | `GET /api/home` a cada moment | El 3/12, la del 26/11 es fa (saldo `500`, Viatge `1000`) i la del 3/12 se salta, amb un avís. El 10/12, la del 10/12 es fa (saldo `4500`, Viatge `2000`) i la del 3/12 no es torna a intentar. |
| **AU-19** | Seed. A T1, programar `pot-03` (Regal d'aniversari, `5000` de `8000`) amb `1500` cada setmana el dijous. Rellotge a `2026-12-17T10:00:00+01:00` | `GET /api/pots` i `GET /api/dev/outbox?to=demo@evolt.test` | Es fan la del 26/11 (`6500`) i la del 3/12 (`8000`, `goalStatus: "achieved"`), i cap més. L'aportació automàtica queda `paused`, amb `pausedReason: "goal_achieved"` i `nextDate: null`, i les del 10/12 i el 17/12 no es fan. A la bústia, `auto_contribution_paused` amb «Regal d'aniversari ha arribat a l'objectiu: s'ha pausat l'aportació automàtica». |
| **AU-20** | Seed. A T1, programar `pot-03` amb `1000` cada mes el dia 1, i després aportar-hi a mà `3000` | L'aportació manual i `GET /api/pots/pot-03/auto-contribution` | L'aportació manual respon `201` com sempre (`pot.balance` `8000`). L'aportació automàtica queda `paused` amb `pausedReason: "goal_achieved"`, i arriba el mateix avís que a AU-19. |
| **AU-21** | Seed. A T1, programar `pot-02` (Emergències, sense objectiu) amb `1000` cada setmana el dijous. Rellotge a `2026-12-31T10:00:00+01:00` | `GET /api/pots` | Es fan les sis aportacions dels dijous del 26/11 al 31/12: Emergències té `16000` i el compte `373521`. L'aportació continua `active`: sense objectiu no es pausa mai. |
| **AU-22** | AU-13 fet | Sumar els moviments del compte de l'usuari 1, i mirar `balance + totalSaved` | La suma és `377021`, el saldo. `balance + totalSaved` continua sent `409521`. |
| **AU-23** | AU-13 fet | Recarregar `50000` i `50000` el mateix dia | `201` totes dues: l'aportació automàtica no compta per al límit diari de recàrrega. |
| **AU-24** | AU-02 fet, rellotge a `2026-12-01T00:00:00+01:00` | Dues peticions `GET /api/home` de l'usuari 1 alhora | Una sola aportació: Vacances té `17500` i hi ha un sol moviment «Aportació automàtica a Vacances». |
| **AU-25** | AU-02 fet, rellotge a `2026-12-01T00:00:00+01:00`. Test amb `monkeypatch`: falla l'escriptura de l'historial | `GET /api/home` i, després, un altre sense la fallada | Primer `500 INTERNAL_ERROR`, sense cap canvi: els saldos, els moviments, l'historial i la `nextDate` (encara l'1/12) són com abans. Després l'aportació es fa una sola vegada. |
| **AU-26** | AU-02 fet, rellotge a `2026-12-01T10:00:00+01:00` | Una petició de l'usuari 2 i, després, una de l'usuari 1 | La de l'usuari 2 no fa l'aportació de l'usuari 1; la de l'usuari 1, sí. |
| **AU-27** | Test de les funcions pures del calendari | El primer dia de cada fila de la taula de [`api.md` 19.3](api.md#193-post-apipotspotidauto-contribution). Avançar un període: mensual el dia 1 des de l'1/12/2026, i setmanal el diumenge (`7`) des de `2027-03-28T00:00:00+01:00` | Les dates de la taula; `2027-01-01T00:00:00+01:00`; i `2027-04-04T00:00:00+02:00`, amb el desplaçament de l'horari d'estiu. |
| **AU-28** | Seed, backend amb `SIMULATE_ERROR_RATE=100` | Programar a `pot-01` | `500 INTERNAL_ERROR`. Sense la simulació, `GET` dona `null`: no s'ha programat res. |
| **AU-29** | AU-02 fet | `POST /api/dev/reset` i `GET /api/pots/pot-01/auto-contribution` | `null`: el seed no té cap aportació automàtica. |

### Pantalla (T21.3)

| Id | Què fas | Què has de veure |
|---|---|---|
| **AUP-01** | A «Guardioles», obre «Vacances». | Sota «Aportar» i «Retirar», la targeta «Aportació automàtica ›» amb «Encara no n'has programat cap.». |
| **AUP-02** | Toca la targeta. | S'obre «Aportació automàtica» (capçalera «← Vacances») amb «Import», «Freqüència» («Cada setmana» o «Cada mes»), «Dia» i el botó lila «Programar», desactivat. |
| **AUP-03** | Tria «Cada mes» i obre «Dia». Després tria «Cada setmana». | Amb «Cada mes», els dies del 1 al 28 («Del 1 al 28.»): no hi ha el 29, el 30 ni el 31. Amb «Cada setmana», de dilluns a diumenge. |
| **AUP-04** | Deixa l'import buit, o no triïs cap dia. Després escriu `0`. Després, `25,555`. | Sense import o sense dia: «Programar» desactivat i cap missatge. Amb `0`: «L'import ha de ser més gran que 0.» en vermell i «Programar» desactivat. Amb `25,555`: com a «Aportar», l'import no admet més de 2 decimals. |
| **AUP-05** | Escriu `25`, tria «Cada mes» i el dia 1, i toca «Programar» (avui és el 25/11). | Surt «Aportació automàtica programada.» i torna al detall. La targeta diu «25,00 € cada mes», «El dia 1 · propera: 1 de des.» i «Activa». |
| **AUP-06** | A «Regal d'aniversari», programa-la «Cada mes» el dia 25 (avui és el 25/11). | La targeta diu «propera: 25 de des.»: avui no es fa. |
| **AUP-07** | Programa una aportació cada setmana el dia de la setmana de demà, i obre l'app l'endemà. Cal esperar un dia: el rellotge del backend no es pot moure a l'app. | Inici ja té el saldo amb l'aportació feta. A l'historial de la guardiola, «Aportació automàtica», amb la data de l'endemà a les 00:00 i l'import en verd amb «+». A «Moviments», «Aportació automàtica a <nom>». |
| **AUP-08** | Amb una aportació automàtica activa a «Regal d'aniversari» (50,00 € de 80,00 €), aporta-hi a mà 30,00 € i torna al detall. | La targeta mostra l'etiqueta «Pausada» amb «Objectiu assolit» a sota (mockup `US-21-objectiu-assolit`). |
| **AUP-09** | Amb el backend a `SIMULATE_ERROR_RATE=100`, programa una aportació. | «S'ha produït un error inesperat. Torna-ho a provar més tard.» en vermell sota el botó. No es programa res. |
| **AUP-10** | Amb el backend aturat, programa una aportació. | «No hi ha connexió amb el servidor. Torna-ho a provar.» en vermell sota el botó. No es programa res. |

---

## US-41 · Pausar, editar i eliminar l'aportació automàtica

### API (T41.1)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **GA-01** | AU-02 fet (activa, `nextDate` l'1/12) | `POST /api/pots/pot-01/auto-contribution/pause` | `200` amb `status: "paused"`, `pausedReason: "user"` i `nextDate: null`. |
| **GA-02** | GA-01 fet, rellotge a `2027-01-15T10:00:00+01:00` | `GET /api/home` | Cap aportació, ni la de l'1/12 ni la de l'1/1: `balance` `379521`. |
| **GA-03** | GA-02 fet (rellotge el 15/1) | `POST …/resume` | `200` amb `status: "active"`, `pausedReason: null` i `nextDate: "2027-02-01T00:00:00+01:00"`. L'historial de Vacances no té cap aportació de l'1/12 ni de l'1/1: els dies en pausa no es recuperen. |
| **GA-04** | AU-02 fet, rellotge a `2026-12-01T10:00:00+01:00` (l'aportació de l'1/12 ja toca) | `POST …/pause` | `200` pausada. Abans de pausar s'ha fet l'aportació de l'1/12: Vacances té `17500`. |
| **GA-05** | GA-01 fet | Tornar a fer `POST …/pause` | `200` amb el mateix objecte: no canvia res. |
| **GA-06** | AU-02 fet | `POST …/resume` | `200` amb el mateix objecte i la mateixa `nextDate` (l'1/12). |
| **GA-07** | AU-19 fet (pausada per objectiu; Regal d'aniversari a `8000`), rellotge el dijous 17/12. Després, rellotge a `2026-12-24T10:00:00+01:00` | `POST /api/pots/pot-03/auto-contribution/resume` i, el 24/12, `GET /api/pots` | `200` amb `nextDate` `2026-12-24T00:00:00+01:00`, el primer dijous a partir de demà. El 24/12 l'aportació es fa (Regal d'aniversari a `9500`) i continua `active`: la guardiola ja era a l'objectiu, no hi ha arribat des de sota. |
| **GA-08** | AU-02 fet | `POST …/edit` amb `{ "amount": 4000, "frequency": "monthly", "day": 1 }` | `200` amb `amount: 4000` i la `nextDate` calculada de nou, `2026-12-01T00:00:00+01:00`. Cap aportació ni cap canvi de saldo. |
| **GA-09** | AU-02 fet | Editar amb `{ "amount": 2500, "frequency": "weekly", "day": 4 }` | `200` amb `nextDate` `2026-11-26T00:00:00+01:00`: demà, dijous. |
| **GA-10** | GA-01 fet (pausada per l'usuari) | Editar amb `{ "amount": 4000, "frequency": "monthly", "day": 15 }` | `200` amb les dades noves, `status: "paused"`, `pausedReason: "user"` i `nextDate: null`: editar no la reprèn. |
| **GA-11** | AU-02 fet | Editar amb `amount` `0`; amb `monthly` i `day` `29`; amb `frequency` `"daily"` | `422 INVALID_AMOUNT`, `422 VALIDATION_ERROR` i `422 VALIDATION_ERROR`. L'aportació no canvia. |
| **GA-12** | AU-13 fet (una aportació automàtica feta l'1/12) | `POST …/delete` | `200` `{ "status": "ok" }`, i `GET` dona `null`. Es queden el moviment «Aportació automàtica a Vacances», l'entrada de l'historial i els saldos: el compte a `377021` i Vacances a `17500`. |
| **GA-13** | GA-12 fet, rellotge a `2027-01-15T10:00:00+01:00` | `GET /api/home` | Cap aportació nova. |
| **GA-14** | GA-12 fet | Programar-ne una de nova a `pot-01` | `201`: després d'eliminar-la, se'n pot tornar a programar una. |
| **GA-15** | Seed (cap aportació) | Pausar, reprendre, editar i eliminar la de `pot-01` | `404 AUTO_CONTRIBUTION_NOT_FOUND` a totes quatre. |
| **GA-16** | AU-02 fet | Les quatre rutes a `pot-99` i, com a usuari 2, a `pot-01` | `404 POT_NOT_FOUND`, amb el mateix cos. L'aportació de l'usuari 1 no canvia. |
| **GA-17** | AU-02 fet, backend amb `SIMULATE_ERROR_RATE=100` | Pausar, editar i eliminar | `500 INTERNAL_ERROR` a totes. Sense la simulació, l'aportació és com a AU-02. |

### Pantalla (T41.2)

| Id | Què fas | Què has de veure |
|---|---|---|
| **GAP-01** | Amb l'aportació d'AUP-05, obre «Vacances». | La targeta té «Pausar», «Editar» i «Eliminar», aquest en vermell (mockup `US-41-programada`). |
| **GAP-02** | Toca «Pausar». | L'etiqueta passa a «Pausada» i el botó, a «Reprendre». La targeta diu «El dia 1», sense «propera» (mockup `US-41-pausada`). |
| **GAP-03** | Toca «Reprendre». | L'etiqueta torna a «Activa», i surt «propera:» amb el primer dia 1 a partir de demà. |
| **GAP-04** | Toca «Editar». | S'obre el formulari de la US-21 amb 25,00 €, «Cada mes» i el dia 1, i el botó «Desar» (mockup `US-41-editar`). |
| **GAP-05** | Canvia l'import a `40` i toca «Desar». | Surt «Aportació automàtica actualitzada.» i, al detall, «40,00 € cada mes». |
| **GAP-06** | Toca «Eliminar». | El diàleg «Eliminar aportació automàtica», amb «Ja no es faran més aportacions de 40,00 € a Vacances. Les que ja s'han fet es queden.», «Cancel·lar» i «Eliminar» (mockup `US-41-eliminar-confirmacio`). |
| **GAP-07** | Toca «Cancel·lar». | Es tanca el diàleg i l'aportació continua igual. |
| **GAP-08** | Torna a tocar «Eliminar» i, al diàleg, «Eliminar». | La targeta torna a «Encara no n'has programat cap.». L'historial de la guardiola i «Moviments» no canvien. |
| **GAP-09** | Amb l'aportació pausada per objectiu d'AUP-08, toca «Reprendre». | L'etiqueta passa a «Activa», amb la data de la propera. |
| **GAP-10** | Amb el backend a `SIMULATE_ERROR_RATE=100`, toca «Pausar», «Desar» i «Eliminar». | «S'ha produït un error inesperat. Torna-ho a provar més tard.» en vermell sota el botó. L'aportació queda com estava. |
| **GAP-11** | Amb el backend aturat, toca «Pausar». | «No hi ha connexió amb el servidor. Torna-ho a provar.» en vermell sota el botó. L'aportació queda com estava. |

---

## US-32 · Guardiola compartida

Segueix l'[apartat 23 de `docs/api.md`](api.md#23-guardioles-compartides-us-32). Tasca: T32.1 (issue #333).

**Escenari Lisboa** (l'exemple de l'apartat 23 i de la història), des del seed i amb el rellotge a T0:

1. L'usuari 1 crea `pot-04` amb `{ "name": "Viatge a Lisboa", "target": 120000, "color": "teal", "shared": true, "inviteeIds": ["usr-05", "usr-03", "usr-08"] }`.
2. Izan (`usr-05`, `izan@evolt.test`) i Alicia (`usr-03`, `alicia@evolt.test`) accepten, en aquest ordre. Martí (`usr-08`, `marti@evolt.test`) no respon.
3. Izan recarrega `15000` i Alicia `10000` (comencen amb el compte a `0`).
4. L'usuari 1 aporta `20000` a `pot-04`, Izan `15000` i Alicia `10000`.

Els usuaris 3 a 8 entren amb la contrasenya del seed, com l'usuari 1.

### API (T32.2)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **GC-01** | Seed, T0 | Pas 1 de l'escenari | `201` amb el `Pot` de l'exemple de [23.3](api.md#233-crear-una-guardiola-compartida): `balance: 0`, `percentage: 0`, `shared: true`, `isCreator: true`, `myContribution: 0` i `members` amb l'usuari 1 (`member`, `isCreator` i `isMe`) i, en aquest ordre, Izan, Alicia i Martí (`pending`, `0`). |
| **GC-02** | GC-01 fet | `GET /api/dev/outbox?to=izan@evolt.test`, `?to=alicia@evolt.test` i `?to=marti@evolt.test` | A cadascú, un missatge `pot_invitation`: «Usuari demo et convida a la guardiola «Viatge a Lisboa».», per `email`, sense `code` ni `link`. |
| **GC-03** | GC-01 fet | `GET /api/pots` com a Izan | `{ items: [], invitations: [{ potId: "pot-04", name: "Viatge a Lisboa", target: 120000, color: "teal", from: { id: "usr-01", name: "Usuari demo", username: "demo" }, date: "2026-11-03T10:00:00+01:00" }] }`. |
| **GC-04** | GC-01 fet | `GET /api/pots` com a usuari 1 | 4 guardioles: les tres del seed, igual que abans, i `pot-04` l'última. `invitations: []`. |
| **GC-05** | GC-01 fet | `POST /api/pots/pot-04/accept` com a Izan | `200` `{ pot }` amb `isCreator: false`, `myContribution: 0` i Izan a `members` com a `member` i `isMe: true`, just després de l'usuari 1. El `GET /api/pots` d'Izan té `pot-04` a `items` i `invitations: []`. |
| **GC-06** | GC-05 fet | Izan torna a fer `accept`, i després `reject` | `404 INVITATION_NOT_FOUND` totes dues vegades. |
| **GC-07** | GC-01 fet | `POST /api/pots/pot-04/reject` com a Martí | `200` `{ "status": "ok" }`. A la bústia de `demo@evolt.test`, `pot_invitation_rejected`: «Martí no s'ha afegit a «Viatge a Lisboa».». Martí ja no surt a `members`, i el seu `GET /api/pots` té `invitations: []`. |
| **GC-08** | Seed | Com a usuari 2: `accept` de `pot-01`, de `pot-99` i d'`abc` | `404 INVITATION_NOT_FOUND`, amb el mateix cos les tres vegades. |
| **GC-09** | GC-01 fet | Com a Izan, encara pendent: aportar `100` a `pot-04`, retirar-ne `100`, `GET /api/pots/pot-04/movements` i `leave` | `404 POT_NOT_FOUND` a totes quatre, amb el mateix cos que una guardiola d'un altre usuari. |
| **GC-10** | Seed | Crear una compartida amb 5 convidats (`usr-02` a `usr-06`) | `422 TOO_MANY_MEMBERS`. No es crea res: `GET /api/pots` té les 3 guardioles de sempre i cap convidat rep cap missatge. |
| **GC-11** | Seed | Crear una compartida amb `inviteeIds` buit, sense `inviteeIds`, amb `["usr-05", "usr-05"]`, amb `["usr-01"]`, amb `["usr-99"]` i amb un usuari acabat de registrar i pendent de verificar | `422 INVALID_INVITEES` a totes sis. No es crea res. |
| **GC-12** | Seed | Crear amb `shared: "sí"`, amb `inviteeIds: "usr-05"`, amb `inviteeIds: [5]`, i amb `shared: false` i `inviteeIds: ["usr-05"]` | `422 VALIDATION_ERROR` a totes quatre. |
| **GC-13** | Seed | Crear una compartida amb el nom `"  "` i 5 convidats | `422 INVALID_POT_NAME`: el nom es comprova abans que els convidats. |
| **GC-14** | Seed | `POST /api/pots` amb `{ "name": "Viatge", "target": 30000, "color": "teal" }` | `201` amb `shared: false`, `isCreator: true`, `myContribution: null` i `members: null`. `GET /api/pots` porta `invitations: []`. |
| **GC-15** | Escenari Lisboa | `GET /api/pots` com a usuari 1 | `pot-04` amb `balance: 45000`, `percentage: 38`, `goalStatus: "in_progress"` i `myContribution: 20000`. `members`: usuari 1 (`20000`), Izan (`15000`), Alicia (`10000`) i Martí (`pending`, `0`). La suma dels `contributed` és `45000`. |
| **GC-16** | Escenari Lisboa | `GET /api/pots` com a Izan | `pot-04` amb `isCreator: false`, `myContribution: 15000` i `isMe: true` només a la fila d'Izan. |
| **GC-17** | Escenari Lisboa | `GET /api/home` com a usuari 1 | `balance: 359521` i `totalSaved: 50000` (`30000` de les seves guardioles i els seus `20000`). `balance + totalSaved` continua sent `409521`. |
| **GC-18** | Escenari Lisboa | L'usuari 1 retira `25000` de `pot-04` | `422 WITHDRAWAL_OVER_CONTRIBUTION` amb `details: { contributed: 20000 }`. No canvien els saldos, els moviments ni l'historial. |
| **GC-19** | Escenari Lisboa | L'usuari 1 retira `20000` de `pot-04` | `201`. El compte torna a `379521`; `pot-04` queda a `25000` (`percentage: 21`) i amb `myContribution: 0`. |
| **GC-20** | GC-19 fet | L'usuari 1 retira `100` de `pot-04` | `422 WITHDRAWAL_OVER_CONTRIBUTION` amb `details: { contributed: 0 }`. |
| **GC-21** | Escenari Lisboa | `POST /api/pots/pot-04/leave` com a Izan | `200` amb la resposta de [23.7](api.md#237-post-apipotspotidleave): `balance: 15000` i el moviment «Retirada de Viatge a Lisboa» (`15000`, `income`, `savings`). `pot-04` queda a `30000` (`percentage: 25`), Izan ja no surt a `members` i el seu `GET /api/pots` té `items: []`. L'historial de `pot-04` té una entrada «Retirada» de `15000` (`expense`). |
| **GC-22** | GC-21 fet | Com a Izan, aportar a `pot-04` i tornar a fer `leave` | `404 POT_NOT_FOUND` totes dues vegades. |
| **GC-23** | Escenari Lisboa | `leave` de `pot-04` i de `pot-01` com a usuari 1 | `422 CREATOR_CANNOT_LEAVE` totes dues vegades. No canvia res. |
| **GC-24** | GC-05 fet (Izan és membre i no hi ha aportat res) | `leave` com a Izan | `200` `{ balance: 0, movement: null, xp: { changes: [], total: 0, level: 1, levelUp: false } }`. Cap moviment ni cap entrada nova a l'historial; Izan ja no surt a `members`. |
| **GC-25** | Escenari Lisboa | `leave` com a Martí (pendent) | `404 POT_NOT_FOUND`. |
| **GC-26** | Escenari Lisboa | Izan recarrega `500` i aporta `500` més a `pot-04`; abans i després, `GET /api/home` de l'usuari 1 | L'usuari 1 té el mateix `balance` i el mateix `totalSaved` abans i després: l'aportació d'un altre membre no canvia els seus números. |
| **GC-27** | Escenari Lisboa | `GET /api/pots/pot-04/movements` com a Alicia | 3 entrades «Aportació», `income`: `10000`, `15000` i `20000`, de la més recent a la més antiga. Sumen `45000`, el `balance`. |
| **GC-28** | Escenari Lisboa. Test amb `monkeypatch`: falla una escriptura que no és la primera | `leave` com a Izan | `500 INTERNAL_ERROR`. Izan continua sent membre amb `15000`, `pot-04` té `45000` i el compte d'Izan, `0`. |
| **GC-29** | Seed. Test amb `monkeypatch`: falla la segona escriptura d'un convidat | Pas 1 de l'escenari | `500 INTERNAL_ERROR`. No hi ha `pot-04`, cap convidat no té cap invitació i la bústia no té cap missatge nou. |
| **GC-30** | Escenari Lisboa | Izan retira `15000` i fa `leave` alhora | S'apliquen un darrere l'altre: Izan recupera `15000` en total, mai `30000`, i `pot-04` queda a `30000`. |
| **GC-31** | GC-07 fet | `POST /api/dev/reset`, i `GET /api/pots` com a usuari 1 i com a Izan | L'usuari 1 té les 3 guardioles del seed; Izan, `{ items: [], invitations: [] }`. |
| **GC-32** | Escenari Lisboa | Alicia recarrega `50000` i `25000` i aporta `75000` a `pot-04` | `pot-04` arriba a `120000`. Alicia guanya +10 i +100 («Objectiu assolit»); l'usuari 1 i Izan no guanyen res. Una aportació posterior d'Izan, després de recarregar, dona +10, però cap objectiu més. |
| **GC-33** | Escenari Lisboa | Izan retira `1000` de `pot-04` | −10 XP a Izan, la seva aportació del pas 4. Els XP de l'usuari 1 i d'Alicia no canvien. |
| **GC-34** | Escenari Lisboa | `leave` com a Izan | La resposta porta `xp` amb un canvi `loss` de `10`, «Retirada de Viatge a Lisboa», `total: 0`, `level: 1` i `levelUp: false`. |
| **GC-35** | GC-01 fet | `POST /api/pots/pot-04/auto-contribution` com a usuari 1, i `GET` a la mateixa ruta | `422 AUTO_CONTRIBUTION_NOT_ALLOWED`; el `GET` respon `{ "autoContribution": null }`. Pausar, reprendre, editar i eliminar (usuaris 1 i 5, membres) donen `404 AUTO_CONTRIBUTION_NOT_FOUND`. |
| **GC-36** | Test de Firestore (`tests/test_firestore.py`) | Llegir una entrada de `pot_movements` sense `user_id` i una guardiola sense `shared` | L'entrada és de qui va crear la guardiola, i la guardiola té `shared: false`. |
| **GC-37** | Escenari Lisboa. Izan recarrega `1000`, hi aporta `1000` (+10) i retira `16000`, tot el que ha aportat (−10 de l'última aportació) | `leave` com a Izan | `200` `{ balance: 16000, movement: null, xp: { changes: [], total: 10, level: 1, levelUp: false } }`: amb `myContribution` a `0` no se li resta res més, tampoc l'aportació del pas 4 (P186, decisió del PO del 5/12). |
| **GC-38** | L'usuari 1 i Martí desactiven «Estalvi» (`POST /api/profile/notifications` amb `{ "savings": false }`) | GC-01, i després `POST /api/pots/pot-04/reject` com a Martí | Ni `pot_invitation` a la bústia de Martí ni `pot_invitation_rejected` a la de l'usuari 1. La invitació hi és fins que la rebutja, i el rebuig es fa igual (US-38, [`api.md` 22.7](api.md#227-quins-avisos-filtra-cada-preferència)). |

### Pantalla (T32.3)

| Id | Què fas | Què has de veure |
|---|---|---|
| **GCP-01** | A «Nova guardiola», activa «Compartida». | Surt «Convidar» amb la cerca «@usuari, telèfon o email» i el text «Com a màxim 5 membres» (mockup `US-32-crear`). |
| **GCP-02** | Tria Izan i Alicia a la cerca. Després toca «×» a Alicia. | Cada usuari triat surt amb les inicials, el nom, l'`@usuari`, «Convidat» i «×». En tocar «×», Alicia ja no hi és. |
| **GCP-03** | Tria 4 convidats. | La cerca diu «Màxim 5 membres» i no deixa triar-ne cap més. |
| **GCP-04** | Crea «Viatge a Lisboa» amb objectiu 1.200,00 € i tres convidats. Entra com a Izan i obre «Guardioles». | A dalt, la targeta «Invitació de <nom>» amb el nom visible de l'usuari 1, «Viatge a Lisboa», «Objectiu: 1.200,00 € · Compartida», «Rebutjar» i «Acceptar» en lila (mockup `US-32-invitacio`). A la bústia (`docs/api.http`), «Usuari demo et convida a la guardiola «Viatge a Lisboa».». |
| **GCP-05** | Toca «Acceptar». | La targeta desapareix i la guardiola surt a la llista amb l'etiqueta «Compartida». |
| **GCP-06** | Entra com a Martí i toca «Rebutjar». | La targeta desapareix i la guardiola no surt a la llista. A la bústia de l'usuari 1, «Martí no s'ha afegit a «Viatge a Lisboa».». |
| **GCP-07** | Amb l'escenari Lisboa, obre «Viatge a Lisboa» com a usuari 1. | «Total de la guardiola · Compartida», «450,00 €», «Objectiu: 1.200,00 €», «38 % · En progrés» i la llista «Aportacions»: «Jo» (200,00 €), Izan (150,00 €), Alicia (100,00 €) i Martí amb «Pendent» i 0,00 €, cadascun amb les inicials i l'`@usuari` (mockup `US-32-detall`). |
| **GCP-08** | Com a Izan, aporta 10,00 €. | El total i la fila d'Izan pugen 10,00 €. Als moviments d'Izan surt «Aportació a Viatge a Lisboa»; als de l'usuari 1, no. |
| **GCP-09** | Com a usuari 1, toca «Retirar» i escriu 250,00 €. | «Has aportat 200,00 €», «Pots retirar fins a 200,00 €» i, en vermell, «Només pots retirar el que has aportat (200,00 €).», amb «Confirmar» desactivat (mockup `US-32-retirar-limit`). |
| **GCP-10** | Com a Izan, toca «Abandonar la guardiola». Primer «Cancel·lar»; després, «Abandonar». | El text és vermell. El diàleg «Abandonar la guardiola» diu «Sortiràs de «Viatge a Lisboa» i els 150,00 € que hi has aportat tornaran al teu saldo principal.». «Cancel·lar» el tanca sense canviar res. «Abandonar» torna a «Guardioles», on la guardiola ja no surt, i el saldo d'Izan puja 150,00 € (mockup `US-32-abandonar`). |
| **GCP-11** | Com a usuari 1, obre «Viatge a Lisboa». | No hi ha «Abandonar la guardiola». |
| **GCP-12** | Sense connexió, i després amb el backend a `SIMULATE_ERROR_RATE=100`: aporta, retira, abandona i accepta una invitació. | Sota el botó, «No hi ha connexió amb el servidor. Torna-ho a provar.» i després «S'ha produït un error inesperat. Torna-ho a provar més tard.». Cap saldo canvia. |
| **GCP-13** | Obre «Guardioles» com a Alicia en dues pestanyes. Accepta la invitació a la primera i després a la segona. | A la segona surt «Aquesta invitació ja no existeix.» i la llista es torna a carregar, ja amb la guardiola. |
| **GCP-14** | A «Nova guardiola», escriu el nom i activa «Compartida» sense convidar ningú. Després convida Izan. | Primer «Crear» està desactivat i a sota surt «Convida almenys una persona.» (P179). En convidar Izan, el text desapareix i «Crear» s'activa. |

---

## Criteris d'acceptació i proves

| Criteri d'acceptació | Proves |
|---|---|
| US-17 · A «Inici» hi ha l'accés «Guardioles», que obre la pantalla «Guardioles» | PP-01 |
| US-17 · Si no en tinc cap, surt el missatge gris «Encara no tens cap guardiola» i el botó lila «Crear guardiola»; si en tinc, surt la llista amb el nom i el saldo de cadascuna | P-01, P-02, PP-02, PP-03 |
| US-17 · El botó «Crear guardiola» obre un formulari amb les caselles «Nom» i «Objectiu (opcional)» i una fila de colors per triar | P-05, P-06, P-14, PP-04 |
| US-17 · Si el nom està buit o l'objectiu és 0 o negatiu, la casella es posa vermella, surt el motiu en vermell a sota i el botó «Crear» queda desactivat | P-07, P-08, P-09, P-10, P-11, P-15, PP-05, PP-06 |
| US-17 · En tocar «Crear», la guardiola nova surt a la llista amb saldo 0,00 € | P-03, P-04, P-16, P-17, P-18, P-19, PP-07, PP-08, PP-09 |
| US-18 · A la pantalla d'una guardiola hi ha el botó lila «Aportar», que obre la pantalla «Aportar a <nom de la guardiola>» | AP-01, AP-02 |
| US-18 · A dalt es veu el saldo principal disponible i el nom i el saldo de la guardiola | P-01, AP-02 |
| US-18 · L'import ha de ser més gran que 0 i no més gran que el saldo principal; si no, la casella es posa vermella, surt el motiu en vermell i el botó «Confirmar» queda desactivat | A-06, A-07, A-08, A-09, A-14, AP-03, AP-08 |
| US-18 · En confirmar, el saldo principal baixa i el de la guardiola puja exactament el mateix import | A-01, A-02, A-03, A-19, AP-04, AP-06 |
| US-18 · Surt un tic verd amb «Has aportat X € a <nom>» | A-01, AP-04 |
| US-18 · A l'historial de la guardiola surt l'aportació en verd amb «+» i el concepte «Aportació» | A-04, A-05, AP-05 |
| US-18 · Si el servidor falla, surt el missatge d'error en vermell i cap dels dos saldos canvia | A-16, AP-07 |
| US-18 · Mai es queda a mitges: o canvien els dos saldos o no en canvia cap | A-07, A-17, A-18 |
| US-19 · A la pantalla d'una guardiola hi ha el botó «Retirar», que obre la pantalla «Retirar de <nom de la guardiola>» | REP-01, REP-02 |
| US-19 · A dalt es veu el saldo que té la guardiola | P-01, REP-02 |
| US-19 · L'import ha de ser més gran que 0 i no més gran que el saldo de la guardiola; si no, la casella es posa vermella, surt el motiu en vermell i el botó «Confirmar» queda desactivat | RE-06, RE-07, RE-08, RE-09, RE-10, RE-14, REP-03, REP-04, REP-10 |
| US-19 · En confirmar, el saldo de la guardiola baixa i el principal puja exactament el mateix import | RE-01, RE-02, RE-03, RE-05, RE-18, REP-05, REP-07 |
| US-19 · Surt un tic verd amb «Has retirat X € de <nom>» | RE-01, REP-05 |
| US-19 · A l'historial de la guardiola surt la retirada en vermell amb «−» i el concepte «Retirada» | RE-04, REP-06 |
| US-19 · Si el servidor falla, surt el missatge d'error en vermell i cap dels dos saldos canvia | RE-15, RE-16, REP-08, REP-09 |
| US-19 · Si la guardiola té 0,00 €, el botó «Retirar» surt desactivat (gris clar) | RE-08, REP-11 |
| US-20 · La pantalla d'una guardiola amb objectiu mostra el saldo i l'objectiu (per exemple «120,00 € de 500,00 €»), una barra de progrés i el percentatge | O-01, OP-01, OP-03 |
| US-20 · La part plena de la barra, en lila, correspon al percentatge | O-01, O-07, OP-01 |
| US-20 · Si el saldo és menor que l'objectiu, surt l'etiqueta grisa «En progrés» | O-01, O-04, O-07, O-09, OP-01, OP-06, OP-09 |
| US-20 · Si el saldo arriba o passa l'objectiu, la barra es posa verda i surt l'etiqueta verda «Objectiu assolit» | O-02, O-03, O-08, O-09, OP-04, OP-05, OP-09 |
| US-20 · A la llista de guardioles, cada guardiola amb objectiu té una barra petita sota el nom | O-01, OP-07 |
| US-20 · Les guardioles sense objectiu no tenen barra, només el saldo | O-01, O-05, OP-02, OP-07 |
| US-20 · Després d'aportar o retirar, la barra i el percentatge ja surten actualitzats | O-02, O-03, O-04, RE-01, OP-04, OP-05, OP-06 |
| US-20 · El percentatge també surt escrit amb números (per exemple «24 %»), no només com a barra | OP-01, OP-08 |
| US-21 · Al detall de la guardiola, sota «Aportar» i «Retirar», hi ha la targeta «Aportació automàtica ›» amb «Encara no n'has programat cap.» | AU-01, AUP-01 |
| US-21 · El formulari «Aportació automàtica» té «Import», «Freqüència» i «Dia», i el botó lila «Programar», desactivat fins que hi ha import i dia; amb import ≤ 0 surt «L'import ha de ser més gran que 0.» | AU-06, AU-07, AU-08, AUP-02, AUP-03, AUP-04 |
| US-21 · En programar no es comprova el saldo; surt «Aportació automàtica programada.» i la targeta mostra l'import, la freqüència, la propera i «Activa». Cada guardiola en té com a màxim una | AU-02, AU-03, AU-05, AU-11, AUP-05 |
| US-21 · La primera aportació és el primer dia programat a partir de demà | AU-04, AU-27, AUP-06 |
| US-21 · Un cop passat el dia programat, en obrir l'app l'import ja ha passat a la guardiola amb el concepte «Aportació automàtica» i la data del dia programat; si n'han passat diversos, una per dia, de la més antiga a la més nova | AU-12, AU-13, AU-14, AU-15, AU-16, AUP-07 |
| US-21 · El saldo es comprova en fer cada aportació; sense saldo aquella no es fa ni es reintenta, i arriba l'avís a la bústia | AU-17, AU-18 |
| US-21 · Una aportació automàtica compta com una aportació normal: actualitza el progrés i dona XP | AU-14, AU-22, AU-23 (els XP, a les proves de la US-23) |
| US-21 · Quan la guardiola arriba a l'objectiu, l'aportació automàtica es pausa sola, amb «Pausada» i «Objectiu assolit», i l'avís a la bústia | AU-19, AU-20, AU-21, AUP-08 |
| US-21 · Si s'elimina la guardiola, també s'elimina la seva aportació automàtica | Cap: avui no es poden eliminar guardioles ([`api.md` 19.10](api.md#1910-fora-de-labast)) |
| US-21 · Error del servidor o de xarxa: el missatge sota el botó i no es programa res | AU-28, AUP-09, AUP-10 |
| US-41 · La targeta té els botons «Pausar», «Editar» i «Eliminar» (aquest en vermell) | GAP-01 |
| US-41 · «Pausar» canvia l'etiqueta a «Pausada» i el botó a «Reprendre»; mentre està pausada no es fa cap aportació, ni tampoc després les dels dies en pausa | GA-01, GA-02, GA-04, GA-05, GAP-02 |
| US-41 · «Reprendre» torna a «Activa» amb la regla del primer dia; també es pot reprendre una aportació pausada per objectiu | GA-03, GA-06, GA-07, GAP-03, GAP-09 |
| US-41 · «Editar» obre el formulari amb les dades actuals i «Desar»; surt «Aportació automàtica actualitzada.» i la propera es torna a calcular | GA-08, GA-09, GA-10, GA-11, GAP-04, GAP-05 |
| US-41 · «Eliminar» obre el diàleg de confirmació; en eliminar, la targeta torna a «Encara no n'has programat cap.» i les aportacions fetes es queden | GA-12, GA-13, GA-14, GAP-06, GAP-07, GAP-08 |
| US-41 · Error del servidor o de xarxa: el missatge sota el botó i l'aportació queda com estava | GA-17, GAP-10, GAP-11 |
| US-32 · «Nova guardiola» té l'interruptor «Compartida». En activar-lo surt «Convidar» amb la cerca de la US-13; cada convidat surt amb «Convidat» i «×», i amb 4 convidats la cerca diu «Màxim 5 membres» | GC-01, GC-10, GC-11, GC-12, GC-13, GCP-01, GCP-02, GCP-03, GCP-14 |
| US-32 · En crear-la, cada convidat rep l'avís a la bústia i a «Guardioles» li surt a dalt la targeta «Invitació de <nom>» amb el nom, l'objectiu, «Acceptar» i «Rebutjar» | GC-02, GC-03, GC-29, GCP-04 |
| US-32 · «Acceptar» el fa membre i la guardiola surt a la llista amb «Compartida». «Rebutjar» treu la invitació i avisa qui l'ha creada | GC-04, GC-05, GC-06, GC-07, GC-08, GCP-05, GCP-06, GCP-13 |
| US-32 · El detall mostra el total, l'objectiu, el progrés i la llista «Aportacions» amb una fila per membre; els convidats que no han respost surten amb «Pendent» i 0,00 € | GC-15, GC-16, GCP-07 |
| US-32 · Qualsevol membre pot aportar del seu saldo principal: suma al total i a la seva fila, i dona XP com qualsevol aportació | GC-15, GC-26, GC-27, GC-32, GCP-08 |
| US-32 · «Retirar» deixa retirar com a màxim el que he aportat, amb «Pots retirar fins a …» i, si m'hi passo, «Només pots retirar el que has aportat (…).» | GC-18, GC-19, GC-20, GC-33, GCP-09 |
| US-32 · Qui no l'ha creada té «Abandonar la guardiola», amb el diàleg; en abandonar, el que hi havia aportat torna al seu saldo i la guardiola ja no surt | GC-21, GC-22, GC-24, GC-34, GCP-10 |
| US-32 · Qui l'ha creada no la pot abandonar | GC-23, GCP-11 |
| US-32 · Aportar, retirar i abandonar mouen els dos saldos alhora (tot o res) i surten als moviments de cada membre | GC-17, GC-21, GC-28, GC-30, GCP-08 |
| US-32 · Error del servidor o de xarxa sota el botó; cap saldo canvia | GC-28, GCP-12 |

Proves que no surten d'un criteri, sinó del contracte: P-12 i P-13 (format del cos), A-10 a A-13 (guardioles inexistents o d'altres usuaris), A-15 (aportar per sobre de l'objectiu), A-20 (els XP de l'aportació), A-21 (límit diari) i A-22 (reinici de dades); RE-10 a RE-13 (format i guardioles d'altres), RE-17 (retirades i aportacions alhora), RE-19 a RE-21 (límit diari, XP i reinici), REP-12 (cancel·lar, decisió del PO a US-19), O-06 (claus del `Pot`) i O-07 (arrodoniment i màxim de 99, decisió del PO).

De la US-21 i la US-41, surten del contracte: AU-09 i AU-10 (guardioles inexistents o d'altres usuaris), AU-24 (dues peticions alhora), AU-25 (tot o res), AU-26 (peticions d'un altre usuari), AU-29 (reinici de dades), GA-15 i GA-16 (sense aportació o guardioles d'altres).

Proves de la US-32 que no surten d'un criteri, sinó del contracte: GC-09 i GC-25 (convidats pendents, P181), GC-14 (guardioles normals, P177), GC-31 (reinici de dades), GC-35 (aportació automàtica, P187), GC-36 (documents de Firestore d'abans), GC-37 (abandonar sense res aportat, P186) i GC-38 (preferència «Estalvi», US-38).
