import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import { eurosToCents, typedCents } from '@/models/money'
import {
  potAmountError,
  type AutoContribution,
  type AutoContributionFrequency,
  type Pot,
  type ScheduleAutoContributionRequest,
} from '@/models/pot'
import {
  editAutoContribution,
  getAutoContribution,
  getPots,
  scheduleAutoContribution,
} from '@/services/pots/potsService'

// Long enough to read the confirmation before going back to the pot.
const CONFIRMATION_MS = 1500

export interface AutoContributionDependencies {
  getPots: () => Promise<Pot[]>
  scheduleAutoContribution: (
    potId: string,
    request: ScheduleAutoContributionRequest,
  ) => Promise<AutoContribution>
  // US-41 «Editar»: read the saved plan to prefill the form and save the changes.
  getAutoContribution: (potId: string) => Promise<AutoContribution | null>
  editAutoContribution: (
    potId: string,
    request: ScheduleAutoContributionRequest,
  ) => Promise<AutoContribution>
  goToPot: () => Promise<unknown>
  pause: (ms: number) => Promise<void>
}

/**
 * «Aportació automàtica» form (US-21): how much and how often to top the pot up by itself.
 * US-41 reuses it for «Editar» (`mode: 'edit'`): it prefills the form with the plan that
 * already exists and saves through the edit endpoint instead of scheduling a new one.
 * Scheduling / editing moves no money, so there is no balance to read or check (docs/api.md §19.3).
 */
export function useAutoContributionViewModel(
  potId: string,
  dependencies: AutoContributionDependencies = defaultDependencies(potId),
  mode: 'create' | 'edit' = 'create',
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
  const isEditing = mode === 'edit'
  // Same form, two jobs: US-21 schedules a new plan, US-41 saves an existing one.
  const submitLabel = computed(() => (isEditing ? 'Desar' : 'Programar'))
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
      if (pot.value === null) {
        loadError.value = messageForCode('POT_NOT_FOUND')
      } else if (isEditing) {
        await prefillPlan()
      }
    } catch (failure) {
      loadError.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  /**
   * US-41 «Editar» opens the form on the saved plan. A pot with no plan answers the
   * generic error of §19.9; the screen is not built for that case, so it does not prefill.
   */
  async function prefillPlan(): Promise<void> {
    const plan = await dependencies.getAutoContribution(potId)
    if (plan === null) {
      loadError.value = messageForCode('AUTO_CONTRIBUTION_NOT_FOUND')
      return
    }
    amount.value = typedCents(plan.amount)
    frequency.value = plan.frequency
    // The frequency reset must not eat the day we just prefilled: set it after the watcher flushes.
    await nextTick()
    day.value = plan.day
  }

  async function submit(): Promise<boolean> {
    if (!canSubmit.value || pot.value === null || cents.value === null || day.value === null) {
      return false
    }
    isSubmitting.value = true
    submitError.value = null

    try {
      if (isEditing) {
        await dependencies.editAutoContribution(potId, {
          amount: cents.value,
          frequency: frequency.value,
          day: day.value,
        })
        confirmation.value = 'Aportació automàtica actualitzada.'
      } else {
        await dependencies.scheduleAutoContribution(potId, {
          amount: cents.value,
          frequency: frequency.value,
          day: day.value,
        })
        confirmation.value = 'Aportació automàtica programada.'
      }
    } catch (failure) {
      // Nothing was scheduled or saved, so the form keeps what was typed for another try.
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
    isEditing,
    submitLabel,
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
    getPots,
    scheduleAutoContribution,
    getAutoContribution,
    editAutoContribution,
    // Replace: going back from the pot must not reopen a form that was already sent.
    goToPot: () => router.replace({ name: 'pot', params: { potId } }),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }
}
