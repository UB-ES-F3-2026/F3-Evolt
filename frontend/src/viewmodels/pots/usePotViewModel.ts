import { computed, ref } from 'vue'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import type { Movement } from '@/models/movement'
import { potMovementAsMovement, type AutoContribution, type Pot } from '@/models/pot'
import { getAutoContribution, getPotMovements, getPots } from '@/services/pots/potsService'

/**
 * One pot's screen (US-18, US-19, US-21): its balance, its history, its automatic
 * contribution and the ways to «Aportar» and «Retirar».
 */
export function usePotViewModel(potId: string) {
  const pot = ref<Pot | null>(null)
  const history = ref<Movement[]>([])
  // Null while the pot has no plan scheduled; the card then invites to program one.
  const autoContribution = ref<AutoContribution | null>(null)
  // Starts true so the screen never shows an empty pot before the first answer.
  const isLoading = ref(true)
  const error = ref<string | null>(null)

  const title = computed(() => pot.value?.name ?? 'Guardiola')
  const hasHistory = computed(() => history.value.length > 0)
  // An empty pot has nothing to take out, so «Retirar» is disabled (US-19).
  const canWithdraw = computed(() => (pot.value?.balance ?? 0) > 0)

  async function load(): Promise<void> {
    isLoading.value = true
    error.value = null
    try {
      // There is no GET /api/pots/{potId} (docs/api.md §9): the pot comes from the list.
      const [pots, entries, auto] = await Promise.all([
        getPots(),
        getPotMovements(potId),
        getAutoContribution(potId),
      ])
      pot.value = pots.find((candidate) => candidate.id === potId) ?? null
      history.value = entries.map(potMovementAsMovement)
      autoContribution.value = auto
      if (pot.value === null) error.value = messageForCode('POT_NOT_FOUND')
    } catch (failure) {
      error.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  return { pot, history, autoContribution, title, hasHistory, canWithdraw, isLoading, error, load }
}
