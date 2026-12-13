import { beforeEach, describe, expect, it } from 'vitest'
import {
  PREMIUM_MONTHLY_LIMIT,
  mockIsPremium,
  mockPremiumQuote,
  recordMockPremiumUsage,
  resetMockPremium,
  setMockPremium,
} from './premium'

/**
 * Two reads one Madrid month apart: the last of 2026 and the first of 2027, both
 * at +01:00 (winter offset), so only the month key separates them.
 */
const DEC_31 = new Date('2026-12-31T23:30:00+01:00')
const JAN_1 = new Date('2027-01-01T00:30:00+01:00')

beforeEach(() => {
  setMockPremium(false)
  resetMockPremium()
})

describe('the premium state of the mocks (docs/api.md §21.7, US-29)', () => {
  it('starts standard, and reset brings the standard client back (the seed has no premium account yet)', () => {
    expect(mockIsPremium()).toBe(false)

    setMockPremium(true)
    expect(mockIsPremium()).toBe(true)

    resetMockPremium()
    expect(mockIsPremium()).toBe(false)
  })

  it('PM-09: a quote under the monthly limit is free and shows the room the operation leaves', () => {
    setMockPremium(true)

    expect(mockPremiumQuote(13685)).toEqual({
      commission: 0,
      premium: { monthlyLimit: PREMIUM_MONTHLY_LIMIT, remainingThisMonth: 486315, overLimit: 0 },
    })
  })

  it('PM-11: only the part of the amount that passes the monthly limit pays the 1,5 %', () => {
    setMockPremium(true, 490000)

    // 136,85 € pass the 1.000,00 € still free: the 36,85 € of over-limit pay 0,55 €.
    expect(mockPremiumQuote(13685)).toEqual({
      commission: 55,
      premium: { monthlyLimit: PREMIUM_MONTHLY_LIMIT, remainingThisMonth: 0, overLimit: 3685 },
    })
  })

  it('recordMockPremiumUsage books the euros of the month for the premium client, and is a no-op for the standard one', () => {
    // Standard: nothing is booked, so the quote of the same amount reads a fresh month.
    recordMockPremiumUsage(13685)
    expect(mockPremiumQuote(13685).premium).toEqual({
      monthlyLimit: PREMIUM_MONTHLY_LIMIT,
      remainingThisMonth: 486315,
      overLimit: 0,
    })

    // Premium: the 136,85 € are booked, so the same quote finds the month 273,70 € smaller.
    setMockPremium(true)
    recordMockPremiumUsage(13685)
    expect(mockPremiumQuote(13685).premium).toEqual({
      monthlyLimit: PREMIUM_MONTHLY_LIMIT,
      remainingThisMonth: 472630,
      overLimit: 0,
    })
  })

  it('the monthly limit restarts on the Madrid month change (§21.7): usage booked on 31-12 is gone on 01-01, kept inside the month', () => {
    // `now` stamps the month key at 31-12 directly, so no booking call is needed.
    setMockPremium(true, 13685, DEC_31)

    // Still December in Madrid: the usage is counted, the month is 273,70 € smaller.
    expect(mockPremiumQuote(13685, DEC_31).premium).toEqual({
      monthlyLimit: PREMIUM_MONTHLY_LIMIT,
      remainingThisMonth: 472630,
      overLimit: 0,
    })

    // Past midnight into January: the counter is empty again, so the room is the fresh
    // 486,315 and the client is still premium.
    expect(mockIsPremium(JAN_1)).toBe(true)
    expect(mockPremiumQuote(13685, JAN_1).premium).toEqual({
      monthlyLimit: PREMIUM_MONTHLY_LIMIT,
      remainingThisMonth: 486315,
      overLimit: 0,
    })
  })
})
