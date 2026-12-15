import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { API_URL } from './env'
import { apiToken, homeBalance, logIn, resetBackend } from './support'

// US-32 · Guardiola compartida (docs/proves-estalvi.md, «Pantalla (T32.3)»).
// The «escenari Lisboa» of the doc is built through the API: the screen under test is always
// the one of the person in the test. Team users start with 0 € in their account.

const IZAN = { identifier: 'izan@evolt.test', password: 'Evolt2026' }
const ALICIA = { identifier: 'alicia@evolt.test', password: 'Evolt2026' }
const MARTI = { identifier: 'marti@evolt.test', password: 'Evolt2026' }
const DEMO = { identifier: 'demo@evolt.test', password: 'Evolt2026' }
const SERVER_ERROR = "S'ha produït un error inesperat. Torna-ho a provar més tard."
const NO_CONNECTION = 'No hi ha connexió amb el servidor. Torna-ho a provar.'

type User = { identifier: string; password: string }

async function post(request: APIRequestContext, user: User, path: string, data?: object): Promise<void> {
  const headers = { Authorization: `Bearer ${await apiToken(request, user)}` }
  const response = await request.post(`${API_URL}/api${path}`, { headers, data })
  expect(response.ok(), `${user.identifier} ${path}`).toBe(true)
}

/** Step 1 of the scenario: «Viatge a Lisboa» (pot-04) with Izan, Alicia and Martí invited. */
async function createLisboa(request: APIRequestContext): Promise<void> {
  await post(request, DEMO, '/pots', {
    name: 'Viatge a Lisboa',
    target: 120000,
    color: 'teal',
    shared: true,
    inviteeIds: ['usr-05', 'usr-03', 'usr-08'],
  })
}

/** Steps 1 to 4: Izan and Alicia accept, top up and put in 150 € and 100 €; the creator, 200 €. */
async function lisboaScenario(request: APIRequestContext): Promise<void> {
  await createLisboa(request)
  await post(request, IZAN, '/pots/pot-04/accept')
  await post(request, ALICIA, '/pots/pot-04/accept')
  await post(request, IZAN, '/topups', { amount: 15000 })
  await post(request, ALICIA, '/topups', { amount: 10000 })
  await post(request, DEMO, '/pots/pot-04/contributions', { amount: 20000 })
  await post(request, IZAN, '/pots/pot-04/contributions', { amount: 15000 })
  await post(request, ALICIA, '/pots/pot-04/contributions', { amount: 10000 })
}

/** Another person's screen, in a browser context of its own. */
async function pageAs(browser: Browser, user: User): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  await logIn(page, user)
  return page
}

async function invite(page: Page, query: string, name: string): Promise<void> {
  await page.locator('#pot-invite').fill(query)
  await page.locator('ul.results button').filter({ hasText: name }).click()
}

const members = (page: Page) => page.locator('ul.members > li')

test.beforeEach(async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await resetBackend(request)
})

test('GCP-01 to GCP-03 and GCP-14: «Compartida» opens «Convidar»; invitees can be removed; 4 is the most', async ({ page }) => {
  await logIn(page)
  await page.goto('/pots/new')
  await page.getByLabel('Nom').fill('Viatge a Lisboa')
  await expect(page.getByText('Com a màxim 5 membres')).toBeVisible()

  // GCP-01 and GCP-14
  await page.getByRole('switch', { name: 'Compartida' }).check()
  await expect(page.getByLabel('Convidar')).toHaveAttribute('placeholder', '@usuari, telèfon o email')
  await expect(page.getByText('Convida almenys una persona.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Crear' })).toBeDisabled()

  // GCP-02
  await invite(page, 'izan', 'Izan')
  await expect(page.getByText('Convida almenys una persona.')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Crear' })).toBeEnabled()
  await invite(page, 'alicia', 'Alicia')
  const invitees = page.locator('ul.invitees > li')
  await expect(invitees).toHaveCount(2)
  await expect(invitees.first()).toContainText('Izan')
  await expect(invitees.first()).toContainText('Convidat')
  await page.getByRole('button', { name: 'Treu Alicia' }).click()
  await expect(invitees).toHaveCount(1)
  await expect(page.locator('ul.invitees')).not.toContainText('Alicia')

  // GCP-03
  await invite(page, 'alicia', 'Alicia')
  await invite(page, 'marti', 'Martí')
  await invite(page, 'huabin', 'Huabin')
  await expect(invitees).toHaveCount(4)
  await page.locator('#pot-invite').fill('jiajun')
  await expect(page.getByText('Màxim 5 membres', { exact: true })).toBeVisible()
  await expect(page.locator('ul.results')).toHaveCount(0)
})

