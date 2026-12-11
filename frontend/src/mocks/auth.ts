/**
 * Mock of the access routes: same answers and same errors as docs/api.md §8.
 * No email or SMS exists here either, so what the backend would leave in its
 * simulated outbox (§8.12) is printed in the browser console.
 * The state stays in sessionStorage because opening a recovery link reloads the page.
 */

import type { ApiErrorCode } from '@/models/apiError'
import type {
  ChangePasswordRequest,
  LoginRequest,
  RegisterJson,
  RegisterRequest,
  ResetPasswordRequest,
  SessionJson,
  StatusJson,
  VerifyRequest,
} from '@/models/auth'
import { messageForCode } from '@/models/errorMessages'
import { isPasswordStrong } from '@/models/password'
import { mockError } from './index'
import { mockCurrentUser, setMockCurrentUser } from './mockUser'

const STORAGE_KEY = 'evolt.mock.auth'
const MAX_PASSWORD_BYTES = 72
const CODE_LIFETIME_MS = 10 * 60 * 1000
const MAX_CODE_ATTEMPTS = 5
const MAX_LOGIN_ERRORS = 5
const MAX_PASSWORD_CHANGE_ERRORS = 5
const LOCK_MS = 15 * 60 * 1000
const LINK_LIFETIME_MS = 30 * 60 * 1000

interface MockUser {
  identifier: string
  password: string
  status: 'pending' | 'active'
  failedLogins: number
  /** Wrong current passwords in a row while changing it (docs/api.md §22.5); absent in an older saved state. */
  failedPasswordChanges?: number
  lockedUntil: number | null
}

interface MockCode {
  identifier: string
  code: string
  createdAt: number
  failedAttempts: number
}

interface MockResetLink {
  identifier: string
  token: string
  createdAt: number
}

interface MockMessage {
  to: string
  type: 'verification_code' | 'account_locked' | 'password_reset' | 'password_changed'
  code?: string
  link?: string
}

interface MockState {
  users: MockUser[]
  codes: MockCode[]
  resetLinks: MockResetLink[]
  outbox: MockMessage[]
}

/** POST /api/auth/register — validations in the order of docs/api.md §8.5. */
export function mockRegister({ identifier, password, acceptedTerms }: RegisterRequest): RegisterJson {
  const normalized = normalizeIdentifier(identifier)
  if (normalized === null || acceptedTerms !== true || isTooLong(password)) throw failure('VALIDATION_ERROR')
  if (!isPasswordStrong(password)) throw failure('WEAK_PASSWORD')

  const state = loadState()
  if (state.users.some((user) => user.identifier === normalized)) throw failure('ALREADY_REGISTERED')

  state.users.push({ ...newUser(normalized, password), status: 'pending' })
  sendNewCode(state, normalized)
  saveState(state)
  return { identifier: normalized, status: 'pending' }
}

/** POST /api/auth/verify — validations in the order of docs/api.md §8.6. */
export function mockVerify({ identifier, code }: VerifyRequest): SessionJson {
  if (!/^\d{6}$/.test(code)) throw failure('VALIDATION_ERROR')

  const state = loadState()
  const normalized = normalizeIdentifier(identifier)
  const user = state.users.find((one) => one.identifier === normalized && one.status === 'pending')
  const current = state.codes.find((one) => one.identifier === normalized)
  if (user === undefined || current === undefined) throw failure('INVALID_CODE')

  checkCode(state, current, code)

  user.status = 'active'
  state.codes = state.codes.filter((one) => one !== current)
  saveState(state)
  setMockCurrentUser(user.identifier)
  return { token: newToken() }
}

/**
 * The attempts, expiry and match rules of a code (docs/api.md §8.1 and §8.6, steps 3 to 5),
 * shared with the change of identifier of the profile (§22.4).
 */
function checkCode(state: MockState, current: MockCode, code: string): void {
  if (current.failedAttempts >= MAX_CODE_ATTEMPTS) throw failure('TOO_MANY_ATTEMPTS')
  if (Date.now() - current.createdAt >= CODE_LIFETIME_MS) throw failure('CODE_EXPIRED')
  if (code !== current.code) {
    current.failedAttempts += 1
    saveState(state)
    throw failure(current.failedAttempts >= MAX_CODE_ATTEMPTS ? 'TOO_MANY_ATTEMPTS' : 'INVALID_CODE')
  }
}

/** Whether an account of the access mock (pending or active) already has this normalized identifier. */
export function mockHasAccount(identifier: string): boolean {
  return loadState().users.some((user) => user.identifier === identifier)
}

