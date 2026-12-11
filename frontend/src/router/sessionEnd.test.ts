import { describe, expect, it } from 'vitest'
import { loginQueryFor } from './sessionEnd'

describe('loginQueryFor', () => {
  it('US-03: inactivity asks the login to explain it', () => {
    expect(loginQueryFor('inactivity')).toEqual({ expired: '1' })
  })

  it('US-37, criterion 5: too many wrong current passwords asks the login for its own notice', () => {
    expect(loginQueryFor('too-many-password-attempts')).toEqual({ closed: 'password-attempts' })
  })

  it('a plain 401 says nothing', () => {
    expect(loginQueryFor('unauthenticated')).toEqual({})
  })
})
