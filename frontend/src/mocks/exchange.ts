/**
 * In-memory currency exchange, shaped like what POST /api/exchanges answers
 * (§12.7, US-27). The sub-account state lives in ./currencies.ts, the catalogue
 * owner: this file keeps only the exchange — the §12.7 validations, in the
 * contract's order and stopped at the first error, and one all-or-nothing write,
 * so no check can leave half an exchange behind.
 */

import { messageForCode } from '@/models/errorMessages'
import {
  commissionSrcMinor,
  exchangePreview,
  type ExchangePreview,
  type ExchangeQuote,
  type ExchangeQuoteRequest,
  type ExchangeResult,
  type PremiumQuote,
} from '@/models/exchange'
import {
  currencyByCode,
  eurosFromMinor,
  fromApiSubaccount,
  type CurrencyCode,
  type Subaccount,
} from '@/models/currency'
import { halfUpDiv } from '@/models/money'
import { mockError, recordAccountMovement } from './index'
import { mockRecordSubaccountMovement, mockSubaccounts } from './currencies'
import {
  PREMIUM_MONTHLY_LIMIT,
  mockIsPremium,
  mockPremiumQuote,
  recordMockPremiumUsage,
} from './premium'

/**
 * The §21.7 commission of the premium client for an exchange, in SOURCE minor
 * units: what fits under the monthly limit is free and only the part that
 * passes it pays (US-29, PM-11).
 *
 * `mockPremiumQuote` answers the euro figures and its `premium` object is the
 * state AFTER the operation is booked, so the room BEFORE it is rebuilt from
 * the §21.7 fields and the fee is computed in the source currency — the same
 * rule the backend `premium_quote` owns, «calculat com si es pagués des dels
 * euros»: the whole over-limit part for a euro origin, the same share of the
 * amount for a foreign one.
 */
function premiumExchangeCommission(
  amount: number,
  src: CurrencyCode,
  eurAmount: number,
): { commission: number; premium: PremiumQuote } {
  const { premium } = mockPremiumQuote(eurAmount)
  // The mapper's fields are optional on the wire, but `mockPremiumQuote` always fills them.
  const overLimit = premium.overLimit ?? 0
  const remainingAfter = premium.remainingThisMonth ?? 0
  // The room BEFORE the operation: with nothing over the limit it is what the quote
  // shows plus the amount it booked; otherwise the part that passed it tells how much
  // was left (overLimit = eurAmount − remaining).
  const remainingBefore = overLimit === 0 ? remainingAfter + eurAmount : eurAmount - overLimit
  const over = Math.max(eurAmount - remainingBefore, 0)
  // The over-limit part, in source minor units: the whole part for a euro origin,
  // the share of the amount it represents for a foreign one (PM-11).
  const overSrcMinor = src === 'EUR' ? over : halfUpDiv(amount * over, eurAmount)
  return {
    commission: over === 0 ? 0 : commissionSrcMinor(overSrcMinor, src),
    premium: {
      monthlyLimit: PREMIUM_MONTHLY_LIMIT,
      remainingThisMonth: Math.max(remainingBefore - eurAmount, 0),
      overLimit: over,
    },
  }
}

/**
 * The fee an exchange charges and the §21.7 premium state it answers, decided
 * like the backend does BEFORE the balance check: standard → the §12.7
 * commission and no premium object; premium → the monthly-limit rule above.
 * It also answers the euro amount of the operation, which books the month
 * (§21.7) whatever the client is, like the backend's `usage.add` for every user.
 */
function exchangeFee(
  amount: number,
  src: CurrencyCode,
): { fee: number; premium: PremiumQuote | null; eurAmount: number } {
  const eurAmount = eurosFromMinor(amount, currencyByCode(src).rateBps)
  const premiumQuote = mockIsPremium() ? premiumExchangeCommission(amount, src, eurAmount) : null
  return {
    fee: premiumQuote !== null ? premiumQuote.commission : commissionSrcMinor(amount, src),
    premium: premiumQuote?.premium ?? null,
    eurAmount,
  }
}