/** Leaves a new code for `identifier` in the outbox (the profile's change of email or phone, §22.3). */
export function mockSendCode(identifier: string): void {
  const state = loadState()
  sendNewCode(state, identifier)
  saveState(state)
}

/**
 * Checks the code left for `identifier` and spends it (§22.4, steps 2 to 5); `INVALID_CODE`
 * when there is none. Throws like the real route and does not change anything on failure.
 */
export function mockConsumeCode(identifier: string, code: string): void {
  const state = loadState()
  const current = state.codes.find((one) => one.identifier === identifier)
  if (current === undefined) throw failure('INVALID_CODE')
  checkCode(state, current, code)
  state.codes = state.codes.filter((one) => one !== current)
  saveState(state)
}

/**
 * The account logs in with its new identifier from now on; the old one stops working (§22.4).
 * The session in course stays open, as the contract says, so it is not touched.
 */
export function mockRenameAccount(from: string, to: string): void {
  const state = loadState()
  const user = state.users.find((one) => one.identifier === from)
  if (user === undefined) return
  user.identifier = to
  saveState(state)
}

/** POST /api/auth/resend-code — same answer whether the account exists or not (§8.7). */
export function mockResendCode(identifier: string): StatusJson {
  const normalized = normalizeIdentifier(identifier)
  if (normalized === null) throw failure('VALIDATION_ERROR')

  const state = loadState()
  if (state.users.some((user) => user.identifier === normalized && user.status === 'pending')) {
    sendNewCode(state, normalized)
    saveState(state)
  }
  return { status: 'ok' }
}

/** POST /api/auth/login — validations in the order of docs/api.md §8.8. */
export function mockLogin({ identifier, password }: LoginRequest): SessionJson {
  const state = loadState()
  const normalized = normalizeIdentifier(identifier)
  const user = state.users.find((one) => one.identifier === normalized)
  if (user === undefined) throw failure('INVALID_CREDENTIALS')

  if (user.lockedUntil !== null && Date.now() < user.lockedUntil) throw lockedFailure(user.lockedUntil)
  user.lockedUntil = null

  if (password !== user.password) {
    user.failedLogins += 1
    if (user.failedLogins >= MAX_LOGIN_ERRORS) {
      const lockedUntil = Date.now() + LOCK_MS
      user.failedLogins = 0
      user.lockedUntil = lockedUntil
      state.outbox.push({ to: user.identifier, type: 'account_locked' })
      console.info(`[mock] Avís per a ${user.identifier}: compte bloquejat durant 15 minuts`)
      saveState(state)
      throw lockedFailure(lockedUntil)
    }
    saveState(state)
    throw failure('INVALID_CREDENTIALS')
  }

  user.failedLogins = 0
  saveState(state)
  if (user.status === 'pending') throw failure('ACCOUNT_NOT_VERIFIED')
  setMockCurrentUser(user.identifier)
  return { token: newToken() }
}

/** POST /api/auth/logout — always `ok`, whatever the token (docs/api.md §8.9). */
export function mockLogout(): StatusJson {
  setMockCurrentUser(null)
  return { status: 'ok' }
}

/** POST /api/auth/forgot-password — same answer whether the account exists or not (§8.10). */
export function mockForgotPassword(identifier: string): StatusJson {
  const normalized = normalizeIdentifier(identifier)
  if (normalized === null) throw failure('VALIDATION_ERROR')

  const state = loadState()
  if (state.users.some((user) => user.identifier === normalized)) {
    const token = `mock-reset-${Date.now()}`
    const link = `${window.location.origin}/nova-contrasenya?token=${token}`
    state.resetLinks = state.resetLinks.filter((one) => one.identifier !== normalized)
    state.resetLinks.push({ identifier: normalized, token, createdAt: Date.now() })
    state.outbox.push({ to: normalized, type: 'password_reset', link })
    console.info(`[mock] Enllaç de recuperació per a ${normalized}: ${link}`)
    saveState(state)
  }
  return { status: 'ok' }
}

