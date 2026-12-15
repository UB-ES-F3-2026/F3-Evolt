// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mockBalance, mockHome, mockMovement, mockMovements } from './index'
import { fromApiMovement } from '@/models/movement'
import {
  mockAddSubaccount,
  mockSetSubaccountBalance,
  mockSubaccountMovements,
  mockSubaccounts,
} from './currencies'
import { setMockCurrentUser } from './mockUser'
import { PREMIUM_MONTHLY_LIMIT, setMockPremium } from './premium'
import { mockSendTransfer, mockTransferLimit, mockTransferQuote } from './transfers'

// Logged in as the user 1 of the seed. The mock keeps its state for the whole file, in order.
const DEMO = 'demo@evolt.test'

/**
 * Puts every mock back to the seed of the demo user: 3.795,21 €, no foreign sub-account
 * and nothing sent today. Going through another account runs the mocks' start-up again,
 * exactly like a logout and a login do in `npm run dev`.
 */
function resetMocks(): void {
  setMockCurrentUser('buit@evolt.test')
  setMockCurrentUser(null)
}

/** Opens the USD sub-account of the story and writes its balance (docs/proves-multidivisa.md, CV-01). */
function seedUsd(balanceMinor: number): void {
  mockAddSubaccount({ currency: 'USD' })
  mockSetSubaccountBalance('USD', balanceMinor)
}

/** Runs a rejected send and asserts the two invariants of «tot o res»: the code and nothing changed. */
function expectRejected(body: Parameters<typeof mockSendTransfer>[0], code: string): void {
  const before = { home: mockHome(), subaccounts: mockSubaccounts().items }

  expect(() => mockSendTransfer(body, DEMO)).toThrow(expect.objectContaining({ code }) as Error)

  expect(mockHome()).toEqual(before.home)
  expect(mockSubaccounts().items).toEqual(before.subaccounts)
}

describe('mockSendTransfer (docs/api.md §13.4)', () => {
  it.each([
    [{ toUserId: 'usr-02', amount: '20' }, 'VALIDATION_ERROR'],
    [{ toUserId: 'usr-02', amount: 2000, concept: 'x'.repeat(141) }, 'VALIDATION_ERROR'],
    [{ toUserId: 'usr-99', amount: 2000 }, 'RECIPIENT_NOT_FOUND'],
    [{ toUserId: 'usr-01', amount: 2000 }, 'SELF_TRANSFER'],
    [{ toUserId: 'usr-02', amount: 0 }, 'INVALID_AMOUNT'],
    [{ toUserId: 'usr-02', amount: 379522 }, 'INSUFFICIENT_BALANCE'],
    [{ toUserId: 'usr-02', amount: 100001 }, 'TRANSFER_LIMIT_EXCEEDED'],
  ])('EN-19…: rejects %j as %s and changes nothing', (body, code) => {
    const before = mockHome()

    expect(() => mockSendTransfer(body, DEMO)).toThrow(expect.objectContaining({ code }) as Error)

    expect(mockHome()).toEqual(before)
  })

  it('EN-01, EN-02, PD-17: sends 20,00 €, with the movement first in Inici and the origin account', () => {
    const result = mockSendTransfer({ toUserId: 'usr-02', amount: 2000, concept: 'El sopar de divendres' }, DEMO)

    expect(result.balance).toBe(377521)
    expect(result.recipient).toEqual({ id: 'usr-02', name: 'Usuari nou', username: 'buit' })
    expect(result.movement).toMatchObject({
      amount: 2000,
      concept: 'El sopar de divendres',
      type: 'expense',
      icon: 'transfer',
    })
    // §21.3: every answer carries `from`, also the euro send, so the response always has the same shape.
    expect(result.from).toEqual({ id: 'main', currency: 'EUR', balance: 377521, isMain: true, rateBps: 10000 })
    expect(mockHome().lastMovements[0].concept).toBe('El sopar de divendres')
  })

  it('EN-04: without a concept the movement says «Transferència enviada»', () => {
    expect(mockSendTransfer({ toUserId: 'usr-02', amount: 1000, concept: '   ' }, DEMO).movement).toMatchObject({
      concept: 'Transferència enviada',
    })
  })

  it('EN-12, EN-14, GET /api/transfers/limit: what was sent today counts for the limit', () => {
    expect(mockTransferLimit()).toEqual({ dailyLimit: 100000, remainingToday: 97000 })
    expect(() => mockSendTransfer({ toUserId: 'usr-02', amount: 97001 }, DEMO)).toThrow(
      expect.objectContaining({ code: 'TRANSFER_LIMIT_EXCEEDED', details: { remainingToday: 97000 } }) as Error,
    )
    expect(mockSendTransfer({ toUserId: 'usr-03', amount: 97000 }, DEMO).balance).toBe(mockBalance())
    expect(mockTransferLimit().remainingToday).toBe(0)
  })
})

