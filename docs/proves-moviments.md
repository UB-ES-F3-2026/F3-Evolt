# Proves d'acceptació · Moviments (US-10, US-11 i US-33 a US-35)

Proves d'acceptació de les històries de filtres i detall de moviments, escrites a partir dels criteris de [`docs/P1/trello-backlog.md`](P1/trello-backlog.md) i del contracte de l'[apartat 10 de `docs/api.md`](api.md#10-moviments-filtres-detall-i-informe-us-10-i-us-11). Tasca: T10.1 (issue #80).

Les proves de categories, anàlisi i pressupostos surten de les històries (`docs/us/US-33.md`, `docs/us/US-34.md` i `docs/us/US-35.md`) i de l'[apartat 18 de `docs/api.md`](api.md#18-categories-anàlisi-i-pressupostos-us-33-us-34-i-us-35). Tasca: T33.1 (issue #337).

## Índex

1. [Com fer servir aquest document](#com-fer-servir-aquest-document)
2. [Dades de partida](#dades-de-partida)
3. [Camps nous del moviment](#camps-nous-del-moviment)
4. [US-10 · Filtres i cerca de moviments](#us-10--filtres-i-cerca-de-moviments)
5. [US-11 · Detall d'un moviment](#us-11--detall-dun-moviment)
6. [US-33 · Categoritzar moviments](#us-33--categoritzar-moviments)
7. [US-34 · Despeses del mes per categoria](#us-34--despeses-del-mes-per-categoria)
8. [US-35 · Pressupost mensual per categoria](#us-35--pressupost-mensual-per-categoria)
9. [Criteris d'acceptació i proves](#criteris-dacceptació-i-proves)

---

## Com fer servir aquest document

Cada bloc té dues taules:

- **API:** proves del backend. Cada fila es converteix en un test de pytest a la tasca indicada. Els esperats es calculen a partir del seed, com als tests de l'Sprint 0.
- **Pantalla:** proves del frontend. Es comproven a mà amb l'app arrencada (com a [`docs/prueba-sprint0.md`](prueba-sprint0.md)) i, quan es pugui, amb un test de Vitest del ViewModel.

L'usuari de cada petició és el de la sessió (`Authorization: Bearer`, [`api.md` §8.2](api.md#82-sessió)). «Usuari 1» és `demo@evolt.test` i «usuari 2», `buit@evolt.test`, totes dues amb la contrasenya `Evolt2026` (P13). Per provar l'API a mà amb `X-User-Id`, com a l'Sprint 0, cal engegar el backend amb `ALLOW_X_USER_ID=true` ([`api.md` §8.2](api.md#transició-des-dx-user-id)).

## Dades de partida

- Seed acabat de carregar (`POST /api/dev/reset` o un client nou de pytest), amb el rellotge fixat a **T0 = `2026-11-03T10:00:00+01:00`**. Les dates del seed són relatives a avui, així que a pytest el seed es construeix amb aquesta data.
- **Usuari 1:** 30 moviments, de `mov-01` (el més antic) a `mov-30` (el més recent).
  - 7 ingressos (`mov-01`, `mov-03`, `mov-07`, `mov-09`, `mov-16`, `mov-17` i `mov-24`) i 23 despeses.
  - 4 «Supermercat»: `mov-06` (2/10), `mov-13` (13/10), `mov-23` (27/10) i `mov-28` (1/11).
  - 2 «Recàrrega»: `mov-07` i `mov-16`.
  - El 2/11 hi ha `mov-30`. L'1/11 hi ha `mov-28` i `mov-29`, a la mateixa hora.
  - Contraparts i estat, segons la proposta de [`api.md` §10.7](api.md#107-model-intern-dels-moviments):

    | Moviment | Concepte | `counterparty` | `status` |
    |---|---|---|---|
    | `mov-03` | Nòmina | Empresa Demo SL | `completed` |
    | `mov-09` | Transferència rebuda | Marta Puig | `completed` |
    | `mov-10` | Lloguer | Jordi Serra | `completed` |
    | `mov-17` | Nòmina | Empresa Demo SL | `completed` |
    | `mov-18` | Transferència enviada | Laia Vidal | `completed` |
    | `mov-24` | Bizum rebut | Pau Ferrer | `completed` |
    | `mov-29` | Bizum enviat | Núria Soler | `completed` |
    | `mov-30` | Restaurant La Plaça | `null` | `pending` |
    | La resta | | `null` | `completed` |

  - Referències: `EVT-000001` a `EVT-000030`, amb el mateix número que l'id.
- **Usuari 2:** cap moviment.
- **Categories de l'usuari 1** (US-33, [`api.md` §18.2](api.md#182-camp-nou-category-de-movement)). Els 7 ingressos no en tenen, i les 23 despeses queden així:

    | `category` | Moviments |
    |---|---|
    | `food` | `mov-05` i `mov-22` (Menú del dia), `mov-08` i `mov-30` (Restaurant La Plaça), `mov-14` (Cafeteria), `mov-19` (Sopar amb amics) i `mov-27` (Fruiteria) |
    | `transport` | `mov-04` (Abonament de transport), `mov-12` i `mov-26` (Bitllet de tren) i `mov-20` (Taxi) |
    | `shopping` | `mov-02` (Botiga de roba), `mov-06`, `mov-13`, `mov-23` i `mov-28` (Supermercat) i `mov-15` (Llibreria) |
    | `home` | `mov-10` (Lloguer) |
    | `leisure` | `mov-21` (Gimnàs) i `mov-25` (Cinema) |
    | `other` | `mov-11` (Farmàcia), `mov-18` (Transferència enviada) i `mov-29` (Bizum enviat) |

- **Despeses de cada mes a T0** ([`api.md` §18.5](api.md#185-get-apianalysis)), en cèntims. Agost i els mesos d'abans no tenen cap moviment.

    | Mes | Despeses | Total | Per categoria |
    |---|---|---|---|
    | Setembre | `mov-02`, `mov-04` i `mov-05` | 7569 | `shopping` 3999, `transport` 2220 i `food` 1350 |
    | Octubre | 17, de `mov-06` a `mov-27` | 106470 | `home` 65000, `shopping` 18435, `food` 9830, `leisure` 4940, `transport` 4290 i `other` 3975 |
    | Novembre (el mes actual) | `mov-28`, `mov-29` i `mov-30` | 7940 | `shopping` 4590, `food` 2350 i `other` 1000 |

- El seed no té categories triades a mà ni pressupostos (P120).
- Els noms de les contraparts, l'estat pendent de `mov-30` i el format de les referències són propostes del contracte (P35, P37 i P45). Si a la revisió canvien, s'actualitzen aquí.

---

## Camps nous del moviment

### API (T10.2)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **F-01** | Seed | `GET /api/movements?limit=50` (usuari 1) | Els 30 moviments tenen la clau `counterparty`, un `status` de la llista (`completed` o `pending`) i una `reference` no buida. Les 30 referències són diferents. |
| **F-02** | Seed | Mirar les contraparts de F-01 | `mov-09`, `mov-10`, `mov-18`, `mov-24` i `mov-29` (transferències i Bizum) tenen el nom del contacte de les dades de partida; `mov-03` i `mov-17` (nòmines), «Empresa Demo SL». |
| **F-03** | Seed | Mirar les recàrregues `mov-07` i `mov-16` | `counterparty: null`. |
| **F-04** | Seed | Mirar l'estat dels moviments | `mov-30` és `pending`; els altres 29, `completed`. |
| **F-05** | Seed | `GET /api/home` i `POST /api/topups` amb `{ "amount": 1000 }` | Els moviments de les dues respostes tenen exactament les claus `id`, `amount`, `concept`, `date`, `type`, `icon`, `counterparty`, `status` i `reference`. |
| **F-06** | Seed | `POST /api/topups` amb `{ "amount": 1000 }` | El moviment nou té `status: "completed"`, `counterparty: null` i `reference: "EVT-000031"`, que no té cap altre moviment. |
| **F-07** | Seed | `GET /api/home` | `balance` és `379521`, la suma de tots els moviments, també el pendent: un moviment pendent ja compta al saldo. |

---

## US-10 · Filtres i cerca de moviments

### API (T10.3)

Totes les peticions són de l'usuari 1, llevat que es digui el contrari.

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **M-01** | Seed | `GET /api/movements?type=expense&q=super` | Exactament `mov-28`, `mov-23`, `mov-13` i `mov-06`, en aquest ordre, i `nextOffset: null`. |
| **M-02** | Seed | `q=recarrega` | `mov-16` i `mov-07`: el text sense accent troba «Recàrrega». |
| **M-03** | Seed | `q=SUPER` i `q=super` | El mateix resultat totes dues vegades. |
| **M-04** | Seed | `type=expense&limit=50` | 23 moviments, i cap té `type: "income"`. |
| **M-05** | Seed | `type=income&limit=50` | Els 7 ingressos, i cap té `type: "expense"`. |
| **M-06** | Seed | `q=marta` | `mov-09`: el text també busca per la contrapart. |
| **M-07** | Seed | `q=nuria` | `mov-29` («Núria Soler»): tampoc distingeix accents a la contrapart. |
| **M-08** | Seed | `dateFrom=2026-11-01&dateTo=2026-11-02` | `mov-30`, `mov-29` i `mov-28`: els dos extrems són inclosos. |
| **M-09** | Seed | `dateFrom=2026-11-01&dateTo=2026-11-01` | `mov-29` i `mov-28`: un sol dia. |
| **M-10** | Seed | `dateFrom=2026-11-02&dateTo=2026-11-01` | `422 VALIDATION_ERROR`. |
| **M-11** | Seed | `dateFrom=2026-13-01`, i després `dateFrom=01/11/2026` | `422 VALIDATION_ERROR` totes dues vegades. |
| **M-12** | Seed | `type=refund` | `422 VALIDATION_ERROR`. |
| **M-13** | Seed | `type=expense&q=super&limit=2`, i després el mateix amb `offset=2` | Primer `mov-28` i `mov-23` amb `nextOffset: 2`; després `mov-13` i `mov-06` amb `nextOffset: null`. Entre les dues pàgines, el resultat de M-01 sense repeticions. |
| **M-14** | Seed | `type=expense&limit=2`, seguint `nextOffset` fins al final | 12 pàgines amb els 23 moviments de M-04, en el mateix ordre i sense cap repetit. L'última porta `nextOffset: null`. |
| **M-15** | Seed | `q=xyz` | `200` `{ "items": [], "nextOffset": null }`. |
| **M-16** | Seed | `q=` i `q=%20%20` (només espais) | El mateix que sense filtre: 20 moviments i `nextOffset: 20`. |
| **M-17** | Seed | `q=super` (usuari 2) | `200` `{ "items": [], "nextOffset": null }`. |
| **M-18** | Seed | `dateFrom=2026-10-01&type=income&q=nomina` | Només `mov-17` (21/10). `mov-03` també és una nòmina, però és del 28/9. |
| **M-19** | Seed | `type=expense&q=super&offset=4` | `200` `{ "items": [], "nextOffset": null }`: un `offset` més enllà del resultat filtrat no és un error. |
| **M-20** | Seed | `GET /api/home?q=super` | Els mateixos 5 `lastMovements` que sense paràmetre: la Home no té filtres. |

### Pantalla (T10.4)

| Id | Què fas | Què has de veure |
|---|---|---|
| **MP-01** | A «Moviments», toca «Filtres» i tria de l'1/11/2026 al 2/11/2026. | La llista només mostra els 3 moviments d'aquests dos dies: Restaurant La Plaça, Bizum enviat i Supermercat. |
| **MP-02** | Als filtres, tria «Ingressos» i després «Despeses». | Les opcions «Tots», «Ingressos» (en verd) i «Despeses» (en vermell). La llista només mostra el tipus triat. |
| **MP-03** | A la barra de cerca, amb el text gris «Cerca per concepte o contacte», escriu `super`. Després, `marta`. | Mentre escrius, la llista es redueix: amb `super`, els 4 «Supermercat»; amb `marta`, «Transferència rebuda». |
| **MP-04** | Combina dates, «Despeses» i la cerca `super`, i després toca «Esborrar filtres». | Primer es veuen només els moviments que compleixen les tres coses. Després de «Esborrar filtres», torna la llista completa. |
| **MP-05** | Cerca `xyz`. | El missatge gris «No hi ha resultats» i el botó «Esborrar filtres», que torna la llista completa. |
| **MP-06** | Amb «Despeses», fes scroll fins al final. | Es carreguen més moviments, sense cap repetit, fins als 23. |
| **MP-07** | Fes scroll, i després canvia un filtre. | La llista torna a començar per la primera pàgina, sense moviments duplicats. |

---

## US-11 · Detall d'un moviment

### API (T11.1)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **D-01** | Seed | `GET /api/movements/mov-29` | `200` amb el moviment sencer: `date` `"2026-11-01T18:42:00+01:00"`, `amount` `1000` i `type: "expense"`, `status: "completed"`, `counterparty: "Núria Soler"` i `reference: "EVT-000029"`. |
| **D-02** | Seed | `GET /api/movements/mov-30` | `status: "pending"` i `counterparty: null`. |
| **D-03** | Seed | `GET /api/movements/mov-99` | `404 MOVEMENT_NOT_FOUND`. |
| **D-04** | Seed | `GET /api/movements/mov-29` (usuari 2) | `404 MOVEMENT_NOT_FOUND`, amb **el mateix cos** que D-03. |
| **D-05** | Seed | `GET /api/movements/abc` | `404 MOVEMENT_NOT_FOUND`. |
| **D-06** | Seed | Comparar D-01 amb `mov-29` a `GET /api/movements` | És el mateix objecte, camp per camp. |
| **D-07** | F-06 fet | `GET /api/movements/mov-31` | La recàrrega nova, amb `status: "completed"`, `counterparty: null` i `reference: "EVT-000031"`. |
| **I-01** | Seed, T0 | `POST /api/movements/mov-30/reports` amb `{ "description": "No reconec aquest pagament" }` | `201` `{ id: "rep-01", movementId: "mov-30", description: "No reconec aquest pagament", createdAt: "2026-11-03T10:00:00+01:00" }`. |
| **I-02** | I-01 fet | Mirar els informes a les dades en memòria | N'hi ha un, vinculat a `mov-30` i a l'usuari 1. |
| **I-03** | Seed | Informe sobre `mov-30` amb `description` `""`, i després `"   "` | `422 INVALID_DESCRIPTION` totes dues vegades. No es desa res. |
| **I-04** | Seed | Informe amb una descripció de 501 caràcters, i després una de 500 | Primer `422 INVALID_DESCRIPTION`; després `201`. |
| **I-05** | Seed | Informe sense `description`, o amb `"description": 123` | `422 VALIDATION_ERROR`. |
| **I-06** | Seed | Informe sobre `mov-29` (usuari 2) | `404 MOVEMENT_NOT_FOUND`. No es desa res. |
| **I-07** | Seed | Informe sobre `mov-99` amb `description` `""` | `404 MOVEMENT_NOT_FOUND`: el moviment es comprova abans que la descripció. |
| **I-08** | Seed | Dos informes sobre `mov-30` | `201` tots dos, amb `id` `rep-01` i `rep-02`. |
| **I-09** | Seed | Informe amb `"  No el reconec  "` | `201` amb `description: "No el reconec"`. |
| **I-10** | I-01 fet | `POST /api/dev/reset` i un informe nou | Els informes anteriors s'han esborrat, i el nou torna a ser `rep-01`. |

### Pantalla (T11.2 i T11.3)

| Id | Què fas | Què has de veure |
|---|---|---|
| **DP-01** | A «Moviments», toca «Bizum enviat» (1/11). | S'obre «Detall del moviment»: a dalt, en gran i en vermell, «−10,00 €»; a sota, en files, la data i l'hora (1/11/2026, 18:42), l'estat «Completat», la contrapart «Núria Soler» i la referència «EVT-000029». |
| **DP-02** | Obre «Restaurant La Plaça» (2/11). | L'estat diu «Pendent» i la contrapart surt buida («—»). |
| **DP-03** | Obre «Bizum rebut». | L'import en verd amb «+15,00 €» i la contrapart «Pau Ferrer». |
| **DP-04** | Al detall de «Bizum enviat», toca «Descarregar justificant». | Es baixa un PDF amb les mateixes dades. L'import i la referència són exactament els del detall. |
| **DP-05** | Toca l'enllaç «Reportar un problema». | S'obre un formulari amb el moviment ja indicat i una casella per explicar què passa. |
| **DP-06** | Intenta enviar-lo amb la casella buida. | No s'envia: surt el motiu en vermell. |
| **DP-07** | Escriu què passa i envia'l. | Surt una confirmació que l'informe s'ha enviat. |
| **DP-08** | Crea una guardiola amb un nom molt llarg, aporta-hi diners i baixa el justificant de l'aportació. | El concepte surt sencer al PDF, en diverses línies. |
| **DP-09** | Amb la pantalla oberta, sense connexió i sense haver baixat cap justificant abans, toca «Descarregar justificant». | Mentre prova, el botó diu «Generant…». Després surt en vermell «No s'ha pogut generar el justificant. Recarrega la pàgina i torna-ho a provar.», i el detall continua a la pantalla. Amb connexió i la pàgina recarregada, el botó torna a funcionar. |
| **DP-10** | A «Inici», toca l'ull per amagar els imports. Obre «Bizum enviat» i toca «Descarregar justificant». | Al detall, l'import surt com «••••», però el PDF porta «−10,00 €»: el justificant porta sempre l'import. |

---

## US-33 · Categoritzar moviments

### API (T33.2)

Totes les peticions són de l'usuari 1 a T0, llevat que es digui el contrari.

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **CT-01** | Seed | `GET /api/movements?limit=50` | Els 30 moviments tenen la clau `category`. Els 7 ingressos tenen `null`, i les 23 despeses, la categoria de la taula de les dades de partida. |
| **CT-02** | Seed | `GET /api/movements/mov-10` | `category: "home"`: la paraula clau «lloguer» guanya a la icona `transfer`. |
| **CT-03** | Seed | `GET /api/movements/mov-11` i `GET /api/movements/mov-29` | `other` tots dos: «Farmàcia» i «Bizum enviat» no tenen cap paraula clau, i les icones `other` i `transfer` donen `other`. |
| **CT-04** | Seed | `GET /api/movements/mov-21` | `category: "leisure"`: «Gimnàs» troba la paraula clau «gimnàs» amb l'accent. |
| **CT-05** | — | Funció pura de la categoria, amb una despesa i la icona `other`: «SOPAR AMB AMICS», «Menu», «Gasolina», «Factura del gas», «Bitllet d'avió» i «Regal» | `food`, `food`, `transport`, `home`, `transport` i `other`. Sense distingir majúscules ni accents, i l'apòstrof separa les paraules. |
| **CT-06** | — | Funció pura amb «Regal» i les icones `food`, `transport`, `shopping` i `transfer` | `food`, `transport`, `shopping` i `other`: sense paraula clau, mana la icona. |
| **CT-07** | — | Funció pura amb un ingrés «Sopar» (`type: "income"`), amb una despesa «Aportació a Sopar de Nadal» amb la icona `savings` i amb una despesa «Canvi EUR → USD» amb el `kind` `exchange` | `null` totes tres: els ingressos, les aportacions i els canvis de divises no tenen categoria (P108), encara que el concepte tingui una paraula clau. |
| **CT-08** | — | Funció pura amb el concepte «Sopar» i `manual_category: "leisure"` | `leisure`: la triada a mà guanya a la paraula clau. |
| **CT-09** | Seed | `POST /api/topups` amb `{ "amount": 1000 }`, i `POST /api/pots/pot-01/contributions` amb `{ "amount": 1000 }` | El moviment de les dues respostes té `category: null`. |
| **CT-10** | Seed | `POST /api/transfers` amb `{ "toUserId": "usr-02", "amount": 500, "concept": "Sopar de divendres" }`, i després sense `concept` | El primer moviment té `category: "food"`; el segon («Transferència enviada»), `other`. |
| **CT-11** | Seed | `GET /api/home` | Els 5 `lastMovements` tenen la clau `category`; `mov-30` és `food`. |
| **CT-12** | Seed | `POST /api/movements/mov-29/category` amb `{ "category": "leisure" }` | `200` amb `mov-29` sencer i `category: "leisure"`. La resta de camps no canvien. |
| **CT-13** | CT-12 fet | `GET /api/movements/mov-29` i `GET /api/movements?limit=50` | `leisure` a tots dos llocs: la categoria s'ha desat. |
| **CT-14** | Seed | `POST /api/movements/mov-30/category` amb `{ "category": "food" }`, la mateixa que l'automàtica | `200` amb `food`. A les dades, `mov-30` té `manual_category: "food"`. |
| **CT-15** | Seed | `POST /api/movements/mov-01/category` (un ingrés) amb `{ "category": "food" }` | `422 CATEGORY_NOT_ALLOWED`. `mov-01` continua amb `category: null`. |
| **CT-16** | CT-09 fet | Canviar la categoria del moviment de l'aportació | `422 CATEGORY_NOT_ALLOWED`. |
| **CT-17** | Seed | `POST /api/movements/mov-99/category` amb `{ "category": "food" }`, i `mov-29` amb l'usuari 2 | `404 MOVEMENT_NOT_FOUND` totes dues, amb el mateix cos. |
| **CT-18** | Seed | Canviar `mov-29` amb `{ "category": "fun" }`, `{ "category": 3 }` i `{}` | `422 VALIDATION_ERROR` totes tres. `mov-29` continua sent `other`. |
| **CT-19** | Seed | `mov-99` amb `{ "category": "fun" }`, i `mov-01` (un ingrés) amb `{ "category": "fun" }` | `422 VALIDATION_ERROR` totes dues: el format es comprova abans que el moviment i que la categoria. |
| **CT-20** | CT-12 fet | `POST /api/dev/reset` i `GET /api/movements/mov-29` | `other`: el reinici esborra les categories triades a mà. |
| **CT-21** | — | Funció pura amb una despesa i la icona `other`: «Entrenament personal», «Material ordinari», «Llumins», «Autobús» i «Restaurants del port» | `other` totes cinc: les paraules clau es comparen amb paraules senceres (P109), així que ni una paraula clau dins d'una altra ni un plural compten. |
| **CT-22** | Seed, amb un subcompte en dòlars (`POST /api/subaccounts` amb `{ "currency": "USD" }`) | `POST /api/exchanges` amb `{ "fromCurrency": "EUR", "toCurrency": "USD", "amount": 10000 }`, després `GET /api/movements?limit=1` i `GET /api/movements?category=other&limit=50` | El moviment «Canvi EUR → USD» té `category: null` i no surt al filtre d'`other`, que continua retornant `mov-29`, `mov-18` i `mov-11` (P108). Canviar-ne la categoria → `422 CATEGORY_NOT_ALLOWED`. |
| **CF-01** | Seed | `GET /api/movements?category=food&limit=50` | `mov-30`, `mov-27`, `mov-22`, `mov-19`, `mov-14`, `mov-08` i `mov-05`, en aquest ordre, i `nextOffset: null`. |
| **CF-02** | Seed | `category=home` | Només `mov-10`. |
| **CF-03** | Seed | `category=food&dateFrom=2026-10-01&dateTo=2026-10-31` | `mov-27`, `mov-22`, `mov-19`, `mov-14` i `mov-08`: la categoria es combina amb les dates (és la petició de «Anàlisi» en tocar Menjar a octubre). |
| **CF-04** | Seed | `category=shopping&q=super` | `mov-28`, `mov-23`, `mov-13` i `mov-06`. «Botiga de roba» i «Llibreria» són `shopping`, però no contenen «super». |
| **CF-05** | Seed | `category=food&type=income` | `200` `{ "items": [], "nextOffset": null }`. |
| **CF-06** | Seed | `category=fun`, i després `category=` | `422 VALIDATION_ERROR` totes dues. |
| **CF-07** | Seed | `category=food&limit=3`, seguint `nextOffset` fins al final | Tres pàgines: `mov-30`, `mov-27` i `mov-22` amb `nextOffset: 3`; `mov-19`, `mov-14` i `mov-08` amb `nextOffset: 6`; `mov-05` amb `nextOffset: null`. |
| **CF-08** | CT-12 fet | `category=leisure`, i després `category=other` | `mov-29`, `mov-25` i `mov-21`; després `mov-18` i `mov-11`. El filtre fa servir la categoria triada a mà. |
| **CF-09** | Seed | `category=other` (usuari 2) | `200` `{ "items": [], "nextOffset": null }`. |
| **CF-10** | Seed | `GET /api/home?category=food` | Els mateixos 5 `lastMovements` que sense paràmetre: la Home no té filtres. |

### Pantalla (T33.3)

| Id | Què fas | Què has de veure |
|---|---|---|
| **CTP-01** | Obre el detall de «Restaurant La Plaça». | Sota la contrapart, la fila «Categoria» amb «Menjar ▾» en lila. |
| **CTP-02** | Obre el detall de «Lloguer». | «Casa ▾»: la paraula clau guanya a la icona de transferència. |
| **CTP-03** | Al detall de «Restaurant La Plaça», toca «Categoria». | S'obre la llista de les 6 categories, en aquest ordre: Menjar, Transport, Compres, Casa, Oci i Altres. «Menjar» surt marcada. |
| **CTP-04** | Al detall de «Bizum enviat», tria «Oci». Després recarrega la pàgina. | La llista es tanca, surt «Categoria desada.» i la fila diu «Oci ▾». Després de recarregar, continua sent Oci. |
| **CTP-05** | Sense connexió, tria una altra categoria. | Surt «No hi ha connexió amb el servidor. Torna-ho a provar.» i la categoria continua sent la d'abans. |
| **CTP-06** | Amb la simulació d'errors del backend activa (T08.2), tria una altra categoria. | Surt «S'ha produït un error inesperat. Torna-ho a provar més tard.» i la categoria continua sent la d'abans. |
| **CTP-07** | Obre «Moviments». | Sota la cerca, la fila de botons «Totes» (triat), Menjar, Transport, Compres, Casa, Oci i Altres. |
| **CTP-08** | Toca «Menjar». | La llista només mostra les despeses de Menjar: Restaurant La Plaça, Fruiteria, Menú del dia, Sopar amb amics i Cafeteria (les que hi hagi segons el dia del seed). |
| **CTP-09** | Amb «Menjar», tria les dates del mes passat als filtres, i després escriu `sopar` a la cerca. | Primer, només les despeses de Menjar d'aquelles dates. Després, només «Sopar amb amics». |
| **CTP-10** | Toca «Esborrar filtres». | La categoria torna a «Totes», les dates i la cerca es buiden i torna la llista completa. |
| **CTP-11** | Tria «Casa» i cerca `xyz`. Després tria «Ingressos» al tipus i «Menjar» a la categoria. | «No hi ha resultats» totes dues vegades. |
| **CTP-12** | Canvia «Bizum enviat» a «Oci» (CTP-04) i torna a «Moviments» amb «Oci». | «Bizum enviat» surt a Oci, i ja no surt a Altres. |
| **CTP-13** | Obre el detall de «Nòmina», el d'una aportació a una guardiola i el d'un canvi d'euros a dòlars. | Cap dels tres té la fila «Categoria»: no en tenen (decisió del PO, 29/11). |
| **CTP-14** | Al detall de «Restaurant La Plaça», toca la categoria ja marcada «Menjar». | Es tanca la llista i surt «Categoria desada.»: es desa com a triada a mà encara que sigui l'automàtica (§18.3), i la fila continua dient «Menjar ▾». |

---

## US-34 · Despeses del mes per categoria

### API (T34.1)

Totes les peticions són de l'usuari 1 a T0, llevat que es digui el contrari. Els imports de cada mes són els de les dades de partida.

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **AN-01** | Seed | `GET /api/analysis` | `month: "2026-11"`, `previousMonth: "2026-10"`, `isCurrentMonth: true`, `isOldestMonth: false`, `total: 7940`, `changePercent: -93` i `categories`: `shopping` 4590 · 58 % · −75; `food` 2350 · 30 % · −76; `other` 1000 · 13 % · −75. `food` ja inclou `mov-30`, que és pendent. |
| **AN-02** | Seed | `GET /api/analysis?month=2026-11` | El mateix que AN-01. |
| **AN-03** | Seed | `month=2026-10` | `total: 106470`, `previousMonth: "2026-09"`, `changePercent: 1307`, les dues fletxes actives i `categories`: `home` 65000 · 61 · `null`; `shopping` 18435 · 17 · 361; `food` 9830 · 9 · 628; `leisure` 4940 · 5 · `null`; `transport` 4290 · 4 · 93; `other` 3975 · 4 · `null`. |
| **AN-04** | Seed | `month=2026-09` | `total: 7569` i `changePercent: null` (agost no té despeses). `categories`: `shopping` 3999 · 53 · `null`; `transport` 2220 · 29 · `null`; `food` 1350 · 18 · `null`. |
| **AN-05** | Seed | `month=2026-06` | `isOldestMonth: true`, `isCurrentMonth: false`, `total: 0`, `changePercent: null` i `categories: []`. |
| **AN-06** | Seed | `month=2026-05`, i després `month=2026-12` | `422 VALIDATION_ERROR` tots dos: més antic que el cinquè mes anterior, i futur. |
| **AN-07** | Seed | `month=2026-13`, `month=2026-1`, `month=11-2026` i `month=` | `422 VALIDATION_ERROR` tots quatre. |
| **AN-08** | Seed | `GET /api/analysis` (usuari 2) | `total: 0`, `changePercent: null` i `categories: []`. |
| **AN-09** | CT-12 fet | `GET /api/analysis` | `total: 7940`, i `categories`: `shopping` 4590 · 58 · −75; `food` 2350 · 30 · −76; `leisure` 1000 · 13 · −80. `other` ja no hi surt: la despesa compta a la categoria triada a mà. |
| **AN-10** | Seed | `POST /api/transfers` amb `{ "toUserId": "usr-02", "amount": 500, "concept": "Sopar" }` i `GET /api/analysis` | `total: 8440`, `changePercent: -92`, i `categories`: `shopping` 4590 · 54 · −75; `food` 2850 · 34 · −71; `other` 1000 · 12 · −75. |
| **AN-11** | Seed | `POST /api/topups` amb `{ "amount": 1000 }`, una aportació de 1000 a `pot-01` i `GET /api/analysis` | El mateix que AN-01: els ingressos i les aportacions no compten. |
| **AN-16** | CT-22 fet (un canvi de 100,00 € a dòlars) | `GET /api/analysis` | El mateix que AN-01: el canvi de divises no és una despesa i no compta (P108). |
| **AN-12** | — | Funció pura dels mesos amb `2026-10-31T23:59:59+01:00`, `2026-11-01T00:00:00+01:00` i `2027-03-31T23:30:00+02:00` | Octubre, novembre i març de 2027: el mes es compta en hora de Madrid, també amb el canvi d'hora. |
| **AN-13** | — | Funció pura de la variació amb (61240, 56700), (10000, 10000), (9750, 10000), (10250, 10000), (0, 5000) i (5000, 0) | `8`, `0`, `-3`, `3`, `-100` i `null`. |
| **AN-14** | — | Funció pura del percentatge amb 23810 de 61240 | `39`, l'exemple de la història. |
| **AN-15** | — | Ordre de les categories amb `transport` 1000, `food` 1000 i `home` 2000 | `home`, `food` i `transport`: si dues han gastat el mateix, van en l'ordre de la llista. |

### Pantalla (T34.2)

Els imports d'aquestes proves depenen del dia en què es carrega el seed. Els esperats són els de `GET /api/analysis` aquell mateix dia.

| Id | Què fas | Què has de veure |
|---|---|---|
| **ANP-01** | Obre el menú ☰. | Hi ha «Anàlisi». En tocar-lo s'obre la pantalla «Anàlisi», amb la capçalera «← Inici» · «Anàlisi». |
| **ANP-02** | Mira la targeta del mes. | «‹», el mes actual (p. ex. «Novembre 2026») i «›», desactivat. |
| **ANP-03** | Mira el total. | «Total gastat» i l'import en gran. A sota, la variació: en vermell «+X % respecte a <mes anterior>» si has gastat més, en verd «−X % …» si menys, o en gris «Igual que a <mes anterior>». |
| **ANP-04** | Mira el gràfic. | Una fila per categoria amb despesa, de la que més a la que menys: el nom, l'import a la dreta i la barra lila. La més gran fa tot l'ample. A sota, en gris, el percentatge del total i la variació de la categoria. Si la categoria no va tenir despeses el mes anterior (`changePercent: null`), només surt el percentatge del total (P113). |
| **ANP-05** | Toca una categoria del gràfic. | S'obre «Moviments» amb aquella categoria i les dates del mes ja filtrades. Hi surten només aquelles despeses. |
| **ANP-06** | Toca «‹» cinc vegades, i després «›». | Cada toc mostra el mes anterior. Al cinquè, «‹» queda desactivat. «›» torna enrere. |
| **ANP-07** | Ves a un mes sense despeses (amb el seed, el cinquè mes anterior). | Sota la targeta del mes, en gris, «Aquest mes encara no tens despeses.». |
| **ANP-08** | Ves al mes més antic amb despeses del seed. | En lloc de la variació, «Sense despeses a <mes anterior>». |
| **ANP-09** | Amb la simulació d'errors del backend activa (T08.2), obre «Anàlisi». Després desactiva-la i toca «Reintentar». | Primer, «S'ha produït un error inesperat. Torna-ho a provar més tard.» amb el botó «Reintentar». Després, l'anàlisi. |
| **ANP-10** | Canvia la categoria d'una despesa d'aquest mes (US-33) i torna a «Anàlisi». | L'import passa a la categoria nova. El total no canvia. |

---

## US-35 · Pressupost mensual per categoria

### API (T35.1)

Totes les peticions són de l'usuari 1 a T0, llevat que es digui el contrari. Els enviaments són a l'usuari 2 (`"toUserId": "usr-02"`). Per llegir els avisos: `GET /api/dev/outbox?to=demo@evolt.test`.

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **PR-01** | Seed | `GET /api/budgets` | `month: "2026-11"`, `editable: true` i les 6 categories en l'ordre de la llista, totes amb `amount`, `percent` i `level` a `null`. `spent`: `food` 2350, `transport` 0, `shopping` 4590, `home` 0, `leisure` 0 i `other` 1000. |
| **PR-02** | Seed | `POST /api/budgets/food` amb `{ "amount": 3000 }` | `200` `{ category: "food", amount: 3000, spent: 2350, percent: 78, level: "normal" }`. |
| **PR-03** | Seed | `POST /api/budgets/shopping` amb `{ "amount": 5000 }` | `percent: 91` i `level: "warning"`. A la bústia no hi ha cap avís de pressupost: posar-lo no n'envia. |
| **PR-04** | Seed | `POST /api/budgets/other` amb `{ "amount": 900 }` | `percent: 111` i `level: "exceeded"`. Cap avís. |
| **PR-05** | Seed | `POST /api/budgets/food` amb 2350, 2349, 2938 i 2937 | `100` `warning` (just el 100 % no és superat); `100` `exceeded` (100,04 %); `79` `normal` (79,99 %); `80` `warning` (80,01 %). |
| **PR-06** | PR-02 fet | `POST /api/budgets/food` amb `{ "amount": 4000 }` i `GET /api/budgets` | `food` té `amount: 4000`: el nou substitueix l'anterior per a tot el mes. |
| **PR-07** | PR-02 fet | `POST /api/budgets/food/delete`, dues vegades | `200` `{ "status": "ok" }` totes dues. A `GET /api/budgets`, `food` té `amount: null`. |
| **PR-08** | Seed | `POST /api/budgets/fun` amb `{ "amount": 1000 }`; `POST /api/budgets/food` amb `{}`, `{ "amount": "1000" }` i `{ "amount": 10.5 }`; i `POST /api/budgets/fun/delete` | `422 VALIDATION_ERROR` totes. No es desa res. |
| **PR-09** | Seed | `POST /api/budgets/food` amb `{ "amount": 0 }` i amb `{ "amount": -100 }` | `422 INVALID_AMOUNT` totes dues. `food` continua sense pressupost. |
| **PR-10** | Seed | `POST /api/budgets/fun` amb `{ "amount": 0 }` | `422 VALIDATION_ERROR`: la categoria es comprova abans que l'import. |
| **PR-11** | PR-02 fet | `GET /api/budgets?month=2026-10` | `editable: false` i totes les categories amb `amount: null`: el pressupost de novembre no val per a octubre. `spent` són els imports d'octubre (`food` 9830…). |
| **PR-12** | PR-02 fet | Amb el rellotge al `2026-12-02T10:00:00+01:00`: `GET /api/budgets`; `POST /api/budgets/food` amb 5000; `GET /api/budgets?month=2026-11`; `POST /api/budgets/food/delete`; i `GET /api/budgets?month=2026-11` | Desembre té `food` 3000 (el pressupost continua). Després de posar-hi 5000, novembre continua amb 3000. Després de treure'l, desembre no en té i novembre continua amb 3000. |
| **PR-13** | Seed | `GET /api/budgets?month=2026-05` i `?month=2026-12` | `422 VALIDATION_ERROR` tots dos. |
| **PR-14** | PR-02 fet | `GET /api/budgets` (usuari 2) | Cap pressupost i tots els `spent` a 0: els pressupostos de l'usuari 1 no surten. |
| **PR-15** | PR-02 fet | Enviament de 100 amb el concepte «Sopar» | Menjar a 2450 (81 %). A la bústia, un sol `budget_warning`: «Has gastat el 80 % del pressupost de Menjar: 24,50 € de 30,00 €.», a `demo@evolt.test` per `email`. |
| **PR-16** | PR-15 fet | Enviament de 100 amb el concepte «Dinar» | Menjar a 2550 (85 %). Cap avís nou. |
| **PR-17** | PR-16 fet | Enviament de 500 amb el concepte «Sopar», i després un altre de 100 | Menjar a 3050: un `budget_exceeded`, «Has superat el pressupost de Menjar: 30,50 € de 30,00 €.». El segon enviament no n'envia cap més. |
| **PR-18** | Seed | `POST /api/budgets/leisure` amb 900, i `POST /api/movements/mov-29/category` amb `{ "category": "leisure" }` | Oci passa de 0 a 1000 (111 %): només un `budget_exceeded`, «Has superat el pressupost d'Oci: 10,00 € de 9,00 €.», i cap `budget_warning`. Una despesa d'Oci després no envia el `budget_warning`. |
| **PR-19** | PR-15 fet | `POST /api/budgets/food/delete`, `POST /api/budgets/food` amb 3000 i un enviament de 10 amb «Sopar» | Cap avís nou: el `budget_warning` d'aquest mes ja s'havia enviat. |
| **PR-20** | PR-03 fet | Enviament de 100 amb el concepte «Supermercat» | Compres ja passava del 80 % quan es va posar el pressupost. Ara surt el `budget_warning`: «Has gastat el 80 % del pressupost de Compres: 46,90 € de 50,00 €.». |
| **PR-21** | Seed | `POST /api/budgets/leisure` amb 100, i canviar `mov-11` (Farmàcia, d'octubre) a `leisure` | `200`, i cap avís: la despesa és d'un mes anterior. |
| **PR-22** | Seed | Enviament de 100 amb el concepte «Taxi», sense cap pressupost a Transport | Cap avís de pressupost. |
| **PR-23** | PR-04 fet | `POST /api/topups` amb 1000, i una aportació de 1000 a `pot-01` | Cap avís: no són despeses amb categoria. |
| **PR-24** | PR-02 fet | Enviament de 100001 amb «Sopar» | `422 TRANSFER_LIMIT_EXCEEDED`. No es desa el moviment ni cap avís. |
| **PR-25** | PR-02 fet | Dos enviaments de 100 amb «Sopar» alhora | Menjar a 2550. A la bústia, exactament un `budget_warning`. |
| **PR-26** | PR-15 fet | `POST /api/dev/reset` | Cap pressupost a `GET /api/budgets`. Amb un pressupost nou, l'avís es pot tornar a enviar. |
| **PR-27** | PR-02 fet | Amb el rellotge al `2026-12-01T09:00:00+01:00`, `GET /api/home` | L'usuari guanya +50 XP amb el motiu «Pressupostos complerts a novembre», i la mateixa resposta els porta a `pendingXp.changes` (entrada `budget_month`; com es llegeixen els XP ho diu la T23.1, NV-18). A la bústia no hi ha cap missatge nou. |
| **PR-28** | PR-27 fet | Una altra petició el mateix desembre | Cap XP més. Un altre `GET /api/home` porta `pendingXp.changes` buit. |
| **PR-29** | PR-17 fet | Amb el rellotge al `2026-12-01T09:00:00+01:00`, `GET /api/home` | Cap XP: Menjar va superar el pressupost a novembre. |
| **PR-30** | PR-02 fet | `POST /api/budgets/food/delete` (encara a novembre), i al desembre `GET /api/home` | Cap XP: en acabar novembre no hi havia cap pressupost. |
| **PR-31** | PR-02 i PR-03 fets | Al desembre, `GET /api/home` | Exactament +50 XP, encara que hi hagués dos pressupostos. |
| **PR-32** | PR-02 fet | Amb el rellotge al `2027-01-05T09:00:00+01:00` (cap petició al desembre), `GET /api/home` | +50 XP per novembre i +50 per desembre: el pressupost de Menjar continuava al desembre, i aquell mes no hi ha despeses. |
| **PR-33** | Seed | Usuari 2, al desembre, `GET /api/home` | Cap XP: no tenia cap pressupost. |

### Pantalla (T35.2)

Els imports gastats depenen del dia en què es carrega el seed. Els esperats són els de `GET /api/budgets` aquell mateix dia.

| Id | Què fas | Què has de veure |
|---|---|---|
| **PRP-01** | A «Anàlisi», baixa fins sota el gràfic. | La targeta «Pressupostos del mes». Les categories sense pressupost mostren el nom i «Afegir ›» en lila. |
| **PRP-02** | Toca «Afegir ›» a Menjar. | El diàleg «Pressupost de Menjar», amb «Import mensual» en euros, «Cancel·lar» i «Desar». No hi ha «Treure pressupost». |
| **PRP-03** | Amb l'import buit, mira «Desar». Després escriu `0` i desa. | Primer «Desar» està desactivat. Després surt «L'import ha de ser més gran que 0.». |
| **PRP-04** | Escriu un import més gran que el gastat a Menjar i desa. | Surt «Pressupost desat.». La fila de Menjar mostra «<gastat> / <pressupost> €», la barra i «X % · et queden <la resta>». |
| **PRP-05** | Canvia el pressupost de Menjar a un import una mica per sobre del gastat (entre el 80 % i el 100 %), i després a un per sota. | Primer la barra és taronja. Després és vermella i plena, amb «Has superat el pressupost en <la diferència>». |
| **PRP-06** | Toca la fila de Menjar, i al diàleg toca «Treure pressupost». | El diàleg porta l'import actual i «Treure pressupost» en vermell. Sense preguntar més, surt «Pressupost tret.» i la fila torna a «Afegir ›». |
| **PRP-07** | Obre el diàleg, canvia l'import i tanca'l amb «Cancel·lar». Repeteix-ho amb Esc i amb un clic fora. | El diàleg es tanca i el pressupost no canvia. |
| **PRP-08** | Amb un pressupost posat, toca «‹» per anar al mes anterior. | Es veuen els pressupostos d'aquell mes, però no surt «Afegir ›» i tocar una fila no obre el diàleg. |
| **PRP-09** | Sense connexió, desa un pressupost. Després, amb la simulació d'errors del backend activa (T08.2). | Sota el botó del diàleg surt «No hi ha connexió amb el servidor. Torna-ho a provar.», i després «S'ha produït un error inesperat. Torna-ho a provar més tard.». El pressupost queda com estava. |
| **PRP-10** | Posa a Menjar un pressupost una mica per sobre del gastat i envia diners amb el concepte «Sopar» fins a passar el 80 %. Llegeix la bústia amb `docs/api.http`. | «Has gastat el 80 % del pressupost de Menjar: <gastat> de <pressupost>.». |
| **PRP-11** | Deixa un pressupost sense superar i obre l'app el mes següent. | A Inici, a dalt, l'avís lila «+50 XP · Pressupostos complerts a <mes>» (mockup `US-35-superat`). En tornar a Inici no surt més. A la bústia no hi ha cap avís nou (decisió del PO, 29/11). Com que demana canviar de mes, la regla es prova a PR-27 a PR-33. |

---

## Criteris d'acceptació i proves

| Criteri d'acceptació | Proves |
|---|---|
| US-10 · A dalt de la pantalla «Moviments» hi ha el botó «Filtres», que permet triar una data d'inici i una de final; la llista només mostra els moviments entre aquestes dues dates | M-08, M-09, M-10, M-11, MP-01 |
| US-10 · Als filtres hi ha tres opcions: «Tots», «Ingressos» (en verd) i «Despeses» (en vermell); en triar-ne una, la llista només mostra aquest tipus | M-04, M-05, M-12, MP-02 |
| US-10 · A dalt de tot hi ha una barra de cerca amb el text gris «Cerca per concepte o contacte»; mentre escric, la llista només mostra els moviments que contenen aquest text | M-01, M-02, M-03, M-06, M-07, M-16, MP-03 |
| US-10 · Les dates, el tipus i la cerca es poden fer servir alhora, i el botó «Esborrar filtres» els treu tots i torna a mostrar la llista completa | M-13, M-14, M-18, MP-04, MP-06, MP-07 |
| US-10 · Si cap moviment compleix els filtres, surt el missatge gris «No hi ha resultats» amb el botó «Esborrar filtres» | M-15, M-17, M-19, MP-05 |
| US-11 · En tocar un moviment de la llista s'obre la pantalla «Detall del moviment»: a dalt l'import en gran (en verd amb «+» si és un ingrés, en vermell amb «−» si és una despesa) i a sota, en files, la data i l'hora, l'estat («Completat» o «Pendent»), la contrapart (qui paga o qui cobra) i la referència | F-01, F-02, F-03, F-04, D-01, D-02, D-06, DP-01, DP-02, DP-03 |
| US-11 · Hi ha el botó «Descarregar justificant», que baixa un PDF amb aquestes mateixes dades | D-01, DP-04, DP-08 |
| US-11 · Hi ha l'enllaç «Reportar un problema», que obre un formulari amb el moviment ja indicat i una casella per explicar què passa | I-01, I-02, I-03, I-04, I-08, DP-05, DP-06, DP-07 |
| US-33 · Cada despesa del compte principal té una categoria de la llista fixa: Menjar, Transport, Compres, Casa, Oci i Altres. Els ingressos i les aportacions a guardioles no en tenen | CT-01, CT-07, CT-09, CT-10, CT-11, CT-22, CTP-13 |
| US-33 · La categoria es posa sola amb les paraules clau del concepte (sense distingir majúscules ni accents) | CT-02, CT-04, CT-05, CT-21, CTP-01, CTP-02 |
| US-33 · Si el concepte no té cap paraula clau, la categoria surt de la icona: food → Menjar, transport → Transport, shopping → Compres, i la resta (transfer, other) → Altres | CT-03, CT-06 |
| US-33 · A «Detall del moviment», sota la contrapart, hi ha la fila «Categoria» amb el nom en lila i «▾». En tocar-la s'obre la llista de les 6 categories amb la triada marcada; en triar-ne una es tanca, es desa i surt «Categoria desada.» | CT-12, CT-13, CTP-01, CTP-03, CTP-04 |
| US-33 · Una categoria triada a mà no la torna a canviar la regla automàtica | CT-08, CT-14, CF-08 |
| US-33 · A «Moviments», sota la cerca, hi ha una fila de botons: «Totes» (per defecte) i les 6 categories. En triar-ne una, la llista només mostra les despeses d'aquella categoria, junt amb les dates, el tipus i la cerca de la US-10 | CF-01, CF-02, CF-03, CF-04, CF-07, CTP-07, CTP-08, CTP-09, CTP-12 |
| US-33 · «Esborrar filtres» també torna la categoria a «Totes». Si no hi ha cap moviment que compleixi els filtres surt «No hi ha resultats» | CF-05, CTP-10, CTP-11 |
| US-33 · Error del servidor o de xarxa en desar la categoria: surt el missatge i es queda la que hi havia | CT-15, CT-16, CT-18, CTP-05, CTP-06 |
| US-34 · Al menú ☰ hi ha «Anàlisi», que obre la pantalla «Anàlisi» (capçalera «← Inici» · «Anàlisi») | ANP-01 |
| US-34 · A dalt, la targeta del mes: «‹», el mes i «›». Per defecte, el mes actual. «›» queda desactivat al mes actual i «‹» al cinquè mes anterior | AN-01, AN-02, AN-05, AN-06, ANP-02, ANP-06 |
| US-34 · «Total gastat», l'import en gran i la variació respecte al mes anterior en percentatge enter: en vermell si he gastat més, en verd si menys i en gris «Igual que a …» si és el mateix | AN-01, AN-03, AN-13, ANP-03 |
| US-34 · Gràfic de barres horitzontals: una fila per categoria amb despesa aquell mes, de la que més a la que menys, amb el nom, l'import, la barra lila i a sota el percentatge del total i la variació de la categoria | AN-01, AN-03, AN-14, AN-15, ANP-04 |
| US-34 · En tocar una categoria s'obre «Moviments» amb aquella categoria i les dates del mes ja filtrades | CF-03, ANP-05 |
| US-34 · Un mes sense cap despesa mostra «Aquest mes encara no tens despeses.» | AN-05, AN-08, ANP-07 |
| US-34 · Si el mes anterior no té despeses, en lloc de la variació surt «Sense despeses a …» | AN-04, ANP-08 |
| US-34 · Si no es pot carregar surt «S'ha produït un error inesperat. Torna-ho a provar més tard.» amb el botó «Reintentar» | ANP-09 |
| US-35 · A «Anàlisi», sota el gràfic, la targeta «Pressupostos del mes»: les categories amb pressupost mostren «gastat / pressupost», la barra i «X % · et queden …»; les que no en tenen, «Afegir ›» | PR-01, PR-02, PRP-01, PRP-04 |
| US-35 · La barra és lila fins al 79 %, taronja del 80 % al 100 % i vermella per sobre, amb «Has superat el pressupost en …» | PR-03, PR-04, PR-05, PRP-05 |
| US-35 · «Afegir ›» o tocar una fila amb pressupost obre el diàleg «Pressupost de <categoria>» amb «Import mensual», «Cancel·lar» i «Desar», i «Treure pressupost» si ja en té | PRP-02, PRP-06 |
| US-35 · Import buit: «Desar» desactivat. Import ≤ 0: «L'import ha de ser més gran que 0.» En desar surt «Pressupost desat.»; «Cancel·lar», Esc o clic fora tanquen sense canviar res | PR-02, PR-06, PR-09, PRP-03, PRP-04, PRP-07 |
| US-35 · «Treure pressupost» el treu sense preguntar més, surt «Pressupost tret.» i la fila torna a «Afegir ›» | PR-07, PRP-06 |
| US-35 · Avisos a la bústia en arribar al 80 % i en superar el pressupost, com a màxim una vegada per categoria i mes | PR-15, PR-16, PR-17, PR-18, PR-19, PR-20, PR-22, PRP-10 |
| US-35 · Un mes acabat amb almenys un pressupost i sense superar-ne cap dona +50 XP la propera vegada que obro l'app, amb l'avís «+50 XP · Pressupostos complerts a …» | PR-27, PR-28, PR-29, PR-30, PR-31, PR-32, PR-33, PRP-11 |
| US-35 · Als mesos anteriors els pressupostos es veuen però no es poden canviar | PR-11, PR-12, PRP-08 |
| US-35 · Error del servidor o de xarxa sota el botó del diàleg; el pressupost queda com estava | PR-08, PR-09, PRP-09 |

Proves que no surten d'un criteri, sinó del contracte: F-05 a F-07 (els camps nous a totes les respostes i el saldo amb pendents), M-20 (la Home sense filtres), D-03 a D-05 i D-07 (moviments inexistents, d'altres usuaris i nous), I-05 a I-07, I-09 i I-10 (format, ordre de les validacions i reinici), DP-09 (el botó quan no es pot generar el PDF) i DP-10 (el justificant amb els imports amagats).

Proves de les US-33 a US-35 que no surten d'un criteri, sinó del contracte o dels casos especials: CT-17, CT-19 i CT-20 (moviments inexistents, ordre de les validacions i reinici), CF-06, CF-09 i CF-10 (valor no vàlid, usuari 2 i la Home sense filtres), AN-07, AN-10, AN-11, AN-12 i AN-16 (format del mes, enviaments, ingressos i aportacions, el mes en hora de Madrid i els canvis de divises, P108), AN-09 i ANP-10 (una categoria triada a mà compta a la nova, casos especials de la US-34), PR-10, PR-13 i PR-14 (ordre de les validacions, rang de mesos i usuari 2), i PR-21 i PR-23 a PR-26 (mesos anteriors, ingressos, despesa fallida, dues despeses alhora i reinici). Les proves dels XP (PR-27 a PR-33) llegeixen els XP com digui el contracte de la T23.1 (issue #303).
