import { expect, test, type Page } from '@playwright/test'
import { logIn, resetBackend, screenTitle } from './support'

// US-33 · Categoritzar moviments, US-34 · Despeses del mes per categoria i US-35 ·
// Pressupost mensual per categoria (docs/proves-moviments.md, «Pantalla»).
// The seed dates are relative to today, so the tests read names, not dates.

test.beforeEach(async ({ page, request }) => {
  await resetBackend(request)
  await logIn(page)
})

const CATEGORIES = ['Menjar', 'Transport', 'Compres', 'Casa', 'Oci', 'Altres']

async function openMovement(page: Page, concept: string): Promise<void> {
  await page.goto('/movements')
  // The list pages; the search brings an older movement such as «Lloguer» to the top.
  await page.getByLabel('Cerca per concepte o contacte').fill(concept)
  await page.getByRole('main').getByRole('listitem').filter({ hasText: concept }).first().click()
  await expect(page).toHaveURL(/\/movements\/.+/)
}

function categoryButton(page: Page) {
  return page.getByRole('button', { name: /▾$/ })
}

test('CTP-01, CTP-03, CTP-14: «Restaurant La Plaça» is «Menjar», with the six categories in order', async ({ page }) => {
  await openMovement(page, 'Restaurant La Plaça')
  await expect(categoryButton(page)).toHaveText('Menjar ▾')

  await categoryButton(page).click()
  const picker = page.getByRole('region', { name: 'Canviar la categoria' })
  await expect(picker.getByRole('button')).toHaveText(CATEGORIES.map((name) => (name === 'Menjar' ? 'Menjar ✓' : name)))

  // CTP-14: choosing the one already marked saves it too.
  await picker.getByRole('button', { name: /^Menjar/ }).click()
  await expect(page.getByText('Categoria desada.')).toBeVisible()
  await expect(categoryButton(page)).toHaveText('Menjar ▾')
})

test('CTP-02: «Lloguer» is «Casa»: the keyword wins over the transfer icon', async ({ page }) => {
  await openMovement(page, 'Lloguer')
  await expect(categoryButton(page)).toHaveText('Casa ▾')
})

test('CTP-04, CTP-12: «Bizum enviat» changed to «Oci» stays after a reload and moves filter', async ({ page }) => {
  await openMovement(page, 'Bizum enviat')
  await categoryButton(page).click()
  await page.getByRole('region', { name: 'Canviar la categoria' }).getByRole('button', { name: 'Oci' }).click()
  await expect(page.getByText('Categoria desada.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Canviar la categoria' })).toBeHidden()
  await expect(categoryButton(page)).toHaveText('Oci ▾')

  await page.reload()
  await expect(categoryButton(page)).toHaveText('Oci ▾')

  // CTP-12
  await page.goto('/movements')
  const chips = page.getByRole('group', { name: 'Filtrar per categoria' })
  const list = page.getByRole('main').getByRole('listitem')
  await chips.getByRole('button', { name: 'Oci' }).click()
  await expect(list.filter({ hasText: 'Bizum enviat' }).first()).toBeVisible()
  await chips.getByRole('button', { name: 'Altres' }).click()
  await expect(list.filter({ hasText: 'Bizum enviat' })).toHaveCount(0)
})

test('CTP-07, CTP-08, CTP-10: «Moviments» filters by category and «Totes» brings the whole list back', async ({ page }) => {
  await page.goto('/movements')
  const chips = page.getByRole('group', { name: 'Filtrar per categoria' })
  // CTP-07
  await expect(chips.getByRole('button')).toHaveText(['Totes', ...CATEGORIES])

  const list = page.getByRole('main').getByRole('listitem')
  const all = await list.count()

  // CTP-08: only food expenses; no income and no rent.
  await chips.getByRole('button', { name: 'Menjar' }).click()
  await expect(list.filter({ hasText: 'Restaurant La Plaça' }).first()).toBeVisible()
  await expect(list.filter({ hasText: 'Nòmina' })).toHaveCount(0)
  await expect(list.filter({ hasText: 'Lloguer' })).toHaveCount(0)
  expect(await list.count()).toBeLessThan(all)

  await chips.getByRole('button', { name: 'Totes' }).click()
  await expect(list).toHaveCount(all)
})

test('CTP-13: «Nòmina» has no «Categoria» row', async ({ page }) => {
  await openMovement(page, 'Nòmina')
  await expect(page.getByText('Categoria', { exact: true })).toHaveCount(0)
  await expect(categoryButton(page)).toHaveCount(0)
})

