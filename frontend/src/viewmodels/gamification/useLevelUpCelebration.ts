import { ref, watch } from 'vue'
import type { XpChanges } from '@/models/xp'
import { useXpNotices } from '@/viewmodels/useXpNotices'
import { onSessionClosed } from '@/services/session'

/** What the celebration screen shows (US-24, criterion 4): the level reached and the total XP. */
export interface LevelUpCelebrationState {
  level: number
  total: number
}

// Module-level, like the notices: an action queues the notices and the celebration, and
// the celebration must outlive the screen that asked for it.
const celebration = ref<LevelUpCelebrationState | null>(null)
let pending: LevelUpCelebrationState | null = null

const { current } = useXpNotices()
// Registered once at module scope, not once per composable call: every screen that asks
// for the celebration must not stack its own watcher. The celebration replaces the last
// notice, so it is released once the queue is empty. Sync flush so a queue filled and
// emptied in the same tick is seen as two changes, never lost.
watch(current, () => {
  if (current.value === null) release()
}, { flush: 'sync' })

// A closed session belongs to someone else: logout must not leak this account's
// celebration into the next one.
onSessionClosed(resetLevelUpCelebration)

/**
 * Queues the celebration of an answer whose `levelUp` is true. It is shown once the
 * «+X XP» notices have left the screen (US-24, criterion 4); an answer without a
 * level up queues nothing.
 */
export function showLevelUp(answer: XpChanges): void {
  if (!answer.levelUp) return
  pending = { level: answer.level, total: answer.total }
  // Defensive: with no notice on screen there is nothing to wait for.
  if (current.value === null) release()
}

/** Exposes the celebration to render and the way to close it with «Continuar». */
export function useLevelUpCelebration() {
  return { celebration, dismiss }
}

/**
 * Forgets the queued and the visible celebration: a closed session belongs to someone
 * else, and logout must not leak it into the next account. Tests reuse it between runs.
 */
export function resetLevelUpCelebration(): void {
  pending = null
  celebration.value = null
}

/** Test-only alias of `resetLevelUpCelebration`. */
export function resetLevelUpCelebrationForTests(): void {
  resetLevelUpCelebration()
}

/** Closes the celebration with «Continuar», back to the screen where it was. */
function dismiss(): void {
  celebration.value = null
}

function release(): void {
  if (pending === null) return
  celebration.value = pending
  pending = null
}
