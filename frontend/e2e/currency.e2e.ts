import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { API_URL } from './env'
import { apiToken, firstMovement, homeBalance, logIn, resetBackend } from './support'

// US-28 · Pagar en divisa des del subcompte, US-42 · Pagar en divisa des dels euros and
// US-29 · Canvi sense comissió per al client premium (docs/proves-multidivisa.md,
// «Pantalla (T28.3)», «Pantalla (T42.2)» and «Pantalla (T29.2)»).
// Setup through the API: DV-03 (a USD sub-account) and CV-01 (100 € changed into 109,61 $).
// Izan is usr-05; the premium client (premium@evolt.test) starts with 10.000,00 €.

const DEMO = { identifier: 'demo@evolt.test', password: 'Evolt2026' }
const PREMIUM = { identifier: 'premium@evolt.test', password: 'Evolt2026' }
const IZAN = { identifier: 'izan@evolt.test', password: 'Evolt2026' }
const RED = 'rgb(220, 38, 38)'

async function post(request: APIRequestContext, user: typeof DEMO, path: string, data?: object): Promise<void> {
  const headers = { Authorization: `Bearer ${await apiToken(request, user)}` }
  const response = await request.post(`${API_URL}/api${path}`, { headers, data })
  expect(response.ok(), `${user.identifier} ${path}`).toBe(true)
}

/** DV-03, and CV-01 when `exchange` is set: 100 € into dollars. */
async function usdSubaccount(request: APIRequestContext, user: typeof DEMO, exchange: boolean): Promise<void> {
  await post(request, user, '/subaccounts', { currency: 'USD' })
  if (exchange) await post(request, user, '/exchanges', { fromCurrency: 'EUR', toCurrency: 'USD', amount: 10000 })
}

async function typeAmount(page: Page, amount: string): Promise<void> {
  for (const key of amount) await page.getByRole('button', { name: key, exact: true }).click()
}

/** «Enviar» to Izan in dollars, up to «Confirmar». */
async function sendDollars(page: Page, amount: string, concept?: string): Promise<void> {
  await page.goto('/pagaments/enviar?to=usr-05')
  await page.getByLabel('Divisa').selectOption('USD')
  await typeAmount(page, amount)
  if (concept !== undefined) await page.getByLabel('Concepte').fill(concept)
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeEnabled()
  await page.getByRole('button', { name: 'Continuar' }).click()
}

/** «Canviar» from euros to dollars, up to the summary. */
async function exchangeEuros(page: Page, amount: string): Promise<void> {
  await page.goto('/canviar')
  await page.getByLabel("Subcompte d'origen").selectOption('EUR')
  await page.getByLabel('Subcompte de destí').selectOption('USD')
  await typeAmount(page, amount)
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page).toHaveURL(/\/canviar\/resum$/)
}

const failWith = (code: string, status: number, extra: object = {}) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify({ code, message: 'x', ...extra }),
})

test.beforeEach(async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await resetBackend(request)
})

// US-28

test('PDP-01: without sub-accounts «Enviar» has no «Divisa»', async ({ page }) => {
  await logIn(page)
  await page.goto('/pagaments/enviar?to=usr-05')
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeVisible()
  await expect(page.getByLabel('Divisa')).toHaveCount(0)
})

test('PDP-02 to PDP-05 and PDP-08: 20 $ from the sub-account, without commission', async ({ page, request }) => {
  await usdSubaccount(request, DEMO, true)
  await logIn(page)
  await page.goto('/pagaments/enviar?to=usr-05')

  // PDP-02
  const currency = page.getByLabel('Divisa')
  await expect(currency).toHaveValue('EUR')
  await expect(currency.locator('option')).toContainText(['EUR', 'USD · Dòlar nord-americà · 109,61 $'])

  // PDP-03
  await currency.selectOption('USD')
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled()
  await typeAmount(page, '20')
  await expect(page.getByRole('main')).toContainText('20,00 $')
  await expect(page.getByText('Saldo en USD: 109,61 $')).toBeVisible()
  await page.getByLabel('Concepte').fill('Entrades del concert')

  // PDP-04
  await page.getByRole('button', { name: 'Continuar' }).click()
  const main = page.getByRole('main')
  await expect(main).toContainText('Izan')
  await expect(main).toContainText('20,00 $')
  await expect(main).toContainText('Subcompte USD')
  await expect(main).toContainText('89,61 $')
  await expect(main).not.toContainText('Comissió')

  // PDP-05
  await page.getByRole('button', { name: 'Confirmar enviament' }).click()
  await expect(page.getByText('Has enviat 20,00 $ a Izan')).toBeVisible()
  await expect(main).toContainText('89,61 $')
  await page.waitForURL((url) => url.pathname === '/')

  // PDP-08
  await page.goto('/divises/sub-01')
  const row = page.getByRole('listitem').filter({ hasText: 'Entrades del concert' }).first()
  await expect(row).toContainText('−20,00 $')
  await expect(row).toContainText('Izan')
})

