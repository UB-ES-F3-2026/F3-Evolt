import { computed, ref } from 'vue'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import type { Movement } from '@/models/movement'
import { potMovementAsMovement, type AutoContribution, type Pot } from '@/models/pot'
import {
  deleteAutoContribution,
  getAutoContribution,
  getPotMovements,
  getPots,
  pauseAutoContribution,
  resumeAutoContribution,
} from '@/services/pots/potsService'

/**
 * One pot's screen (US-18, US-19, US-21, US-41): its balance, its history, its automatic
 * contribution and the ways to «Aportar» and «Retirar», plus pausing, resuming and
 * deleting the plan.
 */
export function usePotViewModel(potId: string) {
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

  return {
    pot,
    history,
    autoContribution,
    title,
    hasHistory,
    canWithdraw,
    isLoading,
    error,
    isActionPending,
    actionError,
    isDeleteDialogOpen,
    deleteError,
    isDeleting,
    load,
    toggleAutoContribution,
    askToDeleteAutoContribution,
    keepAutoContribution,
    confirmDeleteAutoContribution,
  }
}
