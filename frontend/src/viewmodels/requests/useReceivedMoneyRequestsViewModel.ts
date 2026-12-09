import { computed, ref } from 'vue'
import { isApiError } from '@/models/apiError'
import { toUserMessage } from '@/models/errorMessages'
import {
  RECEIVED_REQUEST_NOT_PENDING_MESSAGE,
  REQUEST_REJECTED_NOTICE,
  rejectQuestion,
  type ReceivedMoneyRequest,
} from '@/models/moneyRequest'
import { getReceivedMoneyRequests, rejectMoneyRequest } from '@/services/requests/moneyRequestsService'

export interface ReceivedMoneyRequestsDependencies {
  getReceivedMoneyRequests: () => Promise<ReceivedMoneyRequest[]>
  rejectMoneyRequest: (requestId: string) => Promise<ReceivedMoneyRequest>
}

/**
 * «Sol·licituds rebudes» screen (`/requests/received`, US-16): the requests someone sent to the
 * person, newest first, each with its status. The pending ones have «Pagar» (US-39, its own screen)
 * and «Rebutjar» (US-40), which asks first in the «Rebutjar sol·licitud» dialog.
 */
export function useReceivedMoneyRequestsViewModel(
  dependencies: ReceivedMoneyRequestsDependencies = { getReceivedMoneyRequests, rejectMoneyRequest },
) {
  const requests = ref<ReceivedMoneyRequest[]>([])
  const isLoading = ref(true)
  const loadError = ref<string | null>(null)

  /** The request whose «Rebutjar sol·licitud» dialog is open, or null. */
  const requestToReject = ref<ReceivedMoneyRequest | null>(null)
  const isRejecting = ref(false)
  /** An error of the server or the network, in red under the dialog's buttons (US-40, criterion 6). */
  const rejectError = ref<string | null>(null)
  /** «Sol·licitud rebutjada.», in green at the top (criterion 2). */
  const notice = ref<string | null>(null)
  /** «Aquesta sol·licitud ja no està pendent.», in red at the top, over the list loaded again (criterion 5). */
  const alert = ref<string | null>(null)

  const isEmpty = computed(() => !isLoading.value && loadError.value === null && requests.value.length === 0)
  const rejectMessage = computed(() => (requestToReject.value === null ? '' : rejectQuestion(requestToReject.value)))

  async function load(): Promise<void> {
    isLoading.value = true
    loadError.value = null
    try {
      // The server already sorts them and works out «Caducada» (docs/api.md §15.2).
      requests.value = await dependencies.getReceivedMoneyRequests()
    } catch (failure) {
      loadError.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  /** «Rebutjar» on a pending card: only opens the dialog, nothing is sent yet. */
  function askToReject(request: ReceivedMoneyRequest): void {
    notice.value = null
    alert.value = null
    rejectError.value = null
    requestToReject.value = request
  }

  /** «Cancel·lar», Esc or a click outside: closes the dialog without any call (criterion 1). */
  function keepRequest(): void {
    if (isRejecting.value) return
    requestToReject.value = null
    rejectError.value = null
  }

  async function confirmReject(): Promise<void> {
    const request = requestToReject.value
    if (request === null || isRejecting.value) return
    isRejecting.value = true
    rejectError.value = null
    try {
      const rejected = await dependencies.rejectMoneyRequest(request.id)
      // The card shows the status the server sends: «Rebutjada», with no buttons (§15.4).
      requests.value = requests.value.map((candidate) => (candidate.id === rejected.id ? rejected : candidate))
      requestToReject.value = null
      notice.value = REQUEST_REJECTED_NOTICE
    } catch (failure) {
      if (isApiError(failure) && ['REQUEST_NOT_PENDING', 'REQUEST_NOT_FOUND'].includes(failure.code)) {
        // Paid, expired or gone in the meantime: the list on screen is stale (criterion 5, P91).
        requestToReject.value = null
        alert.value = RECEIVED_REQUEST_NOT_PENDING_MESSAGE
        await load()
      } else {
        // Nothing changed: the dialog stays open with the error and the card stays «Pendent».
        rejectError.value = toUserMessage(failure)
      }
    } finally {
      isRejecting.value = false
    }
  }

  return {
    requests,
    isLoading,
    loadError,
    isEmpty,
    requestToReject,
    rejectMessage,
    isRejecting,
    rejectError,
    notice,
    alert,
    load,
    askToReject,
    keepRequest,
    confirmReject,
  }
}