test('GCP-04 and GCP-05: the invitee sees «Invitació de Usuari demo» and, accepting, the pot with «Compartida»', async ({ page, browser, request }) => {
  await logIn(page)
  await page.goto('/pots/new')
  await page.getByLabel('Nom').fill('Viatge a Lisboa')
  await page.getByLabel('Objectiu (opcional)').fill('1200')
  await page.getByRole('switch', { name: 'Compartida' }).check()
  await invite(page, 'izan', 'Izan')
  await invite(page, 'alicia', 'Alicia')
  await invite(page, 'marti', 'Martí')
  await page.getByRole('button', { name: 'Crear' }).click()
  await expect(page.getByText('Viatge a Lisboa').first()).toBeVisible()

  const izan = await pageAs(browser, IZAN)
  await izan.goto('/pots')
  await expect(izan.getByText('Invitació de Usuari demo')).toBeVisible()
  await expect(izan.getByRole('main')).toContainText('Viatge a Lisboa')
  await expect(izan.getByRole('main')).toContainText('Objectiu: 1.200,00 € · Compartida')
  await expect(izan.getByRole('button', { name: 'Rebutjar' })).toBeVisible()
  const outbox = await request.get(`${API_URL}/api/dev/outbox`, { params: { to: IZAN.identifier } })
  expect(JSON.stringify(await outbox.json())).toContain('Usuari demo et convida a la guardiola «Viatge a Lisboa».')

  await izan.getByRole('button', { name: 'Acceptar' }).click()
  await expect(izan.getByText('Invitació de Usuari demo')).toHaveCount(0)
  await expect(izan.getByRole('link', { name: /Viatge a Lisboa/ })).toContainText('Compartida')
})

test('GCP-06: Martí rejects, the pot is not his, and the creator is told', async ({ page, request }) => {
  await createLisboa(request)
  await logIn(page, MARTI)
  await page.goto('/pots')
  await page.getByRole('button', { name: 'Rebutjar' }).click()
  await expect(page.getByText('Invitació de Usuari demo')).toHaveCount(0)
  await expect(page.getByRole('main')).not.toContainText('Viatge a Lisboa')

  const outbox = await request.get(`${API_URL}/api/dev/outbox`, { params: { to: 'demo@evolt.test' } })
  const { messages } = (await outbox.json()) as { messages: { text?: string; body?: string }[] }
  expect(JSON.stringify(messages)).toContain('Martí no s\'ha afegit a «Viatge a Lisboa».')
})

test('GCP-07 and GCP-11: the creator sees the total, the progress and a row per member; no «Abandonar»', async ({ page, request }) => {
  await lisboaScenario(request)
  await logIn(page)
  await page.goto('/pots/pot-04')

  const main = page.getByRole('main')
  await expect(main).toContainText('Total de la guardiola · Compartida')
  await expect(main).toContainText('450,00 €')
  await expect(main).toContainText('Objectiu: 1.200,00 €')
  await expect(main).toContainText('38 %')
  await expect(main).toContainText('En progrés')
  await expect(members(page)).toHaveCount(4)
  await expect(members(page).nth(0)).toContainText('Jo')
  await expect(members(page).nth(0)).toContainText('200,00 €')
  await expect(members(page).nth(1)).toContainText('Izan')
  await expect(members(page).nth(1)).toContainText('150,00 €')
  await expect(members(page).nth(2)).toContainText('Alicia')
  await expect(members(page).nth(2)).toContainText('100,00 €')
  await expect(members(page).nth(3)).toContainText('Martí')
  await expect(members(page).nth(3)).toContainText('Pendent')
  await expect(members(page).nth(3)).toContainText('0,00 €')

  // GCP-11
  await expect(page.getByRole('button', { name: 'Abandonar la guardiola' })).toHaveCount(0)
})

test('GCP-08: Izan puts in 10 €; the total and his row go up, and only his movements show it', async ({ page, request }) => {
  await lisboaScenario(request)
  await post(request, IZAN, '/topups', { amount: 1000 })
  await logIn(page, IZAN)
  await page.goto('/pots/pot-04/contribute')
  await page.getByLabel('Import').fill('10')
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByText('Has aportat 10,00 € a Viatge a Lisboa')).toBeVisible()

  await page.goto('/pots/pot-04')
  await expect(page.getByRole('main')).toContainText('460,00 €')
  await expect(members(page).filter({ hasText: 'Izan' })).toContainText('160,00 €')
  await page.goto('/movements')
  await expect(page.getByRole('main')).toContainText('Aportació a Viatge a Lisboa')

  const headers = { Authorization: `Bearer ${await apiToken(request, DEMO)}` }
  const demoMovements = (await (await request.get(`${API_URL}/api/movements`, { headers })).json()) as unknown
  expect(JSON.stringify(demoMovements).match(/Aportació a Viatge a Lisboa/g)?.length).toBe(1)
})

