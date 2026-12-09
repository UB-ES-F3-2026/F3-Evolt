import { describe, expect, it } from 'vitest'
import {
  categorySubLine,
  currentMadridMonth,
  fromApiAnalysis,
  monthLabel,
  monthNameLower,
  monthRange,
  monthsBefore,
  variationLine,
  type AnalysisJson,
} from './analysis'

const MINUS = '\u2212'

describe('month helpers (docs/api.md §18.5)', () => {
  it('labels a month with the Catalan name of the fixed list', () => {
    expect(monthLabel('2026-11')).toBe('Novembre 2026')
    expect(monthLabel('2026-01')).toBe('Gener 2026')
    expect(monthLabel('2026-03')).toBe('Març 2026')
  })

  it('writes the month in lowercase inside a sentence', () => {
    expect(monthNameLower('2026-10')).toBe('octubre')
    expect(monthNameLower('2026-03')).toBe('març')
  })

  it('steps back and forward, crossing the year', () => {
    expect(monthsBefore('2026-01', 1)).toBe('2025-12')
    expect(monthsBefore('2026-11', 5)).toBe('2026-06')
    expect(monthsBefore('2026-12', -1)).toBe('2027-01')
    expect(monthsBefore('2026-03', 0)).toBe('2026-03')
  })

  it('gives the first and last day, February 2024 included', () => {
    expect(monthRange('2026-10')).toEqual({ from: '2026-10-01', to: '2026-10-31' })
    expect(monthRange('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' })
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
  })

  it('takes the month of the Madrid calendar, not UTC', () => {
    expect(currentMadridMonth()).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/)
    // 23:30 UTC on 31 October is already 1 November in Madrid.
    expect(currentMadridMonth(new Date('2026-10-31T23:30:00Z'))).toBe('2026-11')
    expect(currentMadridMonth(new Date('2026-11-15T12:00:00Z'))).toBe('2026-11')
  })
})

describe('variationLine (US-34)', () => {
  it('AC7 · the previous month had no expenses', () => {
    expect(variationLine(null, '2026-10')).toEqual({
      text: 'Sense despeses a octubre',
      kind: 'none',
    })
  })

  it('AC3 · the same as the previous month', () => {
    expect(variationLine(0, '2026-08')).toEqual({ text: 'Igual que a agost', kind: 'same' })
  })

  it('AC3 · more spending, with the plus sign', () => {
    expect(variationLine(8, '2026-10')).toEqual({
      text: '+8 % respecte a octubre',
      kind: 'more',
    })
  })

  it('AC3 · less spending, with the U+2212 minus of the mockup', () => {
    expect(variationLine(-5, '2026-10')).toEqual({
      text: `${MINUS}5 % respecte a octubre`,
      kind: 'less',
    })
  })
})

describe('categorySubLine (US-34)', () => {
  it('shows only the weight when there is no variation to compare (PO, 29/11)', () => {
    expect(categorySubLine(7, null, '2026-10')).toBe('7 %')
  })

  it('shows the lowercase «igual» of the mockup', () => {
    expect(categorySubLine(29, 0, '2026-10')).toBe('29 % · igual que a octubre')
  })

  it('shows the signed variation, with U+2212 when spending fell', () => {
    expect(categorySubLine(39, -5, '2026-10')).toBe(`39 % · ${MINUS}5 % respecte a octubre`)
    expect(categorySubLine(16, 32, '2026-10')).toBe('16 % · +32 % respecte a octubre')
  })
})

describe('fromApiAnalysis', () => {
  it('keeps the numbers the API sent and maps an unknown category to other', () => {
    const json: AnalysisJson = {
      month: '2026-11',
      previousMonth: '2026-10',
      isCurrentMonth: true,
      isOldestMonth: false,
      total: 1000,
      changePercent: 8,
      categories: [
        { category: 'food', amount: 700, percentOfTotal: 70, changePercent: -5 },
        { category: 'pets', amount: 300, percentOfTotal: 30, changePercent: null },
      ],
    }

    expect(fromApiAnalysis(json)).toEqual({
      month: '2026-11',
      previousMonth: '2026-10',
      isCurrentMonth: true,
      isOldestMonth: false,
      total: 1000,
      changePercent: 8,
      categories: [
        { category: 'food', amount: 700, percentOfTotal: 70, changePercent: -5 },
        { category: 'other', amount: 300, percentOfTotal: 30, changePercent: null },
      ],
    })
  })
})
