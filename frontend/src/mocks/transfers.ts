/**
 * Sending money, shaped exactly like docs/api.md §13.4, §13.5 and the payment in a
 * currency of §21. Only the sender's side lives here: the other users' accounts are
 * not in the mocks. The sub-account state belongs to ./currencies.ts, which owns the
 * balances and the history entries of every foreign currency.
 */

import {
  MAIN_SUBACCOUNT_ID,
  currencyByCode,
  eurosFromMinor,
  eurosFromMinorRoundedUp,
  fromApiSubaccount,
  isCurrencyCode,
  type CurrencyCode,
  type SubaccountJson,
} from '@/models/currency'
import { messageForCode } from '@/models/errorMessages'
import { commissionSrcMinor } from '@/models/exchange'
import type { MovementJson } from '@/models/movement'
import {
  MAX_TRANSFER_CONCEPT_LENGTH,
  type TransferFromJson,
  type TransferJson,
  type TransferLimit,
  type TransferQuoteJson,
  type TransferSource,
} from '@/models/transfer'
import type { UserSummaryJson } from '@/models/user'
import { mockBalance, mockError, recordAccountMovement } from './index'
import { mockRecordSubaccountMovement, mockSubaccounts } from './currencies'
import { madridDayKey, toContractDate } from './madridTime'
import { mockCurrentUser, onMockUserChange } from './mockUser'
import { mockIsPremium, mockPremiumQuote, recordMockPremiumUsage } from './premium'
import { mockUser, mockUserIdByEmail } from './users'

/** 1.000,00 € a day (docs/api.md §13.5); the screens read it from `mockTransferLimit`. */
const DAILY_LIMIT = 100000

/** The §13.4 body-format fault; the euro screens read this wording. */
const INVALID_BODY_MESSAGE = 'Les dades de la petició no són vàlides.'

/**
 * What was sent today, each entry in euro cents: a euro send stores its amount and a
 * payment in a currency its `eurAmount`, without the commission (§21.5). That figure is
 * the one of its own origin (P162): the ceiling from the euros, §12.1's half-up from the
 * sub-account.
 */
let sent: { at: number; amount: number }[] = []
onMockUserChange(() => {
  sent = []
})

/** GET /api/transfers/limit — what can still be sent today, never below 0. */
export function mockTransferLimit(now: Date = new Date()): TransferLimit {
  return { dailyLimit: DAILY_LIMIT, remainingToday: Math.max(0, DAILY_LIMIT - sentOn(madridDayKey(now))) }
}

/**
 * GET /api/transfers/quote?currency=&amount=[&source=] (docs/api.md §21.2): the server's
 * figures for a payment in a foreign currency. Like every mock it answers the wire shape and
 * the service maps it.
 *
 * Validations in the contract's order, stopped at the first error: the currency, then
 * the sub-account of this user, then the amount. An amount that is not a whole number
 * of minor units is a body fault, never coerced; so is a `source` outside §21.1.
 *
 * With `source` (§21.2, P163) the answer always reports that origin and its figures —
 * the server never re-chooses (P149) and never answers `null` for a pinned quote. Without
 * it, the auto-selection of US-28 runs: the sub-account if it can pay, then the euros,
 * then `null` when nobody can.
 */
