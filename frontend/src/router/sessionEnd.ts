import type { SessionEndReason } from '@/services/session'

/** What «Inicia sessió» needs to say why the person is back (US-03, US-37). */
export function loginQueryFor(reason: SessionEndReason): Record<string, string> {
  if (reason === 'inactivity') return { expired: '1' }
  if (reason === 'too-many-password-attempts') return { closed: 'password-attempts' }
  return {}
}
