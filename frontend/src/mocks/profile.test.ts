// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockLogin, mockOutbox } from './auth'
import { mockChangeIdentifier, mockProfile, mockRequestIdentifierCode, mockSaveName } from './profile'

const TEN_MINUTES_MS = 10 * 60 * 1000

function lastCode(to: string): string {
  return mockOutbox(to)[0]?.code ?? ''
}

function wrongCode(to: string): string {
  return lastCode(to) === '000000' ? '111111' : '000000'
}

function expectFailure(action: () => unknown, code: string) {
  let failure: unknown
  try {
    action()
  } catch (thrown) {
    failure = thrown
  }
  expect(failure).toMatchObject({ code })
}

beforeEach(() => {
  sessionStorage.clear()
  vi.spyOn(console, 'info').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('mockProfile (docs/api.md §22.1)', () => {
  it('EP-02: the demo user', () => {
    expect(mockProfile()).toEqual({
      id: 'usr-01',
      name: 'Usuari demo',
      username: 'demo',
      identifier: 'demo@evolt.test',
      identifierType: 'email',
    })
  })
})

describe('mockSaveName (docs/api.md §22.2)', () => {
  it('EP-03 and EP-04: saves the name without the spaces at the ends, and the profile keeps it', () => {
    expect(mockSaveName('  Huabin Fu ')).toMatchObject({ name: 'Huabin Fu', username: 'demo' })
    expect(mockProfile().name).toBe('Huabin Fu')
  })

  it('EP-05: an empty name or only spaces is INVALID_NAME and the name stays', () => {
    expectFailure(() => mockSaveName(''), 'INVALID_NAME')
    expectFailure(() => mockSaveName('   '), 'INVALID_NAME')
    expect(mockProfile().name).toBe('Usuari demo')
  })

  it('EP-06 and EP-07: 40 characters are fine, 41 are VALIDATION_ERROR', () => {
    expect(mockSaveName('a'.repeat(40)).name).toBe('a'.repeat(40))
    expectFailure(() => mockSaveName('a'.repeat(41)), 'VALIDATION_ERROR')
  })

  it('EP-08: a name that is not a string is VALIDATION_ERROR', () => {
    expectFailure(() => mockSaveName(12), 'VALIDATION_ERROR')
  })
})

describe('mockRequestIdentifierCode (docs/api.md §22.3)', () => {
  it('EP-12: normalizes the email and leaves a 6 digit code for the new one, not for the old', () => {
    expect(mockRequestIdentifierCode('Usuari.Demo@Evolt.test')).toEqual({ identifier: 'usuari.demo@evolt.test' })
    expect(lastCode('usuari.demo@evolt.test')).toMatch(/^\d{6}$/)
    expect(mockOutbox('demo@evolt.test')).toEqual([])
  })

  it('EP-13: normalizes a phone', () => {
    expect(mockRequestIdentifierCode('612 34 56 78')).toEqual({ identifier: '+34612345678' })
  })

  it('EP-14: the own identifier is SAME_IDENTIFIER and no code is sent', () => {
    expectFailure(() => mockRequestIdentifierCode('DEMO@evolt.test'), 'SAME_IDENTIFIER')
    expect(mockOutbox('demo@evolt.test')).toEqual([])
  })

  it('EP-15 and EP-17: the email or the phone of another user is ALREADY_REGISTERED', () => {
    expectFailure(() => mockRequestIdentifierCode('huabin@evolt.test'), 'ALREADY_REGISTERED')
    expectFailure(() => mockRequestIdentifierCode('611 22 33 02'), 'ALREADY_REGISTERED')
  })

  it('EP-18: an invalid identifier is VALIDATION_ERROR', () => {
    expectFailure(() => mockRequestIdentifierCode('ana@'), 'VALIDATION_ERROR')
    expectFailure(() => mockRequestIdentifierCode(undefined), 'VALIDATION_ERROR')
  })
})

describe('mockChangeIdentifier (docs/api.md §22.4)', () => {
  const NEW = 'usuari.demo@evolt.test'

  it('EP-19, EP-20 and EP-21: with the right code the email changes and only the new one logs in', () => {
    mockRequestIdentifierCode(NEW)

    expect(mockChangeIdentifier(NEW, lastCode(NEW))).toMatchObject({ identifier: NEW, identifierType: 'email' })

    expect(mockProfile().identifier).toBe(NEW)
    expect(mockLogin({ identifier: NEW, password: 'Evolt2026' })).toHaveProperty('token')
    expectFailure(() => mockLogin({ identifier: 'demo@evolt.test', password: 'Evolt2026' }), 'INVALID_CREDENTIALS')
  })

  it('EP-23: a phone gives identifierType «phone»', () => {
    mockRequestIdentifierCode('612345678')

    expect(mockChangeIdentifier('+34612345678', lastCode('+34612345678')).identifierType).toBe('phone')
  })

  it('EP-26: a wrong code is INVALID_CODE and the identifier does not change', () => {
    mockRequestIdentifierCode(NEW)

    expectFailure(() => mockChangeIdentifier(NEW, wrongCode(NEW)), 'INVALID_CODE')
    expect(mockProfile().identifier).toBe('demo@evolt.test')
  })

  it('EP-27 and EP-28: the 5th wrong code is TOO_MANY_ATTEMPTS, and then even the right one', () => {
    mockRequestIdentifierCode(NEW)
    const right = lastCode(NEW)
    for (let attempt = 1; attempt < 5; attempt++) {
      expectFailure(() => mockChangeIdentifier(NEW, wrongCode(NEW)), 'INVALID_CODE')
    }
    expectFailure(() => mockChangeIdentifier(NEW, wrongCode(NEW)), 'TOO_MANY_ATTEMPTS')

    expectFailure(() => mockChangeIdentifier(NEW, right), 'TOO_MANY_ATTEMPTS')
    expect(mockLogin({ identifier: 'demo@evolt.test', password: 'Evolt2026' })).toHaveProperty('token')
  })

  it('EP-24 and EP-25: the code lasts 10 minutes', () => {
    vi.useFakeTimers()
    mockRequestIdentifierCode(NEW)
    const right = lastCode(NEW)

    vi.advanceTimersByTime(TEN_MINUTES_MS)

    expectFailure(() => mockChangeIdentifier(NEW, right), 'CODE_EXPIRED')
  })

  it('EP-29: asking again gives a new code with fresh attempts', () => {
    mockRequestIdentifierCode(NEW)
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        mockChangeIdentifier(NEW, wrongCode(NEW))
      } catch {
        // The 5th one locks it.
      }
    }

    mockRequestIdentifierCode(NEW)

    expect(mockChangeIdentifier(NEW, lastCode(NEW)).identifier).toBe(NEW)
  })

  it('EP-31 and EP-33: with no pending change it is INVALID_CODE; a code that is not 6 digits is VALIDATION_ERROR', () => {
    expectFailure(() => mockChangeIdentifier(NEW, '123456'), 'INVALID_CODE')
    mockRequestIdentifierCode(NEW)
    expectFailure(() => mockChangeIdentifier(NEW, '12345'), 'VALIDATION_ERROR')
    expectFailure(() => mockChangeIdentifier(NEW, 123456), 'VALIDATION_ERROR')
  })
})
