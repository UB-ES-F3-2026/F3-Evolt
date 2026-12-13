// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import type { ApiErrorCode } from '@/models/apiError'
import { fromApiMovement } from '@/models/movement'
import { fromApiSubaccounts, type CurrencyCode, type Subaccount } from '@/models/currency'
import { formatCents, formatSignedCents } from '@/models/money'
import { mockBalance, mockHome, mockMovements, mockSetMovementCategory } from './index'
import { mockExchangeQuote, mockPostExchange } from './exchange'
import { mockAddSubaccount, mockSubaccountMovements, mockSetSubaccountBalance, mockSubaccounts } from './currencies'
import { setMockCurrentUser } from './mockUser'
import { PREMIUM_MONTHLY_LIMIT, setMockPremium } from './premium'

// The mock keeps its state for the whole file, like `npm run dev` keeps it until a reload.
// The tests that exchange money are therefore written in order.

/** The untrusted body the mock receives, exactly as the service forwards it (§12.7). */
type ExchangeBody = Parameters<typeof mockPostExchange>[0]

/**
 * Test seed: opens one foreign sub-account per balance entry and writes its balance.
 * The EUR main account always exists, and its balance is read live from `mockBalance()`.
 */
function seedSubaccounts(balances: Partial<Record<CurrencyCode, number>>): void {
  for (const [code, balance] of Object.entries(balances) as [CurrencyCode, number][]) {
    mockAddSubaccount({ currency: code })
    mockSetSubaccountBalance(code, balance)
  }
}

/** The list as the service maps it, so it compares with the app shapes of `ExchangeResult`. */
function appSubaccounts(): Subaccount[] {
  return fromApiSubaccounts(mockSubaccounts().items)
}

seedSubaccounts({ USD: 31755 })

/**
 * Runs a rejected exchange and asserts the two invariants of «tot o res»: the error
 * code, and that neither the main account nor any sub-account moved.
 */
function expectRejected(body: ExchangeBody, code: ApiErrorCode): void {
  const before = { home: mockHome(), subaccounts: mockSubaccounts().items }

  expect(() => mockPostExchange(body)).toThrow(expect.objectContaining({ code }) as Error)

  expect(mockHome()).toEqual(before.home)
  expect(mockSubaccounts().items).toEqual(before.subaccounts)
}

describe('the seeded sub-accounts (US-27)', () => {
  it('starts with the EUR main account and 317,55 $ for the demo user', () => {
    expect(mockSubaccounts().items).toEqual([
      {
        id: 'main',
        currency: 'EUR',
        balance: 379521,
      },
      {
        id: 'sub-01',
        currency: 'USD',
        balance: 31755,
      },
    ])
  })

  it('reads the EUR balance from the main account, never from its own state', () => {
    expect(mockSubaccounts().items[0].balance).toBe(mockBalance())
  })
})

