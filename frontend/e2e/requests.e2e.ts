import { expect, test } from '@playwright/test'
import { ALICIA_USER, EMPTY_USER, firstMovement, homeBalance, logIn, resetBackend, screenTitle } from './support'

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

// US-39 · Pagar una sol·licitud rebuda (docs/proves-pagaments.md, «Pantalla (T39.2)»).
// Seed: req-06 from Alicia, 25,00 €, «El sopar de divendres», pending; main balance 3.795,21 €.

test('PGP-01 to PGP-04: paying Alicia’s request from «Confirmar» marks it «Pagada» on both sides', async ({ page, browser }) => {
  await logIn(page)
  await page.goto('/requests/received')
  const alicia = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Alicia' })

  // PGP-01: everything comes from the request and nothing can be typed.
  await alicia.getByRole('link', { name: 'Pagar' }).click()
  await expect(screenTitle(page, 'Confirmar')).toBeVisible()
  const main = page.getByRole('main')
  await expect(main).toContainText('Alicia')
  await expect(main).toContainText('@aliciaa415')
  await expect(main).toContainText('25,00 €')
  await expect(main).toContainText('El sopar de divendres')
  await expect(main).toContainText('3.795,21 €')
  await expect(main.getByRole('textbox')).toHaveCount(0)

  // PGP-02: going back pays nothing.
  await page.getByRole('link', { name: '← Rebudes' }).click()
  await expect(alicia.getByText('Pendent', { exact: true })).toBeVisible()

  // PGP-03
  await alicia.getByRole('link', { name: 'Pagar' }).click()
  await page.getByRole('button', { name: 'Confirmar enviament' }).click()
  await expect(page.getByText('Has pagat 25,00 € a Alicia')).toBeVisible()
  await expect(page.locator('.success-balance')).toHaveText(/Saldo disponible:\s*3\.770,21\s€/)
  await expect(page).toHaveURL(/\/requests\/received$/)
  await expect(alicia.getByText('Pagada', { exact: true })).toBeVisible()
  await expect(alicia.getByRole('link', { name: 'Pagar' })).toHaveCount(0)
  await expect(alicia.getByRole('button', { name: 'Rebutjar' })).toHaveCount(0)

  // PGP-04
  const aliciaPage = await (await browser.newContext()).newPage()
  await logIn(aliciaPage, ALICIA_USER)
  await aliciaPage.goto('/requests')
  const sent = aliciaPage.getByRole('main').getByRole('listitem').filter({ hasText: 'El sopar de divendres' })
  await expect(sent.getByText('Pagada', { exact: true })).toBeVisible()
})

// US-40 · Rebutjar una sol·licitud rebuda (docs/proves-pagaments.md, «Pantalla (T40.2)»).

test('RBP-01 to RBP-05: rejecting Alicia’s request asks first and moves no money', async ({ page, browser }) => {
  await logIn(page)
  await expect(homeBalance(page)).toHaveText('3.795,21 €')
  const firstBefore = await firstMovement(page).innerText()
  await page.goto('/requests/received')
  const alicia = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Alicia' })
  const dialog = page.getByRole('dialog')

  // RBP-01
  await alicia.getByRole('button', { name: 'Rebutjar' }).click()
  await expect(dialog).toContainText('Rebutjar sol·licitud')
  await expect(dialog).toContainText("Segur que vols rebutjar la sol·licitud d'Alicia de 25,00 €?")
  await expect(dialog.getByRole('button', { name: 'Cancel·lar' })).toBeVisible()

  // RBP-02: «Cancel·lar» and Esc close it and the card stays pending.
  await dialog.getByRole('button', { name: 'Cancel·lar' }).click()
  await expect(dialog).toBeHidden()
  await alicia.getByRole('button', { name: 'Rebutjar' }).click()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(alicia.getByText('Pendent', { exact: true })).toBeVisible()

  // RBP-03
  await alicia.getByRole('button', { name: 'Rebutjar' }).click()
  await dialog.getByRole('button', { name: 'Rebutjar' }).click()
  await expect(page.getByText('Sol·licitud rebutjada.')).toBeVisible()
  await expect(alicia.getByText('Rebutjada', { exact: true })).toBeVisible()
  await expect(alicia.getByRole('link', { name: 'Pagar' })).toHaveCount(0)

  // RBP-05
  await page.goto('/')
  await expect(homeBalance(page)).toHaveText('3.795,21 €')
  expect(await firstMovement(page).innerText()).toBe(firstBefore)

  // RBP-04
  const aliciaPage = await (await browser.newContext()).newPage()
  await logIn(aliciaPage, ALICIA_USER)
  await aliciaPage.goto('/requests')
  const sent = aliciaPage.getByRole('main').getByRole('listitem').filter({ hasText: 'El sopar de divendres' })
  await expect(sent.getByText('Rebutjada', { exact: true })).toBeVisible()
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
