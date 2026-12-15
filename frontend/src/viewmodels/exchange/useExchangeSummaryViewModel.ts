import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { isApiError } from '@/models/apiError'
import {
  currencyByCode,
  isCurrencyCode,
  isMainCurrency,
  type SubaccountList,
} from '@/models/currency'
import { EXCHANGE_INSUFFICIENT_BALANCE_MESSAGE, toUserMessage } from '@/models/errorMessages'
import {
  commissionLabel,
  isCommissionFree,
  premiumNoteText,
  rateLabelCount,
  rateRoundedMinor,
  type ExchangeDraft,
  type ExchangeQuote,
  type ExchangeQuoteRequest,
} from '@/models/exchange'
import { currencySymbol, formatMinor } from '@/models/money'
import { getSubaccounts } from '@/services/subaccountsService'
import {
  getExchangeQuote,
  postExchange,
  type ExchangeRequestJson,
  type ExchangeResult,
} from '@/services/exchange/exchangeService'

// Long enough to read the confirmation before going back to Home.
export const CONFIRMATION_MS = 1500

export interface ExchangeSummaryDependencies {
  /** What «Canviar» left in `history.state`; null when someone opens the screen directly. */
  draft: ExchangeDraft | null
  getSubaccounts: () => Promise<SubaccountList>
  /** The server's commission, charge and premium limit for this exchange (§21.8, US-29). */
  getQuote: (request: ExchangeQuoteRequest) => Promise<ExchangeQuote>
  confirmExchange: (request: ExchangeRequestJson) => Promise<ExchangeResult>
  goHome: () => Promise<unknown>
  goToExchange: () => Promise<unknown>
  pause: (ms: number) => Promise<void>
}

/**
 * «Resum del canvi» screen (US-27, US-29): the rate, the commission, the exact amount
 * received, and the one POST that does the exchange. The commission, the charge and the
 * premium monthly limit come from the server's quote (US-29, criterion 8).
 *
 * The form on «Canviar» only navigates; the exchange is sent from here, after
 * the person has seen every number (US-27, special cases).
 */
