import { describe, expect, it } from 'vitest'
import {
  CURRENCIES,
  eurosFromMinor,
  eurosFromMinorRoundedUp,
  formatCurrencyAmount,
  fromApiSubaccount,
  fromApiSubaccounts,
  fromApiSubaccountsList,
  isCurrencyCode,
  rateMinorFromBps,
  totalInEurosMinor,
  type SubaccountsJson,
} from './currency'

describe('totalInEurosMinor', () => {
  it('is 0 for an empty list', () => {
    expect(totalInEurosMinor([])).toBe(0)
  })

  it('converts nothing when a euro balance is 0', () => {
    expect(totalInEurosMinor([{ code: 'EUR', balance: 0 }])).toBe(0)
  })

  it('rounds every row on its own and then sums', () => {
    // EUR 125050 · 10000 / 10000 = 125050; USD 42716 → ⌊(42716·9123+5000)/10000⌋ = 38970;
    // JPY 1234 → ⌊(1234·5700+5000)/10000⌋ = 703. Total 125050 + 38970 + 703.
    expect(
      totalInEurosMinor([
        { code: 'EUR', balance: 125050 },
        { code: 'USD', balance: 42716 },
        { code: 'JPY', balance: 1234 },
      ]),
    ).toBe(164723)
  })

  it('differs from rounding the sum: two rows that only add up after rounding', () => {
    // USD 3 → ⌊(3·9123+5000)/10000⌋ = ⌊32369/10000⌋ = 3.
    // JPY 1 → ⌊(1·5700+5000)/10000⌋ = ⌊10700/10000⌋ = 1.
    const perRow = eurosFromMinor(3, 9123) + eurosFromMinor(1, 5700)
    // Rounding the sum instead: ⌊(3·9123 + 1·5700)/10000⌋ = ⌊33069/10000⌋ = 3.
    const roundedSum = Math.floor((3 * 9123 + 1 * 5700) / 10000)

    expect(perRow).toBe(4)
    expect(roundedSum).toBe(3)
    expect(totalInEurosMinor([{ code: 'USD', balance: 3 }, { code: 'JPY', balance: 1 }])).toBe(perRow)
    expect(totalInEurosMinor([{ code: 'USD', balance: 3 }, { code: 'JPY', balance: 1 }])).not.toBe(roundedSum)
  })
})

describe('eurosFromMinor', () => {
  it('converts minor units with the exact-.5 halves up', () => {
    expect(eurosFromMinor(5000, 9123)).toBe(4562) // ⌊(5000·9123+5000)/10000⌋
    expect(eurosFromMinor(50, 5700)).toBe(29) // raw 28.5 rounds up
    expect(eurosFromMinor(1, 5700)).toBe(1) // ⌊(1·5700+5000)/10000⌋
    expect(eurosFromMinor(1, 11680)).toBe(1) // ⌊(1·11680+5000)/10000⌋
  })
})

describe('eurosFromMinorRoundedUp', () => {
  it('converts a payment rounding UP, never a cent under (P162)', () => {
    // 10,00 $ are 912,3 ¢ → 913, the figure the backend test_pe08 expects.
    expect(eurosFromMinorRoundedUp(1000, 9123)).toBe(913)
    expect(eurosFromMinor(1000, 9123)).toBe(912) // the balance conversion keeps halves up
    // An exact conversion stays exact: no extra cent is invented.
    expect(eurosFromMinorRoundedUp(5000, 10000)).toBe(5000)
  })
})

describe('rateMinorFromBps', () => {
  it('rateMinorFromBps rounds one euro with the given rate, not the live table (US-42 criteri 5, §21.4)', () => {
    // Same values the row showed before the extraction: 1.000.000/9.123 ≈ 110,60 → 110.
    expect(rateMinorFromBps(9123)).toBe(110) // USD: «1 € = 1,10 $»
    expect(rateMinorFromBps(10000)).toBe(100) // EUR: «1 € = 1,00 €»
    expect(rateMinorFromBps(5700)).toBe(175) // JPY: «1 € = 175 ¥»
  })

  it('computes from the given bps even when no currency in §12.1 uses it', () => {
    // Nothing in CURRENCIES has rateBps 8000; 1.000.000/8.000 = 125 exactly —
    // proves the rate comes from the argument (a stored/quoted rate), not the table.
    expect(rateMinorFromBps(8000)).toBe(125)
  })
})

