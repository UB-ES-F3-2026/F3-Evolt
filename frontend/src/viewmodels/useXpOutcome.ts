import type { XpChanges } from '@/models/xp'
import { showLevelUp } from '@/viewmodels/gamification/useLevelUpCelebration'
import { showXpNotices } from '@/viewmodels/useXpNotices'

/**
 * The only place that knows the order between the notices and the celebration:
 * `showLevelUp` releases the celebration only once the notice queue is empty, so
 * queuing it first would make the celebration appear while the «+X XP» notices
 * are still on screen (US-23 criterion 3, US-24 criterion 4). Every ViewModel
 * that answers an XP action calls this, so the ordering is not duplicated.
 */
export function showXpAnswer(answer: XpChanges): void {
  showXpNotices(answer.changes)
  showLevelUp(answer)
}
