// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { currentMadridMonth, monthsBefore } from '@/models/analysis'
import type { MovementCategory } from '@/models/movementCategory'
import { mockAnalysis } from './analysis'
import { mockBudgets, mockRemoveBudget, mockSaveBudget } from './budgets'
import { setMockCurrentUser } from './mockUser'

const current = currentMadridMonth()
const previous = monthsBefore(current, 1)

afterEach(() => {
  setMockCurrentUser(null)
})

function expectFailure(action: () => unknown, code: string): void {
  let failure: unknown
  try {
    action()
  } catch (thrown) {
    failure = thrown
  }
  expect(failure).toMatchObject({ code })
}

describe('mockBudgets (docs/api.md §18.6)', () => {
  it('answers the current month, editable, with the six categories in the order of §18.1', () => {
    const budgets = mockBudgets()

    expect(budgets.month).toBe(current)
    expect(budgets.editable).toBe(true)
    expect(budgets.items.map((item) => item.category)).toEqual([
      'food',
      'transport',
      'shopping',
      'home',
      'leisure',
      'other',
    ])
  })

  it('paints the example of the story: Menjar at 85 % (orange) and Oci exceeded', () => {
    const [, transport, shopping, , leisure, other] = mockBudgets().items

    expect(mockBudgets().items[0]).toEqual({
      category: 'food',
      amount: 28000,
      spent: 23810,
      percent: 85,
      level: 'warning',
    })
    expect(transport).toMatchObject({ amount: 10000, spent: 5800, percent: 58, level: 'normal' })
    expect(shopping).toEqual({ category: 'shopping', amount: null, spent: 0, percent: null, level: null })
    expect(leisure).toMatchObject({ amount: 8000, spent: 9630, percent: 120, level: 'exceeded' })
    expect(other).toMatchObject({ amount: null, spent: 4000 })
  })

  it('spends the same amount the analysis of that month shows', () => {
    for (const month of [current, previous, monthsBefore(current, 3)]) {
      const spent = new Map(mockBudgets(month).items.map((item) => [item.category, item.spent]))
      for (const category of mockAnalysis(month).categories) {
        expect(spent.get(category.category)).toBe(category.amount)
      }
    }
  })

  it('shows the budgets of a previous month but does not let it be edited (AC8)', () => {
    const budgets = mockBudgets(previous)

    expect(budgets.month).toBe(previous)
    expect(budgets.editable).toBe(false)
    // 250,60 € of a 250,00 € budget: the truncated percent says 100 and the level,
    // read from the exact amounts, already says «exceeded» (P117).
    expect(budgets.items[0]).toMatchObject({ amount: 25000, spent: 25060, percent: 100, level: 'exceeded' })
  })

  it.each(['2026-13', '2026-1', '', monthsBefore(current, 6), monthsBefore(current, -1)])(
    'rejects the month %j with VALIDATION_ERROR (P114)',
    (month) => {
      expectFailure(() => mockBudgets(month), 'VALIDATION_ERROR')
    },
  )
})

describe('mockSaveBudget (docs/api.md §18.7)', () => {
  it.each<[MovementCategory, number, string]>([
    // A category outside the closed list arrives from a bug, not from this screen:
    // the mock and the backend answer `VALIDATION_ERROR` all the same (§18.7).
    ['bitcoin' as MovementCategory, 1000, 'VALIDATION_ERROR'],
    ['food', 10.5, 'VALIDATION_ERROR'],
    ['food', 0, 'INVALID_AMOUNT'],
    ['food', -100, 'INVALID_AMOUNT'],
  ])('rejects %j / %j as %s and changes nothing', (category, amount, code) => {
    const before = mockBudgets()

    expectFailure(() => mockSaveBudget(category, amount), code)

    expect(mockBudgets()).toEqual(before)
  })

  it('puts a budget on a category that had none, and answers its new row', () => {
    const saved = mockSaveBudget('shopping', 5000)

    expect(saved).toEqual({ category: 'shopping', amount: 5000, spent: 0, percent: 0, level: 'normal' })
    expect(mockBudgets().items[2]).toMatchObject({ amount: 5000, percent: 0, level: 'normal' })
  })

  it('changes a budget that already existed, with no maximum (P115)', () => {
    const saved = mockSaveBudget('food', 999999)

    expect(saved).toMatchObject({ amount: 999999, spent: 23810, percent: 2, level: 'normal' })
    expect(mockBudgets().items[0].amount).toBe(999999)
  })

  it('moves the level with the exact amounts: from 80 % it is a warning', () => {
    // The spent amount of Menjar is fixed by the analysis mock (238,10 €): a 297,62 €
    // budget is already at 80 % and 297,63 € is not yet (P117).
    expect(mockSaveBudget('food', 29762).level).toBe('warning')
    expect(mockSaveBudget('food', 29763).level).toBe('normal')
  })
})

describe('mockRemoveBudget (docs/api.md §18.7)', () => {
  it('removes the budget and keeps the spent amount', () => {
    mockRemoveBudget('shopping')

    expect(mockBudgets().items[2]).toEqual({
      category: 'shopping',
      amount: null,
      spent: 0,
      percent: null,
      level: null,
    })
    expect(mockBudgets().items[0].spent).toBe(23810)
  })

  it('answers 200 when the category had no budget, and rejects one outside the list', () => {
    expect(() => mockRemoveBudget('other')).not.toThrow()
    expectFailure(() => mockRemoveBudget('bitcoin' as 'other'), 'VALIDATION_ERROR')
  })
})

describe('an account without data', () => {
  it('sees the six categories with no budget, and cannot edit a previous month', () => {
    setMockCurrentUser('buit@evolt.test')

    const budgets = mockBudgets()

    expect(budgets.items).toHaveLength(6)
    expect(budgets.items.every((item) => item.amount === null && item.spent === 0)).toBe(true)
    expect(mockBudgets(previous).editable).toBe(false)
  })

  it('does not see the demo budgets of a previous month (S1)', () => {
    setMockCurrentUser('buit@evolt.test')

    const budgets = mockBudgets(previous)

    expect(budgets.editable).toBe(false)
    expect(budgets.items.every((item) => item.amount === null && item.spent === 0)).toBe(true)
  })

  it('keeps a budget it saved when the month is read again (S1)', () => {
    setMockCurrentUser('buit@evolt.test')
    mockSaveBudget('shopping', 5000)

    // The write went to the account's own store: the next GET must still answer it and
    // not drop it along with the canned months it is not allowed to see.
    expect(mockBudgets().items[2]).toMatchObject({ amount: 5000, spent: 0, percent: 0, level: 'normal' })
    expect(mockBudgets().items[2].amount).toBe(5000)
  })

  it('sees no canned amount of a previous month, whatever it saves for its own (S1)', () => {
    // The demo account's previous month carries 250,00 € of «Menjar»…
    expect(mockBudgets(previous).items[0].amount).toBe(25000)

    setMockCurrentUser('buit@evolt.test')
    mockSaveBudget('food', 12345)

    // …and this one must see none of it: the demo gate stays on the canned months only.
    expect(mockBudgets(previous).items.every((item) => item.amount === null)).toBe(true)
    expect(mockBudgets(previous).items[0].amount).toBeNull()
  })
})