describe('mockTransferQuote (§21.2)', () => {
  it('PD-01, PE-01: 150,00 $ the sub-account cannot pay, with the euros and the commission', () => {
    resetMocks()
    seedUsd(10961)

    expect(mockTransferQuote({ currency: 'USD', amount: 15000 })).toEqual({
      currency: 'USD',
      amount: 15000,
      rateBps: 9123,
      eurAmount: 13685,
      source: 'main',
      subaccountBalance: 10961,
      commission: 205,
      charge: 13890,
      premium: null,
    })
  })

  it('PD-01: 20,00 $ the sub-account pays, without commission', () => {
    resetMocks()
    seedUsd(10961)

    // The PD-01 row of docs/proves-multidivisa.md shows `commission: 50` for this quote, which
    // contradicts §21.1 («Comissió: Cap» from a sub-account). Like the backend, this follows
    // §21.1; the doc row is a known PO fix.
    expect(mockTransferQuote({ currency: 'USD', amount: 2000 })).toEqual({
      currency: 'USD',
      amount: 2000,
      rateBps: 9123,
      eurAmount: 1825,
      source: 'subaccount',
      subaccountBalance: 10961,
      commission: 0,
      charge: 1825,
      premium: null,
    })
  })

  it('PE-06: 4.000,00 $ the sub-account cannot pay, so the euros do', () => {
    resetMocks()
    // The main account of the mocks holds 3.795,21 €, so the charge of 4.000,00 $
    // (3.649,20 € + 54,74 € = 3.703,94 €) fits it; the backend seed holds 3.693,71 €,
    // the balance docs/proves-multidivisa.md PE-06 assumes.
    seedUsd(10961)

    const quote = mockTransferQuote({ currency: 'USD', amount: 400000 })

    expect(quote.eurAmount).toBe(364920)
    expect(quote.commission).toBe(5474)
    expect(quote.charge).toBe(370394)
    expect(quote.source).toBe('main')
  })

  it('a payment no account can pay at all → source null', () => {
    resetMocks()
    seedUsd(10961)

    // 5.000,00 $ in the USD sub-account's minor units — an amount no balance can pay.
    // The number repeats the euro premium limit by chance; it is not that limit.
    const quote = mockTransferQuote({ currency: 'USD', amount: 500000 })

    expect(quote.eurAmount).toBe(456150)
    expect(quote.commission).toBe(6842)
    expect(quote.charge).toBe(462992)
    expect(quote.source).toBeNull()
  })

  it('P163: an explicit source quotes for that origin and is never auto-changed', () => {
    resetMocks()
    seedUsd(10961)

    // The sub-account pays 20,00 $: the pinned origin and the auto-selection agree.
    const sub = mockTransferQuote({ currency: 'USD', amount: 2000, source: 'subaccount' })
    expect(sub.source).toBe('subaccount')
    expect(sub.commission).toBe(0)
    expect(sub.charge).toBe(1825)

    // Pinned to the euros, the same 20,00 $ carry the commission even though the
    // sub-account could pay: the figures are the requested origin's (§21.2, P163).
    const main = mockTransferQuote({ currency: 'USD', amount: 2000, source: 'main' })
    expect(main.source).toBe('main')
    expect(main.commission).toBe(50)
    expect(main.charge).toBe(1875)

    // Pinned to the sub-account, 150,00 $ keep its figures even though it cannot pay:
    // the send refuses it then (§21.3-6); the quote never re-chooses the origin (P149).
    const shortSub = mockTransferQuote({ currency: 'USD', amount: 15000, source: 'subaccount' })
    expect(shortSub.source).toBe('subaccount')
    expect(shortSub.commission).toBe(0)
    expect(shortSub.charge).toBe(13685)
  })

  it('P163: a source outside §21.1 is a body fault', () => {
    resetMocks()
    seedUsd(10961)

    expect(() => mockTransferQuote({ currency: 'USD', amount: 2000, source: 'euros' })).toThrow(
      expect.objectContaining({ code: 'VALIDATION_ERROR' }) as Error,
    )
  })

  it('PD-10: without a sub-account in that currency the quote is not found', () => {
    resetMocks()

    expect(() => mockTransferQuote({ currency: 'USD', amount: 2000 })).toThrow(
      expect.objectContaining({ code: 'SUBACCOUNT_NOT_FOUND' }) as Error,
    )
  })

  it('§21.2: EUR, an unknown code, a missing code, a missing or a fractional amount are rejected', () => {
    resetMocks()
    seedUsd(10961)

    for (const params of [
      { currency: 'EUR', amount: 100 },
      { currency: 'BTC', amount: 100 },
      { amount: 100 },
      { currency: 'USD' },
      { currency: 'USD', amount: 10.5 },
      { currency: 'USD', amount: '100' },
    ]) {
      expect(() => mockTransferQuote(params)).toThrow(expect.objectContaining({ code: 'VALIDATION_ERROR' }) as Error)
    }
    // A whole zero passes the format and fails the amount (PD-12).
    expect(() => mockTransferQuote({ currency: 'USD', amount: 0 })).toThrow(
      expect.objectContaining({ code: 'INVALID_AMOUNT' }) as Error,
    )
  })
})

