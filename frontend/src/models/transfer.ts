/**
 * Sending money to another user (docs/api.md §13.4 and §13.5) and a payment in
 * currency, which quotes and sends through §21.
 *
 * Contract invariants worth remembering:
 * - Amounts are integer cents; the concept is optional and at most 140 characters.
 * - The daily limit comes from `GET /api/transfers/limit`: the frontend never writes it down.
 * - The server checks balance and limit again when sending, whatever the screen showed.
 */

import { fromApiSubaccount, isCurrencyCode, type CurrencyCode, type Subaccount, type SubaccountJson } from './currency'
import { messageForCode } from './errorMessages'
// US-29 built the premium mapper first; the quote reuses it (no cycle: exchange.ts
// imports only currency.ts and money.ts).
import { fromApiPremium, type PremiumQuote, type PremiumQuoteJson } from './exchange'
import { formatCents } from './money'
import { fromApiMovement, type Movement, type MovementJson } from './movement'
import { fromApiUser, type UserSummary, type UserSummaryJson } from './user'

/** Longest concept the API accepts (docs/api.md §13.4). */
export const MAX_TRANSFER_CONCEPT_LENGTH = 140

/**
 * POST /api/transfers body. `concept` is null when the person wrote none.
 * The three currency fields (docs/api.md §21.3) only go with a payment in a
 * foreign currency: without them the send is the euro one of §13.4.
 */
export interface TransferRequest {
  toUserId: string
  amount: number
  concept: string | null
  currency?: CurrencyCode
  source?: TransferSource
  /** The §21.3 `charge` the euro origin confirmed, so the server can answer QUOTE_CHANGED. */
  expectedCharge?: number
}

/** Where a payment in currency can be charged from (docs/api.md §21.1). */
export type TransferSource = 'subaccount' | 'main'

/**
 * The server-calculated figures of `GET /api/transfers/quote` (docs/api.md §21.2).
 * The screen paints them — it never computes a conversion or a commission itself.
 */
export interface TransferQuote {
  currency: CurrencyCode
  amount: number
  rateBps: number
  eurAmount: number
  source: TransferSource | null
  subaccountBalance: number
  commission: number
  charge: number
  /**
   * `null` for a standard client; for a premium one the §21.7 object, US-29 and
   * US-42 both quote it (§21.2).
   */
  premium: PremiumQuote | null
}

/** The quote as it travels on the wire, before `currency` is checked. */
export interface TransferQuoteJson {
  currency: string
  amount: number
  rateBps: number
  eurAmount: number
  source: TransferSource | null
  subaccountBalance: number
  commission: number
  charge: number
  premium: PremiumQuoteJson | null
}

/** Maps the quote; an unknown currency is an API contract break, so it throws. */
export function fromApiTransferQuote(json: TransferQuoteJson): TransferQuote {
  if (!isCurrencyCode(json.currency)) {
    throw new Error(`Unknown currency code: ${json.currency}`)
  }
  return {
    currency: json.currency,
    amount: json.amount,
    rateBps: json.rateBps,
    eurAmount: json.eurAmount,
    source: json.source,
    subaccountBalance: json.subaccountBalance,
    commission: json.commission,
    charge: json.charge,
    premium: fromApiPremium(json.premium),
  }
}

/**
 * The origin account of the 201 answer (docs/api.md §21.3): a `SubaccountJson`
 * plus two derivable fields the mapped model leaves out.
 */
export interface TransferFromJson extends SubaccountJson {
  isMain: boolean
  rateBps: number
}

/** POST /api/transfers answer: the sender's new balance, their movement and who got the money. */
export interface TransferJson {
  balance: number
  /** Null when paid from a subaccount: the movement then lives in the subaccount's history (§21.3). */
  movement: MovementJson | null
  recipient: UserSummaryJson
  /**
   * The origin account (docs/api.md §21.3). The contract always sends it, but the
   * §13.4 mocks do not yet: optional until `mockSendTransfer` adds it, then tighten.
   */
  from?: TransferFromJson
}

