/**
 * The window of months the analysis mocks answer (P114): the current Madrid month and
 * the 5 before it, with the same VALIDATION_ERROR out of that range as the backend.
 * One owner for the rule, so the two mocks cannot drift (AGENTS §2.6).
 */

import type { ApiError } from '@/models/apiError'
import { currentMadridMonth } from '@/models/analysis'
import { mockError } from './index'

const MONTH_FORMAT = /^\d{4}-(0[1-9]|1[0-2])$/

/** The current month plus the 5 before it (P114), same constant as the backend. */
export const MONTHS_AVAILABLE = 5

/**
 * Distance in months from `requested` to `current` (0 = the current month, 5 = the
 * oldest one that can be asked for). A malformed, future or too-old month is a
 * VALIDATION_ERROR, like the backend.
 */
export function monthOffset(requested: string, current: string = currentMadridMonth()): number {
  if (!MONTH_FORMAT.test(requested)) throw mockValidationError()
  const offset = monthIndex(current) - monthIndex(requested)
  if (offset < 0 || offset > MONTHS_AVAILABLE) throw mockValidationError()
  return offset
}

/** Year and month as one number, so the distance between two months is a subtraction. */
function monthIndex(month: string): number {
  const [year, number] = month.split('-').map(Number)
  return year * 12 + number - 1
}

/** The contract's VALIDATION_ERROR (§5), as every mock answers a bad request. */
export function mockValidationError(): ApiError {
  return mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
}
