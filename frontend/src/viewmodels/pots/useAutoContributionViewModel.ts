import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import { eurosToCents } from '@/models/money'
import {
  potAmountError,
  type AutoContribution,
  type AutoContributionFrequency,
  type Pot,
  type ScheduleAutoContributionRequest,
} from '@/models/pot'
import { getPots, scheduleAutoContribution } from '@/services/pots/potsService'

// Long enough to read the confirmation before going back to the pot.
const CONFIRMATION_MS = 1500

export interface AutoContributionDependencies {
  getPots: () => Promise<Pot[]>
  scheduleAutoContribution: (
    potId: string,
    request: ScheduleAutoContributionRequest,
  ) => Promise<AutoContribution>
  goToPot: () => Promise<unknown>
  pause: (ms: number) => Promise<void>
}

/**
 * «Aportació automàtica» form (US-21): how much and how often to top the pot up by itself.
 * Scheduling moves no money, so there is no balance to read or check (docs/api.md §19.3).
 */
export function useAutoContributionViewModel(
  potId: string,
  dependencies: AutoContributionDependencies = defaultDependencies(potId),
) {
  const pot = ref<Pot | null>(null)
  const isLoading = ref(true)
  const loadError = ref<string | null>(null)

  const amount = ref('')
  // «Cada mes» is the one the mockup shows selected, and the gate does not depend on it.
  const frequency = ref<AutoContributionFrequency>('monthly')
  // No day until one is chosen: the button waits for it (US-21, criterion 2).
  const day = ref<number | null>(null)
  const isSubmitting = ref(false)
  const submitError = ref<string | null>(null)
  const confirmation = ref<string | null>(null)

  // The header is fixed; the pot name belongs to the back link.
  const title = computed(() => 'Aportació automàtica')
  const cents = computed(() => eurosToCents(amount.value))

  // `limit: null`: scheduling checks no balance and has no maximum (docs/api.md §19.3).
  const amountError = computed(() => potAmountError(amount.value, null, 'INVALID_AMOUNT'))

  // Unlike useContributeViewModel, the gate stays on amount + day only (AC2): the view
  // only renders the form when the pot has loaded, and submit() re-guards it.
  const canSubmit = computed(
    () =>
      cents.value !== null &&
      amountError.value === null &&
      day.value !== null &&
      !isSubmitting.value,
  )

  // A monthly day 15 would become a meaningless weekly day, so the chosen day is dropped.
  watch(frequency, () => {
    day.value = null
  })

  // A new amount makes the previous answer from the backend stale.
  watch(amount, () => {
    submitError.value = null
  })

  async function load(): Promise<void> {
    isLoading.value = true
    loadError.value = null
    try {
      const pots = await dependencies.getPots()
      pot.value = pots.find((candidate) => candidate.id === potId) ?? null
      if (pot.value === null) loadError.value = messageForCode('POT_NOT_FOUND')
    } catch (failure) {
      loadError.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  async function submit(): Promise<boolean> {
    if (!canSubmit.value || pot.value === null || cents.value === null || day.value === null) {
      return false
    }
    isSubmitting.value = true
    submitError.value = null

    try {
      await dependencies.scheduleAutoContribution(potId, {
        amount: cents.value,
        frequency: frequency.value,
        day: day.value,
      })
      confirmation.value = 'Aportació automàtica programada.'
    } catch (failure) {
      // Nothing was scheduled, so the form keeps what was typed for another try.
      submitError.value = toUserMessage(failure)
      isSubmitting.value = false
      return false
    }

    // The button stays disabled while the confirmation is on screen.
    await dependencies.pause(CONFIRMATION_MS)
    isSubmitting.value = false
    await dependencies.goToPot()
    return true
  }

  return {
    pot,
    title,
    isLoading,
    loadError,
    amount,
    amountError,
    frequency,
    day,
    isSubmitting,
    submitError,
    confirmation,
    canSubmit,
    load,
    submit,
  }
}

function defaultDependencies(potId: string): AutoContributionDependencies {
  const router = useRouter()
  return {
    getPots: () => getPots().then((page) => page.items),
    scheduleAutoContribution,
    // Replace: going back from the pot must not reopen a form that was already sent.
    goToPot: () => router.replace({ name: 'pot', params: { potId } }),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }
}
