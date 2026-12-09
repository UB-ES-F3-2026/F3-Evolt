import { computed, ref } from 'vue'
import { xpNoticeText, type XpEntry } from '@/models/xp'
import { onSessionClosed } from '@/services/session'

/** How long each «+X XP» notice stays on screen (US-23). */
export const XP_NOTICE_MS = 3000

export interface XpNotice {
  text: string
  isLoss: boolean
}

// Module-level, so the notices of an action survive the navigation that follows it:
// the screen that asked for them is already gone when they show.
const queue = ref<XpEntry[]>([])
let timer: ReturnType<typeof setTimeout> | null = null

const current = computed<XpNotice | null>(() => {
  const entry = queue.value[0]
  return entry === undefined ? null : { text: xpNoticeText(entry), isLoss: entry.type === 'loss' }
})

/** Queues the notices of an action's `xp.changes`, in the order they happened (US-23, criterion 4). */
export function showXpNotices(changes: XpEntry[]): void {
  if (changes.length === 0) return
  queue.value.push(...changes)
  startTimer()
}

/** The notice on screen and the way to close it before its time, to render in `XpNotice.vue`. */
export function useXpNotices() {
  return { current, dismiss }
}

/**
 * Forgets the queue and the pending timer. The single owner of clearing this
 * module's state: a closed session (logout, US-03) must not leak the previous
 * account's notices into the next one, and tests reuse the same reset.
 */
export function resetXpNotices(): void {
  stopTimer()
  queue.value = []
}

/** Test-only alias of `resetXpNotices`. */
export function resetXpNoticesForTests(): void {
  resetXpNotices()
}

// A closed session belongs to someone else: no queued notice of the previous
// account may survive it (US-03/logout).
onSessionClosed(resetXpNotices)

function dismiss(): void {
  stopTimer()
  queue.value.shift()
  startTimer()
}

function startTimer(): void {
  if (timer !== null || queue.value.length === 0) return
  timer = setTimeout(dismiss, XP_NOTICE_MS)
}

function stopTimer(): void {
  if (timer === null) return
  clearTimeout(timer)
  timer = null
}
