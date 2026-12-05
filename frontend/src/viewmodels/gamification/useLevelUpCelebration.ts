import { ref, watch } from 'vue'
import type { XpChanges } from '@/models/xp'
import { useXpNotices } from '@/viewmodels/useXpNotices'

/** What the celebration screen shows (US-24, criterion 4): the level reached and the total XP. */
export interface LevelUpCelebration {
  level: number
  total: number
}

// Module-level, like the notices: an action queues the notices and the celebration, and
// the celebration must outlive the screen that asked for it.
const celebration = ref<LevelUpCelebration | null>(null)
let pending: LevelUpCelebration | null = null

/**
 * Queues the celebration of an answer whose `levelUp` is true. It is shown once the
 * «+X XP» notices have left the screen (US-24, criterion 4); an answer without a
 * level up queues nothing.
 */
export function showLevelUp(answer: XpChanges): void {
  if (!answer.levelUp) return
  pending = { level: answer.level, total: answer.total }
  // Defensive: with no notice on screen there is nothing to wait for.
  if (useXpNotices().current.value === null) release()
}

/** The celebration to render and the way to close it with «Continuar». */
export function useLevelUpCelebration() {
  const { current } = useXpNotices()
  // The celebration replaces the last notice: it goes out once the queue is empty.
  // Sync, so a queue filled and emptied in the same tick is seen as two changes
  // instead of one no-op, and the celebration is never lost.
  watch(
    current,
    () => {
      if (current.value === null) release()
    },
    { flush: 'sync' },
  )
  return { celebration, dismiss }
}

/** Test-only: forgets the queued and the visible celebration between tests. */
export function resetLevelUpCelebrationForTests(): void {
  pending = null
  celebration.value = null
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
