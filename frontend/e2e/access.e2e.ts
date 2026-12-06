import { expect, test } from '@playwright/test'
import { DEMO_USER, homeBalance, logIn, resetBackend, screenTitle } from './support'

// US-03 · Inici de sessió (docs/proves-acces.md, «Pantalla (T03.3 i T03.5)»).

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test('SP-01: logging in with the seed user opens «Inici» with their balance', async ({ page }) => {
  await logIn(page)

  await expect(homeBalance(page)).toHaveText('3.795,21 €')
})

test('SP-02: a wrong password shows the generic error and stays on «Inicia sessió»', async ({ page }) => {
  await page.goto('/login')
  await expect(screenTitle(page, 'Inicia sessió')).toBeVisible()
  await page.getByLabel('Email o telèfon').fill(DEMO_USER.identifier)
  await page.getByLabel('Contrasenya').fill('Incorrecta2026')
  await page.getByRole('button', { name: 'Entrar' }).click()

  await expect(page.getByRole('alert')).toHaveText("L'email, el telèfon o la contrasenya no són correctes.")
  await expect(screenTitle(page, 'Inicia sessió')).toBeVisible()
})

test('SP-05: «Tancar sessió» goes back to «Inicia sessió» and back does not return to «Inici»', async ({ page }) => {
  await logIn(page)

  await page.getByLabel('Menú').click()
  await page.getByRole('button', { name: 'Tancar sessió' }).click()
  await expect(screenTitle(page, 'Inicia sessió')).toBeVisible()

  await page.goBack()
  await expect(screenTitle(page, 'Inici')).toBeHidden()
})

test('SP-06: without a session, typing the address of «Inici» goes to «Inicia sessió»', async ({ page }) => {
  await page.goto('/')

  await expect(page).toHaveURL(/\/login/)
  await expect(screenTitle(page, 'Inicia sessió')).toBeVisible()
})
