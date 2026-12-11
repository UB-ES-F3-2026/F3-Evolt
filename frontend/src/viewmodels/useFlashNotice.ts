import { ref } from 'vue'

/** How long a notice at the bottom of the screen stays (US-12 and US-36). */
export const FLASH_NOTICE_MS = 2000

/** Calls `done` after `ms`, so the tests do not wait 2 s. */
export type Later = (done: () => void, ms: number) => void

const browserLater: Later = (done, ms) => {
  setTimeout(done, ms)
}

/**
 * Reads the notice the previous screen left in the router `state` (`router.push({ name, state: { notice } })`)
 * and removes it, so reloading or coming back does not show it again.
 */
export function takeNavigationNotice(): string | null {
  const state = window.history.state as Record<string, unknown> | null
  const notice = state?.notice
  if (typeof notice !== 'string') return null
  const { notice: _taken, ...rest } = state as Record<string, unknown>
  window.history.replaceState(rest, '')
  return notice
}

/** A notice at the bottom for 2 s, either shown by the screen itself or brought by the navigation. */
export function useFlashNotice(later: Later = browserLater, takeNotice: () => string | null = takeNavigationNotice) {
  const notice = ref<string | null>(null)
  // A newer notice must not be cleared by the timer of an older one.
  let noticeNumber = 0

  function show(text: string): void {
    const number = ++noticeNumber
    notice.value = text
    later(() => {
      if (number === noticeNumber) notice.value = null
    }, FLASH_NOTICE_MS)
  }

  /** Call once when the screen opens. */
  function showNavigationNotice(): void {
    const text = takeNotice()
    if (text !== null) show(text)
  }

  return { notice, show, showNavigationNotice }
}
