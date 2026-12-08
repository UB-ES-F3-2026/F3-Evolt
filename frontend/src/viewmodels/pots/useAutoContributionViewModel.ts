import { computed, ref, watch } from 'vue'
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
  /** Holds the confirmation on screen before going back; not to be confused with pausing a plan. */
  wait: (ms: number) => Promise<void>
}

/** How the form opens and where it reads and saves, so the screen never passes bare positions. */
export interface AutoContributionOptions {
  /** US-21 schedules a new plan; US-41 «Editar» prefills and saves the one the pot already has. */
  mode?: 'create' | 'edit'
  /** Test seam: the real screen uses the pots service and the router. */
  dependencies?: AutoContributionDependencies
}

/**
 * «Aportació automàtica» form (US-21): how much and how often to top the pot up by itself.
 * US-41 reuses it for «Editar» (`mode: 'edit'`): it prefills the form with the plan that
 * already exists and saves through the edit endpoint instead of scheduling a new one.
 * Scheduling / editing moves no money, so there is no balance to read or check (docs/api.md §19.3).
 */
export function useAutoContributionViewModel(
  potId: string,
  options: AutoContributionOptions = {},
) {
  const dependencies = options.dependencies ?? defaultDependencies(potId)
  // A ref, not a constant: the `?mode=edit` query is part of the address and can change
  // while the screen stays mounted, so the form must be able to switch jobs (US-41).
  const mode = ref<'create' | 'edit'>(options.mode ?? 'create')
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
  const isEditing = computed(() => mode.value === 'edit')
  // Same form, two jobs: US-21 schedules a new plan, US-41 saves an existing one.
  const submitLabel = computed(() => (isEditing.value ? 'Desar' : 'Programar'))
  // The button while the request flies, in the words of the job it is doing.
  const submittingLabel = computed(() => (isEditing.value ? 'Desant…' : 'Enviant…'))
  const buttonLabel = computed(() => (isSubmitting.value ? submittingLabel.value : submitLabel.value))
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
  // `flush: 'sync'` so the prefill of «Editar» can set frequency and day back-to-back: with the
  // default flush the reset would land after the prefill and eat the saved day (US-41, AC-4).
  watch(
    frequency,
    () => {
      day.value = null
    },
    { flush: 'sync' },
  )

  // A new amount makes the previous answer from the backend stale.
  watch(amount, () => {
    submitError.value = null
  })

  // Every job gets a number and only the current one may write: switching mode leaves the
  // requests of the previous job in flight, and a late answer must not land in the new form.
  let requestToken = 0

  async function load(): Promise<void> {
    const token = ++requestToken
    isLoading.value = true
    loadError.value = null
    try {
      const pots = await dependencies.getPots()
      // Another job took over while the pots were on their way: its own load paints the form.
      if (token !== requestToken) return
      pot.value = pots.find((candidate) => candidate.id === potId) ?? null
      if (pot.value === null) {
        loadError.value = messageForCode('POT_NOT_FOUND')
      } else if (isEditing.value) {
        await prefillPlan(token)
      }
    } catch (failure) {
      if (token === requestToken) loadError.value = toUserMessage(failure)
    } finally {
      if (token === requestToken) isLoading.value = false
    }
  }

  /**
   * US-41 «Editar» opens the form on the saved plan. A pot with no plan answers the
   * generic error of §19.9; the screen is not built for that case, so it does not prefill.
   * A plan that arrives after the form changed job is dropped: writing it then would leave the
   * old plan in a create form, and `submit()` would edit instead of scheduling (sec S1).
   */
  async function prefillPlan(token: number): Promise<void> {
    const plan = await dependencies.getAutoContribution(potId)
    if (token !== requestToken || !isEditing.value) return
    if (plan === null) {
      loadError.value = messageForCode('AUTO_CONTRIBUTION_NOT_FOUND')
      return
    }
    amount.value = typedCents(plan.amount)
    // Frequency and day travel together: the sync watcher above already ran when the frequency
    // changes, so the day written right after it is the plan's and never gets wiped.
    frequency.value = plan.frequency
    day.value = plan.day
  }

  /**
   * The form serves two jobs and `?mode=edit` can change without leaving the screen (US-41),
   * so switching job discards what was typed and opens the form again for the new one.
   */
  async function setMode(next: 'create' | 'edit'): Promise<void> {
    if (next === mode.value) return
    mode.value = next
    // The job changed: a prefill still on its way belongs to the previous one and is dropped.
    requestToken += 1
    amount.value = ''
    frequency.value = 'monthly'
    day.value = null
    submitError.value = null
    confirmation.value = null
    await load()
  }

  async function submit(): Promise<boolean> {
    if (!canSubmit.value || pot.value === null || cents.value === null || day.value === null) {
      return false
    }
    isSubmitting.value = true
    submitError.value = null
    // Schedule (§19.3) and edit (§19.5) take the same body, so it is built once.
    const request: ScheduleAutoContributionRequest = {
      amount: cents.value,
      frequency: frequency.value,
      day: day.value,
    }

    try {
      if (isEditing.value) {
        await dependencies.editAutoContribution(potId, request)
        confirmation.value = 'Aportació automàtica actualitzada.'
      } else {
        await dependencies.scheduleAutoContribution(potId, request)
        confirmation.value = 'Aportació automàtica programada.'
      }
    } catch (failure) {
      // Nothing was scheduled or saved, so the form keeps what was typed for another try.
      submitError.value = toUserMessage(failure)
      isSubmitting.value = false
      return false
    }

    // The button stays disabled while the confirmation is on screen.
    await dependencies.wait(CONFIRMATION_MS)
    isSubmitting.value = false
    await dependencies.goToPot()
    return true
  }

  return {
    pot,
    title,
    isEditing,
    submitLabel,
    submittingLabel,
    buttonLabel,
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
    setMode,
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
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }
}
