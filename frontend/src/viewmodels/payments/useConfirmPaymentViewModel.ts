import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { isApiError } from '@/models/apiError'
import { isCurrencyCode, type CurrencyCode } from '@/models/currency'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import type { Home } from '@/models/home'
import { formatCents, formatMinor } from '@/models/money'
import {
  fromApiTransferQuote,
  transferLimitMessage,
  type Transfer,
  type TransferLimit,
  type TransferQuote,
  type TransferQuoteJson,
  type TransferRequest,
} from '@/models/transfer'
import { displayName, type UserSummary } from '@/models/user'
import { getHome } from '@/services/homeService'
import { getTransferLimit, getTransferQuote, sendTransfer } from '@/services/payments/transfersService'
import { getUser } from '@/services/usersService'

// Long enough to read the confirmation before going back to Inici (US-14).
const CONFIRMATION_MS = 1500

/** The origin row of a payment in a currency (US-28 criteri 3, mockup US-28-confirmar-subcompte). */
const CHARGE_LABEL = 'Es cobra de'

export interface ConfirmPaymentDependencies {
  getUser: (userId: string) => Promise<UserSummary>
  getHome: () => Promise<Home>
  getTransferQuote: (currency: CurrencyCode, amount: number) => Promise<TransferQuote>
  getTransferLimit: () => Promise<TransferLimit>
  sendTransfer: (request: TransferRequest) => Promise<Transfer>
  goHome: () => Promise<unknown>
  pause: (ms: number) => Promise<void>
}

/**
 * What «Enviar» put in the URL: `?to=<id>&amount=<cents>&concept=<text>`, plus the
 * currency draft of US-28 (`currency`, `source`).
 */
export interface ConfirmPaymentQuery {
  to?: string
  amount?: string
  concept?: string
  /** The currency of the draft: absent or `EUR` is the euro send of US-14. */
  currency?: string
  /**
   * Where a payment in a currency is charged from. Only `subaccount` exists in this
   * story: paying from the euros is US-42, so anything else is not a draft we can paint.
   */
  source?: string
}

/**
 * «Confirmar» screen (`/pagaments/confirmar`, US-14 and US-28): the summary,
 * «Confirmar enviament» and the green tick as a state of this same screen. The server
 * checks balance and limit again; if they changed, the same message as in «Enviar»
 * shows and nothing is sent.
 *
 * A draft in a currency (US-28) is charged from that currency's sub-account: the summary
 * shows the amount in the currency, «Es cobra de: Subcompte USD» and the balance the
 * sub-account keeps, with no conversion and no commission.
 */
