import { expect, test, type Page } from '@playwright/test'
import { EMPTY_USER, logIn, resetBackend, screenTitle } from './support'

// US-23 · Guanyar XP per hàbits saludables i US-24 · Nivells, perfil i historial d'XP
// (docs/proves-gamificacio.md, «Pantalla»). Seed: the demo user has 120 XP (level 2) and
// 8 XP entries, all older than a week; the empty user has 0 XP.

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

async function contribute(page: Page, potId: string, amount: string): Promise<void> {
  await page.goto(`/pots/${potId}`)
  await page.getByRole('link', { name: 'Aportar' }).click()
  await page.getByLabel('Import').fill(amount)
  await page.getByRole('button', { name: 'Confirmar' }).click()
}

async function withdraw(page: Page, potId: string, amount: string): Promise<void> {
  await page.goto(`/pots/${potId}`)
  await page.getByRole('link', { name: 'Retirar' }).click()
  await page.getByLabel('Import').fill(amount)
  await page.getByRole('button', { name: 'Confirmar' }).click()
}

const notice = (page: Page) => page.locator('.xp-notice')

test('XPP-01: the first pot gives «+50 XP · Primera guardiola» on «Guardioles»', async ({ page }) => {
  await logIn(page, EMPTY_USER)
  await page.goto('/pots')
  await page.getByRole('link', { name: 'Crear guardiola' }).click()
  await page.getByLabel('Nom').fill('Viatge a Roma')
  await page.getByLabel('Objectiu (opcional)').fill('600')
  await page.getByRole('radio', { name: 'Turquesa' }).check()
  await page.getByRole('button', { name: 'Crear' }).click()

  await expect(notice(page)).toHaveText('+50 XP · Primera guardiola')
  await expect(notice(page)).not.toHaveClass(/loss/)
})

test('XPP-02, XPP-05: a contribution gives +10 XP and a withdrawal the same day takes 10', async ({ page }) => {
  await logIn(page)
  await contribute(page, 'pot-01', '20')
  await expect(notice(page)).toHaveText('+10 XP · Aportació a Vacances')
  // XPP-02: a tap dismisses it before the 3 s.
  await notice(page).click()
  await expect(notice(page)).toHaveCount(0)

  // XPP-05
  await withdraw(page, 'pot-01', '10')
  await expect(notice(page)).toHaveText('−10 XP · Retirada de Vacances')
  await expect(notice(page)).toHaveClass(/loss/)
})

test('XPP-03: reaching the goal of «Regal d’aniversari» gives +10 and then +100, still level 2', async ({ page }) => {
  await logIn(page)
  await contribute(page, 'pot-03', '30')
  await expect(notice(page)).toHaveText("+10 XP · Aportació a Regal d'aniversari")
  await expect(notice(page)).toHaveText('+100 XP · Objectiu assolit', { timeout: 10_000 })
  await expect(page.getByText(/Has pujat al nivell/)).toHaveCount(0)
})

test('NVP-01, NVP-02, NVP-05: the level row on «Inici» and «Perfil» show level 2 with 120 XP', async ({ page }) => {
  await logIn(page)
  // NVP-05
  const levelRow = page.getByRole('link', { name: /Nivell 2/ })
  await expect(levelRow).toContainText('120 / 250 XP')

  // NVP-01
  await page.getByLabel('Menú').click()
  await page.getByRole('link', { name: 'Perfil' }).click()
  await expect(screenTitle(page, 'Perfil')).toBeVisible()
  await expect(page.getByRole('link', { name: '← Inici' })).toBeVisible()

  // NVP-02
  const card = page.locator('.level-card')
  await expect(card.locator('.level')).toHaveText('2')
  await expect(card).toContainText('120 XP en total')
  await expect(card).toContainText('120 / 250 XP')
  await expect(card).toContainText('Et falten 130 XP per al nivell 3')
  await expect(page.getByRole('link', { name: "Historial d'XP" })).toBeVisible()

  await page.goto('/')
  await levelRow.click()
  await expect(screenTitle(page, 'Perfil')).toBeVisible()
})

test('NVP-03, NVP-08: a user without XP sees level 1 and an empty history', async ({ page }) => {
  await logIn(page, EMPTY_USER)
  await page.goto('/profile')
  const card = page.locator('.level-card')
  await expect(card).toContainText('0 XP en total')
  await expect(card).toContainText('0 / 100 XP')
  await expect(card).toContainText('Et falten 100 XP per al nivell 2')

  await page.getByRole('link', { name: "Historial d'XP" }).click()
  await expect(page.getByText('Encara no has guanyat XP. Crea una guardiola per començar.')).toBeVisible()
})

test('NVP-04, NVP-06, NVP-07: level 3 is celebrated once, a withdrawal does not take it back, and the history lists it all', async ({ page }) => {
  await logIn(page)
  for (let n = 0; n < 3; n += 1) {
    await contribute(page, 'pot-01', '1')
    await expect(notice(page)).toHaveText('+10 XP · Aportació a Vacances')
  }

  // NVP-04: the fourth contribution of the day gives no XP, the goal gives 100 → 250 XP.
  await contribute(page, 'pot-03', '30')
  await expect(notice(page)).toHaveText('+100 XP · Objectiu assolit')
  await expect(page.getByText('Has pujat al nivell 3!').first()).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText('250 XP en total').first()).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page).toHaveURL(/\/pots\/pot-03$/)

  // NVP-06
  await withdraw(page, 'pot-01', '1')
  await expect(notice(page)).toHaveText('−10 XP · Retirada de Vacances')
  await page.goto('/profile')
  const card = page.locator('.level-card')
  await expect(card.locator('.level')).toHaveText('3')
  await expect(card).toContainText('240 XP en total')
  await expect(card).toContainText('240 / 450 XP')
  await expect(card).toContainText('Et falten 210 XP per al nivell 4')

  // NVP-07
  await page.getByRole('link', { name: "Historial d'XP" }).click()
  const entries = page.getByRole('main').getByRole('listitem')
  await expect(entries).toHaveCount(13)
  await expect(entries.nth(0)).toContainText('Retirada de Vacances')
  await expect(entries.nth(0)).toContainText('−10 XP')
  await expect(entries.nth(1)).toContainText("Objectiu assolit · Regal d'aniversari")
  await expect(entries.nth(1)).toContainText('+100 XP')
  for (const index of [2, 3, 4]) await expect(entries.nth(index)).toContainText('Aportació a Vacances')
  await expect(entries.last()).toContainText('Primera guardiola')
  await expect(entries.last()).toContainText('+50 XP')
})
