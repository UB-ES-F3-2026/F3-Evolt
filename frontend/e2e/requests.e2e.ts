import { expect, test } from '@playwright/test'
import { EMPTY_USER, logIn, resetBackend, screenTitle } from './support'

// US-16 · Sol·licituds rebudes (docs/proves-pagaments.md, «Pantalla (T16.3)»).
// Seed: the demo user has one received request in each state, req-06 to req-03.

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test('SRP-01 to SRP-03: the menu opens the received requests, newest first, each with its state', async ({ page }) => {
  await logIn(page)

  // SRP-01: just under «Sol·licituds enviades», and «Inici» keeps its 4 buttons.
  // The US-24 level row is also a link in this same card, but SRP-01 is only about
  // the 4 action buttons (its proof lives in NVP-05), so we filter by name.
  const buttons = page
    .getByRole('main')
    .locator('section')
    .first()
    .getByRole('link', { name: /^(Afegir diners|Enviar diners|Guardioles|Divises)$/ })
  await expect(buttons).toHaveText(['Afegir diners', 'Enviar diners', 'Guardioles', 'Divises'])
  await page.getByLabel('Menú').click()
  const entries = await page.getByRole('link', { name: /^Sol·licituds/ }).allTextContents()
  expect(entries).toEqual(['Sol·licituds enviades', 'Sol·licituds rebudes'])
  await page.getByRole('link', { name: 'Sol·licituds rebudes' }).click()

  // SRP-02
  await expect(page).toHaveURL(/\/requests\/received$/)
  await expect(screenTitle(page, 'Sol·licituds rebudes')).toBeVisible()
  await expect(page.getByRole('link', { name: '← Inici' })).toBeVisible()
  const cards = page.getByRole('main').getByRole('listitem')
  await expect(cards).toHaveCount(4)

  // SRP-03
  const expected = [
    { name: 'Alicia', state: 'Pendent', colour: 'rgb(138, 90, 0)' },
    { name: 'Junhao', state: 'Pagada', colour: 'rgb(22, 101, 52)' },
    { name: 'Izan', state: 'Rebutjada', colour: 'rgb(153, 27, 27)' },
    { name: 'Jiajun', state: 'Caducada', colour: 'rgb(71, 85, 105)' },
  ]
  for (const [index, { name, state, colour }] of expected.entries()) {
    const card = cards.nth(index)
    await expect(card).toContainText(name)
    await expect(card).toContainText(/@\w+/)
    await expect(card.locator('time')).toHaveText(/^\d{1,2} .+ · \d{2}:\d{2}$/)
    await expect(card.getByText(state, { exact: true })).toHaveCSS('color', colour)
  }
  await expect(cards.first()).toContainText('El sopar de divendres')
  await expect(cards.first()).toContainText('25,00 €')
})

test('SRP-05: without received requests, «Encara no has rebut cap sol·licitud.»', async ({ page }) => {
  await logIn(page, EMPTY_USER)
  await page.goto('/requests/received')

  await expect(page.getByText('Encara no has rebut cap sol·licitud.')).toBeVisible()
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(0)
})

// US-15 and US-39 · «Sol·licituds enviades»: each request has the colour of its state,
// as in «Sol·licituds rebudes» (mockups US-31-enviades and US-39-enviades-pagada).
test('the sent requests show each state with its colour', async ({ page }) => {
  await logIn(page)
  await page.goto('/requests')

  const cards = page.getByRole('main').getByRole('listitem')
  const expected = [
    { name: 'Alicia', state: 'Pendent', colour: 'rgb(138, 90, 0)' },
    { name: 'Huabin', state: 'Caducada', colour: 'rgb(71, 85, 105)' },
  ]
  for (const { name, state, colour } of expected) {
    const card = cards.filter({ hasText: name })
    await expect(card.getByText(state, { exact: true })).toHaveCSS('color', colour)
  }
})