export function mockTransferQuote(params: { currency?: unknown; amount?: unknown; source?: unknown }): TransferQuoteJson {
  const { currency, amount, source } = params

  // 1. A code of §12.1 other than EUR: EUR is the euro send of §13.4, which has no quote.
  if (typeof currency !== 'string' || !isCurrencyCode(currency) || currency === 'EUR') {
    throw mockError('VALIDATION_ERROR', INVALID_BODY_MESSAGE)
  }
  // 2. The sender must own the sub-account of that currency (US-28, criteri 1).
  const row = foreignRow(currency)
  if (row === undefined) {
    throw mockError('SUBACCOUNT_NOT_FOUND', messageForCode('SUBACCOUNT_NOT_FOUND'))
  }
  // 3. The amount, in the contract's order (§21.2): a malformed one is a body fault, and
  //    only a whole zero or a negative one is an invalid amount.
  if (typeof amount !== 'number' || !Number.isInteger(amount)) {
    throw mockError('VALIDATION_ERROR', INVALID_BODY_MESSAGE)
  }
  if (amount <= 0) throw mockError('INVALID_AMOUNT', messageForCode('INVALID_AMOUNT'))
  // The pinned origin is a query parameter of §21.1: anything else is a body fault too.
  if (source !== undefined && source !== 'subaccount' && source !== 'main') {
    throw mockError('VALIDATION_ERROR', INVALID_BODY_MESSAGE)
  }

  // 4. The figures of §21.1, always in integer cents: the conversion rounds UP (P162,
  //    like the backend's `to_euro_cents_rounded_up`) and the commission is the one of
  //    §12.7 with the EUR as the source. Paying from the sub-account has none.
  const { rateBps } = currencyByCode(currency)
  const subaccountBalance = row.balance
  const eurAmount = eurosFromMinorRoundedUp(amount, rateBps)
  // The premium client's commission is «calculat com si es pagués des dels euros» (§21.2),
  // whatever origin the quote ends up choosing.
  const premiumQuote = mockIsPremium() ? mockPremiumQuote(eurAmount) : null
  const mainCommission = premiumQuote ? premiumQuote.commission : commissionSrcMinor(eurAmount, 'EUR')
  const mainCharge = eurAmount + mainCommission

  let quoteSource: TransferSource | null
  let commission: number
  let charge: number
  if (source === 'subaccount') {
    // Pinned: the sub-account's figures (the exact amount, no commission), even when its
    // balance falls short — the send, not the quote, refuses it then (§21.3-6, P163).
    quoteSource = 'subaccount'
    commission = 0
    charge = eurAmount
  } else if (source === 'main') {
    // Pinned: the euros' figures, with the commission, whatever the sub-account holds.
    quoteSource = 'main'
    commission = mainCommission
    charge = mainCharge
  } else {
    quoteSource = amount <= subaccountBalance ? 'subaccount' : mainCharge <= mockBalance() ? 'main' : null
    commission = quoteSource === 'subaccount' ? 0 : mainCommission
    charge = eurAmount + commission
  }

  return {
    currency,
    amount,
    rateBps,
    eurAmount,
    source: quoteSource,
    subaccountBalance,
    commission,
    charge,
    // US-29's premium object of §21.2; the standard client never has one.
    premium: premiumQuote?.premium ?? null,
  }
}

/** The answer of a euro send: like `TransferJson`, but the movement is never null — see `EuroSendPlan`. */
export interface EuroSendJson {
  balance: number
  movement: MovementJson
  recipient: UserSummaryJson
  from: TransferFromJson
}

/** What a euro send decided before it writes: every §13.4 check passed, nothing moved yet. */
interface EuroSendPlan {
  recipient: UserSummaryJson
  cleaned: string
  amount: number
  now: Date
}

/**
 * The §13.4 euro validations only, with no write: recipient → self-transfer → integer amount
 * over 0 → balance → daily limit, in the contract's order, stopped at the first error. Every
 * euro send runs these before it moves money, so a refused one changes nothing (§15.3).
 */
function planEuroSend(
  request: { toUserId: string; amount: number; concept: string | null },
  currentEmail: string | null,
): EuroSendPlan {
  const { toUserId, amount, concept } = request
  // The recipient is looked up before the self-transfer, as in §13.4.
  const recipient = mockUser(toUserId)
  if (toUserId === mockUserIdByEmail(currentEmail)) {
    throw mockError('SELF_TRANSFER', 'No et pots enviar diners a tu mateix.')
  }
  if (!Number.isInteger(amount) || amount <= 0) {
    throw mockError('INVALID_AMOUNT', "L'import ha de ser més gran que 0.")
  }
  const now = new Date()
  if (amount > mockBalance()) throw mockError('INSUFFICIENT_BALANCE', 'No tens prou saldo.')
  const { remainingToday } = mockTransferLimit(now)
  if (amount > remainingToday) {
    throw mockError('TRANSFER_LIMIT_EXCEEDED', "Has superat el límit diari d'enviament.", { remainingToday })
  }
  const cleaned = typeof concept === 'string' && concept.trim() !== '' ? concept.trim() : 'Transferència enviada'
  return { recipient, cleaned, amount, now }
}

/**
 * The one euro write of the mocks (§13.4): the movement on the main account, then the
 * daily-limit entry booked after it, so a write that throws spends nothing (§21.5).
 */
function commitEuroSend(plan: EuroSendPlan): EuroSendJson {
  const { balance, movement } = recordAccountMovement(plan.cleaned, 'expense', 'transfer', plan.amount, plan.now)
  sent.push({ at: plan.now.getTime(), amount: plan.amount })
  return {
    balance,
    movement,
    recipient: plan.recipient,
    from: toFromJson(MAIN_SUBACCOUNT_ID, 'EUR', balance),
  }
}

/**
 * The §15.3 euro send: the movement is part of its contract, so the type says so. It validates
 * everything (`planEuroSend`) before writing anything (`commitEuroSend`), so a refused send
 * leaves the balance, the movements and the daily `sent` untouched.
 */
export function mockSendEuroTransfer(
  request: { toUserId: string; amount: number; concept: string | null },
  currentEmail: string | null = mockCurrentUser(),
): EuroSendJson {
  return commitEuroSend(planEuroSend(request, currentEmail))
}