describe('mockSendTransfer with a currency (§21.3)', () => {
  it('PD-02: sends 20,00 $ from the sub-account, the euros untouched, and records its history entry', () => {
    resetMocks()
    seedUsd(10961)

    const result = mockSendTransfer(
      { toUserId: 'usr-05', amount: 2000, concept: 'Entrades del concert', currency: 'USD', source: 'subaccount' },
      DEMO,
    )

    expect(result.balance).toBe(mockBalance())
    expect(result.movement).toBeNull()
    expect(result.recipient).toEqual({ id: 'usr-05', name: 'Izan', username: 'izanfarreny47' })
    expect(result.from).toEqual({ id: 'sub-01', currency: 'USD', balance: 8961, isMain: false, rateBps: 9123 })
    // PD-03: the entry says who it went to, so the history shows «−20,00 $» with the name.
    expect(mockSubaccountMovements('sub-01').items[0]).toMatchObject({
      amount: 2000,
      concept: 'Entrades del concert',
      type: 'expense',
      counterparty: 'Izan',
    })
  })

  it('PD-07: 109,62 $ is more than the sub-account has and changes nothing', () => {
    resetMocks()
    seedUsd(10961)

    expect(() =>
      mockSendTransfer(
        { toUserId: 'usr-05', amount: 10962, currency: 'USD', source: 'subaccount' },
        DEMO,
      ),
    ).toThrow(
      expect.objectContaining({
        code: 'INSUFFICIENT_SUBACCOUNT_BALANCE',
        details: { currency: 'USD' },
      }) as Error,
    )
    expect(mockBalance()).toBe(379521)
    expect(mockSubaccounts().items.find((row) => row.currency === 'USD')?.balance).toBe(10961)
    expect(mockSubaccountMovements('sub-01').items).toEqual([])
  })

  it('PD-09, §21.5: the daily limit counts the euros the payment is worth', () => {
    resetMocks()
    seedUsd(10961)
    mockSendTransfer({ toUserId: 'usr-05', amount: 98000 }, DEMO)

    // 25,00 $ are 22,81 €, so they do not fit in the 20,00 € left today.
    expect(() =>
      mockSendTransfer({ toUserId: 'usr-05', amount: 2500, currency: 'USD', source: 'subaccount' }, DEMO),
    ).toThrow(
      expect.objectContaining({ code: 'TRANSFER_LIMIT_EXCEEDED', details: { remainingToday: 2000 } }) as Error,
    )
    // 21,92 $ are exactly 20,00 €: they fit, and the limit is spent.
    const exact = mockSendTransfer(
      { toUserId: 'usr-05', amount: 2192, currency: 'USD', source: 'subaccount' },
      DEMO,
    )
    expect(exact.from?.balance).toBe(8769)
    expect(mockTransferLimit().remainingToday).toBe(0)
  })

  it('PD-11: the new fields are checked with the body format', () => {
    resetMocks()
    seedUsd(10961)

    // Without `source` there is no origin; `EUR` accepts neither new field; `main` needs the charge.
    expectRejected({ toUserId: 'usr-05', amount: 2000, currency: 'USD' }, 'VALIDATION_ERROR')
    expectRejected({ toUserId: 'usr-05', amount: 2000, currency: 'USD', source: 'altre' }, 'VALIDATION_ERROR')
    expectRejected({ toUserId: 'usr-05', amount: 2000, currency: 'EUR', source: 'main' }, 'VALIDATION_ERROR')
    expectRejected({ toUserId: 'usr-05', amount: 2000, currency: 'USD', source: 'main' }, 'VALIDATION_ERROR')
    expectRejected({ toUserId: 'usr-05', amount: 2000, currency: 978, source: 'subaccount' }, 'VALIDATION_ERROR')
    // A charge is whole cents whichever the origin, so a malformed one is refused too (§21.3-1).
    expectRejected(
      { toUserId: 'usr-05', amount: 2000, currency: 'USD', source: 'subaccount', expectedCharge: 18.25 },
      'VALIDATION_ERROR',
    )
    expectRejected(
      { toUserId: 'usr-05', amount: 2000, currency: 'USD', source: 'main', expectedCharge: '1825' },
      'VALIDATION_ERROR',
    )
    // The server's PD-11 (test_transfers_currency.py): an impossible charge is a format
    // fault (422), not a QUOTE_CHANGED loop, and a blank currency never reaches the 404.
    expectRejected(
      { toUserId: 'usr-05', amount: 2000, currency: 'USD', source: 'main', expectedCharge: 0 },
      'VALIDATION_ERROR',
    )
    expectRejected(
      { toUserId: 'usr-05', amount: 2000, currency: 'USD', source: 'main', expectedCharge: -1 },
      'VALIDATION_ERROR',
    )
    expectRejected(
      { toUserId: 'usr-05', amount: 2000, currency: '  ', source: 'main', expectedCharge: 1875 },
      'VALIDATION_ERROR',
    )
  })

  it('PD-10, PD-13: an unknown or unowned currency is not found, and the self-transfer comes first', () => {
    resetMocks()

    expectRejected({ toUserId: 'usr-05', amount: 2000, currency: 'USD', source: 'subaccount' }, 'SUBACCOUNT_NOT_FOUND')
    expectRejected({ toUserId: 'usr-05', amount: 2000, currency: 'BTC', source: 'subaccount' }, 'SUBACCOUNT_NOT_FOUND')
    expectRejected({ toUserId: 'usr-01', amount: 2000, currency: 'BTC', source: 'subaccount' }, 'SELF_TRANSFER')
  })

  it('PD-12: zero from the sub-account is an invalid amount', () => {
    resetMocks()
    seedUsd(10961)

    expectRejected({ toUserId: 'usr-05', amount: 0, currency: 'USD', source: 'subaccount' }, 'INVALID_AMOUNT')
  })

  it('PE-05, §21.3-8: a stale charge answers the fresh quote re-quoted for the confirmed origin', () => {
    resetMocks()
    seedUsd(10961)

    // The sub-account can pay the 20,00 $, so an auto quote would answer `subaccount` with
    // no commission (charge 1.825 ¢). The confirmed origin is the euros, whose fresh quote
    // charges 1.875 ¢: the mismatch `1875 ≠ 1800` is what triggers QUOTE_CHANGED.
    expect(() =>
      mockSendTransfer(
        { toUserId: 'usr-05', amount: 2000, currency: 'USD', source: 'main', expectedCharge: 1800 },
        DEMO,
      ),
    ).toThrow(
      expect.objectContaining({
        code: 'QUOTE_CHANGED',
        message: "El tipus de canvi ha canviat. Revisa l'import.",
        // Re-quoted for the confirmed origin (P149), never auto-chosen again: the
        // sub-account could pay the 20,00 $, so the auto quote would differ in source,
        // commission and charge.
        details: {
          quote: {
            currency: 'USD',
            amount: 2000,
            rateBps: 9123,
            eurAmount: 1825,
            source: 'main',
            subaccountBalance: 10961,
            commission: 50,
            charge: 1875,
            premium: null,
          },
        },
      }) as Error,
    )
    expect(mockBalance()).toBe(379521)
    expect(mockSubaccounts().items.find((row) => row.currency === 'USD')?.balance).toBe(10961)
  })

  it('PE-08, P162: from the euros it takes the charge and answers the main account', () => {
    resetMocks()
    seedUsd(10961)

    // 10,00 $ are 9,13 € (rounded up, P162), so the commission is the 0,50 € floor
    // and the charge 9,63 €.
    const result = mockSendTransfer(
      { toUserId: 'usr-05', amount: 1000, currency: 'USD', source: 'main', expectedCharge: 963 },
      DEMO,
    )

    expect(result.balance).toBe(379521 - 963)
    expect(result.movement).toMatchObject({ amount: 963, type: 'expense', icon: 'transfer' })
    expect(result.from).toEqual({ id: 'main', currency: 'EUR', balance: 378558, isMain: true, rateBps: 10000 })
    // The sub-account was not touched: the server never switches the origin (P149).
    expect(mockSubaccounts().items.find((row) => row.currency === 'USD')?.balance).toBe(10961)
    // §21.5: only the 9,13 € count for the daily limit, without the commission.
    expect(mockTransferLimit().remainingToday).toBe(100000 - 913)
  })

  it('P162: from the sub-account 10,00 $ book 912 ¢ (§12.1\'s half-up), not the 913 ¢ of the euro charge', () => {
    resetMocks()
    seedUsd(10961)

    // The two rounding rules are on purpose (P162): the euro charge is the CEILING of
    // the conversion (10,00 $ → 913 ¢) and a sub-account payment keeps §12.1's half-up
    // (10,00 $ → 912 ¢), because there the payer hands over the exact foreign amount.
    // The backend rounds the same way per origin: do not "unify" them back.
    const result = mockSendTransfer(
      { toUserId: 'usr-05', amount: 1000, currency: 'USD', source: 'subaccount' },
      DEMO,
    )

    // The sub-account pays the 10,00 $ and the euros do not move.
    expect(result.from).toEqual({ id: 'sub-01', currency: 'USD', balance: 9961, isMain: false, rateBps: 9123 })
    expect(result.balance).toBe(mockBalance())
    expect(result.movement).toBeNull()
    // §21.5: this origin's own figure limits the day — 912 ¢, not the 913 ¢ of the
    // euro charge.
    expect(mockTransferLimit().remainingToday).toBe(100000 - 912)
  })

  it('P162: the daily-limit check uses each origin\'s own figure', () => {
    resetMocks()
    seedUsd(10961)

    // 990,88 € sent today leave 9,12 €: a 10,00 $ payment from the sub-account is
    // exactly 9,12 € (P162's half-up) and fits, while from the euros it would be
    // 9,13 € (the ceiling) and would not.
    mockSendTransfer({ toUserId: 'usr-05', amount: 99088 }, DEMO)
    expect(mockTransferLimit().remainingToday).toBe(912)

    expect(() =>
      mockSendTransfer(
        { toUserId: 'usr-05', amount: 1000, currency: 'USD', source: 'main', expectedCharge: 963 },
        DEMO,
      ),
    ).toThrow(
      expect.objectContaining({ code: 'TRANSFER_LIMIT_EXCEEDED', details: { remainingToday: 912 } }) as Error,
    )

    const fromSub = mockSendTransfer(
      { toUserId: 'usr-05', amount: 1000, currency: 'USD', source: 'subaccount' },
      DEMO,
    )
    expect(fromSub.from?.balance).toBe(9961)
    expect(mockTransferLimit().remainingToday).toBe(0)
  })
})

