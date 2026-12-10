import { describe, expect, it } from 'vitest'
import { monthQuery } from './monthQuery'

describe('monthQuery (Q8)', () => {
  it('is empty when no month is fixed, so the backend answers the current one', () => {
    expect(monthQuery()).toBe('')
    expect(monthQuery(undefined)).toBe('')
  })

  it('asks for the month as a query string', () => {
    expect(monthQuery('2026-11')).toBe('?month=2026-11')
  })
})
