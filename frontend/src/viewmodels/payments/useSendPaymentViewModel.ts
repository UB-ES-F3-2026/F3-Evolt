import { computed, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useRouter } from 'vue-router'
import { isApiError } from '@/models/apiError'
import {
  currencyByCode,
  isMainCurrency,
  toSubaccountOption,
  type CurrencyCode,
  type Subaccount,
  type SubaccountList,
  type SubaccountOption,
} from '@/models/currency'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import { parseKeypadAmount } from '@/models/exchange'
import type { Home } from '@/models/home'
import { formatMinor } from '@/models/money'
import {
  cleanConcept,
  MAX_TRANSFER_CONCEPT_LENGTH,
  pressAmountKey,
  transferAmountError,
  transferQuoteError,
  type TransferLimit,
  type TransferQuote,
  type TransferSource,
} from '@/models/transfer'
import type { UserSummary } from '@/models/user'
import { getHome } from '@/services/homeService'
import { getTransferLimit, getTransferQuote } from '@/services/payments/transfersService'
import { getSubaccounts } from '@/services/subaccountsService'
import { getUser } from '@/services/usersService'

/** A quote that never answers must not leave «Continuar» disabled forever: after this it reads as a network failure. */
const QUOTE_TIMEOUT_MS = 8000

/**
 * The shortest the «Calculant el canvi…» status stays up, so a fast answer is still seen.
 * A presentation timing seam: the tests lower it to 0 so no timer is created.
 */
const DEFAULT_QUOTE_STATUS_MIN_MS = 300

/**
 * What «Continuar» hands to «Confirmar». The URL query is the screen-to-screen draft
 * (origin `source` and the rest) so a reload keeps it; §21.3 is the POST body, not the
 * URL. The charge travels only on the draft — «Confirmar» re-quotes on load (§21.2) and
 * sends its own charge in the body (§21.3), so an older one from «Enviar» in the URL
 * could only guarantee a 409 QUOTE_CHANGED.
 */
export interface PaymentDraft {
  to: string
  amount: number
  concept: string | null
  /**
   * Only on a payment in a foreign currency (US-28): the currency and the account it
   * is charged from — the currency's sub-account, or the euros since US-42. The euro
   * send carries neither key, so it stays the §13.4 send.
   */
  currency?: CurrencyCode
  source?: TransferSource
  /**
   * The §21.3 `charge` the euros origin confirmed, only with `source: 'main'`: the
   * server answers QUOTE_CHANGED when the charge it calculates now is another one.
   * Kept only as the draft's record of what «Enviar» quoted (the injected `goToConfirm`
   * tests assert on it): «Confirmar» repaints its own §21.2 quote and sends that figure,
   * so this key is never serialised into the URL.
   */
  expectedCharge?: number
}

export interface SendPaymentDependencies {
  getUser: (userId: string) => Promise<UserSummary>
  getHome: () => Promise<Home>
  getTransferLimit: () => Promise<TransferLimit>
  /** The §12.3 list of sub-accounts the sender owns: the «Divisa» selector (US-28). */
  getSubaccounts: () => Promise<SubaccountList>
  /** The server's figures of a payment in a currency: it is never computed here (§21.2). */
  getTransferQuote: (currency: CurrencyCode, amount: number) => Promise<TransferQuote>
  /**
   * How long, in ms, the «Calculant el canvi…» status stays up at least, so a fast answer
   * is still seen. A presentation timing seam for tests: 0 makes it imperceptible again.
   */
  quoteStatusMinMs?: number
  goToConfirm: (draft: PaymentDraft) => Promise<unknown>
}

/**
 * «Enviar» screen (`/pagaments/enviar?to=<id>`, US-13, US-14 and US-28): who gets the
 * money, in which currency, the amount typed on the keypad and an optional concept.
 * «Continuar» stays disabled while the amount is empty or zero, above what an origin
 * can pay or above what is left of today's limit — and, in a foreign currency, until
 * the server's quote names an origin (US-28 criteris 4 and 5, US-42): the euros or
 * the sub-account; `null` means no origin can pay.
 */
