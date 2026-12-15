import { expect, test } from '@playwright/test'
import { firstMovement, homeBalance, logIn, resetBackend } from './support'

// US-17, US-18 and US-19 (docs/proves-estalvi.md, «Pantalla»). Seed: Vacances 150,00 €,
// Emergències 100,00 €, Regal d'aniversari 50,00 €; main balance 3.795,21 €.

test.beforeEach(async ({ page, request }) => {
  await resetBackend(request)
  await logIn(page)
})

test('PP-01, PP-03: «Guardioles» lists the seed pots with their balance', async ({ page }) => {
  await page.getByRole('link', { name: 'Guardioles' }).click()

  const pots = page.getByRole('main').getByRole('listitem')
  await expect(pots).toHaveCount(3)
  await expect(pots.nth(0)).toContainText('Vacances')
  await expect(pots.nth(0)).toContainText('150,00 €')
  await expect(pots.nth(1)).toContainText('Emergències')
  await expect(pots.nth(1)).toContainText('100,00 €')
  await expect(pots.nth(2)).toContainText("Regal d'aniversari")
  await expect(pots.nth(2)).toContainText('50,00 €')
})

test('PP-07: creating «Viatge» with a 300 € goal adds it to the list at 0,00 €', async ({ page }) => {
  await page.goto('/pots')
  await page.getByRole('link', { name: 'Crear guardiola' }).click()
  await page.getByLabel('Nom').fill('Viatge')
  await page.getByLabel('Objectiu (opcional)').fill('300')
  await page.getByRole('radio', { name: 'Turquesa' }).check()
  await page.getByRole('button', { name: 'Crear' }).click()

  const viatge = page.getByRole('listitem').filter({ hasText: 'Viatge' })
  await expect(viatge).toContainText('0,00 €')
})

test('AP-04, AP-06: contributing 30 € to Vacances moves it from the main balance', async ({ page }) => {
  await page.goto('/pots/pot-01')
  await page.getByRole('link', { name: 'Aportar' }).click()
  await page.getByLabel('Import').fill('30')
  await page.getByRole('button', { name: 'Confirmar' }).click()

  await expect(page.getByText('Has aportat 30,00 € a Vacances')).toBeVisible()

  await page.goto('/')
  await expect(homeBalance(page)).toHaveText('3.765,21 €')
  await expect(page.getByText('Total estalviat a guardioles: 330,00 €')).toBeVisible()
  const first = firstMovement(page)
  await expect(first).toContainText('Aportació a Vacances')
  await expect(first).toContainText('−30,00 €')
})

test('REP-05, REP-07: withdrawing 30 € from Vacances goes back to the main balance', async ({ page }) => {
  await page.goto('/pots/pot-01')
  await page.getByRole('link', { name: 'Retirar' }).click()
  await page.getByLabel('Import').fill('30')
  await page.getByRole('button', { name: 'Confirmar' }).click()

  await expect(page.getByText('Has retirat 30,00 € de Vacances')).toBeVisible()
  await expect(page.getByText('Saldo disponible: 3.825,21 € · Vacances: 120,00 €')).toBeVisible()

  await page.goto('/')
  await expect(homeBalance(page)).toHaveText('3.825,21 €')
  await expect(page.getByText('Total estalviat a guardioles: 270,00 €')).toBeVisible()
  const first = firstMovement(page)
  await expect(first).toContainText('Retirada de Vacances')
  await expect(first).toContainText('+30,00 €')
})
