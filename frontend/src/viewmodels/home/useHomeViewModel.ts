import { computed, ref } from 'vue'
import { toUserMessage } from '@/models/errorMessages'
import type { Home } from '@/models/home'
import type { Movement } from '@/models/movement'
import type { XpChanges, XpStatus } from '@/models/xp'
import { getHome } from '@/services/homeService'
import { sessionGeneration } from '@/services/session'
import { showXpAnswer } from '@/viewmodels/useXpOutcome'

/** Injectable dependencies of the home screen, for the tests to replace the real services. */
export interface HomeDependencies {
  getHome: () => Promise<Home>
  showXpAnswer: (answer: XpChanges, generation: number) => void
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
    // Remembered before the request: if the session closes while it is in flight,
    // the pending XP that comes back belongs to the previous account (see useXpOutcome).
    const generation = sessionGeneration()
    try {
      const home = await dependencies.getHome()
      balance.value = home.balance
      totalSaved.value = home.totalSaved
      lastMovements.value = home.lastMovements
      xp.value = home.xp
      // §20.8: Inici paints the pending notices and the celebration exactly like after an
      // action; the ORDER between them is owned by useXpOutcome.
      dependencies.showXpAnswer(home.pendingXp, generation)
    } catch (failure) {
      error.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  return { balance, totalSaved, lastMovements, xp, hasMovements, isLoading, error, load }
}

function defaultDependencies(): HomeDependencies {
  return { getHome, showXpAnswer }
}
