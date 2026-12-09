import type { XpChanges } from '@/models/xp'
import { sessionGeneration } from '@/services/session'
import { showLevelUp } from '@/viewmodels/gamification/useLevelUpCelebration'
import { showXpNotices } from '@/viewmodels/useXpNotices'

/**
 * The only place that knows the order between the notices and the celebration:
 * `showLevelUp` releases the celebration only once the notice queue is empty, so
 * queuing it first would make the celebration appear while the «+X XP» notices
 * are still on screen (US-23 criterion 3, US-24 criterion 4). Every ViewModel
 * that answers an XP action calls this, so the ordering is not duplicated.
 *
 * It is also the only place that decides whether an answer may still be published:
 * `generation` is the session generation the ViewModel read before its request, and
 * a session that closed in the meantime (logout, 401, inactivity) means the answer
 * belongs to the previous account — queuing it would show their XP and celebration
 * over the login screen.
 */
export function showXpAnswer(answer: XpChanges, generation: number): void {
  if (generation !== sessionGeneration()) return
  showXpNotices(answer.changes)
  showLevelUp(answer)
}
