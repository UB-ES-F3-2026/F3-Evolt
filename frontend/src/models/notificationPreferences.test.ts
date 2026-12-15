import { describe, expect, it } from 'vitest'
import {
  NOTIFICATION_TYPES,
  allNotificationsOn,
  fromApiNotificationPreferences,
} from './notificationPreferences'

describe('notificationPreferences model', () => {
  it('US-38, criterion 2: the four switches go in the order of the mockup', () => {
    expect(NOTIFICATION_TYPES.map((type) => type.label)).toEqual(['Pagaments', 'Sol·licituds', 'Estalvi', 'Pressupostos'])
    expect(NOTIFICATION_TYPES.map((type) => type.key)).toEqual(['payments', 'requests', 'savings', 'budgets'])
  })

  it('US-38, criterion 4: a new user has everything on', () => {
    expect(allNotificationsOn()).toEqual({ payments: true, requests: true, savings: true, budgets: true })
  })

  it('reads the four keys of the answer', () => {
    const json = { payments: true, requests: false, savings: true, budgets: false }
    expect(fromApiNotificationPreferences(json)).toEqual(json)
  })

  it('reads defensively: a missing or non-boolean key counts as on', () => {
    expect(fromApiNotificationPreferences({ requests: false })).toEqual({
      payments: true,
      requests: false,
      savings: true,
      budgets: true,
    })
    expect(fromApiNotificationPreferences(null)).toEqual(allNotificationsOn())
    expect(fromApiNotificationPreferences({ payments: 'no' } as never)).toEqual(allNotificationsOn())
  })
})
