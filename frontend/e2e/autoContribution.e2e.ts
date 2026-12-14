import { expect, test, type Page } from '@playwright/test'
import { logIn, resetBackend } from './support'

// US-21 · Programar una aportació automàtica and US-41 · Pausar, editar i eliminar-la
// (docs/proves-estalvi.md, «Pantalla (T21.3)» and «Pantalla (T41.2)»).
// The backend runs on the real clock, so «propera» is worked out here from today in Madrid,
// with the same formatter the app uses (models/date.ts). The row that waits a real day is done by hand.

const DAY = new Intl.DateTimeFormat('ca-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' })
const SERVER_ERROR = "S'ha produït un error inesperat. Torna-ho a provar més tard."
const NO_CONNECTION = 'No hi ha connexió amb el servidor. Torna-ho a provar.'

/** Today's date in Madrid, as year, month (1-12) and day. */
function madridToday(): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(new Date())
  const part = (type: string) => Number(parts.find((p) => p.type === type)!.value)
  return { year: part('year'), month: part('month'), day: part('day') }
}

/** «1 de gen.»: the first given day of the month from tomorrow on (US-21 criterion 4). */
function nextMonthly(day: number): string {
  const today = madridToday()
  const thisMonth = day > today.day
  const month = thisMonth ? today.month : today.month + 1
  return DAY.format(new Date(Date.UTC(today.year, month - 1, day, 12)))
}

const card = (page: Page) => page.locator('.auto-card')