/**
 * POST /api/exchanges (§12.7, US-27). The body arrives untrusted, like a real
 * request, so it is narrowed here instead of being trusted as a typed object.
 *
 * Validations in the contract's order, stopped at the first error:
 *
 * 1. Body format → `VALIDATION_ERROR`: a missing field, a currency that is not a
 *    string, or an `amount` that is not a strict JSON integer. `"1000"` and `10.5`
 *    are refused, never coerced (CV-17).
 * 2. Same currency → `SAME_CURRENCY`. It goes before the amount because CV-18 sends
 *    «EUR → EUR, 0» and the screen must say the pair is wrong, not the amount.
 * 3. Either currency without a sub-account of this user → `SUBACCOUNT_NOT_FOUND`.
 *    Reading the rows covers both cases in one check: a currency the person has not
 *    opened (CV-08) and a code outside the catalogue like `"BTC"`, which is in no
 *    row. It goes before the amount, so an unowned pair never reads
 *    `INVALID_AMOUNT` first.
 * 4. `amount ≤ 0` → `INVALID_AMOUNT`, on an owned pair (CV-09). Same code as the
 *    top-up and the pot contribution.
 * 5. The converted amount must reach one target minor unit → `AMOUNT_TOO_SMALL`.
 * 6. `amount + commission` must fit the source balance → `INSUFFICIENT_BALANCE`.
 *
 * Checks 5 and 6 use the balances before the exchange, like the summary screen does.
 */
export function mockPostExchange(body: {
  fromCurrency?: unknown
  toCurrency?: unknown
  amount?: unknown
}): ExchangeResult {
  const { fromCurrency, toCurrency, amount } = body

  // 1. Body format (§12.7-1, CV-17). `typeof` narrows the three fields; only then can
  //    `Number.isSafeInteger` say whether the amount is a strict JSON integer.
  if (
    typeof fromCurrency !== 'string' ||
    typeof toCurrency !== 'string' ||
    typeof amount !== 'number' ||
    !Number.isSafeInteger(amount)
  ) {
    throw mockError('VALIDATION_ERROR', messageForCode('VALIDATION_ERROR'))
  }
  // 2. Same currency before the amount (§12.7-2, CV-18).
  if (fromCurrency === toCurrency) {
    throw mockError('SAME_CURRENCY', messageForCode('SAME_CURRENCY'))
  }
  // 3. Both currencies are sub-accounts of this user (§12.7-3, CV-08). The state only
  //    ever holds validated codes, so a row is found only for an owned, real currency:
  //    `"BTC"` never reaches the rate table.
  const owned = mockSubaccounts().items
  const fromJson = owned.find((row) => row.currency === fromCurrency)
  const toJson = owned.find((row) => row.currency === toCurrency)
  if (fromJson === undefined || toJson === undefined) {
    throw mockError('SUBACCOUNT_NOT_FOUND', messageForCode('SUBACCOUNT_NOT_FOUND'))
  }
  // The state only stores codes `mockAddSubaccount` already checked, so this mapping is
  // the same one the service does on the §12.7 wire body, and it never throws here.
  const fromRow = fromApiSubaccount(fromJson)
  const toRow = fromApiSubaccount(toJson)
  // 4. Zero or negative only once the pair is known to be owned (§12.7-4, CV-09).
  if (amount <= 0) {
    throw mockError('INVALID_AMOUNT', messageForCode('INVALID_AMOUNT'))
  }

  // 5–6. The balance is the source row snapshotted above: for EUR it is the live main
  //      balance, exactly what the summary screen previews. The fee is decided before
  //      the balance check (§21.8): a premium client pays less than the standard one,
  //      and the check must use the fee that will really be charged.
  const preview = exchangePreview(amount, fromRow.code, toRow.code, fromRow.balance)
  if (preview.tooSmall) {
    throw mockError('AMOUNT_TOO_SMALL', messageForCode('AMOUNT_TOO_SMALL'))
  }
  const { fee, premium, eurAmount } = exchangeFee(amount, fromRow.code)
  if (amount + fee > fromRow.balance) {
    throw mockError('INSUFFICIENT_BALANCE', messageForCode('INSUFFICIENT_BALANCE'))
  }

  return applyExchange(fromRow, toRow, amount, preview, fee, premium, eurAmount)
}

