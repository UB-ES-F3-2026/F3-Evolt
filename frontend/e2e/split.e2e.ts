import { expect, test, type Page } from '@playwright/test'
import { answerReceivedRequest, logIn, resetBackend, screenTitle } from './support'

// US-30 · Dividir una despesa i US-31 · Seguiment d'una despesa dividida
// (docs/proves-despeses.md, «Pantalla»). The example: «Sopar d'aniversari», 60,00 €
// between me, Izan, Alicia and Martí, 15,00 € each. The other people answer through the API.

const IZAN = { identifier: 'izan@evolt.test', password: 'Evolt2026' }
const ALICIA = { identifier: 'alicia@evolt.test', password: 'Evolt2026' }
const MARTI = { identifier: 'marti@evolt.test', password: 'Evolt2026' }
const CONCEPT = "Sopar d'aniversari"

test.beforeEach(async ({ page, request }) => {
  await resetBackend(request)
  await logIn(page)
})

async function addParticipant(page: Page, query: string, name: string): Promise<void> {
  await page.getByPlaceholder('@usuari, telèfon o email').fill(query)
  await page.locator('ul.results button').filter({ hasText: name }).click()
}

async function openSplitForm(page: Page): Promise<void> {
  await page.goto('/requests/new')
  await page.getByRole('button', { name: 'Dividir una despesa' }).click()
}

test('DDP-01, DDP-02, DDP-03, DDP-10: the split form shares 60,00 € in four equal parts', async ({ page }) => {
  await page.goto('/requests/new')
  // DDP-01: «A una persona» comes first, and the split form has its own three fields.
  await expect(page.getByRole('button', { name: 'A una persona' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Dividir una despesa' }).click()
  await expect(page.getByLabel('Import total')).toBeVisible()
  await expect(page.getByLabel('Concepte')).toBeVisible()
  await expect(page.getByText('Participants', { exact: true })).toBeVisible()

  // DDP-10
  await page.getByLabel('Import total').fill('60')
  await page.getByLabel('Concepte').fill(CONCEPT)
  await expect(page.getByText('Afegeix almenys un participant.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Enviar sol·licituds' })).toBeDisabled()

  // DDP-02
  await addParticipant(page, 'izan', 'Izan')
  await addParticipant(page, 'alicia', 'Alicia')
  await addParticipant(page, 'sudo', 'Martí')
  const shares = page.locator('ul.shares > li')
  await expect(shares).toHaveCount(4)
  await page.getByPlaceholder('@usuari, telèfon o email').fill('izan')
  await expect(page.locator('ul.results button').filter({ hasText: 'Ja hi és' })).toContainText('Izan')
  await expect(page.locator('ul.results button').filter({ hasText: 'Izan' })).toBeDisabled()
  await page.getByPlaceholder('@usuari, telèfon o email').fill('')

  // DDP-03: 15,00 € for each participant and for «Jo».
  for (const name of ['Izan', 'Alicia', 'Martí', 'Jo']) {
    await expect(shares.filter({ hasText: name })).toContainText('15,00 €')
  }
})

test('DDP-07, SGP-01 to SGP-06: send the split, follow who pays and resend a rejected part', async ({ page, request }) => {
  await openSplitForm(page)
  await page.getByLabel('Import total').fill('60')
  await page.getByLabel('Concepte').fill(CONCEPT)
  await addParticipant(page, 'izan', 'Izan')
  await addParticipant(page, 'alicia', 'Alicia')
  await addParticipant(page, 'sudo', 'Martí')

  // DDP-07
  await page.getByRole('button', { name: 'Enviar sol·licituds' }).click()
  await expect(page.getByText('Has enviat 3 sol·licituds')).toBeVisible()
  await expect(page.getByText(/Pendent de cobrar: 45,00\s€/)).toBeVisible()
  await expect(screenTitle(page, 'Sol·licituds enviades')).toBeVisible()

  // SGP-01: one card on top, and the three requests do not show on their own.
  const list = page.getByRole('main').getByRole('listitem')
  const card = list.first()
  await expect(card).toContainText(CONCEPT)
  await expect(card).toContainText('Despesa dividida · 4 persones')
  await expect(card).toContainText('0 de 3 han pagat')
  await expect(card).toContainText('60,00 €')
  await expect(card).toContainText('Pendent: 45,00 €')
  await expect(list.filter({ hasText: CONCEPT })).toHaveCount(1)

  // SGP-02
  await answerReceivedRequest(request, IZAN, CONCEPT, 'pay')
  await page.reload()
  await expect(card).toContainText('1 de 3 han pagat')
  await expect(card).toContainText('Pendent: 30,00 €')

  // SGP-03
  await card.click()
  await expect(screenTitle(page, CONCEPT)).toBeVisible()
  await expect(page.getByRole('link', { name: '← Sol·licituds' })).toBeVisible()
  await expect(page.getByRole('main')).toContainText('1 de 3 han pagat · Pendent: 30,00 €')
  const parts = page.locator('ul.parts > li')
  await expect(parts).toHaveCount(3)
  await expect(parts.filter({ hasText: 'Izan' })).toContainText('Pagada')

  // SGP-04
  await answerReceivedRequest(request, MARTI, CONCEPT, 'reject')
  await answerReceivedRequest(request, ALICIA, CONCEPT, 'pay')
  await page.reload()
  const marti = parts.filter({ hasText: 'Martí' })
  await expect(marti).toContainText('Rebutjada')
  await expect(marti.getByRole('button', { name: 'Tornar a enviar' })).toBeVisible()
  await page.getByRole('link', { name: '← Sol·licituds' }).click()
  await expect(card).toContainText('Tancada')

  // SGP-05
  await card.click()
  await marti.getByRole('button', { name: 'Tornar a enviar' }).click()
  await expect(page.getByText('Sol·licitud enviada a Martí.')).toBeVisible()
  await expect(marti).toContainText('Pendent')

  // SGP-06
  await answerReceivedRequest(request, MARTI, CONCEPT, 'pay')
  await page.getByRole('link', { name: '← Sol·licituds' }).click()
  await expect(card).toContainText('Completada')
})

test('DDP-08: «← Inici» leaves the half-written split without sending anything', async ({ page }) => {
  await openSplitForm(page)
  await page.getByLabel('Import total').fill('60')
  await page.getByLabel('Concepte').fill(CONCEPT)
  await page.getByRole('link', { name: '← Inici' }).click()
  await expect(screenTitle(page, 'Inici')).toBeVisible()

  await page.goto('/requests')
  await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: CONCEPT })).toHaveCount(0)
})
