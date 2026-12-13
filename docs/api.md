# Contracte de l'API

Contracte compartit entre el backend (FastAPI) i el frontend per a les històries **US-07** (saldo a la pantalla principal), **US-08** (llistat de moviments) i **US-09** (recàrrega de prova) de l'Sprint 0, i **US-01 a US-04** (accés: registre, verificació, inici de sessió i recuperació de contrasenya) de l'Sprint 1.

- Tasques: T07.1 (issue #4) per a l'Sprint 0 i T01.1 (issue #56) per a l'[apartat 8](#8-accés-us-01-a-us-04).
- Qualsevol canvi en aquest contracte es fa amb una PR sobre aquest fitxer, revisada per almenys una persona de backend i una de frontend.
- Els punts nous es marquen amb **[PROPOSTA — pendent de validar]** i s'han de confirmar a la revisió de la PR que els proposa. Quan s'aprova, la marca es treu i el punt queda a l'[apartat 7](#7-propostes-del-contracte).

## Índex

1. [Convencions generals](#1-convencions-generals)
2. [Usuari actual i estat del servei](#2-usuari-actual-i-estat-del-servei)
3. [Objecte `Movement`](#3-objecte-movement)
4. [Endpoints](#4-endpoints)
5. [Errors](#5-errors)
6. [Model intern (no exposat a l'API)](#6-model-intern-no-exposat-a-lapi)
7. [Propostes del contracte](#7-propostes-del-contracte)
8. [Accés (US-01 a US-04)](#8-accés-us-01-a-us-04)
9. [Guardioles (US-17 i US-18)](#9-guardioles-us-17-i-us-18)
10. [Moviments: filtres, detall i informe (US-10 i US-11)](#10-moviments-filtres-detall-i-informe-us-10-i-us-11)
11. [Guardioles: retirar i progrés (US-19 i US-20)](#11-guardioles-retirar-i-progrés-us-19-i-us-20)
12. [Multidivisa: subcomptes i canvi (US-25, US-26 i US-27)](#12-multidivisa-subcomptes-i-canvi-us-25-us-26-i-us-27)
13. [Pagaments: cercar usuaris i enviar diners (US-13 i US-14)](#13-pagaments-cercar-usuaris-i-enviar-diners-us-13-i-us-14)
14. [Sol·licituds de diners (US-15)](#14-sol·licituds-de-diners-us-15)
15. [Sol·licituds rebudes: veure, pagar i rebutjar (US-16, US-39 i US-40)](#15-sol·licituds-rebudes-veure-pagar-i-rebutjar-us-16-us-39-i-us-40)
16. [Dades del compte (US-12)](#16-dades-del-compte-us-12)
17. [Despeses dividides (US-30 i US-31)](#17-despeses-dividides-us-30-i-us-31)
18. [Categories, anàlisi i pressupostos (US-33, US-34 i US-35)](#18-categories-anàlisi-i-pressupostos-us-33-us-34-i-us-35)
19. [Aportació automàtica (US-21 i US-41)](#19-aportació-automàtica-us-21-i-us-41)
20. [XP, nivells i historial (US-23 i US-24)](#20-xp-nivells-i-historial-us-23-i-us-24)
21. [Pagaments en divisa i client premium (US-28, US-42 i US-29)](#21-pagaments-en-divisa-i-client-premium-us-28-us-42-i-us-29)
22. [Perfil, contrasenya i notificacions (US-36, US-37 i US-38)](#22-perfil-contrasenya-i-notificacions-us-36-us-37-i-us-38)
23. [Guardioles compartides (US-32)](#23-guardioles-compartides-us-32)

---

## 1. Convencions generals

### Rutes i format

- Totes les rutes comencen per `/api`.
- Les peticions i les respostes són JSON en UTF-8 (`Content-Type: application/json`).
- Les claus JSON van en **camelCase** (`totalSaved`, `lastMovements`, `nextOffset`, `remainingToday`).

### Imports

- Tots els imports són **enters en cèntims**. Exemple: 500 € = `50000`; 1.250,50 € = `125050`.
- L'`amount` d'un moviment és **sempre positiu**. El sentit (entrada o sortida de diners) el dona el camp `type` (`income` / `expense`), mai el signe.
- El frontend és qui converteix els cèntims a euros per mostrar-los (p. ex. `125050` → «1.250,50 €»).

### Dates

- Format ISO 8601 **amb desplaçament horari**. Exemple: `2026-10-12T22:14:00+02:00`.
- El desplaçament és el de la zona `Europe/Madrid`: `+02:00` a l'horari d'estiu i `+01:00` a l'horari d'hivern.
- Precisió de segons, sense fraccions de segon.

### Què vol dir "avui"

"Avui" és el **dia natural a la zona `Europe/Madrid`**: de les 00:00:00 a les 23:59:59 hora de Madrid, sigui quina sigui la zona horària del servidor o del client.

### Límits de recàrrega (US-09)

| Límit | Valor | Equivalent |
|---|---|---|
| Màxim per recàrrega | `50000` | 500,00 € |
| Màxim per dia natural (suma de recàrregues d'avui) | `100000` | 1.000,00 € |

Recarregar **exactament** el màxim (500 € en una recàrrega o 1.000 € en un dia) està permès.

---

## 2. Usuari actual i estat del servei

### Capçalera `X-User-Id`

> **Sprint 1.** Amb el login, l'usuari surt del token de sessió (`Authorization: Bearer`, [apartat 8.2](#82-sessió)). Aquesta capçalera només es manté com a eina de desenvolupament i de tests mentre la variable `ALLOW_X_USER_ID` estigui activada; l'[apartat 8.2](#transició-des-dx-user-id) explica l'ordre en què es resol l'usuari. Les regles següents descriuen el comportament amb la capçalera activada.

A l'Sprint 0 no hi ha login. L'usuari de cada petició es resol així:

- `X-User-Id` és **opcional**.
- Sense la capçalera, el backend fa servir l'**usuari 1**.
- Amb `X-User-Id: 2`, el backend fa servir l'**usuari 2**, que té un compte **sense moviments ni guardioles**. Serveix per provar els estats buits.
- Amb un valor **no vàlid** (no numèric, buit, o número d'un usuari que no existeix), qualsevol endpoint que resolgui l'usuari retorna `422 VALIDATION_ERROR` sense `details`. Exemples: `X-User-Id: abc`, `X-User-Id: 99`. `GET /api/health` no resol l'usuari i continua tornant `200`.

```http
GET /api/home HTTP/1.1
X-User-Id: 2
```

> Aquesta capçalera és una eina de desenvolupament, **no** un mecanisme d'autenticació. Quan hi hagi login, l'usuari sortirà de la sessió i la capçalera desapareixerà.

### `GET /api/health`

Comprova que el backend està en marxa. No fa servir la capçalera `X-User-Id`.

**Resposta `200`:** `{ status }`

| Camp | Tipus | Descripció |
|---|---|---|
| `status` | string | Sempre `"ok"` quan el backend respon. |

**Resposta:**

```json
{
  "status": "ok"
}
```

---

## 3. Objecte `Movement`

Representa un moviment del compte principal. És el mateix objecte a `GET /api/home`, `GET /api/movements`, `POST /api/topups`, `POST /api/pots/{potId}/contributions` ([apartat 9.4](#94-post-apipotspotidcontributions)) i `POST /api/transfers` ([apartat 13.4](#134-post-apitransfers)).

| Camp | Tipus | Notes |
|---|---|---|
| `id` | string | Identificador opac. El frontend no l'ha d'interpretar. És un string, per no dependre de l'emmagatzematge. |
| `amount` | integer | Cèntims, sempre `> 0`. |
| `concept` | string | Text que es mostra a l'usuari. A les recàrregues val `"Recàrrega"`. |
| `date` | string | ISO 8601 amb desplaçament (vegeu l'[apartat 1](#dates)). |
| `type` | `"income"` \| `"expense"` | `income`: entren diners. `expense`: surten diners. |
| `icon` | string | Un dels valors de la llista tancada següent. |
| `counterparty` | string \| `null` | Qui paga o qui cobra. La clau sempre hi és; val `null` quan no n'hi ha. Vegeu l'[apartat 10.1](#101-camps-nous-de-movement). |
| `status` | `"completed"` \| `"pending"` | La pantalla mostra «Completat» o «Pendent». Vegeu l'[apartat 10.1](#101-camps-nous-de-movement). |
| `reference` | string | Referència única i opaca, generada pel backend. Vegeu l'[apartat 10.1](#101-camps-nous-de-movement). |
| `category` | string \| `null` | Categoria de la despesa (US-33), o `null` als ingressos i a les aportacions a guardioles. La clau sempre hi és. Vegeu l'[apartat 18.2](#182-camp-nou-category-de-movement). |

Valors d'`icon` (llista tancada):

| Valor | Ús |
|---|---|
| `topup` | Recàrrega de prova |
| `salary` | Nòmina |
| `transfer` | Transferència |
| `shopping` | Compres |
| `food` | Menjar i restaurants |
| `transport` | Transport |
| `savings` | Aportació a una guardiola ([apartat 9.4](#94-post-apipotspotidcontributions)) o retirada d'una guardiola ([apartat 11.2](#112-post-apipotspotidwithdrawals)) |
| `other` | Qualsevol altre moviment |

Exemple:

```json
{
  "id": "mov-20",
  "amount": 2350,
  "concept": "Restaurant La Plaça",
  "date": "2026-10-11T21:15:00+02:00",
  "type": "expense",
  "icon": "food",
  "counterparty": null,
  "status": "completed",
  "reference": "EVT-000020"
}
```

> El camp intern `kind` **no forma part de l'API**: cap resposta l'inclou. Vegeu l'[apartat 6](#6-model-intern-no-exposat-a-lapi).

---

## 4. Endpoints

| Mètode i ruta | Èxit | Història |
|---|---|---|
| `GET /api/home` | `200` | US-07 |
| `GET /api/movements` | `200` | US-08 |
| `POST /api/topups` | `201` | US-09 |
| `POST /api/dev/reset` | `200` | T09.6 |
| `POST /api/auth/register` | `201` | US-01 · [8.5](#85-post-apiauthregister) |
| `POST /api/auth/verify` | `200` | US-02 · [8.6](#86-post-apiauthverify) |
| `POST /api/auth/resend-code` | `200` | US-02 · [8.7](#87-post-apiauthresend-code) |
| `POST /api/auth/login` | `200` | US-03 · [8.8](#88-post-apiauthlogin) |
| `POST /api/auth/logout` | `200` | US-03 · [8.9](#89-post-apiauthlogout) |
| `POST /api/auth/forgot-password` | `200` | US-04 · [8.10](#810-post-apiauthforgot-password) |
| `POST /api/auth/reset-password` | `200` | US-04 · [8.11](#811-post-apiauthreset-password) |
| `GET /api/dev/outbox` | `200` | US-02 a US-04 · [8.12](#812-get-apidevoutbox) |
| `GET /api/pots` | `200` | US-17 · [9.2](#92-get-apipots) |
| `POST /api/pots` | `201` | US-17 · [9.3](#93-post-apipots) |
| `POST /api/pots/{potId}/contributions` | `201` | US-18 · [9.4](#94-post-apipotspotidcontributions) |
| `GET /api/pots/{potId}/movements` | `200` | US-18 · [9.5](#95-get-apipotspotidmovements) |
| `GET /api/movements/{movementId}` | `200` | US-11 · [10.3](#103-get-apimovementsmovementid) |
| `POST /api/movements/{movementId}/reports` | `201` | US-11 · [10.4](#104-post-apimovementsmovementidreports) |
| `GET /api/subaccounts` | `200` | US-25 · [12.3](#123-get-apisubaccounts) |
| `POST /api/subaccounts` | `201` | US-25 · [12.4](#124-post-apisubaccounts) |
| `POST /api/subaccounts/{subaccountId}/delete` | `200` | US-26 · [12.5](#125-post-apisubaccountssubaccountiddelete) |
| `GET /api/subaccounts/{subaccountId}/movements` | `200` | US-26 · [12.6](#126-get-apisubaccountssubaccountidmovements) |
| `POST /api/exchanges` | `201` | US-27 · [12.7](#127-post-apiexchanges) |
| `GET /api/users` | `200` | US-13 · [13.2](#132-get-apiusers) |
| `GET /api/users/{userId}` | `200` | US-13 · [13.3](#133-get-apiusersuserid) |
| `POST /api/transfers` | `201` | US-14 · [13.4](#134-post-apitransfers) |
| `GET /api/transfers/limit` | `200` | US-14 · [13.5](#get-apitransferslimit) |
| `POST /api/money-requests` | `201` | US-15 · [14.2](#142-post-apimoney-requests) |
| `GET /api/money-requests` | `200` | US-15 · [14.3](#143-get-apimoney-requests) |
| `POST /api/money-requests/{requestId}/cancel` | `200` | US-15 · [14.4](#144-post-apimoney-requestsrequestidcancel) |
| `GET /api/money-requests/received` | `200` | US-16 · [15.2](#152-get-apimoney-requestsreceived) |
| `POST /api/money-requests/{requestId}/pay` | `201` | US-39 · [15.3](#153-post-apimoney-requestsrequestidpay) |
| `POST /api/money-requests/{requestId}/reject` | `200` | US-40 · [15.4](#154-post-apimoney-requestsrequestidreject) |
| `GET /api/account` | `200` | US-12 · [16.1](#161-get-apiaccount) |
| `POST /api/dev/incoming-transfers` | `201` | US-12 · [16.3](#163-post-apidevincoming-transfers) |
| `POST /api/split-expenses` | `201` | US-30 · [17.2](#172-post-apisplit-expenses) |
| `GET /api/split-expenses` | `200` | US-31 · [17.3](#173-get-apisplit-expenses) |
| `GET /api/split-expenses/{splitId}` | `200` | US-31 · [17.4](#174-get-apisplit-expensessplitid) |
| `POST /api/split-expenses/{splitId}/parts/{userId}/resend` | `201` | US-31 · [17.5](#175-post-apisplit-expensessplitidpartsuseridresend) |
| `POST /api/movements/{movementId}/category` | `200` | US-33 · [18.3](#183-post-apimovementsmovementidcategory) |
| `GET /api/analysis` | `200` | US-34 · [18.5](#185-get-apianalysis) |
| `GET /api/budgets` | `200` | US-35 · [18.6](#186-objecte-budget-i-get-apibudgets) |
| `POST /api/budgets/{category}` | `200` | US-35 · [18.7](#187-post-apibudgetscategory-i-post-apibudgetscategorydelete) |
| `POST /api/budgets/{category}/delete` | `200` | US-35 · [18.7](#187-post-apibudgetscategory-i-post-apibudgetscategorydelete) |
| `GET /api/pots/{potId}/auto-contribution` | `200` | US-21 · [19.2](#192-get-apipotspotidauto-contribution) |
| `POST /api/pots/{potId}/auto-contribution` | `201` | US-21 · [19.3](#193-post-apipotspotidauto-contribution) |
| `POST /api/pots/{potId}/auto-contribution/pause` | `200` | US-41 · [19.4](#194-pausar-i-reprendre) |
| `POST /api/pots/{potId}/auto-contribution/resume` | `200` | US-41 · [19.4](#194-pausar-i-reprendre) |
| `POST /api/pots/{potId}/auto-contribution/edit` | `200` | US-41 · [19.5](#195-editar-i-eliminar) |
| `POST /api/pots/{potId}/auto-contribution/delete` | `200` | US-41 · [19.5](#195-editar-i-eliminar) |
| `GET /api/xp` | `200` | US-24 · [20.6](#206-get-apixp) |
| `GET /api/xp/history` | `200` | US-24 · [20.7](#207-get-apixphistory) |
| `GET /api/transfers/quote` | `200` | US-28 i US-42 · [21.2](#212-get-apitransfersquote) |
| `POST /api/transfers` amb `currency` | `201` | US-28 i US-42 · [21.3](#213-post-apitransfers-amb-divisa) |
| `GET /api/exchanges/quote` | `200` | US-29 · [21.8](#218-get-apiexchangesquote) |
| `GET /api/profile` | `200` | US-36 · [22.1](#221-objecte-profile-i-get-apiprofile) |
| `POST /api/profile` | `200` | US-36 · [22.2](#222-post-apiprofile) |
| `POST /api/profile/identifier/code` | `200` | US-36 · [22.3](#223-post-apiprofileidentifiercode) |
| `POST /api/profile/identifier` | `200` | US-36 · [22.4](#224-post-apiprofileidentifier) |
| `POST /api/profile/password` | `200` | US-37 · [22.5](#225-post-apiprofilepassword) |
| `GET /api/profile/notifications` | `200` | US-38 · [22.6](#get-apiprofilenotifications) |
| `POST /api/profile/notifications` | `200` | US-38 · [22.6](#post-apiprofilenotifications) |
| `POST /api/pots/{potId}/accept` | `200` | US-32 · [23.5](#235-acceptar-i-rebutjar) |
| `POST /api/pots/{potId}/reject` | `200` | US-32 · [23.5](#235-acceptar-i-rebutjar) |
| `POST /api/pots/{potId}/leave` | `200` | US-32 · [23.7](#237-post-apipotspotidleave) |

A partir de la T03.1, `GET /api/home`, `GET /api/movements` i `POST /api/topups` són **rutes protegides**: necessiten una sessió ([apartat 8.2](#82-sessió)).

`GET /api/movements` accepta també els filtres de US-10 ([apartat 10.2](#102-filtres-de-get-apimovements)) i el de categoria de US-33 ([apartat 18.4](#184-filtre-category-a-get-apimovements)).

Els exemples d'aquest apartat fan servir les mateixes dades fictícies de l'usuari 1. Les dades reals són les del seed (T07.3).

### 4.1 `GET /api/home`

Resum de la pantalla principal (US-07).

**Resposta `200`:** `{ balance, totalSaved, lastMovements }`

| Camp | Tipus | Descripció |
|---|---|---|
| `balance` | integer | Saldo del compte principal, en cèntims. |
| `totalSaved` | integer | Suma dels saldos de **totes** les guardioles de l'usuari, en cèntims. `0` si no en té. |
| `lastMovements` | `Movement[]` | Els **5 moviments més recents**, del més recent al més antic. Pot tenir menys de 5 elements o ser una llista buida. Coincideix amb els 5 primers de `GET /api/movements`. |

**Petició:**

```http
GET /api/home HTTP/1.1
```

**Resposta:**

```json
{
  "balance": 125050,
  "totalSaved": 30000,
  "lastMovements": [
    {
      "id": "mov-20",
      "amount": 2350,
      "concept": "Restaurant La Plaça",
      "date": "2026-10-11T21:15:00+02:00",
      "type": "expense",
      "icon": "food",
      "counterparty": null,
      "status": "completed",
      "reference": "EVT-000020"
    },
    {
      "id": "mov-19",
      "amount": 4590,
      "concept": "Supermercat",
      "date": "2026-10-10T18:42:00+02:00",
      "type": "expense",
      "icon": "shopping",
      "counterparty": null,
      "status": "completed",
      "reference": "EVT-000019"
    },
    {
      "id": "mov-18",
      "amount": 1200,
      "concept": "Bitllet de tren",
      "date": "2026-10-09T08:05:00+02:00",
      "type": "expense",
      "icon": "transport",
      "counterparty": null,
      "status": "completed",
      "reference": "EVT-000018"
    },
    {
      "id": "mov-17",
      "amount": 180000,
      "concept": "Nòmina d'octubre",
      "date": "2026-10-01T09:00:00+02:00",
      "type": "income",
      "icon": "salary",
      "counterparty": "Empresa Demo SL",
      "status": "completed",
      "reference": "EVT-000017"
    },
    {
      "id": "mov-16",
      "amount": 5000,
      "concept": "Transferència rebuda",
      "date": "2026-09-28T13:20:00+02:00",
      "type": "income",
      "icon": "transfer",
      "counterparty": "Marta Puig",
      "status": "completed",
      "reference": "EVT-000016"
    }
  ]
}
```

Amb l'usuari 2 (`X-User-Id: 2`), `totalSaved` és `0` i `lastMovements` és `[]`. El valor de `balance` és el que fixi el seed.

> Des de l'Sprint 3, la resposta també porta `xp`, els XP i el nivell de l'usuari (US-24, [20.8](#208-efecte-sobre-altres-rutes)).

### 4.2 `GET /api/movements`

Llistat paginat de tots els moviments de l'usuari (US-08), pensat per a l'scroll infinit.

**Paràmetres de consulta:**

| Paràmetre | Tipus | Per defecte | Rang vàlid |
|---|---|---|---|
| `offset` | integer | `0` | `≥ 0` |
| `limit` | integer | `20` | `1`–`50` |
| `dateFrom`, `dateTo`, `type`, `q` | — | Sense filtre | Filtres opcionals de US-10. Vegeu l'[apartat 10.2](#102-filtres-de-get-apimovements). |
| `category` | — | Sense filtre | Filtre opcional de US-33. Vegeu l'[apartat 18.4](#184-filtre-category-a-get-apimovements). |

- Un `offset` negatiu, un `limit` fora de rang o un valor que no sigui enter retorna `422 VALIDATION_ERROR`.
- Un `offset` igual o més gran que el nombre total de moviments **no** és un error: retorna `200` amb `items: []` i `nextOffset: null`.

**Resposta `200`:** `{ items, nextOffset }`

| Camp | Tipus | Descripció |
|---|---|---|
| `items` | `Movement[]` | Com a màxim `limit` moviments, del més recent al més antic. |
| `nextOffset` | integer \| `null` | `offset + items.length` si encara queden moviments després d'aquesta pàgina. `null` si s'ha arribat al final. |

- El frontend continua demanant pàgines amb `offset = nextOffset` fins que rep `null`.
- Ordre: per `date` descendent. Si dos moviments tenen la mateixa `date`, va primer el que s'ha creat més tard, perquè l'ordre sigui estable entre pàgines.

**Petició (primera pàgina):**

```http
GET /api/movements?offset=0&limit=3 HTTP/1.1
```

**Resposta:**

```json
{
  "items": [
    {
      "id": "mov-20",
      "amount": 2350,
      "concept": "Restaurant La Plaça",
      "date": "2026-10-11T21:15:00+02:00",
      "type": "expense",
      "icon": "food",
      "counterparty": null,
      "status": "completed",
      "reference": "EVT-000020"
    },
    {
      "id": "mov-19",
      "amount": 4590,
      "concept": "Supermercat",
      "date": "2026-10-10T18:42:00+02:00",
      "type": "expense",
      "icon": "shopping",
      "counterparty": null,
      "status": "completed",
      "reference": "EVT-000019"
    },
    {
      "id": "mov-18",
      "amount": 1200,
      "concept": "Bitllet de tren",
      "date": "2026-10-09T08:05:00+02:00",
      "type": "expense",
      "icon": "transport",
      "counterparty": null,
      "status": "completed",
      "reference": "EVT-000018"
    }
  ],
  "nextOffset": 3
}
```

**Petició (última pàgina, suposant que l'usuari té 20 moviments en total):**

```http
GET /api/movements?offset=18&limit=20 HTTP/1.1
```

**Resposta:**

```json
{
  "items": [
    {
      "id": "mov-02",
      "amount": 3999,
      "concept": "Botiga de roba",
      "date": "2026-09-03T17:10:00+02:00",
      "type": "expense",
      "icon": "shopping",
      "counterparty": null,
      "status": "completed",
      "reference": "EVT-000002"
    },
    {
      "id": "mov-01",
      "amount": 100000,
      "concept": "Ingrés inicial",
      "date": "2026-09-01T10:00:00+02:00",
      "type": "income",
      "icon": "other",
      "counterparty": null,
      "status": "completed",
      "reference": "EVT-000001"
    }
  ],
  "nextOffset": null
}
```

**Usuari sense moviments** (`X-User-Id: 2`), estat buit de US-08:

```json
{
  "items": [],
  "nextOffset": null
}
```

### 4.3 `POST /api/topups`

Recàrrega de prova simulada (US-09). No demana dades de targeta i s'aprova automàticament si compleix els límits.

**Cos de la petició:** `{ amount }`

| Camp | Tipus | Descripció |
|---|---|---|
| `amount` | integer | Import de la recàrrega en cèntims. Obligatori. |

`amount` ha de ser un **enter JSON**. Valors com `"500"` (string) o `500.5` (decimal) retornen `422 VALIDATION_ERROR`. També `500.0` es considera no vàlid.

**Resposta `201`:** `{ balance, movement }`

| Camp | Tipus | Descripció |
|---|---|---|
| `balance` | integer | Saldo **nou** del compte principal, en cèntims. |
| `movement` | `Movement` | El moviment creat, amb `type: "income"`, `concept: "Recàrrega"`, `icon: "topup"`, `amount` igual a l'import recarregat i `date` igual al moment de la recàrrega. |

El frontend pot fer servir aquest `balance` per actualitzar la pantalla principal sense tornar a demanar `GET /api/home` (US-07, criteri 4).

**Ordre de les validacions.** S'aturen al primer error:

1. Format del cos: falta `amount` o no és un enter → `VALIDATION_ERROR`.
2. Límits per recàrrega: `amount ≤ 0` → `INVALID_AMOUNT`; `amount > 50000` → `AMOUNT_OVER_LIMIT`.
3. Límit diari: recàrregues d'avui + `amount > 100000` → `DAILY_LIMIT_EXCEEDED`, amb `details.remainingToday = max(0, 100000 − recàrregues d'avui)`.

Per exemple, una recàrrega de `60000` sempre retorna `AMOUNT_OVER_LIMIT`, encara que també superi el límit diari.

**Regles:**

- Si hi ha un error, **no es modifica res**: ni el saldo ni els moviments.
- Les recàrregues **no modifiquen l'XP** de l'usuari (US-09, criteri 6).

**Petició:**

```http
POST /api/topups HTTP/1.1
Content-Type: application/json

{
  "amount": 50000
}
```

**Resposta `201`** (saldo anterior: `125050`):

```json
{
  "balance": 175050,
  "movement": {
    "id": "mov-21",
    "amount": 50000,
    "concept": "Recàrrega",
    "date": "2026-10-12T22:14:00+02:00",
    "type": "income",
    "icon": "topup",
    "counterparty": null,
    "status": "completed",
    "reference": "EVT-000021"
  }
}
```

**Exemple de límit diari.** Avui l'usuari ja ha recarregat `90000` (900,00 €), per exemple amb una recàrrega de `50000` i una de `40000`:

| Petició | Resultat |
|---|---|
| `{ "amount": 10000 }` | `201`. El total d'avui arriba just a `100000`, que està permès. |
| `{ "amount": 10001 }` | `422 DAILY_LIMIT_EXCEEDED` amb `details.remainingToday = 10000`. |

```json
{
  "code": "DAILY_LIMIT_EXCEEDED",
  "message": "Has superat el límit diari de recàrrega. Avui encara pots recarregar 100,00 €.",
  "details": { "remainingToday": 10000 }
}
```

### 4.4 `POST /api/dev/reset`

Eina de **desenvolupament** (T09.6), com la capçalera `X-User-Id`. **No l'usa el frontend**: serveix per provar l'API manualment, p. ex. amb la col·lecció [`docs/api.http`](api.http).

L'Sprint 0 manté les dades **en memòria** i les carrega del seed a l'arrencada. Aquest endpoint **restaura les dades inicials sense reiniciar el servidor**, de manera que es puguin reproduir seqüències amb estat (p. ex. el límit diari de recàrrega) des de zero.

Només existeix si la variable d'entorn `ENABLE_DEV_ROUTES` no és `false` (per defecte, sí). Al desplegament (TR06.1) està desactivada: la ruta no es registra i respon com qualsevol ruta inexistent, `500 INTERNAL_ERROR` (§5).

> **Sprint 1.** Amb `STORAGE=firestore` (P20, [apartat 8.13](#813-model-intern-de-laccés)), aquest endpoint esborra les col·leccions de Firestore i hi torna a escriure el seed. Per això només es pot fer servir amb l'**emulador de Firebase** o el projecte de desenvolupament, **mai** amb les dades del desplegament.

- **Cos de la petició:** cap.
- **Resposta `200`:** `{ status }`

| Camp | Tipus | Descripció |
|---|---|---|
| `status` | string | Sempre `"ok"` quan el reinici s'ha fet. |

**Petició:**

```http
POST /api/dev/reset HTTP/1.1
```

**Resposta:**

```json
{
  "status": "ok"
}
```

---

## 5. Errors

### Format

Totes les respostes d'error tenen aquest format:

```json
{
  "code": "CODI_ESTABLE",
  "message": "Text en català pensat per a persones.",
  "details": {}
}
```

| Camp | Tipus | Descripció |
|---|---|---|
| `code` | string | Codi estable de la taula següent. |
| `message` | string | Text en català per mostrar a l'usuari. |
| `details` | object | **Opcional.** Dades addicionals de l'error. Quan un error no en té, la clau `details` no apareix a la resposta. |

> El frontend decideix què fa a partir del **`code`** (i de `details`), **mai** a partir del text de `message`. Els textos de `message` d'aquest document són orientatius i el backend els pot ajustar sense trencar el contracte.

### Taula de codis

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `INVALID_AMOUNT` | 422 | `amount ≤ 0`, a una recàrrega, a una aportació a una guardiola ([9.4](#94-post-apipotspotidcontributions)) o a una retirada ([11.2](#112-post-apipotspotidwithdrawals)) | — |
| `AMOUNT_OVER_LIMIT` | 422 | `amount > 50000` | — |
| `DAILY_LIMIT_EXCEEDED` | 422 | Recàrregues d'avui + `amount > 100000` | `{ remainingToday }` (cèntims) |
| `VALIDATION_ERROR` | 422 | Paràmetres o cos mal formats: falta `amount`, no és un enter, `offset`/`limit` fora de rang, o filtres del llistat no vàlids (data mal formada, `type` desconegut o `dateFrom` posterior a `dateTo`, [10.2](#102-filtres-de-get-apimovements)) | — |
| `INTERNAL_ERROR` | 500 | Error inesperat, inclosos els que simula T08.2 | — |

Codis de l'accés (Sprint 1, [apartat 8](#8-accés-us-01-a-us-04)):

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `UNAUTHENTICATED` | 401 | Ruta protegida sense token, o amb un token desconegut o ja tancat. També `GET /api/dev/outbox` sense la clau correcta quan `DEV_OUTBOX_KEY` està definida ([8.12](#812-get-apidevoutbox)) | — |
| `SESSION_EXPIRED` | 401 | La sessió ha passat 5 minuts sense activitat | — |
| `WEAK_PASSWORD` | 422 | La contrasenya no compleix la política ([8.4](#84-política-de-contrasenya)) | — |
| `ALREADY_REGISTERED` | 409 | L'email o el telèfon ja té un compte | — |
| `INVALID_CODE` | 422 | Codi de verificació incorrecte | — |
| `CODE_EXPIRED` | 422 | Codi de verificació caducat (10 minuts) | — |
| `TOO_MANY_ATTEMPTS` | 429 | 5 codis de verificació incorrectes: cal demanar-ne un de nou | — |
| `INVALID_CREDENTIALS` | 401 | Login amb dades incorrectes, sense dir quina falla | — |
| `ACCOUNT_LOCKED` | 423 | Compte bloquejat 15 minuts després de 5 errors de login seguits | `{ lockedUntil }` (data ISO 8601) |
| `ACCOUNT_NOT_VERIFIED` | 403 | Login correcte d'un compte encara pendent de verificació | — |
| `RESET_LINK_EXPIRED` | 422 | Enllaç de recuperació caducat, ja usat o desconegut | — |

> Fins a l'Sprint 0 tots els errors eren `422` o `500`. Els codis d'accés fan servir també `401`, `403`, `409`, `423` i `429`, i els recursos que no existeixen (p. ex. una guardiola) fan servir `404`. El frontend continua decidint només amb el `code`: l'`apiClient` ja propaga qualsevol cos d'error del contracte, sigui quin sigui l'estat HTTP.

> Qualsevol ruta o mètode no definit es tracta com a error inesperat i retorna `500 INTERNAL_ERROR` (mateix cos que `INTERNAL_ERROR`).

Codis de l'estalvi (Sprint 1, [apartat 9](#9-guardioles-us-17-i-us-18)):

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `INVALID_POT_NAME` | 422 | El nom de la guardiola és buit o només té espais | — |
| `INVALID_TARGET` | 422 | L'objectiu de la guardiola és `≤ 0` | — |
| `INSUFFICIENT_BALANCE` | 422 | L'aportació supera el saldo del compte principal | — |
| `POT_NOT_FOUND` | 404 | La guardiola no existeix o és d'un altre usuari | — |

Codis dels moviments (Sprint 1, [apartat 10](#10-moviments-filtres-detall-i-informe-us-10-i-us-11)):

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `MOVEMENT_NOT_FOUND` | 404 | El moviment no existeix o és d'un altre usuari | — |
| `INVALID_DESCRIPTION` | 422 | La descripció de l'informe és buida, només té espais o passa de 500 caràcters | — |

Codis de retirar i progrés (Sprint 2, [apartat 11](#11-guardioles-retirar-i-progrés-us-19-i-us-20)):

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `INSUFFICIENT_POT_BALANCE` | 422 | La retirada supera el saldo de la guardiola | — |

Codis de multidivisa (Sprint 2, [apartat 12](#12-multidivisa-subcomptes-i-canvi-us-25-us-26-i-us-27)):

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `CURRENCY_NOT_SUPPORTED` | 422 | La divisa d'un subcompte nou no és a la llista ([12.1](#121-divises-i-tipus-de-canvi)) | — |
| `CURRENCY_EXISTS` | 422 | L'usuari ja té un compte en aquesta divisa | — |
| `SUBACCOUNT_NOT_FOUND` | 404 | El subcompte no existeix o és d'un altre usuari, o el canvi fa servir una divisa que no és un compte de l'usuari | — |
| `MAIN_ACCOUNT_NOT_DELETABLE` | 422 | Es vol eliminar el compte en euros | — |
| `SUBACCOUNT_NOT_EMPTY` | 422 | Es vol eliminar un subcompte amb el saldo diferent de 0 | — |
| `SAME_CURRENCY` | 422 | L'origen i el destí d'un canvi són la mateixa divisa | — |
| `AMOUNT_TOO_SMALL` | 422 | L'import d'un canvi, convertit, no arriba a una unitat menor del destí | — |

- `INVALID_AMOUNT` i `INSUFFICIENT_BALANCE` també valen per al canvi ([12.7](#127-post-apiexchanges)): `amount ≤ 0`, o l'import més la comissió supera el saldo de l'origen.

Codis dels pagaments (Sprint 2, [apartat 13](#13-pagaments-cercar-usuaris-i-enviar-diners-us-13-i-us-14)):

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `RECIPIENT_NOT_FOUND` | 404 | El destinatari no existeix o està pendent de verificar ([13.3](#133-get-apiusersuserid), [13.4](#134-post-apitransfers)) | — |
| `SELF_TRANSFER` | 422 | Enviar-se diners a un mateix | — |
| `TRANSFER_LIMIT_EXCEEDED` | 422 | Enviat avui + `amount > 100000` ([13.5](#135-límit-diari-denviament)) | `{ remainingToday }` (cèntims) |

`INSUFFICIENT_BALANCE` i `INVALID_AMOUNT` també surten a `POST /api/transfers`, amb el mateix significat.

Codis de les sol·licituds (Sprint 2, [apartat 14](#14-sol·licituds-de-diners-us-15)):

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `SELF_REQUEST` | 422 | Demanar-se diners a un mateix | — |
| `INVALID_CONCEPT` | 422 | El concepte d'una sol·licitud és buit o passa de 140 caràcters | — |
| `REQUEST_NOT_FOUND` | 404 | La sol·licitud no existeix, ja s'ha cancel·lat o és d'un altre usuari. També en pagar-ne o rebutjar-ne una que no és rebuda per l'usuari de la sessió ([15.3](#153-post-apimoney-requestsrequestidpay), [15.4](#154-post-apimoney-requestsrequestidreject)) | — |
| `REQUEST_NOT_PENDING` | 422 | Cancel·lar, pagar o rebutjar una sol·licitud que ja no és pendent | — |

`RECIPIENT_NOT_FOUND`, `INVALID_AMOUNT` i `AMOUNT_OVER_LIMIT` (amb el límit d'1.000.000,00 €) també surten a `POST /api/money-requests`, i a l'eina de desenvolupament `POST /api/dev/incoming-transfers` ([16.3](#163-post-apidevincoming-transfers)). `INSUFFICIENT_BALANCE` i `TRANSFER_LIMIT_EXCEEDED` també surten en pagar una sol·licitud ([15.3](#153-post-apimoney-requestsrequestidpay)).

Codis de les despeses dividides (Sprint 3, [apartat 17](#17-despeses-dividides-us-30-i-us-31)):

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `INVALID_SHARE` | 422 | Alguna part d'una despesa dividida, o la meva, és `≤ 0` | — |
| `SHARES_DO_NOT_MATCH` | 422 | Les parts d'una despesa dividida no sumen el total | — |
| `SPLIT_NOT_FOUND` | 404 | La despesa dividida no existeix o és d'un altre usuari | — |
| `PART_NOT_FOUND` | 404 | L'usuari no és cap dels participants de la despesa | — |
| `PART_NOT_RESENDABLE` | 422 | «Tornar a enviar» una part que no està rebutjada ni caducada | — |

`VALIDATION_ERROR`, `RECIPIENT_NOT_FOUND`, `SELF_REQUEST`, `INVALID_AMOUNT`, `AMOUNT_OVER_LIMIT` i `INVALID_CONCEPT` també surten a `POST /api/split-expenses`.

Codis de les categories i els pressupostos (Sprint 3, [apartat 18](#18-categories-anàlisi-i-pressupostos-us-33-us-34-i-us-35)):

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `CATEGORY_NOT_ALLOWED` | 422 | Canviar la categoria d'un ingrés o d'una aportació a una guardiola ([18.3](#183-post-apimovementsmovementidcategory)) | — |

`INVALID_AMOUNT` també surt a `POST /api/budgets/{category}`, i `VALIDATION_ERROR`, quan `category` o `month` no són vàlids ([18.10](#1810-errors)).

Codis de l'aportació automàtica (Sprint 3, [apartat 19](#19-aportació-automàtica-us-21-i-us-41)):

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `AUTO_CONTRIBUTION_EXISTS` | 409 | Programar una aportació automàtica a una guardiola que ja en té una | — |
| `AUTO_CONTRIBUTION_NOT_FOUND` | 404 | Pausar, reprendre, editar o eliminar l'aportació automàtica d'una guardiola que no en té cap | — |

`VALIDATION_ERROR`, `POT_NOT_FOUND` i `INVALID_AMOUNT` també surten a les rutes de l'aportació automàtica.

Codis dels pagaments en divisa (Sprint 3, [apartat 21](#21-pagaments-en-divisa-i-client-premium-us-28-us-42-i-us-29)):

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `INSUFFICIENT_SUBACCOUNT_BALANCE` | 422 | Un pagament des del subcompte supera el seu saldo ([21.3](#213-post-apitransfers-amb-divisa)) | `{ currency }` |
| `QUOTE_CHANGED` | 409 | El càrrec d'un pagament des dels euros ja no és el que es va confirmar ([21.3](#213-post-apitransfers-amb-divisa)) | `{ quote }` |

`VALIDATION_ERROR`, `SUBACCOUNT_NOT_FOUND`, `INVALID_AMOUNT`, `INSUFFICIENT_BALANCE` i `TRANSFER_LIMIT_EXCEEDED` també surten als pagaments en divisa.

Codis del perfil (Sprint 3, [apartat 22](#22-perfil-contrasenya-i-notificacions-us-36-us-37-i-us-38)). (P175)

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `INVALID_NAME` | 422 | El nom visible és buit o només té espais ([22.2](#222-post-apiprofile)) | — |
| `SAME_IDENTIFIER` | 422 | L'email o el telèfon nou és el que ja té l'usuari ([22.3](#223-post-apiprofileidentifiercode)) | — |
| `WRONG_CURRENT_PASSWORD` | 422 | La contrasenya actual no és correcta ([22.5](#225-post-apiprofilepassword)) | — |
| `SAME_PASSWORD` | 422 | La contrasenya nova és igual que l'actual ([22.5](#225-post-apiprofilepassword)) | — |
| `TOO_MANY_PASSWORD_ATTEMPTS` | 401 | 5è error seguit de la contrasenya actual; la sessió s'ha tancat ([22.5](#errors-seguits-de-la-contrasenya-actual)) | — |

`ALREADY_REGISTERED`, `INVALID_CODE`, `CODE_EXPIRED` i `TOO_MANY_ATTEMPTS` també surten al canvi d'email o telèfon, i `WEAK_PASSWORD`, al canvi de contrasenya.

Codis de les guardioles compartides (Sprint 3, [apartat 23](#23-guardioles-compartides-us-32)):

| `code` | HTTP | Quan | `details` |
|---|---|---|---|
| `TOO_MANY_MEMBERS` | 422 | Crear una guardiola compartida amb més de 4 convidats | — |
| `INVALID_INVITEES` | 422 | Crear-la sense convidats, amb un de repetit, amb el mateix usuari o amb un usuari que no existeix o està pendent de verificar | — |
| `INVITATION_NOT_FOUND` | 404 | Acceptar o rebutjar sense tenir cap invitació pendent a la guardiola | — |
| `WITHDRAWAL_OVER_CONTRIBUTION` | 422 | Retirar d'una compartida més del que s'hi ha aportat | `{ contributed }` (cèntims) |
| `CREATOR_CANNOT_LEAVE` | 422 | Qui ha creat la guardiola la vol abandonar | — |
| `AUTO_CONTRIBUTION_NOT_ALLOWED` | 422 | Programar l'aportació automàtica d'una compartida (US-21) | — |

### Exemples

`INVALID_AMOUNT`:

```json
{
  "code": "INVALID_AMOUNT",
  "message": "L'import ha de ser més gran que 0."
}
```

`AMOUNT_OVER_LIMIT`:

```json
{
  "code": "AMOUNT_OVER_LIMIT",
  "message": "L'import màxim per recàrrega és de 500,00 €."
}
```

`DAILY_LIMIT_EXCEEDED` (avui ja s'han recarregat `100000`):

```json
{
  "code": "DAILY_LIMIT_EXCEEDED",
  "message": "Has superat el límit diari de recàrrega. Avui encara pots recarregar 0,00 €.",
  "details": { "remainingToday": 0 }
}
```

`VALIDATION_ERROR` (p. ex. `GET /api/movements?limit=0`):

```json
{
  "code": "VALIDATION_ERROR",
  "message": "Les dades de la petició no són vàlides."
}
```

`INTERNAL_ERROR`:

```json
{
  "code": "INTERNAL_ERROR",
  "message": "S'ha produït un error inesperat. Torna-ho a provar més tard."
}
```

---

## 6. Model intern (no exposat a l'API)

Aquest apartat és per al backend. El frontend no en depèn.

### `Movement.kind`

- El model intern `Movement` té un camp `kind`:
  - `"topup"` a les recàrregues;
  - `"other"` a la resta de moviments.
- Serveix per sumar les recàrregues d'un dia (mètode del repositori de T07.4 i comprovació del límit diari de T09.2) **sense dependre del text del concepte**.
- La suma de les recàrregues d'avui filtra per `kind == "topup"` i per la `date` dins del dia natural d'avui a `Europe/Madrid` (vegeu l'[apartat 1](#què-vol-dir-avui)).
- `kind` **no s'exposa** a cap resposta. Per mostrar una recàrrega, el frontend ja té `icon: "topup"`.
- Des de l'Sprint 2, els enviaments fan servir `"transfer_out"` i `"transfer_in"` per al seu límit diari ([13.9](#139-model-intern)).
- Des de l'Sprint 3, el moviment del compte en euros d'un canvi de divises fa servir `"exchange"`, perquè no tingui categoria ni compti a l'anàlisi ni als pressupostos ([18.1](#181-categories)).

### Seed

- El seed (T07.3) **no pot tenir cap recàrrega amb data d'avui**. Si en tingués, el límit diari no començaria a zero i les proves i la demo de US-09 no serien reproduïbles.
- A partir de la T01.2, els dos usuaris del seed tenen credencials fictícies per poder iniciar sessió ([apartat 8.13](#813-model-intern-de-laccés)).

---

## 7. Propostes del contracte

Totes les propostes d'aquesta llista estan acceptades: es van validar en aprovar-se la PR que les proposava. Les noves continuen a partir de la P162 i porten la marca fins que s'aproven.

Propostes de l'Sprint 0 (PR #29):

| # | Apartat | Proposta |
|---|---|---|
| P1 | [3](#3-objecte-movement) | `Movement.id` és un string opac, per no dependre de l'emmagatzematge. |
| P2 | [4.2](#42-get-apimovements) | El rang vàlid de `limit` és `1`–`50`. |
| P3 | [4.2](#42-get-apimovements) | Un `offset` més gran o igual que el total retorna `200` amb `items: []` i `nextOffset: null`, no un error. |
| P4 | [4.2](#42-get-apimovements) | Si dues `date` coincideixen, va primer el moviment creat més tard. |
| P5 | [4.3](#43-post-apitopups) | `amount` ha de ser un enter JSON estricte: `"500"`, `500.5` i `500.0` retornen `VALIDATION_ERROR`. |
| P6 | [5](#5-errors) | Quan un error no té `details`, la clau no apareix a la resposta (en lloc de `"details": null`). |
| P7 | [1](#dates) | Les dates es donen amb precisió de segons, sense fraccions de segon. |

Propostes de l'accés (T01.1, PR #105):

| # | Apartat | Proposta |
|---|---|---|
| P8 | [8.8](#88-post-apiauthlogin) | Un compte «pendent» **no** pot iniciar sessió. Amb la contrasenya correcta rep `ACCOUNT_NOT_VERIFIED`; amb una d'incorrecta, el mateix `INVALID_CREDENTIALS` que la resta. |
| P9 | [8.6](#86-post-apiauthverify) | Verificar el codi obre la sessió directament i retorna un `token`, perquè l'app passi a «Inici» sense tornar a demanar la contrasenya (US-02). |
| P10 | [8.10](#810-post-apiauthforgot-password) | La recuperació accepta email **o** telèfon, perquè qui s'ha registrat amb telèfon també pugui recuperar el compte (l'enllaç li arriba per SMS). |
| P11 | [5](#taula-de-codis) | Els errors d'accés fan servir `401`, `403`, `409`, `423` i `429`, a més de `422` i `500`. Els recursos que no existeixen fan servir `404`. |
| P12 | [8.2](#transició-des-dx-user-id) | `X-User-Id` queda darrere de la variable `ALLOW_X_USER_ID`: activada per defecte fins a la T03.5 i desactivada després, excepte als tests. |
| P13 | [8.13](#813-model-intern-de-laccés) | Credencials fictícies del seed: `demo@evolt.test` (usuari 1) i `buit@evolt.test` (usuari 2), totes dues amb la contrasenya `Evolt2026`. |
| P14 | [8.9](#89-post-apiauthlogout) | `logout` sempre respon `200`, encara que el token ja no sigui vàlid. |
| P15 | [8.11](#811-post-apiauthreset-password) | Canviar la contrasenya amb l'enllaç també desbloqueja el compte i posa a zero els errors de login. |
| P16 | [8.4](#84-política-de-contrasenya) | Una contrasenya de més de 72 bytes és `VALIDATION_ERROR` (límit de bcrypt). |
| P17 | [8.10](#810-post-apiauthforgot-password) | L'enllaç de recuperació és `<FRONTEND_URL>/nova-contrasenya?token=<token>`, amb `FRONTEND_URL` per defecte `http://localhost:5173` i, a Render, l'URL del frontend desplegat. |
| P18 | [8.7](#87-post-apiauthresend-code), [8.10](#810-post-apiauthforgot-password) | Demanar un codi o un enllaç nou invalida l'anterior. |
| P19 | [8.5](#85-post-apiauthregister) | El registre crea també el compte principal amb saldo `0`, sense moviments ni guardioles. |
| P20 | [8.13](#813-model-intern-de-laccés) | **Acceptada** (TR01.1, #106). Les dades es guarden a Cloud Firestore des del backend. El login és propi (no Firebase Auth) i el frontend no parla amb Firebase. |
| P46 | [8.12](#812-get-apidevoutbox) | La bústia simulada es pot activar al desplegament amb `ENABLE_DEV_OUTBOX`, independent d'`ENABLE_DEV_ROUTES`, però protegida amb la clau `DEV_OUTBOX_KEY` (capçalera `X-Dev-Key`). El número salta a P46 perquè P21–P33 són del contracte de guardioles (§9) i P34–P45, del de moviments (§10). |

Propostes de l'estalvi (T17.1, PR #119):

| # | Apartat | Proposta |
|---|---|---|
| P21 | [9.1](#91-objecte-pot) | `Pot.id` és un string opac amb el format `pot-01`, `pot-02`…, com `Movement.id` (P1). |
| P22 | [9.1](#91-objecte-pot) | Llista tancada de colors: `purple` (el valor per defecte), `blue`, `teal`, `orange`, `pink` i `yellow`. No hi ha verd ni vermell, perquè la guia d'estil els reserva per als ingressos, les despeses i els errors. S'ha de validar amb la Jiajun. |
| P23 | [9.2](#92-get-apipots) | `GET /api/pots` respon `{ items }`, amb les guardioles en ordre de creació (la més antiga primer). |
| P24 | [9.3](#93-post-apipots) | `POST /api/pots` respon `201` amb l'objecte `Pot` sol, sense embolcall. |
| P25 | [9.3](#93-post-apipots) | El nom es desa sense els espais del principi i del final, i es poden repetir noms. |
| P26 | [9.3](#93-post-apipots) | Ordre de les validacions en crear: format (`VALIDATION_ERROR`) → `INVALID_POT_NAME` → `INVALID_TARGET`. |
| P27 | [9.4](#94-post-apipotspotidcontributions) | L'aportació respon `201` amb `{ balance, pot, movement }`. |
| P28 | [9.4](#94-post-apipotspotidcontributions) | Ordre de les validacions en aportar: format (`VALIDATION_ERROR`) → `POT_NOT_FOUND` → `INVALID_AMOUNT` → `INSUFFICIENT_BALANCE`. |
| P29 | [3](#3-objecte-movement), [9.4](#94-post-apipotspotidcontributions) | El moviment del compte principal d'una aportació té el concepte `"Aportació a <nom de la guardiola>"` i la icona nova `savings`. |
| P30 | [9.4](#94-post-apipotspotidcontributions) | Es pot aportar a una guardiola que ja ha arribat a l'objectiu. Dues aportacions alhora s'apliquen una darrere l'altra. |
| P31 | [9.5](#95-get-apipotspotidmovements) | L'historial respon `{ items }`, del més recent al més antic i sense paginació. Cada entrada té `id` (`pmov-01`, `pmov-02`…), `amount`, `concept`, `date` i `type`. |
| P32 | [9.8](#98-model-intern-de-lestalvi) | Cada guardiola del seed té una entrada inicial «Saldo inicial» pel seu saldo, i el seed dona un color a cada guardiola i un objectiu a dues. |
| P33 | [9.7](#97-errors) | `POT_NOT_FOUND` respon `404`, seguint la P11 de l'accés. |

Propostes dels moviments (T10.1, PR #120):

| # | Apartat | Proposta |
|---|---|---|
| P34 | [10.1](#101-camps-nous-de-movement) | El camp de la contrapart es diu `counterparty`. La clau sempre hi és i val `null` quan no n'hi ha. |
| P35 | [10.1](#101-camps-nous-de-movement) | Regla de `counterparty`: el nom del contacte a les transferències i els Bizum, l'empresa que paga a les nòmines, i `null` a la resta (recàrregues, aportacions, compres i altres pagaments, on el concepte ja diu de què es tracta). L'alternativa és posar-hi el nom del comerç. |
| P36 | [10.1](#101-camps-nous-de-movement) | Un moviment pendent ja compta al saldo (el saldo continua sent la suma de tots els moviments): `status` només canvia l'etiqueta. |
| P37 | [10.1](#101-camps-nous-de-movement) | Format de `reference`: `EVT-` seguit de 6 xifres per ordre de creació, p. ex. `EVT-000031`. |
| P38 | [10.1](#101-camps-nous-de-movement) | Els moviments nous (recàrregues i aportacions) neixen amb `status: "completed"`, una `reference` nova i `counterparty: null`. |
| P39 | [10.2](#102-filtres-de-get-apimovements) | Noms dels filtres: `dateFrom`, `dateTo`, `type` i `q`. |
| P40 | [10.2](#102-filtres-de-get-apimovements) | La cerca troba el text com a part del concepte o de la contrapart. S'ignoren els espais dels extrems, i un `q` buit o només amb espais no filtra. |
| P41 | [10.3](#103-get-apimovementsmovementid), [10.4](#104-post-apimovementsmovementidreports) | `MOVEMENT_NOT_FOUND` respon `404`, seguint la P11 de l'accés (com `POT_NOT_FOUND` a l'estalvi). |
| P42 | [10.4](#104-post-apimovementsmovementidreports) | L'informe respon `201` amb `{ id, movementId, description, createdAt }`, amb ids `rep-01`, `rep-02`… Es poden enviar diversos informes sobre el mateix moviment. |
| P43 | [10.4](#104-post-apimovementsmovementidreports) | Codi propi `INVALID_DESCRIPTION` (`422`) per a una descripció buida, només amb espais o de més de 500 caràcters. La descripció es desa sense els espais dels extrems. |
| P44 | [10.5](#105-justificant-pdf) | El justificant PDF es genera al navegador amb jsPDF (llicència MIT), sense Cloud Function ni cap ruta (decisió de PO). |
| P45 | [10.7](#107-model-intern-dels-moviments) | Seed: els noms fictius de la contrapart de la taula de 10.7, i el moviment més recent de l'usuari 1 (`mov-30`) en estat `pending`. |

Propostes de retirar i progrés (T19.1, PR #177):

| # | Apartat | Proposta |
|---|---|---|
| P47 | [11.2](#112-post-apipotspotidwithdrawals) | La retirada és `POST /api/pots/{potId}/withdrawals` amb `{ amount }` i respon `201` amb `{ balance, pot, movement }`, la mateixa forma que l'aportació. |
| P48 | [11.2](#112-post-apipotspotidwithdrawals) | El moviment del compte principal d'una retirada porta la icona `savings`, la mateixa que l'aportació, i el `kind` intern `"other"`. |
| P49 | [11.1](#111-progrés-de-pot) | Valors de `goalStatus`: `"in_progress"` i `"achieved"` (i `null` sense objectiu). |

Propostes de multidivisa (T25.1, PR #193):

| # | Apartat | Proposta |
|---|---|---|
| P50 | [12.1](#121-divises-i-tipus-de-canvi) | Tipus fixos i format `rateBps` de la pantalla de la US-25 (`models/currency.ts`): `EUR` 10000, `USD` 9123, `GBP` 11680, `CHF` 10355 i `JPY` 5700. |
| P51 | [12.1](#121-divises-i-tipus-de-canvi) | Conversió amb enters i arrodoniment mig cap amunt. El total en euros arrodoneix cada compte per separat i després els suma. |
| P52 | [12.2](#122-objecte-subaccount) | Objecte `Subaccount` `{ id, currency, balance, isMain, rateBps }`. El compte en euros és el compte principal, amb l'`id` `"main"`; els subcomptes en divisa són `sub-01`, `sub-02`… |
| P53 | [12.3](#123-get-apisubaccounts) | `GET /api/subaccounts` respon `{ items, totalInEuros }`: l'EUR primer i després per ordre de creació. El total el calcula el servidor. |
| P54 | [12.4](#124-post-apisubaccounts) | Ordre de les validacions en crear: format → `CURRENCY_NOT_SUPPORTED` → `CURRENCY_EXISTS`. Els codis distingeixen majúscules. |
| P55 | [12.5](#125-post-apisubaccountssubaccountiddelete) | Eliminar respon `200` `{ status: "ok" }`, amb l'ordre `SUBACCOUNT_NOT_FOUND` → `MAIN_ACCOUNT_NOT_DELETABLE` → `SUBACCOUNT_NOT_EMPTY`. |
| P56 | [12.6](#126-get-apisubaccountssubaccountidmovements) | Historial d'un subcompte en divisa a `GET /api/subaccounts/{subaccountId}/movements`, amb entrades `{ id, amount, concept, date, type }` i ids `smov-01`, `smov-02`…. El compte en euros fa servir `GET /api/movements`. La ruta la fa la T26.1, i les entrades, la T27.1. |
| P57 | [12.7](#127-post-apiexchanges) | El canvi rep `{ fromCurrency, toCurrency, amount }` i respon `201` amb `{ from, to, amount, commission, received }`, sense els moviments. |
| P58 | [12.7](#127-post-apiexchanges) | La comissió es calcula en la divisa d'origen: `max(arrodonir(amount × 1,5 %), mínim)`, amb el mínim de 0,50 € convertit arrodonint cap amunt. |
| P59 | [12.7](#127-post-apiexchanges) | Ordre de les validacions del canvi: format → `SAME_CURRENCY` → `SUBACCOUNT_NOT_FOUND` → `INVALID_AMOUNT` → `AMOUNT_TOO_SMALL` → `INSUFFICIENT_BALANCE`. |
| P60 | [12.8](#128-moviments-dun-canvi-i-efecte-sobre-altres-rutes) | Dos moviments per canvi, un a cada compte, tots dos amb el concepte «Canvi <origen> → <destí>» (p. ex. «Canvi EUR → USD»). El del compte en euros és un `Movement` normal (`icon: "transfer"`); el d'un subcompte en divisa només surt al seu historial. |
| P61 | [12.5](#125-post-apisubaccountssubaccountiddelete) | En eliminar un subcompte, el seu historial es queda desat, però ja no es pot consultar. |
| P62 | [12.10](#1210-errors) | `SUBACCOUNT_NOT_FOUND` diu «No s'ha trobat el subcompte.», i `SAME_CURRENCY`, el text de la pantalla (PR #180): «Origen i destí no poden ser el mateix subcompte.». |
| P63 | [12.11](#1211-model-intern-de-multidivisa) | El compte en euros és l'`Account` actual, sense duplicar-ne el saldo, i el seed no té subcomptes en divisa. |

Propostes dels pagaments (T13.1, US-13 i US-14, PR #196). Comencen a la P64 perquè les P47–P49 són de la retirada i el progrés (T19.1, PR #177) i les P50–P63, de la multidivisa (T25.1, PR #193):

| # | Apartat | Proposta |
|---|---|---|
| P64 | [13.1](#131-objecte-usersummary) | L'`id` d'un usuari a l'API és un string opac amb el format `usr-03`, com `Movement.id` (P1). |
| P65 | [13.1](#131-objecte-usersummary) | `UserSummary` només té `id`, `name` (o `null` si no en té) i `username` (sense `@`): mai email, telèfon, estat ni cap dada financera. |
| P66 | [13.2](#132-get-apiusers) | La cerca troba el text com a part de l'`username` o del nom (sense majúscules ni accents), l'email només si és igual, i el telèfon per les 9 últimes xifres. Mai l'usuari de la sessió ni els pendents. Com a màxim 10, ordenats pel nom visible. `q` de més de 64 caràcters és `VALIDATION_ERROR`. |
| P67 | [13.2](#132-get-apiusers) | Sense `q`, o amb `q` buit, la llista inicial són tots els altres usuaris actius (els 10 primers pel nom visible). |
| P68 | [13.3](#133-get-apiusersuserid) | `GET /api/users/{userId}` per tornar a validar el destinatari en recarregar «Enviar». Un usuari que no existeix o pendent és `404 RECIPIENT_NOT_FOUND`. |
| P69 | [13.4](#134-post-apitransfers) | `POST /api/transfers` amb `{ toUserId, amount, concept? }`, que respon `201` amb `{ balance, movement, recipient }`. |
| P70 | [13.4](#134-post-apitransfers) | Ordre de les validacions: format → `RECIPIENT_NOT_FOUND` → `SELF_TRANSFER` → `INVALID_AMOUNT` → `INSUFFICIENT_BALANCE` → `TRANSFER_LIMIT_EXCEEDED`. |
| P71 | [13.5](#135-límit-diari-denviament) | El límit d'enviament (1.000,00 € al dia, decisió de PO) és independent del de recàrrega i té el seu propi codi, `TRANSFER_LIMIT_EXCEEDED`, amb `details.remainingToday`. |
| P72 | [13.4](#134-post-apitransfers) | El concepte és opcional (fins a 140 caràcters). Sense concepte, els moviments diuen «Transferència enviada» i «Transferència rebuda». Tots dos fan servir `icon: "transfer"` i, a `counterparty`, el nom visible de l'altra persona. |
| P73 | [13.7](#137-avisos-a-la-bústia-simulada) | Els avisos d'enviament són missatges `transfer_sent` i `transfer_received` a la bústia simulada, amb els textos de 13.7. |
| P74 | [13.9](#139-model-intern) | L'`@usuari` d'un registre amb email és la part local netejada, amb un número si ja existeix; amb telèfon, `usuari` i l'id. |
| P75 | [13.9](#139-model-intern) | Seed de vuit usuaris: els dos d'abans i un per a cada membre de l'equip, amb el seu àlies de GitHub com a `@usuari` i telèfons fictius `+34 611 22 33 0N`. |
| P84 | [13.5](#get-apitransferslimit) | `GET /api/transfers/limit` → `{ dailyLimit, remainingToday }`, perquè «Enviar» pugui avisar del límit abans de confirmar (revisió de l'Izan a la #196). La numeració salta a P84 perquè les P76–P83 són de la #198. |
| P85 | [13.8](#138-errors) | `INSUFFICIENT_BALANCE` té un sol text, «No tens prou saldo.», a l'aportació, a l'enviament i al canvi de divises (revisió del Huabin a la #196). |

Propostes de les sol·licituds (T15.1, US-15, PR #238):

| # | Apartat | Proposta |
|---|---|---|
| P76 | [14.1](#141-objecte-moneyrequest) | `MoneyRequest` té `id` (`req-01`…), `to` (un `UserSummary`), `amount`, `concept`, `status`, `createdAt` i `expiresAt`. |
| P77 | [14.1](#141-objecte-moneyrequest) | Quatre estats, `pending`, `paid`, `rejected` i `expired`, sense «Cancel·lada» (decisió de PO); en aquest sprint només n'hi ha dos. |
| P78 | [14.2](#142-post-apimoney-requests) | `POST /api/money-requests` amb `{ toUserId, amount, concept }`, que respon `201` amb la sol·licitud. |
| P79 | [14.2](#142-post-apimoney-requests) | Ordre de les validacions: format → `RECIPIENT_NOT_FOUND` → `SELF_REQUEST` → `INVALID_AMOUNT` → `AMOUNT_OVER_LIMIT` (més d'1.000.000,00 €) → `INVALID_CONCEPT`. |
| P80 | [14.4](#144-post-apimoney-requestsrequestidcancel) | Cancel·lar és `POST /api/money-requests/{requestId}/cancel`, que esborra la sol·licitud pendent i respon `{ "status": "ok" }`; si no és pendent, `REQUEST_NOT_PENDING`; si no existeix o no és teva, `REQUEST_NOT_FOUND`. |
| P81 | [14.5](#145-caducitat) | La caducitat es compta per dies naturals de Madrid: `expiresAt` són les 00:00 del setè dia després del de creació, i `expired` es calcula en llegir. |
| P82 | [14.6](#146-avís-a-la-bústia-simulada) | L'avís al destinatari és un missatge `money_request` a la bústia simulada. |
| P83 | [14.8](#148-model-intern) | Seed: l'usuari 1 té una sol·licitud caducada a Huabin i una de pendent a Alicia. |

Propostes de les sol·licituds rebudes (T16.1, US-16, US-39 i US-40). Les altres tasques de contracte de l'Sprint 3 continuen a partir de la P93:

| # | Apartat | Proposta |
|---|---|---|
| P86 | [15.1](#151-objecte-receivedmoneyrequest) | `ReceivedMoneyRequest` és com `MoneyRequest`, però amb `from` (qui demana) en lloc de `to`. |
| P87 | [15.2](#152-get-apimoney-requestsreceived) | `GET /api/money-requests/received` → `{ items }`: totes les rebudes, en qualsevol estat, de la més recent a la més antiga i sense paginació. |
| P88 | [15.3](#153-post-apimoney-requestsrequestidpay) | Pagar és `POST /api/money-requests/{requestId}/pay`, sense cos, que respon `201` amb `{ balance, movement, request }`. És un enviament de la US-14 i el canvi a `paid`, en una sola transacció. |
| P89 | [15.3](#153-post-apimoney-requestsrequestidpay) | Ordre de les validacions de pagar: `REQUEST_NOT_FOUND` → `REQUEST_NOT_PENDING` → `INSUFFICIENT_BALANCE` → `TRANSFER_LIMIT_EXCEEDED`. |
| P90 | [15.4](#154-post-apimoney-requestsrequestidreject) | Rebutjar és `POST /api/money-requests/{requestId}/reject`, sense cos, que respon `200` amb `{ request }` i deixa el missatge `money_request_rejected` a la bústia de qui la va fer. |
| P91 | [15.7](#157-errors) | Pagar o rebutjar una sol·licitud que qui l'ha enviada acaba de cancel·lar (`REQUEST_NOT_FOUND`) mostra el mateix «Aquesta sol·licitud ja no està pendent.» i recarrega la llista. Si l'ha cancel·lada qui l'havia enviada, la sol·licitud s'ha esborrat i el codi és `REQUEST_NOT_FOUND`. Decisió del PO (26/11, #357). |
| P92 | [15.8](#158-model-intern) | Seed: l'usuari 1 ha rebut una sol·licitud en cada estat (`req-03` a `req-06`, dades dels mockups). La pagada no té moviments al seed, perquè el saldo de la demo no canviï, i no es toca el `mov-18`. Decisió del PO (26/11, #357). |

Propostes de les dades del compte (T12.1, US-12). Comencen a la P93 perquè les P86–P92 són de les sol·licituds rebudes (T16.1, PR #357):

| # | Apartat | Proposta |
|---|---|---|
| P93 | [16.1](#161-get-apiaccount) | `GET /api/account` → `{ iban, bic, holder }`, amb l'IBAN sense espais (la pantalla l'agrupa de 4 en 4) i el titular amb el nom visible. |
| P94 | [16.2](#162-com-es-fa-liban) | L'IBAN es calcula del número d'usuari (entitat 2100, oficina 0418, compte `0200051331 + n`, dígits de control del CCC i de l'IBAN) i no es desa. L'usuari 1 té el dels mockups. |
| P95 | [16.1](#161-get-apiaccount) | El BIC és `EVOLESB1XXX` per a tothom (decisió D, 24/11). |
| P96 | [16.3](#163-post-apidevincoming-transfers) | La transferència d'un altre banc es simula amb `POST /api/dev/incoming-transfers` `{ iban, amount, payer }`, només amb les rutes de desenvolupament actives. Crea un moviment «Transferència rebuda · <ordenant>» i l'avís `incoming_transfer`. Al desplegament no existeix. Decisió del PO (26/11, #358): la demo es fa a preproducció si la TR06.5 hi activa les rutes de desenvolupament, i si no, en local; a producció, mai. |
| P97 | [16.3](#163-post-apidevincoming-transfers) | Ordre de les validacions: format → `RECIPIENT_NOT_FOUND` (IBAN que no és de cap usuari actiu) → `INVALID_AMOUNT` → `AMOUNT_OVER_LIMIT` (més d'1.000.000,00 €). |
Propostes de l'aportació automàtica (T21.1, US-21 i US-41). Comencen a la P121 perquè les P86–P106 són de les sol·licituds rebudes, les dades del compte i les despeses dividides (#357, #358 i T30.1), i les P107–P120, de les categories (T33.1):

| # | Apartat | Proposta |
|---|---|---|
| P121 | [19.1](#191-objecte-autocontribution) | `AutoContribution` té `potId`, `amount`, `frequency` (`weekly` o `monthly`), `day`, `status` (`active` o `paused`), `pausedReason` (`user`, `goal_achieved` o `null`) i `nextDate`. No té id propi: cada guardiola en té com a màxim una. |
| P122 | [19.1](#191-objecte-autocontribution) | `day` va de 1 (dilluns) a 7 (diumenge) amb `weekly`, com a ISO 8601, i de 1 a 28 amb `monthly`. Un dia fora de rang és `VALIDATION_ERROR`. |
| P123 | [19.2](#192-get-apipotspotidauto-contribution) | `GET /api/pots/{potId}/auto-contribution` respon `{ autoContribution }`, amb `null` si no n'hi ha cap; `POST` a la mateixa ruta la programa i respon `201` amb l'objecte. |
| P124 | [19.3](#193-post-apipotspotidauto-contribution) | Ordre de les validacions: format → `POT_NOT_FOUND` → `INVALID_AMOUNT` → `AUTO_CONTRIBUTION_EXISTS` (`409`). En programar no es comprova el saldo ni hi ha import màxim (decisió del PO, 29/11). |
| P125 | [19.4](#194-pausar-i-reprendre) | Pausar i reprendre són `POST …/pause` i `POST …/resume`. Totes dues són idempotents, i reprendre calcula la `nextDate` amb la regla del primer dia. |
| P126 | [19.5](#195-editar-i-eliminar) | Editar és `POST …/edit`, amb el mateix cos que programar, i una aportació pausada continua pausada. Eliminar és `POST …/delete`, que respon `{ "status": "ok" }`. |
| P127 | [19.6](#196-quan-es-fan-les-aportacions) | Les aportacions pendents es fan abans de respondre qualsevol ruta protegida de l'usuari, de la `nextDate` més antiga a la més nova. |
| P128 | [19.6](#196-quan-es-fan-les-aportacions) | Cada aportació, o cada salt, va junt amb l'avançament de la `nextDate`: tot o res. L'aportació automàtica es pausa per objectiu només quan una aportació fa passar la guardiola de sota l'objectiu a l'objectiu o més. |
| P129 | [19.6](#196-quan-es-fan-les-aportacions) | El moviment del compte d'una aportació automàtica té el concepte «Aportació automàtica a <nom>» i la data del dia programat, a les 00:00 de Madrid. |
| P130 | [19.8](#198-avisos-a-la-bústia-simulada) | Dos avisos nous a la bústia simulada, `auto_contribution_failed` i `auto_contribution_paused`, amb els textos de la US-21. |
| P131 | [19.9](#199-errors) | `AUTO_CONTRIBUTION_EXISTS` i `AUTO_CONTRIBUTION_NOT_FOUND` mostren el text genèric d'error, perquè les històries no en donen cap de propi (decisió del PO, 29/11). |
| P132 | [19.11](#1911-model-intern) | Amb Firestore, col·lecció `auto_contributions`, un document per guardiola. El seed no té cap aportació automàtica. |

Propostes dels XP i els nivells (T23.1, US-23 i US-24). Comencen a la P133 perquè les P86–P106 són de les sol·licituds rebudes, les dades del compte i les despeses dividides (#357, #358 i T30.1), les P107–P120, de les categories (T33.1), i les P121–P132, de l'aportació automàtica (T21.1):

| # | Apartat | Proposta |
|---|---|---|
| P133 | [20.1](#201-objecte-xpentry) | `XpEntry` té `id` (`xp-01`…), `amount` (`> 0`), `type` (`gain` o `loss`), `reason` (`first_pot`, `contribution`, `goal_achieved`, `withdrawal` o `budget_month`), `concept` (desat en el moment del canvi) i `date`. Les aportacions automàtiques tenen el `concept` «Aportació automàtica a <nom>». |
| P134 | [20.2](#202-objecte-xpstatus) | `XpStatus` té `total`, `level`, `nextLevel`, `nextLevelXp`, `remainingXp` i `percentage`. Al nivell 5, els tres del nivell següent són `null` i `percentage` és `100`. |
| P135 | [20.3](#203-xp-a-les-respostes-de-les-accions) | L'aportació i la retirada afegeixen `xp: { changes, total, level, levelUp }` a la resposta. `changes` va en l'ordre en què han passat els canvis i és buit si no n'hi ha cap. |
| P136 | [20.8](#208-efecte-sobre-altres-rutes) | `POST /api/pots` respon `{ pot, xp }` en lloc del `Pot` sol. La T23.2 adapta `createPot` del frontend a la mateixa PR. |
| P137 | [20.4](#204-quan-es-guanyen-i-es-perden-xp) | «Primera guardiola» vol dir que l'usuari no en té cap en crear-la, perquè les guardioles no es poden eliminar. |
| P138 | [20.4](#204-quan-es-guanyen-i-es-perden-xp) | El màxim de 3 aportacions amb XP es compta per dia natural de Madrid de la data de l'aportació, amb les automàtiques, i una aportació restada continua comptant. |
| P139 | [20.4](#204-quan-es-guanyen-i-es-perden-xp) | L'objectiu assolit no compta per al màxim diari, es dona encara que l'aportació no doni XP (decisió del PO, 29/11) i va després de l'aportació a `changes`. |
| P140 | [20.4](#204-quan-es-guanyen-i-es-perden-xp) | En retirar es resta l'aportació amb XP més recent de la guardiola que no s'hagi restat, si fa menys de 168 hores. Les aportacions sense XP se salten (decisió del PO, 29/11) i l'objectiu no es resta mai. |
| P141 | [20.4](#204-quan-es-guanyen-i-es-perden-xp) | Els XP de les aportacions automàtiques i dels pressupostos complerts es desen i surten a l'historial. Els de les automàtiques no porten avís a dalt ni celebració; els dels pressupostos complerts, sí, amb el `pendingXp` de `GET /api/home` (decisió del PO, 29/11). |
| P142 | [20.5](#205-nivells) | La barra és el progrés dins del nivell actual, arrodonit com el de les guardioles: de `0` a `99` sense arribar al nivell següent i `100` al nivell 5. |
| P143 | [20.6](#206-get-apixp), [20.7](#207-get-apixphistory) | `GET /api/xp` respon l'`XpStatus` sol, i `GET /api/xp/history`, `{ items }` sense paginació, del més recent al més antic. |
| P144 | [20.8](#208-efecte-sobre-altres-rutes) | `GET /api/home` guanya `xp`, amb l'`XpStatus`, i `pendingXp`, amb els XP dels pressupostos complerts que encara no s'han avisat, amb la forma de l'`xp` de 20.3. Cada `GET /api/home` els dona una sola vegada. |
| P145 | [20.11](#2011-fitxer-de-configuració) | El fitxer de configuració dels XP i els nivells és `backend/app/models/xp_rules.py`. |
| P146 | [20.13](#2013-model-intern) | Seed: l'usuari 1 manté els 120 XP, amb el nivell 2 i un historial que hi quadra, «Primera guardiola» (+50) i 7 aportacions (+10) de fa més de 7 dies (decisió del PO, 29/11); la resta d'usuaris, 0 XP i l'historial buit. |

Propostes de les despeses dividides (T30.1, US-30 i US-31). Comencen a la P98 perquè les P86–P92 són de les sol·licituds rebudes (#357) i les P93–P97, de les dades del compte (#358):

| # | Apartat | Proposta |
|---|---|---|
| P98 | [17.1](#171-objecte-splitexpense) | `SplitExpense` amb `id` (`split-01`), `concept`, `total`, `myShare`, `createdAt`, `status`, `people`, `paidCount`, `pendingAmount` i `parts` (`requestId`, `to`, `amount`, `status`). |
| P99 | [17.2](#172-post-apisplit-expenses) | `POST /api/split-expenses` amb `{ concept, total, myShare, parts }`. La pantalla calcula les parts (també «Parts iguals») i el servidor només comprova que quadren. |
| P100 | [17.2](#172-post-apisplit-expenses) | Ordre de les validacions: format → `RECIPIENT_NOT_FOUND` → `SELF_REQUEST` → `INVALID_AMOUNT` → `AMOUNT_OVER_LIMIT` → `INVALID_CONCEPT` → `INVALID_SHARE` → `SHARES_DO_NOT_MATCH`. |
| P101 | [17.2](#172-post-apisplit-expenses) | «Cada part ha de ser més gran que 0» també val per a la meva part: la fila «Jo» és una part. Decisió del PO (26/11, #364). |
| P102 | [17.3](#173-get-apisplit-expenses) | `GET /api/split-expenses` → `{ items }`, i «Sol·licituds enviades» l'ajunta per data amb `GET /api/money-requests`. |
| P103 | [17.5](#175-post-apisplit-expensessplitidpartsuseridresend) | «Tornar a enviar» és `POST /api/split-expenses/{splitId}/parts/{userId}/resend`, que crea una sol·licitud nova i respon la `SplitExpense`; si la part no està rebutjada ni caducada, `PART_NOT_RESENDABLE`. |
| P104 | [17.6](#176-efecte-sobre-les-sol·licituds-de-lapartat-14) | `GET /api/money-requests` ja no inclou les sol·licituds d'una despesa dividida. |
| P105 | [17.6](#176-efecte-sobre-les-sol·licituds-de-lapartat-14) | Cancel·lar una sol·licitud d'una despesa dividida respon `REQUEST_NOT_FOUND`. Decisió del PO (26/11, #364). |
| P106 | [17.9](#179-model-intern) | `MoneyRequest` té un camp nou `split_id`, i el seed no té cap despesa dividida. |

Propostes de categories, anàlisi i pressupostos (T33.1, US-33 a US-35). Comencen a la P107 perquè les P86–P106 són dels contractes de la T16.1, la T12.1 i la T30.1:

| # | Apartat | Proposta |
|---|---|---|
| P107 | [18.1](#181-categories) | Identificadors de les categories: `food`, `transport`, `shopping`, `home`, `leisure` i `other`, sempre en aquest ordre. El nom (Menjar, Transport, Compres, Casa, Oci i Altres) el posa la pantalla. |
| P108 | [18.1](#181-categories) | Tenen categoria les despeses (`type: "expense"`), excepte les aportacions a guardioles (`icon: "savings"`) i els canvis de divises (`kind` intern `"exchange"`); la resta, `category: null`. Un canvi de divises no és una despesa: els diners passen a un subcompte propi, com en una aportació (decisió del PO, 29/11). |
| P109 | [18.2](#182-camp-nou-category-de-movement) | Les paraules clau es comparen amb les paraules senceres del concepte, sense majúscules ni accents (decisió del PO, 29/11), i les categories es miren en l'ordre de la P107: guanya la primera. |
| P110 | [18.3](#183-post-apimovementsmovementidcategory) | Canvi a mà amb `POST /api/movements/{movementId}/category` i `{ category }`, que respon `200` amb el moviment. Ordre: format → `MOVEMENT_NOT_FOUND` → `CATEGORY_NOT_ALLOWED` (`422`, codi nou). Es desa com a triada a mà encara que coincideixi amb l'automàtica, i no es pot tornar a l'automàtica. |
| P111 | [18.4](#184-filtre-category-a-get-apimovements) | Filtre `category` a `GET /api/movements`. Un valor que no és de la llista és `VALIDATION_ERROR`. |
| P112 | [18.5](#185-get-apianalysis) | L'anàlisi és `GET /api/analysis?month=YYYY-MM` i respon `{ month, previousMonth, isCurrentMonth, isOldestMonth, total, changePercent, categories }`. |
| P113 | [18.5](#185-get-apianalysis) | Arrodoniment mig cap amunt amb enters, també a les baixades (−2,5 % → −3 %). `changePercent: null` si el mes anterior no té despeses. Si dues categories han gastat el mateix, van en l'ordre de la P107. Amb el `changePercent` d'una categoria a `null`, la pantalla no en mostra la variació (decisió del PO, 29/11). |
| P114 | [18.5](#185-get-apianalysis), [18.6](#186-objecte-budget-i-get-apibudgets) | Un `month` mal format, futur o més antic que el cinquè mes anterior és `VALIDATION_ERROR`, sense codi propi. |
| P115 | [18.6](#186-objecte-budget-i-get-apibudgets), [18.7](#187-post-apibudgetscategory-i-post-apibudgetscategorydelete) | Pressupostos a `GET /api/budgets?month=` (sempre les 6 categories, també «Altres», en l'ordre de la història: decisió del PO, 29/11), `POST /api/budgets/{category}` amb `{ amount }`, sense màxim, i `POST /api/budgets/{category}/delete`, que respon `200` encara que no n'hi hagi cap. |
| P116 | [18.6](#186-objecte-budget-i-get-apibudgets) | Un pressupost nou o canviat val per a tot el mes actual i els següents; els mesos anteriors conserven el seu. |
| P117 | [18.6](#186-objecte-budget-i-get-apibudgets) | El `percent` del pressupost es trunca, i el `level` es calcula amb els imports exactes: `warning` del 80 % al 100 % inclòs, i `exceeded` per sobre. |
| P118 | [18.8](#188-avisos-de-pressupost) | Avisos `budget_warning` i `budget_exceeded` a la bústia, que es miren després de cada despesa nova o canvi de categoria del mes actual. Si una despesa passa els dos llindars de cop, només surt `budget_exceeded`. Posar o canviar un pressupost no n'envia cap. |
| P119 | [18.9](#189-xp-del-mes-complert) | Els XP del mes complert es miren a la primera petició protegida del mes nou, un cop per mes, i també per als mesos que no s'havien mirat. L'avís surt a dalt d'Inici amb el `pendingXp` de `GET /api/home` del contracte dels XP (T23.1), i no va a la bústia (decisió del PO, 29/11). |
| P120 | [18.12](#1812-model-intern) | El seed no té categories triades a mà ni pressupostos. |

Propostes dels pagaments en divisa i el client premium (T28.1, US-28, US-42 i US-29). Comencen a la P147, segons el repartiment de numeració de l'equip del 28/11 (P86–P106 de les sol·licituds rebudes, les dades del compte i les despeses dividides; P107–P120, categories; P121–P132, aportació automàtica; P133–P146, XP):

| # | Apartat | Proposta |
|---|---|---|
| P147 | [21](#21-pagaments-en-divisa-i-client-premium-us-28-us-42-i-us-29) | Els pagaments en divisa fan servir la taula fixa de 12.1 (`USD` `9123`), no l'«1 € = 1,10 $» dels exemples de la US-28 i la US-42: 20,00 $ → 18,25 € i 150,00 $ → 138,90 €. |
| P148 | [21.1](#211-origen-dun-pagament-en-divisa) | L'import en euros d'un pagament en divisa és `arrodonir(amount × rateBps / 10000)` (esmenat per la [P162](#7-propostes-del-contracte): arrodoniment **cap amunt**), i la comissió des dels euros, `max(arrodonir(eurAmount × 150 / 10000), 50)`. |
| P149 | [21.1](#211-origen-dun-pagament-en-divisa) | La pantalla tria l'origen (`subaccount` o `main`) i l'envia; el servidor mai no canvia d'origen pel seu compte. |
| P150 | [21.2](#212-get-apitransfersquote) | `GET /api/transfers/quote?currency&amount` → `{ currency, amount, rateBps, eurAmount, source, subaccountBalance, commission, charge, premium }`. |
| P151 | [21.3](#213-post-apitransfers-amb-divisa) | `POST /api/transfers` accepta `currency`, `source` i `expectedCharge`, i la resposta guanya `from` (el compte d'origen); `movement` és `null` si es paga des del subcompte. |
| P152 | [21.3](#213-post-apitransfers-amb-divisa) | Ordre de les validacions: format → `RECIPIENT_NOT_FOUND` → `SELF_TRANSFER` → `SUBACCOUNT_NOT_FOUND` → `INVALID_AMOUNT` → saldo de l'origen → `TRANSFER_LIMIT_EXCEEDED` → `QUOTE_CHANGED`. |
| P153 | [21.4](#214-qui-rep-i-moviments) | Les entrades de l'historial d'un subcompte guanyen `counterparty` (`null` als canvis). |
| P154 | [21.4](#214-qui-rep-i-moviments) | `Movement` guanya `fx` (`{ currency, amount, rateBps }`) i `commission`, `null` als moviments d'abans; les entrades d'historial de l'origen d'un canvi guanyen `commission`. |
| P155 | [21.5](#215-límit-diari-en-euros) | El límit diari d'enviament suma l'`eurAmount` dels pagaments en divisa, sense la comissió. |
| P156 | [21.6](#216-avisos-a-la-bústia-simulada) | Els avisos `transfer_sent` i `transfer_received` porten l'import en la divisa del pagament, també si qui rep el rep en euros. |
| P157 | [21.7](#217-límit-mensual-sense-comissió-del-client-premium) | El límit premium compta l'import en euros sencer de cada canvi i pagament des dels euros; la comissió de la part que el passa té el mínim de l'origen. |
| P158 | [21.7](#217-límit-mensual-sense-comissió-del-client-premium) | L'objecte `premium` és `{ monthlyLimit, remainingThisMonth, overLimit }`, amb el que queda després de l'operació (mai menys de `0`). |
| P159 | [21.7](#217-límit-mensual-sense-comissió-del-client-premium) | Seed: usuari 9 «Client premium» (`premium@evolt.test`, `@premium`) amb 10.000,00 €; els usuaris 1 a 8 són estàndard. `User` guanya `plan`. |
| P160 | [21.8](#218-get-apiexchangesquote) | `GET /api/exchanges/quote` dona el resum del canvi amb la comissió del premium; `POST /api/exchanges` aplica el que toca sense error i la resposta guanya `premium`. |
| P161 | [21.9](#219-errors) | Codis nous `INSUFFICIENT_SUBACCOUNT_BALANCE` (`422`, amb `details.currency`) i `QUOTE_CHANGED` (`409`, amb `details.quote`). |
| P162 | [21.1](#211-origen-dun-pagament-en-divisa), [21.4](#214-qui-rep-i-moviments) | L'import en euros d'un pagament es redona **cap amunt**: el càrrec mai no paga menys del valor exacte del que qui rep rep (10,00 $ → `913`, abans `912`). El saldo dels comptes i els canvi continuen amb l'arrodoniment de 12.1. |
| P163 | [21.2](#212-get-apitransfersquote) | Paràmetre opcional `source` (`"subaccount"` o `"main"`) a `GET /api/transfers/quote`: fixa l'origen de la cotització i la resposta el reflecteix; sense ell, l'autoselecció de sempre. |

Propostes del perfil, la contrasenya i les notificacions (T36.1, US-36, US-37 i US-38, PR #382). Comencen a la P162, després de les del pagament en divisa (P147–P161, PR #381), segons el repartiment de numeració de l'equip del 28/11:

| # | Apartat | Proposta |
|---|---|---|
| P162 | [22.1](#221-objecte-profile-i-get-apiprofile) | `GET /api/profile` → `Profile` `{ id, name, username, identifier, identifierType }`, les dades de l'usuari de la sessió per a «Editar el perfil». |
| P163 | [22.2](#222-post-apiprofile) | `POST /api/profile` amb `{ name }` (sense espais als extrems): buit → `INVALID_NAME`; més de 40 caràcters → `VALIDATION_ERROR`. Respon el `Profile`. |
| P164 | [22.2](#222-post-apiprofile) | El nom nou surt a tot el que es llegeix des d'ara (cerca, destinatari, moviments i avisos nous); els moviments i missatges ja creats es queden amb el nom que tenien. |
| P165 | [22.3](#223-post-apiprofileidentifiercode) | `POST /api/profile/identifier/code` amb `{ identifier }` envia un `verification_code` a la dada nova (regles de la US-02); tornar-la a cridar és «Envia'm un codi nou». Un sol canvi pendent per usuari. |
| P166 | [22.3](#223-post-apiprofileidentifiercode) | La dada nova no pot ser el meu `identifier` (`SAME_IDENTIFIER`) ni l'`identifier` o el telèfon d'un altre usuari (`ALREADY_REGISTERED`). |
| P167 | [22.4](#224-post-apiprofileidentifier) | `POST /api/profile/identifier` amb `{ identifier, code }`, amb l'ordre i els codis de 8.6; respon el `Profile`. |
| P168 | [22.4](#224-post-apiprofileidentifier) | En verificar-la, la dada antiga ja no serveix per entrar, cap sessió es tanca i, si la nova és un telèfon, també passa a ser el `phone` de la cerca. |
| P169 | [22.5](#225-post-apiprofilepassword) | `POST /api/profile/password` amb `{ currentPassword, newPassword }` → `{ status: "ok" }`. Ordre: format → `WEAK_PASSWORD` → `WRONG_CURRENT_PASSWORD` → `SAME_PASSWORD`. |
| P170 | [22.5](#225-post-apiprofilepassword) | Canviar-la manté aquesta sessió, tanca les altres i deixa el missatge `password_changed` a la bústia amb el text de la US-37. |
| P171 | [22.5](#errors-seguits-de-la-contrasenya-actual) | Comptador d'errors de la contrasenya actual separat del login; el 5è seguit tanca aquesta sessió i respon `401 TOO_MANY_PASSWORD_ATTEMPTS`. |
| P172 | [22.6](#226-preferències-de-notificacions) | `NotificationPreferences` `{ payments, requests, savings, budgets }`, totes `true` per defecte; Seguretat no hi és. `GET /api/profile/notifications` les dona. |
| P173 | [22.6](#post-apiprofilenotifications) | `POST /api/profile/notifications` amb una o més claus booleanes desa només aquestes i respon l'objecte sencer. |
| P174 | [22.7](#227-quins-avisos-filtra-cada-preferència) | Cada `type` de la bústia té una preferència (taula de 22.7); amb la preferència desactivada el missatge no es desa. El filtre és a `services/notifications.py`. |
| P175 | [22.8](#228-errors) | Codis nous `INVALID_NAME`, `SAME_IDENTIFIER`, `WRONG_CURRENT_PASSWORD`, `SAME_PASSWORD` (`422`) i `TOO_MANY_PASSWORD_ATTEMPTS` (`401`). |
| P176 | [22.10](#2210-model-intern) | `User` guanya `failed_password_changes` i `notification_preferences`; model `IdentifierChangeCode` i col·lecció `identifier_change_codes`; canviar l'identificador i la contrasenya són transaccions. |

Propostes de les guardioles compartides (T32.1, US-32). Comencen a la P177, després de les del perfil (P162–P176, PR #382), segons el repartiment de numeració de l'equip del 28/11:

| # | Apartat | Proposta |
|---|---|---|
| P177 | [23.1](#231-camps-nous-de-pot) | `Pot` guanya `shared`, `isCreator`, `myContribution` (el que hi ha aportat l'usuari de la sessió, menys el que n'ha retirat) i `members`. En una guardiola normal, `false`, `true`, `null` i `null`. |
| P178 | [23.2](#232-objecte-potmember) | `PotMember` té `user` (`UserSummary`), `status` (`member` o `pending`), `contributed`, `isCreator` i `isMe`. Ordre: qui l'ha creada, els membres per ordre d'acceptació i els pendents per ordre d'invitació (decisió del PO, 1/12). |
| P179 | [23.3](#233-crear-una-guardiola-compartida) | `POST /api/pots` accepta `shared` i `inviteeIds` (d'1 a 4). Ordre: format → `INVALID_POT_NAME` → `INVALID_TARGET` → `TOO_MANY_MEMBERS` → `INVALID_INVITEES`. Una compartida sense convidats és un error (decisió del PO, 1/12). |
| P180 | [23.4](#234-invitacions-a-get-apipots) | `GET /api/pots` respon `{ items, invitations }`: les compartides on l'usuari és membre van a `items`, en ordre de creació, i les invitacions pendents (`PotInvitation`), de la més recent a la més antiga (decisió del PO, 1/12). |
| P181 | [23.5](#235-acceptar-i-rebutjar) | `POST /api/pots/{potId}/accept` → `{ pot }` i `POST /api/pots/{potId}/reject` → `{ "status": "ok" }`, sense cos. Sense invitació pendent, `INVITATION_NOT_FOUND` (`404`, «Aquesta invitació ja no existeix.») (decisió del PO, 1/12). |
| P182 | [23.6](#236-aportar-i-retirar) | En una compartida, retirar més de `myContribution` dona `WITHDRAWAL_OVER_CONTRIBUTION` amb `details.contributed`, al lloc d'`INSUFFICIENT_POT_BALANCE`. |
| P183 | [23.7](#237-post-apipotspotidleave) | `POST /api/pots/{potId}/leave` → `{ balance, movement }`, amb un moviment «Retirada de <nom>» per `myContribution` (`null` si és `0`). Qui l'ha creada rep `CREATOR_CANNOT_LEAVE`, també en una guardiola normal (decisió del PO, 1/12). |
| P184 | [23.8](#238-efecte-sobre-altres-rutes) | El `totalSaved` de `GET /api/home` només compta el `myContribution` de les compartides (decisió del PO, 1/12). |
| P185 | [23.9](#239-avisos-a-la-bústia-simulada) | Avisos `pot_invitation` (a cada convidat) i `pot_invitation_rejected` (a qui l'ha creada). Acceptar i abandonar no n'envien cap. |
| P186 | [23.6](#236-aportar-i-retirar), [23.7](#237-post-apipotspotidleave) | XP: cada aportació dona XP a qui aporta; l'objectiu, a qui hi arriba; retirar i abandonar resten només aportacions de qui retira o abandona, i abandonar compta com una retirada del que torna: si no torna res, no resta cap XP. «Primera guardiola» només compta les guardioles creades (decisions del PO, 1/12 i 5/12). |
| P187 | [23.6](#236-aportar-i-retirar) | Programar l'aportació automàtica d'una compartida dona `AUTO_CONTRIBUTION_NOT_ALLOWED` (`422`). |
| P188 | [23.12](#2312-model-intern) | `PotMember` intern i `user_id` a les entrades de l'historial; a Firestore, la col·lecció `pot_members`. El seed no té cap guardiola compartida (decisió del PO, 1/12). |

---

## 8. Accés (US-01 a US-04)

Registre, verificació del codi, inici i tancament de sessió i recuperació de contrasenya. Tasca: T01.1 (issue #56).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T01.2 (backend) | [8.3](#83-identificador-email-o-telèfon), [8.4](#84-política-de-contrasenya), [8.5](#85-post-apiauthregister) i el seed de [8.13](#813-model-intern-de-laccés) |
| T02.1 (backend) | [8.6](#86-post-apiauthverify), [8.7](#87-post-apiauthresend-code) i [8.12](#812-get-apidevoutbox) |
| T03.1 (backend) | [8.2](#82-sessió), [8.8](#88-post-apiauthlogin) (sense el bloqueig) i [8.9](#89-post-apiauthlogout) |
| T03.2 (backend) | El bloqueig de [8.8](#88-post-apiauthlogin) i la caducitat per inactivitat de [8.2](#82-sessió) |
| T04.1 (backend) | [8.10](#810-post-apiauthforgot-password) i [8.11](#811-post-apiauthreset-password) |
| T01.3, T02.2, T03.3, T03.5, T04.2 (frontend) | Les pantalles que criden aquestes rutes |

Les proves d'acceptació de US-01 a US-04 són a [`docs/proves-acces.md`](proves-acces.md).

### 8.1 Límits de temps i d'intents

| Regla | Valor | Quan s'aplica |
|---|---|---|
| Caducitat del codi de verificació | 10 minuts | El codi ja no serveix quan han passat **600 segons o més** des que s'ha generat. |
| Codis de verificació incorrectes | 5 | El 5è codi incorrecte bloqueja el codi: cal demanar-ne un de nou. |
| Errors de login seguits | 5 | El 5è error seguit bloqueja el compte. Un login correcte posa el comptador a zero. |
| Bloqueig del compte | 15 minuts | El compte es desbloqueja quan arriba l'hora de `lockedUntil`. |
| Inactivitat de la sessió | 5 minuts | La sessió es tanca quan han passat **300 segons o més** des de l'última petició amb aquell token. |
| Caducitat de l'enllaç de recuperació | 30 minuts | L'enllaç ja no serveix quan han passat **1.800 segons o més** des que s'ha generat, o si ja s'ha fet servir. |

Tots aquests temps es calculen amb el rellotge del backend (`models/clock.py`), que els tests poden fixar.

#### Variables d'entorn de l'accés

Es llegeixen amb la resta de la configuració del backend (`ENABLE_DEV_ROUTES`, `FRONTEND_ORIGINS`...). Un valor booleà mal escrit es tracta com a `false`.

| Variable | Per defecte | Què fa | Apartat |
|---|---|---|---|
| `ALLOW_X_USER_ID` | `0` (des de la T03.5; abans, `1`) | Accepta la capçalera `X-User-Id` quan no hi ha token. Només per als tests i les eines locals. | [8.2](#transició-des-dx-user-id) |
| `FRONTEND_URL` | `http://localhost:5173` | Base de l'enllaç de recuperació. A Render, `https://f3-evolt.onrender.com`. | [8.10](#810-post-apiauthforgot-password) |
| `ENABLE_DEV_OUTBOX` | El mateix valor que `ENABLE_DEV_ROUTES` | Activa `GET /api/dev/outbox` encara que les altres rutes `/api/dev` estiguin desactivades. | [8.12](#812-get-apidevoutbox) |
| `DEV_OUTBOX_KEY` | Sense definir | Si està definida, `GET /api/dev/outbox` demana la capçalera `X-Dev-Key` amb aquest valor. A Render va com a secret. | [8.12](#812-get-apidevoutbox) |

### 8.2 Sessió

- El login ([8.8](#88-post-apiauthlogin)) i la verificació del codi ([8.6](#86-post-apiauthverify)) retornen un **`token`**: un string opac que el frontend no ha d'interpretar.
- A cada petició a una ruta protegida, el frontend l'envia a la capçalera:

```http
GET /api/home HTTP/1.1
Authorization: Bearer 9fJx2sQ0b7Wm4LrT1vYc8NnK3pZa6HdE5gUiOeRkXwA
```

- **Rutes protegides:** `GET /api/home`, `GET /api/movements`, `POST /api/topups` i totes les rutes noves de dades de l'usuari.
- **Rutes públiques:** `GET /api/health`, totes les de `/api/auth/*` i les eines `/api/dev/*`.
- **Inactivitat:** cada petició a una ruta protegida amb un token vàlid compta com a activitat, encara que acabi en error de negoci (p. ex. `AMOUNT_OVER_LIMIT`). Si han passat 5 minuts o més des de l'última activitat, la petició respon `401 SESSION_EXPIRED` i el token deixa de ser vàlid.
- Sense capçalera `Authorization`, o amb un token desconegut o ja tancat → `401 UNAUTHENTICATED`.
- Un usuari pot tenir **diverses sessions** obertes alhora (un dispositiu per sessió). El logout tanca només la seva; canviar la contrasenya les tanca totes ([8.11](#811-post-apiauthreset-password)).
- Les sessions es guarden on diu `STORAGE` ([8.13](#813-model-intern-de-laccés)): en memòria, reiniciar el backend les tanca totes; a Firestore, **sobreviuen als reinicis**. En tots dos casos, `POST /api/dev/reset` les tanca totes.
- Com guarda el token el frontend i si també té un temporitzador propi d'inactivitat ho decideix la T03.3. La referència sempre és la resposta del backend.

#### Transició des d'`X-User-Id`

Perquè la resta de blocs (guardioles, filtres, detall) no quedessin bloquejats mentre es feia el login, `X-User-Id` es va mantenir darrere de la variable d'entorn **`ALLOW_X_USER_ID`** (`1` activada, `0` desactivada). Des de la T03.5 és **desactivada per defecte**: només s'activa a propòsit, per als tests i les eines locals.

El backend resol l'usuari de cada ruta protegida en aquest ordre:

1. Si hi ha `Authorization: Bearer <token>`, fa servir el token, i els seus errors (`UNAUTHENTICATED`, `SESSION_EXPIRED`). `X-User-Id` s'ignora.
2. Si no hi ha token i `ALLOW_X_USER_ID=1`, aplica les regles de l'[apartat 2](#capçalera-x-user-id): sense capçalera, usuari 1.
3. Si no hi ha token i `ALLOW_X_USER_ID=0` → `401 UNAUTHENTICATED`.

| Moment | Valor per defecte d'`ALLOW_X_USER_ID` |
|---|---|
| Des de la T03.1 fins a la T03.5 | `1`: el frontend actual continua funcionant sense login. |
| Des de la T03.5 (actual) | `0`: el frontend ja no envia `X-User-Id`. Els tests de pytest l'activen a `tests/conftest.py`, i els que proven el comportament sense la capçalera la desactiven. |

El CORS ha d'acceptar la capçalera `Authorization` (T03.1).

### 8.3 Identificador (email o telèfon)

Les rutes d'accés reben un sol camp, **`identifier`**, que pot ser un email o un telèfon. Abans de comparar-lo o desar-lo, el backend el **normalitza**:

| Tipus | Com es reconeix | Normalització | Vàlid si | Exemple |
|---|---|---|---|---|
| Email | Conté `@` | Treu els espais del principi i del final i el passa a minúscules. | Té exactament una `@`, alguna cosa abans, i un domini amb almenys un punt amb text a banda i banda (`x.com`; no `x.` ni `.com`), sense espais. | `" Ana@X.com "` → `"ana@x.com"` |
| Telèfon | No conté `@` | Treu espais, `-`, `.`, `(` i `)`. Un `00` inicial passa a ser `+`. Un número de 9 xifres sense prefix rep `+34`. | És `+` seguit de 8 a 15 xifres, i la primera no és `0`. | `"612 34 56 78"` → `"+34612345678"` |

- Un `identifier` que no és vàlid retorna `422 VALIDATION_ERROR`, excepte al login, que respon `INVALID_CREDENTIALS` per no dir quina casella falla ([8.8](#88-post-apiauthlogin)).
- Les respostes que retornen l'`identifier` el donen **normalitzat**.
- Els missatges a un email surten pel canal `email` de la bústia simulada; els d'un telèfon, pel canal `sms` ([8.12](#812-get-apidevoutbox)).

### 8.4 Política de contrasenya

- **Mínim 8 caràcters, almenys una lletra majúscula i almenys un número** (`0`–`9`). Qualsevol majúscula compta, també les accentuades (`À`, `É`...).
- És la mateixa regla al registre (US-01) i a la contrasenya nova (US-04). El backend la defineix en **un sol lloc** (T01.2) i la reutilitza la T04.1.
- Si no la compleix → `422 WEAK_PASSWORD`.
- Una contrasenya de més de 72 bytes en UTF-8 → `422 VALIDATION_ERROR`, perquè bcrypt no en fa servir més.
- El frontend també la valida per mostrar l'error en vermell sense esperar, però la comprovació que mana és la del backend.
- La contrasenya **mai** es guarda en clar (es desa el hash amb bcrypt) i **mai** surt a cap resposta, log ni missatge de la bústia.

### 8.5 `POST /api/auth/register`

Crea un compte nou en estat **«pendent de verificació»** (US-01). **No obre cap sessió.**

**Cos de la petició:** `{ identifier, password, acceptedTerms }`

| Camp | Tipus | Descripció |
|---|---|---|
| `identifier` | string | Email o telèfon ([8.3](#83-identificador-email-o-telèfon)). |
| `password` | string | Contrasenya en clar; només viatja en aquesta petició ([8.4](#84-política-de-contrasenya)). |
| `acceptedTerms` | boolean | Ha de ser `true`: la casella «Accepto els termes i la política de privacitat». |

«Repeteix la contrasenya» només existeix a la pantalla: el frontend comprova que coincideixen i **no** l'envia.

**Ordre de les validacions.** S'aturen al primer error:

1. Format: falta un camp, un tipus no és correcte, `acceptedTerms` no és `true`, l'`identifier` no és vàlid o la contrasenya passa de 72 bytes → `VALIDATION_ERROR`.
2. Política de contrasenya → `WEAK_PASSWORD`.
3. L'`identifier` normalitzat ja existeix, tant si el compte és pendent com si és actiu → `409 ALREADY_REGISTERED`. Per exemple, si existeix `ana@x.com`, registrar `ANA@x.com` també falla.

**Resposta `201`:** `{ identifier, status }`

| Camp | Tipus | Descripció |
|---|---|---|
| `identifier` | string | L'identificador normalitzat. El frontend el fa servir a la pantalla «Verifica el teu compte». |
| `status` | `"pending"` | Sempre `"pending"` en registrar-se. |

**Efectes:**

- Es crea l'usuari en estat `pending`, amb el seu compte principal amb saldo `0`, sense moviments ni guardioles i amb XP `0`.
- Es genera un codi de verificació i es deixa a la bústia simulada ([8.12](#812-get-apidevoutbox)).

**Petició:**

```http
POST /api/auth/register HTTP/1.1
Content-Type: application/json

{
  "identifier": "Ana@X.com",
  "password": "Platja2026",
  "acceptedTerms": true
}
```

**Resposta `201`:**

```json
{
  "identifier": "ana@x.com",
  "status": "pending"
}
```

### 8.6 `POST /api/auth/verify`

Comprova el codi de 6 xifres, activa el compte i **obre la sessió** (US-02).

**Cos de la petició:** `{ identifier, code }`

| Camp | Tipus | Descripció |
|---|---|---|
| `identifier` | string | El mateix que al registre (es normalitza igual). |
| `code` | string | Exactament 6 xifres, p. ex. `"048213"`. És un string perquè no es perdin els zeros de l'esquerra. |

**Ordre de les validacions.** S'aturen al primer error:

1. Format: falta un camp, o `code` no són exactament 6 xifres → `VALIDATION_ERROR`. No compta com a intent.
2. No hi ha cap compte **pendent** amb aquest `identifier` (no existeix o ja està actiu) → `INVALID_CODE`. No compta com a intent i no revela si el compte existeix.
3. El codi actual ja ha rebut 5 codis incorrectes → `429 TOO_MANY_ATTEMPTS`, **encara que ara el codi sigui correcte**.
4. El codi ha caducat → `CODE_EXPIRED`. No compta com a intent.
5. El codi no és correcte → suma un intent fallit. Si és el 5è → `429 TOO_MANY_ATTEMPTS`; si no → `INVALID_CODE`.

Un codi antic que s'ha substituït amb «Envia'm un codi nou» ja no és el codi actual: es tracta com un codi incorrecte (pas 5).

**Resposta `200`:** `{ token }`, la mateixa que el login ([8.8](#88-post-apiauthlogin)). El compte passa a `active`, el codi deixa de servir i el frontend obre «Inici» amb aquest token.

**Petició:**

```http
POST /api/auth/verify HTTP/1.1
Content-Type: application/json

{
  "identifier": "ana@x.com",
  "code": "048213"
}
```

**Resposta `200`:**

```json
{
  "token": "9fJx2sQ0b7Wm4LrT1vYc8NnK3pZa6HdE5gUiOeRkXwA"
}
```

`INVALID_CODE` i `CODE_EXPIRED` porten el mateix text, perquè la US-02 mostra el mateix missatge en tots dos casos:

```json
{
  "code": "CODE_EXPIRED",
  "message": "El codi no és correcte o ha caducat."
}
```

### 8.7 `POST /api/auth/resend-code`

Envia un codi de verificació nou («Envia'm un codi nou», US-02).

**Cos de la petició:** `{ identifier }`

- `identifier` mal format → `VALIDATION_ERROR`.
- **Resposta `200`:** `{ status }`, amb `status` sempre `"ok"`. La resposta és la mateixa existeixi o no el compte, per no revelar quins comptes hi ha.
- Si hi ha un compte **pendent** amb aquest `identifier`: es genera un codi nou, l'anterior **deixa de servir**, el comptador d'intents torna a zero i els 10 minuts tornen a començar.
- Si el compte no existeix o ja està actiu, no s'envia res.
- A l'Sprint 1 no hi ha límit de reenviaments.

### 8.8 `POST /api/auth/login`

Inicia la sessió amb l'email o el telèfon i la contrasenya (US-03).

**Cos de la petició:** `{ identifier, password }`

**Ordre de les validacions.** S'aturen al primer error:

1. Format: falta un camp o un tipus no és correcte → `VALIDATION_ERROR`. **No** es valida la política de contrasenya.
2. L'`identifier` no és vàlid o no hi ha cap compte amb aquest `identifier` → `401 INVALID_CREDENTIALS`.
3. El compte està bloquejat → `423 ACCOUNT_LOCKED`, **encara que la contrasenya sigui correcta**. No compta com a error.
4. La contrasenya no és correcta → suma un error seguit. Si és el 5è: el compte queda bloquejat 15 minuts, el comptador torna a zero, s'envia un avís a la bústia simulada i la resposta és `423 ACCOUNT_LOCKED`. Si no, `401 INVALID_CREDENTIALS`.
5. La contrasenya és correcta però el compte és pendent → `403 ACCOUNT_NOT_VERIFIED`. El comptador d'errors torna a zero. El frontend pot portar l'usuari a «Verifica el teu compte» i demanar un codi nou ([8.7](#87-post-apiauthresend-code)).
6. Tot correcte: el comptador d'errors torna a zero i s'obre una sessió nova.

`INVALID_CREDENTIALS` és **idèntic** (estat, `code` i `message`) tant si el compte no existeix com si la contrasenya és errònia.

**Resposta `200`:** `{ token }`

| Camp | Tipus | Descripció |
|---|---|---|
| `token` | string | Token de sessió opac ([8.2](#82-sessió)). |

**Petició:**

```http
POST /api/auth/login HTTP/1.1
Content-Type: application/json

{
  "identifier": "demo@evolt.test",
  "password": "Evolt2026"
}
```

**Resposta `200`:**

```json
{
  "token": "9fJx2sQ0b7Wm4LrT1vYc8NnK3pZa6HdE5gUiOeRkXwA"
}
```

**Errors:**

```json
{
  "code": "INVALID_CREDENTIALS",
  "message": "L'email, el telèfon o la contrasenya no són correctes."
}
```

```json
{
  "code": "ACCOUNT_LOCKED",
  "message": "Compte bloquejat durant 15 minuts.",
  "details": { "lockedUntil": "2026-11-03T10:15:00+01:00" }
}
```

### 8.9 `POST /api/auth/logout`

Tanca la sessió actual («Tancar sessió», US-03).

- **Capçalera:** `Authorization: Bearer <token>`.
- **Cos de la petició:** cap.
- **Resposta `200`:** `{ status }`, amb `status` sempre `"ok"`.
- Si el token és vàlid, la sessió es tanca i el token deixa de servir.
- Respon `200` **sempre**, també sense capçalera o amb un token ja caducat o tancat: l'usuari vol sortir i no té sentit mostrar-li un error.
- La resposta porta cos JSON (no `204`), perquè l'`apiClient` del frontend espera JSON a totes les respostes.

### 8.10 `POST /api/auth/forgot-password`

Demana un enllaç per canviar la contrasenya («He oblidat la contrasenya», US-04).

**Cos de la petició:** `{ identifier }`

- Accepta email **o** telèfon. La US-04 parla d'email, però així qui s'ha registrat amb telèfon també pot recuperar el compte, i l'enllaç li arriba per SMS.
- `identifier` mal format → `VALIDATION_ERROR`.
- **Resposta `200`:** `{ status }`, amb `status` sempre `"ok"`, **existeixi o no el compte**. El frontend mostra sempre «Si l'email és correcte, rebràs un enllaç per canviar la contrasenya».
- Si el compte existeix (pendent, actiu o bloquejat): es genera un enllaç d'**un sol ús** que caduca als 30 minuts, l'enllaç anterior **deixa de servir** i es deixa a la bústia simulada.
- L'enllaç és `<FRONTEND_URL>/nova-contrasenya?token=<token>`. `FRONTEND_URL` és una variable d'entorn ([8.1](#variables-dentorn-de-laccés)): en local val `http://localhost:5173` i a Render, l'URL del frontend desplegat. La T04.2 crea aquesta ruta del frontend, que llegeix el `token` de l'URL.

### 8.11 `POST /api/auth/reset-password`

Canvia la contrasenya amb el token de l'enllaç («Nova contrasenya», US-04).

**Cos de la petició:** `{ token, password }`

| Camp | Tipus | Descripció |
|---|---|---|
| `token` | string | El `token` de l'URL de l'enllaç. |
| `password` | string | Contrasenya nova ([8.4](#84-política-de-contrasenya)). |

**Ordre de les validacions.** S'aturen al primer error:

1. Format → `VALIDATION_ERROR`.
2. El token no existeix, ja s'ha fet servir, s'ha substituït per un de més nou o ha caducat → `422 RESET_LINK_EXPIRED`. El frontend mostra «Aquest enllaç ha caducat» i el botó «Demanar-ne un de nou».
3. Política de contrasenya → `WEAK_PASSWORD`. El token **no** es gasta: l'usuari pot tornar-ho a provar amb el mateix enllaç.

**Resposta `200`:** `{ status }`, amb `status` sempre `"ok"`.

**Efectes:**

- La contrasenya canvia i el token queda gastat.
- **Totes les sessions** de l'usuari es tanquen (US-04: es tanquen les sessions dels altres dispositius). No s'obre cap sessió nova: l'usuari ha d'iniciar sessió amb la contrasenya nova.
- El compte es desbloqueja i el comptador d'errors de login torna a zero.
- L'estat del compte (pendent o actiu) no canvia.

### 8.12 `GET /api/dev/outbox`

Bústia simulada: eina de **desenvolupament**, com `POST /api/dev/reset`. En lloc d'enviar emails o SMS de veritat, el backend desa aquí els missatges. **No l'usa l'app**: serveix per llegir el codi o l'enllaç a les proves manuals, a la demo i als tests.

**Disponibilitat i protecció** (P46):

- La ruta existeix si `ENABLE_DEV_OUTBOX` és `true`. Per defecte pren el valor d'`ENABLE_DEV_ROUTES`, així que en local està activa i al desplegament no, tret que s'activi expressament ([8.1](#variables-dentorn-de-laccés)). Si no existeix, respon com qualsevol ruta no definida ([apartat 5](#5-errors)).
- Si `DEV_OUTBOX_KEY` està definida, la petició ha de portar la capçalera `X-Dev-Key` amb aquest valor; si falta o no coincideix → `401 UNAUTHENTICATED`. En local no es defineix i no cal cap capçalera.
- **Per què cal la clau:** la bústia conté codis i enllaços de recuperació de qualsevol compte. Oberta a l'URL pública, qualsevol persona podria demanar «He oblidat la contrasenya» per a `demo@evolt.test`, llegir-ne l'enllaç i canviar-li la contrasenya. Per tant, **al desplegament la bústia només s'activa amb `DEV_OUTBOX_KEY` definida**.
- La clau va com a secret a Render i es comparteix només dins de l'equip; **mai** al repositori ni a l'URL (`?key=`), perquè quedaria a l'historial del navegador i als logs. A la demo es llegeix la bústia amb `docs/api.http` o `curl`.

**Paràmetre de consulta opcional:** `to`, un `identifier`. Es normalitza i només es retornen els missatges per a aquell destinatari.

**Resposta `200`:** `{ messages }`, del més recent al més antic.

| Camp | Tipus | Descripció |
|---|---|---|
| `to` | string | Destinatari, normalitzat. |
| `channel` | `"email"` \| `"sms"` | Segons si el destinatari és un email o un telèfon. |
| `type` | `"verification_code"` \| `"account_locked"` \| `"password_reset"` | Per què s'ha enviat. |
| `text` | string | Text del missatge, en català. |
| `date` | string | Data ISO 8601, com a la resta de l'API. |
| `code` | string | **Només** a `verification_code`: el codi de 6 xifres. |
| `link` | string | **Només** a `password_reset`: l'enllaç complet. |

Com als errors (P6), les claus `code` i `link` no apareixen als missatges que no en tenen.

**Petició:**

```http
GET /api/dev/outbox?to=ana@x.com HTTP/1.1
```

Al desplegament, amb la clau:

```http
GET /api/dev/outbox?to=ana@x.com HTTP/1.1
X-Dev-Key: <DEV_OUTBOX_KEY>
```

**Resposta:**

```json
{
  "messages": [
    {
      "to": "ana@x.com",
      "channel": "email",
      "type": "verification_code",
      "text": "El teu codi d'Evolt és 048213. Caduca en 10 minuts.",
      "date": "2026-11-03T10:00:00+01:00",
      "code": "048213"
    }
  ]
}
```

Textos dels altres dos tipus (els avisos d'enviament, `transfer_sent` i `transfer_received`, són a [13.7](#137-avisos-a-la-bústia-simulada), el de les sol·licituds, `money_request`, a [14.6](#146-avís-a-la-bústia-simulada), el de rebutjar-ne una, `money_request_rejected`, a [15.6](#156-avisos-a-la-bústia-simulada), i el de les transferències d'un altre banc, `incoming_transfer`, a [16.4](#164-avís-a-la-bústia-simulada)):

- `account_locked`: «Hem bloquejat el teu compte d'Evolt durant 15 minuts després de 5 intents fallits. Si no has estat tu, canvia la contrasenya.»
- `password_reset`: «Per canviar la contrasenya d'Evolt, obre aquest enllaç. Caduca en 30 minuts: <enllaç>»

`POST /api/dev/reset` buida la bústia.

### 8.13 Model intern de l'accés

Aquest apartat és per al backend. El frontend no en depèn.

**Emmagatzematge** (P20, acceptada). Amb `STORAGE=firestore`, les dades es guarden a **Cloud Firestore** (TR01.1, #106); sense, en memòria com a l'Sprint 0:

- Només el backend parla amb Firestore, amb la llibreria de Google `google-cloud-firestore` (la mateixa que fa servir l'Admin SDK, `firebase-admin`). El frontend **no** usa Firebase: continua cridant només aquesta API.
- El login el fa el nostre backend tal com descriu aquest apartat. **No** es fa servir Firebase Auth.
- Les credencials del compte de servei es llegeixen d'una variable d'entorn i **mai** es pugen al repositori.
- En local i als tests s'usa l'**emulador de Firestore** o els repositoris en memòria; una variable d'entorn tria quin. Els serveis no canvien: només canvien els repositoris.
- El contracte de les rutes és el mateix en tots dos casos. Les sessions es desen pel hash del token, no pel token.

| Col·lecció | Contingut |
|---|---|
| `users`, `accounts`, `pots`, `pot_movements`, `movements`, `movement_reports` | Les dades de l'Sprint 0, l'estalvi i els informes (seed, saldos, historials, moviments). |
| `user_identifiers` | Un document per email o telèfon (amb el hash com a id): impedeix dos registres amb el mateix identificador encara que arribin alhora. |
| `sessions`, `verification_codes`, `password_reset_tokens` | Les dades de l'accés (taula següent). Les sessions i els enllaços es desen pel **hash** del token. |
| `outbox` | La bústia simulada ([8.12](#812-get-apidevoutbox)). |
| `counters` | Un sol document amb els comptadors dels ids nous (`mov-NN`, `EVT-NNNNNN`, `pot-NN`, `pmov-NN`, `rep-NN`, usuaris i bústia): Firestore no té autoincrement. |

Les dates es desen com a `Timestamp` de Firestore (UTC) i el backend les converteix a `Europe/Madrid` en llegir-les, de manera que l'API continua donant-les com a l'[apartat 1](#dates). Les operacions que escriuen més d'una cosa es fan dins d'una **transacció** de Firestore, perquè siguin tot o res: el registre, la verificació, la recàrrega, crear una guardiola, l'aportació, l'informe d'un moviment, «He oblidat la contrasenya» i la contrasenya nova. En memòria, el mateix codi les fa amb un pany. Un error de negoci (p. ex. un codi incorrecte que compta com a intent) no desfà el que el servei ja ha escrit, igual que en memòria.

| Model | Camps nous | Notes |
|---|---|---|
| `User` | `identifier`, `identifier_type` (`email` / `phone`), `password_hash`, `status` (`pending` / `active`), `failed_logins`, `locked_until` | `password_hash` amb bcrypt. `locked_until` és `None` si no està bloquejat. |
| `VerificationCode` | `user_id`, `code`, `created_at`, `failed_attempts` | Com a màxim un codi vàlid per usuari. |
| `PasswordResetToken` | `token`, `user_id`, `created_at`, `used` | Com a màxim un enllaç vàlid per usuari. |
| `Session` | `token`, `user_id`, `last_activity` | Diverses per usuari. |
| `OutboxMessage` | Els camps de [8.12](#812-get-apidevoutbox) | Només per a desenvolupament. |

- Els codis de 6 xifres i els tokens es generen amb el mòdul `secrets` de Python (p. ex. `secrets.token_urlsafe`), **no** amb `random`.
- Tots els temps fan servir el rellotge injectable de `models/clock.py`, perquè els tests puguin fixar l'hora.
- Les noves dades s'afegeixen al seed i es reinicien amb `POST /api/dev/reset`, com la resta.

**Credencials del seed**. Són fictícies i serveixen per a la demo i les proves:

| Usuari | `identifier` | Contrasenya | Estat |
|---|---|---|---|
| 1 (compte amb moviments) | `demo@evolt.test` | `Evolt2026` | `active` |
| 2 (compte buit) | `buit@evolt.test` | `Evolt2026` | `active` |

El domini `.test` està reservat i no pot arribar a cap bústia real. Els mocks del frontend han de fer servir les mateixes credencials. Des de la T13.2 el seed té vuit usuaris, tots amb aquesta contrasenya ([13.9](#139-model-intern)).

### 8.14 Textos dels errors d'accés

Textos orientatius de `message` ([apartat 5](#5-errors)). Surten dels criteris d'acceptació de les US, perquè el frontend els pugui mostrar tal qual si vol.

| `code` | `message` |
|---|---|
| `UNAUTHENTICATED` | «Cal iniciar sessió.» |
| `SESSION_EXPIRED` | «La sessió s'ha tancat per inactivitat.» |
| `WEAK_PASSWORD` | «La contrasenya ha de tenir 8 caràcters, una majúscula i un número.» |
| `ALREADY_REGISTERED` | «Aquest email o telèfon ja té un compte.» |
| `INVALID_CODE` | «El codi no és correcte o ha caducat.» |
| `CODE_EXPIRED` | «El codi no és correcte o ha caducat.» |
| `TOO_MANY_ATTEMPTS` | «Has fet massa intents. Demana un codi nou.» |
| `INVALID_CREDENTIALS` | «L'email, el telèfon o la contrasenya no són correctes.» |
| `ACCOUNT_LOCKED` | «Compte bloquejat durant 15 minuts.» |
| `ACCOUNT_NOT_VERIFIED` | «Has de verificar el compte abans d'iniciar sessió.» |
| `RESET_LINK_EXPIRED` | «Aquest enllaç ha caducat.» |

---

## 9. Guardioles (US-17 i US-18)

Crear guardioles, llistar-les, aportar-hi diners del compte principal i consultar-ne l'historial. Tasca: T17.1 (issue #71).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T17.2 (backend) | [9.1](#91-objecte-pot), [9.2](#92-get-apipots), [9.3](#93-post-apipots) i les guardioles del seed de [9.8](#98-model-intern-de-lestalvi) |
| T18.1 (backend) | [9.4](#94-post-apipotspotidcontributions), [9.5](#95-get-apipotspotidmovements), [9.6](#96-efecte-sobre-altres-rutes) i l'historial de [9.8](#98-model-intern-de-lestalvi) |
| T17.3, T17.4, T18.2, T18.4 (frontend) | Les pantalles que criden aquestes rutes |

Totes les rutes d'aquest apartat són **rutes protegides** i resolen l'usuari igual que la resta: amb `X-User-Id` ([apartat 2](#2-usuari-actual-i-estat-del-servei)) mentre estigui permesa, i a partir de la T03.1 amb la sessió ([apartat 8.2](#82-sessió)). Cada usuari només veu i modifica les seves guardioles. Segueixen les convencions de l'[apartat 1](#1-convencions-generals): imports en cèntims enters, dates ISO 8601 amb el desplaçament de Madrid i claus en camelCase.

Els exemples d'aquest apartat fan servir les dades de l'usuari 1 del seed: compte principal amb `379521` (3.795,21 €) i tres guardioles que sumen `30000` (300,00 €). Les dates d'exemple són del 3/11/2026 (`+01:00`, horari d'hivern).

### 9.1 Objecte `Pot`

Una guardiola de l'usuari. És el mateix objecte a totes les respostes d'aquest apartat.

| Camp | Tipus | Notes |
|---|---|---|
| `id` | string | Identificador opac, com `Movement.id` (P1). El frontend no l'ha d'interpretar. Format `pot-01`, `pot-02`… |
| `name` | string | Mai buit: té almenys un caràcter que no és un espai. |
| `balance` | integer | Cèntims, `≥ 0`. Una guardiola nova té `0`. |
| `target` | integer \| `null` | Objectiu en cèntims, `> 0`. Val `null` si la guardiola no en té, perquè és opcional. |
| `color` | string | Un dels valors de la llista tancada següent. |

Valors de `color` (llista tancada):

| Valor | Notes |
|---|---|
| `purple` | Valor per defecte si no se n'envia cap. És el lila de la guia d'estil. |
| `blue` | |
| `teal` | |
| `orange` | |
| `pink` | |
| `yellow` | |

- No hi ha verd ni vermell: la guia d'estil els reserva per als ingressos, les despeses i els errors.
- El backend només guarda el nom del color. Quin to exacte es pinta el decideix el frontend.

Exemple:

```json
{
  "id": "pot-01",
  "name": "Vacances",
  "balance": 15000,
  "target": 100000,
  "color": "blue"
}
```

> Des de l'Sprint 2, `Pot` també porta `percentage` i `goalStatus`, el progrés cap a l'objectiu (US-20, [11.1](#111-progrés-de-pot)).
>
> Des de l'Sprint 3, també porta `shared`, `isCreator`, `myContribution` i `members`, per a les guardioles compartides (US-32, [23.1](#231-camps-nous-de-pot)).

### 9.2 `GET /api/pots`

Les guardioles de l'usuari (US-17).

**Resposta `200`:** `{ items }`

| Camp | Tipus | Descripció |
|---|---|---|
| `items` | `Pot[]` | Totes les guardioles de l'usuari, en ordre de creació, de la més antiga a la més nova. Pot ser una llista buida. |

- No té paginació: a la demo, un usuari té poques guardioles.
- Un usuari sense guardioles rep `{ "items": [] }`. És l'estat buit de US-17 (criteri 2): el frontend mostra «Encara no tens cap guardiola».

**Petició:**

```http
GET /api/pots HTTP/1.1
```

**Resposta:**

```json
{
  "items": [
    {
      "id": "pot-01",
      "name": "Vacances",
      "balance": 15000,
      "target": 100000,
      "color": "blue"
    },
    {
      "id": "pot-02",
      "name": "Emergències",
      "balance": 10000,
      "target": null,
      "color": "orange"
    },
    {
      "id": "pot-03",
      "name": "Regal d'aniversari",
      "balance": 5000,
      "target": 8000,
      "color": "pink"
    }
  ]
}
```

**Usuari sense guardioles** (`X-User-Id: 2`):

```json
{
  "items": []
}
```

### 9.3 `POST /api/pots`

Crea una guardiola (US-17).

**Cos de la petició:** `{ name, target?, color? }`

| Camp | Tipus | Descripció |
|---|---|---|
| `name` | string | Obligatori. Es desa sense els espais del principi i del final. |
| `target` | integer \| `null` | Opcional. Objectiu en cèntims. Si no s'envia, o val `null`, la guardiola no té objectiu. |
| `color` | string | Opcional. Un dels valors de [9.1](#91-objecte-pot). Si no s'envia, o val `null`, és `purple`. |

**Resposta `201`:** `{ pot, xp }`

> Fins a la US-23 la resposta era el `Pot` sol. Ara crear una guardiola pot canviar dues coses, la guardiola i els XP ([20.3](#203-xp-a-les-respostes-de-les-accions) i [20.8](#208-efecte-sobre-altres-rutes)).

- La guardiola neix amb `balance: 0`.
- El `pot` és exactament el mateix objecte que surt a `GET /api/pots`. La recàrrega i l'aportació retornen un objecte amb diverses claus perquè canvien més d'una cosa (el saldo i el moviment).

**Ordre de les validacions.** S'aturen al primer error:

1. Format del cos → `VALIDATION_ERROR`:
   - falta `name` o no és un string;
   - `target` no és un enter JSON estricte, com a P5 (`"300"`, `300.5` i `300.0` no valen);
   - `color` no és de la llista tancada.
2. `name` buit o només amb espais → `INVALID_POT_NAME`.
3. `target ≤ 0` → `INVALID_TARGET`.

**Regles:**

- Si hi ha un error, no es crea res.
- No hi ha límit de guardioles (assumpte de US-17).
- Es poden repetir noms.
- Fora de l'abast d'aquest sprint: editar i esborrar guardioles, que no són als criteris de US-17.

**Petició:**

```http
POST /api/pots HTTP/1.1
Content-Type: application/json

{
  "name": "Viatge",
  "target": 30000,
  "color": "teal"
}
```

**Resposta `201`:**

```json
{
  "id": "pot-04",
  "name": "Viatge",
  "balance": 0,
  "target": 30000,
  "color": "teal"
}
```

### 9.4 `POST /api/pots/{potId}/contributions`

Aporta diners del compte principal a una guardiola (US-18).

**Cos de la petició:** `{ amount }`

| Camp | Tipus | Descripció |
|---|---|---|
| `amount` | integer | Import de l'aportació en cèntims. Obligatori. Enter JSON estricte, com a P5. |

**Resposta `201`:** `{ balance, pot, movement, xp }`

| Camp | Tipus | Descripció |
|---|---|---|
| `balance` | integer | Saldo **nou** del compte principal, en cèntims. |
| `pot` | `Pot` | La guardiola amb el saldo nou. |
| `movement` | `Movement` | El moviment que s'ha creat al compte principal. |
| `xp` | `xp` | Objecte `xp` de [20.3](#203-xp-a-les-respostes-de-les-accions): els canvis d'XP que ha fet l'aportació, el total nou i el nivell. |

Amb aquesta resposta, el frontend pot pintar el tic verd «Has aportat X € a <nom>» i actualitzar els dos saldos sense tornar a demanar res.

**Ordre de les validacions.** S'aturen al primer error:

1. Format del cos: `amount` falta o no és un enter JSON estricte → `VALIDATION_ERROR`.
2. La guardiola no existeix o és d'un altre usuari → `POT_NOT_FOUND`. La resposta és la mateixa en tots dos casos, perquè no es pugui saber si una guardiola d'un altre usuari existeix. Un `potId` amb un format qualsevol (p. ex. `abc`) també dona `POT_NOT_FOUND`.
3. `amount ≤ 0` → `INVALID_AMOUNT`, el mateix codi que a la recàrrega.
4. `amount` més gran que el saldo del compte principal → `INSUFFICIENT_BALANCE`.

**Regles:**

- Aportar **exactament** tot el saldo del compte principal està permès, perquè el criteri diu «no més gran que el saldo principal». El compte es queda a `0`.
- **Tot o res** (US-18, criteris 4, 7 i 8). Una aportació fa quatre canvis: el saldo del compte, el saldo de la guardiola, un moviment nou al compte i una entrada nova a l'historial de la guardiola. O es fan tots quatre, o no se'n fa cap. Si hi ha un error, no canvia res.
- **Moviment del compte principal.** Cada aportació crea, en la mateixa operació, un moviment del compte principal (decisió de l'equip: així el saldo del compte continua sent la suma dels seus moviments):
  - `type: "expense"`;
  - `amount` igual a l'aportació;
  - `concept: "Aportació a <nom de la guardiola>"`, p. ex. `"Aportació a Vacances"`;
  - `icon: "savings"`, un valor nou de la llista de l'[apartat 3](#3-objecte-movement). Si el frontend rep una icona que no coneix, mostra `other` (`frontend/src/models/movement.ts`), així que la icona nova no trenca res;
  - `date`: el moment de l'aportació;
  - `counterparty: null`, `status: "completed"` i una `reference` nova, com tots els moviments nous ([10.1](#101-camps-nous-de-movement), P38);
  - `kind` intern `"other"`, perquè no compti per al límit diari de recàrrega.
- **Casos límit**:
  - Es pot aportar a una guardiola que ja ha arribat a l'objectiu, o que el passaria: els criteris no ho prohibeixen, i l'objectiu és una meta, no un límit.
  - Dues aportacions alhora s'apliquen una darrere l'altra. La segona es valida amb el saldo que ha deixat la primera: si ja no n'hi ha prou, rep `INSUFFICIENT_BALANCE`. El saldo del compte mai pot quedar negatiu.
- Fins a l'Sprint 3, aportar no donava XP. Des de la US-23, en dona i la resposta porta `xp` ([20.3](#203-xp-a-les-respostes-de-les-accions) i [20.4](#204-quan-es-guanyen-i-es-perden-xp)).

**Petició:**

```http
POST /api/pots/pot-01/contributions HTTP/1.1
Content-Type: application/json

{
  "amount": 3000
}
```

**Resposta `201`** (saldo anterior del compte: `379521`; saldo anterior de la guardiola: `15000`):

```json
{
  "balance": 376521,
  "pot": {
    "id": "pot-01",
    "name": "Vacances",
    "balance": 18000,
    "target": 100000,
    "color": "blue"
  },
  "movement": {
    "id": "mov-31",
    "amount": 3000,
    "concept": "Aportació a Vacances",
    "date": "2026-11-03T10:00:00+01:00",
    "type": "expense",
    "icon": "savings",
    "counterparty": null,
    "status": "completed",
    "reference": "EVT-000031"
  }
}
```

### 9.5 `GET /api/pots/{potId}/movements`

L'historial d'una guardiola (US-18, criteri 6).

**Resposta `200`:** `{ items }`

| Camp | Tipus | Descripció |
|---|---|---|
| `items` | Entrada[] | Les entrades de l'historial, de la més recent a la més antiga, sense paginació. |

Cada entrada de l'historial:

| Camp | Tipus | Notes |
|---|---|---|
| `id` | string | Identificador opac. Format `pmov-01`, `pmov-02`… |
| `amount` | integer | Cèntims, sempre `> 0`. |
| `concept` | string | `"Aportació"` a les aportacions. `"Saldo inicial"` a l'entrada inicial de les guardioles del seed ([9.8](#98-model-intern-de-lestalvi)). `"Retirada"` a les retirades ([11.3](#113-historial-de-la-guardiola)). |
| `date` | string | ISO 8601 amb desplaçament. |
| `type` | `"income"` \| `"expense"` | Des del punt de vista de la **guardiola**: una aportació hi fa entrar diners, i per tant és `income`. El frontend la mostra en verd i amb «+». Una retirada és `expense`, en vermell i amb «−» ([11.3](#113-historial-de-la-guardiola)). |

- L'historial és de la guardiola, no del compte. Per això l'aportació hi surt com a `income` amb el concepte «Aportació», mentre que al compte principal surt com a `expense` amb el concepte «Aportació a <nom>».
- El saldo d'una guardiola és sempre la suma del seu historial; amb les retirades, una suma amb signe ([11.3](#113-historial-de-la-guardiola)).
- Si dues entrades tenen la mateixa data, va primer la creada més tard, com a P4.
- La guardiola no existeix o és d'un altre usuari → `POT_NOT_FOUND`.

**Petició** (després de l'aportació de l'exemple de 9.4):

```http
GET /api/pots/pot-01/movements HTTP/1.1
```

**Resposta:**

```json
{
  "items": [
    {
      "id": "pmov-04",
      "amount": 3000,
      "concept": "Aportació",
      "date": "2026-11-03T10:00:00+01:00",
      "type": "income"
    },
    {
      "id": "pmov-01",
      "amount": 15000,
      "concept": "Saldo inicial",
      "date": "2026-10-04T10:00:00+02:00",
      "type": "income"
    }
  ]
}
```

### 9.6 Efecte sobre altres rutes

Després d'una aportació (US-18, criteri 4):

- `GET /api/home`: el `balance` baixa i el `totalSaved` puja exactament el mateix import. La suma `balance + totalSaved` no canvia.
- El moviment del compte principal surt el primer a `lastMovements` i a `GET /api/movements`.
- El límit diari de recàrrega no canvia: l'aportació no és una recàrrega.

Exemple amb l'aportació de 9.4:

| | `balance` | `totalSaved` | `balance + totalSaved` |
|---|---|---|---|
| Abans | `379521` | `30000` | `409521` |
| Després | `376521` | `33000` | `409521` |

Crear una guardiola no canvia res a `GET /api/home`: neix amb saldo `0`.

### 9.7 Errors

Els codis són a la taula de l'[apartat 5](#taula-de-codis). Els missatges són orientatius: el frontend decideix a partir del `code`.

| `code` | HTTP | Ruta | Quan |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | Totes les de `POST` | El cos està mal format ([9.3](#93-post-apipots), [9.4](#94-post-apipotspotidcontributions)) |
| `INVALID_POT_NAME` | 422 | `POST /api/pots` | El nom és buit o només té espais |
| `INVALID_TARGET` | 422 | `POST /api/pots` | `target ≤ 0` |
| `POT_NOT_FOUND` | 404 | Les de `/api/pots/{potId}/…` | La guardiola no existeix o és d'un altre usuari |
| `INVALID_AMOUNT` | 422 | `POST /api/pots/{potId}/contributions` | `amount ≤ 0` |
| `INSUFFICIENT_BALANCE` | 422 | `POST /api/pots/{potId}/contributions` | L'aportació supera el saldo del compte principal |

- El `404` segueix la P11 ([apartat 7](#7-propostes-del-contracte)), que el preveu per als recursos que no existeixen.
- Un `POT_NOT_FOUND` és un error de negoci amb el seu `code`. No té res a veure amb el `500 INTERNAL_ERROR` de les rutes que no existeixen ([apartat 5](#taula-de-codis)).

`INVALID_POT_NAME`:

```json
{
  "code": "INVALID_POT_NAME",
  "message": "El nom de la guardiola no pot estar buit."
}
```

`INVALID_TARGET`:

```json
{
  "code": "INVALID_TARGET",
  "message": "L'objectiu ha de ser més gran que 0."
}
```

`INSUFFICIENT_BALANCE`:

```json
{
  "code": "INSUFFICIENT_BALANCE",
  "message": "No tens prou saldo."
}
```

`POT_NOT_FOUND`:

```json
{
  "code": "POT_NOT_FOUND",
  "message": "No s'ha trobat la guardiola."
}
```

### 9.8 Model intern de l'estalvi

Aquest apartat és per al backend. El frontend no en depèn.

- **`Pot`** guanya `target` (enter o `None`) i `color`, i el seu `id` passa a ser un string (P21). Continua tenint `user_id`, que no s'exposa.
- **Historial.** Cada entrada de l'historial pertany a una guardiola i té els camps de [9.5](#95-get-apipotspotidmovements). Com es desa ho proposa la T18.1.
- **Una aportació escriu quatre coses alhora:** el saldo del compte, el saldo de la guardiola, el moviment del compte i l'entrada de l'historial. Es valida tot abans d'escriure. Si una escriptura falla a mig camí, es desfan les anteriors abans de deixar sortir l'error.
- **Invariants:**
  - el saldo del compte és la suma dels `signed_amount` dels seus moviments;
  - el saldo d'una guardiola és la suma del seu historial;
  - `balance + totalSaved` és igual abans i després d'aportar.
- **Amb Firestore** (TR01.1, #106): les guardioles i el seu historial són les col·leccions `pots` i `pot_movements`, els ids surten dels comptadors i l'aportació va dins d'una **transacció**, com la recàrrega ([8.13](#813-model-intern-de-laccés)).
- **Seed**. Les tres guardioles de l'usuari 1 no canvien de nom ni de saldo, perquè en depenen els tests i els mocks del frontend. Guanyen:

  | `id` | `name` | `balance` | `target` | `color` | Entrada inicial de l'historial |
  |---|---|---|---|---|---|
  | `pot-01` | Vacances | `15000` | `100000` | `blue` | `pmov-01`, «Saldo inicial», `15000` |
  | `pot-02` | Emergències | `10000` | `null` | `orange` | `pmov-02`, «Saldo inicial», `10000` |
  | `pot-03` | Regal d'aniversari | `5000` | `8000` | `pink` | `pmov-03`, «Saldo inicial», `5000` |

  - Les entrades inicials tenen una data anterior a avui, com la resta del seed.
  - Les guardioles i les entrades noves continuen la numeració (`pot-04`, `pmov-04`…). Els comptadors es reinicien amb el seed (`POST /api/dev/reset`).
  - L'usuari 2 continua sense guardioles.

---

## 10. Moviments: filtres, detall i informe (US-10 i US-11)

Camps nous del moviment, filtres i cerca al llistat, detall d'un moviment, informe de problema i justificant. Tasca: T10.1 (issue #80).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T10.2 (backend) | [10.1](#101-camps-nous-de-movement) i el seed de [10.7](#107-model-intern-dels-moviments) |
| T10.3 (backend) | [10.2](#102-filtres-de-get-apimovements) |
| T11.1 (backend) | [10.3](#103-get-apimovementsmovementid) i [10.4](#104-post-apimovementsmovementidreports) |
| T10.4, T11.2 (frontend) | Les pantalles que fan servir aquestes rutes |
| T11.3 (frontend) | El justificant de [10.5](#105-justificant-pdf): el botó i la generació del PDF al navegador |

Totes les rutes d'aquest apartat són **rutes protegides** i resolen l'usuari igual que la resta: amb `X-User-Id` ([apartat 2](#2-usuari-actual-i-estat-del-servei)) mentre estigui permesa, i a partir de la T03.1 amb la sessió ([apartat 8.2](#82-sessió)). Cada usuari només veu els seus moviments. Segueixen les convencions de l'[apartat 1](#1-convencions-generals).

Els exemples fan servir les dades de l'usuari 1 del seed, suposant que avui és el **3/11/2026**. Els ids són els del seed (`mov-01` és el més antic i `mov-30`, el més recent). En canvi, els exemples de l'[apartat 4](#4-endpoints) són fictius i els seus ids no coincideixen amb el seed: per exemple, allà `mov-16` és una transferència i al seed és una recàrrega.

### 10.1 Camps nous de `Movement`

L'objecte `Movement` de l'[apartat 3](#3-objecte-movement) guanya tres camps. Com que l'objecte és el mateix a totes les respostes, els camps nous surten a la Home, al llistat, a la recàrrega, a l'aportació a una guardiola i al detall.

| Camp | Tipus | Notes |
|---|---|---|
| `counterparty` | string \| `null` | Qui paga o qui cobra (US-11). Mai és un text buit. La clau sempre hi és, amb `null` quan no n'hi ha. |
| `status` | `"completed"` \| `"pending"` | Llista tancada. La pantalla mostra «Completat» o «Pendent». |
| `reference` | string | Única entre tots els moviments i opaca: el frontend no l'ha d'interpretar. La genera el backend en crear el moviment, com l'`id`. Format `EVT-000031`. |

**Regla de `counterparty`**:

| Moviment | `counterparty` |
|---|---|
| Transferència o Bizum (`icon: "transfer"`) | El nom del contacte |
| Nòmina (`icon: "salary"`) | L'empresa que paga |
| Recàrrega i aportació a una guardiola | `null` |
| Compres, menjar, transport i altres pagaments | `null`: el concepte ja diu de què es tracta |

- L'alternativa, si es vol una contrapart a tots els pagaments, és posar-hi el nom del comerç. Caldria inventar un nom per a cada moviment del seed.
- Els noms són sempre inventats: cap dada personal real.

**Estat**:

- Un moviment pendent **ja compta al saldo**. El saldo continua sent la suma de tots els moviments, pendents o no: `status` només canvia l'etiqueta.
- Els moviments nous (recàrregues i aportacions) neixen amb `status: "completed"`, una `reference` nova i `counterparty: null`.

Exemple (un Bizum del seed):

```json
{
  "id": "mov-29",
  "amount": 1000,
  "concept": "Bizum enviat",
  "date": "2026-11-01T18:42:00+01:00",
  "type": "expense",
  "icon": "transfer",
  "counterparty": "Núria Soler",
  "status": "completed",
  "reference": "EVT-000029"
}
```

### 10.2 Filtres de `GET /api/movements`

Paràmetres de consulta nous (US-10), opcionals i combinables. Funcionen junt amb `offset` i `limit` ([4.2](#42-get-apimovements)). Noms:

| Paràmetre | Tipus | Què fa |
|---|---|---|
| `dateFrom` | string `YYYY-MM-DD` | Només moviments d'aquest dia o posteriors. |
| `dateTo` | string `YYYY-MM-DD` | Només moviments d'aquest dia o anteriors. |
| `type` | `"income"` \| `"expense"` | Només els moviments d'aquest tipus. Sense el paràmetre surten tots («Tots»). |
| `q` | string | Només els moviments que contenen aquest text al concepte o a la contrapart. |

**Regles:**

- **Dates:** dies naturals a `Europe/Madrid` ([apartat 1](#què-vol-dir-avui)), amb **els dos extrems inclosos**. El dia d'un moviment és el de la seva `date` a Madrid. Es pot fer servir només un dels dos extrems.
- **Text**:
  - El moviment surt si el text apareix com a part del concepte o de la contrapart (`super` troba «Supermercat»).
  - No es distingeixen majúscules ni accents: `recarrega` troba «Recàrrega», i `SUPER` troba el mateix que `super`.
  - S'ignoren els espais dels extrems. Un `q` buit o només amb espais no filtra.
- **Paginació:** els filtres s'apliquen **abans** de paginar. `nextOffset` es calcula sobre el resultat filtrat. L'ordre no canvia: data descendent i, si dues dates coincideixen, primer el creat més tard (P4).
- **Errors:** una data mal formada (p. ex. `2026-13-01` o `01/11/2026`), un `type` que no és `income` ni `expense`, o un `dateFrom` posterior a `dateTo` → `422 VALIDATION_ERROR`.
- **Sense resultats:** `200` amb `{ "items": [], "nextOffset": null }`. El frontend mostra «No hi ha resultats» (US-10, criteri 5).
- `GET /api/home` no té filtres: els `lastMovements` són sempre els 5 últims.

**Petició** (despeses que contenen «super», de dues en dues):

```http
GET /api/movements?type=expense&q=super&limit=2 HTTP/1.1
```

**Resposta:**

```json
{
  "items": [
    {
      "id": "mov-28",
      "amount": 4590,
      "concept": "Supermercat",
      "date": "2026-11-01T18:42:00+01:00",
      "type": "expense",
      "icon": "shopping",
      "counterparty": null,
      "status": "completed",
      "reference": "EVT-000028"
    },
    {
      "id": "mov-23",
      "amount": 6120,
      "concept": "Supermercat",
      "date": "2026-10-27T17:40:00+01:00",
      "type": "expense",
      "icon": "shopping",
      "counterparty": null,
      "status": "completed",
      "reference": "EVT-000023"
    }
  ],
  "nextOffset": 2
}
```

La pàgina següent (`offset=2`) retorna `mov-13` i `mov-06`, amb `nextOffset: null`: en total hi ha 4 «Supermercat».

**Petició** (rang de dates, amb els dos extrems inclosos):

```http
GET /api/movements?dateFrom=2026-11-01&dateTo=2026-11-02 HTTP/1.1
```

Retorna `mov-30` (del 2/11) i `mov-29` i `mov-28` (de l'1/11), amb `nextOffset: null`.

**Error** (`dateFrom` posterior a `dateTo`):

```http
GET /api/movements?dateFrom=2026-11-02&dateTo=2026-11-01 HTTP/1.1
```

```json
{
  "code": "VALIDATION_ERROR",
  "message": "Les dades de la petició no són vàlides."
}
```

### 10.3 `GET /api/movements/{movementId}`

El detall d'un moviment (US-11, criteri 1).

**Resposta `200`:** l'objecte `Movement` sencer ([apartat 3](#3-objecte-movement) i [10.1](#101-camps-nous-de-movement)): l'import i el tipus, la data i l'hora, l'estat, la contrapart i la referència.

- Si el moviment no existeix o és d'un altre usuari → `MOVEMENT_NOT_FOUND`. La resposta és la mateixa en tots dos casos, perquè no es pugui saber si un moviment d'un altre usuari existeix. Un `movementId` amb un format qualsevol (p. ex. `abc`) també dona `MOVEMENT_NOT_FOUND`.

**Petició:**

```http
GET /api/movements/mov-30 HTTP/1.1
```

**Resposta `200`:**

```json
{
  "id": "mov-30",
  "amount": 2350,
  "concept": "Restaurant La Plaça",
  "date": "2026-11-02T21:15:00+01:00",
  "type": "expense",
  "icon": "food",
  "counterparty": null,
  "status": "pending",
  "reference": "EVT-000030"
}
```

### 10.4 `POST /api/movements/{movementId}/reports`

Informe d'un problema amb un moviment (US-11, criteri 3).

**Cos de la petició:** `{ description }`

| Camp | Tipus | Descripció |
|---|---|---|
| `description` | string | Obligatori. Què passa amb el moviment, explicat per l'usuari. |

**Resposta `201`:** `{ id, movementId, description, createdAt }`

| Camp | Tipus | Descripció |
|---|---|---|
| `id` | string | Identificador opac de l'informe. Format `rep-01`, `rep-02`… |
| `movementId` | string | El moviment al qual està vinculat. |
| `description` | string | La descripció desada, sense els espais dels extrems. |
| `createdAt` | string | Data ISO 8601 amb el desplaçament de Madrid. |

**Ordre de les validacions.** S'aturen al primer error:

1. Format del cos: falta `description` o no és un string → `VALIDATION_ERROR`.
2. El moviment no existeix o és d'un altre usuari → `MOVEMENT_NOT_FOUND`.
3. La descripció és buida, només té espais o passa de **500 caràcters** (un cop trets els espais dels extrems) → `INVALID_DESCRIPTION`.

**Regles:**

- Si hi ha un error, no es desa res.
- Es poden enviar diversos informes sobre el mateix moviment.
- L'informe es desa on diu `STORAGE`, com la resta de dades: en memòria, o a la col·lecció `movement_reports` de Firestore (TR01.1, [8.13](#813-model-intern-de-laccés)). **No s'envia enlloc**. `POST /api/dev/reset` l'esborra.
- En aquest sprint no hi ha cap ruta per consultar els informes: el frontend mostra la confirmació a partir de la resposta `201`.

**Petició:**

```http
POST /api/movements/mov-30/reports HTTP/1.1
Content-Type: application/json

{
  "description": "No reconec aquest pagament: aquell dia no vaig anar a aquest restaurant."
}
```

**Resposta `201`:**

```json
{
  "id": "rep-01",
  "movementId": "mov-30",
  "description": "No reconec aquest pagament: aquell dia no vaig anar a aquest restaurant.",
  "createdAt": "2026-11-03T10:00:00+01:00"
}
```

### 10.5 Justificant PDF

El justificant (US-11, criteri 2) es genera **al navegador**, amb **jsPDF** (llicència MIT), a partir de les dades que la pantalla «Detall del moviment» ja ha rebut de [10.3](#103-get-apimovementsmovementid). El botó és «Descarregar justificant». No hi ha cap ruta ni cap servei extern, així que funciona igual amb les dades en memòria, amb Firestore i amb els mocks.

La Cloud Function que s'havia decidit abans demanava el pla Blaze de Firebase, amb una targeta, i el PO la va descartar.

- El PDF és una còpia del que mostra la pantalla: el servidor no el guarda ni el signa.
- La font DejaVu Sans va dins del fitxer, perquè les fonts bàsiques de PDF no tenen el signe «−». jsPDF i la font es carreguen només en tocar el botó.
- Si no es poden carregar (per exemple, sense connexió), surt un error propi de la pantalla, sense cap `code`, i el detall continua visible. El navegador recorda la càrrega fallida, així que per tornar-ho a provar cal recarregar la pàgina, i el missatge ho diu.
- El PDF porta les mateixes dades que la pantalla «Detall del moviment» ([10.3](#103-get-apimovementsmovementid)): el concepte, l'import amb el signe, la data i l'hora, l'estat, la contrapart (o «—» si és `null`) i la referència. L'import i la referència han de coincidir exactament amb els del detall.
- Amb l'ull d'amagar els imports actiu (US-07), la pantalla mostra «••••», però el PDF porta igualment l'import: el justificant es demana expressament, i sense l'import no serviria (decisió del PO).

### 10.6 Errors

Els codis són a la taula de l'[apartat 5](#taula-de-codis). Els missatges són orientatius: el frontend decideix a partir del `code`.

| `code` | HTTP | Ruta | Quan |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | `GET /api/movements` | Filtres no vàlids ([10.2](#102-filtres-de-get-apimovements)) |
| `VALIDATION_ERROR` | 422 | `POST /api/movements/{movementId}/reports` | Falta `description` o no és un string |
| `MOVEMENT_NOT_FOUND` | 404 | Les de `/api/movements/{movementId}…` | El moviment no existeix o és d'un altre usuari |
| `INVALID_DESCRIPTION` | 422 | `POST /api/movements/{movementId}/reports` | La descripció és buida, només té espais o passa de 500 caràcters |

- El `404` segueix la P11 ([apartat 7](#7-propostes-del-contracte)), que el preveu per als recursos que no existeixen, igual que el `POT_NOT_FOUND` de l'estalvi (PR #119).
- Un `MOVEMENT_NOT_FOUND` és un error de negoci amb el seu `code`. No té res a veure amb el `500 INTERNAL_ERROR` de les rutes que no existeixen ([apartat 5](#taula-de-codis)).

`MOVEMENT_NOT_FOUND`:

```json
{
  "code": "MOVEMENT_NOT_FOUND",
  "message": "No s'ha trobat el moviment."
}
```

`INVALID_DESCRIPTION`:

```json
{
  "code": "INVALID_DESCRIPTION",
  "message": "Explica què passa amb el moviment (com a màxim 500 caràcters)."
}
```

### 10.7 Model intern dels moviments

Aquest apartat és per al backend. El frontend no en depèn.

- **`Movement`** guanya `counterparty` (string o `None`), `status` i `reference`, amb les validacions del model: `status` de la llista tancada, `reference` no buida i `counterparty` `None` o un text no buit.
- **`reference`** la genera el repositori en crear el moviment, igual que l'`id` i el `seq`.
- **Cerca de text:** la regla «sense distingir majúscules ni accents» viu en un sol lloc, una funció pura amb tests propis, que fan servir el servei o el repositori.
- **Informes:** cada informe té `id`, el moviment, l'usuari, la descripció i la data de creació. Es desen en una col·lecció nova del seed, així que `POST /api/dev/reset` els esborra.
- **Amb Firestore** (TR01.1, #106): els informes són la col·lecció `movement_reports`, i la `reference` dels moviments i l'`id` dels informes surten dels comptadors, perquè Firestore no té autoincrement. Crear un informe va dins d'una transacció.
- **Seed**. Els 30 moviments de l'usuari 1 no canvien d'import, de data, de concepte ni d'ordre, perquè en depenen els tests i els mocks del frontend. Guanyen:
  - `reference`: `EVT-000001` a `EVT-000030`, en l'ordre de creació (el mateix número que l'`id`);
  - `status`: `completed` a tots, excepte el més recent (`mov-30`, «Restaurant La Plaça»), que és `pending`;
  - `counterparty`: `null`, excepte aquests (noms inventats):

    | Moviment | Concepte | `counterparty` |
    |---|---|---|
    | `mov-03` | Nòmina | Empresa Demo SL |
    | `mov-09` | Transferència rebuda | Marta Puig |
    | `mov-10` | Lloguer | Jordi Serra |
    | `mov-17` | Nòmina | Empresa Demo SL |
    | `mov-18` | Transferència enviada | Laia Vidal |
    | `mov-24` | Bizum rebut | Pau Ferrer |
    | `mov-29` | Bizum enviat | Núria Soler |

---

## 11. Guardioles: retirar i progrés (US-19 i US-20)

Retirar diners d'una guardiola al compte principal i veure el progrés de cada guardiola cap al seu objectiu. Tasca: T19.1 (issue #146). Les pantalles, els textos i els mockups són a les històries (`docs/us/US-19.md` i `docs/us/US-20.md`).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T19.2 (backend) | [11.2](#112-post-apipotspotidwithdrawals), [11.3](#113-historial-de-la-guardiola), [11.4](#114-efecte-sobre-altres-rutes) i la retirada de [11.6](#116-model-intern) |
| T20.1 (backend) | [11.1](#111-progrés-de-pot) i el càlcul de [11.6](#116-model-intern) |
| T19.3 (frontend) | El botó «Retirar» i la pantalla «Retirar de <nom>», que criden [11.2](#112-post-apipotspotidwithdrawals) |
| T20.2 (frontend) | La barra de progrés, el percentatge i l'etiqueta a la llista i al detall, amb els camps de [11.1](#111-progrés-de-pot) |

Tot és com a l'[apartat 9](#9-guardioles-us-17-i-us-18): rutes protegides, cada usuari només veu i modifica les seves guardioles, imports en cèntims enters, dates ISO 8601 amb el desplaçament de Madrid i claus en camelCase. Els exemples fan servir l'usuari 1 del seed (compte principal amb `379521` i les tres guardioles de [9.8](#98-model-intern-de-lestalvi)) i el moment `2026-11-03T10:00:00+01:00`.

### 11.1 Progrés de `Pot`

L'objecte `Pot` de [9.1](#91-objecte-pot) guanya dos camps (US-20). Surten a **totes** les respostes que porten una guardiola: `GET /api/pots`, `POST /api/pots`, l'aportació ([9.4](#94-post-apipotspotidcontributions)) i la retirada ([11.2](#112-post-apipotspotidwithdrawals)).

| Camp | Tipus | Notes |
|---|---|---|
| `percentage` | integer \| `null` | Progrés cap a l'objectiu: `balance / target` en percentatge, arrodonit a l'enter, amb els mitjos cap amunt. Mentre `balance < target`, com a màxim `99`. Amb l'objectiu assolit, pot passar de `100`. Val `null` si la guardiola no té objectiu. |
| `goalStatus` | `"in_progress"` \| `"achieved"` \| `null` | `"achieved"` si `balance ≥ target`; `"in_progress"` si `balance < target`; `null` si la guardiola no té objectiu. (P49) |

**Regles:**

- Les dues claus hi són sempre. Sense objectiu (`target: null`) valen totes dues `null`; amb objectiu, cap de les dues és mai `null`.
- **Arrodoniment:** 62,5 → `63` i 62,4 → `62`. Com es calcula sense errors d'arrodoniment, a [11.6](#116-model-intern).
- **Màxim de `99` sense arribar a l'objectiu** (decisió del PO, 21/11): mentre `balance < target`, `percentage` no passa de `99`, encara que l'arrodoniment doni `100`. Amb `7999` de `8000` (99,99 %), `percentage` és `99` i `goalStatus` és `"in_progress"`. El `100` només surt amb `balance ≥ target`, sempre amb `"achieved"`: el número i l'etiqueta no es contradiuen mai.
- `goalStatus` es decideix amb `balance` i `target`, no amb el percentatge.
- El backend el calcula a cada resposta, a partir del saldo d'aquell moment; no es desa. El frontend **no el recalcula mai** a partir de `balance` i `target`: pinta el que rep.
- Per sobre de l'objectiu, `percentage` diu el valor real (`125`) i `goalStatus` és `"achieved"`. Que la barra no passi mai del 100 % de l'ample ho decideix el frontend (US-20).
- L'estat depèn del saldo de cada moment: una retirada pot tornar una guardiola de `"achieved"` a `"in_progress"`.
- Una guardiola nova amb objectiu té `percentage: 0` i `goalStatus: "in_progress"`.
- Els cossos de les peticions i les validacions de [9.3](#93-post-apipots) i [9.4](#94-post-apipotspotidcontributions) no canvien: `percentage` i `goalStatus` només surten a les respostes.
- Fins a l'Sprint 3, assolir un objectiu no donava XP. Des de la US-23, la primera vegada que una guardiola hi arriba dona +100 XP ([20.4](#204-quan-es-guanyen-i-es-perden-xp)).

Exemples:

| Guardiola | `balance` | `target` | `percentage` | `goalStatus` |
|---|---|---|---|---|
| Vacances (seed) | `15000` | `100000` | `15` | `"in_progress"` |
| Emergències (seed) | `10000` | `null` | `null` | `null` |
| Regal d'aniversari (seed) | `5000` | `8000` | `63` (62,5) | `"in_progress"` |
| Regal d'aniversari, després d'aportar `2999` | `7999` | `8000` | `99` (99,99, sense arribar a l'objectiu) | `"in_progress"` |
| Regal d'aniversari, després d'aportar `3000` | `8000` | `8000` | `100` | `"achieved"` |
| Regal d'aniversari, després d'aportar `5000` | `10000` | `8000` | `125` | `"achieved"` |
| Viatge, acabada de crear ([9.3](#93-post-apipots)) | `0` | `30000` | `0` | `"in_progress"` |

**`GET /api/pots`** amb el seed:

```json
{
  "items": [
    {
      "id": "pot-01",
      "name": "Vacances",
      "balance": 15000,
      "target": 100000,
      "color": "blue",
      "percentage": 15,
      "goalStatus": "in_progress"
    },
    {
      "id": "pot-02",
      "name": "Emergències",
      "balance": 10000,
      "target": null,
      "color": "orange",
      "percentage": null,
      "goalStatus": null
    },
    {
      "id": "pot-03",
      "name": "Regal d'aniversari",
      "balance": 5000,
      "target": 8000,
      "color": "pink",
      "percentage": 63,
      "goalStatus": "in_progress"
    }
  ]
}
```

### 11.2 `POST /api/pots/{potId}/withdrawals`

Retira diners d'una guardiola al compte principal (US-19). És l'operació inversa de l'aportació ([9.4](#94-post-apipotspotidcontributions)), amb la mateixa forma de petició i de resposta. (P47)

**Cos de la petició:** `{ amount }`

| Camp | Tipus | Descripció |
|---|---|---|
| `amount` | integer | Import de la retirada en cèntims. Obligatori. Enter JSON estricte, com a P5. |

**Resposta `201`:** `{ balance, pot, movement, xp }`

| Camp | Tipus | Descripció |
|---|---|---|
| `balance` | integer | Saldo **nou** del compte principal, en cèntims. |
| `pot` | `Pot` | La guardiola amb el saldo nou i el progrés recalculat ([11.1](#111-progrés-de-pot)). |
| `movement` | `Movement` | El moviment que s'ha creat al compte principal. |
| `xp` | `xp` | Objecte `xp` de [20.3](#203-xp-a-les-respostes-de-les-accions): els canvis d'XP que ha fet la retirada, el total nou i el nivell. |

Amb aquesta resposta, el frontend pinta el tic verd «Has retirat 30,00 € de Vacances» i «Saldo disponible: 3.825,21 € · Vacances: 120,00 €» sense tornar a demanar res.

**Ordre de les validacions.** S'aturen al primer error:

1. Format del cos: `amount` falta o no és un enter JSON estricte → `VALIDATION_ERROR`.
2. La guardiola no existeix o és d'un altre usuari → `POT_NOT_FOUND`, amb el mateix cos en tots dos casos, com a [9.4](#94-post-apipotspotidcontributions). Un `potId` amb un format qualsevol també dona `POT_NOT_FOUND`.
3. `amount ≤ 0` → `INVALID_AMOUNT`, el mateix codi que a la recàrrega i a l'aportació.
4. `amount` més gran que el saldo de la guardiola → `INSUFFICIENT_POT_BALANCE` (codi nou, `422`).

**Regles:**

- Retirar **exactament** tot el saldo de la guardiola està permès: la guardiola es queda a `0`. D'una guardiola a `0`, qualsevol import positiu dona `INSUFFICIENT_POT_BALANCE` (el frontend, a més, hi desactiva el botó «Retirar»).
- **Tot o res.** Una retirada fa quatre canvis: el saldo del compte puja, el saldo de la guardiola baixa, un moviment nou al compte i una entrada nova a l'historial de la guardiola. O es fan tots quatre, o no se'n fa cap. Si hi ha un error, no canvia res.
- **Moviment del compte principal**, creat en la mateixa operació, perquè el saldo del compte continuï sent la suma dels seus moviments:
  - `type: "income"`;
  - `amount` igual a la retirada;
  - `concept: "Retirada de <nom de la guardiola>"`, p. ex. `"Retirada de Vacances"`;
  - `icon: "savings"`, la mateixa icona que l'aportació (P48);
  - `date`: el moment de la retirada;
  - `counterparty: null`, `status: "completed"` i una `reference` nova, com tots els moviments nous (P38);
  - `kind` intern `"other"`: és un ingrés, però no una recàrrega, així que no compta per al límit diari ([4.3](#43-post-apitopups)).
- **Entrada de l'historial de la guardiola:** `concept: "Retirada"` i `type: "expense"` ([11.3](#113-historial-de-la-guardiola)).
- **Casos límit:**
  - Dues retirades alhora de la mateixa guardiola s'apliquen una darrere l'altra. La segona es valida amb el saldo que ha deixat la primera: si ja no n'hi ha prou, rep `INSUFFICIENT_POT_BALANCE`. El saldo d'una guardiola mai pot quedar negatiu.
  - Una retirada i una aportació alhora a la mateixa guardiola també s'apliquen una darrere l'altra.
  - Retirar pot deixar la guardiola per sota de l'objectiu: el `pot` de la resposta ja porta el `percentage` i el `goalStatus` nous.
- Fins a l'Sprint 3, retirar no donava ni treia XP. Des de la US-23, retirar menys de 7 dies després d'una aportació amb XP en resta els XP, i la resposta porta `xp` ([20.3](#203-xp-a-les-respostes-de-les-accions) i [20.4](#204-quan-es-guanyen-i-es-perden-xp)).

**Petició:**

```http
POST /api/pots/pot-01/withdrawals HTTP/1.1
Content-Type: application/json

{
  "amount": 3000
}
```

**Resposta `201`** (saldo anterior del compte: `379521`; saldo anterior de la guardiola: `15000`):

```json
{
  "balance": 382521,
  "pot": {
    "id": "pot-01",
    "name": "Vacances",
    "balance": 12000,
    "target": 100000,
    "color": "blue",
    "percentage": 12,
    "goalStatus": "in_progress"
  },
  "movement": {
    "id": "mov-31",
    "amount": 3000,
    "concept": "Retirada de Vacances",
    "date": "2026-11-03T10:00:00+01:00",
    "type": "income",
    "icon": "savings",
    "counterparty": null,
    "status": "completed",
    "reference": "EVT-000031"
  }
}
```

### 11.3 Historial de la guardiola

`GET /api/pots/{potId}/movements` ([9.5](#95-get-apipotspotidmovements)) no canvia de forma. Cada retirada hi afegeix una entrada:

- `concept: "Retirada"`;
- `type: "expense"`, perquè des del punt de vista de la **guardiola** hi surten diners. El frontend la mostra en vermell i amb «−» («−30,00 €»);
- `amount`: l'import retirat, `> 0`, com totes les entrades.

Al compte principal, la mateixa retirada surt com a `income` amb el concepte «Retirada de <nom>» ([11.2](#112-post-apipotspotidwithdrawals)).

El saldo d'una guardiola continua sent la suma del seu historial, ara amb signe: les entrades `income` sumen i les `expense` resten.

**Resposta** de `GET /api/pots/pot-01/movements` després de la retirada de 11.2:

```json
{
  "items": [
    {
      "id": "pmov-04",
      "amount": 3000,
      "concept": "Retirada",
      "date": "2026-11-03T10:00:00+01:00",
      "type": "expense"
    },
    {
      "id": "pmov-01",
      "amount": 15000,
      "concept": "Saldo inicial",
      "date": "2026-10-04T10:00:00+02:00",
      "type": "income"
    }
  ]
}
```

`15000 − 3000 = 12000`, el saldo de la guardiola.

### 11.4 Efecte sobre altres rutes

Després d'una retirada:

- `GET /api/home`: el `balance` puja i el `totalSaved` baixa exactament el mateix import. La suma `balance + totalSaved` no canvia mai amb una retirada.
- El moviment del compte principal surt el primer a `lastMovements` i a `GET /api/movements`, i també amb el filtre `type=income` ([10.2](#102-filtres-de-get-apimovements)). Té detall i justificant com qualsevol altre moviment ([10.3](#103-get-apimovementsmovementid), [10.5](#105-justificant-pdf)).
- El límit diari de recàrrega no canvia: la retirada no és una recàrrega.
- `GET /api/pots`: la guardiola surt amb el saldo nou i el progrés recalculat.

Exemple amb la retirada de 11.2:

| | `balance` | `totalSaved` | `balance + totalSaved` |
|---|---|---|---|
| Abans | `379521` | `30000` | `409521` |
| Després | `382521` | `27000` | `409521` |

### 11.5 Errors

Els codis són a la taula de l'[apartat 5](#taula-de-codis). Els missatges són orientatius: el frontend decideix a partir del `code`.

| `code` | HTTP | Ruta | Quan |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | `POST /api/pots/{potId}/withdrawals` | El cos està mal format |
| `POT_NOT_FOUND` | 404 | `POST /api/pots/{potId}/withdrawals` | La guardiola no existeix o és d'un altre usuari |
| `INVALID_AMOUNT` | 422 | `POST /api/pots/{potId}/withdrawals` | `amount ≤ 0` |
| `INSUFFICIENT_POT_BALANCE` | 422 | `POST /api/pots/{potId}/withdrawals` | La retirada supera el saldo de la guardiola |

`INSUFFICIENT_POT_BALANCE`:

```json
{
  "code": "INSUFFICIENT_POT_BALANCE",
  "message": "La guardiola no té prou saldo per aquesta retirada."
}
```

Textos de la pantalla «Retirar de <nom>» (US-19), en vermell sota el camp o sota el botó:

| `code` | Text |
|---|---|
| `POT_NOT_FOUND` | «No s'ha trobat la guardiola.» (ja existeix) |
| `INVALID_AMOUNT` | «L'import ha de ser més gran que 0.» (ja existeix) |
| `INSUFFICIENT_POT_BALANCE` | «La guardiola no té prou saldo per aquesta retirada.» (nou) |
| `INTERNAL_ERROR` | «S'ha produït un error inesperat. Torna-ho a provar més tard.» (ja existeix) |
| `NETWORK_ERROR` (només frontend) | «No hi ha connexió amb el servidor. Torna-ho a provar.» (ja existeix) |

### 11.6 Model intern

Aquest apartat és per al backend. El frontend no en depèn.

- **Progrés.** `Pot` no desa cap camp nou: `percentage` i `goalStatus` es calculen en construir la resposta, amb una sola funció pura que fan servir totes les respostes de guardioles i que té els seus tests (skill `middle-services`). El percentatge es calcula amb enters: `(200 × balance + target) // (2 × target)` i, si `balance < target`, com a màxim `99` ([11.1](#111-progrés-de-pot)). **No** amb `round()` de Python, que arrodoneix 62,5 a 62 (arrodoniment bancari), ni amb decimals de coma flotant.
- **Una retirada escriu quatre coses alhora**, com l'aportació ([9.8](#98-model-intern-de-lestalvi)): el saldo del compte, el saldo de la guardiola, el moviment del compte i l'entrada de l'historial. Es valida tot abans d'escriure. Si una escriptura falla a mig camí, es desfan les anteriors abans de deixar sortir l'error.
- **El mateix pany que l'aportació.** «Validar + escriure» de la retirada va dins del `_POT_MONEY_LOCK` que ja fa servir l'aportació a `pot_service.py`, no en un pany nou. Així una retirada i una aportació alhora a la mateixa guardiola s'apliquen una darrere l'altra ([11.2](#112-post-apipotspotidwithdrawals), casos límit; prova RE-17).
- **Invariants:**
  - el saldo del compte és la suma dels `signed_amount` dels seus moviments;
  - el saldo d'una guardiola és la suma amb signe del seu historial (`income` suma, `expense` resta) i mai és negatiu;
  - `balance + totalSaved` és igual abans i després de retirar.
- **Amb Firestore:** les mateixes col·leccions `pots` i `pot_movements`; els ids surten dels comptadors i la retirada va dins d'una **transacció**, com l'aportació.
- **Seed:** no canvia. Les tres guardioles de l'usuari 1 surten amb el progrés de la taula de [11.1](#111-progrés-de-pot).

---

## 12. Multidivisa: subcomptes i canvi (US-25, US-26 i US-27)

Subcomptes en altres divises: llistar-los, crear-ne, eliminar-los, veure'n l'historial i canviar diners entre ells. Tasca: T25.1 (issue #166). Històries: `docs/us/US-25.md`, `US-26.md` i `US-27.md`.

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T25.2 (backend) | [12.1](#121-divises-i-tipus-de-canvi), [12.2](#122-objecte-subaccount), [12.3](#123-get-apisubaccounts), [12.4](#124-post-apisubaccounts) i el seed de [12.11](#1211-model-intern-de-multidivisa) |
| T26.1 (backend) | [12.5](#125-post-apisubaccountssubaccountiddelete) i la ruta de [12.6](#126-get-apisubaccountssubaccountidmovements), que llegeix l'historial |
| T27.1 (backend) | [12.7](#127-post-apiexchanges) i [12.8](#128-moviments-dun-canvi-i-efecte-sobre-altres-rutes): el canvi crea els moviments i les entrades de l'historial de 12.6 |
| T25.3, T26.2, T27.2 (frontend) | Les pantalles que criden aquestes rutes |

Totes les rutes d'aquest apartat són **rutes protegides**: necessiten la sessió ([apartat 8.2](#82-sessió)), i sense sessió responen `401 UNAUTHENTICATED`. Cada usuari només veu i modifica els seus comptes. Segueixen les convencions de l'[apartat 1](#1-convencions-generals), amb una diferència: els imports d'un subcompte són enters en la **unitat menor de la seva divisa** (cèntims, o iens sencers al JPY), no sempre en cèntims d'euro.

Els exemples d'aquest apartat fan servir les xifres de les històries: el compte en euros amb `125050` (1.250,50 €, US-25) i un subcompte en dòlars amb `31755` (317,55 $, US-26). Les proves d'acceptació ([`docs/proves-multidivisa.md`](proves-multidivisa.md)) parteixen del seed. Les dates d'exemple són del 19/11/2026 (`+01:00`, horari d'hivern).

### 12.1 Divises i tipus de canvi

La llista de divises és **tancada** i els tipus són fixos: no es consulta cap API de tipus de canvi (US-25).

| Codi | Nom | Símbol | Decimals | `rateBps` | Equivalència |
|---|---|---|---|---|---|
| `EUR` | Euro | € | 2 | `10000` | 1 € = 1 € |
| `USD` | Dòlar nord-americà | $ | 2 | `9123` | 1 $ = 0,9123 € |
| `GBP` | Lliura esterlina | £ | 2 | `11680` | 1 £ = 1,1680 € |
| `CHF` | Franc suís | CHF | 2 | `10355` | 1 CHF = 1,0355 € |
| `JPY` | Ien japonès | ¥ | 0 | `5700` | 1 ¥ = 0,0057 € |

Els valors i el format són els de la pantalla que ja hi ha a la branca de la US-25 (`frontend/src/models/currency.ts`, T25.3).

- **Unitat menor:** el cèntim a les divises amb 2 decimals, i el ien sencer al JPY, que no té decimals. `1234` en JPY és «1.234 ¥» (US-25).
- **`rateBps`:** quants cèntims d'euro val una unitat menor de la divisa, multiplicat per 10.000. Per això el JPY és `5700`: 1 ¥ val 0,57 cèntims d'euro.
- **Conversió** d'`amount` unitats menors de la divisa `A` a la divisa `B`:

  ```
  convertit = arrodonir(amount × rateBps[A] / rateBps[B])
  ```

  - Tot es calcula amb enters, mai amb decimals. `arrodonir(n / d)` és `⌊(2n + d) / (2d)⌋`: la meitat, cap amunt.
  - Exemple: 100,00 € en dòlars és `10000 × 10000 / 9123 = 10961,30…`, que s'arrodoneix a `10961` (109,61 $).
- **Total aproximat en euros** («Total ≈ … €», US-25): cada compte es converteix a cèntims d'euro i s'arrodoneix per separat (`arrodonir(balance × rateBps / 10000)`), i després se sumen. Exemple: `125050` € i `31755` $ donen `125050 + 28970 = 154020` («Total ≈ 1.540,20 €»).

### 12.2 Objecte `Subaccount`

Un compte de l'usuari en una divisa. És el mateix objecte a totes les respostes d'aquest apartat.

| Camp | Tipus | Notes |
|---|---|---|
| `id` | string | Identificador opac. El compte principal en euros és `"main"`. Els subcomptes en divisa són `sub-01`, `sub-02`…, per ordre de creació i únics a tot el sistema, com les guardioles. |
| `currency` | string | Un codi de la llista de [12.1](#121-divises-i-tipus-de-canvi). |
| `balance` | integer | Saldo en la unitat menor de la divisa, `≥ 0`. Un subcompte nou té `0`. |
| `isMain` | boolean | `true` només al compte principal en euros, que no s'elimina mai (US-25 i US-26). |
| `rateBps` | integer | El tipus fix de la divisa ([12.1](#121-divises-i-tipus-de-canvi)). El resum del canvi el fa servir per al «Rebràs exactament» (US-27). |

- **El compte en euros és el compte principal**, no un compte a part. El seu `balance` és el mateix que el de `GET /api/home`, i els seus moviments són els de `GET /api/movements`. Tots els usuaris el tenen des del registre.
- Com a molt hi ha cinc comptes: l'EUR i les quatre altres divises. La llista tancada ja és el topall (US-25).

Exemples:

```json
{ "id": "main", "currency": "EUR", "balance": 125050, "isMain": true, "rateBps": 10000 }
```

```json
{ "id": "sub-01", "currency": "USD", "balance": 31755, "isMain": false, "rateBps": 9123 }
```

### 12.3 `GET /api/subaccounts`

Els comptes de l'usuari: la card «Divises» d'Inici i la pantalla `/divises` (US-25).

**Resposta `200`:** `{ items, totalInEuros }`

| Camp | Tipus | Descripció |
|---|---|---|
| `items` | `Subaccount[]` | Tots els comptes de l'usuari. El primer és sempre el compte principal en euros; després, els subcomptes en divisa per ordre de creació. Mai és buida. |
| `totalInEuros` | integer | El total aproximat, en cèntims d'euro, calculat com diu [12.1](#121-divises-i-tipus-de-canvi). |

- El total el calcula el servidor amb la taula de tipus fixa (T25.2), perquè cap pantalla el calculi diferent.
- Un subcompte nou, a `0`, no canvia el total (US-25).

**Resposta** (xifres de les històries):

```json
{
  "items": [
    { "id": "main", "currency": "EUR", "balance": 125050, "isMain": true, "rateBps": 10000 },
    { "id": "sub-01", "currency": "USD", "balance": 31755, "isMain": false, "rateBps": 9123 }
  ],
  "totalInEuros": 154020
}
```

### 12.4 `POST /api/subaccounts`

Crea un subcompte en una divisa nova («Afegir divisa», US-25).

**Cos de la petició:** `{ currency }`

| Camp | Tipus | Descripció |
|---|---|---|
| `currency` | string | Codi de la divisa. Obligatori. Distingeix majúscules: `"usd"` no és a la llista. |

**Resposta `201`:** el `Subaccount` creat, sol, amb `balance: 0`.

**Ordre de les validacions**, el que ja fa servir la pantalla (`frontend/src/mocks/currencies.ts`). S'aturen al primer error:

1. Format del cos: falta `currency` o no és un string → `VALIDATION_ERROR`.
2. El codi no és a la llista de [12.1](#121-divises-i-tipus-de-canvi) → `CURRENCY_NOT_SUPPORTED`.
3. L'usuari ja té un compte en aquesta divisa, també si és l'`EUR` principal → `CURRENCY_EXISTS`. El servidor ho valida encara que la pantalla ja mostri la fila en gris (US-25).

**Regles:**

- Un sol subcompte per divisa i usuari. Si arriben dues peticions alhora per a la mateixa divisa, només en guanya una, i l'altra rep `CURRENCY_EXISTS`.
- Un error no crea res ni gasta cap `id`.

**Petició:**

```http
POST /api/subaccounts HTTP/1.1
Content-Type: application/json

{
  "currency": "USD"
}
```

**Resposta `201`:**

```json
{ "id": "sub-01", "currency": "USD", "balance": 0, "isMain": false, "rateBps": 9123 }
```

### 12.5 `POST /api/subaccounts/{subaccountId}/delete`

Elimina un subcompte en divisa que té saldo 0 («Eliminar subcompte», US-26). És `POST` i no `DELETE` perquè el CORS i l'`apiClient` només admeten `GET` i `POST`.

- **Cos de la petició:** cap.
- **Resposta `200`:** `{ status }`, amb `status` sempre `"ok"`, com a [8.9](#89-post-apiauthlogout).

**Ordre de les validacions**. S'aturen al primer error:

1. El subcompte no existeix o és d'un altre usuari → `SUBACCOUNT_NOT_FOUND`. La resposta és la mateixa en tots dos casos, com a `POT_NOT_FOUND`.
2. És el compte principal (`main`) → `MAIN_ACCOUNT_NOT_DELETABLE`. Es comprova abans que el saldo: l'EUR no s'elimina mai, tingui el saldo que tingui.
3. El saldo no és exactament 0 → `SUBACCOUNT_NOT_EMPTY`. N'hi ha prou amb `1` (0,01 $).

**Regles:**

- Només s'esborra el subcompte. Els moviments del compte principal que han fet els seus canvis es queden a `GET /api/movements`, amb el seu import (US-26).
- Les entrades de l'historial del subcompte ([12.6](#126-get-apisubaccountssubaccountidmovements)) es queden desades, però ja no es poden consultar: la ruta de l'historial respon `SUBACCOUNT_NOT_FOUND`.
- La divisa torna a estar disponible. Un `POST /api/subaccounts` amb la mateixa divisa en crea un de nou, amb un `id` nou, saldo `0` i l'historial buit.
- El total de [12.3](#123-get-apisubaccounts) no canvia, perquè el saldo era 0.

### 12.6 `GET /api/subaccounts/{subaccountId}/movements`

L'historial d'un subcompte en divisa: «Últims moviments» al detall del subcompte (mockup `US-26-detall-subcompte`).

**Resposta `200`:** `{ items }`, de l'entrada més recent a la més antiga, sense paginació.

Cada entrada:

| Camp | Tipus | Notes |
|---|---|---|
| `id` | string | Identificador opac. Format `smov-01`, `smov-02`… |
| `amount` | integer | En la unitat menor de la divisa del subcompte, sempre `> 0`. |
| `concept` | string | El de [12.8](#128-moviments-dun-canvi-i-efecte-sobre-altres-rutes). |
| `date` | string | ISO 8601 amb desplaçament. |
| `type` | `"income"` \| `"expense"` | Des del punt de vista del subcompte: entren o surten diners. |

- Un subcompte nou té l'historial buit (`{ "items": [] }`). La pantalla mostra «Encara no tens moviments» (mockup).
- El saldo d'un subcompte és sempre la suma del seu historial.
- Si dues entrades tenen la mateixa data, va primer la creada més tard, com a P4.
- Només és per als subcomptes en divisa. L'historial del compte en euros és `GET /api/movements` ([4.2](#42-get-apimovements)), que ja existeix, i amb `main` aquesta ruta respon `SUBACCOUNT_NOT_FOUND` (decisió del PO).
- El subcompte no existeix, és d'un altre usuari o s'ha eliminat → `SUBACCOUNT_NOT_FOUND`.

**Resposta** (`sub-01`, després del canvi de [12.7](#127-post-apiexchanges)):

```json
{
  "items": [
    {
      "id": "smov-01",
      "amount": 10961,
      "concept": "Canvi EUR → USD",
      "date": "2026-11-19T10:00:00+01:00",
      "type": "income"
    }
  ]
}
```

### 12.7 `POST /api/exchanges`

Canvia diners d'un compte de l'usuari a un altre de la mateixa persona en una altra divisa («Confirmar canvi», US-27). El nom de la ruta és el que ja fa servir la pantalla (PR #180).

**Cos de la petició:** `{ fromCurrency, toCurrency, amount }`

| Camp | Tipus | Descripció |
|---|---|---|
| `fromCurrency` | string | Divisa del compte d'origen. Obligatori. |
| `toCurrency` | string | Divisa del compte de destí. Obligatori. |
| `amount` | integer | Import a canviar, en la unitat menor de la divisa d'origen. Obligatori. Enter JSON estricte, com a P5. |

**Càlcul**:

| Valor | Fórmula | 100,00 € a dòlars |
|---|---|---|
| Import convertit (`received`) | `arrodonir(amount × rateBps[origen] / rateBps[destí])` | `10961` (109,61 $) |
| Comissió (`commission`) | `max(arrodonir(amount × 150 / 10000), mínim[origen])` | `150` (1,50 €) |
| Càrrec a l'origen | `amount + commission` | `10150` (101,50 €) |

- **La comissió** és de l'1,5 % amb un mínim de 0,50 €, **sempre**: aquest sprint no hi ha canvis sense comissió (decisió del PO, issues #166 i #173). Es calcula en la divisa d'origen, arrodonida a la unitat menor. La paga l'origen i es queda al sistema: no l'ingressa cap compte.
- **El mínim de 0,50 €** es converteix a la divisa d'origen arrodonint **cap amunt**, perquè mai valgui menys de 0,50 €: `mínim[origen] = ⌈50 × 10000 / rateBps[origen]⌉`.

  | Divisa d'origen | `EUR` | `USD` | `GBP` | `CHF` | `JPY` |
  |---|---|---|---|---|---|
  | Comissió mínima | `50` (0,50 €) | `55` (0,55 $) | `43` (0,43 £) | `49` (0,49 CHF) | `88` (88 ¥) |

- **Exemples de les històries**, que quadren amb aquest càlcul:
  - **US-27:** 100,00 € a dòlars, amb 1.250,50 € i 317,55 $. La comissió és d'1,50 €, l'EUR queda a 1.149,00 € (`114900`), el USD a 427,16 $ (`42716`) i el total a 1.538,70 € (`153870`).
  - **US-26:** 312,86 $ a euros. La comissió és `arrodonir(31286 × 150 / 10000) = 469` (4,69 $), més gran que el mínim de 0,55 $. El càrrec és `31755`, tot el saldo, i el subcompte queda a 0,00 $. L'EUR rep `28542` (285,42 €).
  - **El mínim:** 10,00 € a dòlars. L'1,5 % són 0,15 €, així que la comissió és de 0,50 € i el càrrec, de 10,50 €.

**Ordre de les validacions**, el de la pantalla (PR #180) amb els codis de l'API. S'aturen al primer error:

1. Format del cos: falta un camp, les divises no són strings o `amount` no és un enter JSON estricte → `VALIDATION_ERROR`.
2. `fromCurrency` i `toCurrency` són la mateixa → `SAME_CURRENCY`.
3. Alguna de les dues divises no és un compte de l'usuari, també si el codi no és a la llista → `SUBACCOUNT_NOT_FOUND`.
4. `amount ≤ 0` → `INVALID_AMOUNT`, el mateix codi que a la recàrrega i a l'aportació.
5. `amount × rateBps[origen] < rateBps[destí]` → `AMOUNT_TOO_SMALL`: l'import convertit, **exacte i abans d'arrodonir**, no arriba a una unitat menor del destí. És la regla literal de la US-27 i la que fa la pantalla (PR #180). Exemple: 0,01 $ són 0,9123 cèntims d'euro, que no arriben a 1 cèntim, i per tant és massa petit, encara que arrodonit donaria 1. Si l'import passa aquesta comprovació, el convertit exacte és com a mínim 1, i `received` mai no és 0.
6. `amount + commission` és més gran que el saldo de l'origen → `INSUFFICIENT_BALANCE`. Exemple: canviar tot el saldo, sense marge per a la comissió.

**Regles:**

- **Tot o res** (US-27). Un canvi fa quatre escriptures: el saldo de l'origen, el del destí i un moviment a cadascun ([12.8](#128-moviments-dun-canvi-i-efecte-sobre-altres-rutes)). O es fan totes, o no se'n fa cap. Si hi ha un error, no canvia res.
- Dos canvis alhora des del mateix compte s'apliquen un darrere l'altre. El segon es valida amb el saldo que ha deixat el primer: cap saldo pot quedar negatiu.
- Canviar exactament tot el saldo (l'import més la comissió) està permès. L'origen queda a `0`.
- No hi ha cap límit diari de canvi, i un canvi no compta per al límit diari de recàrrega.

**Resposta `201`:** `{ from, to, amount, commission, received }`

| Camp | Tipus | Descripció |
|---|---|---|
| `from` | `Subaccount` | El compte d'origen, amb el saldo nou. |
| `to` | `Subaccount` | El compte de destí, amb el saldo nou. |
| `amount` | integer | L'import canviat, en la unitat menor de l'origen. |
| `commission` | integer | La comissió aplicada, en la unitat menor de l'origen. |
| `received` | integer | El que ha rebut el destí, en la seva unitat menor. |

- Els tipus aplicats són el `rateBps` de `from` i el de `to`.
- La resposta no porta els moviments: després del tic «Canvi fet», l'app torna a Inici i hi torna a demanar les dades (US-27).

**Petició** (exemple de la US-27):

```http
POST /api/exchanges HTTP/1.1
Content-Type: application/json

{
  "fromCurrency": "EUR",
  "toCurrency": "USD",
  "amount": 10000
}
```

**Resposta `201`:**

```json
{
  "from": { "id": "main", "currency": "EUR", "balance": 114900, "isMain": true, "rateBps": 10000 },
  "to": { "id": "sub-01", "currency": "USD", "balance": 42716, "isMain": false, "rateBps": 9123 },
  "amount": 10000,
  "commission": 150,
  "received": 10961
}
```

### 12.8 Moviments d'un canvi i efecte sobre altres rutes

Cada canvi crea **dos moviments**, un a cada compte i en la seva divisa (US-27):

| Compte | `type` | `amount` |
|---|---|---|
| Origen | `expense` | L'import més la comissió |
| Destí | `income` | L'import convertit |

- **Concepte:** el mateix als dos moviments, «Canvi <codi d'origen> → <codi de destí>», p. ex. «Canvi EUR → USD» (decisió del PO).

- **Compte principal en euros.** Si l'EUR és l'origen o el destí, el seu moviment és un `Movement` normal ([apartat 3](#3-objecte-movement)) i surt a `GET /api/home` i a `GET /api/movements`, com al mockup `US-27-inici-despres-canvi` (−101,50 €). Porta `icon: "transfer"`, `counterparty: null`, `status: "completed"`, una `reference` nova i el `kind` intern `"exchange"` (`"other"` fins a la US-33), perquè no tingui categoria ([18.1](#181-categories)).
- **Subcompte en divisa.** El seu moviment només surt al seu historial ([12.6](#126-get-apisubaccountssubaccountidmovements)). `GET /api/movements` continua tenint només moviments en euros, i l'objecte `Movement` no canvia.
- Un canvi entre dues divises sense l'EUR (p. ex. de dòlars a lliures) no crea cap moviment al compte principal.
- La comissió va dins del moviment d'origen. Així cada saldo continua sent la suma dels seus moviments.

Després d'un canvi:

- `GET /api/home`: el `balance` canvia si l'EUR és l'origen o el destí.
- `GET /api/subaccounts`: canvien els dos saldos, i el `totalInEuros` baixa més o menys el valor de la comissió, segons l'arrodoniment.
- El límit diari de recàrrega no canvia.

Exemple amb el canvi de la US-27:

| | EUR (`main`) | USD (`sub-01`) | `totalInEuros` |
|---|---|---|---|
| Abans | `125050` | `31755` | `154020` |
| Després | `114900` | `42716` | `153870` |

### 12.9 Fora de l'abast

- **Aportar a un subcompte:** aquest sprint no hi ha botó «Aportar» (decisió del PO a la US-26). Un subcompte només s'omple i es buida amb un canvi, i no hi ha cap ruta `POST /api/subaccounts/{subaccountId}/topups`.
- Els pagaments en divisa (US-28 i US-42) i el canvi sense comissió (US-29): són a l'[apartat 21](#21-pagaments-en-divisa-i-client-premium-us-28-us-42-i-us-29).
- Tipus de canvi variables o d'una API externa.

### 12.10 Errors

Els codis són a la taula de l'[apartat 5](#taula-de-codis). Els missatges són els literals de les històries: el frontend decideix a partir del `code`.

| `code` | HTTP | Ruta | Quan |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | `POST /api/subaccounts`, `POST /api/exchanges` | El cos està mal format |
| `CURRENCY_NOT_SUPPORTED` | 422 | `POST /api/subaccounts` | La divisa no és a la llista |
| `CURRENCY_EXISTS` | 422 | `POST /api/subaccounts` | L'usuari ja té un compte en aquesta divisa |
| `SUBACCOUNT_NOT_FOUND` | 404 | Les de `/api/subaccounts/{subaccountId}/…`, `POST /api/exchanges` | El compte no existeix o és d'un altre usuari. Al canvi, una de les divises no és un compte de l'usuari |
| `MAIN_ACCOUNT_NOT_DELETABLE` | 422 | `POST /api/subaccounts/{subaccountId}/delete` | Es vol eliminar el compte en euros |
| `SUBACCOUNT_NOT_EMPTY` | 422 | `POST /api/subaccounts/{subaccountId}/delete` | El saldo no és exactament 0 |
| `SAME_CURRENCY` | 422 | `POST /api/exchanges` | L'origen i el destí són la mateixa divisa |
| `INVALID_AMOUNT` | 422 | `POST /api/exchanges` | `amount ≤ 0` (ja existeix) |
| `AMOUNT_TOO_SMALL` | 422 | `POST /api/exchanges` | L'import convertit no arriba a una unitat menor del destí |
| `INSUFFICIENT_BALANCE` | 422 | `POST /api/exchanges` | L'import més la comissió supera el saldo de l'origen (ja existeix, [9.7](#97-errors)) |

Missatges:

| `code` | `message` |
|---|---|
| `CURRENCY_NOT_SUPPORTED` | «Aquesta divisa no és a la llista de divises disponibles.» (US-25) |
| `CURRENCY_EXISTS` | «Ja tens un subcompte en aquesta divisa.» (US-25) |
| `SUBACCOUNT_NOT_FOUND` | «No s'ha trobat el subcompte.» (decisió del PO) |
| `MAIN_ACCOUNT_NOT_DELETABLE` | «El compte en euros no es pot eliminar.» (US-26) |
| `SUBACCOUNT_NOT_EMPTY` | «Només pots eliminar un subcompte amb saldo 0.» (US-26) |
| `SAME_CURRENCY` | «Origen i destí no poden ser el mateix subcompte.», el text de la pantalla (PR #180, decisió del PO) |
| `AMOUNT_TOO_SMALL` | «L'import és massa petit per canviar.» (US-27) |
| `INSUFFICIENT_BALANCE` | «No tens prou saldo.», el text únic per a tots els casos: aportació, enviament i canvi (P85 de la #196, decisió del PO). El frontend tria el text pel `code`. |
| `INVALID_AMOUNT` | «L'import ha de ser més gran que 0.» (ja existeix) |

- El `404` segueix la P11 ([apartat 7](#7-propostes-del-contracte)), que el preveu per als recursos que no existeixen.

### 12.11 Model intern de multidivisa

Aquest apartat és per al backend. El frontend no en depèn.

- **El compte en euros és l'`Account` actual.** No es desa cap subcompte EUR: `GET /api/subaccounts` el construeix a partir del compte principal de l'usuari, amb l'`id` `"main"`. Així el saldo no es duplica.
- **Subcomptes en divisa:** un model nou amb `id`, `user_id`, `currency`, `balance` i l'ordre de creació, amb les validacions al model: divisa de la llista, que no sigui l'`EUR`, i saldo enter `≥ 0`.
- **Historial:** un model nou, com l'historial de les guardioles ([9.8](#98-model-intern-de-lestalvi)), amb el subcompte al qual pertany. En eliminar un subcompte, les seves entrades no s'esborren.
- **Taula de divises i regla de la comissió en un sol mòdul** (skill `middle-services`): els codis, els `rateBps`, la comissió (`150` punts bàsics) i el mínim (`50` cèntims d'euro), i les funcions de conversió, comissió i total. La US-29 (canvi sense comissió) el podrà ampliar sense tocar els serveis.
- **Tot o res**, com l'aportació ([9.8](#98-model-intern-de-lestalvi)): es valida tot abans d'escriure i les quatre escriptures van dins d'`atomic.run(...)`. Si una falla, es desfan les anteriors.
- **Amb Firestore** (TR01.1): les col·leccions `subaccounts` i `subaccount_movements`, amb els ids dels comptadors. Els dos comptes d'un canvi es llegeixen i s'escriuen dins de la mateixa transacció.
- **Invariants:**
  - el saldo de cada compte és la suma dels seus moviments;
  - un canvi no crea ni destrueix diners més enllà de la comissió: l'import convertit val en euros el mateix que l'import, amb una diferència d'1 cèntim com a molt per l'arrodoniment.
- **Seed:** cap usuari té subcomptes en divisa. L'usuari 1 parteix de l'EUR amb `379521` i l'usuari 2, amb `0`. Els subcomptes i les entrades noves comencen per `sub-01` i `smov-01`, i els comptadors es reinicien amb el seed (`POST /api/dev/reset`).

---

## 13. Pagaments: cercar usuaris i enviar diners (US-13 i US-14)

Trobar altres usuaris de l'app i enviar-los diners a l'instant. Tasca: T13.1 (issue #157). Les pantalles, els textos i els mockups són a les històries (`docs/us/US-13.md` i `docs/us/US-14.md`); les proves d'acceptació, a [`docs/proves-pagaments.md`](proves-pagaments.md).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T13.2 (backend) | [13.1](#131-objecte-usersummary), [13.2](#132-get-apiusers), [13.3](#133-get-apiusersuserid), l'`@usuari` i el seed de [13.9](#139-model-intern) |
| T13.3 (frontend) | La barra de cerca a «Enviar diners», que crida [13.2](#132-get-apiusers) |
| T14.1 (backend) | [13.4](#134-post-apitransfers), [13.5](#135-límit-diari-denviament) (amb `GET /api/transfers/limit`) i [13.6](#136-efecte-sobre-altres-rutes) |
| T14.2 (backend) | Els avisos de [13.7](#137-avisos-a-la-bústia-simulada) |
| T14.3 i T14.4 (frontend) | «Pagaments», «Enviar» i «Confirmar», que criden [13.3](#133-get-apiusersuserid), `GET /api/transfers/limit` ([13.5](#get-apitransferslimit)) i [13.4](#134-post-apitransfers), i Inici i el llistat amb els saldos nous |

Totes les rutes d'aquest apartat són **protegides** ([8.2](#82-sessió)): l'usuari és el de la sessió. Els imports són cèntims enters i les dates, ISO 8601 amb el desplaçament de Madrid ([apartat 1](#1-convencions-generals)). Els exemples fan servir l'usuari 1 del seed (`Usuari demo`, saldo `379521`) i els usuaris de [13.9](#139-model-intern).

### 13.1 Objecte `UserSummary`

Un altre usuari, tal com surt a la cerca i al destinatari d'un enviament. (P64, P65)

| Camp | Tipus | Notes |
|---|---|---|
| `id` | string | Identificador opac amb el format `usr-03`, com `Movement.id` (P1). El frontend no l'ha d'interpretar: només el passa a `?to=<id>` i a `toUserId`. |
| `name` | string \| `null` | Nom visible. Val `null` si l'usuari no en té: els que es registren a US-01 no en donen cap. Llavors el frontend mostra l'`@usuari` com a nom (US-13). |
| `username` | string | L'`@usuari`, **sense** l'`@` i en minúscules (`aliciaa415`). El frontend hi afegeix l'`@`. |

- **Mai** hi surten dades financeres (saldo, moviments, guardioles, XP) ni l'email, el telèfon o l'estat del compte d'un altre usuari. Les inicials de la fila les calcula el frontend a partir del nom visible.
- Un usuari **pendent** de verificar ([8.5](#85-post-apiauthregister)) no surt mai: no pot rebre diners.

### 13.2 `GET /api/users`

Cerca d'usuaris per a «Enviar diners» (US-13). (P66, P67)

**Paràmetre de consulta opcional:** `q`, el text de la barra «@usuari, telèfon o email».

- Es treuen els espais del principi i del final.
- Més de **64 caràcters** (després de treure'ls) → `422 VALIDATION_ERROR`. La pantalla mostra «Les dades no són vàlides. Revisa-les i torna-ho a provar.» amb «Reintentar».

**Resposta `200`:** `{ items }`, una llista d'`UserSummary` ([13.1](#131-objecte-usersummary)).

- **Sense `q`, o amb `q` buit:** la llista inicial, tots els altres usuaris actius.
- **Amb `q`:** els usuaris que hi coincideixen per alguna d'aquestes quatre vies:

| Via | Coincideix si… | Exemple (seed) |
|---|---|---|
| `@usuari` | El text, sense l'`@` del principi, és **part** de l'`username`. Sense distingir majúscules. | `hua`, `@hua` o `@123HUABIN123` → Huabin |
| Nom | El text és **part** del nom visible. Sense distingir majúscules ni accents. | `marti` o `Martí` → Martí |
| Email | El text, normalitzat com un email ([8.3](#83-identificador-email-o-telèfon)), és **igual** a l'email de l'usuari. Una part de l'email no coincideix, perquè la cerca no serveixi per endevinar emails. | `Huabin@Evolt.test` → Huabin; `evolt.test` → cap |
| Telèfon | El text només té xifres, espais, `+`, `-`, `.`, `(` i `)`, en té **9 o més**, i les **9 últimes** són iguals a les 9 últimes del telèfon de l'usuari. | `611 22 33 02`, `+34 611 22 33 02` i `611223302` → Huabin |

**Regles:**

- L'usuari de la sessió **no surt mai**, ni a la llista inicial ni a cap cerca: cercar el meu nom, `@demo`, `demo@evolt.test` o el meu telèfon dona `items: []`.
- Sense coincidències → `200` amb `items: []`, no un error. La pantalla mostra «No hi ha resultats»; amb el camp buit torna la llista inicial, sense aquest text.
- Un `@` sol no és cap cerca: `q="@"` → `200` amb `items: []`, mai la llista inicial.
- **Ordre:** per nom visible (el `name` o, si no en té, l'`username`), sense distingir majúscules ni accents; si dos coincideixen, primer el d'id més petit.
- **Com a màxim 10** usuaris, tant a la llista inicial com a les cerques (US-14: «màxim 10 resultats»). No hi ha paginació.
- La cerca no canvia res i no compta com a cap enviament.

**Petició:**

```http
GET /api/users?q=611%2022%2033%2002 HTTP/1.1
Authorization: Bearer <token>
```

**Resposta `200`:**

```json
{
  "items": [
    {
      "id": "usr-04",
      "name": "Huabin",
      "username": "123huabin123"
    }
  ]
}
```

**Llista inicial** de l'usuari 1 (`GET /api/users`): Alicia, Huabin, Izan, Jiajun, Junhao, Martí i Usuari nou, en aquest ordre.

### 13.3 `GET /api/users/{userId}`

Un usuari concret, perquè «Enviar» ([US-14](#134-post-apitransfers)) pugui tornar a validar el destinatari quan es recarrega `/pagaments/enviar?to=<id>`. (P68)

**Resposta `200`:** l'`UserSummary` de l'usuari ([13.1](#131-objecte-usersummary)).

- L'usuari no existeix, està pendent de verificar o l'id té un format qualsevol → `404 RECIPIENT_NOT_FOUND` («No hem trobat aquest destinatari.»). La pantalla hi afegeix «Torna a triar el destinatari».
- El propi usuari de la sessió també respon `200`: no és cap dada nova per a ell. Qui impedeix enviar-se diners a un mateix és [13.4](#134-post-apitransfers).

```json
{
  "id": "usr-02",
  "name": "Usuari nou",
  "username": "buit"
}
```

### 13.4 `POST /api/transfers`

Envia diners del compte principal de l'usuari de la sessió al compte principal d'un altre usuari, a l'instant (US-14). (P69, P70)

**Cos de la petició:** `{ toUserId, amount, concept? }`

| Camp | Tipus | Descripció |
|---|---|---|
| `toUserId` | string | L'`id` de l'`UserSummary` del destinatari. Obligatori. |
| `amount` | integer | Import en cèntims. Obligatori. Enter JSON estricte, com a P5. |
| `concept` | string \| `null` | Opcional. Es desa sense els espais dels extrems; buit o només amb espais és com no posar-ne. Com a màxim **140** caràcters. |

**Resposta `201`:** `{ balance, movement, recipient }`

| Camp | Tipus | Descripció |
|---|---|---|
| `balance` | integer | Saldo **nou** del compte de qui envia, en cèntims. |
| `movement` | `Movement` | El moviment que s'ha creat al compte de qui envia. |
| `recipient` | `UserSummary` | El destinatari ([13.1](#131-objecte-usersummary)). |

Amb aquesta resposta, el frontend pinta el tic verd «Has enviat 20,00 € a Usuari nou» i «Saldo disponible: 3.775,21 €» sense tornar a demanar res, i al cap d'1,5 s torna a Inici.

**Ordre de les validacions.** S'aturen al primer error:

1. Format del cos: falta `toUserId` o `amount`, algun no és del tipus de la taula, o `concept` passa de 140 caràcters → `VALIDATION_ERROR`.
2. El destinatari no existeix, està pendent de verificar o l'id té un format qualsevol → `RECIPIENT_NOT_FOUND` (`404`).
3. El destinatari és l'usuari de la sessió → `SELF_TRANSFER` (`422`, «No et pots enviar diners a tu mateix.»).
4. `amount ≤ 0` → `INVALID_AMOUNT`.
5. `amount` més gran que el saldo de qui envia → `INSUFFICIENT_BALANCE`, el mateix codi i el mateix text que l'aportació («No tens prou saldo.»).
6. Enviat avui + `amount` supera el límit diari ([13.5](#135-límit-diari-denviament)) → `TRANSFER_LIMIT_EXCEEDED` (`422`), amb `details.remainingToday`.

Si qualsevol validació falla, **no es mou res**: ni saldos, ni moviments, ni avisos.

**Regles:**

- **Tot o res.** Un enviament fa sis escriptures: el saldo de qui envia baixa, el de qui rep puja, un moviment a cada compte i un avís a cadascú ([13.7](#137-avisos-a-la-bústia-simulada)). O es fan totes, o no se'n fa cap.
- **Moviment de qui envia** (P72):
  - `type: "expense"`, `amount` igual a l'enviament i `icon: "transfer"`;
  - `concept`: el concepte de la petició o, si no n'hi ha, `"Transferència enviada"`;
  - `counterparty`: el nom visible del destinatari (el `name` o, si no en té, `@username`), com a les transferències del seed (P35);
  - `status: "completed"`, una `reference` nova i la data de l'enviament.
- **Moviment de qui rep:** igual, però `type: "income"`, el concepte de la petició o `"Transferència rebuda"`, i `counterparty` amb el nom visible de qui envia.
- El saldo de cada compte continua sent la suma dels seus moviments.
- **Casos límit:**
  - Enviar **exactament** tot el saldo està permès: el compte de qui envia queda a `0`.
  - Dos enviaments alhora de la mateixa persona s'apliquen un darrere l'altre. El segon es valida amb el saldo i el límit que ha deixat el primer: el saldo mai pot quedar negatiu i el límit mai es pot passar.
  - Un enviament i un altre que arriba al mateix compte alhora també s'apliquen un darrere l'altre.
- En aquest sprint, enviar o rebre no dona ni treu XP.
- El límit no es pot editar en aquest sprint.

**Petició:**

```http
POST /api/transfers HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{
  "toUserId": "usr-02",
  "amount": 2000,
  "concept": "El sopar de divendres"
}
```

**Resposta `201`** (saldo anterior de l'usuari 1: `379521`):

```json
{
  "balance": 377521,
  "movement": {
    "id": "mov-31",
    "amount": 2000,
    "concept": "El sopar de divendres",
    "date": "2026-11-15T21:15:00+01:00",
    "type": "expense",
    "icon": "transfer",
    "counterparty": "Usuari nou",
    "status": "completed",
    "reference": "EVT-000031"
  },
  "recipient": {
    "id": "usr-02",
    "name": "Usuari nou",
    "username": "buit"
  }
}
```

L'usuari 2 té ara saldo `2000` i un moviment `mov-32`: `"El sopar de divendres"`, `type: "income"`, `counterparty: "Usuari demo"`.

### 13.5 Límit diari d'enviament

| Límit | Valor | Equivalent |
|---|---|---|
| Màxim enviat per dia natural (suma dels enviaments d'avui de qui envia) | `100000` | 1.000,00 € |

- «Avui» és el dia natural a `Europe/Madrid` ([apartat 1](#què-vol-dir-avui)). El límit torna a començar a les 00:00.
- Arribar **exactament** al límit està permès: després d'enviar `2000` avui, encara es poden enviar `98000`.
- Només compten els enviaments **fets** per l'usuari. Els diners rebuts no hi compten.
- És un límit **diferent** del de les recàrregues ([4.3](#43-post-apitopups)): enviar no gasta límit de recàrrega, i recarregar no gasta límit d'enviament. Per això té un codi propi (P71).
- `TRANSFER_LIMIT_EXCEEDED` porta `details.remainingToday`: el que encara es pot enviar avui, en cèntims (`0` si ja s'ha arribat al límit). La pantalla no el mostra: diu exactament «Has superat el límit diari de 1.000,00 €.», el mateix a «Enviar» i a «Confirmar» (US-14).

```json
{
  "code": "TRANSFER_LIMIT_EXCEEDED",
  "message": "Has superat el límit diari d'enviament.",
  "details": { "remainingToday": 98000 }
}
```

#### `GET /api/transfers/limit`

Quant pot enviar encara avui l'usuari de la sessió. «Enviar» ho demana en obrir-se, com el saldo, per mostrar «Has superat el límit diari de 1.000,00 €.» i desactivar «Continuar» **abans** de confirmar (decisió de PO a la US-14). (P84)

**Resposta `200`:** `{ dailyLimit, remainingToday }`

| Camp | Tipus | Descripció |
|---|---|---|
| `dailyLimit` | integer | El límit diari d'enviament, en cèntims (`100000`). El frontend no el té escrit enlloc: el llegeix d'aquí. |
| `remainingToday` | integer | El que encara es pot enviar avui, en cèntims: `dailyLimit` menys el que s'ha enviat avui, i mai menys de `0`. |

- És una ruta protegida i no canvia res.
- `POST /api/transfers` torna a comprovar el límit: si entremig s'ha enviat alguna cosa més, respon `TRANSFER_LIMIT_EXCEEDED` igualment.
- A les 00:00 de Madrid torna a ser `remainingToday: 100000`.

```json
{
  "dailyLimit": 100000,
  "remainingToday": 98000
}
```

L'exemple és el de l'usuari 1 després de l'enviament de 13.4.

### 13.6 Efecte sobre altres rutes

Després d'un enviament:

- `GET /api/home` de qui envia: el `balance` baixa l'import, i el moviment surt el primer de `lastMovements`, «−20,00 €» en vermell. El de qui rep: el `balance` puja l'import i el seu moviment surt el primer, «+20,00 €» en verd. No hi ha cap avís dins de l'app: cada Inici torna a demanar `GET /api/home` en obrir-se.
- `GET /api/movements`, amb els filtres de [10.2](#102-filtres-de-get-apimovements) (`type=expense` per a qui envia, `type=income` per a qui rep, i `q` també troba el nom de la contrapart), el detall de [10.3](#103-get-apimovementsmovementid) i el justificant de [10.5](#105-justificant-pdf): els dos moviments funcionen com qualsevol altre.
- `totalSaved` no canvia.
- El límit diari de recàrrega no canvia ([13.5](#135-límit-diari-denviament)).

### 13.7 Avisos a la bústia simulada

US-14 demana un avís a qui envia i a qui rep. Com la resta de missatges, van a la bústia simulada ([8.12](#812-get-apidevoutbox)); dins de l'app no hi ha cap llista d'avisos. (P73)

| `type` | A qui | `text` (exemple de 13.4) |
|---|---|---|
| `transfer_sent` | Qui envia | «Has enviat 20,00 € a Usuari nou.» |
| `transfer_received` | Qui rep | «Usuari demo t'ha enviat 20,00 €: El sopar de divendres.» |

- El destinatari del missatge (`to`) és l'identificador de cada usuari, i el canal, `email` o `sms` segons si és un email o un telèfon, com a [8.12](#812-get-apidevoutbox).
- Els noms són els visibles (el `name` o `@username`). L'import s'escriu en euros amb el format de la pantalla (`1.000,00 €`).
- Sense concepte, el text de qui rep acaba a l'import: «Usuari demo t'ha enviat 20,00 €.».
- Aquests missatges no porten `code` ni `link`.

### 13.8 Errors

Els codis són a la taula de l'[apartat 5](#taula-de-codis). Els missatges són orientatius: el frontend decideix a partir del `code`.

| `code` | HTTP | Ruta | Quan |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | `GET /api/users` | `q` passa de 64 caràcters |
| `VALIDATION_ERROR` | 422 | `POST /api/transfers` | El cos està mal format o el concepte passa de 140 caràcters |
| `RECIPIENT_NOT_FOUND` | 404 | `GET /api/users/{userId}`, `POST /api/transfers` | L'usuari no existeix o està pendent de verificar |
| `SELF_TRANSFER` | 422 | `POST /api/transfers` | El destinatari és l'usuari de la sessió |
| `INVALID_AMOUNT` | 422 | `POST /api/transfers` | `amount ≤ 0` |
| `INSUFFICIENT_BALANCE` | 422 | `POST /api/transfers` | L'enviament supera el saldo de qui envia |
| `TRANSFER_LIMIT_EXCEEDED` | 422 | `POST /api/transfers` | Enviat avui + `amount` > `100000` |

Textos de les pantalles de US-13 i US-14, en vermell:

| `code` | Text |
|---|---|
| `VALIDATION_ERROR` | «Les dades no són vàlides. Revisa-les i torna-ho a provar.» (ja existeix) |
| `RECIPIENT_NOT_FOUND` | «No hem trobat aquest destinatari.» (nou) |
| `SELF_TRANSFER` | «No et pots enviar diners a tu mateix.» (nou) |
| `INSUFFICIENT_BALANCE` | «No tens prou saldo.» El mateix text a totes les pantalles, perquè el frontend tria el text pel `code` (P85). |
| `TRANSFER_LIMIT_EXCEEDED` | «Has superat el límit diari de 1.000,00 €.» (nou). La resposta porta `details.remainingToday`, però la pantalla no el mostra (US-14) |

### 13.9 Model intern

Aquest apartat és per al backend. El frontend no en depèn.

**`User`** guanya dos camps (US-13):

| Camp | Tipus | Notes |
|---|---|---|
| `username` | string | L'`@usuari`, únic i en minúscules, sense l'`@`. Només lletres `a`–`z`, xifres, `.`, `_` i `-`. |
| `phone` | string \| `None` | El telèfon normalitzat com a [8.3](#83-identificador-email-o-telèfon) (`+34611223302`). Qui es registra amb telèfon el té; qui es registra amb email, no (`None`), fins que es pugui editar al perfil. |

El `name` que ja existia és el nom visible; buit (`""`) vol dir que no en té, i l'API el dona com a `null`.

**`@usuari` dels usuaris nous** (decisió de PO: surt de la part local del correu, és únic i serà editable al perfil). (P74)

- Registre amb email: la part d'abans de l'`@`, en minúscules, sense els caràcters que no siguin `a`–`z`, `0`–`9`, `.`, `_` o `-`. `Anna.Puig+evolt@x.com` → `anna.puigevolt`.
- Si ja existeix, s'hi afegeix el primer número lliure a partir de `2`: `anna.puigevolt2`, `anna.puigevolt3`…
- Registre amb telèfon, o una part local que es queda buida: `usuari` seguit de l'id de l'usuari (`usuari9`). No es fa servir el telèfon, perquè l'`@usuari` és visible per a tothom.
- La forma `usuari` + xifres queda reservada per a aquest cas: una part local que ja la té hi afegeix `_` (`usuari9@x.com` → `usuari9_`), perquè no xoqui amb l'usuari 9. També és la que es mostra als usuaris creats abans de la T13.2, que no en tenen cap de desat.
- Com que és reservada, cap `@usuari` del registre pot coincidir amb un `usuari<xifres>` mostrat: `is_username_taken` només comprova els `@usuari` desats (a Firestore, la col·lecció `usernames`), on la forma de reserva mai no arriba, així que dos usuaris no poden compartir `@usuari`.
- L'`@usuari` es decideix en el registre, encara que el compte quedi pendent: així no canvia en verificar.
- Editar-lo al perfil no és d'aquest sprint.

**Seed** (decisió de PO: als usuaris del seed se'ls assigna un àlies d'equip). Vuit usuaris actius, tots amb la contrasenya del seed ([8.13](#813-model-intern-de-laccés)). Els usuaris 3 a 8 tenen el compte principal a `0`, sense moviments ni guardioles. (P75)

| Id | `id` a l'API | Nom | Email | `username` | Telèfon |
|---|---|---|---|---|---|
| 1 | `usr-01` | Usuari demo | `demo@evolt.test` | `demo` | `+34611223307` |
| 2 | `usr-02` | Usuari nou | `buit@evolt.test` | `buit` | `+34611223308` |
| 3 | `usr-03` | Alicia | `alicia@evolt.test` | `aliciaa415` | `+34611223301` |
| 4 | `usr-04` | Huabin | `huabin@evolt.test` | `123huabin123` | `+34611223302` |
| 5 | `usr-05` | Izan | `izan@evolt.test` | `izanfarreny47` | `+34611223303` |
| 6 | `usr-06` | Jiajun | `jiajun@evolt.test` | `yayuuun` | `+34611223304` |
| 7 | `usr-07` | Junhao | `junhao@evolt.test` | `junhaozhang` | `+34611223305` |
| 8 | `usr-08` | Martí | `marti@evolt.test` | `sudo-itramplay` | `+34611223306` |

Els telèfons del seed són fictius i segueixen el mockup de US-13 (`611 22 33 02` és Huabin). L'email continua sent l'identificador per iniciar sessió; el telèfon només serveix per a la cerca.

**Enviaments:**

- `Movement.kind` ([apartat 6](#6-model-intern-no-exposat-a-lapi)) guanya dos valors: `"transfer_out"` al moviment de qui envia i `"transfer_in"` al de qui rep. El límit diari ([13.5](#135-límit-diari-denviament)) suma els `transfer_out` d'avui de l'usuari, **sense dependre del concepte**, que el pot escriure qui envia.
- Les sis escriptures d'un enviament van dins d'una **transacció** amb Firestore, i amb el mateix pany en memòria, com l'aportació ([9.8](#98-model-intern-de-lestalvi)). Es valida tot abans d'escriure; si una escriptura falla a mig camí, es desfan les anteriors.
- **Invariants:** el saldo de cada compte és la suma dels seus moviments; la suma dels saldos de tots els comptes no canvia amb un enviament.

**Amb Firestore:**

- `username` i `phone` són camps nous del document de `users`. Una col·lecció `usernames` (un document per `username`, que apunta a l'usuari) impedeix dos `@usuari` iguals encara que arribin dos registres alhora, com `user_identifiers` ([8.13](#813-model-intern-de-laccés)).
- La cerca llegeix els usuaris i filtra al backend. Amb les dades de la demo (pocs usuaris) és suficient; si l'app creix, caldria un índex de cerca.

---

## 14. Sol·licituds de diners (US-15)

Demanar diners a un altre usuari i veure i cancel·lar les sol·licituds enviades. Tasca: T15.1 (issue #153). Les pantalles, els textos i els mockups són a la història (`docs/us/US-15.md`); les proves d'acceptació, a [`docs/proves-pagaments.md`](proves-pagaments.md#us-15--sol·licitar-diners).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T15.2 (backend) | [14.1](#141-objecte-moneyrequest) a [14.5](#145-caducitat), l'avís de [14.6](#146-avís-a-la-bústia-simulada) i el model de [14.8](#148-model-intern) |
| T15.3 (frontend) | «Demanar diners» (`/requests/new`) i «Sol·licituds enviades» (`/requests`), amb el diàleg de cancel·lació |

Totes les rutes són **protegides** ([8.2](#82-sessió)). El destinatari es tria amb la cerca de [13.2](#132-get-apiusers) i es representa amb un `UserSummary` ([13.1](#131-objecte-usersummary)). Els exemples fan servir l'usuari 1 del seed i el moment `2026-11-15T21:15:00+01:00`.

Una sol·licitud **no mou diners**: ni saldos, ni moviments, ni `totalSaved`, ni XP. Veure les rebudes, pagar-les o rebutjar-les és de la US-16, la US-39 i la US-40 ([apartat 15](#15-sol·licituds-rebudes-veure-pagar-i-rebutjar-us-16-us-39-i-us-40)).

### 14.1 Objecte `MoneyRequest`

L'objecte que la pantalla pinta a `/requests`. (P76, P77)

| Camp | Tipus | Notes |
|---|---|---|
| `id` | string | Identificador opac amb el format `req-01`, com `Movement.id` (P1). |
| `to` | `UserSummary` | A qui es demanen els diners ([13.1](#131-objecte-usersummary)). |
| `amount` | integer | Cèntims, `> 0`. |
| `concept` | string | Entre 1 i 140 caràcters, sense els espais dels extrems. |
| `status` | `"pending"` \| `"paid"` \| `"rejected"` \| `"expired"` | La pantalla mostra «Pendent», «Pagada», «Rebutjada» o «Caducada». No hi ha cap estat «Cancel·lada»: cancel·lar l'esborra ([14.4](#144-post-apimoney-requestsrequestidcancel)). |
| `createdAt` | string | Quan es va enviar, ISO 8601 amb el desplaçament de Madrid. |
| `expiresAt` | string | A partir de quan es veu «Caducada» si encara és pendent: les 00:00 de Madrid del setè dia després del de `createdAt` ([14.5](#145-caducitat)). |

- Una sol·licitud passa a `paid` o `rejected` quan qui la rep la paga o la rebutja ([15.5](#155-estats)).
- El frontend no calcula mai l'estat: pinta el `status` que rep.

```json
{
  "id": "req-07",
  "to": {
    "id": "usr-03",
    "name": "Alicia",
    "username": "aliciaa415"
  },
  "amount": 2500,
  "concept": "El sopar de divendres",
  "status": "pending",
  "createdAt": "2026-11-15T21:15:00+01:00",
  "expiresAt": "2026-11-22T00:00:00+01:00"
}
```

### 14.2 `POST /api/money-requests`

Envia una sol·licitud de diners a un altre usuari (US-15). (P78, P79)

**Cos de la petició:** `{ toUserId, amount, concept }`

| Camp | Tipus | Descripció |
|---|---|---|
| `toUserId` | string | L'`id` de l'`UserSummary` del destinatari. Obligatori. |
| `amount` | integer | Import en cèntims. Obligatori. Enter JSON estricte, com a P5. |
| `concept` | string | Obligatori, entre 1 i 140 caràcters després de treure els espais dels extrems. |

**Resposta `201`:** la `MoneyRequest` creada ([14.1](#141-objecte-moneyrequest)), amb `status: "pending"`.

Amb aquesta resposta, la pantalla mostra «Sol·licitud enviada a Alicia.» i, 1,5 s després, obre `/requests` amb la fila nova la primera.

**Ordre de les validacions.** S'aturen al primer error:

1. Format del cos: falta algun camp o no és del tipus de la taula → `VALIDATION_ERROR`.
2. El destinatari no existeix, està pendent de verificar o l'id té un format qualsevol → `RECIPIENT_NOT_FOUND` (`404`), com a [13.4](#134-post-apitransfers).
3. El destinatari és l'usuari de la sessió → `SELF_REQUEST` (`422`, «No et pots demanar diners a tu mateix.»).
4. `amount ≤ 0` → `INVALID_AMOUNT`.
5. `amount > 100000000` (1.000.000,00 €) → `AMOUNT_OVER_LIMIT`.
6. `concept` buit, només amb espais o de més de 140 caràcters → `INVALID_CONCEPT` (`422`).

Si una validació falla, no es desa res ni s'envia cap avís.

**Regles:**

- Es poden enviar diverses sol·licituds iguals a la mateixa persona: cadascuna és nova.
- No hi ha límit diari de sol·licituds, i el saldo de qui la demana no importa.
- Crear la sol·licitud i deixar l'avís a la bústia ([14.6](#146-avís-a-la-bústia-simulada)) van junts: tot o res.

**Petició:**

```http
POST /api/money-requests HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{
  "toUserId": "usr-03",
  "amount": 2500,
  "concept": "El sopar de divendres"
}
```

**Resposta `201`:** la sol·licitud de l'exemple de [14.1](#141-objecte-moneyrequest).

### 14.3 `GET /api/money-requests`

Les sol·licituds **enviades** per l'usuari de la sessió (US-15), sense les que formen part d'una despesa dividida ([17.6](#176-efecte-sobre-les-sol·licituds-de-lapartat-14)). Les rebudes són de la US-16.

**Resposta `200`:** `{ items }`, una llista de `MoneyRequest`.

- De la més recent a la més antiga per `createdAt`; si dues coincideixen, primer la creada més tard (P4).
- Sense paginació.
- Sense cap sol·licitud → `items: []`. La pantalla mostra «Encara no has enviat cap sol·licitud.».
- L'estat es calcula en aquesta lectura ([14.5](#145-caducitat)).

### 14.4 `POST /api/money-requests/{requestId}/cancel`

Cancel·la una sol·licitud **pendent**: s'esborra i no torna a sortir mai a `/requests` (decisió de PO, 18/11). (P80)

**Cos de la petició:** cap.

**Resposta `200`:** `{ "status": "ok" }`. La pantalla mostra «Sol·licitud cancel·lada.» a dalt i treu la fila.

**Ordre de les validacions:**

1. La sol·licitud no existeix, ja s'ha cancel·lat, és d'un altre usuari o l'id té un format qualsevol → `REQUEST_NOT_FOUND` (`404`, «Aquesta sol·licitud ja no existeix.»). El cos és el mateix en tots els casos.
2. La sol·licitud no és pendent (`expired`, `paid` o `rejected`) → `REQUEST_NOT_PENDING` (`422`, «Només es poden cancel·lar les sol·licituds pendents.»). La pantalla torna a carregar la llista.

**Regles:**

- Només la pot cancel·lar qui l'ha enviada. El destinatari no rep cap avís de la cancel·lació.
- Una sol·licitud que ha caducat ja no es pot cancel·lar, encara que no es desi mai com a `expired`: l'estat es calcula en el moment de la petició.
- Dues cancel·lacions alhora de la mateixa sol·licitud: una respon `200` i l'altra `REQUEST_NOT_FOUND`.

### 14.5 Caducitat

Una sol·licitud sense resposta caduca als 7 dies (US-15). (P81)

- Es compta per **dies naturals de Madrid** ([apartat 1](#què-vol-dir-avui)): una sol·licitud del 14 de novembre (a qualsevol hora) es veu «Caducada» des de les **00:00 del 21 de novembre**. Aquest moment és el seu `expiresAt`.
- `status` es calcula en cada lectura: `"expired"` si la sol·licitud està desada com a pendent i ara és `≥ expiresAt`; si no, l'estat desat.
- `expired` **no es desa mai** i no hi ha cap tasca de fons que canviï res.
- Si hi ha un canvi d'hora pel mig, `expiresAt` continua sent les 00:00 de Madrid d'aquell dia, amb el desplaçament que toqui (`+01:00` o `+02:00`).

| `createdAt` | `expiresAt` | Estat el 20/11 a les 23:59 | Estat el 21/11 a les 00:00 |
|---|---|---|---|
| `2026-11-14T19:30:00+01:00` | `2026-11-21T00:00:00+01:00` | `pending` | `expired` |
| `2026-11-14T00:00:00+01:00` | `2026-11-21T00:00:00+01:00` | `pending` | `expired` |

### 14.6 Avís a la bústia simulada

Crear una sol·licitud deixa un missatge al destinatari a la bústia simulada ([8.12](#812-get-apidevoutbox)). Dins de l'app no hi ha cap llista d'avisos. (P82)

| `type` | A qui | `text` (exemple de 14.2) |
|---|---|---|
| `money_request` | Qui ha de pagar | «Usuari demo et demana 25,00 €: El sopar de divendres.» |

- `to` i `channel` com a [13.7](#137-avisos-a-la-bústia-simulada); el nom és el visible de qui demana.
- Sense `code` ni `link`.

### 14.7 Errors

Els codis són a la taula de l'[apartat 5](#taula-de-codis). Els missatges són orientatius: el frontend decideix a partir del `code`.

| `code` | HTTP | Ruta | Quan |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | `POST /api/money-requests` | El cos està mal format |
| `RECIPIENT_NOT_FOUND` | 404 | `POST /api/money-requests` | El destinatari no existeix o està pendent de verificar |
| `SELF_REQUEST` | 422 | `POST /api/money-requests` | El destinatari és l'usuari de la sessió |
| `INVALID_AMOUNT` | 422 | `POST /api/money-requests` | `amount ≤ 0` |
| `AMOUNT_OVER_LIMIT` | 422 | `POST /api/money-requests` | `amount > 100000000` |
| `INVALID_CONCEPT` | 422 | `POST /api/money-requests` | Concepte buit o de més de 140 caràcters |
| `REQUEST_NOT_FOUND` | 404 | `POST /api/money-requests/{requestId}/cancel` | No existeix, ja s'ha cancel·lat o és d'un altre usuari |
| `REQUEST_NOT_PENDING` | 422 | `POST /api/money-requests/{requestId}/cancel` | La sol·licitud ja no és pendent |

Textos de les pantalles de US-15, en vermell:

| `code` | Text |
|---|---|
| `SELF_REQUEST` | «No et pots demanar diners a tu mateix.» (nou) |
| `INVALID_CONCEPT` | «El concepte ha de tenir entre 1 i 140 caràcters.» (nou; la pantalla ja no deixa enviar-lo) |
| `REQUEST_NOT_FOUND` | «Aquesta sol·licitud ja no existeix.» (nou) |
| `REQUEST_NOT_PENDING` | «Només es poden cancel·lar les sol·licituds pendents.» (nou) |
| `AMOUNT_OVER_LIMIT` | «L'import màxim és d'1.000.000,00 €.» (a «Demanar diners»; a la recàrrega continua sent el de [4.3](#43-post-apitopups)) |

Un error deixa el destinatari, l'import i el concepte escrits.

### 14.8 Model intern

Aquest apartat és per al backend. El frontend no en depèn.

- **`MoneyRequest`**: `id`, `requester_id` (qui demana), `recipient_id`, `amount`, `concept`, `created_at`, l'estat desat (`pending`, `paid` o `rejected`, [15.5](#155-estats)) i `seq` (ordre de creació, per al desempat de P4). `expired` es calcula, no es desa ([14.5](#145-caducitat)).
- Els ids surten d'un comptador, com les guardioles: `req-01`, `req-02`… Cancel·lar esborra la sol·licitud i el seu id no es torna a fer servir.
- **Amb Firestore:** col·lecció `money_requests`, un document per sol·licitud amb el seu id, i el comptador `next_money_request_number` al document `counters`. Crear la sol·licitud i el missatge de la bústia van dins d'una **transacció**; cancel·lar llegeix i esborra dins d'una altra. En memòria, el mateix codi amb el pany.
- `POST /api/dev/reset` torna les sol·licituds al seed.
- **Seed** (P83): l'usuari 1 ja té dues sol·licituds enviades, perquè `/requests` tingui contingut a la demo:

  | `id` | A qui | Import | Concepte | `createdAt` | Estat |
  |---|---|---|---|---|---|
  | `req-01` | Huabin (`usr-04`) | 42,00 € (`4200`) | Pizza del diumenge | fa 9 dies, 21:15 | `expired` |
  | `req-02` | Alicia (`usr-03`) | 25,00 € (`2500`) | El sopar de divendres | ahir, 19:30 | `pending` |

  Les dates són relatives a avui, com les dels moviments del seed. L'usuari 1 també n'ha rebut quatre ([15.8](#158-model-intern)), i una sol·licitud nova és, per tant, `req-07`.

---

## 15. Sol·licituds rebudes: veure, pagar i rebutjar (US-16, US-39 i US-40)

Veure les sol·licituds de diners que he rebut, pagar-les o rebutjar-les. Tasca: T16.1 (issue #282). Les pantalles, els textos i els mockups són a les històries (`docs/us/US-16.md`, `docs/us/US-39.md` i `docs/us/US-40.md`); les proves d'acceptació, a [`docs/proves-pagaments.md`](proves-pagaments.md#us-16--veure-les-sol·licituds-rebudes).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T16.2 (backend, #283) | [15.1](#151-objecte-receivedmoneyrequest), [15.2](#152-get-apimoney-requestsreceived), [15.5](#155-estats) i el seed de [15.8](#158-model-intern) |
| T16.3 (frontend, #284) | «Sol·licituds rebudes» (`/requests/received`) i l'entrada al menú ☰ |
| T39.1 (backend, #286) | [15.3](#153-post-apimoney-requestsrequestidpay) i els avisos de pagar de [15.6](#156-avisos-a-la-bústia-simulada) |
| T39.2 (frontend, #287) | «Pagar», amb «Confirmar» de la US-14 ja omplert |
| T40.1 (backend, #289) | [15.4](#154-post-apimoney-requestsrequestidreject) i l'avís de rebutjar de [15.6](#156-avisos-a-la-bústia-simulada) |
| T40.2 (frontend, #290) | «Rebutjar» i el diàleg «Rebutjar sol·licitud» |

Totes les rutes són **protegides** ([8.2](#82-sessió)). Les sol·licituds són les mateixes de l'[apartat 14](#14-sol·licituds-de-diners-us-15): aquí es veuen des de l'altra banda, la de qui ha de pagar. Els exemples fan servir l'usuari 1 del seed i el moment `2026-11-15T21:15:00+01:00`, com a l'apartat 14.

### 15.1 Objecte `ReceivedMoneyRequest`

L'objecte que la pantalla pinta a `/requests/received`. És igual que `MoneyRequest` ([14.1](#141-objecte-moneyrequest)), però en lloc de `to` porta `from`: qui demana els diners. (P86)

| Camp | Tipus | Notes |
|---|---|---|
| `id` | string | El mateix id que veu qui l'ha enviada (`req-06`). |
| `from` | `UserSummary` | Qui demana els diners ([13.1](#131-objecte-usersummary)). La pantalla en mostra el nom i l'@usuari. |
| `amount` | integer | Cèntims, `> 0`. Sempre en euros (US-39). |
| `concept` | string | El concepte de la sol·licitud. |
| `status` | `"pending"` \| `"paid"` \| `"rejected"` \| `"expired"` | La pantalla mostra «Pendent» (groc), «Pagada» (verd), «Rebutjada» (vermell) o «Caducada» (gris). |
| `createdAt` | string | Quan es va enviar, ISO 8601 amb el desplaçament de Madrid. |
| `expiresAt` | string | Com a [14.1](#141-objecte-moneyrequest). Només compta mentre és pendent ([15.5](#155-estats)). |

- El frontend no calcula mai l'estat: pinta el `status` que rep.
- Només les `pending` porten els botons «Pagar» i «Rebutjar» (US-16).

```json
{
  "id": "req-06",
  "from": {
    "id": "usr-03",
    "name": "Alicia",
    "username": "aliciaa415"
  },
  "amount": 2500,
  "concept": "El sopar de divendres",
  "status": "pending",
  "createdAt": "2026-11-13T19:30:00+01:00",
  "expiresAt": "2026-11-20T00:00:00+01:00"
}
```

### 15.2 `GET /api/money-requests/received`

Les sol·licituds **rebudes** per l'usuari de la sessió (US-16). Les enviades continuen a [14.3](#143-get-apimoney-requests). (P87)

**Resposta `200`:** `{ items }`, una llista de `ReceivedMoneyRequest`.

- Totes, en qualsevol estat: `pending`, `paid`, `rejected` i `expired`.
- De la més recent a la més antiga per `createdAt`; si dues coincideixen, primer la creada més tard (P4).
- Sense paginació, com a [14.3](#143-get-apimoney-requests).
- Sense cap sol·licitud rebuda → `items: []`. La pantalla mostra «Encara no has rebut cap sol·licitud.».
- L'estat es calcula en aquesta lectura ([15.5](#155-estats)).
- Una sol·licitud que qui l'ha enviada cancel·la ([14.4](#144-post-apimoney-requestsrequestidcancel)) desapareix també d'aquesta llista.
- Si la ruta falla, la pantalla mostra «S'ha produït un error inesperat. Torna-ho a provar més tard.» amb «Reintentar» (US-16).

**Resposta `200`** (seed, usuari 1):

```json
{
  "items": [
    { "id": "req-06", "from": { "id": "usr-03", "name": "Alicia", "username": "aliciaa415" }, "amount": 2500, "concept": "El sopar de divendres", "status": "pending", "createdAt": "2026-11-13T19:30:00+01:00", "expiresAt": "2026-11-20T00:00:00+01:00" },
    { "id": "req-05", "from": { "id": "usr-07", "name": "Junhao", "username": "junhaozhang" }, "amount": 1200, "concept": "Cafès de la setmana", "status": "paid", "createdAt": "2026-11-11T10:05:00+01:00", "expiresAt": "2026-11-18T00:00:00+01:00" },
    { "id": "req-04", "from": { "id": "usr-05", "name": "Izan", "username": "izanfarreny47" }, "amount": 1800, "concept": "Taxi de l'aeroport", "status": "rejected", "createdAt": "2026-11-10T08:10:00+01:00", "expiresAt": "2026-11-17T00:00:00+01:00" },
    { "id": "req-03", "from": { "id": "usr-06", "name": "Jiajun", "username": "yayuuun" }, "amount": 4200, "concept": "Entrades del concert", "status": "expired", "createdAt": "2026-11-04T21:15:00+01:00", "expiresAt": "2026-11-11T00:00:00+01:00" }
  ]
}
```

### 15.3 `POST /api/money-requests/{requestId}/pay`

Paga una sol·licitud **pendent** que ha rebut l'usuari de la sessió (US-39). Pagar és un enviament de la US-14 ([13.4](#134-post-apitransfers)) lligat a la sol·licitud. (P88, P89)

**Cos de la petició:** cap. L'import, el destinatari i el concepte són els de la sol·licitud i no es poden canviar.

**Resposta `201`:** `{ balance, movement, request }`

| Camp | Tipus | Descripció |
|---|---|---|
| `balance` | integer | Saldo **nou** del compte de qui paga, en cèntims. |
| `movement` | `Movement` | El moviment que s'ha creat al compte de qui paga. |
| `request` | `ReceivedMoneyRequest` | La sol·licitud, ja amb `status: "paid"`. |

Amb aquesta resposta, la pantalla pinta el tic verd «Has pagat 25,00 € a Alicia» i «Saldo disponible: 3.770,21 €» sense tornar a demanar res, i al cap d'1,5 s torna a «Sol·licituds rebudes».

**Ordre de les validacions.** S'aturen al primer error:

1. La sol·licitud no existeix, no l'ha rebut l'usuari de la sessió (també si és una que ha enviat ell), s'ha cancel·lat o l'id té un format qualsevol → `REQUEST_NOT_FOUND` (`404`). El cos és el mateix en tots els casos.
2. La sol·licitud no és pendent (`paid`, `rejected` o `expired`, calculat en el moment de la petició) → `REQUEST_NOT_PENDING` (`422`).
3. `amount` més gran que el saldo de qui paga → `INSUFFICIENT_BALANCE` (`422`), com a [13.4](#134-post-apitransfers).
4. Enviat avui + `amount` supera el límit diari ([13.5](#135-límit-diari-denviament)) → `TRANSFER_LIMIT_EXCEEDED` (`422`), amb `details.remainingToday`.

Si qualsevol validació falla, **no es mou res**: ni saldos, ni moviments, ni avisos, i la sol·licitud continua com estava.

**Regles:**

- **Tot o res.** Pagar fa les sis escriptures d'un enviament ([13.4](#134-post-apitransfers): els dos saldos, un moviment a cada compte i un avís a cadascú) i, a més, passa la sol·licitud a `paid`. O es fan totes, o no se'n fa cap.
- **Moviments:** com els de [13.4](#134-post-apitransfers), amb el concepte de la sol·licitud: «El sopar de divendres», `−25,00 €` a qui paga i `+25,00 €` a qui la va fer.
- **Compta com un enviament** per al límit diari ([13.5](#135-límit-diari-denviament)): després de pagar 25,00 €, `GET /api/transfers/limit` dona `remainingToday: 97500`.
- **Casos límit:**
  - Pagar amb **exactament** el saldo està permès: el compte queda a `0`.
  - Pagar el dia que caduca, a partir de les 00:00, ja és `REQUEST_NOT_PENDING`.
  - Dos pagaments alhora de la mateixa sol·licitud: un respon `201` i l'altre `REQUEST_NOT_PENDING`. Els diners es mouen una sola vegada.
  - Pagar i rebutjar alhora: només un dels dos s'aplica, i l'altre respon `REQUEST_NOT_PENDING`.
- Pagar una sol·licitud no dona ni treu XP (US-23).
- A «Sol·licituds enviades» de qui la va fer ([14.3](#143-get-apimoney-requests)), la sol·licitud surt `paid`.

**Com ho fa servir la pantalla (US-39):**

- «Confirmar» s'obre amb les dades de la `ReceivedMoneyRequest` (`from`, `amount` i `concept`) i el «Saldo disponible» de `GET /api/home`. Abans de confirmar demana també `GET /api/transfers/limit`, com «Enviar».
- Si `amount` és més gran que el saldo, en lloc de «Confirmar enviament» surt «No tens prou saldo.» en vermell i el botó «Afegir diners», que obre la recàrrega (US-09). Si passa el límit, «Has superat el límit diari de 1.000,00 €.» i no es pot confirmar.
- El servidor ho torna a comprovar en confirmar: si entremig ha canviat, respon `INSUFFICIENT_BALANCE` o `TRANSFER_LIMIT_EXCEEDED` i la pantalla mostra el mateix missatge.

**Petició:**

```http
POST /api/money-requests/req-06/pay HTTP/1.1
Authorization: Bearer <token>
```

**Resposta `201`** (saldo anterior de l'usuari 1: `379521`):

```json
{
  "balance": 377021,
  "movement": {
    "id": "mov-31",
    "amount": 2500,
    "concept": "El sopar de divendres",
    "date": "2026-11-15T21:15:00+01:00",
    "type": "expense",
    "icon": "transfer",
    "counterparty": "Alicia",
    "status": "completed",
    "reference": "EVT-000031"
  },
  "request": {
    "id": "req-06",
    "from": {
      "id": "usr-03",
      "name": "Alicia",
      "username": "aliciaa415"
    },
    "amount": 2500,
    "concept": "El sopar de divendres",
    "status": "paid",
    "createdAt": "2026-11-13T19:30:00+01:00",
    "expiresAt": "2026-11-20T00:00:00+01:00"
  }
}
```

L'usuari 3 (Alicia) té ara saldo `2500` i un moviment `mov-32`: «El sopar de divendres», `type: "income"`, `counterparty: "Usuari demo"`.

### 15.4 `POST /api/money-requests/{requestId}/reject`

Rebutja una sol·licitud **pendent** que ha rebut l'usuari de la sessió (US-40). No es demana cap motiu i no es mou cap diner. (P90)

**Cos de la petició:** cap.

**Resposta `200`:** `{ request }`, la `ReceivedMoneyRequest` ja amb `status: "rejected"`. La pantalla mostra «Sol·licitud rebutjada.» a dalt en verd i la targeta passa a «Rebutjada», sense botons.

**Ordre de les validacions:** les dues primeres de [15.3](#153-post-apimoney-requestsrequestidpay):

1. No existeix, no és rebuda per l'usuari de la sessió, s'ha cancel·lat o l'id té un format qualsevol → `REQUEST_NOT_FOUND` (`404`).
2. No és pendent → `REQUEST_NOT_PENDING` (`422`).

**Regles:**

- Només canvia l'estat a `rejected` i deixa l'avís de [15.6](#156-avisos-a-la-bústia-simulada) a qui la va fer. Totes dues coses van juntes: tot o res.
- No crea cap moviment ni toca cap saldo, ni el límit diari, ni l'XP.
- Una sol·licitud rebutjada no es pot tornar a obrir: pagar-la, rebutjar-la o cancel·lar-la després respon `REQUEST_NOT_PENDING`.
- A «Sol·licituds enviades» de qui la va fer, surt `rejected`.

**Petició:**

```http
POST /api/money-requests/req-06/reject HTTP/1.1
Authorization: Bearer <token>
```

**Resposta `200`:**

```json
{
  "request": {
    "id": "req-06",
    "from": {
      "id": "usr-03",
      "name": "Alicia",
      "username": "aliciaa415"
    },
    "amount": 2500,
    "concept": "El sopar de divendres",
    "status": "rejected",
    "createdAt": "2026-11-13T19:30:00+01:00",
    "expiresAt": "2026-11-20T00:00:00+01:00"
  }
}
```

### 15.5 Estats

| Estat desat | Com s'hi arriba | `status` que es llegeix |
|---|---|---|
| `pending` | En crear-la ([14.2](#142-post-apimoney-requests)) | `pending`, o `expired` a partir d'`expiresAt` ([14.5](#145-caducitat)) |
| `paid` | En pagar-la ([15.3](#153-post-apimoney-requestsrequestidpay)) | `paid`, per sempre |
| `rejected` | En rebutjar-la ([15.4](#154-post-apimoney-requestsrequestidreject)) | `rejected`, per sempre |

- `expired` continua sense desar-se mai: només es calcula a partir d'una sol·licitud desada com a `pending`.
- Una sol·licitud `paid` o `rejected` no caduca mai, encara que passin els 7 dies.
- Cancel·lar ([14.4](#144-post-apimoney-requestsrequestidcancel)) una `paid` o una `rejected` respon `REQUEST_NOT_PENDING`, com ja deia l'apartat 14.

### 15.6 Avisos a la bústia simulada

Com la resta de missatges, van a la bústia simulada ([8.12](#812-get-apidevoutbox)); dins de l'app no hi ha cap llista d'avisos.

| Acció | `type` | A qui | `text` (exemples de 15.3 i 15.4) |
|---|---|---|---|
| Pagar | `transfer_sent` | Qui paga | «Has enviat 25,00 € a Alicia.» ([13.7](#137-avisos-a-la-bústia-simulada)) |
| Pagar | `transfer_received` | Qui la va fer | «Usuari demo t'ha enviat 25,00 €: El sopar de divendres.» ([13.7](#137-avisos-a-la-bústia-simulada)) |
| Rebutjar | `money_request_rejected` | Qui la va fer | «Usuari demo ha rebutjat la teva sol·licitud.» |

- Pagar envia els mateixos avisos que un enviament de la US-14 (US-39), i cap més.
- El text de rebutjar és el de la US-40, acabat en punt com els altres missatges de la bústia. El nom és el visible de qui rebutja.
- `to` i `channel` com a [13.7](#137-avisos-a-la-bústia-simulada). Sense `code` ni `link`.

### 15.7 Errors

Els codis són a la taula de l'[apartat 5](#taula-de-codis). Els missatges són orientatius: el frontend decideix a partir del `code`.

| `code` | HTTP | Ruta | Quan |
|---|---|---|---|
| `REQUEST_NOT_FOUND` | 404 | `pay`, `reject` | No existeix, no és rebuda per l'usuari de la sessió o s'ha cancel·lat |
| `REQUEST_NOT_PENDING` | 422 | `pay`, `reject` | Ja és `paid`, `rejected` o `expired` |
| `INSUFFICIENT_BALANCE` | 422 | `pay` | L'import supera el saldo de qui paga |
| `TRANSFER_LIMIT_EXCEEDED` | 422 | `pay` | Enviat avui + `amount` > `100000` |

Textos de les pantalles de US-16, US-39 i US-40, en vermell sota el botó:

| `code` | Text |
|---|---|
| `REQUEST_NOT_PENDING` | «Aquesta sol·licitud ja no està pendent.» (nou), i la llista es torna a carregar. A «Sol·licituds enviades» continua sent el de [14.7](#147-errors). |
| `REQUEST_NOT_FOUND` | El mateix «Aquesta sol·licitud ja no està pendent.», i la llista es torna a carregar, on aquella sol·licitud ja no surt (P91, decisió del PO). |
| `INSUFFICIENT_BALANCE` | «No tens prou saldo.», amb «Afegir diners» (US-39). |
| `TRANSFER_LIMIT_EXCEEDED` | «Has superat el límit diari de 1.000,00 €.» |
| `INTERNAL_ERROR` o sense connexió | «S'ha produït un error inesperat. Torna-ho a provar més tard.» / «No hi ha connexió amb el servidor. Torna-ho a provar.». La sol·licitud continua «Pendent». |

### 15.8 Model intern

Aquest apartat és per al backend. El frontend no en depèn.

- **`MoneyRequest`** ([14.8](#148-model-intern)) no canvia de camps: l'estat desat ara també pot ser `paid` o `rejected`.
- **Amb Firestore:** pagar és **una sola transacció** amb la sol·licitud, els dos comptes, els dos moviments, els comptadors i els dos missatges de la bústia; rebutjar, una altra amb la sol·licitud i el missatge. En memòria, el mateix codi amb el pany.
- `POST /api/dev/reset` torna les sol·licituds al seed.
- **Seed** (P92): a més de les dues de [14.8](#148-model-intern), l'usuari 1 ha **rebut** una sol·licitud en cada estat, amb les dades dels mockups de la US-16:

  | `id` | De qui | Import | Concepte | `createdAt` | Estat |
  |---|---|---|---|---|---|
  | `req-03` | Jiajun (`usr-06`) | 42,00 € (`4200`) | Entrades del concert | fa 11 dies, 21:15 | `expired` (desada `pending`) |
  | `req-04` | Izan (`usr-05`) | 18,00 € (`1800`) | Taxi de l'aeroport | fa 5 dies, 08:10 | `rejected` |
  | `req-05` | Junhao (`usr-07`) | 12,00 € (`1200`) | Cafès de la setmana | fa 4 dies, 10:05 | `paid` |
  | `req-06` | Alicia (`usr-03`) | 25,00 € (`2500`) | El sopar de divendres | fa 2 dies, 19:30 | `pending` |

  - La `req-05` surt com a pagada, però el seed **no té** els moviments d'aquell pagament (decisió del PO, 26/11): així el saldo de l'usuari 1 continua sent 3.795,21 €, el que fan servir tots els tests i els mockups. Per veure un pagament de veritat, es paga la `req-06` (US-39).
  - Una sol·licitud nova és ara `req-07`. Les proves SO-01 i SO-22 passen de `req-03` a `req-07`.

---

## 16. Dades del compte (US-12)

Consultar l'IBAN, el BIC i el titular del compte, i simular una transferència que arriba d'un altre banc. Tasca: T12.1 (issue #292). La pantalla, els textos i els mockups són a la història (`docs/us/US-12.md`); les proves d'acceptació, a [`docs/proves-compte.md`](proves-compte.md).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T12.2 (backend, #293) | Tot l'apartat: [16.1](#161-get-apiaccount) a [16.5](#165-model-intern) |
| T12.3 (frontend, #294) | «Dades del compte» al menú ☰, amb copiar i compartir |

### 16.1 `GET /api/account`

Les dades del compte de l'usuari de la sessió (US-12). Ruta **protegida** ([8.2](#82-sessió)). (P93, P95)

**Resposta `200`:** `{ iban, bic, holder }`

| Camp | Tipus | Descripció |
|---|---|---|
| `iban` | string | IBAN espanyol de 24 caràcters, **sense espais** i en majúscules: `"ES9121000418450200051332"`. La pantalla l'agrupa de 4 en 4 («ES91 2100 0418 4502 0005 1332») i el copia sense espais (US-12). |
| `bic` | string | `"EVOLESB1XXX"`, el mateix per a tothom (decisió D, 24/11). |
| `holder` | string | El titular: el nom visible de l'usuari, és a dir, el `name` o, si no en té, `@username` (com a [13.1](#131-objecte-usersummary)). |

- No canvia res i es pot demanar tantes vegades com calgui.
- Si falla, la pantalla mostra «S'ha produït un error inesperat. Torna-ho a provar més tard.» amb «Reintentar» (US-12).
- El text de «Compartir» el munta la pantalla amb aquests tres camps, amb l'IBAN agrupat (decisió del PO, 26/11); en tocar l'IBAN es continua copiant sense espais: «IBAN: ES91 2100 0418 4502 0005 1332 · BIC: EVOLESB1XXX · Titular: Usuari demo».

**Resposta `200`** (usuari 1):

```json
{
  "iban": "ES9121000418450200051332",
  "bic": "EVOLESB1XXX",
  "holder": "Usuari demo"
}
```

### 16.2 Com es fa l'IBAN

Cada usuari té el seu IBAN, sempre el mateix, i dos usuaris no en tenen mai el mateix (US-12). Es calcula a partir del número intern de l'usuari `n` (`usr-01` → `1`) i no es desa enlloc. (P94)

| Part | Valor |
|---|---|
| Entitat | `2100` |
| Oficina | `0418` |
| Dígits de control nacionals | Els dos del CCC: el primer sobre `00` + entitat + oficina, i el segon sobre el número de compte, amb els pesos 1, 2, 4, 8, 5, 10, 9, 7, 3 i 6 (11 menys el residu entre 11; si dona 11 és 0, i si dona 10, 1) |
| Número de compte | `0200051331 + n`, amb 10 xifres |
| Dígits de control de l'IBAN | ISO 13616: `98 −` (BBAN + `142800`) mod 97 |

- L'usuari 1 té, per tant, l'IBAN dels mockups: `ES91 2100 0418 4502 0005 1332`.
- Els usuaris nous que es registren (US-01) també en tenen un, amb la mateixa regla.
- Comprovació: qualsevol IBAN d'Evolt, amb els 4 primers caràcters passats al final i les lletres canviades per números (E = 14, S = 28), dona residu 1 entre 97.

| Usuari | IBAN |
|---|---|
| `usr-01` Usuari demo | `ES91 2100 0418 4502 0005 1332` |
| `usr-02` Usuari nou | `ES21 2100 0418 4102 0005 1333` |
| `usr-03` Alicia | `ES02 2100 0418 4402 0005 1334` |
| `usr-04` Huabin | `ES53 2100 0418 4902 0005 1335` |
| `usr-05` Izan | `ES10 2100 0418 4302 0005 1336` |
| `usr-06` Jiajun | `ES61 2100 0418 4802 0005 1337` |
| `usr-07` Junhao | `ES18 2100 0418 4202 0005 1338` |
| `usr-08` Martí | `ES69 2100 0418 4702 0005 1339` |

### 16.3 `POST /api/dev/incoming-transfers`

Simula una transferència que arriba d'un altre banc a un IBAN d'Evolt (US-12). És una eina de **desenvolupament**, com [`POST /api/dev/reset`](#44-post-apidevreset): no l'usa el frontend, no demana sessió i només existeix si `ENABLE_DEV_ROUTES` no és `false`. (P96)

**Cos de la petició:** `{ iban, amount, payer }`

| Camp | Tipus | Descripció |
|---|---|---|
| `iban` | string | L'IBAN de qui rep. S'accepta amb espais i en minúscules: `"es91 2100 0418 4502 0005 1332"` és el mateix que `"ES9121000418450200051332"`. |
| `amount` | integer | Import en cèntims. Enter JSON estricte, com a P5. |
| `payer` | string | L'ordenant: qui envia els diners des de l'altre banc. Entre 1 i 70 caràcters, sense els espais dels extrems. |

**Resposta `201`:** `{ balance, movement }`, el saldo nou de qui rep i el moviment creat.

**Ordre de les validacions.** S'aturen al primer error (P97):

1. Format del cos: falta algun camp, no és del tipus de la taula o `payer` és buit o passa de 70 caràcters → `VALIDATION_ERROR`.
2. L'IBAN no és de cap usuari actiu (no existeix o l'usuari està pendent de verificar) → `RECIPIENT_NOT_FOUND` (`404`).
3. `amount ≤ 0` → `INVALID_AMOUNT`.
4. `amount > 100000000` (1.000.000,00 €) → `AMOUNT_OVER_LIMIT`.

Si una validació falla, no es mou res.

**Regles:**

- Suma l'import al saldo principal de qui rep i crea un moviment, tot o res amb l'avís de [16.4](#164-avís-a-la-bústia-simulada):
  - `type: "income"`, `icon: "transfer"`, `status: "completed"`, una `reference` nova i la data del moment;
  - `concept`: «Transferència rebuda · <ordenant>», perquè Inici i Moviments el mostrin com al mockup;
  - `counterparty`: l'ordenant.
- No compta per a cap límit (ni de recàrrega ni d'enviament) i no dona XP.
- Al desplegament les rutes de desenvolupament estan desactivades, i per tant aquesta també. Per a la demo es fa servir a preproducció, si la TR06.5 hi activa les rutes de desenvolupament, o en local. A producció no s'activa mai, perquè suma diners a qualsevol IBAN (decisió del PO, 26/11, P96).

**Petició:**

```http
POST /api/dev/incoming-transfers HTTP/1.1
Content-Type: application/json

{
  "iban": "ES91 2100 0418 4502 0005 1332",
  "amount": 12000,
  "payer": "Maria Puig"
}
```

**Resposta `201`** (saldo anterior de l'usuari 1: `379521`; moment `2026-11-15T21:15:00+01:00`):

```json
{
  "balance": 391521,
  "movement": {
    "id": "mov-31",
    "amount": 12000,
    "concept": "Transferència rebuda · Maria Puig",
    "date": "2026-11-15T21:15:00+01:00",
    "type": "income",
    "icon": "transfer",
    "counterparty": "Maria Puig",
    "status": "completed",
    "reference": "EVT-000031"
  }
}
```

Inici mostra el saldo 3.915,21 € i, el primer a «Últims moviments», «Transferència rebuda · Maria Puig» amb «+120,00 €» en verd.

### 16.4 Avís a la bústia simulada

Com la resta de missatges, va a la bústia simulada ([8.12](#812-get-apidevoutbox)). (P96)

| `type` | A qui | `text` (exemple de 16.3) |
|---|---|---|
| `incoming_transfer` | Qui rep | «Has rebut 120,00 € de Maria Puig.» |

- El text és el de la US-12, acabat en punt com els altres missatges de la bústia.
- `to` i `channel` com a [13.7](#137-avisos-a-la-bústia-simulada). Sense `code` ni `link`.

### 16.5 Model intern

Aquest apartat és per al backend. El frontend no en depèn.

- L'IBAN no es desa: es calcula amb la regla de [16.2](#162-com-es-fa-liban) cada vegada que cal. Per trobar l'usuari d'un IBAN a [16.3](#163-post-apidevincoming-transfers), es treu el número de compte i se'n resta `0200051331`, i després es comprova que l'IBAN sencer és el que toca a aquell usuari.
- La transferència rebuda és un moviment més del compte principal: el saldo continua sent la suma dels moviments.
- **Amb Firestore:** el moviment, el saldo i el missatge de la bústia van dins d'una **transacció**. En memòria, el mateix codi amb el pany.
- El seed no canvia: no té cap transferència rebuda d'un altre banc.
- Errors: no hi ha cap codi nou. `RECIPIENT_NOT_FOUND`, `INVALID_AMOUNT`, `AMOUNT_OVER_LIMIT` i `VALIDATION_ERROR` tenen el mateix significat que a [13.4](#134-post-apitransfers) i [14.2](#142-post-apimoney-requests).

---

## 17. Despeses dividides (US-30 i US-31)

Dividir una despesa en sol·licituds de diners (US-30) i seguir qui ha pagat la seva part (US-31). Tasca: T30.1 (issue #326). Les pantalles, els textos i els mockups són a les històries (`docs/us/US-30.md` i `docs/us/US-31.md`); les proves d'acceptació, a [`docs/proves-despeses.md`](proves-despeses.md).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T30.2 (backend, #327) | [17.1](#171-objecte-splitexpense), [17.2](#172-post-apisplit-expenses), el canvi de [17.6](#176-efecte-sobre-les-sol·licituds-de-lapartat-14) i el model de [17.9](#179-model-intern) |
| T30.3 (frontend, #328) | «Dividir una despesa» a «Demanar diners» (`/requests/new`) |
| T31.1 (backend, #330) | [17.3](#173-get-apisplit-expenses), [17.4](#174-get-apisplit-expensessplitid), [17.5](#175-post-apisplit-expensessplitidpartsuseridresend) i els estats de [17.7](#177-estats) |
| T31.2 (frontend, #331) | La targeta de la despesa dividida a «Sol·licituds enviades» i el seu detall |

Totes les rutes són **protegides** ([8.2](#82-sessió)). Una despesa dividida és un grup de sol·licituds de diners de l'[apartat 14](#14-sol·licituds-de-diners-us-15), una per participant: cada participant la veu i la paga o la rebutja com qualsevol altra sol·licitud rebuda (US-16, US-39 i US-40). No mou cap diner.

### 17.1 Objecte `SplitExpense`

L'objecte que pinten la targeta de «Sol·licituds enviades» i el detall (US-31), i l'èxit de la US-30. (P98)

| Camp | Tipus | Notes |
|---|---|---|
| `id` | string | Identificador opac amb el format `split-01`. |
| `concept` | string | El concepte comú de totes les sol·licituds. |
| `total` | integer | Import total de la despesa, en cèntims, comptant la meva part. |
| `myShare` | integer | La meva part, en cèntims. No genera cap sol·licitud. |
| `createdAt` | string | Quan es va dividir, ISO 8601 amb el desplaçament de Madrid. |
| `status` | `"pending"` \| `"completed"` \| `"closed"` | «Pendent», «Completada» o «Tancada» ([17.7](#177-estats)). |
| `people` | integer | Persones de la despesa, comptant-me a mi: «Despesa dividida · 4 persones». |
| `paidCount` | integer | Participants que han pagat: «1 de 3 han pagat». |
| `pendingAmount` | integer | Suma de les parts `pending`, en cèntims: «Pendent: 30,00 €». Les rebutjades i caducades no hi compten. |
| `parts` | llista | Una per participant, en l'ordre en què es van afegir. |

Cada element de `parts`:

| Camp | Tipus | Notes |
|---|---|---|
| `requestId` | string | La sol·licitud **més recent** d'aquell participant: després de «Tornar a enviar», la nova ([17.5](#175-post-apisplit-expensessplitidpartsuseridresend)). |
| `to` | `UserSummary` | El participant ([13.1](#131-objecte-usersummary)). |
| `amount` | integer | La seva part, en cèntims. |
| `status` | `"pending"` \| `"paid"` \| `"rejected"` \| `"expired"` | L'estat de la seva sol·licitud, calculat en llegir ([14.5](#145-caducitat)). |

- El frontend no calcula mai `status`, `paidCount` ni `pendingAmount`: pinta el que rep.
- `paidCount` i «de 3» es compten sobre els participants; jo no hi compto.

```json
{
  "id": "split-01",
  "concept": "Sopar d'aniversari",
  "total": 6000,
  "myShare": 1500,
  "createdAt": "2026-11-15T21:15:00+01:00",
  "status": "pending",
  "people": 4,
  "paidCount": 0,
  "pendingAmount": 4500,
  "parts": [
    { "requestId": "req-07", "to": { "id": "usr-05", "name": "Izan", "username": "izanfarreny47" }, "amount": 1500, "status": "pending" },
    { "requestId": "req-08", "to": { "id": "usr-03", "name": "Alicia", "username": "aliciaa415" }, "amount": 1500, "status": "pending" },
    { "requestId": "req-09", "to": { "id": "usr-08", "name": "Martí", "username": "sudo-itramplay" }, "amount": 1500, "status": "pending" }
  ]
}
```

Els ids de les sol·licituds dels exemples suposen el seed de [15.8](#158-model-intern): la primera sol·licitud nova és `req-07`.

### 17.2 `POST /api/split-expenses`

Divideix una despesa: crea una sol·licitud de diners per a cada participant, amb la seva part i el concepte comú (US-30). (P99, P100)

**Cos de la petició:** `{ concept, total, myShare, parts }`

| Camp | Tipus | Descripció |
|---|---|---|
| `concept` | string | Obligatori, entre 1 i 140 caràcters després de treure els espais dels extrems, com a [14.2](#142-post-apimoney-requests). |
| `total` | integer | Import total en cèntims, comptant la meva part. Enter JSON estricte (P5). |
| `myShare` | integer | La meva part, en cèntims. |
| `parts` | llista | D'1 a 9 elements `{ toUserId, amount }`, sense repetir cap `toUserId`. |

Les parts les calcula la pantalla i les envia totes, també amb «Parts iguals». La regla de «Parts iguals» és: cada part és `total / persones` arrodonit cap avall, i els cèntims que sobren van a `myShare` (60,00 € entre 4 → 15,00 € cadascú; 100,00 € entre 3 → 33,33 € cada participant i 33,34 € per a mi). El servidor no la torna a aplicar: només comprova que les parts quadren.

**Resposta `201`:** la `SplitExpense` creada ([17.1](#171-objecte-splitexpense)), amb totes les parts `pending`. Amb aquesta resposta, la pantalla mostra «Has enviat 3 sol·licituds» (el nombre de `parts`) i «Pendent de cobrar: 45,00 €» (`pendingAmount`).

**Ordre de les validacions.** S'aturen al primer error:

1. Format del cos: falta algun camp, no és del tipus de la taula, `parts` és buida, té més de 9 elements o repeteix un `toUserId` → `VALIDATION_ERROR`.
2. Algun participant no existeix, està pendent de verificar o l'id té un format qualsevol → `RECIPIENT_NOT_FOUND` (`404`).
3. Algun participant és l'usuari de la sessió → `SELF_REQUEST` (`422`).
4. `total ≤ 0` → `INVALID_AMOUNT`.
5. `total > 100000000` (1.000.000,00 €) → `AMOUNT_OVER_LIMIT`.
6. Concepte buit o de més de 140 caràcters → `INVALID_CONCEPT`.
7. Alguna part, o `myShare`, és `≤ 0` → `INVALID_SHARE` (`422`, «Cada part ha de ser més gran que 0.»). La fila «Jo» també és una part (P101, decisió del PO).
8. `myShare` + la suma de `parts` no és `total` → `SHARES_DO_NOT_MATCH` (`422`, «La suma de les parts ha de ser igual al total.»).

Si una validació falla, no es desa res ni s'envia cap avís.

**Regles:**

- **Tot o res.** Es creen la despesa dividida, totes les sol·licituds i tots els avisos, o res (US-30).
- Cada sol·licitud és com les de [14.2](#142-post-apimoney-requests): `pending`, amb la data de la despesa, el concepte comú i la part del participant, i caduca als 7 dies.
- Cada participant rep l'avís `money_request` de [14.6](#146-avís-a-la-bústia-simulada): «Usuari demo et demana 15,00 €: Sopar d'aniversari.».

**Petició:**

```http
POST /api/split-expenses HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{
  "concept": "Sopar d'aniversari",
  "total": 6000,
  "myShare": 1500,
  "parts": [
    { "toUserId": "usr-05", "amount": 1500 },
    { "toUserId": "usr-03", "amount": 1500 },
    { "toUserId": "usr-08", "amount": 1500 }
  ]
}
```

**Resposta `201`:** la despesa dividida de l'exemple de [17.1](#171-objecte-splitexpense).

### 17.3 `GET /api/split-expenses`

Les despeses dividides de l'usuari de la sessió (US-31). (P102)

**Resposta `200`:** `{ items }`, una llista de `SplitExpense`, de la més recent a la més antiga per `createdAt`; si dues coincideixen, primer la creada més tard (P4). Sense paginació, com a [14.3](#143-get-apimoney-requests). Sense cap despesa dividida → `items: []`.

«Sol·licituds enviades» demana aquesta ruta i `GET /api/money-requests` ([14.3](#143-get-apimoney-requests)) i les ajunta per data, la més nova a dalt: les sol·licituds d'una despesa dividida ja no surten soles ([17.6](#176-efecte-sobre-les-sol·licituds-de-lapartat-14)).

### 17.4 `GET /api/split-expenses/{splitId}`

El detall d'una despesa dividida (US-31).

**Resposta `200`:** la `SplitExpense` ([17.1](#171-objecte-splitexpense)).

**Errors:** la despesa no existeix, és d'un altre usuari o l'id té un format qualsevol → `SPLIT_NOT_FOUND` (`404`). La pantalla mostra «S'ha produït un error inesperat. Torna-ho a provar més tard.» amb «Reintentar» (US-31).

### 17.5 `POST /api/split-expenses/{splitId}/parts/{userId}/resend`

«Tornar a enviar» la part d'un participant que l'ha rebutjada o a qui li ha caducat (US-31). Crea una sol·licitud nova, amb la mateixa part i el mateix concepte. (P103)

**Cos de la petició:** cap. `userId` és l'`id` de l'`UserSummary` del participant (`usr-08`).

**Resposta `201`:** la `SplitExpense` actualitzada, on aquella part ja té el `requestId` nou i `status: "pending"`. La pantalla mostra «Sol·licitud enviada a Martí.».

**Ordre de les validacions:**

1. La despesa no existeix, és d'un altre usuari o l'id té un format qualsevol → `SPLIT_NOT_FOUND` (`404`).
2. `userId` no és cap dels participants → `PART_NOT_FOUND` (`404`).
3. La sol·licitud més recent d'aquell participant no és `rejected` ni `expired` → `PART_NOT_RESENDABLE` (`422`, «Només es pot tornar a enviar una part rebutjada o caducada.»).

**Regles:**

- La sol·licitud nova és com les de [14.2](#142-post-apimoney-requests): `pending`, amb la data d'ara, i caduca als 7 dies. Té un id nou.
- La rebutjada o caducada no canvia d'estat: es queda tal com estava, però el detall ja mostra la nova (US-31).
- El participant rep l'avís `money_request` de [14.6](#146-avís-a-la-bústia-simulada).
- La sol·licitud nova i l'avís van junts: tot o res.
- Dos «Tornar a enviar» alhora de la mateixa part: un respon `201` i l'altre `PART_NOT_RESENDABLE`.

### 17.6 Efecte sobre les sol·licituds de l'apartat 14

- `GET /api/money-requests` ([14.3](#143-get-apimoney-requests)) **ja no inclou** les sol·licituds que formen part d'una despesa dividida: surten dins de la seva `SplitExpense` (US-31). (P104)
- `POST /api/money-requests/{requestId}/cancel` ([14.4](#144-post-apimoney-requestsrequestidcancel)) amb una sol·licitud d'una despesa dividida respon `REQUEST_NOT_FOUND`, com si no existís: les parts no es poden cancel·lar (US-31), i la pantalla no les mostra soles. (P105, decisió del PO)
- Per a qui rep la sol·licitud, no canvia res: la veu a «Sol·licituds rebudes» (US-16) i la paga o la rebutja com qualsevol altra (US-39 i US-40).

### 17.7 Estats

L'estat de la despesa es calcula en cada lectura a partir de la sol·licitud més recent de cada participant (US-31):

| `status` | Quan | Etiqueta |
|---|---|---|
| `pending` | Alguna part és `pending` | «Pendent» (groc) |
| `completed` | Totes les parts són `paid` | «Completada» (verd) |
| `closed` | Cap part és `pending`, i alguna és `rejected` o `expired` | «Tancada» (gris) |

Exemple de la US-31 (60,00 € entre Izan, Alicia, Martí i jo):

| Què passa | `paidCount` | `pendingAmount` | `status` |
|---|---|---|---|
| En dividir-la | 0 | 4500 | `pending` |
| Izan paga | 1 | 3000 | `pending` |
| Martí la rebutja | 1 | 1500 | `pending` |
| Alicia paga | 2 | 0 | `closed` |
| Torno a enviar a Martí | 2 | 1500 | `pending` |
| Martí paga | 3 | 0 | `completed` |

- `expired` es calcula com a [14.5](#145-caducitat); `status` no es desa mai.
- Un cop `completed`, no pot tornar enrere: una sol·licitud pagada no canvia més.

### 17.8 Errors

Els codis són a la taula de l'[apartat 5](#taula-de-codis). Els missatges són orientatius: el frontend decideix a partir del `code`.

| `code` | HTTP | Ruta | Quan |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | `POST /api/split-expenses` | Cos mal format, sense parts, més de 9 o amb un participant repetit |
| `RECIPIENT_NOT_FOUND` | 404 | `POST /api/split-expenses` | Algun participant no existeix o està pendent de verificar |
| `SELF_REQUEST` | 422 | `POST /api/split-expenses` | Algun participant és l'usuari de la sessió |
| `INVALID_AMOUNT` | 422 | `POST /api/split-expenses` | `total ≤ 0` |
| `AMOUNT_OVER_LIMIT` | 422 | `POST /api/split-expenses` | `total > 100000000` |
| `INVALID_CONCEPT` | 422 | `POST /api/split-expenses` | Concepte buit o de més de 140 caràcters |
| `INVALID_SHARE` | 422 | `POST /api/split-expenses` | Alguna part o `myShare` és `≤ 0` |
| `SHARES_DO_NOT_MATCH` | 422 | `POST /api/split-expenses` | Les parts no sumen el total |
| `SPLIT_NOT_FOUND` | 404 | `GET /api/split-expenses/{splitId}`, `resend` | No existeix o és d'un altre usuari |
| `PART_NOT_FOUND` | 404 | `resend` | L'usuari no és cap dels participants |
| `PART_NOT_RESENDABLE` | 422 | `resend` | La part no està rebutjada ni caducada |

Textos de les pantalles de US-30 i US-31, en vermell:

| `code` | Text |
|---|---|
| `INVALID_SHARE` | «Cada part ha de ser més gran que 0.» (nou) |
| `SHARES_DO_NOT_MATCH` | «La suma de les parts ha de ser igual al total.» (nou) |
| `SPLIT_NOT_FOUND` | «No hem trobat aquesta despesa dividida.» (nou). La pantalla mostra el missatge genèric amb «Reintentar» (US-31) |
| `PART_NOT_FOUND` | «Aquest usuari no forma part de la despesa.» (nou). La pantalla mostra el missatge genèric |
| `PART_NOT_RESENDABLE` | «Només es pot tornar a enviar una part rebutjada o caducada.» (nou). La pantalla torna a carregar el detall: la part ja no té «Tornar a enviar» |
| La resta | Els de [14.7](#147-errors), o «S'ha produït un error inesperat. Torna-ho a provar més tard.» / «No hi ha connexió amb el servidor. Torna-ho a provar.» |

La pantalla ja no deixa enviar una despesa amb parts a 0 o que no quadren («Enviar sol·licituds» desactivat, US-30); el servidor ho torna a comprovar.

### 17.9 Model intern

Aquest apartat és per al backend. El frontend no en depèn.

- **`SplitExpense`**: `id` (`split-01`, d'un comptador), `requester_id`, `concept`, `total`, `my_share`, `created_at`, `seq` (desempat de P4) i la llista ordenada dels participants amb la seva part. (P106)
- **`MoneyRequest`** ([14.8](#148-model-intern)) té un camp nou, `split_id`: `null` per a les sol·licituds normals, i l'id de la despesa per a les seves. «Tornar a enviar» crea una sol·licitud nova amb el mateix `split_id`; la més recent d'un participant és la de `seq` més gran.
- **Amb Firestore:** col·lecció `split_expenses`, un document per despesa, i el comptador `next_split_expense_number` al document `counters`. Crear la despesa, les sol·licituds i els avisos va dins d'una **transacció**; «Tornar a enviar», dins d'una altra. En memòria, el mateix codi amb el pany.
- `POST /api/dev/reset` les esborra: el seed no té cap despesa dividida.

---

## 18. Categories, anàlisi i pressupostos (US-33, US-34 i US-35)

La categoria de cada despesa, el canvi manual i el filtre per categoria (US-33), les despeses del mes per categoria (US-34) i els pressupostos mensuals per categoria, amb els seus avisos i els XP del mes complert (US-35). Tasca: T33.1 (issue #337). Les pantalles, els textos i els mockups són a les històries (`docs/us/US-33.md`, `docs/us/US-34.md` i `docs/us/US-35.md`).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T33.2 (backend) | [18.1](#181-categories) a [18.4](#184-filtre-category-a-get-apimovements) |
| T34.1 (backend) | [18.5](#185-get-apianalysis) |
| T35.1 (backend) | [18.6](#186-objecte-budget-i-get-apibudgets) a [18.9](#189-xp-del-mes-complert) |
| T33.3, T34.2 i T35.2 (frontend) | Les pantalles que fan servir aquestes rutes |

Totes les rutes d'aquest apartat són **rutes protegides** ([apartat 8.2](#82-sessió)). Cada usuari només veu i canvia les seves dades. Segueixen les convencions de l'[apartat 1](#1-convencions-generals).

Els exemples fan servir el seed de l'usuari 1 amb el rellotge a **T0 = `2026-11-03T10:00:00+01:00`**, com l'[apartat 10](#10-moviments-filtres-detall-i-informe-us-10-i-us-11). Amb aquesta data, novembre és el mes actual i té 3 despeses (`mov-28` a `mov-30`); octubre en té 17 i setembre, 3.

### 18.1 Categories

Llista tancada. L'API fa servir l'identificador i la pantalla mostra el nom. L'ordre de la taula és el de la història, i és el mateix a tot arreu: a la fila de filtres, a la llista per canviar la categoria i als pressupostos. **[PROPOSTA — pendent de validar]** (P107, P108)

| `category` | Nom a la pantalla | Als avisos ([18.8](#188-avisos-de-pressupost)) |
|---|---|---|
| `food` | Menjar | «de Menjar» |
| `transport` | Transport | «de Transport» |
| `shopping` | Compres | «de Compres» |
| `home` | Casa | «de Casa» |
| `leisure` | Oci | «d'Oci» |
| `other` | Altres | «d'Altres» |

**Quins moviments tenen categoria** (P108): les despeses del compte principal (`type: "expense"`), excepte les aportacions a guardioles (`icon: "savings"`, [9.4](#94-post-apipotspotidcontributions)) i els canvis de divises. Els ingressos, les aportacions i els canvis tenen `category: null` (US-33, criteri 1).

- Els enviaments ([13.4](#134-post-apitransfers)), els Bizum i el lloguer del seed són despeses i, per tant, tenen categoria.
- Un canvi de divises des del compte en euros ([12.8](#128-moviments-dun-canvi-i-efecte-sobre-altres-rutes)) no és una despesa (decisió del PO, 29/11): els diners passen a un subcompte propi, com en una aportació. No té categoria i no compta a l'anàlisi ([18.5](#185-get-apianalysis)) ni als pressupostos ([18.6](#186-objecte-budget-i-get-apibudgets)). El backend el reconeix pel `kind` intern `"exchange"` ([apartat 6](#6-model-intern-no-exposat-a-lapi)), mai pel concepte.
- Al detall del moviment, la fila «Categoria» només surt quan `category` no és `null`: s'amaga als ingressos i a les aportacions (decisió del PO, 29/11), i també als canvis, que no en tenen.

### 18.2 Camp nou `category` de `Movement`

L'objecte `Movement` de l'[apartat 3](#3-objecte-movement) guanya un camp. Com que l'objecte és el mateix a totes les respostes, el camp surt a la Home, al llistat, al detall i a totes les rutes que retornen un moviment (recàrrega, aportació, retirada, enviament…).

| Camp | Tipus | Notes |
|---|---|---|
| `category` | string \| `null` | Un valor de [18.1](#181-categories), o `null` si el moviment no en té. La clau sempre hi és. |

Els exemples de moviments dels apartats anteriors no porten la clau `category`, però a les respostes sempre hi és.

**Com es tria la categoria.** Es van mirant aquests passos, i el primer que dona una categoria s'atura. **[PROPOSTA — pendent de validar]** (P109)

1. **Triada a mà** ([18.3](#183-post-apimovementsmovementidcategory)). Si l'usuari n'ha triat una, és aquesta per sempre: la regla automàtica ja no la torna a canviar (US-33, criteri 5).
2. **Paraula clau del concepte** (P109). Cada paraula clau es compara amb les **paraules senceres** del concepte, sense distingir majúscules ni accents (decisió del PO, 29/11). Les paraules del concepte són els trossos de lletres i xifres que queden entre espais i signes: «Bitllet d'avió» té les paraules «bitllet», «d» i «avio». Les categories es miren en l'ordre de la taula, i guanya la primera que té alguna paraula clau al concepte.

   | `category` | Paraules clau (US-33, criteri 2) |
   |---|---|
   | `food` | restaurant, sopar, dinar, esmorzar, menú, cafeteria, cafè, fruiteria |
   | `transport` | taxi, tren, bitllet, abonament, bus, metro, gasolina |
   | `shopping` | supermercat, botiga, llibreria, roba |
   | `home` | lloguer, llum, aigua, gas, internet |
   | `leisure` | cinema, gimnàs, concert, entrades |

   - «Lloguer» té la icona `transfer`, però la paraula clau guanya: és `home` (US-33, casos especials).
   - Una paraula clau dins d'una paraula més llarga no compta: «Entrenament personal» no és `transport` per «tren», «Material ordinari» no és `food` per «dinar» i «Llumins» no és `home` per «llum». Sense cap altra paraula clau, mana la icona (pas 3).
   - Per la mateixa regla, els plurals i les paraules compostes que no són a la llista tampoc troben la paraula clau: «Restaurants del port», «Sopars de Nadal» i «Autobús» no troben «restaurant», «sopar» ni «bus», i també van per la icona.
   - «Gasolina» és `transport` per «gasolina», i «Factura del gas» és `home` per «gas».
   - `other` no té paraules clau.
3. **Icona del moviment** (US-33, criteri 3), si el concepte no té cap paraula clau: `food` → `food`, `transport` → `transport`, `shopping` → `shopping`, i la resta (`transfer` i `other`) → `other`.

- La categoria **no es desa en crear el moviment**: es calcula cada vegada que es llegeix. Només es desa la que es tria a mà (US-33, casos especials).
- La regla viu en un sol lloc, una funció pura amb tests propis ([18.12](#1812-model-intern)).

**Seed de l'usuari 1.** Les 23 despeses queden així, tal com diu la història; els 7 ingressos tenen `category: null`:

| `category` | Moviments |
|---|---|
| `food` | `mov-05` i `mov-22` (Menú del dia), `mov-08` i `mov-30` (Restaurant La Plaça), `mov-14` (Cafeteria), `mov-19` (Sopar amb amics) i `mov-27` (Fruiteria) |
| `transport` | `mov-04` (Abonament de transport), `mov-12` i `mov-26` (Bitllet de tren) i `mov-20` (Taxi) |
| `shopping` | `mov-02` (Botiga de roba), `mov-06`, `mov-13`, `mov-23` i `mov-28` (Supermercat) i `mov-15` (Llibreria) |
| `home` | `mov-10` (Lloguer) |
| `leisure` | `mov-21` (Gimnàs) i `mov-25` (Cinema) |
| `other` | `mov-11` (Farmàcia), `mov-18` (Transferència enviada) i `mov-29` (Bizum enviat) |

Exemple (`GET /api/movements/mov-10`):

```json
{
  "id": "mov-10",
  "amount": 65000,
  "concept": "Lloguer",
  "date": "2026-10-08T11:00:00+02:00",
  "type": "expense",
  "icon": "transfer",
  "counterparty": "Jordi Serra",
  "status": "completed",
  "reference": "EVT-000010",
  "category": "home"
}
```

### 18.3 `POST /api/movements/{movementId}/category`

Canvia la categoria d'una despesa (US-33, criteri 4). **[PROPOSTA — pendent de validar]** (P110)

**Cos de la petició:** `{ category }`

| Camp | Tipus | Descripció |
|---|---|---|
| `category` | string | Obligatori. Un valor de [18.1](#181-categories). |

**Resposta `200`:** l'objecte `Movement` sencer, ja amb la categoria nova.

**Ordre de les validacions.** S'aturen al primer error:

1. Format del cos: falta `category`, no és un string o no és un valor de la llista → `VALIDATION_ERROR`.
2. El moviment no existeix o és d'un altre usuari → `MOVEMENT_NOT_FOUND`. La resposta és la mateixa en tots dos casos, com a [10.3](#103-get-apimovementsmovementid).
3. El moviment no pot tenir categoria, perquè és un ingrés o una aportació a una guardiola ([18.1](#181-categories)) → `CATEGORY_NOT_ALLOWED`.

**Regles:**

- La categoria es desa com a triada a mà encara que sigui la mateixa que donaria la regla automàtica. No hi ha manera de tornar a l'automàtica: només se'n pot triar una altra.
- Es pot canviar la categoria d'una despesa de qualsevol mes. L'anàlisi i els pressupostos d'aquell mes es tornen a calcular amb la categoria nova (US-34, casos especials).
- Si la despesa és del mes actual, el canvi pot enviar un avís de pressupost ([18.8](#188-avisos-de-pressupost)).
- Si hi ha un error, no es desa res.

**Petició:**

```http
POST /api/movements/mov-29/category HTTP/1.1
Content-Type: application/json

{
  "category": "leisure"
}
```

**Resposta `200`:**

```json
{
  "id": "mov-29",
  "amount": 1000,
  "concept": "Bizum enviat",
  "date": "2026-11-01T18:42:00+01:00",
  "type": "expense",
  "icon": "transfer",
  "counterparty": "Núria Soler",
  "status": "completed",
  "reference": "EVT-000029",
  "category": "leisure"
}
```

### 18.4 Filtre `category` a `GET /api/movements`

Paràmetre de consulta nou (US-33, criteri 6), opcional i combinable amb els filtres de US-10 ([10.2](#102-filtres-de-get-apimovements)) i amb la paginació ([4.2](#42-get-apimovements)). **[PROPOSTA — pendent de validar]** (P111)

| Paràmetre | Tipus | Què fa |
|---|---|---|
| `category` | un valor de [18.1](#181-categories) | Només les despeses d'aquesta categoria. Si l'usuari n'ha triat una a mà, compta la triada. |

- Sense el paràmetre no es filtra per categoria («Totes»). Amb el paràmetre, els ingressos i les aportacions no surten mai, perquè no tenen categoria.
- Un valor que no és de la llista, també `category=` buit → `422 VALIDATION_ERROR`.
- Amb `type=income`, el resultat sempre és buit: `200` amb `{ "items": [], "nextOffset": null }`. El frontend mostra «No hi ha resultats» (US-33, criteri 7).
- Com els altres filtres, s'aplica abans de paginar, i l'ordre no canvia.
- `GET /api/home` continua sense filtres.

**Petició** (les despeses de Menjar d'octubre, la que fa servir «Anàlisi» en tocar una categoria, US-34 criteri 5):

```http
GET /api/movements?category=food&dateFrom=2026-10-01&dateTo=2026-10-31 HTTP/1.1
```

Retorna `mov-27`, `mov-22`, `mov-19`, `mov-14` i `mov-08`, amb `nextOffset: null`.

### 18.5 `GET /api/analysis`

Les despeses d'un mes per categoria i la variació respecte al mes anterior (US-34). **[PROPOSTA — pendent de validar]** (P112, P113, P114)

**Paràmetre de consulta:** `month`, opcional, string `YYYY-MM`. Per defecte és el mes actual a Madrid. Es pot demanar el mes actual i els 5 anteriors (US-34, assumptes). Un format no vàlid, un mes futur o un mes més antic → `422 VALIDATION_ERROR`, sense codi propi (P114).

**Resposta `200`:** `{ month, previousMonth, isCurrentMonth, isOldestMonth, total, changePercent, categories }`

| Camp | Tipus | Descripció |
|---|---|---|
| `month` | string `YYYY-MM` | El mes demanat. |
| `previousMonth` | string `YYYY-MM` | El mes anterior, amb el qual es compara («respecte a octubre»). |
| `isCurrentMonth` | boolean | `true` al mes actual. Llavors «›» queda desactivat (US-34, criteri 2). |
| `isOldestMonth` | boolean | `true` al cinquè mes anterior. Llavors «‹» queda desactivat. |
| `total` | integer | Cèntims gastats aquell mes: la suma de les despeses amb categoria. `0` si no n'hi ha cap. |
| `changePercent` | integer \| `null` | Variació del total respecte a `previousMonth`, en % enter amb signe: positiva si s'ha gastat més, negativa si menys i `0` si igual. `null` si el mes anterior no té despeses («Sense despeses a octubre», US-34 criteri 7). |
| `categories` | array | Una entrada per categoria amb despesa aquell mes, de la que més a la que menys. Buida si el mes no té despeses. |

Cada entrada de `categories`:

| Camp | Tipus | Descripció |
|---|---|---|
| `category` | string | Un valor de [18.1](#181-categories). |
| `amount` | integer | Cèntims gastats aquell mes en aquesta categoria. Sempre `> 0`. |
| `percentOfTotal` | integer | `amount` respecte a `total`, en % enter. |
| `changePercent` | integer \| `null` | Variació de la categoria respecte a `previousMonth`, calculada com la del total. `null` si la categoria no va tenir cap despesa el mes anterior. Llavors la pantalla no mostra la variació de la categoria, només el percentatge del total (decisió del PO, 29/11). |

**Regles:**

- **Què compta:** les despeses amb categoria ([18.1](#181-categories)), sense les aportacions ni els canvis de divises, amb la `date` dins del mes, de l'1 a les 00:00 a l'últim dia a les 23:59:59, hora de Madrid (US-34, casos especials). Els moviments pendents també compten, igual que al saldo (P36). Una despesa amb la categoria triada a mà compta a la categoria nova.
- **Arrodoniment a l'enter, mig cap amunt**, com a la US-20, només amb enters (P113):
  - `percentOfTotal = (200 × amount + total) // (2 × total)`.
  - `changePercent = signe(actual − anterior) × ((200 × |actual − anterior| + anterior) // (2 × anterior))`. La fórmula fa servir el valor absolut, perquè una baixada s'arrodoneixi igual que una pujada: −2,5 % dona «−3 %», com +2,5 % dona «+3 %».
  - Els `percentOfTotal` arrodonits poden no sumar exactament 100.
- **Ordre de `categories`:** d'`amount` més gran a més petit. Si dues categories han gastat el mateix, van en l'ordre de [18.1](#181-categories).
- **Mes sense despeses:** `total: 0` i `categories: []`. La pantalla mostra «Aquest mes encara no tens despeses.» (US-34, criteri 6). El `changePercent` es calcula igual (`-100` si el mes anterior sí que en té), però aquesta pantalla no el mostra.
- **Exemple de la història:** novembre 612,40 € i octubre 567,00 € → `changePercent: 8`; Menjar 238,10 € de 612,40 € → `percentOfTotal: 39`.

**Petició** (a T0):

```http
GET /api/analysis HTTP/1.1
```

**Resposta `200`:**

```json
{
  "month": "2026-11",
  "previousMonth": "2026-10",
  "isCurrentMonth": true,
  "isOldestMonth": false,
  "total": 7940,
  "changePercent": -93,
  "categories": [
    { "category": "shopping", "amount": 4590, "percentOfTotal": 58, "changePercent": -75 },
    { "category": "food", "amount": 2350, "percentOfTotal": 30, "changePercent": -76 },
    { "category": "other", "amount": 1000, "percentOfTotal": 13, "changePercent": -75 }
  ]
}
```

La resta de mesos a T0:

| `month` | `total` | `changePercent` | `categories` (`category` `amount` · `percentOfTotal` · `changePercent`) | Fletxes |
|---|---|---|---|---|
| `2026-10` | `106470` | `1307` | `home` 65000 · 61 · `null`; `shopping` 18435 · 17 · 361; `food` 9830 · 9 · 628; `leisure` 4940 · 5 · `null`; `transport` 4290 · 4 · 93; `other` 3975 · 4 · `null` | Les dues actives |
| `2026-09` | `7569` | `null` (agost sense despeses) | `shopping` 3999 · 53 · `null`; `transport` 2220 · 29 · `null`; `food` 1350 · 18 · `null` | Les dues actives |
| `2026-06` | `0` | `null` | `[]` | `isOldestMonth: true` |

### 18.6 Objecte `Budget` i `GET /api/budgets`

Els pressupostos d'un mes (US-35). **[PROPOSTA — pendent de validar]** (P115, P116, P117)

Un pressupost és un import mensual per a una categoria. Val per a tots els mesos, a partir del mes en què es posa, fins que es canvia o es treu (US-35, assumptes). (P116)

- **Canviar-lo a mig mes** el canvia per a **tot el mes actual**: els percentatges es tornen a calcular amb l'import nou (US-35, casos especials). Els mesos anteriors conserven el seu.
- **Treure'l** el treu del mes actual i dels següents. Els mesos anteriors el conserven.
- Els mesos anteriors només es poden mirar (US-35, criteri 8).

**Paràmetre de consulta:** `month`, opcional, com a [18.5](#185-get-apianalysis): el mes actual (per defecte) o un dels 5 anteriors. Fora d'aquest rang, o mal format → `422 VALIDATION_ERROR` (P114).

**Resposta `200`:** `{ month, editable, items }`

| Camp | Tipus | Descripció |
|---|---|---|
| `month` | string `YYYY-MM` | El mes demanat. |
| `editable` | boolean | `true` només al mes actual. Amb `false`, la pantalla no mostra «Afegir ›» ni obre el diàleg (US-35, criteri 8). |
| `items` | `Budget[]` | Les 6 categories, sempre en l'ordre de [18.1](#181-categories), tant si tenen pressupost com si no. També «Altres», encara que el mockup no la tingui (decisió del PO, 29/11). |

Objecte `Budget`:

| Camp | Tipus | Descripció |
|---|---|---|
| `category` | string | Un valor de [18.1](#181-categories). |
| `amount` | integer \| `null` | El pressupost vigent aquell mes, en cèntims. `null` si la categoria no en té («Afegir ›»). |
| `spent` | integer | Cèntims gastats aquell mes en la categoria, calculats com a [18.5](#185-get-apianalysis). `0` si no s'hi ha gastat res. |
| `percent` | integer \| `null` | `spent` respecte a `amount`, en % enter **truncat** (P117). Pot passar de 100. `null` sense pressupost. |
| `level` | `"normal"` \| `"warning"` \| `"exceeded"` \| `null` | El color de la barra. `null` sense pressupost. |

**`level`** (US-35, criteri 2) es calcula amb els imports exactes, sense arrodonir (P117):

| `level` | Quan | Barra |
|---|---|---|
| `normal` | `spent` < 80 % d'`amount` | Lila |
| `warning` | 80 % d'`amount` ≤ `spent` ≤ `amount` | Taronja |
| `exceeded` | `spent` > `amount` | Vermella i plena, amb «Has superat el pressupost en <`spent` − `amount`>» |

- `percent` es trunca perquè el número i el color coincideixin sempre: amb el 79,6 %, la barra encara és lila i diu «79 %».
- Exactament el 100 % (`spent` igual a `amount`) és `warning`, perquè encara no s'ha superat.
- **Exemple de la història:** 238,10 € de 280,00 € → `percent: 85` i `level: "warning"`, i la pantalla diu «85 % · et queden 41,90 €» (`amount` − `spent`).

**Petició** (a T0, després de posar 30,00 € a Menjar, 50,00 € a Compres i 9,00 € a Altres):

```http
GET /api/budgets HTTP/1.1
```

**Resposta `200`:**

```json
{
  "month": "2026-11",
  "editable": true,
  "items": [
    { "category": "food", "amount": 3000, "spent": 2350, "percent": 78, "level": "normal" },
    { "category": "transport", "amount": null, "spent": 0, "percent": null, "level": null },
    { "category": "shopping", "amount": 5000, "spent": 4590, "percent": 91, "level": "warning" },
    { "category": "home", "amount": null, "spent": 0, "percent": null, "level": null },
    { "category": "leisure", "amount": null, "spent": 0, "percent": null, "level": null },
    { "category": "other", "amount": 900, "spent": 1000, "percent": 111, "level": "exceeded" }
  ]
}
```

### 18.7 `POST /api/budgets/{category}` i `POST /api/budgets/{category}/delete`

Posar, canviar i treure el pressupost d'una categoria per al **mes actual** (US-35, criteris 3 a 5). **[PROPOSTA — pendent de validar]** (P115)

**`POST /api/budgets/{category}`** posa o canvia el pressupost.

**Cos de la petició:** `{ amount }`

| Camp | Tipus | Descripció |
|---|---|---|
| `amount` | integer | Obligatori. Import mensual en cèntims. Enter JSON estricte, com a P5. |

**Resposta `200`:** el `Budget` d'aquesta categoria al mes actual, ja amb l'import nou.

**Ordre de les validacions.** S'aturen al primer error:

1. Format: `category` no és un valor de [18.1](#181-categories), o falta `amount` o no és un enter → `VALIDATION_ERROR`.
2. `amount ≤ 0` → `INVALID_AMOUNT` («L'import ha de ser més gran que 0.», US-35 criteri 4).

- No hi ha import màxim, perquè la història no en posa cap.
- Si la categoria ja tenia pressupost, el nou el substitueix per a tot el mes actual.
- Posar o canviar un pressupost no envia cap avís ([18.8](#188-avisos-de-pressupost)): els avisos surten amb les despeses.
- Si hi ha un error, el pressupost queda com estava (US-35, criteri 9).

**Petició:**

```http
POST /api/budgets/food HTTP/1.1
Content-Type: application/json

{
  "amount": 3000
}
```

**Resposta `200`:**

```json
{ "category": "food", "amount": 3000, "spent": 2350, "percent": 78, "level": "normal" }
```

**`POST /api/budgets/{category}/delete`** treu el pressupost. Sense cos.

**Resposta `200`:** `{ "status": "ok" }`

- Si `category` no és un valor de [18.1](#181-categories) → `VALIDATION_ERROR`.
- Si la categoria no tenia pressupost, també respon `200`: el resultat és el mateix, la categoria queda sense pressupost.

### 18.8 Avisos de pressupost

US-35, criteri 6. Com la resta d'avisos, van a la bústia simulada ([8.12](#812-get-apidevoutbox)); dins de l'app no hi ha cap llista d'avisos. **[PROPOSTA — pendent de validar]** (P118)

| `type` | `text` (exemples de la història) |
|---|---|
| `budget_warning` | «Has gastat el 80 % del pressupost de Menjar: 224,00 € de 280,00 €.» |
| `budget_exceeded` | «Has superat el pressupost d'Oci: 96,30 € de 80,00 €.» |

- El primer import és el gastat aquell mes, ja amb la despesa que ha fet saltar l'avís; el segon és el pressupost. Els imports porten el format de la pantalla (`1.000,00 €`), i la categoria va amb «de» o «d'» segons la taula de [18.1](#181-categories).
- `to` i `channel` com a [13.7](#137-avisos-a-la-bústia-simulada). `date` és el moment de l'operació que l'envia: la despesa nova o el canvi de categoria. Sense `code` ni `link`.

**Quan s'envien.** Es mira després de cada operació que afegeix una despesa del mes actual a una categoria amb pressupost:

- una despesa nova del compte principal amb categoria, com un enviament ([13.4](#134-post-apitransfers)) o el pagament d'una sol·licitud;
- un canvi de categoria a mà ([18.3](#183-post-apimovementsmovementidcategory)) d'una despesa del mes actual, per a la categoria nova.

Després de l'operació:

1. Si la categoria és `exceeded` i aquell mes encara no s'havia enviat el `budget_exceeded`, s'envia el `budget_exceeded`. El `budget_warning` també es dona per enviat: si una sola despesa passa del 80 % i del 100 % de cop, només surt l'avís de superat.
2. Si no, si la categoria és `warning` i aquell mes encara no s'havia enviat el `budget_warning`, s'envia el `budget_warning`.

**Regles:**

- Cada avís surt com a màxim una vegada per categoria i mes (US-35), encara que aquell mes es canviï, es tregui o es torni a posar el pressupost.
- Posar, canviar o treure un pressupost no envia cap avís. Si després de canviar-lo la categoria ja passa del 80 %, l'avís surt amb la propera despesa d'aquella categoria.
- L'avís es desa a la mateixa operació que la despesa, com els avisos d'enviament ([13.7](#137-avisos-a-la-bústia-simulada)): si la despesa falla, no queda cap avís, i dues despeses alhora no envien el mateix avís dues vegades.
- Les despeses dels mesos anteriors no envien avisos, tampoc quan se'n canvia la categoria.

**Exemple amb el seed** (a T0, amb 30,00 € de pressupost a Menjar, que ja té 23,50 € gastats): un enviament de 1,00 € amb el concepte «Sopar» porta Menjar a 24,50 € (81 %) i deixa a la bústia «Has gastat el 80 % del pressupost de Menjar: 24,50 € de 30,00 €.».

### 18.9 XP del mes complert

US-35, criteri 7. **[PROPOSTA — pendent de validar]** (P119)

- Un **mes complert** és un mes ja acabat, anterior al mes actual a Madrid, en què l'usuari tenia almenys un pressupost i cap categoria era `exceeded`. Es mira amb els pressupostos vigents aquell mes ([18.6](#186-objecte-budget-i-get-apibudgets)).
- La primera petició a una ruta protegida després que el mes s'acabi (la «propera vegada que obro l'app») dona **+50 XP** per cada mes complert que encara no n'hagi donat, amb el motiu «Pressupostos complerts a <mes>», p. ex. «Pressupostos complerts a novembre». El mes va en minúscula: gener, febrer, març, abril, maig, juny, juliol, agost, setembre, octubre, novembre i desembre.
- Es mira abans de respondre la petició, perquè la resposta ja porti els XP nous.
- Cada mes dona XP una sola vegada, encara que tingués diversos pressupostos. Un mes sense cap pressupost, o amb algun de superat, no en dona (US-35, casos especials).
- Si l'usuari no obre l'app durant tot un mes, la petició següent mira tots els mesos acabats que encara no s'havien mirat.
- El valor (+50) és al mateix fitxer de configuració que els XP de la US-23 (US-35, assumptes).
- Com es desen els XP i com surten a l'historial (US-24) ho defineix el contracte dels XP (T23.1, issue #303).
- **L'avís surt a dalt, no a la bústia** (decisió del PO, 29/11; US-35, criteri 7, i la franja lila del mockup US-35-superat). És l'avís lila de la US-23, «+50 XP · Pressupostos complerts a novembre», un per cada mes complert, i després la celebració si els XP fan pujar de nivell.
  - Com que no surt d'una acció, el porta el `pendingXp` del `GET /api/home` següent, una sola vegada (apartat 20.8 del contracte dels XP, T23.1). Si la primera petició del mes és la mateixa `GET /api/home`, els XP i l'avís arriben a la mateixa resposta.
  - En donar els XP, l'entrada queda pendent d'avisar (`notified` a `False`, apartat 20.13 del contracte dels XP).
  - La bústia només té els avisos del 80 % i del 100 % ([18.8](#188-avisos-de-pressupost)): aquests XP no hi envien cap missatge.

### 18.10 Errors

Els codis són a la taula de l'[apartat 5](#taula-de-codis). Els missatges són orientatius: el frontend decideix a partir del `code`.

| `code` | HTTP | Ruta | Quan |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | `GET /api/movements` | `category` no és un valor de la llista ([18.4](#184-filtre-category-a-get-apimovements)) |
| `VALIDATION_ERROR` | 422 | `POST /api/movements/{movementId}/category` | Falta `category`, no és un string o no és de la llista |
| `MOVEMENT_NOT_FOUND` | 404 | `POST /api/movements/{movementId}/category` | El moviment no existeix o és d'un altre usuari |
| `CATEGORY_NOT_ALLOWED` | 422 | `POST /api/movements/{movementId}/category` | El moviment és un ingrés o una aportació a una guardiola |
| `VALIDATION_ERROR` | 422 | `GET /api/analysis`, `GET /api/budgets` | `month` mal format, futur o més antic que el cinquè mes anterior |
| `VALIDATION_ERROR` | 422 | `POST /api/budgets/{category}`, `POST /api/budgets/{category}/delete` | `category` no és de la llista, o falta `amount` o no és un enter |
| `INVALID_AMOUNT` | 422 | `POST /api/budgets/{category}` | `amount ≤ 0` |

`CATEGORY_NOT_ALLOWED`:

```json
{
  "code": "CATEGORY_NOT_ALLOWED",
  "message": "Aquest moviment no té categoria."
}
```

Textos de les pantalles (US-33 criteri 8, US-34 criteri 8 i US-35 criteris 4 i 9):

| Cas | Text |
|---|---|
| `INVALID_AMOUNT` al diàleg del pressupost | «L'import ha de ser més gran que 0.» (ja existeix) |
| Sense connexió | «No hi ha connexió amb el servidor. Torna-ho a provar.» (ja existeix) |
| Qualsevol altre error, també `CATEGORY_NOT_ALLOWED`, `MOVEMENT_NOT_FOUND` i `VALIDATION_ERROR` | «S'ha produït un error inesperat. Torna-ho a provar més tard.» (ja existeix). Les pantalles no deixen arribar a aquests tres codis. |

En desar la categoria, l'error surt a la pantalla i la categoria continua sent la d'abans. Al diàleg del pressupost, l'error surt sota el botó i el pressupost queda com estava.

### 18.11 Fora de l'abast

- Categories pròpies o paraules clau que l'usuari pugui canviar: la llista és fixa.
- Tornar una categoria triada a mà a l'automàtica.
- Categories als historials de les guardioles i dels subcomptes en divisa: només en tenen els moviments del compte principal.
- Canviar els pressupostos dels mesos anteriors (només es miren) o posar-ne per a mesos futurs.
- L'anàlisi dels ingressos, o de més de 6 mesos.
- Avisos dins de l'app: van a la bústia simulada.

### 18.12 Model intern

Aquest apartat és per al backend. El frontend no en depèn.

- **Categoria:** `Movement` guanya el camp intern `manual_category` (`None` o un valor de [18.1](#181-categories)), que és l'únic que es desa. La `category` de l'API és la propietat `Movement.category`: `None` si el moviment no en pot tenir (`Movement.has_category`), si no la triada a mà i, si no n'hi ha, la de la funció pura `automatic_category(concept, icon)`. La llista de categories, les paraules clau i aquesta funció són a `models/category.py`, amb tests propis. La fan servir el llistat, el detall, l'anàlisi i els pressupostos, i cap d'aquests no la copia.
- **Canvis de divises** (P108): el servei dels canvis posa el `kind` intern `"exchange"` ([apartat 6](#6-model-intern-no-exposat-a-lapi)) al moviment del compte en euros, i `Movement.has_category` és fals amb aquest `kind`. Els canvis desats a Firestore abans d'aquest canvi porten `"other"` i continuen tenint categoria: no es migren.
- **Mesos i percentatges:** funcions pures per a l'inici i el final d'un mes a Madrid, el mes anterior i els arrodoniments de [18.5](#185-get-apianalysis). Les fan servir l'anàlisi (T34.1) i els pressupostos (T35.1).
  - Els mesos són a `services/months.py`: el mes d'una data, el mes anterior, els dies d'un mes i si un mes es pot demanar (P114).
  - Els arrodoniments de [18.5](#185-get-apianalysis) són a `services/analysis_service.py`, perquè només els fa servir l'anàlisi: el `percent` del pressupost es trunca (P117).
  - El format `YYYY-MM` del paràmetre `month` el comprova el tipus `Month` de `routers/schemas.py`, el mateix per a [18.5](#185-get-apianalysis) i [18.6](#186-objecte-budget-i-get-apibudgets).
- **Pressupostos:** per usuari i categoria, els imports per mes, p. ex. `{"2026-11": 3000, "2026-12": null}` (`null` vol dir que s'ha tret). L'import d'un mes és el de l'entrada més recent d'aquell mes o d'abans. Posar, canviar o treure escriu l'entrada del mes actual.
  - El percentatge, el color de la barra i l'import de cada mes són funcions pures de `models/budget.py`. Les rutes i els avisos són a `services/budget_service.py`.
  - Qui afegeix una despesa (l'enviament i el canvi de categoria) crida `notice_for_expense` abans d'escriure res i `deliver_notice` al final, dins de la mateixa operació. Així, amb Firestore, totes les lectures de la transacció van abans de les escriptures.
- **Avisos enviats:** per usuari, mes i categoria, si ja s'han enviat el `budget_warning` i el `budget_exceeded`.
- **XP del mes complert:** per usuari, els mesos ja mirats, perquè cap no doni XP dues vegades. La comprovació va a la dependència que resol l'usuari de les rutes protegides, perquè passi a qualsevol ruta.
  - Ho fa `give_budget_month_xp` de `services/budget_service.py`, que crida `current_user_id` després de les aportacions automàtiques.
  - Mira els mesos acabats des del primer pressupost que encara no s'han mirat. Es marquen tots, donin XP o no.
  - El valor (+50) i el concepte són a `xp_service.plan_budget_months`, l'únic lloc de les regles d'XP. Els noms dels mesos són a `services/months.py`.
- **Amb Firestore:** el camp `manual_category` va al document del moviment, i hi ha tres col·leccions noves: `budgets` (un document per usuari i categoria), `budget_notices` (un per usuari, mes i categoria) i `budget_xp_months` (un per usuari i mes). Canviar la categoria, i la despesa amb el seu avís, van dins d'una transacció; en memòria, amb el pany.
- **Seed** **[PROPOSTA — pendent de validar]** (P120): cap categoria triada a mà, cap pressupost i cap avís. `POST /api/dev/reset` ho esborra tot, i `app.data.firestore_seed` també ha d'esborrar les col·leccions noves (`COLLECTIONS`).
- `Movement.kind` no canvia.

---

## 19. Aportació automàtica (US-21 i US-41)

Programar una aportació automàtica a una guardiola, i pausar-la, reprendre-la, editar-la i eliminar-la. Tasca: T21.1 (issue #296). Les pantalles, els textos i els mockups són a les històries (`docs/us/US-21.md` i `docs/us/US-41.md`); les proves d'acceptació, a [`docs/proves-estalvi.md`](proves-estalvi.md#us-21--programar-una-aportació-automàtica).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T21.2 (backend) | [19.1](#191-objecte-autocontribution) a [19.3](#193-post-apipotspotidauto-contribution), [19.6](#196-quan-es-fan-les-aportacions) a [19.8](#198-avisos-a-la-bústia-simulada) i el model de [19.11](#1911-model-intern) |
| T41.1 (backend) | [19.4](#194-pausar-i-reprendre) i [19.5](#195-editar-i-eliminar) |
| T21.3 (frontend) | La targeta «Aportació automàtica» del detall de la guardiola i el formulari «Programar», que criden [19.2](#192-get-apipotspotidauto-contribution) i [19.3](#193-post-apipotspotidauto-contribution) |
| T41.2 (frontend) | Els botons «Pausar», «Reprendre», «Editar» i «Eliminar» i el diàleg de confirmació, que criden [19.4](#194-pausar-i-reprendre) i [19.5](#195-editar-i-eliminar) |

Tot és com a l'[apartat 9](#9-guardioles-us-17-i-us-18): rutes protegides ([8.2](#82-sessió)), cada usuari només veu i modifica les aportacions de les seves guardioles, imports en cèntims enters, dates ISO 8601 amb el desplaçament de Madrid i claus en camelCase. Els exemples fan servir l'usuari 1 del seed (compte principal amb `379521` i les tres guardioles de [9.8](#98-model-intern-de-lestalvi)) i el moment `2026-11-25T10:00:00+01:00`, un dimecres.

Les rutes que canvien alguna cosa són `POST`, i no `PUT` ni `DELETE`, perquè el CORS i l'`apiClient` només admeten `GET` i `POST`, com a [12.5](#125-post-apisubaccountssubaccountiddelete).

### 19.1 Objecte `AutoContribution`

L'aportació automàtica d'una guardiola. Cada guardiola en té com a màxim una (US-21, criteri 3), així que no té identificador propi: es troba amb el `potId`. **[PROPOSTA — pendent de validar]** (P121, P122)

| Camp | Tipus | Notes |
|---|---|---|
| `potId` | string | La guardiola, amb l'`id` de [9.1](#91-objecte-pot). |
| `amount` | integer | Import de cada aportació, en cèntims, `> 0`. |
| `frequency` | `"weekly"` \| `"monthly"` | «Cada setmana» o «Cada mes». |
| `day` | integer | Amb `weekly`, el dia de la setmana: de `1` (dilluns) a `7` (diumenge), com a ISO 8601. Amb `monthly`, el dia del mes: de `1` a `28`. |
| `status` | `"active"` \| `"paused"` | L'etiqueta «Activa» o «Pausada». |
| `pausedReason` | `"user"` \| `"goal_achieved"` \| `null` | Per què està pausada: `"user"` si s'ha tocat «Pausar» (US-41) i `"goal_achieved"` si la guardiola ha arribat a l'objectiu (US-21, criteri 8). La targeta mostra aquest segon cas amb «Objectiu assolit» sota «Pausada». Val `null` si és `active`. |
| `nextDate` | string \| `null` | Quan es farà la propera aportació: les 00:00 de Madrid del dia programat, en ISO 8601 amb el desplaçament. La targeta en mostra el dia («propera: 1 de des.»). Val `null` si és `paused`. |

- El frontend no calcula mai la `nextDate` ni l'estat: pinta el que rep.
- Una aportació pausada no té propera aportació. Per això la targeta pausada només diu «El dia 1» (mockup `US-41-pausada`).

Exemple, programada el 25/11 cada mes el dia 1:

```json
{
  "potId": "pot-01",
  "amount": 2500,
  "frequency": "monthly",
  "day": 1,
  "status": "active",
  "pausedReason": null,
  "nextDate": "2026-12-01T00:00:00+01:00"
}
```

La targeta ho mostra com a «25,00 € cada mes», «El dia 1 · propera: 1 de des.» i «Activa» (mockup `US-21-programada`).

### 19.2 `GET /api/pots/{potId}/auto-contribution`

L'aportació automàtica d'una guardiola, per pintar la targeta del detall (US-21, criteri 1). **[PROPOSTA — pendent de validar]** (P123)

**Resposta `200`:** `{ autoContribution }`

| Camp | Tipus | Descripció |
|---|---|---|
| `autoContribution` | `AutoContribution` \| `null` | Val `null` si la guardiola no en té cap: la targeta mostra «Encara no n'has programat cap.». |

- La guardiola no existeix o és d'un altre usuari → `POT_NOT_FOUND`, com a [9.4](#94-post-apipotspotidcontributions).
- Abans de respondre es fan les aportacions pendents ([19.6](#196-quan-es-fan-les-aportacions)), així que la resposta ja té la `nextDate` i l'estat del moment.

### 19.3 `POST /api/pots/{potId}/auto-contribution`

Programa l'aportació automàtica d'una guardiola (US-21). **[PROPOSTA — pendent de validar]** (P123, P124)

**Cos de la petició:** `{ amount, frequency, day }`

| Camp | Tipus | Descripció |
|---|---|---|
| `amount` | integer | Obligatori. Import en cèntims. Enter JSON estricte, com a P5. |
| `frequency` | string | Obligatori. `"weekly"` o `"monthly"`. |
| `day` | integer | Obligatori. Enter JSON estricte, dins del rang de la freqüència ([19.1](#191-objecte-autocontribution)). |

**Resposta `201`:** l'`AutoContribution` creada, amb `status: "active"` i la primera `nextDate`.

Amb aquesta resposta, la pantalla mostra «Aportació automàtica programada.» i torna al detall.

**Ordre de les validacions.** S'aturen al primer error:

1. Format del cos → `VALIDATION_ERROR`:
   - falta algun camp, o `amount` o `day` no són enters JSON estrictes;
   - `frequency` no és `"weekly"` ni `"monthly"`;
   - `day` és fora del rang de la freqüència: de 1 a 7 amb `weekly` i de 1 a 28 amb `monthly`. La pantalla no ho deixa triar: els dies 29, 30 i 31 no hi són.
2. La guardiola no existeix o és d'un altre usuari → `POT_NOT_FOUND`, amb el mateix cos en tots dos casos.
3. `amount ≤ 0` → `INVALID_AMOUNT`: «L'import ha de ser més gran que 0.» (US-21, criteri 2).
4. La guardiola ja en té una → `AUTO_CONTRIBUTION_EXISTS` (`409`, codi nou).

**Regles:**

- **En programar no es comprova el saldo** (US-21, criteri 3): es comprova en fer cada aportació ([19.6](#196-quan-es-fan-les-aportacions)). Tampoc hi ha cap import màxim (decisió del PO, 29/11).
- **Primer dia** (US-21, criteri 4). La primera `nextDate` és el primer dia programat **a partir de demà**, comptant els dies a Madrid. Avui no es fa mai, encara que avui sigui el dia programat.

  | Avui (Madrid) | Programo | Primera `nextDate` |
  |---|---|---|
  | Dimecres 25/11 | Cada mes, el dia 25 | `2026-12-25T00:00:00+01:00` |
  | Dimecres 25/11 | Cada mes, el dia 26 | `2026-11-26T00:00:00+01:00` (demà) |
  | Dimecres 25/11 | Cada mes, el dia 1 | `2026-12-01T00:00:00+01:00` |
  | Dimecres 25/11 | Cada setmana, el dimecres (`3`) | `2026-12-02T00:00:00+01:00` |
  | Dimecres 25/11 | Cada setmana, el dijous (`4`) | `2026-11-26T00:00:00+01:00` (demà) |

- Programar no fa cap aportació ni canvia cap saldo.
- Si hi ha un error, no es desa res.

**Petició:**

```http
POST /api/pots/pot-01/auto-contribution HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{
  "amount": 2500,
  "frequency": "monthly",
  "day": 1
}
```

**Resposta `201`:** l'exemple de [19.1](#191-objecte-autocontribution).

### 19.4 Pausar i reprendre

`POST /api/pots/{potId}/auto-contribution/pause` i `POST /api/pots/{potId}/auto-contribution/resume` (US-41, criteris 2 i 3). **[PROPOSTA — pendent de validar]** (P125)

- **Cos de la petició:** cap.
- **Resposta `200`:** l'`AutoContribution` amb l'estat nou.

**Ordre de les validacions**, a totes dues rutes:

1. La guardiola no existeix o és d'un altre usuari → `POT_NOT_FOUND`.
2. La guardiola no té cap aportació automàtica → `AUTO_CONTRIBUTION_NOT_FOUND` (`404`, codi nou).

**Pausar:**

- Deixa `status: "paused"`, `pausedReason: "user"` i `nextDate: null`. La targeta mostra «Pausada» i el botó «Reprendre».
- Abans de pausar es fan les aportacions que ja tocaven ([19.6](#196-quan-es-fan-les-aportacions)): pausar no desfà ni salta l'aportació d'un dia que ja ha passat.
- Pausar una aportació que ja està pausada no canvia res, tampoc si està pausada per objectiu, i respon `200` amb l'objecte tal com és.

**Reprendre:**

- Deixa `status: "active"`, `pausedReason: null` i una `nextDate` nova, calculada amb la regla del primer dia de [19.3](#193-post-apipotspotidauto-contribution): el primer dia programat a partir de demà.
- **Els dies en pausa no es recuperen mai** (US-41, criteri 2): en reprendre no es fa cap aportació dels dies que han passat mentre estava pausada.
- També es pot reprendre una aportació pausada per objectiu assolit (US-41, criteri 3). Si la guardiola continua a l'objectiu o per sobre, les aportacions es continuen fent, i no es torna a pausar fins que una aportació la torni a fer arribar a l'objectiu des de sota ([19.6](#196-quan-es-fan-les-aportacions)).
- Reprendre una aportació que ja és activa no canvia res, ni tan sols la `nextDate`, i respon `200`.

Exemple, cada mes el dia 1: pausada el 25/11 i represa el dijous 3/12. L'aportació de l'1/12 no es fa mai, i la `nextDate` passa a ser `2027-01-01T00:00:00+01:00`.

### 19.5 Editar i eliminar

**`POST /api/pots/{potId}/auto-contribution/edit`** (US-41, criteri 4). **[PROPOSTA — pendent de validar]** (P126)

- **Cos de la petició:** `{ amount, frequency, day }`, igual que a [19.3](#193-post-apipotspotidauto-contribution).
- **Resposta `200`:** l'`AutoContribution` amb les dades noves. La pantalla mostra «Aportació automàtica actualitzada.».
- **Ordre de les validacions:** els passos 1 a 3 de [19.3](#193-post-apipotspotidauto-contribution), i després `AUTO_CONTRIBUTION_NOT_FOUND` si la guardiola no en té cap.
- Si està activa, la `nextDate` es torna a calcular amb la regla del primer dia, encara que només canviï l'import. Editar no fa cap aportació.
- Si està pausada, continua pausada, amb el mateix `pausedReason` i `nextDate: null`: editar no la reprèn.

**`POST /api/pots/{potId}/auto-contribution/delete`** (US-41, criteri 5).

- **Cos de la petició:** cap.
- **Resposta `200`:** `{ status }`, amb `status` sempre `"ok"`, com a [12.5](#125-post-apisubaccountssubaccountiddelete). La targeta torna a «Encara no n'has programat cap.».
- **Ordre de les validacions:** `POT_NOT_FOUND` i després `AUTO_CONTRIBUTION_NOT_FOUND`, com a [19.4](#194-pausar-i-reprendre).
- **Les aportacions ja fetes no es toquen** (US-41): es queden els moviments del compte, les entrades de l'historial de la guardiola i els saldos.
- Després d'eliminar-la, se'n pot tornar a programar una de nova per a la mateixa guardiola ([19.3](#193-post-apipotspotidauto-contribution)).

### 19.6 Quan es fan les aportacions

No hi ha cap tasca de fons (US-21, decisió E del 24/11). Les aportacions que ja toquen es fan **a la petició següent de l'usuari**: abans de respondre **qualsevol ruta protegida** ([8.2](#82-sessió)), el backend fa les aportacions pendents de totes les guardioles de l'usuari de la sessió, i després respon la ruta amb les dades al dia. Així, «la propera vegada que obro l'app» (US-21, criteri 5), `GET /api/home` ja porta el saldo nou. **[PROPOSTA — pendent de validar]** (P127, P128)

Una aportació automàtica està **pendent** si és `active` i la seva `nextDate` ja ha arribat (`nextDate ≤ ara`). Les pendents es fan de la `nextDate` més antiga a la més nova; si coincideixen en dues guardioles, primer la de la guardiola creada abans. Per a cadascuna:

1. **Si el saldo del compte principal és `≥ amount`**, es fa l'aportació: els quatre canvis de [9.4](#94-post-apipotspotidcontributions) (saldo del compte, saldo de la guardiola, moviment i entrada de l'historial), amb la data de la `nextDate`, és a dir, les 00:00 del dia programat (US-21, criteri 5).
2. **Si no n'hi ha prou**, aquella aportació no es fa ni es torna a intentar, i arriba l'avís de saldo insuficient ([19.8](#198-avisos-a-la-bústia-simulada)). El saldo es compara amb el d'aquell moment, després de les aportacions anteriors de la mateixa tanda.
3. La `nextDate` avança un període: 7 dies amb `weekly`, i el mateix dia del mes següent amb `monthly`, que sempre existeix perquè el dia és com a màxim el 28.
4. Si l'aportació del pas 1 ha fet arribar la guardiola a l'objectiu (`balance < target` abans i `balance ≥ target` després), l'aportació automàtica es pausa sola: `status: "paused"`, `pausedReason: "goal_achieved"` i `nextDate: null`, i arriba l'avís d'objectiu assolit ([19.8](#198-avisos-a-la-bústia-simulada)). No se'n fa cap més.

Es repeteix fins que no en queda cap de pendent. Exemple: programada el 25/11 cada mes el dia 1, amb prou saldo, i l'usuari no torna a obrir l'app fins al 3/2/2027. A la primera petició es fan tres aportacions, en aquest ordre: la de l'1/12, la de l'1/1 i la de l'1/2. La `nextDate` passa a ser `2027-03-01T00:00:00+01:00`.

**Regles:**

- **Tot o res per aportació.** Cada aportació, o cada salt per saldo insuficient, va junt amb l'avançament de la seva `nextDate`: o es fan tots dos o cap. Si una falla, les anteriors de la tanda es queden fetes, la ruta respon `500 INTERNAL_ERROR` i la petició següent continua per la que ha fallat.
- **Mai dues vegades.** Dues peticions alhora del mateix usuari no fan mai la mateixa aportació dues vegades: la segona veu la `nextDate` que ha deixat la primera.
- Les aportacions d'un usuari només les fan les seves peticions. Una petició d'un altre usuari, com un enviament que li fa arribar diners, no les fa.
- Una guardiola sense objectiu (`target: null`) no es pausa mai per objectiu.
- Una aportació automàtica compta com una aportació normal (US-21, criteri 7): actualitza el progrés ([11.1](#111-progrés-de-pot)) i dona XP com diu l'apartat [20.4](#204-quan-es-guanyen-i-es-perden-xp): +10 dins del màxim diari i +100 si arriba a l'objectiu, sense avís.

**Moviment del compte principal.** És com el de l'aportació manual ([9.4](#94-post-apipotspotidcontributions)), amb dues diferències: **[PROPOSTA — pendent de validar]** (P129)

- `concept: "Aportació automàtica a <nom de la guardiola>"`, p. ex. `"Aportació automàtica a Vacances"`;
- `date`: la `nextDate` de l'aportació (les 00:00 del dia programat), no el moment de la petició.

La resta és igual: `type: "expense"`, `icon: "savings"`, `counterparty: null`, `status: "completed"`, una `reference` nova i `kind` intern `"other"`.

**Entrada de l'historial de la guardiola:** `concept: "Aportació automàtica"`, `type: "income"` i la mateixa `date` que el moviment. El mockup `US-21-historial` la mostra com a «Aportació automàtica · 1 de des. · 00:00 · +25,00 €».

Com que la data és la del dia programat, el moviment surt a `GET /api/movements` i a l'historial de la guardiola al lloc que li toca per data. Pot quedar per sota de moviments fets més tard ([4.2](#42-get-apimovements), P4).

### 19.7 Efecte sobre altres rutes

- **Aportació manual** ([9.4](#94-post-apipotspotidcontributions)): si fa arribar la guardiola a l'objectiu des de sota i la guardiola té una aportació automàtica activa, aquesta es pausa per objectiu igual que al pas 4 de [19.6](#196-quan-es-fan-les-aportacions), amb el mateix avís i dins de la mateixa operació tot o res (US-21, casos especials). La resposta de l'aportació no canvia de forma.
- **Retirada** ([11.2](#112-post-apipotspotidwithdrawals)): no toca l'aportació automàtica. Si deixa la guardiola per sota de l'objectiu, una aportació pausada per objectiu continua pausada fins que es reprèn.
- Cada aportació automàtica feta té els mateixos efectes que una de manual ([9.6](#96-efecte-sobre-altres-rutes)): a `GET /api/home`, el `balance` baixa i el `totalSaved` puja el mateix import, i no compta per al límit diari de recàrrega.
- Programar, pausar, reprendre, editar i eliminar no canvien cap saldo ni cap moviment.

### 19.8 Avisos a la bústia simulada

Com els de [13.7](#137-avisos-a-la-bústia-simulada), van a la bústia simulada ([8.12](#812-get-apidevoutbox)): dins de l'app no hi ha cap llista d'avisos. **[PROPOSTA — pendent de validar]** (P130)

| `type` | Quan | `text` (amb la guardiola Vacances) |
|---|---|---|
| `auto_contribution_failed` | Una aportació se salta per saldo insuficient (US-21, criteri 6) | «No s'ha pogut fer l'aportació automàtica a Vacances: saldo insuficient» |
| `auto_contribution_paused` | L'aportació es pausa perquè la guardiola ha arribat a l'objectiu (US-21, criteri 8) | «Vacances ha arribat a l'objectiu: s'ha pausat l'aportació automàtica» |

- El text és el de la història, paraula per paraula, amb el nom de la guardiola.
- `to` i `channel` com a [13.7](#137-avisos-a-la-bústia-simulada). La `date` és el moment en què es processa l'aportació, és a dir, el de la petició.
- Sense `code` ni `link`.
- Arriba un avís per cada aportació saltada: si n'hi ha tres de pendents sense saldo, arriben tres avisos.

### 19.9 Errors

Els codis són a la taula de l'[apartat 5](#taula-de-codis). Els missatges són orientatius: el frontend decideix a partir del `code`.

| `code` | HTTP | Ruta | Quan |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | Programar i editar | El cos està mal format o el dia és fora de rang |
| `POT_NOT_FOUND` | 404 | Totes | La guardiola no existeix o és d'un altre usuari |
| `INVALID_AMOUNT` | 422 | Programar i editar | `amount ≤ 0` |
| `AUTO_CONTRIBUTION_EXISTS` | 409 | Programar | La guardiola ja té una aportació automàtica |
| `AUTO_CONTRIBUTION_NOT_FOUND` | 404 | Pausar, reprendre, editar i eliminar | La guardiola no té cap aportació automàtica |

`AUTO_CONTRIBUTION_EXISTS`:

```json
{
  "code": "AUTO_CONTRIBUTION_EXISTS",
  "message": "Aquesta guardiola ja té una aportació automàtica."
}
```

`AUTO_CONTRIBUTION_NOT_FOUND`:

```json
{
  "code": "AUTO_CONTRIBUTION_NOT_FOUND",
  "message": "Aquesta guardiola no té cap aportació automàtica."
}
```

Textos de les pantalles de la US-21 i la US-41, en vermell sota el botó: **[PROPOSTA — pendent de validar]** (P131)

| `code` | Text |
|---|---|
| `INVALID_AMOUNT` | «L'import ha de ser més gran que 0.» (ja existeix; la pantalla ja no deixa programar-lo) |
| `POT_NOT_FOUND` | «No s'ha trobat la guardiola.» (ja existeix) |
| `AUTO_CONTRIBUTION_EXISTS`, `AUTO_CONTRIBUTION_NOT_FOUND` | «S'ha produït un error inesperat. Torna-ho a provar més tard.» (ja existeix). Només surten si l'aportació ha canviat des d'una altra pestanya, i les històries no els donen cap text propi (decisió del PO, 29/11). |
| `INTERNAL_ERROR` | «S'ha produït un error inesperat. Torna-ho a provar més tard.» (ja existeix) |
| `NETWORK_ERROR` (només frontend) | «No hi ha connexió amb el servidor. Torna-ho a provar.» (ja existeix) |

Amb un error no es programa res, i l'aportació automàtica queda com estava (US-21, criteri 10; US-41, criteri 6).

### 19.10 Fora de l'abast

- **Eliminar una guardiola.** La US-21 (criteri 9) diu que, si s'elimina la guardiola, també s'elimina la seva aportació automàtica, però avui cap història ni cap ruta elimina guardioles. La ruta que les elimini haurà d'esborrar també la seva aportació automàtica.
- Una tasca de fons o un rellotge al servidor que faci les aportacions sense cap petició (decisió E).
- Aportacions automàtiques des d'un subcompte en divisa o entre guardioles.

### 19.11 Model intern

Aquest apartat és per al backend. El frontend no en depèn. **[PROPOSTA — pendent de validar]** (P132)

- **`AutoContribution`**: `pot_id`, `user_id`, `amount`, `frequency`, `day`, `status`, `paused_reason` i `next_date` (un `datetime` amb zona, o `None` si està pausada). La clau és `pot_id`: una per guardiola.
- **Calendari.** La regla del primer dia ([19.3](#193-post-apipotspotidauto-contribution)) i l'avançament d'un període ([19.6](#196-quan-es-fan-les-aportacions)) són funcions pures en un sol mòdul, `services/auto_schedule.py`, amb els seus tests (skill `middle-services`). Hi ha també la pausa per objectiu assolit, que fan servir l'aportació automàtica i la manual ([19.7](#197-efecte-sobre-altres-rutes)). Treballen amb els dies de `Europe/Madrid` (`zoneinfo`), no amb un desplaçament fix: amb el canvi d'hora, la `nextDate` continua sent les 00:00 de Madrid, amb `+01:00` o `+02:00` segons el dia. Exemple, cada diumenge: `2027-03-28T00:00:00+01:00` i, després del canvi d'hora, `2027-04-04T00:00:00+02:00`.
- **Fer les pendents.** Una sola funció del servei, `run_pending` de `services/auto_contribution_service.py`, que crida la dependència que resol l'usuari de les rutes protegides ([19.6](#196-quan-es-fan-les-aportacions)). Cada aportació fa servir el codi de l'aportació manual de [9.4](#94-post-apipotspotidcontributions), amb el concepte i la data de [19.6](#196-quan-es-fan-les-aportacions), i va dins del mateix `_POT_MONEY_LOCK` que l'aportació i la retirada ([11.6](#116-model-intern)).
- **Amb Firestore:** col·lecció `auto_contributions`, un document per guardiola, amb l'`id` de la guardiola com a id del document. Cada aportació, o cada salt, va dins d'una **transacció** que torna a llegir el document i comprova que la `nextDate` encara està pendent abans d'escriure. Així, dues peticions alhora no la fan dues vegades.
- **Invariants:** els de [11.6](#116-model-intern) no canvien. El saldo del compte és la suma dels seus moviments, el d'una guardiola és la suma amb signe del seu historial, i `balance + totalSaved` és igual abans i després de cada aportació automàtica.
- **Seed:** no té cap aportació automàtica. `POST /api/dev/reset` les esborra totes.
- **Reseed de producció:** `app.data.firestore_seed` ha d'esborrar també la col·lecció `auto_contributions`.

---

## 20. XP, nivells i historial (US-23 i US-24)

Guanyar i perdre XP amb les accions d'estalvi (US-23), i el nivell, el perfil i l'historial d'XP (US-24). Tasca: T23.1 (issue #303). Les pantalles, els textos i els mockups són a les històries (`docs/us/US-23.md` i `docs/us/US-24.md`); les proves d'acceptació, a [`docs/proves-gamificacio.md`](proves-gamificacio.md).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T23.2 (backend) | [20.1](#201-objecte-xpentry), els `changes` i el `total` de [20.3](#203-xp-a-les-respostes-de-les-accions), les regles de [20.4](#204-quan-es-guanyen-i-es-perden-xp), el fitxer de [20.11](#2011-fitxer-de-configuració) i el model de [20.13](#2013-model-intern). També el canvi de forma de `POST /api/pots` ([20.8](#208-efecte-sobre-altres-rutes)) |
| T24.1 (backend) | Els nivells de [20.5](#205-nivells), el `level` i el `levelUp` de [20.3](#203-xp-a-les-respostes-de-les-accions), [20.2](#202-objecte-xpstatus), [20.6](#206-get-apixp), [20.7](#207-get-apixphistory) i l'`xp` i el `pendingXp` de `GET /api/home` ([20.8](#208-efecte-sobre-altres-rutes)) |
| T23.3 (frontend) | Els avisos «+X XP» i «−X XP» de [20.9](#209-avisos-i-textos-de-les-pantalles), amb l'`xp` de les respostes de [20.3](#203-xp-a-les-respostes-de-les-accions) i, a Inici, amb el `pendingXp` de `GET /api/home` ([20.8](#208-efecte-sobre-altres-rutes)) |
| T24.2 (frontend) | «Perfil», «Historial d'XP», la celebració i el nivell a Inici, que fan servir [20.2](#202-objecte-xpstatus), [20.6](#206-get-apixp), [20.7](#207-get-apixphistory) i [20.9](#209-avisos-i-textos-de-les-pantalles) |

Totes les rutes d'aquest apartat són **rutes protegides** ([8.2](#82-sessió)). Cada usuari només veu els seus XP. Segueixen les convencions de l'[apartat 1](#1-convencions-generals): dates ISO 8601 amb el desplaçament de Madrid i claus en camelCase. Els XP d'un canvi són enters positius: el sentit el dona `type`, mai el signe, com als imports.

Els exemples fan servir l'usuari 1 del seed (120 XP, nivell 2, l'historial de [20.13](#2013-model-intern) i les tres guardioles de [9.8](#98-model-intern-de-lestalvi)) i el rellotge a **T0 = `2026-11-03T10:00:00+01:00`**, com l'[apartat 11](#11-guardioles-retirar-i-progrés-us-19-i-us-20).

### 20.1 Objecte `XpEntry`

Un canvi d'XP: una fila de l'«Historial d'XP» (US-24, criteri 7). Les respostes de les accions porten els canvis que acaben de passar amb aquest mateix objecte ([20.3](#203-xp-a-les-respostes-de-les-accions)). **[PROPOSTA — pendent de validar]** (P133)

| Camp | Tipus | Notes |
|---|---|---|
| `id` | string | Identificador opac, com `Movement.id`. Format `xp-01`, `xp-02`… |
| `amount` | integer | XP del canvi, sempre `> 0`. |
| `type` | `"gain"` \| `"loss"` | `"gain"`: es guanyen (en verd i amb «+» a l'historial). `"loss"`: es perden (en vermell i amb «−»). |
| `reason` | string | Per què ha canviat. Un valor de la llista tancada de sota. |
| `concept` | string | El motiu tal com surt a l'historial, p. ex. «Aportació a Vacances». Es desa en el moment del canvi, com el `concept` d'un moviment. |
| `date` | string | Quan ha passat, en ISO 8601 amb el desplaçament de Madrid. |

Valors de `reason` (llista tancada):

| `reason` | `type` | `amount` | `concept` | Quan |
|---|---|---|---|---|
| `first_pot` | `gain` | `50` | «Primera guardiola» | Crear la primera guardiola |
| `contribution` | `gain` | `10` | «Aportació a <nom>»; si és automàtica (US-21), «Aportació automàtica a <nom>» | Aportar a una guardiola |
| `goal_achieved` | `gain` | `100` | «Objectiu assolit · <nom>» | Una aportació fa arribar la guardiola a l'objectiu |
| `withdrawal` | `loss` | Els XP de l'aportació que es resta (`10`) | «Retirada de <nom>» | Retirar menys de 7 dies després d'aportar |
| `budget_month` | `gain` | `50` | «Pressupostos complerts a <mes>», p. ex. «Pressupostos complerts a novembre» | Un mes amb tots els pressupostos complerts (US-35, apartat 18.9 del contracte de la T33.1) |

- `<nom>` és el nom de la guardiola en aquell moment.
- Quan i com es guanyen o es perden, a [20.4](#204-quan-es-guanyen-i-es-perden-xp). Els XP de la taula són els del fitxer de configuració ([20.11](#2011-fitxer-de-configuració)): si canvien, les entrades noves porten els valors nous i les antigues es queden com eren.

Exemple:

```json
{
  "id": "xp-09",
  "amount": 10,
  "type": "gain",
  "reason": "contribution",
  "concept": "Aportació a Vacances",
  "date": "2026-11-03T10:00:00+01:00"
}
```

### 20.2 Objecte `XpStatus`

Els XP totals i el nivell, per a «Perfil» i per a la fila del nivell d'Inici (US-24, criteris 3 i 5). **[PROPOSTA — pendent de validar]** (P134)

| Camp | Tipus | Notes |
|---|---|---|
| `total` | integer | XP totals, `≥ 0`: «X XP en total». |
| `level` | integer | El nivell, de `1` a `5`: el més alt que l'usuari ha assolit, que mai baixa ([20.5](#205-nivells)). |
| `nextLevel` | integer \| `null` | El nivell següent, `level + 1`. `null` al nivell 5. |
| `nextLevelXp` | integer \| `null` | Els XP mínims del nivell següent: el «250» de «180 / 250 XP». `null` al nivell 5. |
| `remainingXp` | integer \| `null` | `nextLevelXp − total`, sempre `> 0`: el «70» d'«Et falten 70 XP per al nivell 3». `null` al nivell 5. |
| `percentage` | integer | La part plena de la barra, de `0` a `100`: el progrés dins del nivell actual ([20.5](#205-nivells)). `100` al nivell 5. |

- El frontend no calcula mai el nivell, els XP que falten ni el percentatge: pinta el que rep, com el progrés d'una guardiola ([11.1](#111-progrés-de-pot)).
- Les sis claus hi són sempre. Al nivell 5, la barra surt plena i diu «Has arribat al nivell màxim» (US-24, criteri 3).

Exemple, el del mockup `US-24-perfil` (180 XP):

```json
{
  "total": 180,
  "level": 2,
  "nextLevel": 3,
  "nextLevelXp": 250,
  "remainingXp": 70,
  "percentage": 53
}
```

«Perfil» ho mostra com a «Nivell» i «2» en gran, «180 XP en total», la barra al 53 %, «180 / 250 XP» i «Et falten 70 XP per al nivell 3».

### 20.3 XP a les respostes de les accions

Les tres accions que poden canviar els XP afegeixen la clau `xp` a la resposta, perquè la pantalla pinti els avisos i la celebració sense tornar a demanar res (US-23, criteri 3; US-24, criteri 4). **[PROPOSTA — pendent de validar]** (P135, P136)

| Ruta | Resposta |
|---|---|
| `POST /api/pots` ([9.3](#93-post-apipots)) | `{ pot, xp }`. Abans responia el `Pot` sol: vegeu [20.8](#208-efecte-sobre-altres-rutes). |
| `POST /api/pots/{potId}/contributions` ([9.4](#94-post-apipotspotidcontributions)) | `{ balance, pot, movement, xp }` |
| `POST /api/pots/{potId}/withdrawals` ([11.2](#112-post-apipotspotidwithdrawals)) | `{ balance, pot, movement, xp }` |

L'objecte `xp`:

| Camp | Tipus | Notes |
|---|---|---|
| `changes` | `XpEntry[]` | Els canvis d'XP que ha fet aquesta petició, **en l'ordre en què han passat**: l'aportació abans que l'objectiu assolit (US-23, criteri 4). Llista buida si no n'hi ha cap, p. ex. a la quarta aportació del dia. Són les mateixes entrades de l'historial ([20.7](#207-get-apixphistory)), amb els mateixos `id`. |
| `total` | integer | XP totals després de la petició. |
| `level` | integer | Nivell després de la petició. |
| `levelUp` | boolean | `true` si la petició ha fet pujar de nivell. Llavors, després dels avisos, la pantalla mostra la celebració amb `level` i `total` ([20.9](#209-avisos-i-textos-de-les-pantalles)). Si se'n pugen dos de cop, `level` ja és el final (US-24, criteri 4). |

- La clau `xp` hi és sempre, també quan no canvia res: `changes` buit i `levelUp: false`.
- Si la petició acaba en error, els XP no canvien ([20.4](#204-quan-es-guanyen-i-es-perden-xp), tot o res).
- Cap altra ruta porta `xp` a la resposta d'una acció. Els XP dels pressupostos complerts, que no surten d'una acció, arriben amb el `pendingXp` de `GET /api/home` ([20.8](#208-efecte-sobre-altres-rutes)), que té aquesta mateixa forma.

**Exemple 1.** Aportar `3000` a `pot-03` (Regal d'aniversari, `5000` de `8000`) a T0, amb el seed:

```http
POST /api/pots/pot-03/contributions HTTP/1.1
Content-Type: application/json

{
  "amount": 3000
}
```

**Resposta `201`:**

```json
{
  "balance": 376521,
  "pot": {
    "id": "pot-03",
    "name": "Regal d'aniversari",
    "balance": 8000,
    "target": 8000,
    "color": "pink",
    "percentage": 100,
    "goalStatus": "achieved"
  },
  "movement": {
    "id": "mov-31",
    "amount": 3000,
    "concept": "Aportació a Regal d'aniversari",
    "date": "2026-11-03T10:00:00+01:00",
    "type": "expense",
    "icon": "savings",
    "counterparty": null,
    "status": "completed",
    "reference": "EVT-000031"
  },
  "xp": {
    "changes": [
      {
        "id": "xp-09",
        "amount": 10,
        "type": "gain",
        "reason": "contribution",
        "concept": "Aportació a Regal d'aniversari",
        "date": "2026-11-03T10:00:00+01:00"
      },
      {
        "id": "xp-10",
        "amount": 100,
        "type": "gain",
        "reason": "goal_achieved",
        "concept": "Objectiu assolit · Regal d'aniversari",
        "date": "2026-11-03T10:00:00+01:00"
      }
    ],
    "total": 230,
    "level": 2,
    "levelUp": false
  }
}
```

La pantalla mostra «+10 XP · Aportació a Regal d'aniversari» i després «+100 XP · Objectiu assolit». No hi ha celebració: amb 230 XP l'usuari continua al nivell 2.

**Exemple 2.** Just després, aportar `85000` a `pot-01` (Vacances, `15000` de `100000`), que també hi arriba a l'objectiu i fa pujar de nivell. Només la clau `xp`; la resta és com a [9.4](#94-post-apipotspotidcontributions):

```json
{
  "xp": {
    "changes": [
      {
        "id": "xp-11",
        "amount": 10,
        "type": "gain",
        "reason": "contribution",
        "concept": "Aportació a Vacances",
        "date": "2026-11-03T10:00:00+01:00"
      },
      {
        "id": "xp-12",
        "amount": 100,
        "type": "gain",
        "reason": "goal_achieved",
        "concept": "Objectiu assolit · Vacances",
        "date": "2026-11-03T10:00:00+01:00"
      }
    ],
    "total": 340,
    "level": 3,
    "levelUp": true
  }
}
```

Després dels dos avisos, la pantalla mostra la celebració «Has pujat al nivell 3!» amb «340 XP en total».

**Exemple 3.** Retirar `1000` de `pot-03` just després. La retirada resta els XP de l'aportació de l'exemple 1, la més recent amb XP de Regal d'aniversari, i el nivell no baixa (US-24, criteri 6). Només la clau `xp`; la resta és com a [11.2](#112-post-apipotspotidwithdrawals):

```json
{
  "xp": {
    "changes": [
      {
        "id": "xp-13",
        "amount": 10,
        "type": "loss",
        "reason": "withdrawal",
        "concept": "Retirada de Regal d'aniversari",
        "date": "2026-11-03T10:00:00+01:00"
      }
    ],
    "total": 330,
    "level": 3,
    "levelUp": false
  }
}
```

**Exemple 4.** Amb el seed, l'usuari 2, que no té cap guardiola, en crea una:

```http
POST /api/pots HTTP/1.1
Content-Type: application/json

{
  "name": "Viatge a Roma",
  "target": 60000
}
```

**Resposta `201`:**

```json
{
  "pot": {
    "id": "pot-04",
    "name": "Viatge a Roma",
    "balance": 0,
    "target": 60000,
    "color": "purple",
    "percentage": 0,
    "goalStatus": "in_progress"
  },
  "xp": {
    "changes": [
      {
        "id": "xp-09",
        "amount": 50,
        "type": "gain",
        "reason": "first_pot",
        "concept": "Primera guardiola",
        "date": "2026-11-03T10:00:00+01:00"
      }
    ],
    "total": 50,
    "level": 1,
    "levelUp": false
  }
}
```

Si l'usuari 1 crea una guardiola, `xp` és `{ "changes": [], "total": 120, "level": 2, "levelUp": false }`: ja en tenia.

### 20.4 Quan es guanyen i es perden XP

US-23, criteris 1, 5, 6, 7 i 8, i casos especials. **[PROPOSTA — pendent de validar]** (P137 a P141)

| Acció | XP |
|---|---|
| Crear la primera guardiola | +50 (`first_pot`) |
| Aportar a una guardiola, a mà o amb l'aportació automàtica | +10 (`contribution`), com a màxim 3 aportacions amb XP per dia |
| Una aportació fa arribar la guardiola a l'objectiu | +100 (`goal_achieved`), una sola vegada per guardiola |
| Retirar menys de 7 dies després d'una aportació amb XP | −10 (`withdrawal`), una sola vegada per aportació |
| Acabar un mes amb tots els pressupostos complerts | +50 (`budget_month`), com diu l'apartat 18.9 del contracte de la T33.1 |
| Recarregar, enviar diners, demanar diners, pagar o rebutjar sol·licituds i canviar divises | Res (US-23, criteri 6) |

**Primera guardiola** (P137). Dona XP si l'usuari no té cap guardiola en crear-la. Com que no es poden eliminar guardioles ([9.3](#93-post-apipots)), no tenir-ne cap vol dir no haver-ne creat mai cap. Els usuaris del seed que ja en tenen no els reben (US-23, casos especials).

**Aportació i màxim diari** (P138):

- Cada aportació dona +10 XP si aquell dia l'usuari encara no té 3 aportacions amb XP. La quarta i les següents es fan igual (saldos, moviment i historial de la guardiola), però no donen XP, no tenen entrada a l'historial d'XP ni avís (US-23, criteri 5).
- El dia és el dia natural de Madrid de la data de l'aportació ([apartat 1](#què-vol-dir-avui)).
- Una aportació amb XP continua comptant per al màxim encara que després una retirada la resti. Així, aportar i retirar no deixa guanyar més de 30 XP per aportacions en un dia.
- Les aportacions automàtiques (US-21) compten com les manuals, dins del mateix màxim, el dia de la seva data: les 00:00 del dia programat.

**Objectiu assolit** (P139):

- Dona +100 XP l'aportació que fa passar la guardiola de `balance < target` a `balance ≥ target`, també si salta per sobre de l'objectiu.
- Una sola vegada per guardiola: si una retirada la torna per sota de l'objectiu i una altra aportació la hi fa tornar, no en dona més.
- No compta per al màxim de 3 aportacions, i es dona encara que aquella aportació ja no doni XP per aquest màxim (decisió del PO, 29/11).
- Una guardiola sense objectiu no en dona mai.
- Té la mateixa data que l'aportació i va després a `changes`.

**Retirada** (P140):

- En retirar d'una guardiola, es busca l'aportació **més recent** d'aquella guardiola que va donar XP i que encara no s'ha restat. Si n'hi ha una i entre aquella aportació i la retirada han passat **menys de 7 dies** (168 hores), es resten els XP que va donar i queda restada. Si no, la retirada no resta res.
- Cada aportació es resta una sola vegada. L'exemple de la història: 3 aportacions a Vacances el mateix dia (+30 XP) i 4 retirades → −10, −10, −10 i res.
- Les aportacions sense XP (per sobre del màxim diari) no tenen res a restar: la retirada mira l'anterior que sí en va donar (decisió del PO, 29/11).
- Els XP de l'objectiu assolit no es resten mai.
- Amb 7 dies exactes entre l'aportació i la retirada, ja no es resta.
- Els XP mai baixen de 0: si el total fos més petit que els XP a restar, només se'n resta el total. Amb aquestes regles no passa, perquè cada resta correspon a un guany.

**Aportacions automàtiques i pressupostos complerts** (P141). Aquests XP no surten d'una acció a la pantalla, sinó de la primera petició de l'usuari després del dia programat (US-21) o del final del mes (US-35). Es desen, surten a l'historial i poden fer pujar de nivell.

- Les **aportacions automàtiques** no porten avís a dalt ni celebració (decisió del PO, 29/11).
- Els **pressupostos complerts** porten l'avís a dalt, «+50 XP · Pressupostos complerts a <mes>», i, si fan pujar de nivell, la celebració (decisió del PO, 29/11; US-35, criteri 7). Com que no hi ha la resposta d'una acció on posar-los, els porta el `pendingXp` del `GET /api/home` següent ([20.8](#208-efecte-sobre-altres-rutes)). No van a la bústia (apartat 18.9 del contracte de la T33.1).

**Tot o res.** Els XP van a la mateixa operació que l'acció: el total, el nivell, les entrades de l'historial i les marques internes ([20.13](#2013-model-intern)) canvien junt amb els saldos, o no canvia res. Dues aportacions alhora s'apliquen una darrere l'altra, també per al màxim diari: de quatre aportacions alhora, només tres donen XP.

**Al servidor.** Els XP es desen al servidor: tancar la sessió o entrar des d'un altre dispositiu no els canvia (US-23, criteri 8).

### 20.5 Nivells

US-24, criteris 1, 4 i 6, i casos especials. **[PROPOSTA — pendent de validar]** (P142)

| Nivell | XP mínims |
|---|---|
| 1 | 0 |
| 2 | 100 |
| 3 | 250 |
| 4 | 450 |
| 5 (màxim) | 700 |

- Un usuari nou té el nivell 1 amb 0 XP («0 / 100 XP»).
- Després de cada guany, si el nivell més alt amb el mínim `≤ total` és més alt que el que tenia, l'usuari hi puja. Es desa el nivell més alt assolit: **mai baixa**, encara que es perdin XP.
- `levelUp` és `true` quan el nivell desat puja en aquella petició.
- Si es perden XP fins a quedar per sota del mínim del nivell, el nivell es queda i la barra mostra el que falta des del total actual (US-24, criteri 6): amb el nivell 3 i 240 XP, «240 / 450 XP», «Et falten 210 XP per al nivell 4» i la barra a `0`.
- **Percentatge de la barra** (`percentage` de [20.2](#202-objecte-xpstatus)): el progrés des del mínim del nivell actual fins al del següent, `(total − mínim del nivell) / (mínim del següent − mínim del nivell)`. S'arrodoneix a l'enter amb els mitjos cap amunt, com el de les guardioles ([11.6](#116-model-intern)), i no passa de `99` sense arribar al nivell següent ni baixa de `0`. Al nivell 5 és `100`. Amb 180 XP (nivell 2): `80 / 150` = 53,3 → `53`, l'amplada de la barra del mockup `US-24-perfil`.

Exemples:

| `total` | Nivell desat abans | `level` | `nextLevelXp` | `remainingXp` | `percentage` |
|---|---|---|---|---|---|
| `0` | 1 | `1` | `100` | `100` | `0` |
| `120` (seed, usuari 1) | 2 | `2` | `250` | `130` | `13` (13,3) |
| `160` | 1 | `2` (puja) | `250` | `90` | `40` |
| `180` | 2 | `2` | `250` | `70` | `53` (53,3) |
| `260` | 1 | `3` (en puja dos) | `450` | `190` | `5` |
| `240` | 3 | `3` (no baixa) | `450` | `210` | `0` |
| `699` | 4 | `4` | `700` | `1` | `99` (99,6, sense arribar al nivell 5) |
| `720` | 4 | `5` (puja) | `null` | `null` | `100` |

### 20.6 `GET /api/xp`

Els XP i el nivell de l'usuari, per a «Perfil» (US-24, criteri 3). **[PROPOSTA — pendent de validar]** (P143)

**Resposta `200`:** l'objecte `XpStatus` de [20.2](#202-objecte-xpstatus), sol.

**Petició:**

```http
GET /api/xp HTTP/1.1
```

**Resposta** amb el seed (usuari 1):

```json
{
  "total": 120,
  "level": 2,
  "nextLevel": 3,
  "nextLevelXp": 250,
  "remainingXp": 130,
  "percentage": 13
}
```

L'usuari 2 i un usuari acabat de registrar reben `{ "total": 0, "level": 1, "nextLevel": 2, "nextLevelXp": 100, "remainingXp": 100, "percentage": 0 }`.

### 20.7 `GET /api/xp/history`

L'«Historial d'XP» (US-24, criteris 7 i 8). (P143)

**Resposta `200`:** `{ items }`

| Camp | Tipus | Descripció |
|---|---|---|
| `items` | `XpEntry[]` | Tots els canvis d'XP de l'usuari, del més recent al més antic, sense paginació. Pot ser una llista buida. |

- Si dues entrades tenen la mateixa data, va primer la creada més tard, com a P4: l'objectiu assolit surt a sobre de l'aportació que l'hi ha fet arribar (mockup `US-24-historial-xp`).
- Sense cap entrada, `{ "items": [] }`, i la pantalla diu «Encara no has guanyat XP. Crea una guardiola per començar.» (US-24, criteri 8).
- La suma de les entrades amb signe (`gain` suma i `loss` resta) és el `total`.

**Resposta** amb el seed (usuari 1), amb avui T0: `items` té les 8 entrades de la taula del seed ([20.13](#2013-model-intern)), de la més recent a la més antiga, de `xp-08` a `xp-01`. La primera és:

```json
{
  "id": "xp-08",
  "amount": 10,
  "type": "gain",
  "reason": "contribution",
  "concept": "Aportació a Regal d'aniversari",
  "date": "2026-10-24T18:30:00+02:00"
}
```

`50 + 7 × 10 = 120`, el `total`. Després dels exemples 1 a 3 de [20.3](#203-xp-a-les-respostes-de-les-accions), l'historial comença amb cinc entrades noves, en aquest ordre: `xp-13` («Retirada de Regal d'aniversari», −10), `xp-12` («Objectiu assolit · Vacances», +100), `xp-11` («Aportació a Vacances», +10), `xp-10` («Objectiu assolit · Regal d'aniversari», +100) i `xp-09` («Aportació a Regal d'aniversari», +10). `120 + 10 + 100 + 10 + 100 − 10 = 330`, el `total`.

### 20.8 Efecte sobre altres rutes

- **`GET /api/home`** guanya dues claus, i la resposta passa a ser `{ balance, totalSaved, lastMovements, xp, pendingXp }`. (P144)
  - `xp`: l'objecte `XpStatus` de [20.2](#202-objecte-xpstatus), per a «Nivell X» i «180 / 250 XP» d'Inici (US-24, criteri 5).
  - `pendingXp`: els XP dels pressupostos complerts que encara no s'han avisat (P141), amb la mateixa forma que l'`xp` de les accions, `{ changes, total, level, levelUp }` ([20.3](#203-xp-a-les-respostes-de-les-accions)). Inici pinta els avisos i la celebració igual que després d'una acció ([20.9](#209-avisos-i-textos-de-les-pantalles)).
    - Cada `GET /api/home` els dona **una sola vegada**: quan surten a una resposta, queden avisats, i el `GET /api/home` següent porta `changes` buit i `levelUp: false`. La clau hi és sempre.
    - Només hi surten entrades `budget_month`, del mes més antic al més recent. Les aportacions automàtiques no s'avisen mai.
    - Si la primera petició del mes nou és la mateixa `GET /api/home`, els XP es donen i s'avisen a la mateixa resposta. Si és una altra ruta (p. ex. `GET /api/movements`), els XP es donen allà, i l'avís espera el `GET /api/home` següent.
    - `levelUp` és `true` si aquests XP van fer pujar de nivell quan es van donar. `total` i `level` són els d'ara, els mateixos que `xp`.
    - Si la resposta no arriba a la pantalla (p. ex. es talla la connexió), l'avís no es torna a donar. Els XP continuen a l'historial.
- **`POST /api/pots`** passa de respondre el `Pot` sol a respondre `{ pot, xp }`. Crear una guardiola ara pot canviar dues coses, la guardiola i els XP, i per això fa com l'aportació, que respon un objecte amb diverses claus ([9.3](#93-post-apipots)). El `pot` és exactament l'objecte de `GET /api/pots`. (P136)
  - És un **canvi de forma**. La T23.2 l'aplica i, a la mateixa PR, adapta `createPot` del frontend (`frontend/src/services/pots/potsService.ts` i el seu mock), perquè la branca de la història no quedi trencada. L'avís l'afegeix la T23.3.
- **Aportar i retirar** afegeixen `xp` a la resposta. La resta de claus no canvien.
- `GET /api/pots`, `GET /api/pots/{potId}/movements`, els moviments i la resta de rutes no canvien.
- **`POST /api/dev/reset`** torna els XP, els nivells i l'historial al seed ([20.13](#2013-model-intern)).

### 20.9 Avisos i textos de les pantalles

**Avisos** (US-23, criteris 3, 4 i 7). Un per cada element de `changes`, en el mateix ordre: els de la resposta d'una acció i, a Inici, els del `pendingXp` de `GET /api/home` ([20.8](#208-efecte-sobre-altres-rutes)). Surten a dalt, sobre la pantalla on és l'usuari, durant 3 s, i se'n van sols o en tocar-los.

| `reason` | `type` | Text de l'avís | Color |
|---|---|---|---|
| `first_pot` | `gain` | «+50 XP · Primera guardiola» | Lila |
| `contribution` | `gain` | «+10 XP · Aportació a <nom>» | Lila |
| `goal_achieved` | `gain` | «+100 XP · Objectiu assolit» | Lila |
| `withdrawal` | `loss` | «−10 XP · Retirada de <nom>» | Vermell |
| `budget_month` | `gain` | «+50 XP · Pressupostos complerts a novembre» (US-35, mockup `US-35-superat`) | Lila |

- El número és l'`amount`, amb «+» si és `gain` i «−» si és `loss`.
- El text de després de «·» és el `concept`. L'excepció és `goal_achieved`: l'avís diu només «Objectiu assolit», perquè ja s'és al detall de la guardiola (mockup `US-23-objectiu-assolit`), i l'historial diu «Objectiu assolit · <nom>».
- **Celebració** (US-24, criteri 4). Amb `levelUp: true`, després dels avisos surt la pantalla amb l'estrella lila, «Has pujat al nivell `level`!», «`total` XP en total» i el botó lila «Continuar», que torna a la pantalla on era.

**«Perfil» i Inici** (US-24, criteris 3 i 5), amb l'`XpStatus`:

| Text | Camps |
|---|---|
| «Nivell» i el número en gran, en lila («Nivell X» a Inici) | `level` |
| «X XP en total» | `total` |
| «180 / 250 XP»; al nivell 5, només el total, p. ex. «720 XP» | `total` i `nextLevelXp` |
| «Et falten 70 XP per al nivell 3» | `remainingXp` i `nextLevel` |
| La barra (a Inici, la petita) | `percentage` |
| «Has arribat al nivell màxim», amb la barra plena | `nextLevel: null` |

Al nivell 5 (`nextLevel: null`), la fila «X / Y XP» de «Perfil» i d'Inici mostra només el total, «720 XP», sense «/ Y», amb la barra plena i «Has arribat al nivell màxim» (decisió del PO, 29/11). No surt «Et falten…».

**«Historial d'XP»** (US-24, criteri 7). Cada fila mostra el `concept`, la data («24 de nov. · 18:20») i, a la dreta, l'`amount` amb «XP»: en verd amb «+» si és `gain`, i en vermell amb «−» si és `loss`.

**Errors** (US-24, criteri 9). Si no es pot carregar «Perfil» (`GET /api/xp`) o l'historial (`GET /api/xp/history`), surt «S'ha produït un error inesperat. Torna-ho a provar més tard.» amb el botó «Reintentar». Sense connexió, «No hi ha connexió amb el servidor. Torna-ho a provar.» (ja existeix).

### 20.10 Errors

No hi ha cap codi nou. `GET /api/xp` i `GET /api/xp/history` només poden respondre `401` sense sessió ([8.2](#82-sessió)) i `500 INTERNAL_ERROR`. Les accions de [20.3](#203-xp-a-les-respostes-de-les-accions) tenen els errors de sempre ([9.7](#97-errors) i [11.5](#115-errors)), i si en donen un, els XP no canvien.

### 20.11 Fitxer de configuració

US-23, criteri 2, i US-24, criteri 1. Tots els valors són en un sol fitxer del backend, `backend/app/models/xp_rules.py`, que fan servir els serveis. Canviar-los no demana tocar cap pantalla: els avisos i «Perfil» pinten els números que arriben de l'API. **[PROPOSTA — pendent de validar]** (P145)

| Valor | Ara |
|---|---|
| XP de la primera guardiola | `50` |
| XP d'una aportació | `10` |
| Aportacions amb XP per dia | `3` |
| XP de l'objectiu assolit | `100` |
| Dies per restar una aportació en retirar | `7` |
| XP d'un mes amb els pressupostos complerts (US-35) | `50` |
| Nivells | `1` → `0`, `2` → `100`, `3` → `250`, `4` → `450`, `5` → `700` |

El panell de l'administrador per canviar-los és l'EP-15, fora d'aquest sprint (US-23, assumptes).

### 20.12 Fora de l'abast

- El panell de l'administrador per canviar els XP i els nivells (EP-15).
- L'avís a dalt i la celebració de les aportacions automàtiques (decisió del PO, 29/11), [20.4](#204-quan-es-guanyen-i-es-perden-xp). Els dels pressupostos complerts sí que hi són, amb el `pendingXp` de [20.8](#208-efecte-sobre-altres-rutes).
- Eliminar guardioles, que no es pot fer. Per això «primera guardiola» vol dir que no se'n té cap ([20.4](#204-quan-es-guanyen-i-es-perden-xp)).

### 20.13 Model intern

Aquest apartat és per al backend. El frontend no en depèn. **[PROPOSTA — pendent de validar]** (P146)

- **`User`** ja té `xp`, el total. Guanya `level`, el nivell més alt assolit, que val `1` per defecte.
- **`Pot`** guanya `goal_xp_awarded`, `False` per defecte: es posa a `True` quan la guardiola dona els XP de l'objectiu.
- **`XpEntry`** (nou): els camps de [20.1](#201-objecte-xpentry), més `user_id`, `seq` (el desempat de P4) i `pot_id` a les entrades d'una guardiola. Les entrades `contribution` porten també `reversed`, que diu si una retirada ja les ha restades. Les entrades `budget_month` porten `notified`, `False` en crear-les, i `level_up`, si en donar-les l'usuari va pujar de nivell: el `pendingXp` de `GET /api/home` són les que tenen `notified` a `False`, i les posa a `True` a la mateixa transacció que les llegeix ([20.8](#208-efecte-sobre-altres-rutes)). El màxim diari compta les entrades `contribution` del dia, restades o no.
- **Un sol lloc per a cada regla.** Les regles de [20.4](#204-quan-es-guanyen-i-es-perden-xp) i [20.5](#205-nivells) són en un sol mòdul, que fan servir la creació de guardioles, l'aportació manual i l'automàtica, la retirada i els pressupostos (skill `middle-services`). El percentatge de la barra fa servir la funció del progrés de les guardioles (`services/pot_progress.py`), amb el progrés dins del nivell i l'amplada del nivell. El mòdul és `services/xp_service.py`. L'única excepció és `level_for` (el nivell que toca per uns XP), que és a `models/xp_rules.py`, al costat de la taula de nivells: també el fa servir Firestore per llegir un usuari desat sense `level`.
- **Invariants:**
  - `xp` és la suma amb signe de les entrades de l'usuari i mai és negatiu;
  - `level` mai baixa i mai és més petit que el nivell que toca pels XP;
  - cada entrada `contribution` es resta com a màxim una vegada.
- **Amb Firestore:** col·lecció `xp_entries`, amb els ids del comptador `xp`; `level` al document de l'usuari i `goal_xp_awarded` al de la guardiola. Tot va dins de la transacció de l'acció. Un usuari desat abans d'aquest apartat, sense `level`, es llegeix amb el nivell que toca pels seus `xp`; una guardiola sense `goal_xp_awarded`, amb `False`.
- **Seed:**
  - Usuari 1: manté els `120` XP (decisió del PO, 29/11), amb el nivell `2` i aquestes 8 entrades, perquè el total quadri amb l'historial. Les dates són relatives a avui, com la resta del seed; la columna de T0 és la de les proves:

    | Entrada | `reason` | XP | `concept` | `pot_id` | Data | A T0 |
    |---|---|---|---|---|---|---|
    | `xp-01` | `first_pot` | +50 | «Primera guardiola» | `pot-01` | Fa 30 dies, 10:00 | `2026-10-04T10:00:00+02:00` |
    | `xp-02` | `contribution` | +10 | «Aportació a Vacances» | `pot-01` | Fa 28 dies, 19:00 | `2026-10-06T19:00:00+02:00` |
    | `xp-03` | `contribution` | +10 | «Aportació a Emergències» | `pot-02` | Fa 25 dies, 20:30 | `2026-10-09T20:30:00+02:00` |
    | `xp-04` | `contribution` | +10 | «Aportació a Regal d'aniversari» | `pot-03` | Fa 21 dies, 18:15 | `2026-10-13T18:15:00+02:00` |
    | `xp-05` | `contribution` | +10 | «Aportació a Vacances» | `pot-01` | Fa 18 dies, 21:00 | `2026-10-16T21:00:00+02:00` |
    | `xp-06` | `contribution` | +10 | «Aportació a Emergències» | `pot-02` | Fa 15 dies, 19:45 | `2026-10-19T19:45:00+02:00` |
    | `xp-07` | `contribution` | +10 | «Aportació a Vacances» | `pot-01` | Fa 12 dies, 20:10 | `2026-10-22T20:10:00+02:00` |
    | `xp-08` | `contribution` | +10 | «Aportació a Regal d'aniversari» | `pot-03` | Fa 10 dies, 18:30 | `2026-10-24T18:30:00+02:00` |

    - Totes són de fa més de 7 dies i n'hi ha una per dia: no compten per al màxim diari d'avui i una retirada d'avui no en resta cap ([20.4](#204-quan-es-guanyen-i-es-perden-xp)). Les `contribution` tenen `reversed` a `False`.
    - Només són a l'historial d'XP. L'historial de les guardioles ([9.8](#98-model-intern-de-lestalvi)) i els moviments del compte no canvien: cada guardiola continua tenint només el seu «Saldo inicial», perquè els saldos i les proves que ja hi ha no es moguin.
  - Usuari 2 i els usuaris de l'equip: 0 XP, nivell 1 i cap entrada.
  - Cap guardiola del seed ha arribat a l'objectiu: totes tenen `goal_xp_awarded` a `False`.
  - Les entrades noves continuen la numeració (`xp-09`…). El comptador es reinicia amb el seed.

---

## 21. Pagaments en divisa i client premium (US-28, US-42 i US-29)

Enviar diners a un altre usuari en una divisa, des del subcompte d'aquella divisa (US-28) o des dels euros (US-42), i el límit mensual sense comissió del client premium (US-29). Tasca: T28.1 (issue #310). Les pantalles, els textos i els mockups són a les històries (`docs/us/US-28.md`, `US-42.md` i `US-29.md`); les proves d'acceptació, a [`docs/proves-multidivisa.md`](proves-multidivisa.md#us-28--pagar-en-divisa-des-del-subcompte).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T28.2 (backend) | [21.2](#212-get-apitransfersquote) sense el premium, [21.3](#213-post-apitransfers-amb-divisa) amb `source: "subaccount"`, la recepció de [21.4](#214-qui-rep-i-moviments), el límit de [21.5](#215-límit-diari-en-euros) i els avisos de [21.6](#216-avisos-a-la-bústia-simulada) |
| T42.1 (backend) | [21.3](#213-post-apitransfers-amb-divisa) amb `source: "main"`: la comissió, `QUOTE_CHANGED` i el camp `fx` del moviment ([21.4](#214-qui-rep-i-moviments)) |
| T29.1 (backend) | El client premium del seed, el límit mensual de [21.7](#217-límit-mensual-sense-comissió-del-client-premium), [21.8](#218-get-apiexchangesquote) i la comissió als moviments dels canvis ([21.4](#214-qui-rep-i-moviments)) |
| T28.3, T42.2 i T29.2 (frontend) | El selector «Divisa» d'«Enviar», els dos «Confirmar» i el resum del canvi, que criden [21.2](#212-get-apitransfersquote), [21.3](#213-post-apitransfers-amb-divisa) i [21.8](#218-get-apiexchangesquote) |

Tot és com a l'[apartat 12](#12-multidivisa-subcomptes-i-canvi-us-25-us-26-i-us-27) i a l'[apartat 13](#13-pagaments-cercar-usuaris-i-enviar-diners-us-13-i-us-14): rutes protegides ([8.2](#82-sessió)), imports enters en la unitat menor de cada divisa, els tipus fixos de [12.1](#121-divises-i-tipus-de-canvi) i el càlcul amb enters (`arrodonir(n / d)`, la meitat cap amunt).

Els exemples parteixen de l'usuari 1 després del canvi de la US-27 (CV-01): el compte principal amb `369371` (3.693,71 €) i el subcompte en dòlars `sub-01` amb `10961` (109,61 $), el saldo que surt al criteri 1 de la US-28. El destinatari és l'Izan (`usr-05`), que no té cap subcompte. Les dates d'exemple són del 28/11/2026 (`+01:00`).

> **Tipus de canvi dels exemples de les històries.** La US-28 i la US-42 calculen amb «1 € = 1,10 $» (20,00 $ → 18,18 €; 150,00 $ → 136,36 € + 2,05 € = 138,41 €). La taula fixa de [12.1](#121-divises-i-tipus-de-canvi), la que ja fan servir el backend i el frontend de la US-25 i la US-27, diu `USD` `9123` (1 $ = 0,9123 €, és a dir, 1 € ≈ 1,0961 $). Aquest apartat fa servir la taula de 12.1 i dona les xifres que en surten: 20,00 $ → 18,25 € i 150,00 $ → 136,85 € + 2,05 € = 138,90 €. La pantalla pot continuar escrivint «1 € = 1,10 $», arrodonit a dos decimals, com ja fa al resum del canvi (CVP-05). Canviar el tipus de l'USD a 1,10 exacte trencaria els exemples i els tests de la US-25 i la US-27 (109,61 $, 1.540,20 €…). El PO ho va confirmar a la PR #381: es manté la taula fixa. **[PROPOSTA — pendent de validar]** (P147)

### 21.1 Origen d'un pagament en divisa

Un pagament en divisa és un enviament de la US-14 amb una divisa triada (US-28). Sempre es cobra d'**un sol origen**, mai dels dos alhora (US-28 i US-42):

| `source` | Història | D'on surten els diners | Comissió | Compta per al límit premium |
|---|---|---|---|---|
| `"subaccount"` | US-28 | El subcompte de la divisa, l'import exacte | Cap | No (US-29) |
| `"main"` | US-42 | El compte en euros: l'import convertit més la comissió | La de la US-27, o la de [21.7](#217-límit-mensual-sense-comissió-del-client-premium) per al premium | Sí |

- **Import en euros** (`eurAmount`) d'un import `amount` en la divisa `D`: `⌈amount × rateBps[D] / 10000⌉`, la conversió de [12.1](#121-divises-i-tipus-de-canvi) **arrodonida cap amunt**, perquè el càrrec en euros mai no pagui menys del valor exacte del que qui rep rep (el saldo dels comptes i els canvi continuen amb l'arrodoniment de [12.1](#121-divises-i-tipus-de-canvi)). 20,00 $ → `1825`; 150,00 $ → `13685`; 10,00 $ → `913`. El sostre només val per al càrrec en euros; un pagament des del subcompte es queda amb l'arrodoniment de [12.1](#121-divises-i-tipus-de-canvi) (la meitat cap amunt). **[PROPOSTA — pendent de validar]** (P148, P162)
- **Comissió** d'un pagament des dels euros, en cèntims d'euro: `max(arrodonir(eurAmount × 150 / 10000), 50)`, la regla de [12.7](#127-post-apiexchanges) amb l'EUR com a origen. 150,00 $ → `205` (2,05 €), i el càrrec és `13685 + 205 = 13890` («Se't descomptaran 138,90 €»).
- La pantalla tria l'origen amb la resposta de [21.2](#212-get-apitransfersquote) i l'envia a [21.3](#213-post-apitransfers-amb-divisa). El servidor no canvia mai d'origen pel seu compte: si l'origen triat ja no en té prou, respon l'error i no envia res (US-28, criteri 9). **[PROPOSTA — pendent de validar]** (P149)
- Amb `source: "main"`, el servidor no comprova si el subcompte en tenia prou: només que l'origen triat en té prou.
- Amb `currency: "EUR"` (o sense `currency`), l'enviament és el de [13.4](#134-post-apitransfers), sense cap canvi.

### 21.2 `GET /api/transfers/quote`

Les xifres de «Enviar» i «Confirmar» d'un pagament en divisa, calculades pel servidor (US-42, criteri 7). No canvia res. **[PROPOSTA — pendent de validar]** (P150)

**Paràmetres de consulta:** `currency` (codi de [12.1](#121-divises-i-tipus-de-canvi), diferent d'`EUR`), `amount` (enter `> 0`, en la unitat menor de la divisa) i `source` (opcional, `"subaccount"` o `"main"`): fixa l'origen de la cotització en lloc de triar-lo automàticament, i el camp `source` de la resposta és el demanat, amb les xifres d'aquell origen. Sense ell, l'origen el tria el servidor com sempre. **[PROPOSTA — pendent de validar]** (P163)

**Resposta `200`:** `{ currency, amount, rateBps, eurAmount, source, subaccountBalance, commission, charge, premium }`

| Camp | Tipus | Descripció |
|---|---|---|
| `currency` | string | La divisa. |
| `amount` | integer | L'import, en la unitat menor de la divisa. |
| `rateBps` | integer | El tipus de la divisa ([12.1](#121-divises-i-tipus-de-canvi)). La pantalla el fa servir per a «1 € = … $». |
| `eurAmount` | integer | L'import en euros ([21.1](#211-origen-dun-pagament-en-divisa)), en cèntims. És el que compta per al límit diari ([21.5](#215-límit-diari-en-euros)). |
| `source` | `"subaccount"` \| `"main"` \| `null` | L'origen que toca: `"subaccount"` si el subcompte en té prou; si no, `"main"` si el compte en euros té prou per al `charge`; si no, `null` («No tens prou saldo.», US-42 criteri 2). Amb el paràmetre `source`, el demanat (P163). |
| `subaccountBalance` | integer | El saldo del subcompte de la divisa, per a «Saldo en USD: 109,61 $» (US-28, criteri 2). |
| `commission` | integer | La comissió si es paga des dels euros, en cèntims. `0` si el premium no passa el límit. `0` si `source` és `"subaccount"`. |
| `charge` | integer | `eurAmount + commission`: el «Se't descomptaran» de la US-42. La comissió és `0` si `source` és `"subaccount"`. |
| `premium` | objecte \| `null` | `null` per al client estàndard. Per al premium, `{ monthlyLimit, remainingThisMonth, overLimit }` de [21.7](#217-límit-mensual-sense-comissió-del-client-premium), calculat com si es pagués des dels euros. |

- La pantalla de la US-28 (sense la US-42) mostra «No tens prou saldo en USD.» sempre que `source` no sigui `"subaccount"`. Amb la US-42, només quan és `null` mostra «No tens prou saldo.».
- **Errors:** `currency` o `amount` falten o estan mal formats, o `currency` és `EUR` → `VALIDATION_ERROR`; l'usuari no té cap subcompte en aquesta divisa → `SUBACCOUNT_NOT_FOUND` (el selector només mostra els seus subcomptes, US-28 criteri 1); `amount ≤ 0` → `INVALID_AMOUNT`. Sense sessió, `401`.

**Petició i resposta** (150,00 $, el subcompte només té 109,61 $):

```http
GET /api/transfers/quote?currency=USD&amount=15000 HTTP/1.1
Authorization: Bearer <token>
```

```json
{
  "currency": "USD",
  "amount": 15000,
  "rateBps": 9123,
  "eurAmount": 13685,
  "source": "main",
  "subaccountBalance": 10961,
  "commission": 205,
  "charge": 13890,
  "premium": null
}
```

### 21.3 `POST /api/transfers` amb divisa

La mateixa ruta de [13.4](#134-post-apitransfers), amb tres camps nous opcionals. **[PROPOSTA — pendent de validar]** (P151, P152)

| Camp | Tipus | Descripció |
|---|---|---|
| `currency` | string | Opcional. La divisa del pagament. Sense, o amb `"EUR"`, és un enviament en euros de [13.4](#134-post-apitransfers) i els altres dos camps no s'accepten. |
| `source` | `"subaccount"` \| `"main"` | Obligatori si `currency` no és `EUR`. L'origen que mostrava «Confirmar» ([21.1](#211-origen-dun-pagament-en-divisa)). |
| `expectedCharge` | integer | Obligatori si `source` és `"main"`. El `charge` que mostrava «Confirmar» ([21.2](#212-get-apitransfersquote)), en cèntims, `≥ 1`. |

`amount` és en la unitat menor de `currency`. `toUserId` i `concept` són com a [13.4](#134-post-apitransfers).

**Ordre de les validacions.** S'aturen al primer error:

1. Format del cos (el de 13.4, més: `currency` no és un string o és buida; falta `source` o no és cap dels dos valors; falta `expectedCharge`, no és un enter o és `≤ 0`; o n'hi ha algun amb `currency` `EUR`) → `VALIDATION_ERROR`.
2. `RECIPIENT_NOT_FOUND`, com a 13.4.
3. `SELF_TRANSFER`, com a 13.4.
4. Qui envia no té cap subcompte en `currency`, també si el codi no és a la llista → `SUBACCOUNT_NOT_FOUND`.
5. `amount ≤ 0` → `INVALID_AMOUNT`.
6. Saldo de l'origen:
   - `source: "subaccount"` i `amount` més gran que el saldo del subcompte → `INSUFFICIENT_SUBACCOUNT_BALANCE` (`422`, «No tens prou saldo en USD.», US-28 criteri 4), amb `details.currency`.
   - `source: "main"` i el `charge` calculat ara més gran que el saldo en euros → `INSUFFICIENT_BALANCE` («No tens prou saldo.», US-42 criteri 2).
7. Enviat avui + `eurAmount` supera el límit diari ([21.5](#215-límit-diari-en-euros)) → `TRANSFER_LIMIT_EXCEEDED`, com a 13.5.
8. `source: "main"` i el `charge` calculat ara és diferent d'`expectedCharge` → `QUOTE_CHANGED` (`409`, «El tipus de canvi ha canviat. Revisa l'import.», US-42 criteri 7), amb `details.quote`: la resposta de [21.2](#212-get-apitransfersquote) amb les xifres noves, **re-cotitzada per a l'origen confirmat** (`source: "main"` quan el pagament era des dels euros), mai re-triada automàticament. La pantalla les pinta i no s'envia res fins que es torna a confirmar.

Si qualsevol validació falla, no es mou res. (P152)

- Amb els tipus fixos de [12.1](#121-divises-i-tipus-de-canvi), el `charge` només canvia si canvia el que li queda al premium aquest mes (un canvi o un altre pagament entremig). Els tests de `QUOTE_CHANGED` ho simulen així, o canviant la taula de tipus al test.

**Regles:**

- **Tot o res**, com a [13.4](#134-post-apitransfers): el saldo de l'origen, el del compte de qui rep, el moviment o l'entrada d'historial de cadascú i els dos avisos.
- Dos pagaments alhora des del mateix origen s'apliquen un darrere l'altre, com a 13.4.

**Resposta `201`:** `{ balance, movement, recipient, from }`

| Camp | Tipus | Descripció |
|---|---|---|
| `balance` | integer | Saldo nou del compte en euros de qui envia. Amb `source: "subaccount"` no canvia. |
| `movement` | `Movement` \| `null` | El moviment del compte en euros de qui envia ([21.4](#214-qui-rep-i-moviments)). `null` amb `source: "subaccount"`: el pagament surt a l'historial del subcompte. |
| `recipient` | `UserSummary` | Com a 13.4. |
| `from` | `Subaccount` | El compte d'origen amb el saldo nou ([12.2](#122-objecte-subaccount)): el subcompte, o `main`. La pantalla en treu el saldo del tic verd (US-28 criteri 6, US-42 criteri 4). |

Els enviaments en euros de 13.4 també porten `from` (el `main`), perquè la resposta tingui sempre la mateixa forma.

**Petició** (US-28, 20,00 $ des del subcompte):

```json
{ "toUserId": "usr-05", "amount": 2000, "concept": "Entrades del concert", "currency": "USD", "source": "subaccount" }
```

**Resposta `201`:**

```json
{
  "balance": 369371,
  "movement": null,
  "recipient": { "id": "usr-05", "name": "Izan", "username": "izanfarreny47" },
  "from": { "id": "sub-01", "currency": "USD", "balance": 8961, "isMain": false, "rateBps": 9123 }
}
```

**Petició** (US-42, 150,00 $ des dels euros):

```json
{ "toUserId": "usr-05", "amount": 15000, "currency": "USD", "source": "main", "expectedCharge": 13890 }
```

**Resposta `201`:**

```json
{
  "balance": 355481,
  "movement": {
    "id": "mov-32",
    "amount": 13890,
    "concept": "Transferència enviada",
    "date": "2026-11-28T18:00:00+01:00",
    "type": "expense",
    "icon": "transfer",
    "counterparty": "Izan",
    "status": "completed",
    "reference": "EVT-000032",
    "fx": { "currency": "USD", "amount": 15000, "rateBps": 9123 },
    "commission": 205
  },
  "recipient": { "id": "usr-05", "name": "Izan", "username": "izanfarreny47" },
  "from": { "id": "main", "currency": "EUR", "balance": 355481, "isMain": true, "rateBps": 10000 }
}
```

### 21.4 Qui rep i moviments

**Qui rep** (US-28, criteri 7; US-42, criteri 6):

- Si té un subcompte en la divisa, el rep allà, l'import exacte («+20,00 $»).
- Si no, el rep al compte en euros, l'`eurAmount` sense comissió: 20,00 $ → `1825` («+18,25 €»). Aquesta xifra és l'arrodoniment cap amunt de [21.1](#211-origen-dun-pagament-en-divisa) quan el pagament surt dels euros, i l'arrodoniment de [12.1](#121-divises-i-tipus-de-canvi) quan surt del subcompte (20,00 $ → `1825` igualment). (P162)
- Mai no se li crea cap subcompte.

**Moviments i entrades d'historial:**

| Compte | On surt | `type` | `amount` |
|---|---|---|---|
| Subcompte de qui envia (`source: "subaccount"`) | Historial del subcompte ([12.6](#126-get-apisubaccountssubaccountidmovements)) | `expense` | L'import en la divisa |
| Compte en euros de qui envia (`source: "main"`) | `GET /api/home` i `GET /api/movements` | `expense` | `charge`: l'import en euros més la comissió («−138,90 €», US-42 criteri 5) |
| Subcompte de qui rep | Historial del seu subcompte | `income` | L'import en la divisa |
| Compte en euros de qui rep | `GET /api/home` i `GET /api/movements` | `income` | `eurAmount` |

- El concepte i el `counterparty` són els de [13.4](#134-post-apitransfers): el concepte de la petició o «Transferència enviada» / «Transferència rebuda», i el nom visible de l'altra persona.
- **Entrades de l'historial d'un subcompte** ([12.6](#126-get-apisubaccountssubaccountidmovements)): guanyen el camp `counterparty` (string \| `null`), el nom visible de l'altra persona, perquè l'historial mostri «−20,00 $» amb el nom i el concepte (US-28, criteri 8). Les entrades dels canvis el tenen a `null`. **[PROPOSTA — pendent de validar]** (P153)
- **`Movement`** ([apartat 3](#3-objecte-movement)) guanya dos camps opcionals, `null` a tots els moviments d'abans. **[PROPOSTA — pendent de validar]** (P154)

  | Camp | Tipus | Notes |
  |---|---|---|
  | `fx` | `{ currency, amount, rateBps }` \| `null` | La divisa, l'import en la divisa i el tipus d'un moviment en euros que ve d'una altra divisa: un pagament des dels euros, un pagament rebut en euros o un canvi amb el compte en euros. La pantalla en fa «150,00 $ · 1 € = … $» (US-42, criteri 5). |
  | `commission` | integer \| `null` | La comissió en cèntims d'euro inclosa a l'`amount`. `0` si el premium no n'ha pagat; `null` si no n'hi ha cap a aplicar. La pantalla només mostra «Comissió: 2,05 €» si és més gran que 0 (US-42 criteri 5, US-29 criteri 6). |

- Els moviments d'un canvi ([12.8](#128-moviments-dun-canvi-i-efecte-sobre-altres-rutes)) al compte en euros també porten `fx` (la divisa de l'altre compte i el seu import). Si l'EUR n'és l'origen, porten `commission`; si n'és el destí, `commission: null`, perquè la comissió es paga en la divisa d'origen.
- Les entrades de l'historial d'un subcompte que és l'origen d'un canvi guanyen també `commission` (en la unitat menor de la divisa), perquè la US-29 (criteri 6) demana veure-la «als moviments». **[PROPOSTA — pendent de validar]** (P154)

### 21.5 Límit diari en euros

- El límit d'enviament de [13.5](#135-límit-diari-denviament) (1.000,00 € al dia) suma l'**`eurAmount`** de cada pagament en divisa, sense la comissió, i l'import dels enviaments en euros (US-28, criteri 5). 20,00 $ compten `1825`. **[PROPOSTA — pendent de validar]** (P155)
- `GET /api/transfers/limit` no canvia de forma: el `remainingToday` ja descompta els pagaments en divisa. Després dels 20,00 $ de l'exemple, `98175`.
- La pantalla compara el `eurAmount` de [21.2](#212-get-apitransfersquote) amb el `remainingToday` per mostrar «Has superat el límit diari de 1.000,00 €.» abans de confirmar.

### 21.6 Avisos a la bústia simulada

Els mateixos missatges de [13.7](#137-avisos-a-la-bústia-simulada), amb l'import en la divisa del pagament i el format de la pantalla (el símbol al final, i el ien sense decimals):

| `type` | A qui | `text` (exemple de 21.3) |
|---|---|---|
| `transfer_sent` | Qui envia | «Has enviat 20,00 $ a Izan.» |
| `transfer_received` | Qui rep | «Usuari demo t'ha enviat 20,00 $: Entrades del concert.» |

- Qui rep veu l'import en la divisa del pagament encara que el rebi en euros (US-28, criteri 7). **[PROPOSTA — pendent de validar]** (P156)

### 21.7 Límit mensual sense comissió del client premium

| Límit | Valor | Equivalent |
|---|---|---|
| Import en euros sense comissió per mes natural de Madrid | `500000` | 5.000,00 € |

- **Què hi compta** (US-29): l'import en euros de cada canvi ([12.7](#127-post-apiexchanges)) i de cada pagament des dels euros ([21.3](#213-post-apitransfers-amb-divisa)) del client premium. L'import en euros d'un canvi és `amount` si l'origen és l'EUR, i `arrodonir(amount × rateBps[origen] / 10000)` si no. Els pagaments des d'un subcompte no hi compten. Compta l'import sencer, també la part que passa el límit.
- **El mes** comença el dia 1 a les 00:00 de `Europe/Madrid` ([apartat 1](#què-vol-dir-avui)).
- **Comissió** d'una operació amb import en euros `E`, quan al mes li queden `R` sense comissió:
  - `E ≤ R`: `0`.
  - `R = 0`: la comissió normal ([12.7](#127-post-apiexchanges) o [21.1](#211-origen-dun-pagament-en-divisa)).
  - Si no, la part que passa el límit és `E − R` (en euros), i la comissió és l'1,5 % d'aquesta part amb el mínim de l'origen: `max(arrodonir(base × 150 / 10000), mínim[origen])`, on `base` és `E − R` si l'origen és l'EUR, i `arrodonir(amount × (E − R) / E)` en la unitat menor de l'origen si no.
  - Exemple de la US-29: ha canviat 4.900 € aquest mes i ara en canvia 300 € → `R = 10000`, la part que passa és `20000` i la comissió, `300` (3,00 €).
  - **[PROPOSTA — pendent de validar]** (P157)
- **L'objecte `premium`** de [21.2](#212-get-apitransfersquote) i [21.8](#218-get-apiexchangesquote): `{ monthlyLimit, remainingThisMonth, overLimit }`, tots en cèntims d'euro. `monthlyLimit` és `500000`; `remainingThisMonth`, el que li quedarà **després** de l'operació, ja calculat perquè la pantalla no faci el càlcul (`R − E`, mai menys de `0`); `overLimit`, la part de l'operació que passa el límit (`0` si no en passa). Amb aquests valors la pantalla escriu «Et queden X € sense comissió aquest mes» si `overLimit` és `0` i, si no, només «Passes el límit en X €: només pagues comissió d'aquesta part» (US-29, criteris 3 i 4). Exemple del PO a la PR #381: ha canviat 4.000 € aquest mes i ara en canvia 300 € → «Et queden 700,00 € sense comissió aquest mes» (`remainingThisMonth: 70000`). **[PROPOSTA — pendent de validar]** (P158)
- El client estàndard no té límit: sempre paga la comissió normal i el seu `premium` és `null` (US-29, criteri 7).
- **Model intern:** `User` guanya el camp `plan` (`"standard"` o `"premium"`, per defecte `"standard"`). Cada canvi i cada pagament des dels euros desa el seu import en euros, i el límit suma els del mes de l'usuari, com el límit diari suma els `transfer_out` d'avui ([13.9](#139-model-intern)). El càlcul de la comissió amb el límit va al mòdul de divises de [12.11](#1211-model-intern-de-multidivisa).
- **Seed:** un usuari nou, l'usuari 9 (`usr-09`), «Client premium», `premium@evolt.test`, `@premium`, telèfon `+34611223309`, `plan: "premium"`, el compte principal amb `1000000` (10.000,00 €), sense subcomptes, sense moviments i sense res gastat del límit. Surt a la cerca i a la llista inicial de [13.2](#132-get-apiusers), després d'Alicia. Els usuaris 1 a 8 són `"standard"`, i per això els exemples i els tests de la US-27 no canvien. **[PROPOSTA — pendent de validar]** (P159)

### 21.8 `GET /api/exchanges/quote`

El resum del canvi (US-27) calculat pel servidor, perquè la comissió del premium depèn del que ja ha canviat aquest mes (US-29, criteri 8). No canvia res. **[PROPOSTA — pendent de validar]** (P160)

**Paràmetres de consulta:** `fromCurrency`, `toCurrency` i `amount`, els de [12.7](#127-post-apiexchanges).

**Resposta `200`:** `{ amount, commission, charge, received, premium }`: `charge` és `amount + commission`, en la unitat menor de l'origen; `premium`, l'objecte de [21.7](#217-límit-mensual-sense-comissió-del-client-premium) o `null`.

- Els errors són els de [12.7](#127-post-apiexchanges) fins al pas 5 (`VALIDATION_ERROR`, `SAME_CURRENCY`, `SUBACCOUNT_NOT_FOUND`, `INVALID_AMOUNT` i `AMOUNT_TOO_SMALL`). El saldo no es comprova: la pantalla ja el té.
- `POST /api/exchanges` torna a calcular-ho tot. Si el límit ha canviat entremig, aplica el que toca, sense cap error, i la resposta porta la `commission` cobrada (US-29, criteri 8). La resposta de 12.7 guanya també el camp `premium`.

```json
{
  "amount": 30000,
  "commission": 300,
  "charge": 30300,
  "received": 32884,
  "premium": { "monthlyLimit": 500000, "remainingThisMonth": 0, "overLimit": 20000 }
}
```

L'exemple és el del client premium de la US-29: 300 € a dòlars després d'haver-ne canviat 4.900 €.

### 21.9 Errors

Els codis són a la taula de l'[apartat 5](#taula-de-codis). El frontend decideix a partir del `code`.

| `code` | HTTP | Ruta | Quan |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | `GET /api/transfers/quote`, `POST /api/transfers`, `GET /api/exchanges/quote` | Paràmetres o cos mal formats |
| `SUBACCOUNT_NOT_FOUND` | 404 | `GET /api/transfers/quote`, `POST /api/transfers` | Qui envia no té cap subcompte en la divisa |
| `INVALID_AMOUNT` | 422 | `GET /api/transfers/quote`, `POST /api/transfers` | `amount ≤ 0` |
| `INSUFFICIENT_SUBACCOUNT_BALANCE` | 422 | `POST /api/transfers` | Amb `source: "subaccount"`, l'import supera el saldo del subcompte. `details: { currency }` |
| `INSUFFICIENT_BALANCE` | 422 | `POST /api/transfers` | Amb `source: "main"`, el càrrec supera el saldo en euros |
| `TRANSFER_LIMIT_EXCEEDED` | 422 | `POST /api/transfers` | Enviat avui + `eurAmount` > `100000` |
| `QUOTE_CHANGED` | 409 | `POST /api/transfers` | Amb `source: "main"`, el càrrec ja no és l'`expectedCharge`. `details: { quote }` |

Textos de les pantalles, en vermell:

| `code` | Text |
|---|---|
| `INSUFFICIENT_SUBACCOUNT_BALANCE` | «No tens prou saldo en USD.», amb el codi de `details.currency` (US-28) |
| `INSUFFICIENT_BALANCE` | «No tens prou saldo.» (P85, US-42) |
| `TRANSFER_LIMIT_EXCEEDED` | «Has superat el límit diari de 1.000,00 €.» (US-14, US-28) |
| `QUOTE_CHANGED` | «El tipus de canvi ha canviat. Revisa l'import.» (US-42) |
| Error del servidor o de xarxa | Els de la US-28 i la US-42, criteri 10 i 8 (ja existeixen) |

- `INSUFFICIENT_SUBACCOUNT_BALANCE` és un codi nou i no `INSUFFICIENT_BALANCE`, perquè la US-28 en demana un text diferent i el text únic de la P85 continua valent per a tota la resta. **[PROPOSTA — pendent de validar]** (P161)

---

## 22. Perfil, contrasenya i notificacions (US-36, US-37 i US-38)

Editar el nom visible i canviar l'email o el telèfon amb un codi (US-36), canviar la contrasenya amb l'actual (US-37) i triar quins avisos arriben a la bústia (US-38). Tasca: T36.1 (issue #347). Les pantalles, els textos i els mockups són a les històries (`docs/us/US-36.md`, `US-37.md` i `US-38.md`); les proves d'acceptació, a [`docs/proves-perfil.md`](proves-perfil.md).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T36.2 (backend, #348) | [22.1](#221-objecte-profile-i-get-apiprofile), [22.2](#222-post-apiprofile), [22.3](#223-post-apiprofileidentifiercode) i [22.4](#224-post-apiprofileidentifier) |
| T37.1 (backend, #351) | [22.5](#225-post-apiprofilepassword) |
| T38.1 (backend, #354) | [22.6](#226-preferències-de-notificacions) i [22.7](#227-quins-avisos-filtra-cada-preferència) |
| T36.3, T37.2 i T38.2 (frontend, #349, #352 i #355) | «Editar el perfil», «Canviar la contrasenya» i «Notificacions», que criden aquestes rutes |

Totes les rutes són **protegides** ([8.2](#82-sessió)): sense sessió, `401 UNAUTHENTICATED`. Com a la resta de l'API, només fan servir `GET` i `POST`, perquè el CORS i l'`apiClient` no n'admeten d'altres ([12.5](#125-post-apisubaccountssubaccountiddelete)).

Els exemples són de l'usuari 1 del seed (`usr-01`, «Usuari demo», `demo@evolt.test`, contrasenya `Evolt2026`, [13.9](#139-model-intern)).

### 22.1 Objecte `Profile` i `GET /api/profile`

Les dades que mostren «Editar el perfil» i l'avatar d'inicials (US-36, criteri 1). Fins ara cap ruta donava les dades de l'usuari de la sessió. (P162)

| Camp | Tipus | Notes |
|---|---|---|
| `id` | string | El mateix `usr-01` de l'`UserSummary` ([13.1](#131-objecte-usersummary)). |
| `name` | string \| `null` | Nom visible. `null` si no en té (els que es registren a la US-01): llavors l'avatar fa servir les inicials de l'`@usuari` (US-36, casos especials). |
| `username` | string | L'`@usuari`, sense l'`@`. No es pot editar. |
| `identifier` | string | L'email o el telèfon amb què s'entra, normalitzat ([8.3](#83-identificador-email-o-telèfon)). |
| `identifierType` | `"email"` \| `"phone"` | Diu a la pantalla si ha d'escriure «Email actualitzat.» o «Telèfon actualitzat.» (US-36, criteri 6). |

**Resposta `200`:** el `Profile`.

```http
GET /api/profile HTTP/1.1
Authorization: Bearer <token>
```

```json
{
  "id": "usr-01",
  "name": "Usuari demo",
  "username": "demo",
  "identifier": "demo@evolt.test",
  "identifierType": "email"
}
```

- Mai hi surten la contrasenya, el hash ni cap codi.
- `GET /api/profile` no canvia res. Només pot respondre `401` i `500 INTERNAL_ERROR`.

### 22.2 `POST /api/profile`

Desa el nom visible («Desar», US-36, criteris 2 i 3). (P163)

**Cos de la petició:** `{ name }`

| Camp | Tipus | Notes |
|---|---|---|
| `name` | string | El nom nou. Es treuen els espais del principi i del final abans de validar-lo i de desar-lo. |

**Ordre de les validacions.** S'aturen al primer error:

1. Format: falta `name`, no és un string o, sense els espais dels extrems, passa de **40 caràcters** → `422 VALIDATION_ERROR`. La pantalla no deixa escriure més de 40 caràcters a «Nom visible» (`maxlength`) i no mostra cap missatge (decisió del PO a la PR #382).
2. Buit o només espais → `422 INVALID_NAME`, «El nom no pot estar buit.».

**Resposta `200`:** el `Profile` amb el nom nou. Desar el mateix nom que ja hi havia respon `200` i no canvia res (la pantalla ja desactiva «Desar», criteri 2).

```http
POST /api/profile HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "  Huabin Fu "
}
```

```json
{
  "id": "usr-01",
  "name": "Huabin Fu",
  "username": "demo",
  "identifier": "demo@evolt.test",
  "identifierType": "email"
}
```

**On surt el nom nou** (US-36, criteri 3). (P164)

- Des d'ara, a tot el que es llegeix en el moment: el `Profile`, l'`UserSummary` de la cerca i del destinatari ([13.1](#131-objecte-usersummary)), els moviments i les sol·licituds noves i els avisos nous de la bústia. A l'exemple, la cerca de la US-13 dels altres usuaris troba «Huabin Fu» i l'avatar passa de «UD» a «HF».
- Els moviments i els missatges **que ja existien** es queden amb el nom que tenien, perquè el backend desa el nom de l'altra persona quan crea el moviment (`counterparty`, [13.4](#134-post-apitransfers)) i un moviment no canvia després de fet, com en un extracte bancari. El criteri 3 vol dir tot el que es llegeix en el moment (Inici, la cerca de la US-13) i el que es crea a partir d'ara (decisió del PO a la PR #382).
- Canviar el nom no tanca cap sessió.

### 22.3 `POST /api/profile/identifier/code`

Demana el codi per canviar l'email o el telèfon («Enviar codi» i «Envia'm un codi nou», US-36, criteris 4 i 5). (P165)

**Cos de la petició:** `{ identifier }`, la dada nova (email o telèfon, [8.3](#83-identificador-email-o-telèfon)).

**Ordre de les validacions.** S'aturen al primer error:

1. Format: falta el camp o l'`identifier` no és vàlid → `422 VALIDATION_ERROR`.
2. Un cop normalitzat, és el meu `identifier` → `422 SAME_IDENTIFIER`, «Aquest ja és el teu email o telèfon.».
3. És l'`identifier` d'un altre compte, pendent o actiu, o el telèfon (`phone`) d'un altre usuari ([13.9](#139-model-intern)) → `409 ALREADY_REGISTERED`, «Aquest email o telèfon ja té un compte.». Amb el telèfon, perquè dos usuaris no puguin tenir el mateix telèfon a la cerca de la US-13. (P166)

**Resposta `200`:** `{ identifier }`, la dada nova normalitzada, que «Verifica'l» mostra.

**Efectes:**

- Es genera un codi de 6 xifres per a aquesta dada nova i es deixa a la bústia simulada **a la dada nova**, mai a l'antiga: un missatge `verification_code`, amb el mateix text i el mateix `code` de [8.12](#812-get-apidevoutbox), pel canal de la dada nova (`email` o `sms`).
- Les regles són les de la US-02 ([8.1](#81-límits-de-temps-i-dintents)): caduca als 10 minuts i el 5è codi incorrecte el bloqueja.
- Cada usuari té com a màxim **un canvi pendent**. Tornar a cridar la ruta («Envia'm un codi nou», o una altra dada) substitueix el codi anterior: l'anterior deixa de servir, el comptador d'intents torna a zero i els 10 minuts tornen a començar.
- Encara no canvia res del compte: fins que no es verifica el codi, s'entra amb la dada antiga (criteri 7).

```http
POST /api/profile/identifier/code HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{
  "identifier": "Usuari.Demo@Evolt.test"
}
```

```json
{
  "identifier": "usuari.demo@evolt.test"
}
```

### 22.4 `POST /api/profile/identifier`

Comprova el codi i canvia l'email o el telèfon («Verifica'l», US-36, criteris 5 a 7). (P167)

**Cos de la petició:** `{ identifier, code }`, la mateixa dada nova de [22.3](#223-post-apiprofileidentifiercode) i el codi de 6 xifres (string, com a [8.6](#86-post-apiauthverify)).

**Ordre de les validacions.** S'aturen al primer error. És el mateix ordre que [8.6](#86-post-apiauthverify):

1. Format: falta un camp, l'`identifier` no és vàlid o `code` no són exactament 6 xifres → `422 VALIDATION_ERROR`. No compta com a intent.
2. No hi ha cap canvi pendent de l'usuari cap a aquest `identifier` (normalitzat) → `422 INVALID_CODE`. No compta com a intent.
3. El codi ja ha rebut 5 codis incorrectes → `429 TOO_MANY_ATTEMPTS`, encara que ara sigui correcte.
4. El codi ha caducat → `422 CODE_EXPIRED`. No compta com a intent.
5. El codi no és correcte → suma un intent. Si és el 5è → `429 TOO_MANY_ATTEMPTS`; si no → `422 INVALID_CODE`.
6. Mentrestant, un altre compte s'ha quedat aquesta dada → `409 ALREADY_REGISTERED`. El codi deixa de servir.

`INVALID_CODE` i `CODE_EXPIRED` porten el text de la US-02, «El codi no és correcte o ha caducat.», i `TOO_MANY_ATTEMPTS`, «Has fet massa intents. Demana un codi nou.» ([8.14](#814-textos-dels-errors-daccés)).

**Resposta `200`:** el `Profile` amb la dada nova. Amb `identifierType` la pantalla escriu «Email actualitzat.» o «Telèfon actualitzat.».

```json
{
  "id": "usr-01",
  "name": "Usuari demo",
  "username": "demo",
  "identifier": "usuari.demo@evolt.test",
  "identifierType": "email"
}
```

**Efectes** (criteri 6 i casos especials). (P168)

- `identifier` i `identifier_type` canvien, i el codi deixa de servir. Des d'ara s'entra amb la dada nova; amb l'antiga, el login respon `401 INVALID_CREDENTIALS` com amb qualsevol dada que no existeix ([8.8](#88-post-apiauthlogin)).
- **Cap sessió es tanca**, tampoc la dels altres dispositius.
- Si la dada nova és un telèfon, també passa a ser el `phone` de l'usuari (el de la cerca de la US-13). Si és un email, el `phone` no canvia.
- La contrasenya, el comptador d'errors de login i el bloqueig no canvien.
- Amb 5 codis incorrectes, la dada antiga continua funcionant (criteri 7): només cal demanar un codi nou.

### 22.5 `POST /api/profile/password`

Canvia la contrasenya amb l'actual («Canviar la contrasenya», US-37). (P169)

**Cos de la petició:** `{ currentPassword, newPassword }`

| Camp | Tipus | Notes |
|---|---|---|
| `currentPassword` | string | La contrasenya actual. |
| `newPassword` | string | La nova ([8.4](#84-política-de-contrasenya)). |

«Repeteix la contrasenya nova» només existeix a la pantalla: el frontend comprova que coincideixen («Les contrasenyes no coincideixen», sense punt final) i **no** l'envia, com al registre ([8.5](#85-post-apiauthregister)).

**Ordre de les validacions.** S'aturen al primer error:

1. Format: falta un camp, un tipus no és correcte o alguna de les dues passa de 72 bytes → `422 VALIDATION_ERROR`. No compta com a intent.
2. La nova no compleix la política → `422 WEAK_PASSWORD`, «La contrasenya ha de tenir 8 caràcters, una majúscula i un número.». No compta com a intent: la mateixa comprovació també es fa a la pantalla (US-37, casos especials).
3. L'actual no és correcta → suma un error ([més avall](#errors-seguits-de-la-contrasenya-actual)) i respon `422 WRONG_CURRENT_PASSWORD`, «La contrasenya actual no és correcta.». La pantalla buida la casella «Contrasenya actual» (criteri 4).
4. La nova és igual que l'actual → `422 SAME_PASSWORD`, «La contrasenya nova ha de ser diferent de l'actual.». L'actual era correcta, així que el comptador d'errors torna a zero.

La comprovació de «igual que l'actual» va després de l'actual perquè només té sentit si l'actual és correcta.

**Resposta `200`:** `{ status }`, amb `status` sempre `"ok"`.

**Efectes** (criteris 6 i 7). (P170)

- La contrasenya canvia (es desa el hash nou amb bcrypt) i el comptador d'errors de la contrasenya actual torna a zero.
- **Aquesta sessió continua oberta i es tanquen totes les altres** de l'usuari. És la diferència amb la recuperació de la US-04 ([8.11](#811-post-apiauthreset-password)), que les tanca totes.
- Es deixa a la bústia simulada un missatge `password_changed` a l'`identifier` de l'usuari, amb el text del criteri 7: «La contrasenya d'Evolt s'ha canviat. Si no has estat tu, recupera-la amb «He oblidat la contrasenya».». Sense `code` ni `link`.
- El comptador d'errors de login i el bloqueig del login ([8.8](#88-post-apiauthlogin)) no canvien.

```http
POST /api/profile/password HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{
  "currentPassword": "Evolt2026",
  "newPassword": "Platja2026"
}
```

```json
{
  "status": "ok"
}
```

#### Errors seguits de la contrasenya actual

US-37, criteri 5 i casos especials. (P171)

- Cada `WRONG_CURRENT_PASSWORD` suma 1 a un comptador de l'usuari, **diferent** del dels errors de login: equivocar-se aquí no bloqueja el login, i al revés.
- El comptador torna a zero quan l'actual és correcta (també amb `SAME_PASSWORD`) i quan la contrasenya canvia per qualsevol via (aquí o amb l'enllaç de la US-04).
- El **5è error seguit** tanca la sessió d'aquest token, posa el comptador a zero i respon `401 TOO_MANY_PASSWORD_ATTEMPTS`, «La sessió s'ha tancat per massa intents.». La pantalla torna a «Inicia sessió», com amb qualsevol `401`. Les altres sessions i la contrasenya no canvien, i no es bloqueja el compte.
- A «Inicia sessió» surt aquest text, «La sessió s'ha tancat per massa intents.», com ja surt «La sessió s'ha tancat per inactivitat.» amb `SESSION_EXPIRED` (decisió del PO a la PR #382).

### 22.6 Preferències de notificacions

Un interruptor per tipus d'avís, desat al servidor (US-38, criteris 1 a 8). (P172)

**Objecte `NotificationPreferences`:**

| Camp | Tipus | Interruptor de la US-38 |
|---|---|---|
| `payments` | boolean | «Pagaments» |
| `requests` | boolean | «Sol·licituds» |
| `savings` | boolean | «Estalvi» |
| `budgets` | boolean | «Pressupostos» |

- «Seguretat» no hi és: sempre està activada i no té interruptor (criteri 3).
- Un usuari nou, i tots els del seed, els tenen **tots a `true`** (criteri 4).
- Les quatre claus hi són sempre.

#### `GET /api/profile/notifications`

**Resposta `200`:** les `NotificationPreferences`. No canvia res.

```json
{
  "payments": true,
  "requests": true,
  "savings": true,
  "budgets": true
}
```

#### `POST /api/profile/notifications`

Desa un o més interruptors (criteri 5: cada toc es desa sol, sense botó «Desar»). (P173)

**Cos de la petició:** un objecte amb **una o més** de les quatre claus, cadascuna amb un boolean. Les que no hi són no canvien.

- Cos buit (`{}`), una clau que no és cap de les quatre (també `security`) o un valor que no és boolean → `422 VALIDATION_ERROR`, i no canvia res.
- **Resposta `200`:** les `NotificationPreferences` senceres, ja desades.
- La pantalla mostra «Preferències desades.» en rebre el `200`; amb qualsevol error, l'interruptor torna on era i surt «No s'han pogut desar les preferències. Torna-ho a provar.» (criteri 8).
- Les preferències són de l'usuari, no de la sessió: no canvien en tancar la sessió ni des d'un altre dispositiu (criteri 7).

```http
POST /api/profile/notifications HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{
  "requests": false
}
```

```json
{
  "payments": true,
  "requests": false,
  "savings": true,
  "budgets": true
}
```

### 22.7 Quins avisos filtra cada preferència

Cada missatge de la bústia simulada ([8.12](#812-get-apidevoutbox)) és d'un tipus de la US-38. Si el tipus està desactivat per a qui l'ha de rebre, el missatge **no es desa** a la bústia; els que ja hi eren es queden (criteri 6). (P174)

| Preferència | `type` dels missatges | On es defineixen |
|---|---|---|
| `payments` | `transfer_sent`, `transfer_received`, `incoming_transfer` | [13.7](#137-avisos-a-la-bústia-simulada); `incoming_transfer`, a la US-12 (apartat 16, a la seva branca) |
| `requests` | `money_request`, `money_request_rejected` | [14.6](#146-avís-a-la-bústia-simulada); `money_request_rejected`, a la US-40 (apartat 15) |
| `savings` | `auto_contribution_failed`, `auto_contribution_paused`, `pot_invitation`, `pot_invitation_rejected` | US-21 (apartat 19, PR #379); les invitacions, a la US-32 ([23.9](#239-avisos-a-la-bústia-simulada)) |
| `budgets` | `budget_warning`, `budget_exceeded` | US-35 (apartat 18, PR #377) |
| Seguretat (sempre) | `verification_code`, `account_locked`, `password_reset`, `password_changed` | [8.12](#812-get-apidevoutbox) i [22.5](#225-post-apiprofilepassword) |

- **Desactivar un tipus només canvia la bústia** (casos especials): la sol·licitud surt igual a «Sol·licituds rebudes» de la US-16, el moviment es fa igual, i els avisos +XP de la US-23, que són dins de l'app, no en depenen. Exemple de la US-38: amb `requests: false`, si l'Izan em demana 12,00 €, la sol·licitud existeix però no arriba «Izan et demana 12,00 €: …».
- El codi de canvi d'email o telèfon de [22.3](#223-post-apiprofileidentifiercode) és un `verification_code`: sempre arriba.
- El backend ho decideix **en un sol lloc**, `services/notifications.py`, que ja és l'únic que escriu a la bústia: cada tipus té la seva preferència i, abans de desar un missatge, es mira la de qui el rep.
- Un tipus de missatge nou ha de dir a quina preferència va, al seu apartat i en aquesta taula. Sense preferència, és de seguretat.

### 22.8 Errors

Codis nous (P175):

| `code` | HTTP | Quan | `message` |
|---|---|---|---|
| `INVALID_NAME` | 422 | El nom visible és buit o només té espais ([22.2](#222-post-apiprofile)) | «El nom no pot estar buit.» |
| `SAME_IDENTIFIER` | 422 | La dada nova és el meu email o telèfon ([22.3](#223-post-apiprofileidentifiercode)) | «Aquest ja és el teu email o telèfon.» |
| `WRONG_CURRENT_PASSWORD` | 422 | La contrasenya actual no és correcta ([22.5](#225-post-apiprofilepassword)) | «La contrasenya actual no és correcta.» |
| `SAME_PASSWORD` | 422 | La contrasenya nova és igual que l'actual | «La contrasenya nova ha de ser diferent de l'actual.» |
| `TOO_MANY_PASSWORD_ATTEMPTS` | 401 | 5è error seguit de la contrasenya actual: la sessió s'ha tancat ([22.5](#errors-seguits-de-la-contrasenya-actual)) | «La sessió s'ha tancat per massa intents.» |

Cap porta `details`. També surten, amb el significat i el text de sempre: `VALIDATION_ERROR`, `ALREADY_REGISTERED`, `INVALID_CODE`, `CODE_EXPIRED`, `TOO_MANY_ATTEMPTS` i `WEAK_PASSWORD` ([8.14](#814-textos-dels-errors-daccés)), `UNAUTHENTICATED` i `SESSION_EXPIRED` sense sessió, i `500 INTERNAL_ERROR`. Els errors de servidor i de xarxa surten sota el botó amb els textos de sempre (US-36 i US-37, criteri 9).

```json
{
  "code": "WRONG_CURRENT_PASSWORD",
  "message": "La contrasenya actual no és correcta."
}
```

### 22.9 Fora de l'abast

- Foto, adreça, nom legal i data de naixement: l'app no els desa (decisió del PO, 26/11). L'avatar sempre són les inicials.
- Editar l'`@usuari` ([13.9](#139-model-intern)).
- Un límit de reenviaments del codi de canvi d'email o telèfon: com a la US-02, no n'hi ha.

### 22.10 Model intern

Aquest apartat és per al backend. El frontend no en depèn. (P176)

| Model | Camps nous | Notes |
|---|---|---|
| `User` | `failed_password_changes` (int, `0`), `notification_preferences` (les quatre claus de [22.6](#226-preferències-de-notificacions), totes `True`) | Un usuari nou els rep amb aquests valors en registrar-se. |
| `IdentifierChangeCode` | `user_id`, `new_identifier`, `new_identifier_type`, `code`, `created_at`, `failed_attempts` | Com a màxim un per usuari ([22.3](#223-post-apiprofileidentifiercode)). El codi es genera amb `secrets`, com el de [8.13](#813-model-intern-de-laccés). |

- Cada repositori nou o ampliat té la versió en memòria i la de Firestore, amb els mateixos mètodes.
- **Amb Firestore:** col·lecció `identifier_change_codes`, un document per usuari. Els camps nous de `User` van al document de `users`.
- **Canviar l'identificador** és una **transacció** (en memòria, el mateix pany): es comprova que la dada nova continua lliure, s'esborra el document antic de `user_identifiers`, es crea el nou, es canvia l'usuari i s'esborra el codi. Així dos usuaris no es poden quedar la mateixa dada encara que verifiquin alhora.
- **Canviar la contrasenya** també és una transacció: el hash nou, el comptador a zero, tancar les altres sessions i el missatge de la bústia.
- `POST /api/dev/reset` torna tot al seed: preferències totes a `true`, comptadors a zero i cap canvi d'identificador pendent.

---

## 23. Guardioles compartides (US-32)

Crear una guardiola amb altres usuaris, acceptar o rebutjar la invitació, aportar i retirar cadascú el que és seu, i abandonar-la. Tasca: T32.1 (issue #333). Les pantalles, els textos i els mockups són a la història (`docs/us/US-32.md`); les proves d'acceptació, a [`docs/proves-estalvi.md`](proves-estalvi.md#us-32--guardiola-compartida).

| Tasca | Què implementa d'aquest apartat |
|---|---|
| T32.2 (backend) | [23.1](#231-camps-nous-de-pot) a [23.9](#239-avisos-a-la-bústia-simulada) i el model de [23.12](#2312-model-intern) |
| T32.3 (frontend) | «Compartida» i «Convidar» a «Nova guardiola», la invitació a «Guardioles», la llista «Aportacions» del detall, el límit de «Retirar» i «Abandonar la guardiola», amb els textos de [23.10](#2310-errors) |

Tot és com als apartats [9](#9-guardioles-us-17-i-us-18) i [11](#11-guardioles-retirar-i-progrés-us-19-i-us-20): rutes protegides ([8.2](#82-sessió)), imports en cèntims enters, dates ISO 8601 amb el desplaçament de Madrid i claus en camelCase. Les guardioles normals funcionen igual que abans: només guanyen els camps de [23.1](#231-camps-nous-de-pot), amb els valors d'una guardiola que no és compartida. **[PROPOSTA — pendent de validar]**

**Exemple de tot l'apartat**, el de la història (US-32, casos especials). Rellotge a T0 = `2026-11-03T10:00:00+01:00`, des del seed:

1. L'usuari 1 (`Usuari demo`) crea «Viatge a Lisboa», amb objectiu `120000` (1.200,00 €), i convida Izan (`usr-05`), Alicia (`usr-03`) i Martí (`usr-08`). És `pot-04`, la primera guardiola nova ([9.8](#98-model-intern-de-lestalvi)).
2. Izan i Alicia accepten, en aquest ordre. Martí no respon.
3. Els usuaris 3 a 8 tenen el compte a `0` ([13.9](#139-model-intern)): Izan recarrega `15000` (`mov-31`) i Alicia `10000` (`mov-32`).
4. L'usuari 1 hi aporta `20000` (`mov-33`), Izan `15000` (`mov-34`) i Alicia `10000` (`mov-35`). Total: `45000` (450,00 €, 38 %).

### 23.1 Camps nous de `Pot`

L'objecte `Pot` ([9.1](#91-objecte-pot) i [11.1](#111-progrés-de-pot)) guanya quatre camps, a totes les respostes que porten una guardiola. **[PROPOSTA — pendent de validar]** (P177)

| Camp | Tipus | Notes |
|---|---|---|
| `shared` | boolean | `true` si és compartida, amb l'etiqueta «Compartida» (criteri 3). Es decideix en crear-la i no canvia mai (US-32, casos especials). |
| `isCreator` | boolean | `true` si l'usuari de la sessió l'ha creada. En una guardiola normal, sempre `true`. Només qui no l'ha creada té «Abandonar la guardiola» (criteris 7 i 8). |
| `myContribution` | integer \| `null` | El que hi ha aportat l'usuari de la sessió, en cèntims: les seves aportacions menys les seves retirades, mai negatiu. És el màxim que pot retirar («Pots retirar fins a 200,00 €», criteri 6) i el que recupera si l'abandona (criteri 7). `null` en una guardiola normal. |
| `members` | `PotMember[]` \| `null` | Els membres i els convidats pendents ([23.2](#232-objecte-potmember)), per a la llista «Aportacions» del detall (criteri 4). `null` en una guardiola normal. |

- `balance` és el total de la guardiola, el de tots els membres. `percentage` i `goalStatus` es calculen amb aquest total, com a [11.1](#111-progrés-de-pot): `45000` de `120000` és el 38 % (37,5, amb els mitjos cap amunt).
- La suma dels `contributed` dels membres és sempre el `balance`.
- Una guardiola normal surt amb `shared: false`, `isCreator: true`, `myContribution: null` i `members: null`.

### 23.2 Objecte `PotMember`

Una fila de la llista «Aportacions»: les inicials, el nom i el que ha aportat (criteri 4). **[PROPOSTA — pendent de validar]** (P178)

| Camp | Tipus | Notes |
|---|---|---|
| `user` | `UserSummary` | El membre o el convidat ([13.1](#131-objecte-usersummary)): `id`, `name` i `username`. Les inicials les calcula el frontend, com a la cerca. |
| `status` | `"member"` \| `"pending"` | `"pending"` mentre el convidat no ha respost: la fila diu «Pendent» i 0,00 €. |
| `contributed` | integer | El que hi ha aportat, en cèntims, amb les seves retirades restades. `0` als pendents. |
| `isCreator` | boolean | `true` a qui l'ha creada. |
| `isMe` | boolean | `true` a l'usuari de la sessió: la pantalla hi escriu «Jo» en lloc del nom (mockup `US-32-detall`). |

- **Ordre:** primer qui l'ha creada, després els membres en l'ordre en què han acceptat, i al final els pendents en l'ordre en què se'ls ha convidat. A l'exemple: usuari 1, Izan, Alicia i Martí (pendent), com al mockup `US-32-detall`.
- Qui rebutja la invitació o abandona la guardiola ja no hi surt.
- D'un altre membre només hi surten l'`UserSummary` i el que ha aportat a aquesta guardiola, mai el saldo ni cap altra dada.

### 23.3 Crear una guardiola compartida

`POST /api/pots` ([9.3](#93-post-apipots)) accepta dos camps nous (criteris 1 i 2). **[PROPOSTA — pendent de validar]** (P179)

| Camp | Tipus | Descripció |
|---|---|---|
| `shared` | boolean | Opcional. `true` per crear-la compartida. Si no s'envia, o val `null`, és `false`. |
| `inviteeIds` | string[] | Els `id` dels convidats ([13.1](#131-objecte-usersummary)), triats amb la cerca de [13.2](#132-get-apiusers). Amb `shared: true`, d'1 a 4 ids. Amb `shared: false`, no s'envia o és una llista buida. |

**Resposta `201`:** la de [9.3](#93-post-apipots), el `Pot` amb els camps de [23.1](#231-camps-nous-de-pot) (amb la US-23, `{ pot, xp }`, apartat 20.8 del contracte de la T23.1). Qui la crea n'és l'únic membre, i els convidats surten com a pendents.

**Ordre de les validacions.** S'aturen al primer error:

1. Format del cos → `VALIDATION_ERROR`: els casos de [9.3](#93-post-apipots), i a més `shared` no és un booleà, `inviteeIds` no és una llista de strings, o porta algun id amb `shared` a `false`.
2. `INVALID_POT_NAME`, com a [9.3](#93-post-apipots).
3. `INVALID_TARGET`, com a [9.3](#93-post-apipots).
4. Amb `shared: true`, més de 4 convidats (més de 5 membres comptant qui la crea) → `TOO_MANY_MEMBERS` (`422`).
5. Amb `shared: true`, cap convidat, un id repetit, el de l'usuari de la sessió, o un usuari que no existeix o està pendent de verificar ([8.5](#85-post-apiauthregister)) → `INVALID_INVITEES` (`422`).

**Regles:**

- **Com a màxim 5 membres**, comptant qui la crea (US-32, assumptes). Com que només es convida en crear-la, mai no se'n poden afegir més.
- **Tot o res:** la guardiola, els convidats i els avisos a la bústia ([23.9](#239-avisos-a-la-bústia-simulada)) es creen junts, o no es crea res.
- **Sense convidats no es pot crear** (P179, decisió del PO, 1/12): amb «Compartida» activada i ningú convidat, «Crear» queda desactivat i a sota surt «Convida almenys una persona.», com l'«Afegeix almenys un participant.» de la US-30. Si arriba igualment, `INVALID_INVITEES`.
- Una guardiola normal no es pot fer compartida després de crear-la, i no hi ha cap ruta per convidar ningú més endavant (US-32, casos especials).

**Petició:**

```http
POST /api/pots HTTP/1.1
Content-Type: application/json

{
  "name": "Viatge a Lisboa",
  "target": 120000,
  "color": "teal",
  "shared": true,
  "inviteeIds": ["usr-05", "usr-03", "usr-08"]
}
```

**Resposta `201`** (el `Pot`; amb la US-23 va dins de `{ pot, xp }`):

```json
{
  "id": "pot-04",
  "name": "Viatge a Lisboa",
  "balance": 0,
  "target": 120000,
  "color": "teal",
  "percentage": 0,
  "goalStatus": "in_progress",
  "shared": true,
  "isCreator": true,
  "myContribution": 0,
  "members": [
    {
      "user": { "id": "usr-01", "name": "Usuari demo", "username": "demo" },
      "status": "member",
      "contributed": 0,
      "isCreator": true,
      "isMe": true
    },
    {
      "user": { "id": "usr-05", "name": "Izan", "username": "izanfarreny47" },
      "status": "pending",
      "contributed": 0,
      "isCreator": false,
      "isMe": false
    },
    {
      "user": { "id": "usr-03", "name": "Alicia", "username": "aliciaa415" },
      "status": "pending",
      "contributed": 0,
      "isCreator": false,
      "isMe": false
    },
    {
      "user": { "id": "usr-08", "name": "Martí", "username": "sudo-itramplay" },
      "status": "pending",
      "contributed": 0,
      "isCreator": false,
      "isMe": false
    }
  ]
}
```

### 23.4 Invitacions a `GET /api/pots`

`GET /api/pots` ([9.2](#92-get-apipots)) guanya la clau `invitations`, per a les targetes «Invitació de <nom>» de dalt de «Guardioles» (criteri 2, mockup `US-32-invitacio`). La resposta passa a ser `{ items, invitations }`. **[PROPOSTA — pendent de validar]** (P180)

| Camp | Tipus | Descripció |
|---|---|---|
| `items` | `Pot[]` | Com abans, i a més les guardioles compartides on l'usuari és membre (criteri 3), totes en l'ordre en què es van crear. Les guardioles on només està convidat **no** hi surten. |
| `invitations` | `PotInvitation[]` | Les invitacions que l'usuari encara no ha respost, de la més recent a la més antiga. Llista buida si no en té cap. |

Objecte `PotInvitation`:

| Camp | Tipus | Notes |
|---|---|---|
| `potId` | string | L'`id` de la guardiola, per acceptar o rebutjar ([23.5](#235-acceptar-i-rebutjar)). |
| `name` | string | El nom de la guardiola. |
| `target` | integer \| `null` | L'objectiu, per a «Objectiu: 1.200,00 € · Compartida». Sense objectiu, la targeta diu només «Compartida». |
| `color` | string | El color de la guardiola ([9.1](#91-objecte-pot)). |
| `from` | `UserSummary` | Qui l'ha creada, per a «Invitació de <nom>». |
| `date` | string | Quan se l'ha convidat. |

- Una invitació no mostra el saldo ni els membres: el convidat encara no n'és membre.
- Un usuari sense guardioles ni invitacions rep `{ "items": [], "invitations": [] }`, i la pantalla mostra l'estat buit de la US-17.

**Resposta** de `GET /api/pots` d'Izan després del pas 1 de l'exemple:

```json
{
  "items": [],
  "invitations": [
    {
      "potId": "pot-04",
      "name": "Viatge a Lisboa",
      "target": 120000,
      "color": "teal",
      "from": { "id": "usr-01", "name": "Usuari demo", "username": "demo" },
      "date": "2026-11-03T10:00:00+01:00"
    }
  ]
}
```

### 23.5 Acceptar i rebutjar

Dues rutes sense cos, per als botons «Acceptar» i «Rebutjar» de la invitació (criteri 3). **[PROPOSTA — pendent de validar]** (P181)

#### `POST /api/pots/{potId}/accept`

**Resposta `200`:** `{ pot }`, la guardiola tal com la veu el membre nou, que ja surt a la seva llista.

#### `POST /api/pots/{potId}/reject`

**Resposta `200`:** `{ "status": "ok" }`, com a [14.4](#144-post-apimoney-requestsrequestidcancel). La invitació desapareix, el convidat ja no surt a `members`, i qui ha creat la guardiola rep a la bústia «Martí no s'ha afegit a «Viatge a Lisboa».» ([23.9](#239-avisos-a-la-bústia-simulada)).

**Errors de totes dues:** si l'usuari de la sessió no té cap invitació pendent a aquella guardiola → `INVITATION_NOT_FOUND` (`404`). El cos és el mateix si la guardiola no existeix, si l'id té un format qualsevol, si no se l'hi ha convidat mai, o si ja ha acceptat o rebutjat la invitació.

- Acceptar no envia cap avís: la història no en demana cap.
- Dues respostes alhora a la mateixa invitació s'apliquen una darrere l'altra: la primera respon `200` i la segona, `INVITATION_NOT_FOUND`.
- Qui rebutja no pot tornar a entrar: no hi ha cap ruta per convidar-lo de nou.

### 23.6 Aportar i retirar

Les rutes de sempre, `POST /api/pots/{potId}/contributions` ([9.4](#94-post-apipotspotidcontributions)) i `POST /api/pots/{potId}/withdrawals` ([11.2](#112-post-apipotspotidwithdrawals)), amb la mateixa petició i la mateixa resposta. En una guardiola compartida (criteris 5, 6 i 9): **[PROPOSTA — pendent de validar]**

- **Qui hi pot entrar.** Qualsevol membre hi pot aportar, retirar i llegir l'historial ([9.5](#95-get-apipotspotidmovements)). Per a un convidat pendent, o per a qui ja ha rebutjat la invitació o ha abandonat la guardiola, la guardiola no existeix: `POT_NOT_FOUND`, amb el mateix cos que una guardiola d'un altre usuari.
- **Aportar** (criteri 5). Del compte principal de qui aporta, amb les validacions de [9.4](#94-post-apipotspotidcontributions). L'import suma al `balance` i al `contributed` de qui aporta. El moviment, «Aportació a Viatge a Lisboa», només surt als moviments de qui aporta (criteri 9).
- **Retirar** (criteri 6, P182). Com a màxim `myContribution`, el que ha aportat qui retira. L'ordre de les validacions és el de [11.2](#112-post-apipotspotidwithdrawals), però el pas 4 canvia: `amount` més gran que `myContribution` → `WITHDRAWAL_OVER_CONTRIBUTION` (`422`), amb `details.contributed`, el `myContribution` en cèntims. Com que la suma dels `contributed` és el `balance`, en una guardiola compartida mai no surt `INSUFFICIENT_POT_BALANCE`.
  - Retirar exactament `myContribution` està permès, i deixa el `contributed` a `0`.
  - Amb `myContribution` a `0`, qualsevol import positiu dona `WITHDRAWAL_OVER_CONTRIBUTION`. El frontend, a més, hi desactiva «Retirar», com a la US-19.
- **Tot o res**, com a [9.4](#94-post-apipotspotidcontributions) i [11.2](#112-post-apipotspotidwithdrawals): el saldo del compte, el de la guardiola, el moviment i l'entrada de l'historial canvien junts, o no canvia res (criteri 9).
- **Alhora.** Les aportacions, retirades i abandonaments de diversos membres a la mateixa guardiola s'apliquen un darrere l'altre. Cadascun es valida amb el que han deixat els anteriors.
- **XP** (US-32, assumptes i casos especials; contracte de la T23.1, apartat 20.4). (P186)
  - Cada aportació dona XP a qui aporta, com qualsevol aportació, i compta per al màxim diari de qui aporta.
  - «Objectiu assolit» (+100) el guanya el membre que fa l'aportació que hi arriba, una sola vegada per guardiola.
  - En retirar es resta l'aportació amb XP més recent **de qui retira** a aquesta guardiola, amb la regla de la P140: mai la d'un altre membre.
- **Aportació automàtica** (P187). Una guardiola compartida no en pot tenir (US-32, casos especials). Amb la US-21, `POST /api/pots/{potId}/auto-contribution` d'una compartida respon `422 AUTO_CONTRIBUTION_NOT_ALLOWED`, i `GET` respon `{ "autoContribution": null }` (apartat 19 del contracte de la T21.1). Com que no en té mai cap, pausar, reprendre, editar i eliminar (US-41) responen `404 AUTO_CONTRIBUTION_NOT_FOUND` a qualsevol membre.

**Exemple** (criteri 6, mockup `US-32-retirar-limit`). Després del pas 4, l'usuari 1 (`myContribution: 20000`) retira `25000` de `pot-04`:

```json
{
  "code": "WITHDRAWAL_OVER_CONTRIBUTION",
  "message": "Només pots retirar el que has aportat.",
  "details": { "contributed": 20000 }
}
```

La pantalla diu «Només pots retirar el que has aportat (200,00 €).», amb l'import de `details.contributed`.

### 23.7 `POST /api/pots/{potId}/leave`

Abandonar una guardiola compartida (criteris 7 i 8). Sense cos. **[PROPOSTA — pendent de validar]** (P183)

**Resposta `200`:** `{ balance, movement, xp }`

| Camp | Tipus | Descripció |
|---|---|---|
| `balance` | integer | Saldo **nou** del compte principal de qui abandona, en cèntims. |
| `movement` | `Movement` \| `null` | El moviment del retorn, al compte de qui abandona. `null` si no hi havia aportat res (`myContribution` a `0`): llavors no es mou cap import. |
| `xp` | `xp` | Objecte `xp` de [20.3](#203-xp-a-les-respostes-de-les-accions): els XP que ha restat abandonar, com en una retirada, i el total nou. `changes` és buit si no se n'ha restat cap. |

**Ordre de les validacions:**

1. La guardiola no existeix, és d'un altre usuari o l'usuari de la sessió no n'és membre (també si només hi està convidat) → `POT_NOT_FOUND`.
2. L'usuari de la sessió l'ha creada → `CREATOR_CANNOT_LEAVE` (`422`). També en una guardiola normal, que sempre és de qui l'ha creada.

**Regles:**

- **Torna el que ha aportat** (criteri 7): `myContribution` passa de la guardiola al compte principal. El `balance` de la guardiola baixa aquest import, i el membre ja no surt a `members` ni a la seva llista de guardioles.
- **Tot o res** (criteri 9): el saldo del compte, el de la guardiola, el moviment, l'entrada de l'historial i la baixa del membre, tot alhora o res.
- **Moviment del compte principal**, com el d'una retirada ([11.2](#112-post-apipotspotidwithdrawals)): `type: "income"`, `amount` igual a `myContribution`, `concept: "Retirada de Viatge a Lisboa"`, `icon: "savings"`, `counterparty: null`, `status: "completed"`, una `reference` nova i `kind` intern `"other"`.
- **Entrada de l'historial de la guardiola:** `concept: "Retirada"` i `type: "expense"`, com a [11.3](#113-historial-de-la-guardiola).
- No s'envia cap avís: la història no en demana cap.
- **XP** (P186): abandonar compta com una retirada de `myContribution` (P140, apartat 20.4 del contracte de la T23.1). Si `myContribution` és més gran que 0 i l'última aportació amb XP de qui abandona és de fa menys de 7 dies, se li resta. Si no hi té res aportat, no se li resta res: una retirada de 0 € no existeix (decisió del PO, 5/12). La resposta porta `xp`, com la de la retirada ([20.3](#203-xp-a-les-respostes-de-les-accions)).
- Qui abandona no hi pot tornar: no hi ha cap ruta per convidar-lo de nou.

**Exemple** (US-32, casos especials). Després del pas 4, Izan (compte a `0`, `15000` aportats) abandona `pot-04`:

```json
{
  "balance": 15000,
  "movement": {
    "id": "mov-36",
    "amount": 15000,
    "concept": "Retirada de Viatge a Lisboa",
    "date": "2026-11-03T10:00:00+01:00",
    "type": "income",
    "icon": "savings",
    "counterparty": null,
    "status": "completed",
    "reference": "EVT-000036"
  },
  "xp": {
    "changes": [
      {
        "id": "xp-12",
        "amount": 10,
        "type": "loss",
        "reason": "withdrawal",
        "concept": "Retirada de Viatge a Lisboa",
        "date": "2026-11-03T10:00:00+01:00"
      }
    ],
    "total": 0,
    "level": 1,
    "levelUp": false
  }
}
```

La guardiola baixa a `30000` (300,00 €, 25 %), i a `members` queden l'usuari 1 (`20000`), Alicia (`10000`) i Martí (pendent). Izan perd els 10 XP de la seva aportació del pas 4, que és d'avui.

### 23.8 Efecte sobre altres rutes

- **`GET /api/home`** (P184): `totalSaved` suma el `balance` de les guardioles normals i, de les compartides, només el `myContribution` de l'usuari: el total estalviat són els seus diners, no els dels altres membres. Així `balance + totalSaved` no canvia quan l'usuari aporta, retira o abandona, i tampoc quan aporta un altre membre.
- **`GET /api/movements`**, el detall i el justificant ([apartat 10](#10-moviments-filtres-detall-i-informe-us-10-i-us-11)): cada membre veu només els seus moviments d'aportar, retirar i abandonar (criteri 9).
- **`GET /api/pots/{potId}/movements`**: el mateix per a tots els membres, amb les entrades de tots ([9.5](#95-get-apipotspotidmovements)). No canvia de forma.
- **`POST /api/dev/reset`**: esborra les guardioles compartides, els membres i les invitacions.

Usuari 1 amb l'exemple:

| | `balance` | `totalSaved` | `balance + totalSaved` |
|---|---|---|---|
| Seed | `379521` | `30000` | `409521` |
| Després del pas 4 | `359521` | `50000` (`30000` + els seus `20000`) | `409521` |

### 23.9 Avisos a la bústia simulada

Com a [13.7](#137-avisos-a-la-bústia-simulada): van a la bústia simulada ([8.12](#812-get-apidevoutbox)), amb el destinatari i el canal de cada usuari i els noms visibles (el `name` o `@username`), sense `code` ni `link`. **[PROPOSTA — pendent de validar]** (P185)

| `type` | A qui | Quan | `text` (exemple) |
|---|---|---|---|
| `pot_invitation` | Cada convidat | En crear la guardiola (criteri 2) | «Usuari demo et convida a la guardiola «Viatge a Lisboa».» |
| `pot_invitation_rejected` | Qui l'ha creada | En rebutjar una invitació (criteri 3) | «Martí no s'ha afegit a «Viatge a Lisboa».» |

Tots dos són de la preferència «Estalvi» de la US-38 ([22.7](#227-quins-avisos-filtra-cada-preferència)): si qui el rep la té desactivada, el missatge no es desa, però la invitació i el rebuig es fan igual.

Acceptar i abandonar no envien cap avís.

### 23.10 Errors

Els codis són a la taula de l'[apartat 5](#taula-de-codis). Els missatges són orientatius: el frontend decideix a partir del `code`.

| `code` | HTTP | Ruta | Quan |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | `POST /api/pots` | `shared` o `inviteeIds` mal formats, o convidats amb `shared` a `false` ([23.3](#233-crear-una-guardiola-compartida)) |
| `TOO_MANY_MEMBERS` | 422 | `POST /api/pots` | Més de 4 convidats |
| `INVALID_INVITEES` | 422 | `POST /api/pots` | Cap convidat, un de repetit, el mateix usuari, o un usuari que no existeix o està pendent de verificar |
| `INVITATION_NOT_FOUND` | 404 | `POST /api/pots/{potId}/accept` i `/reject` | L'usuari no té cap invitació pendent a la guardiola |
| `POT_NOT_FOUND` | 404 | `POST /api/pots/{potId}/leave` i les de [23.6](#236-aportar-i-retirar) | La guardiola no existeix o l'usuari no n'és membre |
| `WITHDRAWAL_OVER_CONTRIBUTION` | 422 | `POST /api/pots/{potId}/withdrawals` | En una compartida, la retirada supera el que ha aportat qui retira |
| `CREATOR_CANNOT_LEAVE` | 422 | `POST /api/pots/{potId}/leave` | Qui l'ha creada la vol abandonar |
| `AUTO_CONTRIBUTION_NOT_ALLOWED` | 422 | `POST /api/pots/{potId}/auto-contribution` (US-21) | La guardiola és compartida |

```json
{
  "code": "TOO_MANY_MEMBERS",
  "message": "Una guardiola compartida pot tenir com a màxim 5 membres."
}
```

```json
{
  "code": "INVITATION_NOT_FOUND",
  "message": "Aquesta invitació ja no existeix."
}
```

```json
{
  "code": "CREATOR_CANNOT_LEAVE",
  "message": "Qui ha creat la guardiola no la pot abandonar."
}
```

`INVALID_INVITEES` porta el missatge «Revisa els convidats.» i `AUTO_CONTRIBUTION_NOT_ALLOWED`, «Una guardiola compartida no pot tenir aportació automàtica.». `WITHDRAWAL_OVER_CONTRIBUTION` és a [23.6](#236-aportar-i-retirar).

Textos de les pantalles (US-32), en vermell sota el camp o sota el botó:

| `code` | Pantalla | Text |
|---|---|---|
| `TOO_MANY_MEMBERS` | «Nova guardiola» | «Màxim 5 membres», el mateix de la cerca (criteri 1). Amb 4 convidats la pantalla ja no en deixa triar més, així que només surt si les dades han canviat. |
| `INVALID_INVITEES` | «Nova guardiola» | «Les dades no són vàlides. Revisa-les i torna-ho a provar.» (ja existeix) |
| `INVITATION_NOT_FOUND` | «Guardioles» | «Aquesta invitació ja no existeix.» (nou, P181), i la pantalla torna a carregar la llista |
| `WITHDRAWAL_OVER_CONTRIBUTION` | «Retirar de <nom>» | «Només pots retirar el que has aportat (200,00 €).», amb `details.contributed` (criteri 6) |
| `CREATOR_CANNOT_LEAVE` | — | No té text: a qui l'ha creada no li surt «Abandonar la guardiola» (`isCreator`, criteri 8) |
| `INTERNAL_ERROR` | Totes | «S'ha produït un error inesperat. Torna-ho a provar més tard.» (ja existeix), i cap saldo canvia (criteri 10) |
| `NETWORK_ERROR` (només frontend) | Totes | «No hi ha connexió amb el servidor. Torna-ho a provar.» (ja existeix), i cap saldo canvia (criteri 10) |

Cada convidat triat surt a «Nova guardiola» amb «Convidat» i «×» (criteri 1), el mateix text per a tothom: l'API no sap el gènere de cap usuari, i el «Convidada» del mockup `US-32-crear` no compta (decisió del PO, 1/12). Amb «Compartida» activada i cap convidat, «Crear» queda desactivat i a sota surt «Convida almenys una persona.» (P179).

### 23.11 Fora de l'abast

- Eliminar una guardiola compartida: queda al backlog (decisió del PO, 26/11).
- Convidar algú després de crear-la, treure un membre, o tornar a convidar qui ha rebutjat o abandonat.
- Fer compartida una guardiola normal (US-32, casos especials).
- L'aportació automàtica d'una guardiola compartida (US-32, casos especials).
- Que qui l'ha creada l'abandoni o la passi a un altre membre.

### 23.12 Model intern

Aquest apartat és per al backend. El frontend no en depèn. **[PROPOSTA — pendent de validar]** (P188)

- **`Pot`** guanya `shared`, `False` per defecte. `user_id` continua sent qui l'ha creada.
- **`PotMember`** (nou): `pot_id`, `user_id`, `status` (`pending` o `member`), `invited_at`, `joined_at` (`None` mentre és pendent) i `seq`, per a l'ordre de [23.2](#232-objecte-potmember). Qui crea una compartida hi és com a `member` des del principi. Rebutjar i abandonar esborren la fila.
- **Historial.** Les entrades guanyen `user_id`, qui ha aportat o retirat. Les d'abans, i les del seed, són de qui va crear la guardiola, així que les guardioles normals no canvien.
- `contributed` i `myContribution` es calculen, no es desen: són la suma amb signe de les entrades d'aquell usuari a l'historial de la guardiola. Com que abandonar escriu una retirada de tot el que s'havia aportat, les entrades de qui ha abandonat sumen `0`.
- **Invariants:**
  - el saldo d'una guardiola és la suma amb signe del seu historial (ja ho era) i, en una compartida, també la suma dels `contributed` dels membres;
  - cap `contributed` és negatiu;
  - una compartida té com a màxim 5 files de `PotMember`, i sempre la de qui l'ha creada.
- **Un sol lloc per a cada regla.** El càlcul de `contributed` i el límit de retirada són en un sol mòdul, `services/pot_shares.py`, que fan servir la retirada, l'abandonament, les respostes i el `totalSaved` d'Inici (skill `middle-services`).
- **Panys i transaccions.** Crear, acceptar, rebutjar, aportar, retirar i abandonar van dins del pany de l'aportació en memòria (`_POT_MONEY_LOCK`, [11.6](#116-model-intern)) i d'una transacció amb Firestore. Es valida tot abans d'escriure; si una escriptura falla a mig camí, es desfan les anteriors.
- **Amb Firestore:**
  - col·lecció `pot_members`, un document per guardiola i usuari amb l'id `<potId>_<userId>`, perquè dues acceptacions alhora no en facin dos;
  - `GET /api/pots` llegeix les guardioles creades per l'usuari i les de `pot_members` on és `member`; les invitacions són les files `pending`;
  - una entrada de `pot_movements` d'abans, sense `user_id`, es llegeix amb el de la guardiola, i un document de `pots` sense `shared`, amb `False`.
- **XP** (P186). «Primera guardiola» (apartat 20.4 del contracte de la T23.1) només compta les guardioles que l'usuari ha creat, compartides incloses: ser membre d'una altra no la treu.
- **Seed.** No hi ha cap guardiola compartida. Afegir-n'hi una canviaria els ids `pot-04` i `pmov-04` dels tests i dels exemples, i el `totalSaved` de l'usuari 1. Les proves creen la de l'exemple per l'API.