export function useSendPaymentViewModel(
  /** The `?to=` of the URL, read on every `load`, so a new recipient in the same screen is asked again (#212). */
  toUserId: MaybeRefOrGetter<string | undefined>,
  dependencies: SendPaymentDependencies = defaultDependencies(),
) {
  const recipient = ref<UserSummary | null>(null)
  const balance = ref<number | null>(null)
  const limit = ref<TransferLimit | null>(null)
  const subaccounts = ref<Subaccount[]>([])
  const isLoading = ref(true)
  const error = ref<string | null>(null)
  /** The recipient is not a user: trying again cannot fix it, so the screen offers to choose another. */
  const isRecipientMissing = ref(false)

  const amount = ref('')
  const concept = ref('')
  /** EUR is the euro send of US-14, the default and the only option without sub-accounts. */
  const currency = ref<CurrencyCode>('EUR')
  /** The last quote of the server for the current currency and amount, or null. */
  const quote = ref<TransferQuote | null>(null)
  const isQuoting = ref(false)
  /** Why the quote could not be asked (network, server): read from `code`, never from `message`. */
  const quoteFailure = ref<string | null>(null)
  /** The screen offers to ask the quote again only while it could not be asked (US-28 criteri 5). */
  const canRetryQuote = computed(() => quoteFailure.value !== null)
  /** Bumped by `retryQuote` so the watch asks the same (currency, amount) again (US-28 criteri 5). */
  const quoteAskKey = ref(0)
  // Read once: the floor belongs to the instance, not to every ask.
  const quoteStatusMinMs = dependencies.quoteStatusMinMs ?? DEFAULT_QUOTE_STATUS_MIN_MS

  // EUR first, with the live main balance, then every foreign sub-account (US-28 criteri 1).
  const currencyOptions = computed<SubaccountOption[]>(() => [
    { code: 'EUR', name: currencyByCode('EUR').name, balanceMinor: balance.value ?? 0 },
    ...subaccounts.value.filter((account) => !isMainCurrency(account.code)).map(toSubaccountOption),
  ])

  // Without a foreign sub-account there is nothing to choose: the screen is the US-14 one.
  const hasCurrencySelector = computed(() => subaccounts.value.some((account) => !isMainCurrency(account.code)))

  const decimals = computed<0 | 2>(() => (currencyByCode(currency.value).decimals === 0 ? 0 : 2))

  /** The typed amount in the minor unit of the selected currency (cents, or whole yen). */
  const minor = computed(() => {
    // A trailing comma is still being typed: «12,» is 12 of the currency, like `eurosToCents` read it.
    const typed = decimals.value === 2 && amount.value.endsWith(',') ? amount.value.slice(0, -1) : amount.value
    return parseKeypadAmount(typed, decimals.value)
  })

  /** The amount as the mockup shows it while typing: «4.000,00 €», «20,00 $», «0,00 €» when empty. */
  const amountText = computed(() => formatMinor(minor.value ?? 0, currency.value))

  const selectedOption = computed<SubaccountOption | null>(
    () => currencyOptions.value.find((option) => option.code === currency.value) ?? null,
  )

  /**
   * The sub-account's balance in the selected currency, as the mockup shows it under the
   * amount («Saldo en USD: 109,61 $»). Null on EUR, where the card shows nothing.
   */
  const currencyBalanceText = computed<string | null>(() => {
    if (currency.value === 'EUR') return null
    const balanceMinor = quote.value?.subaccountBalance ?? selectedOption.value?.balanceMinor
    if (balanceMinor === undefined) return null
    return formatMinor(balanceMinor, currency.value)
  })

  const amountError = computed<string | null>(() => {
    // No stale verdict while a new quote is on its way.
    if (isQuoting.value) return null
    if (currency.value === 'EUR') {
      if (balance.value === null || limit.value === null) return null
      return transferAmountError(minor.value, balance.value, limit.value)
    }
    // The amount is 0 or unreadable: «Continuar» is just disabled, with no message.
    if (minor.value === null || minor.value <= 0) return null
    if (quoteFailure.value !== null) return quoteFailure.value
    if (quote.value === null || limit.value === null) return null
    return transferQuoteError(quote.value, limit.value)
  })

  const canContinue = computed(() => {
    if (recipient.value === null) return false
    if (minor.value === null || minor.value <= 0) return false
    if (isQuoting.value) return false
    // A payment in a foreign currency needs the server's quote first (US-28).
    if (currency.value !== 'EUR' && quote.value === null) return false
    return amountError.value === null
  })

  // Only the answer of the last (currency, amount) asked may land: typing fast must never
  // leave a quote of a previous amount on screen. A counter, not a timer.
  let quoteSequence = 0

  // A foreign-currency ask owns a timeout (a server that never answers) and an on-screen floor
  // (a fast answer is still seen); both die with the ask through `quoteSequence`.
  let quoteTimeoutTimer: ReturnType<typeof setTimeout> | null = null
  let quoteFloorTimer: ReturnType<typeof setTimeout> | null = null
  let quoteFloorElapsed = true // false while the floor of the current ask counts
  let pendingQuoteApply: (() => void) | null = null

  /** Drops every timer of the current ask: a new ask, or a cancel, leaves nothing behind. */
  function clearQuoteAsk(): void {
    if (quoteTimeoutTimer !== null) clearTimeout(quoteTimeoutTimer)
    if (quoteFloorTimer !== null) clearTimeout(quoteFloorTimer)
    quoteTimeoutTimer = null
    quoteFloorTimer = null
    pendingQuoteApply = null
    quoteFloorElapsed = true
  }

  /** Applies the answer of `sequence` now, or after the floor; a superseded ask is dropped. */
  function settleQuote(sequence: number, apply: () => void): void {
    if (sequence !== quoteSequence) return
    // The ask answered before its timeout: that timer has nothing left to do.
    if (quoteTimeoutTimer !== null) {
      clearTimeout(quoteTimeoutTimer)
      quoteTimeoutTimer = null
    }
    if (quoteFloorElapsed) {
      apply()
      return
    }
    // The ask-time floor timer runs this once the floor elapses.
    pendingQuoteApply = apply
  }

  watch([currency, minor, quoteAskKey], ([nextCurrency, nextMinor]) => {
    const sequence = ++quoteSequence
    quoteFailure.value = null
    clearQuoteAsk()
    // The euros have no quote (§21.2): they keep the US-14 balance and limit checks.
    if (nextCurrency === 'EUR' || nextMinor === null || nextMinor <= 0) {
      quote.value = null
      isQuoting.value = false
      return
    }
    quote.value = null
    isQuoting.value = true
    // The floor is armed ONCE at ask time with its full duration, never re-armed by the answer,
    // so an answer that lands after 8 s (already past the floor) applies at once.
    if (quoteStatusMinMs > 0) {
      quoteFloorElapsed = false
      quoteFloorTimer = setTimeout(() => {
        if (sequence !== quoteSequence) return
        quoteFloorElapsed = true
        quoteFloorTimer = null
        const apply = pendingQuoteApply
        pendingQuoteApply = null
        apply?.()
      }, quoteStatusMinMs)
    }
    // A server that never answers must not disable «Continuar» forever: it reads as the same
    // network failure text a connection without an answer already has.
    quoteTimeoutTimer = setTimeout(() => {
      if (sequence !== quoteSequence) return
      // A late answer of this same ask must fail `settleQuote`'s guard, so bump the sequence.
      quoteSequence++
      clearQuoteAsk()
      quote.value = null
      isQuoting.value = false
      quoteFailure.value = messageForCode('NETWORK_ERROR')
    }, QUOTE_TIMEOUT_MS)
    dependencies.getTransferQuote(nextCurrency, nextMinor).then(
      (answer) =>
        settleQuote(sequence, () => {
          quote.value = answer
          isQuoting.value = false
        }),
      (failure: unknown) =>
        settleQuote(sequence, () => {
          quoteFailure.value = toUserMessage(failure)
          quote.value = null
          isQuoting.value = false
        }),
    )
  })

  /** Asks the quote again after a failure (US-28 criteri 5): nothing to retry while it is in flight. */
  function retryQuote(): void {
    if (quoteFailure.value === null || isQuoting.value) return
    quoteAskKey.value++
  }

  async function load(): Promise<void> {
    // AC1 (US-28): every entry to «Enviar» starts on the euros with an empty draft, even when
    // this component instance is reused for another recipient (#212): neither the chosen currency
    // nor the typed amount and concept survive a reload, so digits typed in a foreign currency are
    // never re-read later with EUR decimals.
    currency.value = 'EUR'
    amount.value = ''
    concept.value = ''
    quote.value = null
    isLoading.value = true
    error.value = null
    isRecipientMissing.value = false
    recipient.value = null
    const userId = toValue(toUserId)
    try {
      // Without `to` there is nobody to send to: the same answer as an id that is not a user.
      if (userId === undefined || userId === '') {
        error.value = messageForCode('RECIPIENT_NOT_FOUND')
        isRecipientMissing.value = true
        return
      }
      // Balance, limit and sub-accounts are asked on opening, so the screen can answer
      // before sending (US-14) and offer the currencies (US-28).
      const [user, home, todayLimit, accounts] = await Promise.all([
        dependencies.getUser(userId),
        dependencies.getHome(),
        dependencies.getTransferLimit(),
        dependencies.getSubaccounts(),
      ])
      recipient.value = user
      balance.value = home.balance
      limit.value = todayLimit
      subaccounts.value = accounts.items
    } catch (failure) {
      error.value = toUserMessage(failure)
      isRecipientMissing.value = isApiError(failure) && failure.code === 'RECIPIENT_NOT_FOUND'
    } finally {
      isLoading.value = false
    }
  }

  /** One key of the numeric keypad: a digit, «,» or «⌫». */
  function pressKey(key: string): void {
    amount.value = pressAmountKey(amount.value, key, decimals.value)
  }

  async function continueToConfirm(): Promise<boolean> {
    if (!canContinue.value || recipient.value === null || minor.value === null) return false
    const draft: PaymentDraft = {
      to: recipient.value.id,
      amount: minor.value,
      concept: cleanConcept(concept.value),
    }
    // The origin is the server's choice in §21.2 — the euros are one since US-42.
    if (currency.value !== 'EUR') {
      const serverQuote = quote.value
      // Unreachable while `canContinue` holds; a quote without an origin cannot be sent.
      if (serverQuote === null || serverQuote.source === null) return false
      draft.currency = currency.value
      draft.source = serverQuote.source
      // Only the euros origin confirms a charge: the sub-account pays the exact amount (§21.3).
      if (serverQuote.source === 'main') draft.expectedCharge = serverQuote.charge
    }
    await dependencies.goToConfirm(draft)
    return true
  }

  return {
    recipient,
    balance,
    isLoading,
    error,
    isRecipientMissing,
    amount,
    amountText,
    concept,
    maxConceptLength: MAX_TRANSFER_CONCEPT_LENGTH,
    amountError,
    canContinue,
    currency,
    currencyOptions,
    hasCurrencySelector,
    currencyBalanceText,
    decimals,
    quote,
    isQuoting,
    canRetryQuote,
    retryQuote,
    load,
    pressKey,
    continueToConfirm,
  }
}

function defaultDependencies(): SendPaymentDependencies {
  const router = useRouter()
  return {
    getUser,
    getHome,
    getTransferLimit,
    getSubaccounts,
    getTransferQuote,
    quoteStatusMinMs: DEFAULT_QUOTE_STATUS_MIN_MS,
    goToConfirm: ({ to, amount, concept, currency, source }) => {
      const query: Record<string, string> = { to, amount: String(amount) }
      if (concept !== null) query.concept = concept
      if (currency !== undefined) query.currency = currency
      if (source !== undefined) query.source = source
      // No `expectedCharge` here: «Confirmar» re-quotes and sends its own charge (§21.2),
      // so an older one from «Enviar» in the URL would only guarantee a 409 QUOTE_CHANGED.
      return router.push({ name: 'confirm-payment', query })
    },
  }
}
