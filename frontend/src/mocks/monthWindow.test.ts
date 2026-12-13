import { describe, expect, it } from 'vitest'
import { currentMadridMonth, monthsBefore } from '@/models/analysis'
import { MONTHS_AVAILABLE, monthOffset } from './monthWindow'

const current = currentMadridMonth()

function expectValidationError(action: () => unknown): void {
  let failure: unknown
  try {
    action()
  } catch (thrown) {
    failure = thrown
  }
  expect(failure).toMatchObject({ code: 'VALIDATION_ERROR' })
}

describe('monthOffset (P114)', () => {
  it('counts the current month as 0 and the oldest accepted one as 5', () => {
    expect(monthOffset(current)).toBe(0)
    expect(monthOffset(monthsBefore(current, MONTHS_AVAILABLE))).toBe(5)
  })

  it('rejects a future month, one 6 months back and a malformed one', () => {
    expectValidationError(() => monthOffset(monthsBefore(current, -1)))
    expectValidationError(() => monthOffset(monthsBefore(current, 6)))
    expectValidationError(() => monthOffset('2026-13'))
    expectValidationError(() => monthOffset('2026-1'))
    expectValidationError(() => monthOffset(''))
  })
})