/**
 * The writes of an exchange, once every check passed (§12.7 response, §12.8
 * movements). Both rows are read before the first write and every write happens in
 * one synchronous block, all or nothing.
 *
 * The source pays the amount plus the fee and the target receives the exact
 * converted amount, so the main account side never moves the raw amount. Euros go
 * through the main account movement (their balance is the sum of the movements); a
 * foreign currency goes through `mockRecordSubaccountMovement`, which moves the
 * sub-account's balance and records its history entry in one step.
 *
 * §12.8: each account gets one movement and both carry the same concept,
 * «Canvi <origen> → <destí>» with the pair's codes (PO decision).
 *
 * §21.4: the euro movement carries `fx` — the other account's currency and its
 * amount — and the one that is the ORIGIN also carries the commission, which is
 * paid in the source currency; the DESTINATION carries `fx` only (US-42, PM-13).
 * A sub↔sub exchange has no euro side, so no movement carries `fx` there.
 *
 * §21.7: the euro amount of the source books the month AFTER the writes, for every
 * client — a standard one is a no-op inside `recordMockPremiumUsage`.
 */
function applyExchange(
  fromRow: Subaccount,
  toRow: Subaccount,
  amount: number,
  preview: ExchangePreview,
  fee: number,
  premium: PremiumQuote | null,
  eurAmount: number,
): ExchangeResult {
  const concept = `Canvi ${fromRow.code} → ${toRow.code}`

  // The euro side's `fx` (§21.4): coming from euros it names the target currency and
  // what it received; going to euros it names the source currency and what left it.
  const fx =
    fromRow.code === 'EUR'
      ? { currency: toRow.code, amount: preview.exactReceivedMinor, rateBps: currencyByCode(toRow.code).rateBps }
      : toRow.code === 'EUR'
        ? { currency: fromRow.code, amount, rateBps: currencyByCode(fromRow.code).rateBps }
        : null

  let newFrom: number
  if (fromRow.code === 'EUR') {
    newFrom = recordAccountMovement(
      concept,
      'expense',
      'transfer',
      amount + fee,
      new Date(),
      null, // An exchange has no category (§18.1).
      { fx, commission: fee }, // The origin pays the fee, in its own currency (PM-13).
    ).balance
  } else {
    mockRecordSubaccountMovement(fromRow.id, {
      concept,
      date: new Date().toISOString(),
      type: 'expense',
      amount: amount + fee,
    })
    newFrom = fromRow.balance - amount - fee
  }

  let newTo: number
  if (toRow.code === 'EUR') {
    newTo = recordAccountMovement(
      concept,
      'income',
      'transfer',
      preview.exactReceivedMinor,
      new Date(),
      null, // An exchange has no category (§18.1).
      { fx }, // The destination carries `fx` but no commission (PM-13).
    ).balance
  } else {
    mockRecordSubaccountMovement(toRow.id, {
      concept,
      date: new Date().toISOString(),
      type: 'income',
      amount: preview.exactReceivedMinor,
    })
    newTo = toRow.balance + preview.exactReceivedMinor
  }

  // §21.7: the month is booked by the euro amount of the source, whatever the
  // origin is — like the backend's `usage.add` for every user.
  recordMockPremiumUsage(eurAmount)

  // The §12.7 response echoes the figures already applied, so the screen never
  // recomputes what the server decided.
  return {
    from: { ...fromRow, balance: newFrom },
    to: { ...toRow, balance: newTo },
    amount,
    commission: fee,
    received: preview.exactReceivedMinor,
    premium,
  }
}

/**
 * GET /api/exchanges/quote (§21.8), computed with the local preview. The fee is
 * the one the exchange would really charge — the monthly-limit rule for the
 * premium client (§21.7), the §12.7 commission for the standard one — so the
 * summary screen never shows a fee the exchange would not keep.
 */
export function mockExchangeQuote(request: ExchangeQuoteRequest): ExchangeQuote {
  const preview = exchangePreview(request.amount, request.fromCurrency, request.toCurrency, 0)
  const { fee, premium } = exchangeFee(request.amount, request.fromCurrency)
  return {
    amount: request.amount,
    commission: fee,
    charge: request.amount + fee,
    received: preview.exactReceivedMinor,
    premium,
  }
}
