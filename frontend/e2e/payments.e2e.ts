import { expect, test, type Page } from '@playwright/test'
import { EMPTY_USER, firstMovement, homeBalance, logIn, resetBackend, screenTitle } from './support'

// US-13 and US-14 · Enviar diners (docs/proves-pagaments.md, «Pantalla (T14.3 i T14.4)»).
// Seed: the demo user has 3.795,21 €; «Usuari nou» (@buit) has 0,00 €.

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

/** Types an amount on the «Enviar» keypad, one key at a time. */
async function typeAmount(page: Page, amount: string): Promise<void> {
  for (const key of amount) {
    await page.getByRole('button', { name: key, exact: true }).click()
  }
}

test('ENP-01: «Usuari nou» opens «Enviar» with the recipient and «Continuar» disabled', async ({ page }) => {
  await logIn(page)
  await page.getByRole('link', { name: 'Enviar diners' }).click()
  await page.getByRole('link', { name: /Usuari nou/ }).click()

  await expect(screenTitle(page, 'Enviar')).toBeVisible()
  await expect(page.getByText('@buit')).toBeVisible()
  await expect(page.getByLabel('Concepte')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled()
})

test('ENP-02: more than the balance says «No tens prou saldo.» and keeps «Continuar» disabled', async ({ page }) => {
  await logIn(page)
  await page.goto('/pagaments/enviar?to=usr-02')
  await typeAmount(page, '4000')

  await expect(page.getByText('No tens prou saldo.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled()
})

test('ENP-04 to ENP-07: sending 20 € reaches «Usuari nou» and both balances change', async ({ page }) => {
  await logIn(page)
  await page.goto('/pagaments/enviar?to=usr-02')
  await typeAmount(page, '20')
  await page.getByLabel('Concepte').fill('El sopar de divendres')
  await page.getByRole('button', { name: 'Continuar' }).click()

  // ENP-04: «Confirmar» with the recipient, the amount and the concept.
  await expect(page.getByText('Usuari nou')).toBeVisible()
  await expect(page.getByText('El sopar de divendres')).toBeVisible()

  // ENP-05
  await page.getByRole('button', { name: 'Confirmar enviament' }).click()
  await expect(page.getByText('Has enviat 20,00 € a Usuari nou')).toBeVisible()
  await expect(page.getByText('Saldo disponible: 3.775,21 €')).toBeVisible()

  // ENP-06: it goes back to «Inici» on its own, and reloading does not change it.
  await expect(screenTitle(page, 'Inici')).toBeVisible()
  await page.reload()
  await expect(homeBalance(page)).toHaveText('3.775,21 €')
  const sent = firstMovement(page)
  await expect(sent).toContainText('−20,00 €')

  // ENP-07: the recipient sees it.
  await page.getByLabel('Menú').click()
  await page.getByRole('button', { name: 'Tancar sessió' }).click()
  await logIn(page, EMPTY_USER)
  await expect(homeBalance(page)).toHaveText('20,00 €')
  const received = firstMovement(page)
  await expect(received).toContainText('+20,00 €')
})
