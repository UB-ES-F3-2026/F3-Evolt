// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockChangePassword, mockLogin, mockOutbox } from './auth'
import { setMockCurrentUser } from './mockUser'

const DEMO = 'demo@evolt.test'

function expectFailure(action: () => unknown, code: string) {
  let failure: unknown
  try {
    action()
  } catch (thrown) {
    failure = thrown
  }
  expect(failure).toMatchObject({ code })
}

const wrong = () => mockChangePassword({ currentPassword: 'Dolenta1', newPassword: 'Platja2026' })

beforeEach(() => {
  sessionStorage.clear()
  vi.spyOn(console, 'info').mockImplementation(() => undefined)
  mockLogin({ identifier: DEMO, password: 'Evolt2026' })
})

describe('mockChangePassword', () => {
  it('CC-01, CC-03 and CC-04: changes the password, the new one logs in and the notice reaches the outbox', () => {
    expect(mockChangePassword({ currentPassword: 'Evolt2026', newPassword: 'Platja2026' })).toEqual({ status: 'ok' })

    expect(mockLogin({ identifier: DEMO, password: 'Platja2026' }).token).not.toBe('')
    expectFailure(() => mockLogin({ identifier: DEMO, password: 'Evolt2026' }), 'INVALID_CREDENTIALS')
    expect(mockOutbox(DEMO)[0]).toEqual({ to: DEMO, type: 'password_changed' })
  })

  it.each(['platja2026', 'Platja', 'PlatjaNova'])('CC-05: %s as the new one is WEAK_PASSWORD', (newPassword) => {
    expectFailure(() => mockChangePassword({ currentPassword: 'Evolt2026', newPassword }), 'WEAK_PASSWORD')
  })

  it('CC-06: a wrong current password changes nothing and leaves nothing in the outbox', () => {
    expectFailure(wrong, 'WRONG_CURRENT_PASSWORD')

    expect(mockLogin({ identifier: DEMO, password: 'Evolt2026' }).token).not.toBe('')
    expect(mockOutbox(DEMO)).toEqual([])
  })

  it('CC-07: the policy is checked before the current password and does not count as an error', () => {
    for (let i = 0; i < 6; i += 1) {
      expectFailure(() => mockChangePassword({ currentPassword: 'Dolenta1', newPassword: 'platja' }), 'WEAK_PASSWORD')
    }
    expectFailure(wrong, 'WRONG_CURRENT_PASSWORD')
  })

  it('CC-08: the same password as the current one is SAME_PASSWORD', () => {
    expectFailure(() => mockChangePassword({ currentPassword: 'Evolt2026', newPassword: 'Evolt2026' }), 'SAME_PASSWORD')
  })

  it('CC-09: a password of more than 72 bytes is VALIDATION_ERROR', () => {
    expectFailure(
      () => mockChangePassword({ currentPassword: 'Evolt2026', newPassword: `Aa1${'x'.repeat(70)}` }),
      'VALIDATION_ERROR',
    )
  })

  it('CC-10: the 5th wrong current password in a row is TOO_MANY_PASSWORD_ATTEMPTS', () => {
    for (let i = 0; i < 4; i += 1) expectFailure(wrong, 'WRONG_CURRENT_PASSWORD')

    expectFailure(wrong, 'TOO_MANY_PASSWORD_ATTEMPTS')
  })

  it('CC-11: the count starts again when the current password is right', () => {
    for (let i = 0; i < 4; i += 1) expectFailure(wrong, 'WRONG_CURRENT_PASSWORD')
    expectFailure(() => mockChangePassword({ currentPassword: 'Evolt2026', newPassword: 'Evolt2026' }), 'SAME_PASSWORD')

    for (let i = 0; i < 4; i += 1) expectFailure(wrong, 'WRONG_CURRENT_PASSWORD')
  })

  it('CC-12: without a session it is UNAUTHENTICATED', () => {
    setMockCurrentUser(null)

    expectFailure(wrong, 'UNAUTHENTICATED')
  })
})
