import { computed, ref } from 'vue'
import { toUserMessage } from '@/models/errorMessages'
import type { Home } from '@/models/home'
import type { Movement } from '@/models/movement'
import type { XpChanges, XpEntry, XpStatus } from '@/models/xp'
import { getHome } from '@/services/homeService'
import { showLevelUp } from '@/viewmodels/gamification/useLevelUpCelebration'
import { showXpNotices } from '@/viewmodels/useXpNotices'

/** Injectable dependencies of the home screen, for the tests to replace the real services. */
export interface HomeDependencies {
  getHome: () => Promise<Home>
  showXpNotices: (changes: XpEntry[]) => void
  showLevelUp: (answer: XpChanges) => void
}

/** Home screen (US-07): balance, total saved in pots, the last 5 movements and the level (US-24). */
export function useHomeViewModel(dependencies: HomeDependencies = defaultDependencies()) {
  const balance = ref(0)
  const totalSaved = ref(0)
  const lastMovements = ref<Movement[]>([])
  /** `null` only before the first load answers; the view guards the level row with `v-if`. */
  const xp = ref<XpStatus | null>(null)
  // Starts true so the screen never shows the 0 placeholder before the first answer.
  const isLoading = ref(true)
  const error = ref<string | null>(null)

  const hasMovements = computed(() => lastMovements.value.length > 0)

  async function load(): Promise<void> {
    isLoading.value = true
    error.value = null
    try {
      const home = await dependencies.getHome()
      balance.value = home.balance
      totalSaved.value = home.totalSaved
      lastMovements.value = home.lastMovements
      xp.value = home.xp
      // §20.8: Inici paints the pending notices and the celebration exactly like after an
      // action. Order matters: the celebration releases only once the notice queue is
      // empty (useLevelUpCelebration), so notices go first.
      dependencies.showXpNotices(home.pendingXp.changes)
      dependencies.showLevelUp(home.pendingXp)
    } catch (failure) {
      error.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  return { balance, totalSaved, lastMovements, xp, hasMovements, isLoading, error, load }
}

function defaultDependencies(): HomeDependencies {
  return { getHome, showXpNotices, showLevelUp }
}