describe('mockPostExchange validations (§12.7 order, US-27)', () => {
  // Each case pins one step of the order and its code; the steps stop at the first error.
  it.each<{ case: string; body: ExchangeBody; code: ApiErrorCode }>([
    // 1. Body format (CV-17): a missing field, a currency that is not a string, and an
    //    amount that is not a strict JSON integer.
    {
      case: 'a body without amount (CV-17)',
      body: { fromCurrency: 'EUR', toCurrency: 'USD' },
      code: 'VALIDATION_ERROR',
    },
    {
      case: 'an amount sent as a string (CV-17)',
      body: { fromCurrency: 'EUR', toCurrency: 'USD', amount: '1000' },
      code: 'VALIDATION_ERROR',
    },
    {
      case: 'a non-integer amount (CV-17)',
      body: { fromCurrency: 'EUR', toCurrency: 'USD', amount: 10.5 },
      code: 'VALIDATION_ERROR',
    },
    {
      case: 'a currency sent as a number (CV-17)',
      body: { fromCurrency: 978, toCurrency: 'USD', amount: 1000 },
      code: 'VALIDATION_ERROR',
    },
    // 2. The pair goes before the amount: CV-18 sends EUR → EUR with 0.
    {
      case: 'the same currency with amount 0 (CV-18)',
      body: { fromCurrency: 'EUR', toCurrency: 'EUR', amount: 0 },
      code: 'SAME_CURRENCY',
    },
    // 3. A currency with no sub-account of this user, known code or not (CV-08).
    {
      case: 'a currency with no sub-account (CV-08)',
      body: { fromCurrency: 'EUR', toCurrency: 'GBP', amount: 1000 },
      code: 'SUBACCOUNT_NOT_FOUND',
    },
    {
      case: 'the code "BTC", outside the catalogue (CV-08)',
      body: { fromCurrency: 'EUR', toCurrency: 'BTC', amount: 1000 },
      code: 'SUBACCOUNT_NOT_FOUND',
    },
    // 3 before 4: an unowned pair with amount 0 reads SUBACCOUNT_NOT_FOUND, not INVALID_AMOUNT.
    {
      case: 'an unowned pair with amount 0 (CV-08 · CV-09)',
      body: { fromCurrency: 'GBP', toCurrency: 'USD', amount: 0 },
      code: 'SUBACCOUNT_NOT_FOUND',
    },
    // 4. Zero or negative on an owned pair (CV-09).
    {
      case: 'amount 0 (CV-09)',
      body: { fromCurrency: 'EUR', toCurrency: 'USD', amount: 0 },
      code: 'INVALID_AMOUNT',
    },
    {
      case: 'a negative amount (CV-09)',
      body: { fromCurrency: 'EUR', toCurrency: 'USD', amount: -100 },
      code: 'INVALID_AMOUNT',
    },
    // 5 and 6, on an owned pair with a positive amount (CV-10, CV-12).
    {
      case: '0,01 $ to euros (CV-10)',
      body: { fromCurrency: 'USD', toCurrency: 'EUR', amount: 1 },
      code: 'AMOUNT_TOO_SMALL',
    },
    {
      case: 'the whole balance, without room for the commission (CV-12)',
      body: { fromCurrency: 'EUR', toCurrency: 'USD', amount: 379521 },
      code: 'INSUFFICIENT_BALANCE',
    },
  ])('rejects $case with $code and changes nothing (US-27)', ({ body, code }) => {
    expectRejected(body, code)
  })
})

describe('mockPostExchange (§12.7 response, US-27)', () => {
  it('changes 100,00 € into 109,61 $, charging the 1,50 € commission to the main account', () => {
    const result = mockPostExchange({
      fromCurrency: 'EUR',
      toCurrency: 'USD',
      amount: 10000,
    })

    // CV-01: both accounts with their new balance, plus the figures already applied.
    // The main account pays amount + commission (10150), not the raw amount.
    expect(result).toEqual({
      from: {
        id: 'main',
        code: 'EUR',
        balance: 369371,
      },
      to: {
        id: 'sub-01',
        code: 'USD',
        balance: 42716,
      },
      amount: 10000,
      commission: 150,
      received: 10961,
      premium: null,
    })
    // The next read of the list reports the same two balances.
    expect(appSubaccounts()).toEqual([result.from, result.to])
  })

  it('shows «Canvi EUR → USD» first in home and in the list, as an expense', () => {
    const movement = mockHome().lastMovements[0]

    expect(movement.concept).toBe('Canvi EUR → USD')
    expect(movement.type).toBe('expense')
    // CT-22: an exchange has no category (§18.1), so it never appears under «Altres».
    expect(movement.category).toBeNull()
    // The total charge (amount + commission), shown with a minus sign in the row.
    expect(movement.amount).toBe(10150)
    expect(formatSignedCents(movement.amount, 'negative')).toBe(`−${formatCents(10150)}`)
  })

  it('refuses to save a category on the exchange movement, which has none (CT-22, §18.1)', () => {
    const movement = mockHome().lastMovements[0]

    expect(() => mockSetMovementCategory(movement.id, 'food')).toThrow(
      expect.objectContaining({ code: 'CATEGORY_NOT_ALLOWED' }) as Error,
    )
    expect(mockHome().lastMovements[0].category).toBeNull()
  })

  it('rejects an exchange just over the balance, leaving both balances unchanged', () => {
    // 369000 + 5535 of commission = 374535, which is 5164 minor units (51,64 €) over
    // the 369371 left after the exchange above.
    expectRejected({ fromCurrency: 'EUR', toCurrency: 'USD', amount: 369000 }, 'INSUFFICIENT_BALANCE')
  })

  it('changes 100,00 $ back into euros: the sub-account pays and the main account receives', () => {
    const result = mockPostExchange({
      fromCurrency: 'USD',
      toCurrency: 'EUR',
      amount: 10000,
    })

    // 10000 $ + 150 of commission (1,50 $) leaves 32566 $; 9123 minor units arrive in EUR.
    expect(result).toEqual({
      from: {
        id: 'sub-01',
        code: 'USD',
        balance: 32566,
      },
      to: {
        id: 'main',
        code: 'EUR',
        balance: 378494,
      },
      amount: 10000,
      commission: 150,
      received: 9123,
      premium: null,
    })
    expect(mockHome().lastMovements[0]).toMatchObject({
      concept: 'Canvi USD → EUR',
      type: 'income',
      amount: 9123,
    })
    // §12.8: the foreign side also gets its own movement, visible in its sub-account
    // history (§12.6) — the same concept, as an expense of the whole charge.
    expect(mockSubaccountMovements('sub-01').items[0]).toMatchObject({
      concept: 'Canvi USD → EUR',
      type: 'expense',
      amount: 10150,
    })
  })

  it('charges the 0,50 € minimum on a small amount (CV-05)', () => {
    // 1,5 % of 10,00 € would be 0,15 €, so the floor applies: 50 minor units.
    const result = mockPostExchange({
      fromCurrency: 'EUR',
      toCurrency: 'USD',
      amount: 1000,
    })

    expect(result.commission).toBe(50)
    expect(result.received).toBe(1096)
    expect(result.from.balance).toBe(377444)
    expect(result.to.balance).toBe(33662)
  })
})

