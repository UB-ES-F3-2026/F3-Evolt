/** /api/profile/notifications — the notification switches (US-38). One function per endpoint. */

import { apiGet, apiPost } from '@/services/apiClient'
import { useMocks } from '@/mocks'
import { mockNotificationPreferences, mockSaveNotificationPreferences } from '@/mocks/notifications'
import {
  fromApiNotificationPreferences,
  type NotificationKey,
  type NotificationPreferences,
  type NotificationPreferencesJson,
  type NotificationPreferencesPatch,
} from '@/models/notificationPreferences'

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const json = useMocks()
    ? mockNotificationPreferences()
    : await apiGet<NotificationPreferencesJson>('/api/profile/notifications')
  return fromApiNotificationPreferences(json)
}

/** Each tap saves on its own (criterion 5): the body has one key, the answer has the four. */
export async function saveNotificationPreference(key: NotificationKey, value: boolean): Promise<NotificationPreferences> {
  const body: NotificationPreferencesPatch = { [key]: value }
  const json = useMocks()
    ? mockSaveNotificationPreferences(body)
    : await apiPost<NotificationPreferencesJson>('/api/profile/notifications', body)
  return fromApiNotificationPreferences(json)
}
