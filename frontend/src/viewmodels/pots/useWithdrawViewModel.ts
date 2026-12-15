import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { amountErrorMessage, messageForCode, toUserMessage } from '@/models/errorMessages'
import { eurosToCents, formatCents } from '@/models/money'
import type { Pot, Withdrawal } from '@/models/pot'
import type { XpChanges } from '@/models/xp'
import { getPots, withdraw } from '@/services/pots/potsService'
import { sessionGeneration } from '@/services/session'
import { showXpAnswer } from '@/viewmodels/useXpOutcome'

// Long enough to read the confirmation before going back to the pot.
const CONFIRMATION_MS = 1500

export interface WithdrawDependencies {
  getPots: () => Promise<Pot[]>
  withdraw: (potId: string, amountCents: number) => Promise<Withdrawal>
  goToPot: () => Promise<unknown>
  pause: (ms: number) => Promise<void>
  showXpAnswer: (answer: XpChanges, generation: number) => void
}

/** «Retirar de <nom>» screen (US-19): the amount in euros, its checks, and moving it back to the main account. */
export function useWithdrawViewModel(potId: string, dependencies: WithdrawDependencies = defaultDependencies(potId)) {
  const pot = ref<Pot | null>(null)
  /** Main account balance after the withdrawal, in cents: only the answer brings it (docs/api.md §11.2). */
  const balance = ref<number | null>(null)
  const isLoading = ref(true)
  const loadError = ref<string | null>(null)

  const amount = ref('')
  const isSubmitting = ref(false)
  const submitError = ref<string | null>(null)
  const confirmation = ref<string | null>(null)

  const title = computed(() => (pot.value === null ? 'Retirar' : `Retirar de ${pot.value.name}`))
  const cents = computed(() => eurosToCents(amount.value))

  const isShared = computed(() => pot.value?.shared ?? false)
  /**
   * The most that can come out, in cents. In a normal pot it is the balance; in a shared one
   * only what this person put in, never the money the others brought (US-32, docs/api.md §23.6).
   */
  const limit = computed(() =>
    pot.value === null ? 0 : isShared.value ? (pot.value.myContribution ?? 0) : pot.value.balance,
  )
  // The screen says the ceiling before anything is typed; a pot where nothing was put in has none.
  const withdrawHint = computed(() =>
    isShared.value && limit.value > 0 ? `Pots retirar fins a ${formatCents(limit.value)}` : null,
  )
  const hasContributedLine = computed(() =>
    isShared.value ? `Has aportat ${formatCents(pot.value?.myContribution ?? 0)}` : null,
  )

  // Taking exactly all of the limit is allowed (US-19). Shown under the field, which turns red;
  // a server answer goes under the button instead (REP-03, REP-08).
  const amountError = computed(() =>
    amountErrorMessage(
      amount.value,
      pot.value === null
        ? null
        : {
            limit: limit.value,
            overLimit: isShared.value ? 'WITHDRAWAL_OVER_CONTRIBUTION' : 'INSUFFICIENT_POT_BALANCE',
            // The screen text carries the amount, which is the limit itself (§23.6).
            details: isShared.value ? { contributed: limit.value } : undefined,
          },
    ),
  )

  const canSubmit = computed(
    () => pot.value !== null && cents.value !== null && amountError.value === null && !isSubmitting.value,
  )

  // A new amount makes the previous answer from the backend stale.
  watch(amount, () => {
    submitError.value = null
  })

  async function load(): Promise<void> {
    isLoading.value = true
    loadError.value = null
    try {
      // There is no GET /api/pots/{potId} (docs/api.md §9): the pot comes from the list.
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
    if (!canSubmit.value || pot.value === null || cents.value === null) return false
    isSubmitting.value = true
    submitError.value = null

    // Remembered before the request: if the session closes while it is in flight,
    // the XP that comes back belongs to the previous account (see useXpOutcome).
    const generation = sessionGeneration()
    let xpAnswer: XpChanges
    try {
      const result = await dependencies.withdraw(potId, cents.value)
      xpAnswer = result.xp
      // The answer has both new balances, so nothing has to be asked again (§11.2).
      balance.value = result.balance
      pot.value = result.pot
      confirmation.value = `Has retirat ${formatCents(result.movement.amount)} de ${result.pot.name}`
    } catch (failure) {
      // Nothing changed on the server, so the amount stays typed and the balances as they were.
      submitError.value = toUserMessage(failure)
      isSubmitting.value = false
      return false
    }

    // The button stays disabled while the confirmation is on screen.
    await dependencies.pause(CONFIRMATION_MS)
    isSubmitting.value = false
    await dependencies.goToPot()
    // After navigating, so the notice appears over the pot (US-23, criterion 3); the
    // notices-vs-celebration ordering lives in useXpOutcome (US-24, criterion 4).
    dependencies.showXpAnswer(xpAnswer, generation)
    return true
  }

  return {
    pot,
    balance,
    title,
    isLoading,
    loadError,
    amount,
    isShared,
    limit,
    withdrawHint,
    hasContributedLine,
    amountError,
    submitError,
    canSubmit,
    isSubmitting,
    confirmation,
    load,
    submit,
  }
}

function defaultDependencies(potId: string): WithdrawDependencies {
  const router = useRouter()
  return {
    getPots: () => getPots().then((page) => page.items),
    withdraw,
    // Replace: going back from the pot must not reopen a withdrawal that was already sent.
    goToPot: () => router.replace({ name: 'pot', params: { potId } }),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    showXpAnswer,
  }
}