describe('mockSendTransfer from the euros with the §21.4 fields (US-42)', () => {
  it('PE-02, AC-1: pays 150,00 $ from the euros, movement −138,90 € with its fx and commission', () => {
    resetMocks()
    seedUsd(10961)

    const result = mockSendTransfer(
      { toUserId: 'usr-05', amount: 15000, currency: 'USD', source: 'main', expectedCharge: 13890 },
      DEMO,
    )

    // 150,00 $ are 136,85 €, plus the 2,05 € commission of §21.1.
    expect(result.balance).toBe(379521 - 13890)
    expect(result.movement).toMatchObject({
      amount: 13890,
      type: 'expense',
      icon: 'transfer',
      fx: { currency: 'USD', amount: 15000, rateBps: 9123 },
      commission: 205,
    })
    expect(result.from).toEqual({ id: 'main', currency: 'EUR', balance: 365631, isMain: true, rateBps: 10000 })
    // The sub-account was not touched (P149).
    expect(mockSubaccounts().items.find((row) => row.currency === 'USD')?.balance).toBe(10961)
    // §21.5: the daily limit counts the 136,85 € without the commission.
    expect(mockTransferLimit().remainingToday).toBe(100000 - 13685)
  })

  it('PE-09, AC-5: the stored movement carries fx and commission, and a seed one still has neither', () => {
    resetMocks()
    seedUsd(10961)
    mockSendTransfer({ toUserId: 'usr-05', amount: 15000, currency: 'USD', source: 'main', expectedCharge: 13890 }, DEMO)

    // The movement of the payment is the newest of Inici and of the movements page:
    // `mov-31`, not the `mov-32` docs/proves-multidivisa.md PE-09 assumes — that row
    // runs after CV-01 has already added a movement.
    const paid = mockMovement('mov-31')
    expect(paid.fx).toEqual({ currency: 'USD', amount: 15000, rateBps: 9123 })
    expect(paid.commission).toBe(205)
    expect(mockHome().lastMovements[0]).toMatchObject({
      fx: { currency: 'USD', amount: 15000, rateBps: 9123 },
      commission: 205,
    })
    expect(mockMovements().items[0]).toMatchObject({ id: 'mov-31', commission: 205 })

    // A seed movement keeps answering without those keys, and the mapper reads them as null.
    const seed = mockMovement('mov-01')
    expect('fx' in seed).toBe(false)
    expect('commission' in seed).toBe(false)
    expect(fromApiMovement(seed)).toMatchObject({ fx: null, commission: null })
  })

  it('PE-06, AC-2: from the euros without enough balance nothing changes', () => {
    resetMocks()
    seedUsd(10961)

    // The main account holds 3.795,21 €, so 5.000,00 $ (4.561,50 € + 68,42 € = 4.629,92 €)
    // do not fit; the balance check of §21.3-6 refuses before the daily limit is reached.
    // (4.000,00 $ would fit the balance, so the task's original figures were unusable.)
    expectRejected(
      { toUserId: 'usr-05', amount: 500000, currency: 'USD', source: 'main', expectedCharge: 462992 },
      'INSUFFICIENT_BALANCE',
    )
  })
})