export function useConfirmPaymentViewModel(
  query: ConfirmPaymentQuery,
  dependencies: ConfirmPaymentDependencies = defaultDependencies(),
) {
  const amount = Number(query.amount)
  const concept = query.concept?.trim() ? query.concept.trim() : null
  // The currency draft travels in the URL like the rest: an absent or blank value is
  // the euro send of US-14 (no `source` either, which belongs to §21.3 alone).
  const requestedCurrency = blankToNull(query.currency)
  const requestedSource = blankToNull(query.source)
  const isEuroDraft = requestedCurrency === null || requestedCurrency === 'EUR'
  const draftCurrency = !isEuroDraft && isCurrencyCode(requestedCurrency) ? requestedCurrency : null
  const isDraftValid =
    query.to !== undefined &&
    query.to !== '' &&
    Number.isSafeInteger(amount) &&
    amount > 0 &&
    (isEuroDraft ? requestedSource === null : draftCurrency !== null && requestedSource === 'subaccount')

  const recipient = ref<UserSummary | null>(null)
  const balance = ref<number | null>(null)
  const limit = ref<TransferLimit | null>(null)
  const isLoading = ref(true)
  const loadError = ref<string | null>(null)
  /** The recipient is not a user (anymore): the screen offers to choose another. */
  const isRecipientMissing = ref(false)

  /** `null` on the euro send; the draft's currency on a payment in a currency. */
  const currency = ref<CurrencyCode | null>(draftCurrency)
  /** The server's figures of the payment in a currency (docs/api.md §21.2); null on euros. */
  const quote = ref<TransferQuote | null>(null)
  /** The grey line of the green tick: the origin account's new balance (§21.3 `from`). */
  const originBalanceLabel = ref<string | null>(null)
  const originBalanceText = ref<string | null>(null)

  const isSubmitting = ref(false)
  const submitError = ref<string | null>(null)
  const confirmation = ref<string | null>(null)

  const canConfirm = computed(() => recipient.value !== null && !isSubmitting.value && confirmation.value === null)

  /**
   * The amount in the draft's currency. It comes from the quote, so a `QUOTE_CHANGED`
   * repaint also changes what the next «Confirmar enviament» sends.
   */
  const amountInCurrency = computed(() => quote.value?.amount ?? amount)

  // The euro summary paints `MoneyAmount`; a currency needs its own symbol and decimals.
  const amountText = computed(() =>
    currency.value === null ? null : formatMinor(amountInCurrency.value, currency.value),
  )
  const chargeLabel = computed(() => (currency.value === null ? null : CHARGE_LABEL))
  const chargeText = computed(() => (currency.value === null ? null : `Subcompte ${currency.value}`))
  const originLabel = computed(() => (currency.value === null ? null : `Saldo en ${currency.value}`))
  /** The balance the sub-account keeps after the payment (US-28 criteri 3). */
  const originText = computed(() => {
    const painted = quote.value
    if (painted === null || currency.value === null) return null
    return formatMinor(painted.subaccountBalance - painted.amount, painted.currency)
  })

  async function load(): Promise<void> {
    isLoading.value = true
    loadError.value = null
    isRecipientMissing.value = false
    quote.value = null
    originBalanceLabel.value = null
    originBalanceText.value = null
    try {
      // A URL typed by hand without a valid amount, recipient or currency draft cannot be confirmed.
      if (!isDraftValid || query.to === undefined) {
        loadError.value = messageForCode('VALIDATION_ERROR')
        isRecipientMissing.value = true
        return
      }
      if (currency.value === null) {
        const [user, home, todayLimit] = await Promise.all([
          dependencies.getUser(query.to),
          dependencies.getHome(),
          dependencies.getTransferLimit(),
        ])
        recipient.value = user
        balance.value = home.balance
        limit.value = todayLimit
        return
      }
      // A payment in a currency: the euros play no role, the sub-account's figures do.
      // The limit stays because a limit error still reads as in «Enviar».
      const [user, paintedQuote, todayLimit] = await Promise.all([
        dependencies.getUser(query.to),
        dependencies.getTransferQuote(currency.value, amount),
        dependencies.getTransferLimit(),
      ])
      recipient.value = user
      applyQuote(paintedQuote)
      limit.value = todayLimit
    } catch (failure) {
      loadError.value = toUserMessage(failure)
      isRecipientMissing.value = isApiError(failure) && failure.code === 'RECIPIENT_NOT_FOUND'
    } finally {
      isLoading.value = false
    }
  }

  async function confirm(): Promise<boolean> {
    if (!canConfirm.value || recipient.value === null) return false
    isSubmitting.value = true
    submitError.value = null

    try {
      const result = await dependencies.sendTransfer(sendRequest(recipient.value.id))
      if (currency.value === null) {
        // The answer has the new balance, so nothing has to be asked again (§13.4).
        // A euro send always carries its movement; the fallback only satisfies the type.
        balance.value = result.balance
        confirmation.value = `Has enviat ${formatCents(result.movement?.amount ?? amount)} a ${displayName(result.recipient)}`
      } else {
        confirmation.value = `Has enviat ${formatMinor(amountInCurrency.value, currency.value)} a ${displayName(result.recipient)}`
        // §21.3: `from` is the origin with its new balance. Defensive on purpose — the
        // §13.4 mocks did not send it yet, and then the pre-send figure stays painted
        // (the sub-account's remaining balance, which is the same number).
        if (result.from !== undefined) {
          originBalanceLabel.value = `Saldo en ${result.from.code}`
          originBalanceText.value = formatMinor(result.from.balance, result.from.code)
        }
      }
    } catch (failure) {
      submitError.value = failureMessage(failure)
      isRecipientMissing.value = isApiError(failure) && failure.code === 'RECIPIENT_NOT_FOUND'
      isSubmitting.value = false
      return false
    }

    await dependencies.pause(CONFIRMATION_MS)
    isSubmitting.value = false
    await dependencies.goHome()
    return true
  }

  /** The body of §21.3: the sub-account pays the exact amount, so there is no `expectedCharge`. */
  function sendRequest(toUserId: string): TransferRequest {
    if (currency.value === null) return { toUserId, amount, concept }
    return {
      toUserId,
      amount: amountInCurrency.value,
      concept,
      currency: currency.value,
      source: 'subaccount',
    }
  }

  /** Paints the server's figures and the balance the sub-account keeps with them. */
  function applyQuote(painted: TransferQuote): void {
    quote.value = painted
    currency.value = painted.currency
    // Seeded here so a `from`-less answer still shows a coherent figure (see `confirm`).
    originBalanceLabel.value = `Saldo en ${painted.currency}`
    originBalanceText.value = formatMinor(painted.subaccountBalance - painted.amount, painted.currency)
  }

  /**
   * The limit reads as in «Enviar» («Has superat el límit diari de 1.000,00 €.», US-14),
   * a sub-account without enough of its currency as in «Enviar» too (US-28 criteri 4/9),
   * and a stale quote repaints its fresh figures and sends nothing until the person
   * confirms again (§21.3 step 8). Always from `code`, never from the server's `message`.
   */
  function failureMessage(failure: unknown): string {
    if (!isApiError(failure)) return toUserMessage(failure)
    switch (failure.code) {
      case 'TRANSFER_LIMIT_EXCEEDED':
        return limit.value !== null ? transferLimitMessage(limit.value.dailyLimit) : toUserMessage(failure)
      case 'INSUFFICIENT_SUBACCOUNT_BALANCE':
        return messageForCode(failure.code, failure.details)
      case 'QUOTE_CHANGED':
        refreshFromQuote(failure.details?.quote)
        return messageForCode('QUOTE_CHANGED')
      default:
        return toUserMessage(failure)
    }
  }

  /** Repaints the figures of `details.quote`; a quote we cannot map leaves the screen as it was. */
  function refreshFromQuote(stale: TransferQuoteJson | undefined): void {
    if (currency.value === null || stale === undefined || !isCurrencyCode(stale.currency)) return
    applyQuote(fromApiTransferQuote(stale))
  }

  return {
    recipient,
    amount,
    amountText,
    currency,
    chargeLabel,
    chargeText,
    originLabel,
    originText,
    originBalanceLabel,
    originBalanceText,
    concept,
    balance,
    isLoading,
    loadError,
    isRecipientMissing,
    isSubmitting,
    submitError,
    confirmation,
    canConfirm,
    load,
    confirm,
  }
}

/** A query value that is absent, empty or blank is the same as not being there. */
function blankToNull(value: string | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed === undefined || trimmed === '' ? null : trimmed
}

function defaultDependencies(): ConfirmPaymentDependencies {
  const router = useRouter()
  return {
    getUser,
    getHome,
    getTransferQuote,
    getTransferLimit,
    sendTransfer,
    // Replace: going back from Inici must not reopen a transfer that was already sent.
    goHome: () => router.replace({ name: 'home' }),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }
}
