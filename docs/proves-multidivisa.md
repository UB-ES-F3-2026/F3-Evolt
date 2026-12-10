# Proves d'acceptació · Multidivisa (US-25, US-26, US-27, US-28, US-42 i US-29)

Proves d'acceptació de les històries de multidivisa, escrites a partir de `docs/us/US-25.md`, `US-26.md` i `US-27.md`, dels criteris de les issues #186, #187 i #188, i del contracte de l'[apartat 12 de `docs/api.md`](api.md#12-multidivisa-subcomptes-i-canvi-us-25-us-26-i-us-27). Tasca: T25.1 (issue #166).

## Índex

1. [Com fer servir aquest document](#com-fer-servir-aquest-document)
2. [Dades de partida](#dades-de-partida)
3. [US-25 · Afegir subcompte en divisa](#us-25--afegir-subcompte-en-divisa)
4. [US-26 · Eliminar subcompte en divisa](#us-26--eliminar-subcompte-en-divisa)
5. [US-27 · Canviar entre divises](#us-27--canviar-entre-divises)
6. [Criteris d'acceptació i proves](#criteris-dacceptació-i-proves)
7. [Pagaments en divisa i client premium: dades de partida](#pagaments-en-divisa-i-client-premium-dades-de-partida)
8. [US-28 · Pagar en divisa des del subcompte](#us-28--pagar-en-divisa-des-del-subcompte)
9. [US-42 · Pagar en divisa des dels euros](#us-42--pagar-en-divisa-des-dels-euros)
10. [US-29 · Canvi sense comissió per al client premium](#us-29--canvi-sense-comissió-per-al-client-premium)
11. [Criteris d'acceptació i proves (US-28, US-42 i US-29)](#criteris-dacceptació-i-proves-us-28-us-42-i-us-29)

---

## Com fer servir aquest document

Cada història té dues taules:

- **API:** proves del backend. Cada fila es converteix en un test de pytest a la tasca indicada, amb l'identificador de la fila al nom del test (skill `qa-strategy`). Els valors esperats són els d'aquestes taules, escrits tal qual: no es tornen a calcular amb el codi que es prova.
- **Pantalla:** proves del frontend. Es comproven a mà amb l'app arrencada contra el backend real i, quan es pugui, amb un test de Vitest del ViewModel.

L'usuari de cada petició és el de la sessió (`Authorization: Bearer`, [`api.md` §8.2](api.md#82-sessió)). «Usuari 1» és `demo@evolt.test` i «usuari 2», `buit@evolt.test`, totes dues amb la contrasenya `Evolt2026` (P13).

Sense botó «Aportar», un subcompte només té saldo i moviments si s'hi fa un canvi (US-27). Per això:

- **A pytest**, les proves de la US-26 que en necessiten (EL-04 i EL-07) els preparen directament al repositori, perquè la T26.1 no depengui de la T27.1.
- **Al navegador**, la US-27 ha d'arribar abans que la US-26.

Els imports van en la unitat menor de cada divisa ([`api.md` §12.1](api.md#121-divises-i-tipus-de-canvi)): cèntims d'euro, cèntims de dòlar o iens sencers.

## Dades de partida

- Seed acabat de carregar (`POST /api/dev/reset` o un client nou de pytest).
- **Usuari 1:** el compte principal en euros (`main`) amb **3.795,21 €** (`379521`) i cap subcompte en divisa. Els seus 30 moviments van de `mov-01` a `mov-30`, així que el moviment següent és `mov-31`, amb la referència `EVT-000031`.
- **Usuari 2:** el compte principal en euros amb 0,00 € i cap subcompte en divisa.
- Els subcomptes nous comencen per `sub-01` i les entrades d'historial per `smov-01` (P63).
- Tipus fixos (P50): `EUR` `10000`, `USD` `9123`, `GBP` `11680`, `CHF` `10355` i `JPY` `5700`.
- Rellotge fixat a **T0 = `2026-11-19T10:00:00+01:00`** a les proves que miren la data d'un moviment.
- Com que el seed no té subcomptes en divisa, les proves en creen un primer. «DV-03 fet» vol dir que l'usuari 1 ja té el subcompte en dòlars `sub-01`, a 0,00 $.

---

## US-25 · Afegir subcompte en divisa

### API (T25.2)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **DV-01** | Seed | `GET /api/subaccounts` (usuari 1) | `200` `{ items: [{ id: "main", currency: "EUR", balance: 379521, isMain: true, rateBps: 10000 }], totalInEuros: 379521 }`. |
| **DV-02** | Seed | `GET /api/subaccounts` (usuari 2) | `200` amb un sol compte, `main`, amb `balance: 0`, i `totalInEuros: 0`. |
| **DV-03** | Seed | `POST /api/subaccounts` amb `{ "currency": "USD" }` | `201` `{ id: "sub-01", currency: "USD", balance: 0, isMain: false, rateBps: 9123 }`. |
| **DV-04** | DV-03 fet | `GET /api/subaccounts` | Dos comptes, en aquest ordre: `main` (`379521`) i `sub-01` (`0`). `totalInEuros` continua sent `379521`: un subcompte nou no mou el total. |
| **DV-05** | DV-03 fet | `POST /api/subaccounts` amb `{ "currency": "USD" }` | `422 CURRENCY_EXISTS`, «Ja tens un subcompte en aquesta divisa.». `GET /api/subaccounts` continua tornant 2 comptes. |
| **DV-06** | Seed | `POST /api/subaccounts` amb `{ "currency": "EUR" }` | `422 CURRENCY_EXISTS`: l'EUR principal ja és un compte de l'usuari. |
| **DV-07** | Seed | `POST /api/subaccounts` amb `{ "currency": "BTC" }` | `422 CURRENCY_NOT_SUPPORTED`, «Aquesta divisa no és a la llista de divises disponibles.». |
| **DV-08** | Seed | `POST /api/subaccounts` amb `{ "currency": "usd" }` | `422 CURRENCY_NOT_SUPPORTED`: el codi distingeix majúscules. |
| **DV-09** | Seed | `POST /api/subaccounts` amb `{}`, i amb `{ "currency": 840 }` | `422 VALIDATION_ERROR` en tots dos casos. |
| **DV-10** | Seed | `POST /api/subaccounts` amb `"BTC"` i després amb `"USD"` | El segon respon `201` amb `id: "sub-01"`: un error no gasta cap `id`. |
| **DV-11** | Seed | `POST /api/subaccounts` amb `{ "currency": "JPY" }` | `201` `{ id: "sub-01", currency: "JPY", balance: 0, isMain: false, rateBps: 5700 }`. |
| **DV-12** | Seed | `POST /api/subaccounts` amb `USD`, `GBP`, `CHF` i `JPY`, en aquest ordre | Quatre `201`, de `sub-01` a `sub-04`. `GET /api/subaccounts` torna 5 comptes en l'ordre `main`, USD, GBP, CHF i JPY: no se'n pot afegir cap més. |
| **DV-13** | Seed | Dos `POST /api/subaccounts` amb `"USD"` alhora | Un `201` i un `422 CURRENCY_EXISTS`. `GET /api/subaccounts` torna 2 comptes. |
| **DV-14** | DV-03 fet | L'usuari 2 fa `POST /api/subaccounts` amb `"USD"` | `201` amb `id: "sub-02"`: els ids són únics a tot el sistema. L'usuari 1 no veu el subcompte de l'usuari 2, ni a l'inrevés. |
| **DV-15** | Sense sessió | `GET /api/subaccounts` i `POST /api/subaccounts` | `401 UNAUTHENTICATED` a totes dues. |
| **DV-16** | DV-03 fet | `POST /api/dev/reset` i després `GET /api/subaccounts` | Només `main`. El subcompte següent torna a ser `sub-01`. |

### Pantalla (T25.3)

| Id | Què fas | Què ha de sortir |
|---|---|---|
| **DVP-01** | Entra amb l'usuari 1 i mira «Inici». | El botó «Divises» i la card «Divises» amb «Total ≈ 3.795,21 €». |
| **DVP-02** | Toca «Divises». | S'obre `/divises` amb el compte «EUR · Euro» (3.795,21 €) i el botó «Afegir divisa». |
| **DVP-03** | Toca «Afegir divisa». | EUR, USD, GBP, CHF i JPY, amb codi i nom. L'EUR surt en gris amb «ja la tens». |
| **DVP-04** | Tria USD. | El tic verd «Subcompte en USD creat». 1,5 s després, l'app torna sola a «Inici», on l'USD surt amb «0,00 $» i el total continua sent «Total ≈ 3.795,21 €». |
| **DVP-05** | Torna a «Afegir divisa». | L'USD també surt en gris amb «ja la tens». |
| **DVP-06** | Obre «Afegir divisa» en dues pestanyes. Tria USD a la primera i, després, a la segona. | A la segona surt «Ja tens un subcompte en aquesta divisa.»: el servidor ho torna a validar. |
| **DVP-07** | Després de CVP-10, mira la fila del JPY. | «1.754 ¥», sense decimals. |

Una divisa fora de la llista no es pot triar des de la pantalla: només la prova l'API (DV-07).

---

## US-26 · Eliminar subcompte en divisa

### API (T26.1: eliminar i l'historial)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **EL-01** | DV-03 fet | `POST /api/subaccounts/sub-01/delete` | `200` `{ "status": "ok" }`. `GET /api/subaccounts` només torna `main`, i `totalInEuros` continua sent `379521`. |
| **EL-02** | EL-01 fet | `POST /api/subaccounts` amb `"USD"` | `201` amb `id: "sub-02"` i `balance: 0`: la divisa torna a estar disponible. `GET /api/subaccounts/sub-02/movements` torna `{ "items": [] }`. |
| **EL-03** | Seed | `POST /api/subaccounts/main/delete` | `422 MAIN_ACCOUNT_NOT_DELETABLE`, «El compte en euros no es pot eliminar.». Té `379521`, però es comprova abans que el saldo. |
| **EL-04** | USD a 0,01 $ (al navegador, CV-14; a pytest, preparat al repositori) | `POST /api/subaccounts/sub-01/delete` | `422 SUBACCOUNT_NOT_EMPTY`, «Només pots eliminar un subcompte amb saldo 0.». El subcompte continua amb `balance: 1`. |
| **EL-05** | Seed | `POST /api/subaccounts/sub-99/delete` | `404 SUBACCOUNT_NOT_FOUND`. |
| **EL-06** | DV-03 fet (de l'usuari 1) | L'usuari 2 fa `POST /api/subaccounts/sub-01/delete` | `404 SUBACCOUNT_NOT_FOUND`, la mateixa resposta que EL-05. L'usuari 1 encara té `sub-01`. |
| **EL-07** | CV-06 fet, i després EL-01 (a pytest, els moviments es preparen al repositori) | `GET /api/movements` i `GET /api/subaccounts/sub-01/movements` | Els dos moviments del compte principal es queden: `mov-31`, «Canvi EUR → USD», `29405`, i `mov-32`, «Canvi USD → EUR», `28542`. L'historial del subcompte eliminat respon `404 SUBACCOUNT_NOT_FOUND` (P61). |
| **EL-08** | EL-01 fet | `POST /api/subaccounts/sub-01/delete` un altre cop | `404 SUBACCOUNT_NOT_FOUND`. |
| **EL-09** | Sense sessió | `POST /api/subaccounts/sub-01/delete` i `GET /api/subaccounts/sub-01/movements` | `401 UNAUTHENTICATED` a totes dues. |
| **EL-10** | Seed | `GET /api/subaccounts/main/movements` | `404 SUBACCOUNT_NOT_FOUND`, «No s'ha trobat el subcompte.»: l'historial del compte en euros és `GET /api/movements`. |
| **EL-11** | DV-03 fet (de l'usuari 1) | L'usuari 2 fa `GET /api/subaccounts/sub-01/movements` | `404 SUBACCOUNT_NOT_FOUND`. |

### Pantalla (T26.2)

| Id | Què fas | Què ha de sortir |
|---|---|---|
| **ELP-01** | Amb l'USD creat, a `/divises` toca la fila de l'USD. | El detall «USD · Dòlar nord-americà», amb el saldo, «Últims moviments» i el botó vermell «Eliminar subcompte». |
| **ELP-02** | Obre el detall de l'EUR. | No hi surt el botó «Eliminar subcompte». |
| **ELP-03** | Amb l'USD a 0,01 $ (CV-14), toca «Eliminar subcompte». | «Abans d'eliminar-lo has de deixar el saldo a 0», amb «D'acord». No s'elimina. |
| **ELP-04** | Amb l'USD a 0,00 $, toca «Eliminar subcompte». | «Segur que vols eliminar aquest subcompte?», amb «Cancel·lar» i «Eliminar». |
| **ELP-05** | Toca «Eliminar». | El tic «Subcompte eliminat». L'app torna sola a «Inici» i l'USD ja no hi és. A «Afegir divisa», l'USD torna a estar disponible. |
| **ELP-06** | Després d'eliminar un USD amb canvis fets, obre «Moviments». | Els moviments en euros dels canvis («Canvi EUR → USD» i «Canvi USD → EUR») continuen a l'historial. |
| **ELP-07** | Mira el detall d'un subcompte en divisa. | No hi ha cap botó «Aportar» (decisió del PO, #189). |

---

## US-27 · Canviar entre divises

### API (T27.1)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **CV-01** | DV-03 fet | `POST /api/exchanges` amb `{ "fromCurrency": "EUR", "toCurrency": "USD", "amount": 10000 }` | `201` `{ from: { id: "main", currency: "EUR", balance: 369371, isMain: true, rateBps: 10000 }, to: { id: "sub-01", currency: "USD", balance: 10961, isMain: false, rateBps: 9123 }, amount: 10000, commission: 150, received: 10961 }`. |
| **CV-02** | CV-01 fet | `GET /api/subaccounts` | `main` amb `369371`, `sub-01` amb `10961` i `totalInEuros: 379371`: ha baixat `150`, la comissió. |
| **CV-03** | CV-01 fet | `GET /api/home` i `GET /api/movements` | `balance: 369371`. El primer moviment és `mov-31`: «Canvi EUR → USD», `expense`, `10150`, `icon: "transfer"`, `counterparty: null`, `status: "completed"` i `reference: "EVT-000031"`. |
| **CV-04** | CV-01 fet | `GET /api/subaccounts/sub-01/movements` | Una entrada: `smov-01`, `10961`, «Canvi EUR → USD», `income`. |
| **CV-05** | DV-03 fet | `POST /api/exchanges` d'EUR a USD amb `amount: 1000` | `201` amb `commission: 50`, el mínim (l'1,5 % serien `15`), i `received: 1096`. El compte principal queda a `378471`. |
| **CV-06** | DV-03 fet | D'EUR a USD amb `amount: 28970`, i després d'USD a EUR amb `amount: 31286` (exemple de la US-26) | El primer: `commission: 435`, `received: 31755` (l'USD a 317,55 $). El segon: `commission: 469`, `received: 28542`; l'USD queda a `0` i el compte principal a `378658`. |
| **CV-07** | DV-03 fet | D'EUR a EUR amb `amount: 1000` | `422 SAME_CURRENCY`. No canvia res. |
| **CV-08** | Seed (sense USD) | D'EUR a USD amb `amount: 1000`, i d'EUR a `"BTC"` | `404 SUBACCOUNT_NOT_FOUND` en tots dos casos. |
| **CV-09** | DV-03 fet | D'EUR a USD amb `amount: 0`, i amb `amount: -100` | `422 INVALID_AMOUNT` en tots dos casos. |
| **CV-10** | CV-01 fet | D'USD a EUR amb `amount: 1` | `422 AMOUNT_TOO_SMALL`, «L'import és massa petit per canviar.»: `1 × 9123 < 10000`. |
| **CV-11** | DV-11 fet (JPY) | D'EUR a JPY amb `amount: 1` | `201`: `received: 2` (1 cèntim són 1,75 ¥, arrodonit a 2) i `commission: 50`. El compte principal queda a `379470`. |
| **CV-12** | DV-03 fet | D'EUR a USD amb `amount: 379521`, tot el saldo | `422 INSUFFICIENT_BALANCE`: amb la comissió de `5693`, calen `385214`. No canvia res. |
| **CV-13** | CV-01 fet | D'USD a EUR amb `amount: 10799` | `201`: `commission: 162`, i el càrrec és `10961`, tot el saldo. L'USD queda a `0`, `received: 9852` i el compte principal queda a `379223`. |
| **CV-14** | CV-01 fet | D'USD a EUR amb `amount: 10798` | `201`: `commission: 162`. L'USD queda a `1` (0,01 $), `received: 9851` i el compte principal queda a `379222`. |
| **CV-15** | DV-11 fet (JPY) | D'EUR a JPY amb `amount: 1000` | `201`: `received: 1754` (1.754 ¥) i `commission: 50`. `GET /api/subaccounts`: el JPY amb `1754`, el compte principal amb `378471` i `totalInEuros: 379471` (els 1.754 ¥ compten `1000`). |
| **CV-16** | CV-15 fet | De JPY a EUR amb `amount: 100` | `201`: `commission: 88`, el mínim en iens, i `received: 57`. El JPY queda a `1566` i el compte principal a `378528`. |
| **CV-17** | DV-03 fet | Cos sense `amount`; amb `amount: "1000"`; amb `amount: 10.5`; i amb `fromCurrency: 978` | `422 VALIDATION_ERROR` en tots els casos. |
| **CV-18** | DV-03 fet | D'EUR a EUR amb `amount: 0` | `422 SAME_CURRENCY`: les divises es comproven abans que l'import. |
| **CV-19** | CV-01 fet | Dos canvis d'USD a EUR amb `amount: 6000` alhora (`6090` cadascun, amb la comissió) | Un `201` i un `422 INSUFFICIENT_BALANCE`. L'USD queda a `4871` i mai és negatiu. |
| **CV-20** | DV-03 fet | D'EUR a USD amb `amount: 10000`, fent fallar una de les quatre escriptures a mig camí | L'error surt i no canvia cap saldo ni cap moviment. No es gasta cap `id` ni cap referència. |
| **CV-21** | CV-01 fet | Dues `POST /api/topups` de `50000` | `201` totes dues: el canvi no compta per al límit diari de recàrrega. |
| **CV-22** | DV-12 fet | D'EUR a GBP amb `amount: 10000`, i després de GBP a USD amb `amount: 1000` | El segon canvi no crea cap moviment al compte principal: a `GET /api/movements` només hi ha el del primer. |
| **CV-23** | Sense sessió | `POST /api/exchanges` | `401 UNAUTHENTICATED`. |

### Pantalla (T27.2)

| Id | Què fas | Què ha de sortir |
|---|---|---|
| **CVP-01** | Amb només l'EUR, a `/divises` toca «Canviar». | «Necessites dos subcomptes per canviar divises.» i el botó «Divises». No surt cap selector ni cap teclat. |
| **CVP-02** | Amb l'EUR i l'USD, a «Canviar» tria l'EUR com a origen. | Al selector de destí, l'EUR surt en gris. |
| **CVP-03** | Tria l'USD com a destí i escriu `100`. | «Rebràs aproximadament 110,00 $». |
| **CVP-04** | Amb l'USD amb saldo (CV-01), tria USD → EUR i escriu `0,01`. | «L'import és massa petit per canviar.», i «Continuar» queda desactivat. |
| **CVP-05** | Amb EUR → USD i `100`, toca «Continuar». | El resum: «100,00 € → USD», «1 € = 1,10 $», «Comissió: 1,50 €», «Se't descomptaran 101,50 € del subcompte d'origen» i «Rebràs exactament 109,61 $». No s'ha enviat res. |
| **CVP-06** | Amb EUR → USD i `10`, toca «Continuar». | «Comissió: 0,50 €». |
| **CVP-07** | Amb EUR → USD, prova de canviar tot el saldo (3.795,21 €). | «No tens prou saldo», en vermell sota el botó. |
| **CVP-08** | Des del resum de CVP-05, toca «Confirmar canvi». | El tic «Canvi fet», i l'app torna a «Inici»: l'EUR a 3.693,71 €, l'USD a 109,61 $ i «Total ≈ 3.793,71 €». |
| **CVP-09** | A «Inici», mira «Últims moviments». | El primer és «Canvi EUR → USD», −101,50 €. |
| **CVP-10** | Amb el JPY creat, canvia 10,00 € a JPY. | El resum diu «Rebràs exactament 1.754 ¥» i «Comissió: 0,50 €». |

---

## Criteris d'acceptació i proves

| Criteri d'acceptació | Proves |
|---|---|
| US-25 · A Inici hi ha el botó «Divises» i la card «Divises» amb «Total ≈ … €» | DV-01, DV-02, DVP-01 |
| US-25 · `/divises` mostra els comptes i el botó «Afegir divisa» | DV-01, DV-04, DV-12, DVP-02 |
| US-25 · «Afegir divisa» mostra EUR, USD, GBP, CHF i JPY amb codi i nom. Les que ja tinc (inclòs l'EUR) surten en gris amb «ja la tens» | DV-06, DVP-03, DVP-05 |
| US-25 · En triar-ne una surt el tic verd «Subcompte en USD creat» i, 1,5 s després, torna a Inici, on surt amb «0,00 $» | DV-03, DV-04, DV-11, DVP-04 |
| US-25 · Divisa repetida: «Ja tens un subcompte en aquesta divisa.» Divisa fora de la llista: «Aquesta divisa no és a la llista de divises disponibles.» | DV-05, DV-06, DV-07, DV-08, DV-13, DVP-06 |
| US-25 · Un subcompte nou no mou el total. El JPY no té decimals («1.234 ¥») | DV-04, DV-11, CV-15, DVP-04, DVP-07 |
| US-26 · El detall del subcompte té el botó vermell «Eliminar subcompte». Al de l'EUR no surt, i el servidor respon «El compte en euros no es pot eliminar.» | EL-03, ELP-01, ELP-02 |
| US-26 · Amb saldo diferent de 0 (n'hi ha prou amb 0,01 $) surt «Abans d'eliminar-lo has de deixar el saldo a 0» amb «D'acord», i no s'elimina | EL-04, CV-14, ELP-03 |
| US-26 · Amb saldo 0 surt «Segur que vols eliminar aquest subcompte?» amb «Cancel·lar» i «Eliminar» | ELP-04 |
| US-26 · En confirmar surt el tic «Subcompte eliminat», l'app torna sola a Inici i el subcompte ja no hi és. La divisa torna a estar disponible a «Afegir divisa» | EL-01, EL-02, ELP-05 |
| US-26 · Els moviments antics es queden a l'historial | EL-07, ELP-06 |
| US-26 · El subcompte no té botó «Aportar» en aquest sprint: el saldo només s'omple (i es buida) amb «Canviar» (US-27) | CV-06, CV-13, ELP-07 |
| US-27 · Amb un sol subcompte, «Canviar» mostra «Necessites dos subcomptes per canviar divises.» i el botó «Divises» | CV-08, CVP-01 |
| US-27 · A «Canviar» trio l'origen i el destí. L'origen surt en gris al selector de destí | CV-07, CV-18, CVP-02 |
| US-27 · Amb el teclat surt «Rebràs aproximadament». Si l'import és massa petit: «L'import és massa petit per canviar.» i «Continuar» queda desactivat | CV-10, CV-11, CVP-03, CVP-04 |
| US-27 · El resum mostra el tipus, la comissió (sempre n'hi ha: 1,5 %, mínim 0,50 €), el càrrec a l'origen i «Rebràs exactament». No s'envia res fins a «Confirmar canvi» | CV-01, CV-05, CV-06, CV-15, CV-16, CVP-05, CVP-06, CVP-10 |
| US-27 · Saldo insuficient (import + comissió): «No tens prou saldo» en vermell | CV-12, CV-19, CVP-07 |
| US-27 · Èxit: tic «Canvi fet» i torna a Inici amb els dos saldos i el total actualitzats | CV-01, CV-02, CV-03, CV-04, CVP-08, CVP-09 |
| US-27 · Tot o res: o canvien els dos saldos i els dos moviments, o no en canvia cap | CV-12, CV-19, CV-20 |

Proves que no surten d'un criteri, sinó del contracte: DV-09 i DV-10 (format del cos i ids), DV-14 (ids únics i comptes de cada usuari), DV-15, EL-09 i CV-23 (sense sessió), DV-16 (reinici de dades), EL-05, EL-06, EL-08 i EL-11 (subcomptes inexistents, d'altres usuaris o ja eliminats), EL-10 (l'historial del compte en euros), CV-09 i CV-17 (import i format), CV-21 (límit de recàrrega) i CV-22 (canvi sense l'EUR).

---

## Pagaments en divisa i client premium: dades de partida

Proves de la T28.1 (issue #310), escrites a partir de `docs/us/US-28.md`, `US-42.md` i `US-29.md` i del contracte de l'[apartat 21 de `docs/api.md`](api.md#21-pagaments-en-divisa-i-client-premium-us-28-us-42-i-us-29). **[PROPOSTA — pendent de validar]**

- **Tipus de l'USD:** `9123`, el de la taula fixa (P50, P147). Per això les xifres no són les dels exemples de les històries, que calculen amb 1 € = 1,10 $: 20,00 $ són `1825` (18,25 €) i no 18,18 €, i 150,00 $ són `13685` + `205` = `13890` (138,90 €) i no 138,41 €.
- **«CV-01 fet»:** l'usuari 1 té el compte principal amb `369371` (3.693,71 €) i el subcompte `sub-01` amb `10961` (109,61 $). El seu últim moviment és `mov-31` i la seva entrada d'historial, `smov-01`.
- **Izan:** l'usuari 5 (`usr-05`, `izan@evolt.test`), amb el compte principal a `0` i cap subcompte. Inicia sessió amb la contrasenya del seed.
- **Client premium:** l'usuari 9 (`usr-09`, `premium@evolt.test`) amb `1000000` (10.000,00 €), sense subcomptes i sense res gastat del límit (P159).
- Rellotge fixat a **T1 = `2026-11-28T18:00:00+01:00`** a les proves que miren la data, el límit diari o el mes.

---

## US-28 · Pagar en divisa des del subcompte

### API (T28.2)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **PD-01** | CV-01 fet | `GET /api/transfers/quote?currency=USD&amount=2000` | `200` `{ currency: "USD", amount: 2000, rateBps: 9123, eurAmount: 1825, source: "subaccount", subaccountBalance: 10961, commission: 0, charge: 1825, premium: null }`. |
| **PD-02** | CV-01 fet | `POST /api/transfers` amb `{ toUserId: "usr-05", amount: 2000, concept: "Entrades del concert", currency: "USD", source: "subaccount" }` | `201` `{ balance: 369371, movement: null, recipient: { id: "usr-05", name: "Izan", username: "izanfarreny47" }, from: { id: "sub-01", currency: "USD", balance: 8961, isMain: false, rateBps: 9123 } }`. El compte principal no canvia. |
| **PD-03** | PD-02 fet | `GET /api/subaccounts/sub-01/movements` | Dues entrades. La primera: `amount: 2000`, «Entrades del concert», `type: "expense"`, `counterparty: "Izan"`. La segona, `smov-01`, és la del canvi, amb `counterparty: null`. |
| **PD-04** | PD-02 fet | Com a Izan, `GET /api/home` | `balance: 1825`. El primer moviment: `income`, `1825`, «Entrades del concert», `counterparty: "Usuari demo"`, `fx: { currency: "USD", amount: 2000, rateBps: 9123 }`, `commission: null`. |
| **PD-05** | CV-01 fet i Izan amb un subcompte en dòlars (`sub-02`, a 0) | El pagament de PD-02 | Izan rep `2000` al `sub-02`, amb una entrada `income` de `2000` i `counterparty: "Usuari demo"`. El seu compte principal continua a `0`. |
| **PD-06** | PD-02 fet | `GET /api/transfers/limit` | `{ dailyLimit: 100000, remainingToday: 98175 }`: els 20,00 $ compten `1825`. |
| **PD-07** | CV-01 fet | El pagament de PD-02 amb `amount: 10962` (109,62 $) | `422 INSUFFICIENT_SUBACCOUNT_BALANCE`, `details: { currency: "USD" }`. No canvia cap saldo ni cap historial. |
| **PD-08** | CV-01 fet | El pagament de PD-02 amb `amount: 10961`, tot el saldo | `201`, `from.balance: 0`. |
| **PD-09** | CV-01 fet i un enviament en euros de `98000` avui | Pagament des del subcompte de `2500` (25,00 $), i després de `2192` (21,92 $) | El primer: `422 TRANSFER_LIMIT_EXCEEDED`, `details: { remainingToday: 2000 }` (25,00 $ són `2281`). El segon: `201`, perquè són exactament `2000`. |
| **PD-10** | Seed (sense USD) | `GET /api/transfers/quote?currency=USD&amount=2000`, i `POST /api/transfers` amb `currency: "USD"` i amb `currency: "BTC"` | `404 SUBACCOUNT_NOT_FOUND` en tots tres casos. |
| **PD-11** | CV-01 fet | `POST /api/transfers` amb `currency: "USD"` sense `source`; amb `source: "altre"`; amb `currency: "EUR"` i `source: "main"`; amb `source: "main"` sense `expectedCharge`; i `GET /api/transfers/quote?currency=EUR&amount=100` | `422 VALIDATION_ERROR` en tots els casos. |
| **PD-12** | CV-01 fet | Pagament des del subcompte amb `amount: 0`, i el quote amb `amount=0` | `422 INVALID_AMOUNT` en tots dos casos. |
| **PD-13** | Seed | `POST /api/transfers` a `usr-01` (un mateix) amb `currency: "BTC"` i `source: "subaccount"` | `422 SELF_TRANSFER`: es comprova abans que el subcompte. |
| **PD-14** | CV-01 fet | Dos pagaments de `6000` (60,00 $) des del subcompte alhora | Un `201` i un `422 INSUFFICIENT_SUBACCOUNT_BALANCE`. El subcompte queda a `4961` i mai és negatiu. |
| **PD-15** | CV-01 fet | El pagament de PD-02, fent fallar una escriptura a mig camí | L'error surt i no canvia cap saldo, cap moviment, cap historial ni cap avís. |
| **PD-16** | PD-02 fet | `GET /api/dev/outbox` | Un missatge `transfer_sent` a l'usuari 1, «Has enviat 20,00 $ a Izan.», i un `transfer_received` a Izan, «Usuari demo t'ha enviat 20,00 $: Entrades del concert.». |
| **PD-17** | Seed | `POST /api/transfers` de `2000` en euros a `usr-02`, com a 13.4 | `201` amb el mateix de 13.4 i, a més, `from: { id: "main", currency: "EUR", balance: 377521, isMain: true, rateBps: 10000 }`. |
| **PD-18** | Sense sessió | `GET /api/transfers/quote?currency=USD&amount=2000` | `401 UNAUTHENTICATED`. |

### Pantalla (T28.3)

| Id | Què fas | Què ha de sortir |
|---|---|---|
| **PDP-01** | Sense subcomptes, obre «Enviar» i tria un destinatari. | No hi ha selector «Divisa»: «Enviar» és com a la US-14. |
| **PDP-02** | Amb CV-01 fet, obre «Enviar» i tria Izan. | Sota el destinatari, el selector «Divisa» amb EUR (per defecte) i «USD · Dòlar nord-americà · 109,61 $». |
| **PDP-03** | Tria USD i escriu `20`. | «20,00 $» i, a sota en gris, «Saldo en USD: 109,61 $». Amb l'import a 0, «Continuar» està desactivat. |
| **PDP-04** | Toca «Continuar». | «Confirmar» mostra Izan, «20,00 $», «Es cobra de: Subcompte USD» i el saldo que hi quedarà, 89,61 $. No hi ha comissió. |
| **PDP-05** | Toca «Confirmar enviament». | El tic verd «Has enviat 20,00 $ a Izan» amb el saldo del subcompte; 1,5 s després, Inici. |
| **PDP-06** | Abans de la US-42, escriu `109,62`. | «No tens prou saldo en USD.» en vermell, i «Continuar» desactivat. |
| **PDP-07** | Amb el límit diari gairebé gastat (PD-09), escriu `25`. | «Has superat el límit diari de 1.000,00 €.», i «Continuar» desactivat. |
| **PDP-08** | Al detall del subcompte en dòlars, mira l'historial. | «−20,00 $» en vermell, amb «Izan» i «Entrades del concert». |
| **PDP-09** | Inicia sessió com a Izan. | A Inici, «+18,25 €» en verd. |
| **PDP-10** | Atura el backend i confirma un pagament. | «No hi ha connexió amb el servidor. Torna-ho a provar.» sota el botó. No canvia cap saldo. |

---

## US-42 · Pagar en divisa des dels euros

### API (T42.1)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **PE-01** | CV-01 fet | `GET /api/transfers/quote?currency=USD&amount=15000` | `200` `{ currency: "USD", amount: 15000, rateBps: 9123, eurAmount: 13685, source: "main", subaccountBalance: 10961, commission: 205, charge: 13890, premium: null }`. |
| **PE-02** | CV-01 fet | `POST /api/transfers` amb `{ toUserId: "usr-05", amount: 15000, currency: "USD", source: "main", expectedCharge: 13890 }` | `201`: `balance: 355481`; `movement`: `mov-32`, `expense`, `13890`, «Transferència enviada», `counterparty: "Izan"`, `fx: { currency: "USD", amount: 15000, rateBps: 9123 }`, `commission: 205`; `from`: `main` amb `355481`. El subcompte continua a `10961`. |
| **PE-03** | PE-02 fet | Com a Izan, `GET /api/home` | `balance: 13685`. El primer moviment: `income`, `13685`, «Transferència rebuda», `fx: { currency: "USD", amount: 15000, rateBps: 9123 }`, `commission: null`. |
| **PE-04** | PE-02 fet | `GET /api/transfers/limit` | `remainingToday: 86315`: compten els `13685`, sense la comissió. |
| **PE-05** | CV-01 fet | El pagament de PE-02 amb `expectedCharge: 13841` | `409 QUOTE_CHANGED`, «El tipus de canvi ha canviat. Revisa l'import.», amb `details.quote` igual a la resposta de PE-01. No canvia res. |
| **PE-06** | CV-01 fet | El quote de `400000` (4.000,00 $), i el pagament des dels euros amb `expectedCharge: 370394` | El quote: `eurAmount: 364920`, `commission: 5474`, `charge: 370394` i `source: null`. El pagament: `422 INSUFFICIENT_BALANCE`, abans que el límit diari. |
| **PE-07** | CV-01 fet | Pagament des dels euros de `110000` (1.100,00 $) amb `expectedCharge: 101858` | `422 TRANSFER_LIMIT_EXCEEDED`, `details: { remainingToday: 100000 }`: compten `100353`. |
| **PE-08** | CV-01 fet | Pagament des dels euros de `1000` (10,00 $) amb `expectedCharge: 963` | `201`, `commission: 50`, el mínim (l'1,5 % de `913` serien `14`). L'`eurAmount` és `913`, l'arrodoniment cap amunt de la P162 (abans `912`). El servidor no mira que el subcompte en tenia prou (P149). |
| **PE-09** | PE-02 fet | `GET /api/movements` | `mov-32` amb `fx` i `commission: 205`. Els 30 moviments del seed tenen `fx: null` i `commission: null`. |
| **PE-10** | PE-02 fet | `GET /api/dev/outbox` | «Has enviat 150,00 $ a Izan.» i «Usuari demo t'ha enviat 150,00 $.». |

### Pantalla (T42.2)

| Id | Què fas | Què ha de sortir |
|---|---|---|
| **PEP-01** | Amb CV-01 fet, tria USD, escriu `150` i toca «Continuar». | Ja no surt «No tens prou saldo en USD.». «Confirmar» mostra «Es cobra de: Compte en euros», «1 € = 1,10 $», «Comissió: 2,05 €» en vermell i «Se't descomptaran 138,90 €». |
| **PEP-02** | Toca «Confirmar enviament». | El tic verd «Has enviat 150,00 $ a Izan» amb el saldo en euros, 3.554,81 €; 1,5 s després, Inici. |
| **PEP-03** | A Inici i a Moviments, mira el primer moviment. | «−138,90 €» en vermell i, a sota en gris, «150,00 $ · 1 € = 1,10 $» i «Comissió: 2,05 €». |
| **PEP-04** | Escriu `4000` en dòlars. | «No tens prou saldo.» en vermell, i «Continuar» desactivat. |
| **PEP-05** | Com a client premium amb un subcompte en dòlars a 0, paga 150,00 $. | «Confirmar» diu «Sense comissió» en verd i «Se't descomptaran 136,85 €». |
| **PEP-06** | Amb el quote de PEP-01 a la pantalla, fes que el servidor respongui `QUOTE_CHANGED` i toca «Confirmar enviament». | «El tipus de canvi ha canviat. Revisa l'import.» amb les xifres noves. No s'envia res fins que es torna a confirmar. |
| **PEP-07** | Amb el resum de PEP-01 a la pantalla, atura el backend i toca «Confirmar enviament»; després torna a intentar-ho amb `SIMULATE_ERROR_RATE=1`. | «No hi ha connexió amb el servidor. Torna-ho a provar.» / «S'ha produït un error inesperat. Torna-ho a provar més tard.» sota del botó, amb «138,90 €» encara pintat; cap saldo canvia i es pot tornar a provar. |

---

## US-29 · Canvi sense comissió per al client premium

### API (T29.1)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **PM-01** | Seed | Com a usuari 1, `GET /api/users`; com a client premium, `GET /api/home` | La llista inicial: Alicia, Client premium, Huabin, Izan, Jiajun, Junhao, Martí i Usuari nou. El client premium té `balance: 1000000`. |
| **PM-02** | Client premium amb el subcompte `sub-01` en dòlars | `GET /api/exchanges/quote?fromCurrency=EUR&toCurrency=USD&amount=490000` | `200` `{ amount: 490000, commission: 0, charge: 490000, received: 537104, premium: { monthlyLimit: 500000, remainingThisMonth: 10000, overLimit: 0 } }`: el que queda després del canvi (P158). |
| **PM-03** | PM-02 | `POST /api/exchanges` amb aquest canvi | `201`, `commission: 0`. El compte principal queda a `510000`. |
| **PM-04** | PM-03 fet | `GET /api/exchanges/quote?fromCurrency=EUR&toCurrency=USD&amount=30000` | `{ amount: 30000, commission: 300, charge: 30300, received: 32884, premium: { monthlyLimit: 500000, remainingThisMonth: 0, overLimit: 20000 } }`: l'exemple de 4.900 € + 300 € de la US-29. |
| **PM-05** | PM-03 fet | `POST /api/exchanges` amb el canvi de PM-04 | `201`, `commission: 300`. El compte principal queda a `479700`. |
| **PM-06** | PM-05 fet | El quote d'EUR a USD amb `amount=10000` | `commission: 150`, la normal, i `premium.remainingThisMonth: 0`, `overLimit: 10000`. |
| **PM-07** | PM-05 fet, amb el rellotge a `2026-12-01T00:00:00+01:00` | El quote d'EUR a USD amb `amount=10000` | `commission: 0` i `remainingThisMonth: 490000`: el límit torna a començar el dia 1 a les 00:00 de Madrid. A `2026-11-30T23:59:59+01:00` encara era `0`. |
| **PM-08** | CV-01 fet (usuari 1, estàndard) | El quote d'EUR a USD amb `amount=10000` | `commission: 150` i `premium: null`. CV-01 a CV-23 donen el mateix que abans. |
| **PM-09** | Client premium amb `sub-01` en dòlars a 0 | El quote de pagament de 150,00 $ (`15000`), i el pagament des dels euros amb `expectedCharge: 13685` | El quote: `commission: 0`, `charge: 13685`, `premium: { monthlyLimit: 500000, remainingThisMonth: 486315, overLimit: 0 }`. El pagament: `201`, el compte principal a `986315`, i el límit del mes queda a `486315`. |
| **PM-10** | Client premium amb `sub-01` i un canvi de `10000` € a USD | Pagament de `2000` (20,00 $) des del subcompte, i després el quote d'un canvi | El quote d'un canvi de `10000` € a USD dona `remainingThisMonth: 480000` abans i després del pagament: els pagaments des del subcompte no compten. |
| **PM-11** | PM-03 fet i un quote de pagament de 150,00 $ fet abans de PM-03 (`charge: 13685`) | El pagament des dels euros amb `expectedCharge: 13685` | `409 QUOTE_CHANGED`: ara passa el límit en `3685` i la comissió és `55`, així que `details.quote` porta `charge: 13740` i `premium: { monthlyLimit: 500000, remainingThisMonth: 0, overLimit: 3685 }`. No canvia res. |
| **PM-12** | PM-03 fet | `POST /api/exchanges` d'USD a EUR amb `amount: 20000` (200,00 $) | `201`: l'import en euros és `18246`, en passa `8246`, la base en dòlars és `9039` i la comissió, `136` (1,36 $). `received: 18246`. |
| **PM-13** | PM-05 fet | `GET /api/movements` del client premium | El moviment del canvi de PM-05: `expense`, `30300`, `fx: { currency: "USD", amount: 32884, rateBps: 9123 }`, `commission: 300`. El de PM-03: `490000`, `commission: 0`. |
| **PM-14** | Sense sessió | `GET /api/exchanges/quote?fromCurrency=EUR&toCurrency=USD&amount=100` | `401 UNAUTHENTICATED`. |
| **PM-15** | CV-01 fet | El quote d'EUR a EUR, d'EUR a `BTC`, amb `amount=0` i d'USD a EUR amb `amount=1` | `422 SAME_CURRENCY`, `404 SUBACCOUNT_NOT_FOUND`, `422 INVALID_AMOUNT` i `422 AMOUNT_TOO_SMALL`. |

### Pantalla (T29.2)

| Id | Què fas | Què ha de sortir |
|---|---|---|
| **PMP-01** | Com a client premium, canvia 100,00 € a dòlars. | El resum diu «Sense comissió» en verd i, a sota en gris, «Et queden 4.900,00 € sense comissió aquest mes» (el que queda després d'aquest canvi, P158). «Se't descomptaran 100,00 €». |
| **PMP-02** | Després de PM-03, canvia 300,00 €. | «Comissió: 3,00 €» en vermell i, a sota, «Passes el límit en 200,00 €: només pagues comissió d'aquesta part». |
| **PMP-03** | A Moviments, mira els dos canvis. | El de 300,00 € mostra «Comissió: 3,00 €» en gris sota l'import; el de 4.900,00 €, no. |
| **PMP-04** | Com a usuari 1, canvia 100,00 € a dòlars. | «Comissió: 1,50 €», com a CVP-05. Mai «Sense comissió». |

---

## Criteris d'acceptació i proves (US-28, US-42 i US-29)

| Criteri d'acceptació | Proves |
|---|---|
| US-28 · Selector «Divisa» amb EUR i els subcomptes amb el saldo; sense subcomptes no surt | PD-10, PDP-01, PDP-02 |
| US-28 · L'import en la divisa i «Saldo en USD»; amb 0, «Continuar» desactivat | PD-01, PD-12, PDP-03 |
| US-28 · «Confirmar» des del subcompte, sense comissió | PD-01, PD-02, PDP-04 |
| US-28 · «No tens prou saldo en USD.» | PD-07, PD-08, PD-14, PDP-06 |
| US-28 · El límit diari compta l'equivalent en euros | PD-06, PD-09, PDP-07 |
| US-28 · Tic verd amb el saldo del subcompte | PD-02, PDP-05 |
| US-28 · Qui rep: al subcompte o en euros sense comissió, i l'avís | PD-04, PD-05, PD-16, PDP-09 |
| US-28 · L'historial del subcompte mostra «−20,00 $» amb el nom i el concepte | PD-03, PDP-08 |
| US-28 · Si el saldo o el límit canvien abans de confirmar, el mateix missatge i no s'envia res | PD-07, PD-09, PD-14, PD-15 |
| US-28 · Error del servidor o de xarxa | PD-15, PDP-10 |
| US-42 · «Confirmar» des dels euros amb el tipus, la comissió i «Se't descomptaran» | PE-01, PE-02, PE-08, PEP-01 |
| US-42 · «No tens prou saldo.» si tampoc hi ha prou euros | PE-06, PEP-04 |
| US-42 · El premium compta per al límit mensual | PM-09, PM-11, PEP-05 |
| US-42 · Tic verd amb el saldo en euros | PE-02, PEP-02 |
| US-42 · Moviment en euros amb la divisa, el tipus i la comissió | PE-02, PE-09, PEP-03 |
| US-42 · Qui rep, igual que a la US-28 | PE-03, PE-10 |
| US-42 · El tipus o la comissió canvien entre «Continuar» i «Confirmar» | PE-05, PM-11, PEP-06 |
| US-42 · Error del servidor o de xarxa: missatge sota el botó i cap saldo canviat | PEP-07 |
| US-29 · Usuari premium al seed; fins a 5.000,00 € al mes sense comissió | PM-01, PM-02, PM-03 |
| US-29 · Els pagaments des dels euros compten; els del subcompte, no | PM-09, PM-10 |
| US-29 · «Sense comissió» i «Et queden X €» | PM-02, PMP-01 |
| US-29 · Comissió només de la part que passa el límit | PM-04, PM-05, PM-12, PMP-02 |
| US-29 · Després del límit, la comissió normal fins al dia 1 a les 00:00 de Madrid | PM-06, PM-07 |
| US-29 · Als moviments, la comissió en gris només si n'hi ha | PM-13, PMP-03 |
| US-29 · El client estàndard no canvia | PM-08, PMP-04 |
| US-29 · El servidor calcula; si el límit canvia, s'aplica el que toca | PM-05, PM-11 |