describe('the premium client (§21.7, US-29)', () => {
  it('US-42 AC-3, PM-09: a quote under the monthly limit has no commission, and the payment books the usage', () => {
    resetMocks()
    seedUsd(10961)
    setMockPremium(true)

    expect(mockTransferQuote({ currency: 'USD', amount: 15000 })).toEqual({
      currency: 'USD',
      amount: 15000,
      rateBps: 9123,
      eurAmount: 13685,
      source: 'main',
      subaccountBalance: 10961,
      commission: 0,
      charge: 13685,
      premium: { monthlyLimit: PREMIUM_MONTHLY_LIMIT, remainingThisMonth: 486315, overLimit: 0 },
    })

    const result = mockSendTransfer(
      { toUserId: 'usr-05', amount: 15000, currency: 'USD', source: 'main', expectedCharge: 13685 },
      DEMO,
    )

    expect(result.balance).toBe(379521 - 13685)
    expect(result.movement).toMatchObject({
      amount: 13685,
      commission: 0,
      fx: { currency: 'USD', amount: 15000, rateBps: 9123 },
    })
    // The 136,85 € are booked against the month: the next quote has less room left
    // (1,00 $ are 92 ¢ rounded up, P162).
    expect(mockTransferQuote({ currency: 'USD', amount: 100 }).premium).toEqual({
      monthlyLimit: PREMIUM_MONTHLY_LIMIT,
      remainingThisMonth: 486315 - 92,
      overLimit: 0,
    })
  })

  it('US-42 AC-3, PM-11: only the part of the payment that passes the monthly limit pays commission', () => {
    resetMocks()
    seedUsd(10961)
    setMockPremium(true, 490000)

    // 136,85 € pass the 1.000,00 € still free: the 36,85 € of over-limit pay the 1,5 % (0,55 €).
    expect(mockTransferQuote({ currency: 'USD', amount: 15000 })).toEqual({
      currency: 'USD',
      amount: 15000,
      rateBps: 9123,
      eurAmount: 13685,
      source: 'main',
      subaccountBalance: 10961,
      commission: 55,
      charge: 13740,
      premium: { monthlyLimit: PREMIUM_MONTHLY_LIMIT, remainingThisMonth: 0, overLimit: 3685 },
    })
  })

  it('PM-10, US-29: a payment from the sub-account books no premium usage', () => {
    resetMocks()
    seedUsd(10961)
    setMockPremium(true)

    expect(mockTransferQuote({ currency: 'USD', amount: 15000 }).premium).toEqual({
      monthlyLimit: PREMIUM_MONTHLY_LIMIT,
      remainingThisMonth: 486315,
      overLimit: 0,
    })

    const result = mockSendTransfer(
      { toUserId: 'usr-05', amount: 2000, currency: 'USD', source: 'subaccount' },
      DEMO,
    )
    expect(result.movement).toBeNull()

    // §21.7: only the euro-origin payment counts for the month, so the room left is untouched.
    expect(mockTransferQuote({ currency: 'USD', amount: 15000 }).premium).toEqual({
      monthlyLimit: PREMIUM_MONTHLY_LIMIT,
      remainingThisMonth: 486315,
      overLimit: 0,
    })
    // §21.5: the day, on the other hand, books this origin's figure (P162): 20,00 $ are
    // 1.825 ¢ from the sub-account.
    expect(mockTransferLimit().remainingToday).toBe(100000 - 1825)
  })
})
