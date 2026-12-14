import { computed, ref } from 'vue'
import { isApiError } from '@/models/apiError'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import type { Pot, PotInvitation } from '@/models/pot'
import { acceptInvitation, getPots, rejectInvitation } from '@/services/pots/potsService'

/**
 * Pots screen (US-17, US-32): the user's pots with their balance, the invitations still
 * to answer on top («Invitació de <nom>»), or the empty state of US-17.
 */
export function usePotsViewModel() {
  const pots = ref<Pot[]>([])
  const invitations = ref<PotInvitation[]>([])
  // Starts true so the empty state never flashes before the first answer.
  const isLoading = ref(true)
  const error = ref<string | null>(null)
  /** Why the last «Acceptar» or «Rebutjar» failed; cleared before each answer (§23.5). */
  const actionError = ref<string | null>(null)
  /** The invitation whose answer is on its way: only that card's buttons stay disabled. */
  const busyPotId = ref<string | null>(null)

  // §23.4: whoever has an invitation still to answer has something on screen, so the
  // empty state («Encara no tens cap guardiola») would be a lie.
  const isEmpty = computed(
    () =>
      !isLoading.value &&
      error.value === null &&
      pots.value.length === 0 &&
      invitations.value.length === 0,
  )

  async function load(): Promise<void> {
    isLoading.value = true
    error.value = null
    try {
      const page = await getPots()
      pots.value = page.items
      invitations.value = page.invitations
    } catch (failure) {
      error.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  /**
   * «Acceptar» (§23.5): the person becomes a member, so the pot now belongs to `items`
   * and the card has to go. Reading the page again gives both in one answer.
   */
  async function accept(potId: string): Promise<void> {
    if (busyPotId.value !== null) return
    busyPotId.value = potId
    actionError.value = null
    try {
      await acceptInvitation(potId)
      await load()
    } catch (failure) {
      await reportAnswerFailure(failure)
    } finally {
      busyPotId.value = null
    }
  }

  /**
   * «Rebutjar» (§23.5): nothing else changes for this person, so the card leaves the
   * list locally instead of asking for the whole page again.
   */
  async function reject(potId: string): Promise<void> {
    if (busyPotId.value !== null) return
    busyPotId.value = potId
    actionError.value = null
    try {
      await rejectInvitation(potId)
      invitations.value = invitations.value.filter((invitation) => invitation.potId !== potId)
    } catch (failure) {
      await reportAnswerFailure(failure)
    } finally {
      busyPotId.value = null
    }
  }

  /**
   * An invitation someone else already answered (another tab, GCP-13) is not a dead end:
   * the card must stop being offered, so the page is read again. Decided by `code`, never
   * by the backend's `message`.
   */
  async function reportAnswerFailure(failure: unknown): Promise<void> {
    if (isApiError(failure) && failure.code === 'INVITATION_NOT_FOUND') {
      actionError.value = messageForCode('INVITATION_NOT_FOUND')
      await load()
      return
    }
    actionError.value = toUserMessage(failure)
  }

  return {
    pots,
    invitations,
    isLoading,
    error,
    actionError,
    busyPotId,
    isEmpty,
    load,
    accept,
    reject,
  }
}