export interface Transfer {
  balance: number
  movement: Movement | null
  recipient: UserSummary
  /**
   * The origin account with its new balance: mapped to the shared `Subaccount` —
   * `isMain` and `rateBps` are derivable, so the screen never needs them raw.
   * Optional until the mocks send `from` (see `TransferJson`).
   */
  from?: Subaccount
}

/** GET /api/transfers/limit: the daily limit and what can still be sent today, in cents. */
export interface TransferLimit {
  dailyLimit: number
  remainingToday: number
}

export function fromApiTransfer(json: TransferJson): Transfer {
  return {
    balance: json.balance,
    movement: json.movement === null ? null : fromApiMovement(json.movement),
    recipient: fromApiUser(json.recipient),
    from: json.from === undefined ? undefined : fromApiSubaccount(json.from),
  }
}

/** An empty or blank concept is the same as none (docs/api.md §13.4). */
export function cleanConcept(concept: string): string | null {
  const trimmed = concept.trim()
  return trimmed === '' ? null : trimmed
}

/** «Has superat el límit diari de 1.000,00 €.», exactly as US-14 writes it. */
export function transferLimitMessage(dailyLimit: number): string {
  return `Has superat el límit diari de ${formatCents(dailyLimit)}.`
}

/**
 * Why an amount cannot be sent yet, or null: more than the balance, or more than what is
 * left of today's limit (US-14). An empty or zero amount has no message: «Continuar» just
 * stays disabled. The server checks both again when sending.
 */
export function transferAmountError(cents: number | null, balance: number, limit: TransferLimit): string | null {
  if (cents === null || cents <= 0) return null
  if (cents > balance) return messageForCode('INSUFFICIENT_BALANCE')
  if (cents > limit.remainingToday) return transferLimitMessage(limit.dailyLimit)
  return null
}

/**
 * Why the quoted amount cannot be sent yet, or null (§21.2). US-42 changed the
 * semantics: the euros are a valid origin now, so only two things block a quote.
 *
 * - `source === null` — no origin can pay — is the US-42 AC-2 text
 *   «No tens prou saldo.» (§21.2). The US-28 text «No tens prou saldo en <divisa>.»
 *   is NOT produced here any more: it only comes from the server error
 *   `INSUFFICIENT_SUBACCOUNT_BALANCE` on the send itself (see
 *   `useConfirmPaymentViewModel`), so `errorMessages.ts` stays untouched.
 * - Both origins only check the daily limit on `eurAmount` (§21.5), balance
 *   before limit as in §21.3: a quote over the limit is refused even when an
 *   origin could pay it.
 */
export function transferQuoteError(quote: TransferQuote, limit: TransferLimit): string | null {
  if (quote.source === null) return messageForCode('INSUFFICIENT_BALANCE')
  if (quote.eurAmount > limit.remainingToday) return transferLimitMessage(limit.dailyLimit)
  return null
}

// What the keypad lets the amount become: digits, at most one comma and 2 decimals.
// A currency without decimals (the yen, docs/api.md §12.1) never takes a comma.
const MAX_WHOLE_DIGITS = 7
const KEYPAD_AMOUNT: Record<0 | 2, RegExp> = {
  0: new RegExp(`^(0|[1-9]\\d{0,${MAX_WHOLE_DIGITS - 1}})$`),
  2: new RegExp(`^(0|[1-9]\\d{0,${MAX_WHOLE_DIGITS - 1}})(,\\d{0,2})?$`),
}

/**
 * The amount after one key of the numeric keypad: a digit, «,» or «⌫» (backspace).
 * A key that would make a wrong amount (a second comma, a third decimal) is ignored.
 * With `decimals: 0` (whole minor units) a comma is never valid.
 */
export function pressAmountKey(amount: string, key: string, decimals: 0 | 2 = 2): string {
  if (key === '⌫') return amount.slice(0, -1)
  if (key === ',' && amount === '' && decimals === 2) return '0,'
  const next = amount === '0' && /\d/.test(key) ? key : amount + key
  return KEYPAD_AMOUNT[decimals].test(next) ? next : amount
}
