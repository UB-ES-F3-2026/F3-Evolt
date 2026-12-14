import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { API_URL } from './env'
import { logIn, resetBackend, screenTitle } from './support'

// US-36 · Editar el perfil, US-37 · Canviar la contrasenya i US-38 · Preferències de
// notificació (docs/proves-perfil.md, «Pantalla»). Seed: «Usuari demo», @demo,
// demo@evolt.test / Evolt2026.

test.beforeEach(async ({ page, request }) => {
  await resetBackend(request)
  await logIn(page)
})

/** The last code the dev outbox «sent» to this address (docs/api.md §8.12). */
async function lastCode(request: APIRequestContext, to: string): Promise<string> {
  const response = await request.get(`${API_URL}/api/dev/outbox`, { params: { to } })
  const { messages } = (await response.json()) as { messages: { code?: string }[] }
  const code = messages.find((message) => message.code)?.code
  expect(code, `a code was sent to ${to}`).toBeDefined()
  return code!
}

async function typeCode(page: Page, code: string): Promise<void> {
  await page.getByLabel('Codi de verificació: número 1').click()
  await page.keyboard.type(code)
}

test('EPP-01 to EPP-04: the visible name changes, and so does the avatar', async ({ page }) => {
  await page.goto('/profile')
  await page.getByRole('link', { name: 'Editar el perfil' }).click()

  // EPP-01
  await expect(screenTitle(page, 'Editar el perfil')).toBeVisible()
  await expect(page.getByRole('link', { name: '← Perfil' })).toBeVisible()
  await expect(page.locator('.avatar')).toHaveText('UD')
  await expect(page.getByLabel('Nom visible')).toHaveValue('Usuari demo')
  await expect(page.getByLabel('@usuari')).toHaveValue('@demo')
  await expect(page.getByLabel('@usuari')).toBeDisabled()
  await expect(page.getByRole('main')).toContainText('demo@evolt.test')
  await expect(page.getByRole('link', { name: 'Canviar' })).toBeVisible()

  // EPP-02
  const save = page.getByRole('button', { name: 'Desar' })
  await expect(save).toBeDisabled()

  // EPP-03
  await page.getByLabel('Nom visible').fill('')
  await expect(page.getByText('El nom no pot estar buit.')).toBeVisible()
  await expect(save).toBeDisabled()

  // EPP-04
  await page.getByLabel('Nom visible').fill('Huabin Fu')
  await save.click()
  await expect(page.getByText('Perfil actualitzat.')).toBeVisible()
  await expect(screenTitle(page, 'Perfil')).toBeVisible()
  await page.getByRole('link', { name: 'Editar el perfil' }).click()
  await expect(page.locator('.avatar')).toHaveText('HF')
})