test('GCP-09: the creator can only take out what she put in', async ({ page, request }) => {
  await lisboaScenario(request)
  await logIn(page)
  await page.goto('/pots/pot-04/withdraw')
  await expect(page.getByRole('main')).toContainText('Has aportat')
  await expect(page.getByRole('main')).toContainText('200,00 €')
  await expect(page.getByText('Pots retirar fins a 200,00 €')).toBeVisible()
  await page.getByLabel('Import').fill('250')
  await expect(page.getByText('Només pots retirar el que has aportat (200,00 €).')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Confirmar' })).toBeDisabled()
})

test('GCP-10: Izan leaves; «Cancel·lar» changes nothing and «Abandonar» gives him back 150 €', async ({ page, request }) => {
  await lisboaScenario(request)
  await logIn(page, IZAN)
  await page.goto('/pots/pot-04')
  const leave = page.getByRole('button', { name: 'Abandonar la guardiola' })
  await expect(leave).toHaveCSS('color', 'rgb(220, 38, 38)')

  await leave.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Abandonar la guardiola')
  await expect(dialog).toContainText(
    'Sortiràs de «Viatge a Lisboa» i els 150,00 € que hi has aportat tornaran al teu saldo principal.',
  )
  await dialog.getByRole('button', { name: 'Cancel·lar' }).click()
  await expect(dialog).toBeHidden()
  await expect(members(page).filter({ hasText: 'Izan' })).toContainText('150,00 €')

  await leave.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Abandonar' }).click()
  await expect(page).toHaveURL(/\/pots$/)
  await expect(page.getByRole('main')).not.toContainText('Viatge a Lisboa')
  await page.goto('/')
  await expect(homeBalance(page)).toContainText('150,00 €')
})

test('GCP-12: no connection and a server error on «Aportar» and «Acceptar» change no balance', async ({ page, request }) => {
  await createLisboa(request)
  await post(request, IZAN, '/topups', { amount: 1000 })
  await logIn(page, IZAN)

  // «Acceptar» on the invitation.
  await page.goto('/pots')
  await page.route('**/api/pots/pot-04/accept', (route) => route.abort('connectionrefused'))
  await page.getByRole('button', { name: 'Acceptar' }).click()
  await expect(page.getByText(NO_CONNECTION)).toBeVisible()
  await page.unroute('**/api/pots/pot-04/accept')
  await page.route('**/api/pots/pot-04/accept', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL_ERROR', message: 'x' }) }),
  )
  await page.getByRole('button', { name: 'Acceptar' }).click()
  await expect(page.getByText(SERVER_ERROR)).toBeVisible()
  await page.unroute('**/api/pots/pot-04/accept')
  await expect(page.getByText('Invitació de Usuari demo')).toBeVisible()

  // «Aportar», once he is a member.
  await post(request, IZAN, '/pots/pot-04/accept')
  await page.goto('/pots/pot-04/contribute')
  await page.getByLabel('Import').fill('10')
  await page.route('**/api/pots/pot-04/contributions', (route) => route.abort('connectionrefused'))
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByText(NO_CONNECTION)).toBeVisible()
  await page.unroute('**/api/pots/pot-04/contributions')
  await page.route('**/api/pots/pot-04/contributions', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL_ERROR', message: 'x' }) }),
  )
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByText(SERVER_ERROR)).toBeVisible()
  await page.unroute('**/api/pots/pot-04/contributions')

  await page.goto('/')
  await expect(homeBalance(page)).toContainText('10,00 €')
})

test('GCP-13: accepting in a second tab says «Aquesta invitació ja no existeix.» and reloads the list', async ({ page, request }) => {
  await createLisboa(request)
  await logIn(page, ALICIA)
  await page.goto('/pots')
  const second = await page.context().newPage()
  await second.setViewportSize({ width: 390, height: 844 })
  await logIn(second, ALICIA) // the session lives in each tab
  await second.goto('/pots')
  await expect(second.getByText('Invitació de Usuari demo')).toBeVisible()

  await page.getByRole('button', { name: 'Acceptar' }).click()
  await expect(page.getByText('Invitació de Usuari demo')).toHaveCount(0)

  await second.getByRole('button', { name: 'Acceptar' }).click()
  await expect(second.getByText('Aquesta invitació ja no existeix.')).toBeVisible()
  await expect(second.getByRole('link', { name: /Viatge a Lisboa/ })).toBeVisible()
})