async function schedule(page: Page, potId: string, amount: string, day: number): Promise<void> {
  await page.goto(`/pots/${potId}/auto-contribution`)
  await page.getByLabel('Import').fill(amount)
  await page.getByText('Cada mes', { exact: true }).click()
  await page.locator('#auto-day').selectOption(String(day))
  await page.getByRole('button', { name: 'Programar' }).click()
  await expect(page.getByText('Aportació automàtica programada.')).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/pots/${potId}$`))
}

test.beforeEach(async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await resetBackend(request)
  await logIn(page)
})

test('AUP-01 to AUP-03: the empty card opens the form with «Programar» disabled and the days of each frequency', async ({ page }) => {
  await page.goto('/pots/pot-01')
  await expect(card(page)).toContainText('Aportació automàtica')
  await expect(card(page)).toContainText("Encara no n'has programat cap.")

  await page.getByRole('link', { name: /Encara no n'has programat cap/ }).click()
  await expect(page).toHaveURL(/\/pots\/pot-01\/auto-contribution$/)
  await expect(page.getByRole('link', { name: '← Vacances' })).toBeVisible()
  await expect(page.getByLabel('Import')).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Cada setmana' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Cada mes' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Programar' })).toBeDisabled()

  await page.getByText('Cada mes', { exact: true }).click()
  const days = page.locator('#auto-day option:not([disabled])')
  await expect(days).toHaveText(Array.from({ length: 28 }, (_, i) => String(i + 1)))
  await page.getByText('Cada setmana', { exact: true }).click()
  await expect(days).toHaveText([/^dilluns$/i, /^dimarts$/i, /^dimecres$/i, /^dijous$/i, /^divendres$/i, /^dissabte$/i, /^diumenge$/i])
})

test('AUP-04: no amount or no day keeps «Programar» off; 0 says why; more than 2 decimals is refused', async ({ page }) => {
  await page.goto('/pots/pot-01/auto-contribution')
  const button = page.getByRole('button', { name: 'Programar' })
  await page.getByText('Cada mes', { exact: true }).click()
  await page.locator('#auto-day').selectOption('1')
  await expect(button).toBeDisabled()
  await expect(page.getByRole('alert')).toHaveCount(0)

  await page.getByLabel('Import').fill('0')
  await expect(page.getByText("L'import ha de ser més gran que 0.")).toBeVisible()
  await expect(button).toBeDisabled()

  // As in «Aportar»: at most 2 decimals.
  await page.getByLabel('Import').fill('25,555')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(button).toBeDisabled()
})

test('AUP-05 and AUP-06: the card shows the amount, the day, the next date from tomorrow and «Activa»', async ({ page }) => {
  await schedule(page, 'pot-01', '25', 1)
  await expect(card(page)).toContainText('25,00 € cada mes')
  await expect(card(page)).toContainText(`El dia 1 · propera: ${nextMonthly(1)}`)
  await expect(card(page)).toContainText('Activa')

  // AUP-06: today's own day is never the first one.
  const today = madridToday().day
  if (today <= 28) {
    await schedule(page, 'pot-03', '10', today)
    await expect(card(page)).toContainText(`propera: ${nextMonthly(today)}`)
  }
})

test('AUP-08: reaching the goal by hand pauses the plan, «Pausada» and «Objectiu assolit»', async ({ page }) => {
  await schedule(page, 'pot-03', '10', 1)
  await page.getByRole('link', { name: 'Aportar' }).click()
  await page.getByLabel('Import').fill('30')
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByText(/Objectiu assolit/).first()).toBeVisible()
  await page.goto('/pots/pot-03')
  await expect(card(page)).toContainText('Pausada')
  await expect(card(page)).toContainText('Objectiu assolit')
})

test('AUP-09 and AUP-10: a server error and no connection say so under the button and schedule nothing', async ({ page }) => {
  await page.goto('/pots/pot-01/auto-contribution')
  await page.getByLabel('Import').fill('25')
  await page.getByText('Cada mes', { exact: true }).click()
  await page.locator('#auto-day').selectOption('1')

  await page.route('**/api/pots/pot-01/auto-contribution', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL_ERROR', message: 'x' }) })
      : route.continue(),
  )
  await page.getByRole('button', { name: 'Programar' }).click()
  await expect(page.getByRole('alert')).toHaveText(SERVER_ERROR)

  await page.unroute('**/api/pots/pot-01/auto-contribution')
  await page.route('**/api/pots/pot-01/auto-contribution', (route) =>
    route.request().method() === 'POST' ? route.abort('connectionrefused') : route.continue(),
  )
  await page.getByRole('button', { name: 'Programar' }).click()
  await expect(page.getByRole('alert')).toHaveText(NO_CONNECTION)

  await page.unroute('**/api/pots/pot-01/auto-contribution')
  await page.goto('/pots/pot-01')
  await expect(card(page)).toContainText("Encara no n'has programat cap.")
})

test('GAP-01 to GAP-08: pause, resume, edit and delete on Vacances; the history stays', async ({ page }) => {
  await schedule(page, 'pot-01', '25', 1)
  const historyBefore = await page.locator('.history').innerText()

  // GAP-01
  await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible()
  await expect(card(page).getByRole('link', { name: 'Editar' })).toBeVisible()
  await expect(card(page).getByRole('button', { name: 'Eliminar' })).toHaveCSS('color', 'rgb(220, 38, 38)')

  // GAP-02
  await card(page).getByRole('button', { name: 'Pausar' }).click()
  await expect(card(page)).toContainText('Pausada')
  await expect(card(page).getByRole('button', { name: 'Reprendre' })).toBeVisible()
  await expect(card(page)).toContainText('El dia 1')
  await expect(card(page)).not.toContainText('propera')

  // GAP-03
  await card(page).getByRole('button', { name: 'Reprendre' }).click()
  await expect(card(page)).toContainText('Activa')
  await expect(card(page)).toContainText(`propera: ${nextMonthly(1)}`)

  // GAP-04
  await card(page).getByRole('link', { name: 'Editar' }).click()
  await expect(page.getByLabel('Import')).toHaveValue('25,00')
  await expect(page.getByRole('radio', { name: 'Cada mes' })).toBeChecked()
  await expect(page.locator('#auto-day')).toHaveValue('1')
  await expect(page.getByRole('button', { name: 'Desar' })).toBeVisible()

  // GAP-05
  await page.getByLabel('Import').fill('40')
  await page.getByRole('button', { name: 'Desar' }).click()
  await expect(page.getByText('Aportació automàtica actualitzada.')).toBeVisible()
  await expect(page).toHaveURL(/\/pots\/pot-01$/)
  await expect(card(page)).toContainText('40,00 € cada mes')

  // GAP-06
  await card(page).getByRole('button', { name: 'Eliminar' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Eliminar aportació automàtica')
  await expect(dialog).toContainText("Ja no es faran més aportacions de 40,00 € a Vacances. Les que ja s'han fet es queden.")

  // GAP-07
  await dialog.getByRole('button', { name: 'Cancel·lar' }).click()
  await expect(dialog).toBeHidden()
  await expect(card(page)).toContainText('40,00 € cada mes')

  // GAP-08
  await card(page).getByRole('button', { name: 'Eliminar' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click()
  await expect(page.getByRole('link', { name: /Encara no n'has programat cap/ })).toBeVisible()
  expect(await page.locator('.history').innerText()).toBe(historyBefore)
})

test('GAP-09: a plan the goal paused (AUP-08) can be resumed', async ({ page }) => {
  await schedule(page, 'pot-03', '10', 1)
  await page.getByRole('link', { name: 'Aportar' }).click()
  await page.getByLabel('Import').fill('30')
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByText(/Objectiu assolit/).first()).toBeVisible()
  await page.goto('/pots/pot-03')
  await expect(card(page)).toContainText('Pausada')

  await card(page).getByRole('button', { name: 'Reprendre' }).click()
  await expect(card(page)).toContainText('Activa')
  await expect(card(page)).toContainText('propera:')
})

test('GAP-10: a server error on «Pausar», «Eliminar» and «Desar» leaves the plan as it was', async ({ page }) => {
  await schedule(page, 'pot-01', '25', 1)
  await page.route('**/auto-contribution/*', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL_ERROR', message: 'x' }) }),
  )
  await card(page).getByRole('button', { name: 'Pausar' }).click()
  await expect(card(page).getByRole('alert')).toHaveText(SERVER_ERROR)
  await expect(card(page)).toContainText('Activa')

  await card(page).getByRole('button', { name: 'Eliminar' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click()
  await expect(page.getByRole('dialog')).toContainText(SERVER_ERROR)
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel·lar' }).click()
  await expect(card(page)).toContainText('25,00 € cada mes')

  await card(page).getByRole('link', { name: 'Editar' }).click()
  await page.getByLabel('Import').fill('40')
  await page.getByRole('button', { name: 'Desar' }).click()
  await expect(page.getByRole('alert')).toHaveText(SERVER_ERROR)

  await page.unroute('**/auto-contribution/*')
  await page.goto('/pots/pot-01')
  await expect(card(page)).toContainText('25,00 € cada mes')
  await expect(card(page)).toContainText('Activa')
})

test('GAP-11: no connection on «Pausar» leaves the plan active', async ({ page }) => {
  await schedule(page, 'pot-01', '25', 1)
  await page.route('**/auto-contribution/pause', (route) => route.abort('connectionrefused'))
  await card(page).getByRole('button', { name: 'Pausar' }).click()
  await expect(card(page).getByRole('alert')).toHaveText(NO_CONNECTION)
  await expect(card(page)).toContainText('Activa')
})
