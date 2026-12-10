/**
 * The premium monthly state of the mocks (docs/api.md §21.7, US-29): one module
 * owns it so the «5.000,00 € sense comissió al mes» rule is written once and both
 * users of it — the transfer payment in a currency (§21.2/§21.3) and the exchange
 * (§12.7) — book onto the same counter. Both quotes and both writes go through
 * here, so a premium seed turning the state on makes the two screens agree.
 *
 * One known divergence: the exchange's «Continuar» preview judges the operation as a
 * standard client — `exchangePreview` adds the §12.7 commission before any API call, so a
 * premium client still inside the monthly limit can be told «No tens prou saldo» for a fee
 * the server would not charge; the confirmed summary answers with the server's premium
 * figures (0,00 € under the limit). The transfer screen has no such preview: it paints the
 * server's quote from the start.
 *
 * The frontend seed has no premium account yet (the backend's premium client is the
 * user 9 of §21.7, P159), so whoever is logged in starts standard: tests — and the
 * future seed task — call `setMockPremium(true)` to turn the state on.
 */

import { commissionSrcMinor, type PremiumQuoteJson } from '@/models/exchange'
import { madridDayKey } from './madridTime'
import { onMockUserChange } from './mockUser'

/** 5.000,00 € a natural Madrid month, in euro cents (§21.7). */
export const PREMIUM_MONTHLY_LIMIT = 500000

let premiumEnabled = false
let usedThisMonth = 0
/** The Madrid month the usage belongs to, `YYYY-MM`: a new month empties the counter. */
let usageMonthKey = madridMonthKey()
onMockUserChange(resetMockPremium)

function madridMonthKey(now: Date = new Date()): string {
  return madridDayKey(now).slice(0, 7)
}

/**
 * Turns the premium state on or off, with the usage already made this month. The
 * month key is stamped at `now` so usage booked in an earlier month does not
 * survive into the one the test (or the session) opens in.
 */
export function setMockPremium(enabled: boolean, usedThisMonth = 0, now: Date = new Date()): void {
  premiumEnabled = enabled
  setPremiumUsage(usedThisMonth, now)
}

/** Whether the logged-in client is premium, rolling the usage over if the month changed. */
export function mockIsPremium(now: Date = new Date()): boolean {
  rollOverIfNewMonth(now)
  return premiumEnabled
}

/**
 * The §21.7 figures of a euro amount for the premium client, «calculat com si es
 * pagués des dels euros»: what fits under the monthly limit is commission-free and
 * only the part that passes it pays the 1,5 % (with the 0,50 € floor). The
 * `remainingThisMonth` is what remains AFTER the operation, never below 0.
 */
export function mockPremiumQuote(
  eurAmount: number,
  now: Date = new Date(),
): { commission: number; premium: PremiumQuoteJson } {
  const remaining = mockPremiumRoom(now)
  if (eurAmount <= remaining) {
    return {
      commission: 0,
      premium: { monthlyLimit: PREMIUM_MONTHLY_LIMIT, remainingThisMonth: remaining - eurAmount, overLimit: 0 },
    }
  }
  const overLimit = eurAmount - remaining
  return {
    commission: commissionSrcMinor(overLimit, 'EUR'),
    premium: { monthlyLimit: PREMIUM_MONTHLY_LIMIT, remainingThisMonth: 0, overLimit },
  }
}

/**
 * The euro cents that still fit under the monthly limit BEFORE an operation (§21.7):
 * `500000 − usedThisMonth`, never below 0. Callers that must compute an over-limit
 * part in a currency other than the euro read the room directly, instead of
 * inverting the post-state `mockPremiumQuote` answers.
 */
export function mockPremiumRoom(now: Date = new Date()): number {
  rollOverIfNewMonth(now)
  return Math.max(0, PREMIUM_MONTHLY_LIMIT - usedThisMonth)
}

/**
 * Books a euro amount against the premium month. Only callers that already know the
 * operation counts (§21.7: the euro-origin payment, never the sub-account one) reach
 * here, so a standard client is a no-op.
 */
export function recordMockPremiumUsage(eurAmount: number, now: Date = new Date()): void {
  rollOverIfNewMonth(now)
  if (premiumEnabled) setPremiumUsage(usedThisMonth + eurAmount, now)
}

/** Back to the standard client with nothing used; the user-change hook calls it. */
export function resetMockPremium(now: Date = new Date()): void {
  premiumEnabled = false
  usedThisMonth = 0
  usageMonthKey = madridMonthKey(now)
}

/** Sets the usage counter of the Madrid month the usage was made in. */
function setPremiumUsage(amount: number, now: Date): void {
  usedThisMonth = amount
  usageMonthKey = madridMonthKey(now)
}

/**
 * Empties the counter when the Madrid month changed since the last use. The callers
 * re-read the state right after, so it answers nothing.
 */
function rollOverIfNewMonth(now: Date): void {
  if (usageMonthKey !== madridMonthKey(now)) {
    usedThisMonth = 0
    usageMonthKey = madridMonthKey(now)
  }
}
