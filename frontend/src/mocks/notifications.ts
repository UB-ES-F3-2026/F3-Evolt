/**
 * Mock of /api/profile/notifications (docs/api.md §22.6): the preferences belong to the user,
 * so they are kept per mock user and survive logging out and in again (criterion 7).
 * They live in localStorage, which is not cleared when the session closes. The outbox
 * filtering of §22.7 is not played here: the mocks have no inbox to filter.
 */

import {
  allNotificationsOn,
  type NotificationKey,
  type NotificationPreferencesJson,
  type NotificationPreferencesPatch,
} from '@/models/notificationPreferences'
import { mockError } from './index'
import { mockCurrentUser } from './mockUser'

const STORAGE_KEY = 'evolt.mock.notifications'
const KEYS: NotificationKey[] = ['payments', 'requests', 'savings', 'budgets']

// Unit tests in Node have no localStorage: the memory copy is then the only one.
let memory: Record<string, NotificationPreferencesJson> = {}

function loadAll(): Record<string, NotificationPreferencesJson> {
  if (typeof localStorage === 'undefined') return memory
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, NotificationPreferencesJson>
  } catch {
    return {}
  }
}

function saveAll(all: Record<string, NotificationPreferencesJson>): void {
  memory = all
  if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
}

/** GET /api/profile/notifications: all on for a user who never saved anything (criterion 4). */
export function mockNotificationPreferences(): NotificationPreferencesJson {
  return { ...allNotificationsOn(), ...loadAll()[mockCurrentUser() ?? ''] }
}

/** POST /api/profile/notifications: one or more of the four keys, each a boolean (§22.6). */
export function mockSaveNotificationPreferences(patch: NotificationPreferencesPatch): NotificationPreferencesJson {
  const entries = Object.entries(patch ?? {})
  const valid =
    entries.length > 0 && entries.every(([key, value]) => KEYS.includes(key as NotificationKey) && typeof value === 'boolean')
  if (!valid) throw mockError('VALIDATION_ERROR', 'Preferències no vàlides.')

  const saved = { ...mockNotificationPreferences(), ...patch }
  saveAll({ ...loadAll(), [mockCurrentUser() ?? '']: saved })
  return saved
}