describe('formatCurrencyAmount', () => {
  it.each([
    ['USD', 31755, '317,55 $'],
    ['JPY', 1234, '1.234 ¥'],
    ['JPY', 7, '7 ¥'],
    ['GBP', 123455, '1.234,55 £'],
    ['CHF', 123455, '1.234,55 CHF'],
  ] as const)('shows %s %i as %j', (code, minor, text) => {
    expect(formatCurrencyAmount(minor, code)).toBe(text)
  })

  it('formats EUR through the shared cents formatter', () => {
    expect(formatCurrencyAmount(125050, 'EUR')).toMatch(/^1\.250,50\s€$/)
  })
})

describe('the closed list of currencies', () => {
  it('lists exactly the five codes, in order', () => {
    expect(CURRENCIES.map((currency) => currency.code)).toEqual(['EUR', 'USD', 'GBP', 'CHF', 'JPY'])
  })

  it('carries the agreed € rates and JPY without decimals', () => {
    expect(CURRENCIES.map((currency) => currency.rateBps)).toEqual([10000, 9123, 11680, 10355, 5700])
    expect(CURRENCIES[4]?.decimals).toBe(0)
  })

  it('accepts only exact codes', () => {
    expect(isCurrencyCode('USD')).toBe(true)
    expect(isCurrencyCode('usd')).toBe(false)
    expect(isCurrencyCode('AUD')).toBe(false)
  })
})

describe('fromApiSubaccounts', () => {
  it('maps known rows and drops unknown currencies', () => {
    expect(
      fromApiSubaccounts([
        { id: '1', currency: 'USD', balance: 31755 },
        { id: '2', currency: 'AUD', balance: 100 },
        { id: '3', currency: 'JPY', balance: 1234 },
      ]),
    ).toEqual([
      { id: '1', code: 'USD', balance: 31755 },
      { id: '3', code: 'JPY', balance: 1234 },
    ])
  })

  it('treats a missing list as empty', () => {
    expect(fromApiSubaccounts(null)).toEqual([])
    expect(fromApiSubaccounts(undefined)).toEqual([])
  })

  it('throws on a single row with an unknown currency', () => {
    expect(() => fromApiSubaccount({ id: '1', currency: 'AUD', balance: 100 })).toThrow()
  })
})

describe('fromApiSubaccountsList', () => {
  it('maps known rows, drops unknown currencies and keeps the server total', () => {
    expect(
      fromApiSubaccountsList({
        items: [
          { id: '1', currency: 'USD', balance: 31755 },
          { id: '2', currency: 'AUD', balance: 100 },
          { id: '3', currency: 'JPY', balance: 1234 },
        ],
        totalInEuros: 123456,
      }),
    ).toEqual({
      items: [
        { id: '1', code: 'USD', balance: 31755 },
        { id: '3', code: 'JPY', balance: 1234 },
      ],
      totalInEuros: 123456,
    })
  })

  it('passes totalInEuros through untouched: the server computes it (§12.3)', () => {
    // EUR 125050 + USD 42716 → 38970: the rows would sum to 164020…
    const rows = [
      { id: '1', currency: 'EUR', balance: 125050 },
      { id: '2', currency: 'USD', balance: 42716 },
    ]
    expect(totalInEurosMinor(fromApiSubaccounts(rows))).toBe(164020)
    // …but the server's own total wins, even when it does not match the rows.
    expect(fromApiSubaccountsList({ items: rows, totalInEuros: 999999 }).totalInEuros).toBe(999999)
  })

  it('treats a missing list as an empty one', () => {
    expect(fromApiSubaccountsList(null)).toEqual({ items: [], totalInEuros: 0 })
    expect(fromApiSubaccountsList(undefined)).toEqual({ items: [], totalInEuros: 0 })
  })

  it('throws when the answer carries no totalInEuros (§12.3 contract break)', () => {
    // The type says the total is there; a backend that omits it breaks §12.3.
    const body = { items: [{ id: '1', currency: 'USD', balance: 31755 }] }
    expect(() => fromApiSubaccountsList(body as unknown as SubaccountsJson)).toThrow(/totalInEuros/)
  })

  it('throws when totalInEuros is not a number', () => {
    const body = { items: [{ id: '1', currency: 'USD', balance: 31755 }], totalInEuros: '154020' }
    expect(() => fromApiSubaccountsList(body as unknown as SubaccountsJson)).toThrow(/totalInEuros/)
  })

  it.each([NaN, Infinity, 1.5])('throws when totalInEuros is not an integer (%p)', (total) => {
    // §12.3 declares the total an integer in euro cents: NaN, Infinity and 1.5 all break it.
    const body = { items: [{ id: '1', currency: 'USD', balance: 31755 }], totalInEuros: total }
    expect(() => fromApiSubaccountsList(body)).toThrow(/totalInEuros/)
  })
})