describe('each account sees its own sub-accounts (US-27)', () => {
  it('an account without data has only the EUR sub-account, and the demo seed comes back on a user change', () => {
    setMockCurrentUser('buit@evolt.test')

    // Single sub-account: the «Canviar» screen has nothing to exchange with.
    expect(mockSubaccounts().items).toEqual([
      { id: 'main', currency: 'EUR', balance: 0 },
    ])

    setMockCurrentUser(null)

    // The demo reset yields the EUR-only default seed (US-25); re-seed US-27's demo state
    // so the post-conditions of this file stay stable.
    expect(mockSubaccounts().items).toEqual([
      {
        id: 'main',
        currency: 'EUR',
        balance: 379521,
      },
    ])
    seedSubaccounts({ USD: 31755 })
  })
})

describe('the commission is charged in the source currency (§12.7)', () => {
  it('charges 1,5 % of 10.000 ¥ → 150 ¥, above the 88 ¥ minimum', () => {
    seedSubaccounts({ JPY: 100000 })

    const result = mockPostExchange({
      fromCurrency: 'JPY',
      toCurrency: 'EUR',
      amount: 10000,
    })

    // max(arrodonir(10000 × 150 / 10000), mínim[JPY]) = max(150, 88) = 150.
    expect(result.commission).toBe(150)
    expect(result.received).toBe(5700)
    // The foreign sub-account pays amount + commission; the main account receives `received`.
    expect(result.from).toEqual({
      id: 'sub-02',
      code: 'JPY',
      balance: 89850,
    })
    expect(result.to).toEqual({
      id: 'main',
      code: 'EUR',
      balance: 385221,
    })
    expect(appSubaccounts()).toContainEqual(result.from)
  })
})

