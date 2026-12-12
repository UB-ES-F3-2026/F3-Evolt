import { describe, expect, it } from 'vitest'
import {
  budgetBarValueText,
  budgetBarWidth,
  budgetSubLine,
  fromApiBudget,
  fromApiBudgets,
  hasAmount,
  type Budget,
  type BudgetJson,
  type MonthBudgetsJson,
} from './budget'

const fingerprint: MonthBudgetsJson = {
  month: '2026-11',
  editable: true,
  items: [
    { category: 'food', amount: 28000, spent: 23810, percent: 85, level: 'warning' },
    { category: 'transport', amount: null, spent: 0, percent: null, level: null },
    { category: 'shopping', amount: 5000, spent: 4590, percent: 91, level: 'warning' },
    { category: 'home', amount: null, spent: 0, percent: null, level: null },
    { category: 'leisure', amount: 8000, spent: 9630, percent: 120, level: 'exceeded' },
    { category: 'other', amount: 900, spent: 1000, percent: 111, level: 'exceeded' },
  ],
}

const budget = (patch: Partial<Budget> = {}): Budget => ({
  category: 'food',
  amount: 28000,
  spent: 23810,
  percent: 85,
  level: 'warning',
  ...patch,
})

function plain(text: string): string {
  return text.replace(/[\u00a0\u202f]/g, ' ')
}

describe('fromApiBudgets (docs/api.md §18.6)', () => {
  it('keeps the six categories in the order the API sends them, with and without a budget', () => {
    const month = fromApiBudgets(fingerprint)

    expect(month.month).toBe('2026-11')
    expect(month.editable).toBe(true)
    expect(month.items.map((item) => item.category)).toEqual([
      'food',
      'transport',
      'shopping',
      'home',
      'leisure',
      'other',
    ])
    expect(month.items[0]).toEqual(budget())
    expect(month.items[1]).toEqual({
      category: 'transport',
      amount: null,
      spent: 0,
      percent: null,
      level: null,
    })
  })

  it('reads an unknown category as «other» and an unknown level as no level', () => {
    const mapped = fromApiBudget({
      category: 'bitcoin',
      amount: 1000,
      spent: 0,
      percent: 0,
      level: 'purple',
    })

    expect(mapped.category).toBe('other')
    expect(mapped.level).toBeNull()
  })

  it('keeps the flags of a month that cannot be edited (AC8)', () => {
    expect(fromApiBudgets({ ...fingerprint, editable: false }).editable).toBe(false)
  })
})

describe('hasAmount', () => {
  it('needs the three fields that paint a budget', () => {
    expect(hasAmount(budget())).toBe(true)
    expect(hasAmount(budget({ amount: null }))).toBe(false)
    expect(hasAmount(budget({ percent: null }))).toBe(false)
    expect(hasAmount(budget({ level: null }))).toBe(false)
  })
})

describe('budgetBarWidth (AC2)', () => {
  it('uses the API percent', () => {
    expect(budgetBarWidth(budget())).toBe(85)
    expect(budgetBarWidth(budget({ percent: 0 }))).toBe(0)
  })

  it('fills the bar when the budget is exceeded, and never goes over 100', () => {
    expect(budgetBarWidth(budget({ percent: 120 }))).toBe(100)
  })

  it('has no bar without a percent', () => {
    expect(budgetBarWidth(budget({ percent: null }))).toBe(0)
  })
})

describe('budgetBarValueText (AC2)', () => {
  it('reads the API percent as it is', () => {
    expect(budgetBarValueText(budget({ level: 'normal' }))).toBe('85 %')
    expect(budgetBarValueText(budget({ percent: 0 }))).toBe('0 %')
  })

  it('says «superat» instead of clamping the percent of an exceeded budget', () => {
    expect(budgetBarValueText(budget({ percent: 120, level: 'exceeded' }))).toBe('120 % · superat')
  })

  it('has no text without a percent', () => {
    expect(budgetBarValueText(budget({ percent: null, level: null }))).toBe('')
  })
})

describe('budgetSubLine (AC1, AC2 and AC5)', () => {
  it('says the API percent and what is left', () => {
    expect(plain(JSON.stringify(budgetSubLine(budget())))).toBe(
      JSON.stringify({ prefix: '85 % · et queden', amount: 4190 }),
    )
  })

  it('says «Has superat el pressupost en» with the exceeded amount', () => {
    expect(
      budgetSubLine(budget({ spent: 9630, amount: 8000, percent: 120, level: 'exceeded' })),
    ).toEqual({ prefix: 'Has superat el pressupost en', amount: 1630 })
  })

  it('still says what is left at exactly 100 % (a warning, not exceeded)', () => {
    expect(budgetSubLine(budget({ spent: 28000, percent: 100 }))).toEqual({
      prefix: '100 % · et queden',
      amount: 0,
    })
  })
})

describe('fromApiBudget with a malformed answer (S4)', () => {
  const base: BudgetJson = fingerprint.items[0]

  it('reads a non-integer amount as no amount', () => {
    expect(fromApiBudget({ ...base, amount: Number.NaN }).amount).toBeNull()
    expect(fromApiBudget({ ...base, amount: 10.5 }).amount).toBeNull()
  })

  it('reads a non-integer spent as 0', () => {
    expect(fromApiBudget({ ...base, spent: Number.NaN }).spent).toBe(0)
    expect(fromApiBudget({ ...base, spent: 10.5 }).spent).toBe(0)
  })

  it('never paints a bad percent: no bar, no «NaN %», no level', () => {
    const nan = fromApiBudget({ ...base, percent: Number.NaN })

    expect(nan.percent).toBeNull()
    expect(hasAmount(nan)).toBe(false)
    expect(budgetBarWidth(nan)).toBe(0)
    expect(nan.level).toBeNull()
    expect(fromApiBudget({ ...base, percent: Infinity }).percent).toBeNull()
    expect(fromApiBudget({ ...base, amount: null }).level).toBeNull()
  })

  it('builds a row that can never contain NaN', () => {
    const rows = [
      fromApiBudget({ ...base, amount: Number.NaN, spent: Number.NaN, percent: Number.NaN }),
      fromApiBudget({ ...base, amount: 10.5, spent: 10.5, percent: Infinity }),
      fromApiBudget({ ...base, amount: null, spent: Number.NaN, percent: Number.NaN }),
    ]

    for (const row of rows) {
      for (const value of Object.values(row)) {
        expect(typeof value !== 'number' || Number.isFinite(value)).toBe(true)
      }
      expect(budgetBarWidth(row)).not.toBeNaN()
      expect(budgetSubLine(row).amount).not.toBeNaN()
    }
  })
})