test('PDP-07: with the daily limit almost spent, 25 $ says «Has superat el límit diari de 1.000,00 €.»', async ({ page, request }) => {
  await usdSubaccount(request, DEMO, true)
  await post(request, DEMO, '/transfers', { toUserId: 'usr-02', amount: 99000, concept: 'Lloguer' })
  await logIn(page)
  await page.goto('/pagaments/enviar?to=usr-05')
  await page.getByLabel('Divisa').selectOption('USD')
  await typeAmount(page, '25')
  await expect(page.getByText('Has superat el límit diari de 1.000,00 €.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled()
})

test('PDP-09: Izan, without dollars, gets «+18,25 €» at «Inici»', async ({ page, request }) => {
  await usdSubaccount(request, DEMO, true)
  await post(request, DEMO, '/transfers', { toUserId: 'usr-05', amount: 2000, concept: 'Entrades del concert', currency: 'USD', source: 'subaccount' })
  await logIn(page, IZAN)
  await expect(firstMovement(page)).toContainText('+18,25 €')
  await expect(homeBalance(page)).toContainText('18,25 €')
})

test('PDP-10: no connection on «Confirmar enviament» says so under the button', async ({ page, request }) => {
  await usdSubaccount(request, DEMO, true)
  await logIn(page)
  await sendDollars(page, '20')
  await page.route('**/api/transfers', (route) => route.abort('connectionrefused'))
  await page.getByRole('button', { name: 'Confirmar enviament' }).click()
  await expect(page.getByText('No hi ha connexió amb el servidor. Torna-ho a provar.')).toBeVisible()
  await expect(page.getByRole('main')).toContainText('89,61 $')
})

// US-42

test('PEP-01 to PEP-03: 150 $ from the euros, with the rate, the commission and the movement', async ({ page, request }) => {
  await usdSubaccount(request, DEMO, true)
  await logIn(page)
  await sendDollars(page, '150')

  const main = page.getByRole('main')
  await expect(main).toContainText('Compte en euros')
  await expect(main).toContainText('1 € = 1,10 $')
  await expect(main.getByText('2,05 €')).toHaveCSS('color', RED)
  await expect(main).toContainText("Se't descomptaran")
  await expect(main).toContainText('138,90 €')

  // PEP-02
  await page.getByRole('button', { name: 'Confirmar enviament' }).click()
  await expect(page.getByText('Has enviat 150,00 $ a Izan')).toBeVisible()
  await expect(main).toContainText('3.554,81 €')
  await page.waitForURL((url) => url.pathname === '/')

  // PEP-03
  await expect(firstMovement(page)).toContainText('−138,90 €')
  await expect(firstMovement(page)).toContainText('150,00 $ · 1 € = 1,10 $')
  await expect(firstMovement(page)).toContainText('Comissió: 2,05 €')
  await page.goto('/movements')
  await expect(firstMovement(page)).toContainText('150,00 $ · 1 € = 1,10 $')
})

test('PEP-04: 4000 $ is more than the euros can pay: «No tens prou saldo.»', async ({ page, request }) => {
  await usdSubaccount(request, DEMO, true)
  await logIn(page)
  await page.goto('/pagaments/enviar?to=usr-05')
  await page.getByLabel('Divisa').selectOption('USD')
  await typeAmount(page, '4000')
  await expect(page.getByText('No tens prou saldo.', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled()
})

test('PEP-05: the premium client pays 150 $ from the euros with «Sense comissió»', async ({ page, request }) => {
  await usdSubaccount(request, PREMIUM, false)
  await logIn(page, PREMIUM)
  await sendDollars(page, '150')
  const free = page.getByRole('main').getByText('Sense comissió').first()
  await expect(free).toBeVisible()
  await expect(free).not.toHaveCSS('color', RED)
  await expect(page.getByRole('main')).toContainText('136,85 €')
})

test('PEP-06: QUOTE_CHANGED repaints the new figures and sends nothing until confirmed again', async ({ page, request }) => {
  await usdSubaccount(request, DEMO, true)
  await logIn(page)
  await sendDollars(page, '150')
  await expect(page.getByRole('main')).toContainText('138,90 €')

  // A first stale answer with other figures (as §21.3 step 8 sends it), then the real server.
  const headers = { Authorization: `Bearer ${await apiToken(request, DEMO)}` }
  const quote = await request.get(`${API_URL}/api/transfers/quote?currency=USD&amount=15000&source=main`, { headers })
  const real = (await quote.json()) as { eurAmount: number; charge: number }
  const stale = { ...real, eurAmount: real.eurAmount + 95, charge: real.charge + 110 }
  let posts = 0
  await page.route('**/api/transfers', async (route) => {
    posts += 1
    if (posts === 1) await route.fulfill(failWith('QUOTE_CHANGED', 409, { details: { quote: stale } }))
    else await route.continue()
  })
  await page.getByRole('button', { name: 'Confirmar enviament' }).click()
  await expect(page.getByText("El tipus de canvi ha canviat. Revisa l'import.")).toBeVisible()
  await expect(page.getByRole('main')).toContainText('140,00 €')
  await expect(page.getByText('Has enviat')).toHaveCount(0)

  // Confirming the stale 140,00 € reaches the real server, which answers QUOTE_CHANGED with 138,90 €.
  await page.getByRole('button', { name: 'Confirmar enviament' }).click()
  await expect(page.getByRole('main')).toContainText('138,90 €')
  await page.getByRole('button', { name: 'Confirmar enviament' }).click()
  await expect(page.getByText('Has enviat 150,00 $ a Izan')).toBeVisible()
})

test('PEP-07: no connection, then a server error: the message under the button and nothing changes', async ({ page, request }) => {
  await usdSubaccount(request, DEMO, true)
  await logIn(page)
  await sendDollars(page, '150')
  await page.route('**/api/transfers', (route) => route.abort('connectionrefused'))
  await page.getByRole('button', { name: 'Confirmar enviament' }).click()
  await expect(page.getByText('No hi ha connexió amb el servidor. Torna-ho a provar.')).toBeVisible()
  await expect(page.getByRole('main')).toContainText('138,90 €')

  await page.unroute('**/api/transfers')
  await page.route('**/api/transfers', (route) => route.fulfill(failWith('INTERNAL_ERROR', 500)))
  await page.getByRole('button', { name: 'Confirmar enviament' }).click()
  await expect(page.getByText("S'ha produït un error inesperat. Torna-ho a provar més tard.")).toBeVisible()
  await expect(page.getByRole('main')).toContainText('138,90 €')
  await expect(page.getByRole('button', { name: 'Confirmar enviament' })).toBeEnabled()
})

// US-29

test('PMP-01: the premium client changes 100 € with «Sense comissió» and what is left this month', async ({ page, request }) => {
  await usdSubaccount(request, PREMIUM, false)
  await logIn(page, PREMIUM)
  await exchangeEuros(page, '100')
  const main = page.getByRole('main')
  const free = main.getByText('Sense comissió', { exact: true }).first()
  await expect(free).toBeVisible()
  await expect(free).not.toHaveCSS('color', RED)
  await expect(main).toContainText('Et queden 4.900,00 € sense comissió aquest mes')
  await expect(main).toContainText("Se't descomptaran 100,00 €")
})

test('PMP-02 and PMP-03: over the limit only the part above pays, and only that change shows it in «Moviments»', async ({ page, request }) => {
  await usdSubaccount(request, PREMIUM, false)
  await post(request, PREMIUM, '/exchanges', { fromCurrency: 'EUR', toCurrency: 'USD', amount: 490000 }) // PM-03
  await logIn(page, PREMIUM)
  await exchangeEuros(page, '300')
  const main = page.getByRole('main')
  await expect(main.getByText('3,00 €').first()).toHaveCSS('color', RED)
  await expect(main).toContainText("Passes el límit en 200,00 €: només pagues comissió d'aquesta part")

  // PMP-03
  await page.getByRole('button', { name: 'Confirmar canvi' }).click()
  await page.goto('/movements')
  const rows = page.getByRole('main').getByRole('listitem').filter({ has: page.locator('time') })
  await expect(rows.nth(0)).toContainText('303,00 €')
  await expect(rows.nth(0)).toContainText('Comissió: 3,00 €')
  await expect(rows.nth(1)).toContainText('4.900,00 €')
  await expect(rows.nth(1)).not.toContainText('Comissió')
})

test('PMP-04: the standard client still pays «Comissió: 1,50 €» on 100 €', async ({ page, request }) => {
  await usdSubaccount(request, DEMO, false)
  await logIn(page)
  await exchangeEuros(page, '100')
  await expect(page.getByRole('main')).toContainText('1,50 €')
  await expect(page.getByRole('main')).not.toContainText('Sense comissió')
})
