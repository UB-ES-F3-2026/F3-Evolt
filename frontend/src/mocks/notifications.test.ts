// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { setMockCurrentUser } from './mockUser'
import { mockNotificationPreferences, mockSaveNotificationPreferences } from './notifications'

beforeEach(() => {
  localStorage.clear()
  setMockCurrentUser('demo@evolt.test')
})

describe('notifications mock (docs/api.md §22.6)', () => {
  it('US-38, criterion 4: a user who never saved has all four on', () => {
    expect(mockNotificationPreferences()).toEqual({ payments: true, requests: true, savings: true, budgets: true })
  })

  it('US-38, criterion 5: saving one key changes only that one and answers the four', () => {
    expect(mockSaveNotificationPreferences({ requests: false })).toEqual({
      payments: true,
      requests: false,
      savings: true,
      budgets: true,
    })
  })

  it('US-38, criterion 7: the preferences survive logging out and in', () => {
    mockSaveNotificationPreferences({ requests: false })
    setMockCurrentUser(null)
    setMockCurrentUser('demo@evolt.test')

    expect(mockNotificationPreferences().requests).toBe(false)
  })

  it('each user has their own preferences', () => {
    mockSaveNotificationPreferences({ payments: false })
    setMockCurrentUser('buit@evolt.test')

    expect(mockNotificationPreferences().payments).toBe(true)
  })

  it('US-38: an empty body, an unknown key (also security) or a non-boolean is a VALIDATION_ERROR', () => {
    expect(() => mockSaveNotificationPreferences({})).toThrow()
    expect(() => mockSaveNotificationPreferences({ security: false } as never)).toThrow()
    expect(() => mockSaveNotificationPreferences({ payments: 'no' } as never)).toThrow()
    expect(mockNotificationPreferences().payments).toBe(true)
  })
})
