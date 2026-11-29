# Proves d'acceptació · Perfil, contrasenya i notificacions (US-36, US-37 i US-38)

Proves d'acceptació de les històries del perfil, escrites a partir dels criteris de `docs/us/US-36.md`, `US-37.md` i `US-38.md` i del contracte de l'[apartat 22 de `docs/api.md`](api.md#22-perfil-contrasenya-i-notificacions-us-36-us-37-i-us-38). Tasca: T36.1 (issue #347).

Les proves que depenen d'una proposta del contracte porten la proposta entre parèntesis (p. ex. «P166»). Totes es van validar a la revisió de la PR #382.

## Índex

1. [Com fer servir aquest document](#com-fer-servir-aquest-document)
2. [Dades de partida](#dades-de-partida)
3. [US-36 · Editar el perfil](#us-36--editar-el-perfil)
4. [US-37 · Canviar la contrasenya](#us-37--canviar-la-contrasenya)
5. [US-38 · Preferències de notificacions](#us-38--preferències-de-notificacions)
6. [Criteris d'acceptació i proves](#criteris-dacceptació-i-proves)

---

## Com fer servir aquest document

Cada història té dues taules, com a [`docs/proves-acces.md`](proves-acces.md):

- **API:** proves del backend. Cada fila es converteix en un test de pytest a la tasca indicada, amb l'id de la prova al nom del test. Les que depenen del temps fixen el rellotge (`models/clock.py`).
- **Pantalla:** proves del frontend. Es comproven a mà amb l'app arrencada i, quan es pugui, amb un test de Vitest del ViewModel.

Per llegir el codi o els avisos que «arriben» a l'usuari es fa servir la bústia simulada: `GET /api/dev/outbox?to=<identifier>` ([`api.md` §8.12](api.md#812-get-apidevoutbox)).

Cada ruta nova té, a més, la prova de `401 UNAUTHENTICATED` sense sessió (EP-01, CC-12, NT-11).

## Dades de partida

- Seed acabat de carregar (`POST /api/dev/reset` o un client nou de pytest).
- Sessió de l'**usuari 1**: `demo@evolt.test`, contrasenya `Evolt2026`, nom «Usuari demo», `@demo`, telèfon de la cerca `+34611223307` ([`api.md` §13.9](api.md#139-model-intern)).
- Altres usuaris que surten a les proves: Huabin (`usr-04`, `huabin@evolt.test`, telèfon `+34611223302`) i l'Izan (`usr-05`, `izan@evolt.test`).
- Rellotge fixat a **T0 = `2026-11-28T10:00:00+01:00`** a les proves que depenen del temps. «T0 + 9:59» vol dir 9 minuts i 59 segons després de T0.
- Dada nova de les proves: `usuari.demo@evolt.test`, que no és de ningú. Contrasenya nova vàlida: `Platja2026`.

---

## US-36 · Editar el perfil

### API (T36.2)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **EP-01** | Sense sessió | `GET /api/profile`, `POST /api/profile`, `POST /api/profile/identifier/code` i `POST /api/profile/identifier` | `401 UNAUTHENTICATED` a totes quatre. |
| **EP-02** | — | `GET /api/profile` | `200` `{ id: "usr-01", name: "Usuari demo", username: "demo", identifier: "demo@evolt.test", identifierType: "email" }`. Cap clau de contrasenya ni de codi. |
| **EP-03** | — | `POST /api/profile` amb `{ name: "Huabin Fu" }` | `200` amb `name: "Huabin Fu"`; la resta del `Profile`, com a EP-02. Un `GET /api/profile` posterior dona el mateix. |
| **EP-04** | — | `POST /api/profile` amb `{ name: "  Huabin Fu " }` | `200` amb `name: "Huabin Fu"`: es treuen els espais dels extrems. |
| **EP-05** | — | `POST /api/profile` amb `{ name: "" }` i amb `{ name: "   " }` | `422 INVALID_NAME`, «El nom no pot estar buit.». El nom continua sent «Usuari demo». |
| **EP-06** | — | `POST /api/profile` amb un nom de 40 caràcters | `200`: 40 és el màxim permès. |
| **EP-07** | — | `POST /api/profile` amb un nom de 41 caràcters | `422 VALIDATION_ERROR`. El nom no canvia (P163). |
| **EP-08** | — | `POST /api/profile` sense `name`, o amb `name: 12` | `422 VALIDATION_ERROR`. |
| **EP-09** | EP-03 fet | Amb la sessió de Huabin, `GET /api/users?q=huabin%20fu` | L'usuari 1 surt amb `name: "Huabin Fu"` i `username: "demo"`. |
| **EP-10** | EP-03 fet | L'usuari 1 envia 20,00 € a l'Izan (`POST /api/transfers`) i es mira la bústia de l'Izan | El moviment de l'Izan té `counterparty: "Huabin Fu"` i l'avís diu «Huabin Fu t'ha enviat 20,00 €.». |
| **EP-11** | Un enviament de l'usuari 1 a l'Izan fet abans d'EP-03 | Fer EP-03 i llegir els moviments de l'Izan | El moviment antic continua amb `counterparty: "Usuari demo"` (P164). |
| **EP-12** | — | `POST /api/profile/identifier/code` amb `{ identifier: "Usuari.Demo@Evolt.test" }` | `200` `{ identifier: "usuari.demo@evolt.test" }`. A la bústia de `usuari.demo@evolt.test`, un `verification_code` pel canal `email` amb un `code` de 6 xifres i el text «El teu codi d'Evolt és <codi>. Caduca en 10 minuts.». A `demo@evolt.test` no arriba res. |
| **EP-13** | — | `POST /api/profile/identifier/code` amb `{ identifier: "612 34 56 78" }` | `200` `{ identifier: "+34612345678" }`. El codi surt pel canal `sms` a `+34612345678`. |
| **EP-14** | — | `POST /api/profile/identifier/code` amb `{ identifier: "DEMO@evolt.test" }` | `422 SAME_IDENTIFIER`, «Aquest ja és el teu email o telèfon.». No s'envia cap codi. |
| **EP-15** | — | `POST /api/profile/identifier/code` amb `{ identifier: "huabin@evolt.test" }` | `409 ALREADY_REGISTERED`, «Aquest email o telèfon ja té un compte.». No s'envia cap codi. |
| **EP-16** | Un compte pendent `ana@x.com` (registrat sense verificar) | `POST /api/profile/identifier/code` amb `{ identifier: "ana@x.com" }` | `409 ALREADY_REGISTERED`: també compten els comptes pendents. |
| **EP-17** | — | `POST /api/profile/identifier/code` amb `{ identifier: "611 22 33 02" }` (el telèfon de Huabin) | `409 ALREADY_REGISTERED` (P166). |
| **EP-18** | — | `POST /api/profile/identifier/code` amb `{ identifier: "ana@" }`, o sense el camp | `422 VALIDATION_ERROR`. |
| **EP-19** | EP-12 fet a T0 | A T0 + 1:00, `POST /api/profile/identifier` amb `usuari.demo@evolt.test` i el codi de la bústia | `200` amb `identifier: "usuari.demo@evolt.test"` i `identifierType: "email"`. |
| **EP-20** | EP-19 fet | `POST /api/auth/login` amb `usuari.demo@evolt.test` / `Evolt2026` | `200` amb un `token`. |
| **EP-21** | EP-19 fet | `POST /api/auth/login` amb `demo@evolt.test` / `Evolt2026` | `401 INVALID_CREDENTIALS`: la dada antiga ja no serveix. |
| **EP-22** | EP-19 fet | `GET /api/home` amb el token de la sessió d'abans del canvi | `200`: canviar la dada no tanca cap sessió. |
| **EP-23** | EP-13 fet | `POST /api/profile/identifier` amb `+34612345678` i el codi | `200` amb `identifierType: "phone"`. Amb la sessió de Huabin, `GET /api/users?q=612345678` troba l'usuari 1 (P168). |
| **EP-24** | EP-12 fet a T0 | A T0 + 9:59, verificar amb el codi correcte | `200`: el codi encara és vàlid. |
| **EP-25** | EP-12 fet a T0 | A T0 + 10:00, verificar amb el codi correcte | `422 CODE_EXPIRED`, «El codi no és correcte o ha caducat.». La dada no canvia. |
| **EP-26** | EP-12 fet | Verificar amb un codi incorrecte | `422 INVALID_CODE`, «El codi no és correcte o ha caducat.». La dada no canvia. |
| **EP-27** | EP-12 fet | 5 codis incorrectes seguits | Els 4 primers, `422 INVALID_CODE`; el 5è, `429 TOO_MANY_ATTEMPTS`, «Has fet massa intents. Demana un codi nou.». |
| **EP-28** | EP-27 fet | Verificar amb el codi correcte | `429 TOO_MANY_ATTEMPTS`. `POST /api/auth/login` amb `demo@evolt.test` / `Evolt2026` continua donant `200`. |
| **EP-29** | EP-27 fet | `POST /api/profile/identifier/code` amb la mateixa dada i verificar amb el codi nou | `200`: el codi nou torna a tenir 5 intents i 10 minuts. |
| **EP-30** | EP-12 fet dues vegades seguides | Verificar amb el **primer** codi | `422 INVALID_CODE`: el codi anterior ha deixat de servir. Amb el segon, `200`. |
| **EP-31** | Cap canvi pendent | `POST /api/profile/identifier` amb `usuari.demo@evolt.test` i `"123456"` | `422 INVALID_CODE`. No compta com a intent. |
| **EP-32** | EP-12 fet | Verificar amb `izan@evolt.test` i el codi de la bústia de `usuari.demo@evolt.test` | `422 INVALID_CODE`: el codi només val per a la dada per a la qual s'ha demanat. |
| **EP-33** | EP-12 fet | Verificar amb `code: "12345"` o `code: 123456` | `422 VALIDATION_ERROR`. No compta com a intent. |
| **EP-34** | EP-12 fet; després, un altre usuari es registra amb `usuari.demo@evolt.test` | Verificar amb el codi correcte | `409 ALREADY_REGISTERED`. La dada de l'usuari 1 no canvia. |

### Pantalla (T36.3)

| Id | Què fas | Què has de veure |
|---|---|---|
| **EPP-01** | A «Perfil», toca «Editar el perfil ›». | «Editar el perfil» amb la capçalera «← Perfil», l'avatar «UD», «Nom visible» amb «Usuari demo», «@demo» en gris (no es pot editar) i «Email o telèfon» amb `demo@evolt.test` i el botó «Canviar». |
| **EPP-02** | Sense tocar res. | «Desar» desactivat: el nom no ha canviat. |
| **EPP-03** | Esborra el nom. | «El nom no pot estar buit.» i «Desar» desactivat. |
| **EPP-04** | Escriu «Huabin Fu» i toca «Desar». | Surt «Perfil actualitzat.», torna a «Perfil» i l'avatar és «HF». |
| **EPP-05** | Després d'EPP-04, entra amb el compte de Huabin a «Enviar diners» i cerca «huabin fu». | Surt «Huabin Fu» amb «@demo». |
| **EPP-06** | Escriu un nom i toca «← Perfil» sense desar. | Torna sense preguntar; en tornar a entrar, el nom és l'anterior. |
| **EPP-07** | Toca «Canviar». | «Canviar l'email o el telèfon» amb una casella i «Enviar codi». |
| **EPP-08** | Escriu `huabin@evolt.test` i toca «Enviar codi». | «Aquest email o telèfon ja té un compte.». |
| **EPP-09** | Escriu `demo@evolt.test` i toca «Enviar codi». | «Aquest ja és el teu email o telèfon.». |
| **EPP-10** | Escriu `usuari.demo@evolt.test` i toca «Enviar codi». | «Verifica'l» amb 6 caselles i «Envia'm un codi nou». |
| **EPP-11** | Escriu un codi incorrecte. | «El codi no és correcte o ha caducat.». |
| **EPP-12** | Escriu el codi de la bústia. | «Email actualitzat.» i torna a «Editar el perfil», amb `usuari.demo@evolt.test`. |
| **EPP-13** | Tanca la sessió i entra amb `usuari.demo@evolt.test` / `Evolt2026`. Després, prova `demo@evolt.test`. | La primera entra; la segona dona «L'email, el telèfon o la contrasenya no són correctes.». |
| **EPP-14** | Repeteix EPP-10 amb un telèfon i verifica'l. | «Telèfon actualitzat.». |
| **EPP-15** | A «Verifica'l», escriu 5 codis incorrectes. | Les caselles es bloquegen i surt «Has fet massa intents. Demana un codi nou». La dada antiga continua funcionant. |
| **EPP-16** | Amb el backend aturat, toca «Desar» o «Enviar codi». | Sota el botó, «No hi ha connexió amb el servidor. Torna-ho a provar.». No canvia res. |
| **EPP-17** | Amb un error simulat del servidor, toca «Desar». | Sota el botó, «S'ha produït un error inesperat. Torna-ho a provar més tard.». |
| **EPP-18** | A «Nom visible», intenta escriure un nom de 41 caràcters. | La casella s'atura als 40 caràcters i no surt cap missatge. |

---

## US-37 · Canviar la contrasenya

### API (T37.1)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **CC-01** | Dues sessions de l'usuari 1, A i B | Amb A, `POST /api/profile/password` amb `{ currentPassword: "Evolt2026", newPassword: "Platja2026" }` | `200` `{ status: "ok" }`. |
| **CC-02** | CC-01 fet | `GET /api/home` amb A i amb B | Amb A, `200`: aquesta sessió continua. Amb B, `401 UNAUTHENTICATED`: les altres es tanquen. |
| **CC-03** | CC-01 fet | `POST /api/auth/login` amb `Platja2026` i amb `Evolt2026` | Amb la nova, `200`; amb l'antiga, `401 INVALID_CREDENTIALS`. |
| **CC-04** | CC-01 fet | `GET /api/dev/outbox?to=demo@evolt.test` | Un missatge `password_changed` pel canal `email` amb el text «La contrasenya d'Evolt s'ha canviat. Si no has estat tu, recupera-la amb «He oblidat la contrasenya».», sense `code` ni `link`. Cap missatge conté la contrasenya. |
| **CC-05** | — | Canviar-la amb `Evolt2026` → `platja2026`, `Platja` i `PlatjaNova` | `422 WEAK_PASSWORD` a les tres. La contrasenya no canvia. |
| **CC-06** | — | Canviar-la amb `currentPassword: "Dolenta1"` → `Platja2026` | `422 WRONG_CURRENT_PASSWORD`, «La contrasenya actual no és correcta.». La contrasenya no canvia i no hi ha cap missatge a la bústia. |
| **CC-07** | — | Canviar-la amb `currentPassword: "Dolenta1"` → `platja` | `422 WEAK_PASSWORD`: la política es comprova abans que l'actual, i no compta com a error. |
| **CC-08** | — | Canviar-la amb `Evolt2026` → `Evolt2026` | `422 SAME_PASSWORD`, «La contrasenya nova ha de ser diferent de l'actual.». |
| **CC-09** | — | Sense `newPassword`, amb `currentPassword: 2026`, o amb una nova de més de 72 bytes | `422 VALIDATION_ERROR`. |
| **CC-10** | — | 5 `WRONG_CURRENT_PASSWORD` seguits amb la sessió A | Els 4 primers, `422 WRONG_CURRENT_PASSWORD`; el 5è, `401 TOO_MANY_PASSWORD_ATTEMPTS`. Després, `GET /api/home` amb A dona `401 UNAUTHENTICATED`; una altra sessió B continua oberta i `Evolt2026` continua servint per entrar (P171). |
| **CC-11** | — | 4 errors, després `Evolt2026` → `Evolt2026` (`SAME_PASSWORD`) i després 4 errors més | Cap `401`: el comptador torna a zero quan l'actual és correcta. |
| **CC-12** | Sense sessió | `POST /api/profile/password` | `401 UNAUTHENTICATED`. |
| **CC-13** | CC-10 fet | `POST /api/auth/login` amb `demo@evolt.test` / `Evolt2026` | `200`: els errors d'aquí no compten per al bloqueig del login. |

### Pantalla (T37.2)

| Id | Què fas | Què has de veure |
|---|---|---|
| **CCP-01** | A «Perfil», toca «Canviar la contrasenya ›». | La capçalera «← Perfil», «Contrasenya actual», «Contrasenya nova» amb, a sota en gris, «Mínim 8 caràcters, amb una majúscula i un número.», «Repeteix la contrasenya nova» i el botó lila «Canviar la contrasenya», desactivat. |
| **CCP-02** | Omple només dues caselles. | El botó continua desactivat fins que les tres estan plenes. |
| **CCP-03** | Escriu `platja2026` a «Contrasenya nova». | Sota la casella, «La contrasenya ha de tenir 8 caràcters, una majúscula i un número.». |
| **CCP-04** | Escriu `Platja2026` i, a la tercera, `Platja2025`. | «Les contrasenyes no coincideixen», sense punt final. |
| **CCP-05** | Escriu `Evolt2026` com a actual i com a nova. | «La contrasenya nova ha de ser diferent de l'actual.». |
| **CCP-06** | Escriu una actual incorrecta i toca el botó. | «La contrasenya actual no és correcta.» i la casella «Contrasenya actual» es buida. |
| **CCP-07** | Repeteix CCP-06 fins a 5 vegades seguides. | La sessió es tanca i l'app torna a «Inicia sessió» amb el missatge «La sessió s'ha tancat per massa intents.». |
| **CCP-08** | Escriu `Evolt2026` / `Platja2026` / `Platja2026` i toca el botó. | Torna a «Perfil» i a baix surt durant 2 s «Contrasenya canviada.». La sessió continua. |
| **CCP-09** | Després de CCP-08, mira la bústia de `demo@evolt.test`. | L'avís de CC-04. |
| **CCP-10** | Escriu alguna cosa i toca «← Perfil». | Torna sense preguntar i sense canviar res. |
| **CCP-11** | Amb el backend aturat o amb un error simulat, toca el botó. | Sota el botó, el text de xarxa o el d'error inesperat. La contrasenya no canvia. |

---

## US-38 · Preferències de notificacions

### API (T38.1)

| Id | Situació inicial | Acció | Resultat esperat |
|---|---|---|---|
| **NT-01** | — | `GET /api/profile/notifications` | `200` `{ payments: true, requests: true, savings: true, budgets: true }`. |
| **NT-02** | Un usuari nou registrat i verificat | `GET /api/profile/notifications` amb la seva sessió | Les quatre a `true`. |
| **NT-03** | — | `POST /api/profile/notifications` amb `{ requests: false }` | `200` `{ payments: true, requests: false, savings: true, budgets: true }`. |
| **NT-04** | NT-03 fet | Tancar la sessió, tornar a entrar i fer `GET /api/profile/notifications` | `requests: false`: les preferències són del servidor. |
| **NT-05** | — | `POST /api/profile/notifications` amb `{}`, `{ security: false }`, `{ email: true }` o `{ payments: "no" }` | `422 VALIDATION_ERROR`. Les preferències no canvien. |
| **NT-06** | NT-03 fet | L'Izan demana 12,00 € a l'usuari 1 amb el concepte «Entrades» (`POST /api/money-requests`) | `201`. La sol·licitud surt a les de l'usuari 1, però a la bústia de `demo@evolt.test` **no** arriba cap `money_request` nou. |
| **NT-07** | — | Fer NT-06 amb `requests: true` | Arriba «Izan et demana 12,00 €: Entrades.» com a `money_request`. |
| **NT-08** | NT-06 fet | `POST /api/profile/notifications` amb `{ requests: true }` i mirar la bústia | Els missatges que ja hi eren no canvien i el de NT-06 no apareix després. |
| **NT-09** | `{ payments: false }` | L'usuari 1 envia 20,00 € a l'Izan | L'enviament es fa (`201`). L'usuari 1 no rep `transfer_sent`; l'Izan, que ho té tot activat, sí que rep `transfer_received`. |
| **NT-10** | Les quatre a `false` | `POST /api/auth/forgot-password` amb `demo@evolt.test`, i canviar la contrasenya (CC-01) | Arriben el `password_reset` i el `password_changed`: Seguretat sempre està activa. |
| **NT-11** | Sense sessió | `GET` i `POST /api/profile/notifications` | `401 UNAUTHENTICATED`. |
| **NT-12** | NT-03 fet | `POST /api/dev/reset` i `GET /api/profile/notifications` | Les quatre tornen a `true`. |

Quan les rutes de les altres històries siguin a `develop`, la T38.1 hi afegeix una prova per preferència amb el seu `type` ([`api.md` §22.7](api.md#227-quins-avisos-filtra-cada-preferència)): `incoming_transfer` amb `payments`, `money_request_rejected` amb `requests`, `auto_contribution_failed` amb `savings` i `budget_warning` amb `budgets`.

### Pantalla (T38.2)

| Id | Què fas | Què has de veure |
|---|---|---|
| **NTP-01** | A «Perfil», toca «Notificacions ›». | La capçalera «← Perfil» i quatre interruptors, «Pagaments», «Sol·licituds», «Estalvi» i «Pressupostos», cadascun amb què inclou en gris a sota. Tots activats. |
| **NTP-02** | Mira sota els interruptors. | La fila «Seguretat» amb «Sempre activa» en gris, sense interruptor. |
| **NTP-03** | Desactiva «Sol·licituds». | L'interruptor canvia i a baix surt durant 2 s «Preferències desades.». No hi ha botó «Desar». |
| **NTP-04** | Tanca la sessió, torna a entrar i obre «Notificacions». | «Sol·licituds» continua desactivat. |
| **NTP-05** | Amb el backend aturat, toca un interruptor. | Torna a la posició d'abans i surt «No s'han pogut desar les preferències. Torna-ho a provar.». |
| **NTP-06** | Amb «Sol·licituds» desactivat, l'Izan et demana 12,00 €. | La sol·licitud surt a «Sol·licituds rebudes» (US-16), però no arriba a la bústia. |

---

## Criteris d'acceptació i proves

| Criteri d'acceptació | Proves |
|---|---|
| US-36 · 1. «Editar el perfil» amb l'avatar, el nom, l'@usuari no editable i «Canviar» | EP-02, EPP-01 |
| US-36 · 2. Nom d'1 a 40 caràcters; buit, missatge i «Desar» desactivat; desactivat si no canvia | EP-05, EP-06, EP-07, EP-08, EPP-02, EPP-03, EPP-18 |
| US-36 · 3. «Perfil actualitzat.» i el nom nou a tot arreu | EP-03, EP-04, EP-09, EP-10, EP-11, EPP-04, EPP-05 |
| US-36 · 4. «Canviar»: dada d'un altre compte o la meva | EP-14, EP-15, EP-16, EP-17, EP-18, EPP-07, EPP-08, EPP-09 |
| US-36 · 5. Codi de 6 xifres a la dada nova, 10 minuts, codi nou i codi dolent | EP-12, EP-13, EP-24, EP-25, EP-26, EP-30, EP-31, EP-32, EP-33, EPP-10, EPP-11 |
| US-36 · 6. «Email actualitzat.» o «Telèfon actualitzat.»; s'entra amb la dada nova | EP-19, EP-20, EP-21, EP-23, EP-34, EPP-12, EPP-13, EPP-14 |
| US-36 · 7. 5 codis incorrectes: bloqueig i la dada antiga continua | EP-27, EP-28, EP-29, EPP-15 |
| US-36 · 8. «← Perfil» torna sense desar | EPP-06 |
| US-36 · 9. Errors de servidor i de xarxa | EPP-16, EPP-17 |
| US-36 · Casos especials: no es tanca cap sessió | EP-22 |
| US-37 · 1. Formulari amb les tres caselles i el botó lila | CCP-01 |
| US-37 · 2. Botó desactivat fins que les tres estan plenes | CCP-02 |
| US-37 · 3. Regles, no coincideixen i igual que l'actual | CC-05, CC-07, CC-08, CC-09, CCP-03, CCP-04, CCP-05 |
| US-37 · 4. Actual incorrecta: missatge, no canvia res i es buida la casella | CC-06, CCP-06 |
| US-37 · 5. 5 actuals incorrectes seguides tanquen la sessió | CC-10, CC-11, CC-13, CCP-07 |
| US-37 · 6. «Contrasenya canviada.»; aquesta sessió continua i es tanquen les altres | CC-01, CC-02, CC-03, CCP-08 |
| US-37 · 7. Avís a la bústia | CC-04, CCP-09 |
| US-37 · 8. «← Perfil» torna sense canviar res | CCP-10 |
| US-37 · 9. Errors de servidor i de xarxa | CCP-11 |
| US-38 · 1. «Notificacions» amb un interruptor per tipus | NTP-01 |
| US-38 · 2. Pagaments, Sol·licituds, Estalvi i Pressupostos | NT-01, NTP-01 |
| US-38 · 3. «Seguretat» sempre activa | NT-05, NT-10, NTP-02 |
| US-38 · 4. Un usuari nou ho té tot activat | NT-01, NT-02, NT-12 |
| US-38 · 5. Es desa sol i «Preferències desades.» | NT-03, NTP-03 |
| US-38 · 6. Un tipus desactivat ja no arriba; els que hi eren es queden | NT-06, NT-07, NT-08, NT-09, NTP-06 |
| US-38 · 7. Es guarden al servidor | NT-04, NTP-04 |
| US-38 · 8. Si no es pot desar, l'interruptor torna on era | NT-05, NTP-05 |
| Les rutes noves demanen sessió | EP-01, CC-12, NT-11 |