/** POST /api/auth/reset-password — validations in the order of docs/api.md §8.11. */
export function mockResetPassword({ token, password }: ResetPasswordRequest): StatusJson {
  if (isTooLong(password)) throw failure('VALIDATION_ERROR')

  const state = loadState()
  const current = state.resetLinks.find((one) => one.token === token)
  if (current === undefined || Date.now() - current.createdAt >= LINK_LIFETIME_MS) {
    throw failure('RESET_LINK_EXPIRED')
  }
  if (!isPasswordStrong(password)) throw failure('WEAK_PASSWORD')

  const user = state.users.find((one) => one.identifier === current.identifier)
  if (user !== undefined) {
    user.password = password
    user.failedLogins = 0
    user.lockedUntil = null
  }
  state.resetLinks = state.resetLinks.filter((one) => one !== current)
  saveState(state)
  return { status: 'ok' }
}

/**
 * POST /api/profile/password — validations in the order of docs/api.md §22.5, for the person
 * logged in to the mocks. The other sessions do not exist here, so there is nothing to close.
 */
export function mockChangePassword({ currentPassword, newPassword }: ChangePasswordRequest): StatusJson {
  if (isTooLong(currentPassword) || isTooLong(newPassword)) throw failure('VALIDATION_ERROR')
  if (!isPasswordStrong(newPassword)) throw failure('WEAK_PASSWORD')

  const state = loadState()
  const user = state.users.find((one) => one.identifier === mockCurrentUser())
  if (user === undefined) throw failure('UNAUTHENTICATED')

  if (currentPassword !== user.password) {
    user.failedPasswordChanges = (user.failedPasswordChanges ?? 0) + 1
    const isTooMany = user.failedPasswordChanges >= MAX_PASSWORD_CHANGE_ERRORS
    // The backend closes this session on the 5th error; the password and the login lock stay as they were.
    if (isTooMany) user.failedPasswordChanges = 0
    saveState(state)
    throw failure(isTooMany ? 'TOO_MANY_PASSWORD_ATTEMPTS' : 'WRONG_CURRENT_PASSWORD')
  }

  // The current one was right, so the count starts again.
  user.failedPasswordChanges = 0
  if (newPassword === currentPassword) {
    saveState(state)
    throw failure('SAME_PASSWORD')
  }

  user.password = newPassword
  state.outbox.push({ to: user.identifier, type: 'password_changed' })
  console.info(`[mock] Avís per a ${user.identifier}: la contrasenya d'Evolt s'ha canviat`)
  saveState(state)
  return { status: 'ok' }
}

/** GET /api/dev/outbox?to= — newest first. */
export function mockOutbox(to: string): MockMessage[] {
  const normalized = normalizeIdentifier(to)
  return loadState()
    .outbox.filter((message) => message.to === normalized)
    .reverse()
}

/** docs/api.md §8.3: lower-case email; phone without separators and with its prefix. */
export function normalizeIdentifier(raw: string): string | null {
  const text = raw.trim()
  return text.includes('@') ? normalizeEmail(text) : normalizePhone(text)
}

function normalizeEmail(text: string): string | null {
  const email = text.toLowerCase()
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : null
}

function normalizePhone(text: string): string | null {
  let phone = text.replace(/[\s\-.()]/g, '')
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`
  if (/^\d{9}$/.test(phone)) phone = `+34${phone}`
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null
}

function sendNewCode(state: MockState, identifier: string): void {
  const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')
  state.codes = state.codes.filter((current) => current.identifier !== identifier)
  state.codes.push({ identifier, code, createdAt: Date.now(), failedAttempts: 0 })
  state.outbox.push({ to: identifier, type: 'verification_code', code })
  console.info(`[mock] Codi de verificació per a ${identifier}: ${code}`)
}

function isTooLong(password: string): boolean {
  return new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES
}

function newToken(): string {
  return `mock-token-${Date.now()}`
}

function failure(code: ApiErrorCode) {
  return mockError(code, messageForCode(code))
}

function lockedFailure(lockedUntil: number) {
  return mockError('ACCOUNT_LOCKED', messageForCode('ACCOUNT_LOCKED'), {
    lockedUntil: new Date(lockedUntil).toISOString(),
  })
}

function newUser(identifier: string, password: string): MockUser {
  return { identifier, password, status: 'active', failedLogins: 0, lockedUntil: null }
}

function loadState(): MockState {
  const saved = sessionStorage.getItem(STORAGE_KEY)
  return saved === null ? initialState() : (JSON.parse(saved) as MockState)
}

function saveState(state: MockState): void {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

/** The fictitious accounts of the backend seed (docs/api.md §8.13). */
function initialState(): MockState {
  return {
    users: [newUser('demo@evolt.test', 'Evolt2026'), newUser('buit@evolt.test', 'Evolt2026')],
    codes: [],
    resetLinks: [],
    outbox: [],
  }
}
