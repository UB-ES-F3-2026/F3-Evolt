import { ref } from 'vue'
import { toUserMessage } from '@/models/errorMessages'
import {
  PREFERENCES_ERROR_MESSAGE,
  PREFERENCES_SAVED_MESSAGE,
  type NotificationKey,
  type NotificationPreferences,
} from '@/models/notificationPreferences'
import {
  getNotificationPreferences,
  saveNotificationPreference,
} from '@/services/profile/notificationPreferencesService'
import { useFlashNotice, type Later } from '@/viewmodels/useFlashNotice'

export interface NotificationsDependencies {
  getNotificationPreferences: () => Promise<NotificationPreferences>
  saveNotificationPreference: (key: NotificationKey, value: boolean) => Promise<NotificationPreferences>
}

const defaultDependencies: NotificationsDependencies = { getNotificationPreferences, saveNotificationPreference }

/** «Notificacions» screen (US-38): one switch per type, each tap saves on its own. */
export function useNotificationsViewModel(dependencies: NotificationsDependencies = defaultDependencies, later?: Later) {
  const preferences = ref<NotificationPreferences | null>(null)
  const isLoading = ref(true)
  const loadError = ref<string | null>(null)
  /** «Preferències desades.» for 2 s (criterion 5). */
  const { notice, show } = useFlashNotice(later)
  /** The save error, as red text under the cards like the mockup US-38-error (criterion 8). */
  const saveError = ref<string | null>(null)
  /** Switches with a save under way: they are disabled so a second tap cannot overlap the first. */
  const pending = ref<NotificationKey[]>([])

  async function load(): Promise<void> {
    isLoading.value = true
    loadError.value = null
    try {
      preferences.value = await dependencies.getNotificationPreferences()
    } catch (failure) {
      loadError.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  function isPending(key: NotificationKey): boolean {
    return pending.value.includes(key)
  }

  /** Optimistic: the switch flips at once; if the save fails it goes back where it was. */
  async function toggle(key: NotificationKey): Promise<void> {
    const current = preferences.value
    if (current === null || isPending(key)) return
    const previous = current[key]
    saveError.value = null
    pending.value = [...pending.value, key]
    preferences.value = { ...current, [key]: !previous }
    try {
      preferences.value = await dependencies.saveNotificationPreference(key, !previous)
      show(PREFERENCES_SAVED_MESSAGE)
    } catch {
      // Any error looks the same to the person (docs/api.md §22.6). Only this key goes back,
      // in case another switch was saved meanwhile.
      preferences.value = { ...(preferences.value ?? current), [key]: previous }
      saveError.value = PREFERENCES_ERROR_MESSAGE
    } finally {
      pending.value = pending.value.filter((one) => one !== key)
    }
  }

  return { preferences, isLoading, loadError, notice, saveError, load, toggle, isPending }
}