export function useExchangeSummaryViewModel(
  dependencies: ExchangeSummaryDependencies = defaultDependencies(),
) {
  // A draft whose origin and target are the same subaccount is not a draft (SAME_CURRENCY):
  // treat it like a missing one, or a crafted state would print the same row twice.
  const { draft: rawDraft } = dependencies
  const draft: ExchangeDraft | null =
    rawDraft !== null && rawDraft.srcCurrency !== rawDraft.tgtCurrency ? rawDraft : null

  // Starts true so the card never shows a rate computed against an unknown balance.
  const isLoading = ref(true)
  const loadError = ref<string | null>(null)
  /** Origin balance in source minor units: the most that can be charged (US-27). */
  const originBalance = ref<number | null>(null)

  const isConfirming = ref(false)
  const confirmed = ref(false)
  const submitError = ref<string | null>(null)
  const newBalances = ref<ExchangeResult | null>(null)

  /** The server's figures for this draft; null until they load. */
  const quote = ref<ExchangeQuote | null>(null)

  const originLine = computed(() => {
    if (draft === null) return ''
    return `${formatMinor(draft.amountMinor, draft.srcCurrency)} → ${draft.tgtCurrency}`
  })

  // Quoted per 100 yen when the origin is JPY: the 2-decimal rate is per 100 minor units.
  const rateLabel = computed(() => {
    if (draft === null) return ''
    return `${rateLabelCount(draft.srcCurrency)} ${currencySymbol(draft.srcCurrency)} =`
  })

  const rateValue = computed(() => {
    if (draft === null) return ''
    return formatMinor(rateRoundedMinor(draft.srcCurrency, draft.tgtCurrency), draft.tgtCurrency)
  })

  const commissionText = computed(() => {
    if (draft === null || quote.value === null) return ''
    return commissionLabel(quote.value.commission, quote.value.premium, draft.srcCurrency)
  })

  const isCommissionFreeQuote = computed(
    () => quote.value !== null && isCommissionFree(quote.value.commission, quote.value.premium),
  )

  /** Grey line under the commission of a premium client; null for a standard one. */
  const premiumNote = computed(() => premiumNoteText(quote.value?.premium ?? null))

  const chargeNote = computed(() => {
    if (draft === null || quote.value === null) return ''
    return `Se't descomptaran ${formatMinor(quote.value.charge, draft.srcCurrency)} del subcompte d'origen`
  })

  const exactLine = computed(() => {
    if (draft === null || quote.value === null) return ''
    return `Rebràs exactament ${formatMinor(quote.value.received, draft.tgtCurrency)}`
  })

  // No balance, no verdict: until it loads, the button stays disabled anyway.
  const insufficient = computed(
    () =>
      originBalance.value !== null &&
      quote.value !== null &&
      quote.value.charge > originBalance.value,
  )

  const balanceNotLoaded = computed(
    () => isLoading.value || loadError.value !== null || originBalance.value === null,
  )

  /** The commission actually charged, from the POST answer, for the «Canvi fet» card (US-29, criterion 8). */
  const chargedCommissionText = computed(() => {
    if (draft === null || newBalances.value === null) return ''
    const { commission, premium } = newBalances.value
    return commissionLabel(commission, premium, draft.srcCurrency)
  })

  /**
   * Whether the charged commission was free, so the «Canvi fet» card paints it with
   * the same classes as the summary row instead of a grey line (US-29, criterion 8).
   */
  const isChargedCommissionFree = computed(
    () => newBalances.value !== null && isCommissionFree(newBalances.value.commission, newBalances.value.premium),
  )

  /** The premium note of the charged commission, under it on the «Canvi fet» card. */
  const chargedPremiumNote = computed(() => premiumNoteText(newBalances.value?.premium ?? null))

  /** Both balances after the exchange, ready to print (US-27 «Canvi fet» mockup). */
  const newBalanceRows = computed(() => {
    if (draft === null || newBalances.value === null) return []
    const { srcCurrency: src, tgtCurrency: tgt } = draft
    // §12.7 echoes both accounts already updated: print the server's balances, not a recomputation.
    const { from, to } = newBalances.value
    return [
      {
        label: isMainCurrency(src) ? 'Compte en euros' : `${src} · ${currencyByCode(src).name}`,
        value: formatMinor(from.balance, src),
      },
      {
        label: isMainCurrency(tgt) ? 'Compte en euros' : `${tgt} · ${currencyByCode(tgt).name}`,
        value: formatMinor(to.balance, tgt),
      },
    ]
  })

  async function start(): Promise<void> {
    if (draft === null) {
      await dependencies.goToExchange()
      return
    }

    isLoading.value = true
    loadError.value = null
    try {
      const [subaccountList, serverQuote] = await Promise.all([
        dependencies.getSubaccounts(),
        dependencies.getQuote({
          fromCurrency: draft.srcCurrency,
          toCurrency: draft.tgtCurrency,
          amount: draft.amountMinor,
        }),
      ])
      const subaccounts = subaccountList.items
      quote.value = serverQuote
      // Fetched fresh: the server balance decides, whatever «Canviar» showed.
      originBalance.value =
        subaccounts.find((subaccount) => subaccount.code === draft.srcCurrency)?.balance ?? 0
    } catch (failure) {
      loadError.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  async function confirm(): Promise<void> {
    if (draft === null || isConfirming.value || confirmed.value) return
    if (insufficient.value || balanceNotLoaded.value) return

    isConfirming.value = true
    submitError.value = null

    try {
      newBalances.value = await dependencies.confirmExchange({
        fromCurrency: draft.srcCurrency,
        toCurrency: draft.tgtCurrency,
        amount: draft.amountMinor,
      })
      confirmed.value = true
      // The tick and the new balances stay on screen while the ViewModel waits.
      await dependencies.pause(CONFIRMATION_MS)
      await dependencies.goHome()
    } catch (failure) {
      submitError.value =
        isApiError(failure) && failure.code === 'INSUFFICIENT_BALANCE'
          ? EXCHANGE_INSUFFICIENT_BALANCE_MESSAGE
          : toUserMessage(failure)
    } finally {
      // Only reaches the screen when the exchange failed: success has navigated away.
      isConfirming.value = false
    }
  }

  return {
    draft,
    isLoading,
    loadError,
    originLine,
    rateLabel,
    rateValue,
    commissionText,
    isCommissionFree: isCommissionFreeQuote,
    premiumNote,
    chargedCommissionText,
    isChargedCommissionFree,
    chargedPremiumNote,
    chargeNote,
    exactLine,
    insufficient,
    insufficientMessage: EXCHANGE_INSUFFICIENT_BALANCE_MESSAGE,
    balanceNotLoaded,
    isConfirming,
    confirmed,
    submitError,
    newBalances,
    newBalanceRows,
    start,
    confirm,
  }
}

function defaultDependencies(): ExchangeSummaryDependencies {
  const router = useRouter()
  const state = window.history.state as {
    srcCurrency?: unknown
    tgtCurrency?: unknown
    amountMinor?: unknown
  } | null
  const { srcCurrency, tgtCurrency, amountMinor } = state ?? {}

  // `history.state` is untyped data from another screen, so it is checked before use.
  let draft: ExchangeDraft | null = null
  if (
    isCurrencyCode(srcCurrency) &&
    isCurrencyCode(tgtCurrency) &&
    typeof amountMinor === 'number' &&
    Number.isInteger(amountMinor) &&
    amountMinor > 0
  ) {
    draft = { srcCurrency, tgtCurrency, amountMinor }
  }

  return {
    draft,
    getSubaccounts,
    getQuote: getExchangeQuote,
    confirmExchange: postExchange,
    // Replace: going back from Home must not reopen a summary that was already sent.
    goHome: () => router.replace({ name: 'home' }),
    goToExchange: () => router.replace({ name: 'exchange' }),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }
}
