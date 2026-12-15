import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { API_URL } from './env'

/** Seed users (backend/app/data/seed.py, docs/proves-acces.md «Dades de partida»). */
export const DEMO_USER = { identifier: 'demo@evolt.test', password: 'Evolt2026' }
export const EMPTY_USER = { identifier: 'buit@evolt.test', password: 'Evolt2026' }
/** Alicia (user 3): she sent the pending request req-06 to the demo user (US-16, US-39, US-40). */
export const ALICIA_USER = { identifier: 'alicia@evolt.test', password: 'Evolt2026' }

/** Back to the seed before each test, so every test starts from the same data (§8.12). */
export async function resetBackend(request: APIRequestContext): Promise<void> {
  const response = await request.post(`${API_URL}/api/dev/reset`)
  expect(response.ok()).toBe(true)
}

/** The title of a screen. Exact, because «Inici» is also the start of «Inicia sessió». */
export function screenTitle(page: Page, name: string): Locator {
  return page.getByRole('heading', { name, exact: true, level: 1 })
}

/** «Inicia sessió» with a seed user, and wait for «Inici». */
export async function logIn(page: Page, user = DEMO_USER): Promise<void> {
  await page.goto('/login')
  // The form is on screen only once the app has mounted: typing earlier would be lost.
  await expect(screenTitle(page, 'Inicia sessió')).toBeVisible()
  await page.getByLabel('Email o telèfon').fill(user.identifier)
  await page.getByLabel('Contrasenya').fill(user.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(screenTitle(page, 'Inici')).toBeVisible()
}

/** The main balance as «Inici» shows it, under «Saldo disponible». */
export function homeBalance(page: Page): Locator {
  return page.locator('.balance')
}

/** The first row of a list of movements (each one has a date). */
export function firstMovement(page: Page): Locator {
  return page.getByRole('main').getByRole('listitem').filter({ has: page.locator('time') }).first()
}

/** A seed user's session token, for the steps a test only needs as setup (another person acting). */
export async function apiToken(request: APIRequestContext, user: { identifier: string; password: string }): Promise<string> {
  const response = await request.post(`${API_URL}/api/auth/login`, { data: user })
  expect(response.ok()).toBe(true)
  return ((await response.json()) as { token: string }).token
}

/** Another person answers a money request they received: tops up first if paying (team users start at 0 €). */
export async function answerReceivedRequest(
  request: APIRequestContext,
  user: { identifier: string; password: string },
  concept: string,
  answer: 'pay' | 'reject',
): Promise<void> {
  const headers = { Authorization: `Bearer ${await apiToken(request, user)}` }
  if (answer === 'pay') {
    expect((await request.post(`${API_URL}/api/topups`, { headers, data: { amount: 10000 } })).ok()).toBe(true)
  }
  const received = await request.get(`${API_URL}/api/money-requests/received`, { headers })
  const { items } = (await received.json()) as { items: { id: string; concept: string; status: string }[] }
  const target = items.find((item) => item.concept === concept && item.status === 'pending')
  expect(target, `${user.identifier} has a pending «${concept}»`).toBeDefined()
  const response = await request.post(`${API_URL}/api/money-requests/${target!.id}/${answer}`, { headers })
  expect(response.ok()).toBe(true)
}