describe('the premium client (§21.7, US-42)', () => {
  beforeEach(() => {
    // Going through another account runs the mocks' start-up again, exactly like a
    // logout and a login do: a fresh seed and, through `onMockUserChange`, the
    // standard premium state every test of this block turns on itself.
    setMockCurrentUser('buit@evolt.test')
    setMockCurrentUser(null)
    seedSubaccounts({ USD: 31755 })
  })

  it('PM-09: a premium quote under the monthly limit has no commission and shows the room left (§21.8)', () => {
    setMockPremium(true)

    expect(mockExchangeQuote({ fromCurrency: 'EUR', toCurrency: 'USD', amount: 15000 })).toEqual({
      amount: 15000,
      commission: 0,
      charge: 15000,
      received: 16442,
      premium: { monthlyLimit: PREMIUM_MONTHLY_LIMIT, remainingThisMonth: 485000, overLimit: 0 },
    })
  })

  it('PM-11: only the part of the exchange that passes the monthly limit pays commission', () => {
    setMockPremium(true, 490000)

    // 150,00 € pass the 1.000,00 € still free: the 50,00 € of over-limit pay the 1,5 % (0,75 €).
    expect(mockExchangeQuote({ fromCurrency: 'EUR', toCurrency: 'USD', amount: 15000 })).toEqual({
      amount: 15000,
      commission: 75,
      charge: 15075,
      received: 16442,
      premium: { monthlyLimit: PREMIUM_MONTHLY_LIMIT, remainingThisMonth: 0, overLimit: 5000 },
    })
  })

  it('PM-13: the euro side of an exchange from the euros carries fx with the received dollars, and its commission', () => {
    const result = mockPostExchange({ fromCurrency: 'EUR', toCurrency: 'USD', amount: 30000 })

    // 30.000,00 € → 328,84 $, with the 4,50 € commission charged inside the 304,50 €.
    expect(result).toEqual({
      from: { id: 'main', code: 'EUR', balance: 379521 - 30450 },
      to: { id: 'sub-01', code: 'USD', balance: 31755 + 32884 },
      amount: 30000,
      commission: 450,
      received: 32884,
      premium: null,
    })
    expect(mockHome().lastMovements[0]).toMatchObject({
      type: 'expense',
      amount: 30450,
      fx: { currency: 'USD', amount: 32884, rateBps: 9123 },
      commission: 450,
    })
  })

  it('US-42 AC-3, PM-09: a premium exchange under the limit is free, and the payment books the euros of the month', () => {
    setMockPremium(true)

    const result = mockPostExchange({ fromCurrency: 'EUR', toCurrency: 'USD', amount: 15000 })

    expect(result).toEqual({
      from: { id: 'main', code: 'EUR', balance: 379521 - 15000 },
      to: { id: 'sub-01', code: 'USD', balance: 31755 + 16442 },
      amount: 15000,
      commission: 0,
      received: 16442,
      premium: { monthlyLimit: PREMIUM_MONTHLY_LIMIT, remainingThisMonth: 485000, overLimit: 0 },
    })
    expect(mockHome().lastMovements[0]).toMatchObject({
      type: 'expense',
      amount: 15000,
      commission: 0,
      fx: { currency: 'USD', amount: 16442, rateBps: 9123 },
    })
    // The 150,00 € are booked against the month: the next quote has less room left.
    expect(mockExchangeQuote({ fromCurrency: 'EUR', toCurrency: 'USD', amount: 1000 }).premium).toEqual({
      monthlyLimit: PREMIUM_MONTHLY_LIMIT,
      remainingThisMonth: 484000,
      overLimit: 0,
    })
  })

  it('PM-13: the euro income of an exchange into the euros carries fx but no commission', () => {
    const result = mockPostExchange({ fromCurrency: 'USD', toCurrency: 'EUR', amount: 20000 })

    // 20.000 $ (with the 3,00 $ commission paid by the sub-account) arrive as 182,46 €.
    expect(result).toEqual({
      from: { id: 'sub-01', code: 'USD', balance: 31755 - 20300 },
      to: { id: 'main', code: 'EUR', balance: 379521 + 18246 },
      amount: 20000,
      commission: 300,
      received: 18246,
      premium: null,
    })
    // The euro movement is the DESTINATION: `fx` names the dollars that left, and the
    // commission is absent — it was paid in the source currency, not in euros.
    const income = mockMovements().items[0]
    expect(income).toMatchObject({
      type: 'income',
      amount: 18246,
      fx: { currency: 'USD', amount: 20000, rateBps: 9123 },
    })
    expect('commission' in income).toBe(false)
    expect(fromApiMovement(income)).toMatchObject({ fx: income.fx ?? null, commission: null })
  })

  it('§21.7: a foreign-origin exchange books its euros against the month too', () => {
    setMockPremium(true)

    mockPostExchange({ fromCurrency: 'USD', toCurrency: 'EUR', amount: 20000 })

    // 20.000 $ are 182,46 € for the monthly limit: the month is booked from the
    // dollars as well, so the next quote finds 480,75 € less room.
    expect(mockExchangeQuote({ fromCurrency: 'EUR', toCurrency: 'USD', amount: 1000 }).premium).toEqual({
      monthlyLimit: PREMIUM_MONTHLY_LIMIT,
      remainingThisMonth: 480754,
      overLimit: 0,
    })
  })
})
