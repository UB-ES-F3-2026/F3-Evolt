/**
 * GET /api/analysis for the mocks (US-34, docs/api.md §18.5): the current month and
 * the 5 before it, with the same `VALIDATION_ERROR` out of that range as the backend.
 * The canned amounts are the ones of the mockups US-34-analisi/buit; each
 * `changePercent` is derived from the previous month's canned amount, so the
 * sub-lines never contradict the bars.
 */

import type { AnalysisCategoryJson, AnalysisJson } from '@/models/analysis'
import type { ApiError } from '@/models/apiError'
import { currentMadridMonth, monthsBefore } from '@/models/analysis'
import { hasDemoData } from './seed'
import { mockError } from './index'
import { mockCurrentUser } from './mockUser'

const MONTH_FORMAT = /^\d{4}-(0[1-9]|1[0-2])$/

/** The current month plus the 5 before it (US-34, P114), same constant as the backend. */
const MONTHS_AVAILABLE = 5

interface CannedMonth {
  total: number
  changePercent: number | null
  categories: AnalysisCategoryJson[]
}

// offset 0 = current month … 5 = the oldest one that can be asked for.
// Offsets 2, 3 and 4 are the criteria of the story: equal total (AC3), no previous
// expenses (AC7) and no expenses at all (AC6).
const CANNED: Record<number, CannedMonth> = {
  0: {
    total: 61240,
    changePercent: 8,
    categories: [
      { category: 'food', amount: 23810, percentOfTotal: 39, changePercent: -5 },
      { category: 'home', amount: 18000, percentOfTotal: 29, changePercent: 0 },
      { category: 'leisure', amount: 9630, percentOfTotal: 16, changePercent: 34 },
      { category: 'transport', amount: 5800, percentOfTotal: 9, changePercent: -10 },
      { category: 'other', amount: 4000, percentOfTotal: 7, changePercent: null },
    ],
  },
  1: {
    total: 56700,
    changePercent: 9,
    categories: [
      { category: 'food', amount: 25060, percentOfTotal: 44, changePercent: 109 },
      { category: 'home', amount: 18000, percentOfTotal: 32, changePercent: -40 },
      { category: 'leisure', amount: 7200, percentOfTotal: 13, changePercent: null },
      { category: 'transport', amount: 6440, percentOfTotal: 11, changePercent: null },
    ],
  },
  2: {
    total: 52000,
    changePercent: 0,
    categories: [
      { category: 'home', amount: 30000, percentOfTotal: 58, changePercent: null },
      { category: 'food', amount: 12000, percentOfTotal: 23, changePercent: -14 },
      { category: 'shopping', amount: 10000, percentOfTotal: 19, changePercent: -67 },
    ],
  },
  3: {
    total: 52000,
    changePercent: null,
    categories: [
      { category: 'shopping', amount: 30000, percentOfTotal: 58, changePercent: null },
      { category: 'food', amount: 14000, percentOfTotal: 27, changePercent: null },
      { category: 'transport', amount: 8000, percentOfTotal: 15, changePercent: null },
    ],
  },
  4: { total: 0, changePercent: null, categories: [] },
  5: { total: 0, changePercent: null, categories: [] },
}

/**
 * The analysis of `month` (default: the current Madrid month). A future month, one
 * older than the 5 previous, or a bad `YYYY-MM` throws `VALIDATION_ERROR`, like the backend.
 */
export function mockAnalysis(month?: string): AnalysisJson {
  const current = currentMadridMonth()
  const requested = month ?? current
  if (!MONTH_FORMAT.test(requested)) throw validationError()

  const offset = monthIndex(current) - monthIndex(requested)
  if (offset < 0 || offset > MONTHS_AVAILABLE) throw validationError()

  const base: AnalysisJson = {
    month: requested,
    previousMonth: monthsBefore(requested, 1),
    isCurrentMonth: offset === 0,
    isOldestMonth: offset === MONTHS_AVAILABLE,
    total: 0,
    changePercent: null,
    categories: [],
  }

  // An account without data sees the same months and the empty state (AC6).
  if (!hasDemoData(mockCurrentUser())) return base

  const canned = CANNED[offset]
  return {
    ...base,
    total: canned.total,
    changePercent: canned.changePercent,
    // Copies: a caller must not be able to change the canned data.
    categories: canned.categories.map((category) => ({ ...category })),
  }
}

function validationError(): ApiError {
  return mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
}

/** Year and month as one number, so the distance between two months is a subtraction. */
function monthIndex(month: string): number {
  const [year, number] = month.split('-').map(Number)
  return year * 12 + number - 1
}