test('ANP-01, ANP-02, ANP-04, ANP-05: «Anàlisi» shows this month by category and opens its movements', async ({ page }) => {
  // ANP-01
  await page.getByLabel('Menú').click()
  await page.getByRole('link', { name: 'Anàlisi' }).click()
  await expect(screenTitle(page, 'Anàlisi')).toBeVisible()
  await expect(page.getByRole('link', { name: '← Inici' })).toBeVisible()

  // ANP-02
  await expect(page.getByRole('button', { name: 'Mes següent' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Mes anterior' })).toBeEnabled()

  // ANP-03 / ANP-04: the total, and one row per category with spending, the biggest first.
  await expect(page.getByText('Total gastat')).toBeVisible()
  const rows = page.locator('.chart > button.row')
  expect(await rows.count()).toBeGreaterThan(0)
  const firstName = (await rows.first().locator('.name').innerText()).trim()
  expect(CATEGORIES).toContain(firstName)

  // ANP-05
  await rows.first().click()
  await expect(page).toHaveURL(/\/movements/)
  const chips = page.getByRole('group', { name: 'Filtrar per categoria' })
  await expect(chips.getByRole('button', { name: firstName })).toHaveClass(/selected/)
})

test('ANP-06, ANP-07: «‹» goes back five months at most, the fifth without expenses', async ({ page }) => {
  await page.goto('/analisi')
  const previous = page.getByRole('button', { name: 'Mes anterior' })
  for (let step = 0; step < 5; step += 1) await previous.click()
  await expect(previous).toBeDisabled()
  await expect(page.getByText('Aquest mes encara no tens despeses.')).toBeVisible()
  await page.getByRole('button', { name: 'Mes següent' }).click()
  await expect(previous).toBeEnabled()
})

test('PRP-01 to PRP-04, PRP-05 (red bar), PRP-06, PRP-07: set, change and remove the food budget from «Anàlisi»', async ({ page }) => {
  await page.goto('/analisi')
  const card = page.locator('section.budgets')
  // PRP-01
  await expect(card.getByRole('heading', { name: 'Pressupostos del mes' })).toBeVisible()
  const food = card.getByRole('listitem').filter({ hasText: 'Menjar' })
  await expect(food).toContainText('Afegir ›')

  // PRP-02
  await food.getByRole('button').click()
  const dialog = page.getByRole('dialog', { name: 'Pressupost de Menjar' })
  await expect(dialog.getByLabel('Import mensual')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Cancel·lar' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Treure pressupost' })).toHaveCount(0)

  // PRP-03
  await expect(dialog.getByRole('button', { name: 'Desar' })).toBeDisabled()
  // The amount is checked while it is typed, so «Desar» never sends a 0.
  await dialog.getByLabel('Import mensual').fill('0')
  await expect(dialog).toContainText("L'import ha de ser més gran que 0.")
  await expect(dialog.getByRole('button', { name: 'Desar' })).toBeDisabled()

  // PRP-04: far above what was spent.
  await dialog.getByLabel('Import mensual').fill('5000')
  await dialog.getByRole('button', { name: 'Desar' }).click()
  await expect(page.getByText('Pressupost desat.')).toBeVisible()
  await expect(food).toContainText(/\/ 5\.000,00 €/)
  await expect(food).toContainText(/\d+ % · et queden/)

  // PRP-07: «Cancel·lar» and Esc change nothing.
  await food.getByRole('button').first().click()
  await dialog.getByLabel('Import mensual').fill('1')
  await dialog.getByRole('button', { name: 'Cancel·lar' }).click()
  await expect(dialog).toBeHidden()
  await food.getByRole('button').first().click()
  await dialog.getByLabel('Import mensual').fill('1')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(food).toContainText(/\/ 5\.000,00 €/)

  // PRP-05 (red part): a budget under what was spent fills the bar and says by how much.
  await food.getByRole('button').first().click()
  await dialog.getByLabel('Import mensual').fill('1')
  await dialog.getByRole('button', { name: 'Desar' }).click()
  await expect(food).toContainText('Has superat el pressupost en')

  // PRP-06
  await food.getByRole('button').first().click()
  await expect(dialog.getByLabel('Import mensual')).toHaveValue(/^1(,00)?$/)
  await dialog.getByRole('button', { name: 'Treure pressupost' }).click()
  await expect(page.getByText('Pressupost tret.')).toBeVisible()
  await expect(food).toContainText('Afegir ›')
})

test('PRP-08: a previous month shows the budgets but cannot change them', async ({ page }) => {
  await page.goto('/analisi')
  const card = page.locator('section.budgets')
  await card.getByRole('listitem').filter({ hasText: 'Menjar' }).getByRole('button').click()
  await page.getByRole('dialog').getByLabel('Import mensual').fill('300')
  await page.getByRole('dialog').getByRole('button', { name: 'Desar' }).click()
  await expect(page.getByText('Pressupost desat.')).toBeVisible()

  await page.getByRole('button', { name: 'Mes anterior' }).click()
  await expect(card.getByText('Afegir ›')).toHaveCount(0)
  await expect(card.getByRole('button')).toHaveCount(0)
})
