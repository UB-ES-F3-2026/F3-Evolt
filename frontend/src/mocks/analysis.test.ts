// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { currentMadridMonth, monthsBefore } from '@/models/analysis'
import { mockAnalysis } from './analysis'
import { setMockCurrentUser } from './mockUser'

const current = currentMadridMonth()

afterEach(() => {
  setMockCurrentUser(null)
})

function expectValidationError(action: () => unknown) {
  let failure: unknown
  try {
    action()
  } catch (thrown) {
    failure = thrown
  }
  expect(failure).toMatchObject({ code: 'VALIDATION_ERROR' })
}

describe('mockAnalysis (docs/api.md §18.5)', () => {
  it('answers the current month by default, with the first and last flags', () => {
    const analysis = mockAnalysis()

    expect(analysis.month).toBe(current)
    expect(analysis.previousMonth).toBe(monthsBefore(current, 1))
    expect(analysis.isCurrentMonth).toBe(true)
    expect(analysis.isOldestMonth).toBe(false)
    expect(analysis.categories.length).toBeGreaterThan(0)
    // Biggest amount first, as the API sorts them.
    const amounts = analysis.categories.map((category) => category.amount)
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a))
  })

  it('flags the oldest month that can be asked for', () => {
    const analysis = mockAnalysis(monthsBefore(current, 5))

    expect(analysis.isCurrentMonth).toBe(false)
    expect(analysis.isOldestMonth).toBe(true)
  })

  it('AC3 · two months back there is a month with the same total as the one before', () => {
    const twoBack = mockAnalysis(monthsBefore(current, 2))

    expect(twoBack.total).toBe(52000)
    expect(twoBack.changePercent).toBe(0)
  })

  it('AC7 · three months back has no variation because the month before was empty', () => {
    const threeBack = mockAnalysis(monthsBefore(current, 3))

    expect(threeBack.total).toBe(52000)
    expect(threeBack.changePercent).toBeNull()
    expect(threeBack.categories.every((category) => category.changePercent === null)).toBe(true)
  })

  it('varies each category against the same category one month older', () => {
    const oneBack = mockAnalysis(monthsBefore(current, 1))
    const now = mockAnalysis(current)

    expect(oneBack.categories.find((category) => category.category === 'home')?.changePercent).toBe(-40)
    expect(oneBack.categories.find((category) => category.category === 'food')?.changePercent).toBe(109)
    expect(oneBack.categories.find((category) => category.category === 'leisure')?.changePercent).toBeNull()
    expect(oneBack.categories.find((category) => category.category === 'transport')?.changePercent).toBeNull()
    // Offset 0 against offset 1: `other` has no month-older amount to vary against.
    expect(now.categories.find((category) => category.category === 'leisure')?.changePercent).toBe(34)
    expect(now.categories.find((category) => category.category === 'food')?.changePercent).toBe(-5)
    expect(now.categories.find((category) => category.category === 'other')?.changePercent).toBeNull()
    expect(now.changePercent).toBe(8)
  })

  it('AC6 · four and five months back are the empty state', () => {
    for (const offset of [4, 5]) {
      const analysis = mockAnalysis(monthsBefore(current, offset))
      expect(analysis.total).toBe(0)
      expect(analysis.changePercent).toBeNull()
      expect(analysis.categories).toEqual([])
    }
  })

  it('rejects a future month, one older than the range, and a bad format', () => {
    expectValidationError(() => mockAnalysis(monthsBefore(current, -1)))
    expectValidationError(() => mockAnalysis(monthsBefore(current, 6)))
    expectValidationError(() => mockAnalysis('2026-13'))
    expectValidationError(() => mockAnalysis('2026-1'))
    expectValidationError(() => mockAnalysis(''))
  })

  it('an account without data sees the empty state in every month', () => {
    setMockCurrentUser('buit@evolt.test')

    const analysis = mockAnalysis(current)

    expect(analysis.total).toBe(0)
    expect(analysis.categories).toEqual([])
  })
})
