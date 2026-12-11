/**
 * Mock of the profile routes: same answers and errors as docs/api.md §22.1 to §22.4.
 * The seed gives each user their name and @username; what the person edits stays in
 * sessionStorage, next to the rest of the mock session, under the identifier the person logged in
 * with (the data mocks keep telling them apart by it). The code of a new email or phone
 * goes to the same simulated outbox as the access codes (see ./auth.ts).
 */

import type { ApiErrorCode } from '@/models/apiError'
import { messageForCode } from '@/models/errorMessages'
import { MAX_NAME_LENGTH, type IdentifierCodeJson, type Profile, type ProfileJson } from '@/models/profile'
import { mockConsumeCode, mockHasAccount, mockRenameAccount, mockSendCode, normalizeIdentifier } from './auth'
import { mockError } from './index'
import { mockCurrentUser } from './mockUser'
import { mockSeedIdentifiersExcept, mockSeedUserByEmail } from './users'

const STORAGE_KEY = 'evolt.mock.profile'
/** Nobody logged in (unit tests, first load) reads as the demo user, like the rest of the mocks. */
const DEMO_IDENTIFIER = 'demo@evolt.test'
/** An account made in the mocks is not in the seed: it has no name and its @username is the start of its email. */
const NEW_ACCOUNT_ID = 'usr-09'

/** GET /api/profile for whoever is logged in to the mocks (§22.1). */
export function mockProfile(): ProfileJson {
  return { ...currentProfile() }
}

/** POST /api/profile — the name is trimmed, then checked: format first, then empty (§22.2). */
export function mockSaveName(name: unknown): ProfileJson {
  if (typeof name !== 'string' || name.trim().length > MAX_NAME_LENGTH) throw failure('VALIDATION_ERROR')
  if (name.trim() === '') throw failure('INVALID_NAME')

  const profile = { ...currentProfile(), name: name.trim() }
  saveProfile(profile)
  return { ...profile }
}

/** POST /api/profile/identifier/code — validations in the order of §22.3; the code goes to the new identifier. */
export function mockRequestIdentifierCode(identifier: unknown): IdentifierCodeJson {
  const normalized = typeof identifier === 'string' ? normalizeIdentifier(identifier) : null
  if (normalized === null) throw failure('VALIDATION_ERROR')

  const profile = currentProfile()
  if (normalized === profile.identifier) throw failure('SAME_IDENTIFIER')
  if (isTaken(normalized, profile)) throw failure('ALREADY_REGISTERED')

  mockSendCode(normalized)
  return { identifier: normalized }
}

/** POST /api/profile/identifier — validations in the order of §22.4; the same code rules as US-02. */
export function mockChangeIdentifier(identifier: unknown, code: unknown): ProfileJson {
  const normalized = typeof identifier === 'string' ? normalizeIdentifier(identifier) : null
  if (normalized === null || typeof code !== 'string' || !/^\d{6}$/.test(code)) throw failure('VALIDATION_ERROR')

  const profile = currentProfile()
  // Failing here leaves the code as it was; a wrong one adds an attempt inside.
  mockConsumeCode(normalized, code)
  if (isTaken(normalized, profile)) throw failure('ALREADY_REGISTERED')

  const changed: Profile = {
    ...profile,
    identifier: normalized,
    identifierType: normalized.includes('@') ? 'email' : 'phone',
  }
  saveProfile(changed)
  mockRenameAccount(profile.identifier, normalized)
  return { ...changed }
}

/** Another account (pending or active) already has this identifier, or it is another seed user's phone (§22.3). */
function isTaken(identifier: string, profile: Profile): boolean {
  return mockHasAccount(identifier) || mockSeedIdentifiersExcept(profile.id).includes(identifier)
}

function currentProfile(): Profile {
  const identifier = sessionKey()
  const saved = loadProfiles()[identifier]
  if (saved !== undefined) return saved

  const seed = mockSeedUserByEmail(identifier)
  return {
    id: seed?.id ?? NEW_ACCOUNT_ID,
    name: seed?.name ?? null,
    username: seed?.username ?? identifier.split('@')[0],
    identifier,
    identifierType: identifier.includes('@') ? 'email' : 'phone',
  }
}

function loadProfiles(): Record<string, Profile> {
  const saved = sessionStorage.getItem(STORAGE_KEY)
  return saved === null ? {} : (JSON.parse(saved) as Record<string, Profile>)
}

function saveProfile(profile: Profile): void {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...loadProfiles(), [sessionKey()]: profile }))
}

function sessionKey(): string {
  return mockCurrentUser() ?? DEMO_IDENTIFIER
}

function failure(code: ApiErrorCode) {
  return mockError(code, messageForCode(code))
}
