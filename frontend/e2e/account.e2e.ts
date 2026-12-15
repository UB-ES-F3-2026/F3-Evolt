import { expect, test } from '@playwright/test'
import { API_URL } from './env'
import { EMPTY_USER, firstMovement, homeBalance, logIn, resetBackend, screenTitle } from './support'

// US-12 · Dades del compte (docs/proves-compte.md, «Pantalla (T12.3)»).
// Seed: the demo user has 3.795,21 € and the IBAN of the table of docs/api.md §16.2.

const IBAN = 'ES9121000418450200051332'
const SHARED_TEXT = 'IBAN: ES91 2100 0418 4502 0005 1332 · BIC: EVOLESB1XXX · Titular: Usuari demo'

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test('IBP-01 and IBP-02: «Dades del compte» opens from the menu with the IBAN, the BIC and the holder', async ({ page }) => {
  await logIn(page)
  await page.getByLabel('Menú').click()
  await page.getByRole('link', { name: 'Dades del compte' }).click()

  await expect(page).toHaveURL(/\/account$/)
  await expect(screenTitle(page, 'Dades del compte')).toBeVisible()
  await expect(page.getByRole('link', { name: '← Inici' })).toBeVisible()
  await expect(page.getByRole('term')).toHaveText(['IBAN', 'BIC', 'Titular'])
  await expect(page.getByRole('definition')).toHaveText(['ES91 2100 0418 4502 0005 1332', 'EVOLESB1XXX', 'Usuari demo'])
})

test('IBP-03: touching the IBAN copies it without spaces and «IBAN copiat» goes on its own', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await logIn(page)
  await page.goto('/account')
  await page.getByRole('button', { name: "Copiar l'IBAN" }).click()

  const notice = page.getByText('IBAN copiat')
  await expect(notice).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(IBAN)
  await expect(notice).toHaveCount(0)
})

test('IBP-05: without a share menu, «Compartir» copies the text and says «Dades copiades»', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  // Chrome has a share menu on some systems and none on others: here it never has one.
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }))
  await logIn(page)
  await page.goto('/account')
  await page.getByRole('button', { name: 'Compartir' }).click()

  await expect(page.getByText('Dades copiades')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(SHARED_TEXT)
})

test('IBP-06: another user sees their own IBAN', async ({ page }) => {
  await logIn(page, EMPTY_USER)
  await page.goto('/account')

  await expect(page.getByText('ES21 2100 0418 4102 0005 1333')).toBeVisible()
  await expect(page.getByText('Usuari nou')).toBeVisible()
})

test('IBP-08: a transfer from another bank reaches «Inici» and «Moviments»', async ({ page, request }) => {
  const response = await request.post(`${API_URL}/api/dev/incoming-transfers`, {
    data: { iban: IBAN, amount: 12000, payer: 'Maria Puig' },
  })
  expect(response.status()).toBe(201)
  await logIn(page)

  await expect(homeBalance(page)).toHaveText('3.915,21 €')
  for (const path of ['/', '/movements']) {
    await page.goto(path)
    const received = firstMovement(page)
    await expect(received).toContainText('Transferència rebuda · Maria Puig')
    await expect(received).toContainText('+120,00 €')
    // Income amounts are text, so they use the AA green (#15803d, #444 and US-42).
    await expect(received.getByText('+120,00 €')).toHaveCSS('color', 'rgb(21, 128, 61)')
  }
})
