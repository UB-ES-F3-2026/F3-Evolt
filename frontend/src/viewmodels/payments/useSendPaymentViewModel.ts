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

/** What «Continuar» hands to «Confirmar», through the URL so a reload keeps it. */
export interface PaymentDraft {
  to: string
  amount: number
  concept: string | null
  /**
   * Only on a payment in a foreign currency (US-28): the currency and the account it
   * is charged from. The euro send carries neither key, so it stays the §13.4 send.
   */
  currency?: CurrencyCode
  source?: TransferSource
}

export interface SendPaymentDependencies {
  getUser: (userId: string) => Promise<UserSummary>
  getHome: () => Promise<Home>
  getTransferLimit: () => Promise<TransferLimit>
  /** The §12.3 list of sub-accounts the sender owns: the «Divisa» selector (US-28). */
  getSubaccounts: () => Promise<SubaccountList>
  /** The server's figures of a payment in a currency: it is never computed here (§21.2). */
  getTransferQuote: (currency: CurrencyCode, amount: number) => Promise<TransferQuote>
  goToConfirm: (draft: PaymentDraft) => Promise<unknown>
}

/**
 * «Enviar» screen (`/pagaments/enviar?to=<id>`, US-13, US-14 and US-28): who gets the
 * money, in which currency, the amount typed on the keypad and an optional concept.
 * «Continuar» stays disabled while the amount is empty or zero, above the balance or
 * above what is left of today's limit — and, in a foreign currency, until the server's
 * quote says the subaccount can pay it (US-28 criteris 4 and 5).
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
  /** Bumped by `retryQuote` so the watch asks the same (currency, amount) again (US-28 criteri 5). */
  const quoteRetry = ref(0)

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

  watch([currency, minor, quoteRetry], ([nextCurrency, nextMinor]) => {
    const sequence = ++quoteSequence
    quoteFailure.value = null
    // The euros have no quote (§21.2): they keep the US-14 balance and limit checks.
    if (nextCurrency === 'EUR' || nextMinor === null || nextMinor <= 0) {
      quote.value = null
      isQuoting.value = false
      return
    }
    quote.value = null
    isQuoting.value = true
    dependencies.getTransferQuote(nextCurrency, nextMinor).then(
      (answer) => {
        if (sequence !== quoteSequence) return
        quote.value = answer
        isQuoting.value = false
      },
      (failure: unknown) => {
        if (sequence !== quoteSequence) return
        quoteFailure.value = toUserMessage(failure)
        quote.value = null
        isQuoting.value = false
      },
    )
  })

  /** Asks the quote again after a failure (US-28 criteri 5): nothing to retry while it is in flight. */
  function retryQuote(): void {
    if (quoteFailure.value === null || isQuoting.value) return
    quoteRetry.value++
  }

  async function load(): Promise<void> {
    // AC1 (US-28): every entry to «Enviar» starts on the euros, even when this component
    // instance is reused for another recipient (#212) — the choice never survives a reload.
    currency.value = 'EUR'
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
      // A reload may no longer own the currency chosen before (#212): back to the euros.
      // Unreachable after the AC1 reset at the top of `load()`; kept as a guard in case a
      // future writer moves the reset.
      if (currency.value !== 'EUR' && !subaccounts.value.some((account) => account.code === currency.value)) {
        currency.value = 'EUR'
      }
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
    // A currency is always paid from its own sub-account here: paying from the euros is US-42.
    if (currency.value !== 'EUR') {
      draft.currency = currency.value
      draft.source = 'subaccount'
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
    quoteFailure,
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
    goToConfirm: ({ to, amount, concept, currency, source }) => {
      const query: Record<string, string> = { to, amount: String(amount) }
      if (concept !== null) query.concept = concept
      if (currency !== undefined) query.currency = currency
      if (source !== undefined) query.source = source
      return router.push({ name: 'confirm-payment', query })
    },
  }
}
