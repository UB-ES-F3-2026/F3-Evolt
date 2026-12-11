/**
 * Notification preferences: API JSON (docs/api.md §22.6) → app object.
 *
 * Contract invariants worth remembering:
 * - The four keys are always present. «Seguretat» is not one of them: it is always on and has no switch.
 * - The answer is read defensively: a key that is missing or not a boolean counts as on (US-38, criterion 4).
 */

export type NotificationKey = 'payments' | 'requests' | 'savings' | 'budgets'

export interface NotificationPreferences {
  payments: boolean
  requests: boolean
  savings: boolean
  budgets: boolean
}

export type NotificationPreferencesJson = NotificationPreferences

/** The body of a save: the keys that change (the screen sends one per tap, criterion 5). */
export type NotificationPreferencesPatch = Partial<NotificationPreferences>

export interface NotificationType {
  key: NotificationKey
  label: string
  description: string
}

/** The switches, in the order of the mockup US-38-notificacions. */
export const NOTIFICATION_TYPES: NotificationType[] = [
  { key: 'payments', label: 'Pagaments', description: "Enviaments fets i rebuts, i transferències d'altres bancs" },
  { key: 'requests', label: 'Sol·licituds', description: 'Et demanen diners o et rebutgen una sol·licitud' },
  { key: 'savings', label: 'Estalvi', description: 'Aportacions automàtiques i invitacions a guardioles' },
  { key: 'budgets', label: 'Pressupostos', description: 'Avisos del 80 % i del 100 %' },
]

/** The row without a switch (criterion 3). */
export const SECURITY_NOTIFICATION = {
  label: 'Seguretat',
  description: 'Codis, compte bloquejat i contrasenya',
  status: 'Sempre activa',
}

export const PREFERENCES_SAVED_MESSAGE = 'Preferències desades.'
/** Shown for any save error (docs/api.md §22.6, criterion 8). */
export const PREFERENCES_ERROR_MESSAGE = "No s'han pogut desar les preferències. Torna-ho a provar."

export function allNotificationsOn(): NotificationPreferences {
  return { payments: true, requests: true, savings: true, budgets: true }
}

export function fromApiNotificationPreferences(json: Partial<NotificationPreferencesJson> | null | undefined): NotificationPreferences {
  const read = (value: unknown): boolean => (typeof value === 'boolean' ? value : true)
  return {
    payments: read(json?.payments),
    requests: read(json?.requests),
    savings: read(json?.savings),
    budgets: read(json?.budgets),
  }
}
