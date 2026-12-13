import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import { formatCents } from '@/models/money'
import type { Movement } from '@/models/movement'
import { potMovementAsMovement, type AutoContribution, type Pot, type PotLeave, type PotMember } from '@/models/pot'
import {
  deleteAutoContribution,
  getAutoContribution,
  getPotMovements,
  getPots,
  leavePot,
  pauseAutoContribution,
  resumeAutoContribution,
} from '@/services/pots/potsService'
import { sessionGeneration } from '@/services/session'
import { showXpAnswer } from '@/viewmodels/useXpOutcome'

/**
 * One pot's screen (US-18, US-19, US-21, US-32, US-41): its balance, its history, the
 * contribution of each member or its automatic contribution, and the ways to «Aportar»,
 * «Retirar» and «Abandonar», plus pausing, resuming and deleting the plan.
 */
export function usePotViewModel(potId: string) {
  const router = useRouter()
  const pot = ref<Pot | null>(null)
  const history = ref<Movement[]>([])
  // Null while the pot has no plan scheduled; the card then invites to program one.
  const autoContribution = ref<AutoContribution | null>(null)
  // Starts true so the screen never shows an empty pot before the first answer.
  const isLoading = ref(true)
  const error = ref<string | null>(null)
  // US-41: the plan's actions run apart from `load`, so a failure never wipes the screen.
  const isActionPending = ref(false)
  const actionError = ref<string | null>(null)
  const isDeleteDialogOpen = ref(false)
  const deleteError = ref<string | null>(null)
  const isDeleting = ref(false)

  const isLeaveDialogOpen = ref(false)
  const isLeaving = ref(false)
  const leaveError = ref<string | null>(null)

  const title = computed(() => pot.value?.name ?? 'Guardiola')
  const hasHistory = computed(() => history.value.length > 0)
  const isShared = computed(() => pot.value?.shared ?? false)
  // The rows of «Aportacions», already in contract order: creator, accepted members, invited (docs/api.md §23.2).
  const members = computed<PotMember[]>(() => pot.value?.members ?? [])
  // A shared pot adds up everybody's money, so it says so instead of «Saldo de la guardiola» (mockup US-32-detall).
  const summaryLabel = computed(() =>
    isShared.value ? 'Total de la guardiola · Compartida' : 'Saldo de la guardiola',
  )
  // The most that can come out: in a shared pot, only what this person has put in (criterion 6).
  const withdrawLimit = computed(() => {
    if (pot.value === null) return 0
    return pot.value.shared ? (pot.value.myContribution ?? 0) : pot.value.balance
  })
  // An empty pot has nothing to take out, so «Retirar» is disabled (US-19).
  const canWithdraw = computed(() => withdrawLimit.value > 0)
  // Criterion 8: whoever created the pot never sees «Abandonar la guardiola». A normal pot
  // cannot be left either, and there `isCreator` is always true.
  const canLeave = computed(() => isShared.value && pot.value?.isCreator === false)
  // Criterion 7, in the words of the mockup, with the amount formatted as everywhere else.
  const leaveMessage = computed(
    () =>
      `Sortiràs de «${pot.value?.name ?? ''}» i els ${formatCents(pot.value?.myContribution ?? 0)} que hi has aportat tornaran al teu saldo principal.`,
  )

  async function load(): Promise<void> {
    isLoading.value = true
    error.value = null
    try {
      // There is no GET /api/pots/{potId} (docs/api.md §9): the pot comes from the list.
      const [page, entries, auto] = await Promise.all([
        getPots(),
        getPotMovements(potId),
        getAutoContribution(potId),
      ])
      pot.value = page.items.find((candidate) => candidate.id === potId) ?? null
      history.value = entries.map(potMovementAsMovement)
      autoContribution.value = auto
      if (pot.value === null) error.value = messageForCode('POT_NOT_FOUND')
    } catch (failure) {
      error.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  /**
   * «Pausar» / «Reprendre» (US-41): the server owns the plan's status and its next date,
   * so the screen paints the answer instead of working them out.
   */
  async function toggleAutoContribution(): Promise<void> {
    // The guard is the whole double-tap protection: a second tap never sends.
    if (isActionPending.value || autoContribution.value === null) return
    isActionPending.value = true
    actionError.value = null
    const isPaused = autoContribution.value.status === 'paused'
    try {
      autoContribution.value = isPaused
        ? await resumeAutoContribution(potId)
        : await pauseAutoContribution(potId)
    } catch (failure) {
      // A failed call changes nothing: the plan stays exactly as it was on screen.
      actionError.value = toUserMessage(failure)
    } finally {
      isActionPending.value = false
    }
  }

  /** «Eliminar» on the plan: only opens the dialog, nothing is sent yet (US-41). */
  function askToDeleteAutoContribution(): void {
    if (isDeleting.value) return
    deleteError.value = null
    isDeleteDialogOpen.value = true
  }

  /** «Cancel·lar», Esc or a click outside: closes the dialog without any call (US-41). */
  function keepAutoContribution(): void {
    if (isDeleting.value) return
    isDeleteDialogOpen.value = false
    deleteError.value = null
  }

  async function confirmDeleteAutoContribution(): Promise<void> {
    if (!isDeleteDialogOpen.value || isDeleting.value) return
    isDeleting.value = true
    deleteError.value = null
    try {
      await deleteAutoContribution(potId)
      // Deleting the plan moves no money (docs/api.md §19.5): the pot and its history stay as they are.
      autoContribution.value = null
      isDeleteDialogOpen.value = false
      // A failure of an earlier pause/resume must not outlive the plan it talked about.
      actionError.value = null
    } catch (failure) {
      // The dialog stays open with the error, to try again or cancel.
      deleteError.value = toUserMessage(failure)
    } finally {
      isDeleting.value = false
    }
  }

  function openLeave(): void {
    // A previous answer from the backend is stale once the window is opened again.
    leaveError.value = null
    isLeaveDialogOpen.value = true
  }

  function closeLeave(): void {
    // While the request runs the window stays: the answer decides what happens next.
    if (isLeaving.value) return
    isLeaveDialogOpen.value = false
  }

  /** «Abandonar» (criterion 7): the money comes back to the main account and the pot is gone. */
  async function confirmLeave(): Promise<boolean> {
    if (isLeaving.value) return false
    isLeaving.value = true
    leaveError.value = null

    // Remembered before the request: if the session closes while it is in flight,
    // the XP that comes back belongs to the previous account (see useXpOutcome).
    const generation = sessionGeneration()
    let left: PotLeave
    try {
      // The answer carries the new main balance (§23.7), but only its XP is read here:
      // the screen goes back to the list, which asks for the data again.
      left = await leavePot(potId)
    } catch (failure) {
      // The pot is still theirs, so the window stays open with the reason («CREATOR_CANNOT_LEAVE», for one).
      leaveError.value = toUserMessage(failure)
      return false
    } finally {
      isLeaving.value = false
    }

    // Replace: going back from the list must not reopen a pot that is no longer ours.
    await router.replace({ name: 'pots' })
    // After navigating, so the red notice appears over the list (US-23, criterion 7; P186).
    showXpAnswer(left.xp, generation)
    return true
  }

  return {
    pot,
    history,
    autoContribution,
    title,
    hasHistory,
    isShared,
    members,
    summaryLabel,
    withdrawLimit,
    canWithdraw,
    canLeave,
    leaveMessage,
    isLeaveDialogOpen,
    isLeaving,
    leaveError,
    isLoading,
    error,
    isActionPending,
    actionError,
    isDeleteDialogOpen,
    deleteError,
    isDeleting,
    load,
    openLeave,
    closeLeave,
    confirmLeave,
    toggleAutoContribution,
    askToDeleteAutoContribution,
    keepAutoContribution,
    confirmDeleteAutoContribution,
  }
}
