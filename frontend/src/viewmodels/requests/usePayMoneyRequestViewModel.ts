import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { isApiError } from '@/models/apiError'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import type { Home } from '@/models/home'
import { formatCents } from '@/models/money'
import {
  RECEIVED_REQUEST_NOT_PENDING_MESSAGE,
  type PaidMoneyRequest,
  type ReceivedMoneyRequest,
} from '@/models/moneyRequest'
import { transferLimitMessage, type TransferLimit } from '@/models/transfer'
import { displayName } from '@/models/user'
import { getHome } from '@/services/homeService'
import { getTransferLimit } from '@/services/payments/transfersService'
import { getReceivedMoneyRequests, payMoneyRequest } from '@/services/requests/moneyRequestsService'

// The same pause as «Confirmar» of US-14, so the green tick can be read (US-39, criterion 4).
const CONFIRMATION_MS = 1500

/** Why «Confirmar enviament» cannot be used: not enough money (with «Afegir diners») or over the daily limit. */
export type PayBlocker = 'balance' | 'limit'

export interface PayMoneyRequestDependencies {
  getReceivedMoneyRequests: () => Promise<ReceivedMoneyRequest[]>
  getHome: () => Promise<Home>
  getTransferLimit: () => Promise<TransferLimit>
  payMoneyRequest: (requestId: string) => Promise<PaidMoneyRequest>
  goToReceived: () => Promise<unknown>
  goToTopUp: () => Promise<unknown>
  pause: (ms: number) => Promise<void>
}

/**
 * «Pagar» a received request (`/requests/received/:requestId/pay`, US-39): «Confirmar» of US-14 with
 * the recipient, the amount and the concept of the request, which cannot be changed. The server
 * checks everything again on confirming (§15.3), and its answer has the new balance.
 */
export function usePayMoneyRequestViewModel(
  requestId: string,
  dependencies: PayMoneyRequestDependencies = defaultDependencies(),
) {
  const request = ref<ReceivedMoneyRequest | null>(null)
  const balance = ref<number | null>(null)
  const limit = ref<TransferLimit | null>(null)
  const isLoading = ref(true)
  const loadError = ref<string | null>(null)
  /** The request is gone or no longer pending: there is nothing to pay, only the way back. */
  const isNotPending = ref(false)

  const isSubmitting = ref(false)
  const submitError = ref<string | null>(null)
  /** What the server said on confirming, when the balance or the limit changed in the meantime. */
  const serverBlocker = ref<PayBlocker | null>(null)
  const confirmation = ref<string | null>(null)

  /** Checked before confirming, as «Enviar» does (US-39, criteria 2 and 3). */
  const blocker = computed<PayBlocker | null>(() => {
    if (serverBlocker.value !== null) return serverBlocker.value
    if (request.value === null || balance.value === null || limit.value === null) return null
    if (request.value.amount > balance.value) return 'balance'
    if (request.value.amount > limit.value.remainingToday) return 'limit'
    return null
  })

  const blockerMessage = computed(() => {
    if (blocker.value === 'balance') return messageForCode('INSUFFICIENT_BALANCE')
    // The limit is read with the request, so it is there whenever the screen can be blocked.
    if (blocker.value === 'limit' && limit.value !== null) return transferLimitMessage(limit.value.dailyLimit)
    return null
  })

  const canConfirm = computed(
    () => request.value !== null && blocker.value === null && !isSubmitting.value && confirmation.value === null,
  )

  async function load(): Promise<void> {
    isLoading.value = true
    loadError.value = null
    isNotPending.value = false
    try {
      const [received, home, todayLimit] = await Promise.all([
        dependencies.getReceivedMoneyRequests(),
        dependencies.getHome(),
        dependencies.getTransferLimit(),
      ])
      const found = received.find((candidate) => candidate.id === requestId)
      // A URL kept from before, or a request answered elsewhere: the same text as on confirming (§15.7).
      if (found === undefined || found.status !== 'pending') {
        loadError.value = RECEIVED_REQUEST_NOT_PENDING_MESSAGE
        isNotPending.value = true
        return
      }
      request.value = found
      balance.value = home.balance
      limit.value = todayLimit
    } catch (failure) {
      loadError.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  async function confirm(): Promise<boolean> {
    const current = request.value
    if (!canConfirm.value || current === null) return false
    isSubmitting.value = true
    submitError.value = null

    try {
      const paid = await dependencies.payMoneyRequest(current.id)
      // The answer has the new balance, so nothing has to be asked again (§15.3).
      balance.value = paid.balance
      request.value = paid.request
      confirmation.value = `Has pagat ${formatCents(paid.request.amount)} a ${displayName(paid.request.from)}`
    } catch (failure) {
      return handleFailure(failure)
    }

    await dependencies.pause(CONFIRMATION_MS)
    isSubmitting.value = false
    await dependencies.goToReceived()
    return true
  }

  async function handleFailure(failure: unknown): Promise<boolean> {
    const code = isApiError(failure) ? failure.code : null
    if (code === 'REQUEST_NOT_PENDING' || code === 'REQUEST_NOT_FOUND') {
      // Nothing was paid; after the message, back to the list, which reads itself again (US-39, criterion 7).
      // Still submitting until then, so a second tap cannot send it again or go back twice.
      submitError.value = RECEIVED_REQUEST_NOT_PENDING_MESSAGE
      await dependencies.pause(CONFIRMATION_MS)
      await dependencies.goToReceived()
      isSubmitting.value = false
      return false
    }
    isSubmitting.value = false
    if (code === 'INSUFFICIENT_BALANCE') {
      serverBlocker.value = 'balance'
      return false
    }
    if (code === 'TRANSFER_LIMIT_EXCEEDED') {
      serverBlocker.value = 'limit'
      return false
    }
    // The request stays pending and no balance changes (US-39, criterion 8).
    submitError.value = toUserMessage(failure)
    return false
  }

  /** «Afegir diners» opens the top-up (US-09); the request stays pending and can be paid later. */
  function addMoney(): Promise<unknown> {
    return dependencies.goToTopUp()
  }

  return {
    request,
    balance,
    isLoading,
    loadError,
    isNotPending,
    isSubmitting,
    submitError,
    blocker,
    blockerMessage,
    confirmation,
    canConfirm,
    load,
    confirm,
    addMoney,
  }
}

function defaultDependencies(): PayMoneyRequestDependencies {
  const router = useRouter()
  return {
    getReceivedMoneyRequests,
    getHome,
    getTransferLimit,
    payMoneyRequest,
    // Replace: going back from the list must not reopen a request that was already paid.
    goToReceived: () => router.replace({ name: 'received-money-requests' }),
    goToTopUp: () => router.push({ name: 'topup' }),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }
}