/**
 * POST /api/transfers — validations in the order of §13.4 and §21.3, stopped at the
 * first error: body format → RECIPIENT_NOT_FOUND → SELF_TRANSFER → SUBACCOUNT_NOT_FOUND
 * → INVALID_AMOUNT → origin balance → TRANSFER_LIMIT_EXCEEDED → QUOTE_CHANGED.
 * Nothing changes until all of them pass.
 *
 * Without `currency`, or with `EUR`, this is the euro send of §13.4: it runs through
 * `planEuroSend`/`commitEuroSend`, the single euro implementation (§15.3).
 */
export function mockSendTransfer(
  body: {
    toUserId?: unknown
    amount?: unknown
    concept?: unknown
    currency?: unknown
    source?: unknown
    expectedCharge?: unknown
  },
  currentEmail: string | null = mockCurrentUser(),
): TransferJson {
  const { toUserId, amount, concept = null, currency, source, expectedCharge } = body

  // 1. Body format: the §13.4 fields, plus `currency` as a string (§21.3-1) that is
  //    never blank (PD-11: a blank one used to slip through as a foreign currency).
  if (
    typeof toUserId !== 'string' ||
    typeof amount !== 'number' ||
    !Number.isInteger(amount) ||
    (concept !== null && (typeof concept !== 'string' || concept.trim().length > MAX_TRANSFER_CONCEPT_LENGTH)) ||
    (currency !== undefined && (typeof currency !== 'string' || currency.trim() === ''))
  ) {
    throw mockError('VALIDATION_ERROR', INVALID_BODY_MESSAGE)
  }
  // The euro send takes neither `source` nor `expectedCharge`; a payment in a currency
  // always takes its origin, and the charge the screen showed when that origin is the euros.
  // A charge, whenever it comes, is at least one whole cent (§21.3-1, PD-11: an impossible
  // charge is a format fault, not a QUOTE_CHANGED loop).
  const foreignCurrency = currency === undefined || currency === 'EUR' ? null : currency
  const malformedCharge =
    expectedCharge !== undefined &&
    (typeof expectedCharge !== 'number' || !Number.isSafeInteger(expectedCharge) || expectedCharge < 1)
  if (foreignCurrency === null) {
    if (source !== undefined || expectedCharge !== undefined) {
      throw mockError('VALIDATION_ERROR', INVALID_BODY_MESSAGE)
    }
    // The euro send of §13.4 has one implementation (planEuroSend → commitEuroSend), so
    // §15.3 pays through the same checks and the same single write, never a duplicated one.
    return commitEuroSend(planEuroSend({ toUserId, amount, concept }, currentEmail))
  } else if (
    (source !== 'subaccount' && source !== 'main') ||
    (source === 'main' && expectedCharge === undefined) ||
    malformedCharge
  ) {
    throw mockError('VALIDATION_ERROR', INVALID_BODY_MESSAGE)
  }

  // 2 and 3. The recipient is looked up before the self-transfer, as in §13.4.
  const recipient = mockUser(toUserId)
  if (toUserId === mockUserIdByEmail(currentEmail)) {
    throw mockError('SELF_TRANSFER', 'No et pots enviar diners a tu mateix.')
  }
  // 4. The sender must own the sub-account; a code outside the catalogue is in no row
  //    either, so it reads the same 404 (§21.3-4, PD-10, PD-13).
  const row = foreignRow(foreignCurrency)
  if (row === undefined) {
    throw mockError('SUBACCOUNT_NOT_FOUND', messageForCode('SUBACCOUNT_NOT_FOUND'))
  }
  // 5. Zero or negative (§21.3-5).
  if (amount <= 0) throw mockError('INVALID_AMOUNT', "L'import ha de ser més gran que 0.")

  // The figures of §21.1 on the balances before the send. Only a payment in a currency
  // reaches here: the euro send already left through `commitEuroSend`.
  const origin = fromApiSubaccount(row)
  const rateBps = currencyByCode(origin.code).rateBps
  // The euro figure of the quote (§21.2): the ceiling, whichever the origin (P162).
  const quoteEurAmount = eurosFromMinorRoundedUp(amount, rateBps)
  // The euro figure THIS payment books and limits (§21.1, P162): two rounding rules on
  // purpose. From the euros the payer is charged the ceiling (10,00 $ → 913 cents); from
  // the sub-account the payer hands over the exact foreign amount, so its euro figure
  // keeps §12.1's half-up (10,00 $ → 912 cents). The backend rounds the same way per
  // origin (`_send_from_main` / `_send_from_subaccount`): never "unify" them back.
  const eurAmount = source === 'main' ? quoteEurAmount : eurosFromMinor(amount, rateBps)
  // The premium commission, «com si es pagués des dels euros» (§21.2): the balance check
  // and the QUOTE_CHANGED comparison below use the quote's figures, premium or not.
  const premiumQuote = mockIsPremium() ? mockPremiumQuote(quoteEurAmount) : null
  const commission =
    source === 'main' ? (premiumQuote ? premiumQuote.commission : commissionSrcMinor(quoteEurAmount, 'EUR')) : 0
  const charge = eurAmount + commission

  const now = new Date()

  // 6. The origin that was chosen has to pay on its own: the server never switches it
  //    (§21.1, P149).
  if (source === 'subaccount') {
    if (amount > origin.balance) {
      throw mockError(
        'INSUFFICIENT_SUBACCOUNT_BALANCE',
        messageForCode('INSUFFICIENT_SUBACCOUNT_BALANCE', { currency: origin.code }),
        { currency: origin.code },
      )
    }
  } else if (charge > mockBalance()) {
    throw mockError('INSUFFICIENT_BALANCE', 'No tens prou saldo.')
  }

  // 7. The daily limit counts the euro equivalent, without the commission (§21.5), with
  //    the figure of this payment's own origin (P162): 912 cents from the sub-account,
  //    913 cents from the euros.
  const { remainingToday } = mockTransferLimit(now)
  if (eurAmount > remainingToday) {
    throw mockError('TRANSFER_LIMIT_EXCEEDED', "Has superat el límit diari d'enviament.", { remainingToday })
  }

  // 8. The charge the screen confirmed must still be the one calculated now (§21.3-8).
  //    Only the euros origin sends it: the sub-account pays the exact amount. The fresh
  //    quote is re-quoted for the confirmed origin, never auto-chosen again (§21.3-8, P149).
  if (source === 'main' && charge !== expectedCharge) {
    throw mockError('QUOTE_CHANGED', messageForCode('QUOTE_CHANGED'), {
      quote: mockTransferQuote({ currency: foreignCurrency, amount, source }),
    })
  }

  const cleaned = typeof concept === 'string' && concept.trim() !== '' ? concept.trim() : 'Transferència enviada'

  // Paid from the sub-account: the euros do not move and the movement is the sub-account's
  // history entry, with the other person's name (§21.4).
  if (source === 'subaccount') {
    mockRecordSubaccountMovement(origin.id, {
      amount,
      concept: cleaned,
      date: toContractDate(now),
      type: 'expense',
      counterparty: recipient.name,
    })
    // The daily limit is booked after the write, so a write that throws spends nothing
    // (§21.5), and with this origin's figure (§12.1's half-up, P162).
    sent.push({ at: now.getTime(), amount: eurAmount })
    return {
      balance: mockBalance(),
      movement: null,
      recipient,
      from: toFromJson(origin.id, origin.code, origin.balance - amount),
    }
  }

  // Paid from the euros (`source: main`): the whole charge, commission included. The §13.4
  // euro send never gets here — it wrote through `commitEuroSend` above, without commission
  // and without the §21.4 fields.
  // The movement carries the §21.4 fields (P154): the grey «150,00 $ · 1 € = 1,10 $» line
  // and the commission that Inici, Moviments and the detail read (PE-02, PE-09).
  const { balance, movement } = recordAccountMovement(cleaned, 'expense', 'transfer', charge, now, undefined, {
    fx: { currency: origin.code, amount, rateBps: currencyByCode(origin.code).rateBps },
    commission,
  })
  sent.push({ at: now.getTime(), amount: eurAmount })
  // Only the euro-origin payment counts for the premium monthly limit (§21.7): the
  // sub-account one never books usage (PM-10).
  recordMockPremiumUsage(eurAmount)
  return {
    balance,
    movement,
    recipient,
    from: toFromJson(MAIN_SUBACCOUNT_ID, 'EUR', balance),
  }
}

/** The sender's row of a foreign currency, or undefined when there is none (§12.2). */
function foreignRow(currency: string): SubaccountJson | undefined {
  return mockSubaccounts().items.find((row) => row.id !== MAIN_SUBACCOUNT_ID && row.currency === currency)
}

/** The `from` of the 201 answer: the origin account with its new balance (§21.3). */
function toFromJson(id: string, code: CurrencyCode, balance: number): TransferFromJson {
  return { id, currency: code, balance, isMain: id === MAIN_SUBACCOUNT_ID, rateBps: currencyByCode(code).rateBps }
}

function sentOn(dayKey: string): number {
  return sent.filter(({ at }) => madridDayKey(new Date(at)) === dayKey).reduce((sum, { amount }) => sum + amount, 0)
}