test('EPP-06, EPP-18: leaving without saving keeps the old name, and the name stops at 40 characters', async ({ page }) => {
  await page.goto('/profile/edit')
  await page.getByLabel('Nom visible').fill('Un altre nom')
  await page.getByRole('link', { name: '← Perfil' }).click()
  await expect(screenTitle(page, 'Perfil')).toBeVisible()
  await page.getByRole('link', { name: 'Editar el perfil' }).click()
  await expect(page.getByLabel('Nom visible')).toHaveValue('Usuari demo')

  // EPP-18
  await page.getByLabel('Nom visible').fill('')
  await page.getByLabel('Nom visible').pressSequentially('a'.repeat(41))
  await expect(page.getByLabel('Nom visible')).toHaveValue('a'.repeat(40))
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('EPP-07 to EPP-13: a new email needs its code, and then it is the one that logs in', async ({ page, request, browser }) => {
  await page.goto('/profile/edit')
  // EPP-07
  await page.getByRole('link', { name: 'Canviar' }).click()
  await expect(screenTitle(page, "Canviar l'email o el telèfon")).toBeVisible()
  const field = page.getByLabel('Email o telèfon nou')
  const send = page.getByRole('button', { name: 'Enviar codi' })

  // EPP-08, EPP-09
  await field.fill('huabin@evolt.test')
  await send.click()
  await expect(page.getByText('Aquest email o telèfon ja té un compte.')).toBeVisible()
  await field.fill('demo@evolt.test')
  await send.click()
  await expect(page.getByText('Aquest ja és el teu email o telèfon.')).toBeVisible()

  // EPP-10
  await field.fill('usuari.demo@evolt.test')
  await send.click()
  await expect(screenTitle(page, "Verifica'l")).toBeVisible()
  await expect(page.getByRole('group', { name: 'Codi de verificació' }).getByRole('textbox')).toHaveCount(6)
  await expect(page.getByRole('button', { name: "Envia'm un codi nou" })).toBeVisible()

  // EPP-11
  const code = await lastCode(request, 'usuari.demo@evolt.test')
  const wrong = code === '000000' ? '111111' : '000000'
  await typeCode(page, wrong)
  const verify = page.getByRole('button', { name: 'Verificar' })
  if (await verify.isEnabled()) await verify.click()
  await expect(page.getByText('El codi no és correcte o ha caducat.')).toBeVisible()

  // EPP-12
  for (let n = 0; n < 6; n += 1) await page.getByLabel(`Codi de verificació: número ${n + 1}`).fill('')
  await typeCode(page, code)
  if (await verify.isEnabled()) await verify.click()
  await expect(page.getByText('Email actualitzat.')).toBeVisible()
  await expect(screenTitle(page, 'Editar el perfil')).toBeVisible()
  await expect(page.getByRole('main')).toContainText('usuari.demo@evolt.test')

  // EPP-13
  const fresh = await (await browser.newContext()).newPage()
  await logIn(fresh, { identifier: 'usuari.demo@evolt.test', password: 'Evolt2026' })
  const old = await (await browser.newContext()).newPage()
  await old.goto('/login')
  await old.getByLabel('Email o telèfon').fill('demo@evolt.test')
  await old.getByLabel('Contrasenya').fill('Evolt2026')
  await old.getByRole('button', { name: 'Entrar' }).click()
  await expect(old.getByText("L'email, el telèfon o la contrasenya no són correctes.")).toBeVisible()
})

test('CCP-01 to CCP-05: the password form checks the new password while it is typed', async ({ page }) => {
  await page.goto('/profile')
  await page.getByRole('link', { name: 'Canviar la contrasenya' }).click()

  // CCP-01
  await expect(page.getByRole('link', { name: '← Perfil' })).toBeVisible()
  await expect(page.getByText('Mínim 8 caràcters, amb una majúscula i un número.')).toBeVisible()
  const submit = page.getByRole('button', { name: 'Canviar la contrasenya' })
  await expect(submit).toBeDisabled()

  // CCP-02
  await page.getByLabel('Contrasenya actual').fill('Evolt2026')
  await page.getByLabel('Contrasenya nova', { exact: true }).fill('Platja2026')
  await expect(submit).toBeDisabled()

  // CCP-03
  await page.getByLabel('Contrasenya nova', { exact: true }).fill('platja2026')
  await expect(page.getByText('La contrasenya ha de tenir 8 caràcters, una majúscula i un número.')).toBeVisible()

  // CCP-04
  await page.getByLabel('Contrasenya nova', { exact: true }).fill('Platja2026')
  await page.getByLabel('Repeteix la contrasenya nova').fill('Platja2025')
  await expect(page.getByText('Les contrasenyes no coincideixen', { exact: true })).toBeVisible()

  // CCP-05
  await page.getByLabel('Contrasenya nova', { exact: true }).fill('Evolt2026')
  await page.getByLabel('Repeteix la contrasenya nova').fill('Evolt2026')
  await expect(page.getByText("La contrasenya nova ha de ser diferent de l'actual.")).toBeVisible()
})

test('CCP-06, CCP-08: a wrong current password empties its box; the right one changes it and the session goes on', async ({ page, browser }) => {
  await page.goto('/profile/password')
  const submit = page.getByRole('button', { name: 'Canviar la contrasenya' })

  // CCP-06
  await page.getByLabel('Contrasenya actual').fill('Incorrecta1')
  await page.getByLabel('Contrasenya nova', { exact: true }).fill('Platja2026')
  await page.getByLabel('Repeteix la contrasenya nova').fill('Platja2026')
  await submit.click()
  await expect(page.getByText('La contrasenya actual no és correcta.')).toBeVisible()
  await expect(page.getByLabel('Contrasenya actual')).toHaveValue('')

  // CCP-08
  await page.getByLabel('Contrasenya actual').fill('Evolt2026')
  await submit.click()
  await expect(screenTitle(page, 'Perfil')).toBeVisible()
  await expect(page.getByText('Contrasenya canviada.')).toBeVisible()

  const fresh = await (await browser.newContext()).newPage()
  await logIn(fresh, { identifier: 'demo@evolt.test', password: 'Platja2026' })
})

test('CCP-10: «← Perfil» leaves without asking and the password stays the same', async ({ page, browser }) => {
  await page.goto('/profile/password')
  await page.getByLabel('Contrasenya actual').fill('Evolt2026')
  await page.getByLabel('Contrasenya nova', { exact: true }).fill('Platja2026')
  await page.getByLabel('Repeteix la contrasenya nova').fill('Platja2026')
  await page.getByRole('link', { name: '← Perfil' }).click()
  await expect(screenTitle(page, 'Perfil')).toBeVisible()

  const fresh = await (await browser.newContext()).newPage()
  await logIn(fresh)
})

test('NTP-01 to NTP-04: four switches on, security always on, and a change is saved by itself', async ({ page, browser }) => {
  await page.goto('/profile')
  await page.getByRole('link', { name: 'Notificacions' }).click()

  // NTP-01
  await expect(page.getByRole('link', { name: '← Perfil' })).toBeVisible()
  const switches = page.getByRole('switch')
  await expect(switches).toHaveCount(4)
  for (const name of ['Pagaments', 'Sol·licituds', 'Estalvi', 'Pressupostos']) {
    await expect(page.getByRole('switch', { name: new RegExp(name) })).toBeChecked()
  }

  // NTP-02
  await expect(page.getByText('Seguretat', { exact: true })).toBeVisible()
  await expect(page.getByText('Sempre activa')).toBeVisible()

  // NTP-03
  await page.getByRole('switch', { name: /Sol·licituds/ }).click()
  await expect(page.getByRole('switch', { name: /Sol·licituds/ })).not.toBeChecked()
  await expect(page.getByText('Preferències desades.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Desar' })).toHaveCount(0)

  // NTP-04: another session reads the same preferences.
  const fresh = await (await browser.newContext()).newPage()
  await logIn(fresh)
  await fresh.goto('/profile/notifications')
  await expect(fresh.getByRole('switch', { name: /Sol·licituds/ })).not.toBeChecked()
  await expect(fresh.getByRole('switch', { name: /Pagaments/ })).toBeChecked()
})
