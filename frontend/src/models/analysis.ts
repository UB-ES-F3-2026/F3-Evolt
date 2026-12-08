/**
 * Monthly analysis (US-34, docs/api.md §18.5): the expenses of one Madrid month
 * grouped by category. `total`, `percentOfTotal` and `changePercent` are painted
 * exactly as the API sends them — this module never recomputes them, so the
 * screen and the backend can never disagree. A malformed number is dropped instead
 * of reaching the screen. Amounts are integer cents.
 */

import { toCategory, type MovementCategory } from './movementCategory'

export interface AnalysisCategory {
  category: MovementCategory
  /** Integer cents. */
  amount: number
  /** Whole percent, already rounded by the backend. */
  percentOfTotal: number
  /** Whole percent against the previous month, or null when there was nothing to compare. */
  changePercent: number | null
}

export interface MonthAnalysis {
  month: string
  previousMonth: string
  isCurrentMonth: boolean
  isOldestMonth: boolean
  /** Integer cents. */
  total: number
  changePercent: number | null
  /** Biggest amount first, as the API sorts them. */
  categories: AnalysisCategory[]
}

/** A category as the API sends it, before `category` is checked. */
export interface AnalysisCategoryJson {
  category: string
  amount: number
  percentOfTotal: number
  changePercent: number | null
}

/** GET /api/analysis (docs/api.md §18.5). */
export interface AnalysisJson {
  month: string
  previousMonth: string
  isCurrentMonth: boolean
  isOldestMonth: boolean
  total: number
  changePercent: number | null
  categories: AnalysisCategoryJson[]
}

export function fromApiAnalysis(json: AnalysisJson): MonthAnalysis {
  return {
    month: json.month,
    previousMonth: json.previousMonth,
    isCurrentMonth: json.isCurrentMonth,
    isOldestMonth: json.isOldestMonth,
    // A malformed total would reach the screen as «NaN €», so it reads as 0
    // the way fromApiBudget reads a malformed spent.
    total: toCents(json.total) ?? 0,
    changePercent: toPercent(json.changePercent),
    categories: json.categories.map((category) => ({
      // A closed list (docs/api.md §18.1): an unknown category from the API reads
      // as `other`, like `icon` in movements.
      category: toCategory(category.category) ?? 'other',
      amount: toCents(category.amount) ?? 0,
      percentOfTotal: toPercent(category.percentOfTotal) ?? 0,
      changePercent: toPercent(category.changePercent),
    })),
  }
}

// Same contract rule as the private helpers of models/budget.ts, kept local to each
// mapper: a malformed number from the API must never reach the screen as «NaN %» or a
// broken bar.

/** Integer cents out of the raw JSON: anything else (NaN, a float, a string) is no amount. */
function toCents(value: number | null): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null
}

/** A finite percent out of the raw JSON: NaN or Infinity would paint «NaN %» and a broken bar. */
function toPercent(value: number | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

// Catalan labels come from this list, not from Intl: `ca-ES` month names vary
// between browsers and Node versions, and the mockups fix the exact wording.
const MONTH_NAMES = [
  'Gener',
  'Febrer',
  'Març',
  'Abril',
  'Maig',
  'Juny',
  'Juliol',
  'Agost',
  'Setembre',
  'Octubre',
  'Novembre',
  'Desembre',
] as const

const MADRID_MONTH = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
})

/**
 * The month «now» falls in, in Madrid time (`2026-11`), so the month of the
 * screen is the same one the backend would answer right after midnight (AN-12).
 */
export function currentMadridMonth(now: Date = new Date()): string {
  const parts = MADRID_MONTH.formatToParts(now)
  const year = parts.find((part) => part.type === 'year')?.value ?? ''
  const month = parts.find((part) => part.type === 'month')?.value ?? ''
  return `${year}-${month}`
}

/**
 * The month `count` months before `month`; a negative count goes forward.
 * Mirrors `months_before` in backend/app/services/months.py: `("2026-01", 1)` → `"2025-12"`.
 */
export function monthsBefore(month: string, count: number): string {
  const [year, number] = monthParts(month)
  const index = year * 12 + number - 1 - count
  const targetYear = Math.floor(index / 12)
  const targetMonth = index - targetYear * 12 + 1
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}`
}

/** `2026-11` → `Novembre 2026` (the mockup's month row). */
export function monthLabel(month: string): string {
  const [year, number] = monthParts(month)
  return `${MONTH_NAMES[number - 1]} ${year}`
}

/** `2026-10` → `octubre`, as it reads inside a sentence («respecte a octubre»). */
export function monthNameLower(month: string): string {
  const [, number] = monthParts(month)
  return MONTH_NAMES[number - 1].toLowerCase()
}

/**
 * First and last day of a month (`2026-10` → `2026-10-01` … `2026-10-31`), for the
 * «Moviments» deep link of AC5. `Date.UTC(year, month, 0)` is the day before the
 * first of the next month, so February 2024 gives the 29th without special cases.
 */
export function monthRange(month: string): { from: string; to: string } {
  const [year, number] = monthParts(month)
  const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate()
  return {
    from: `${month}-01`,
    to: `${month}-${String(lastDay).padStart(2, '0')}`,
  }
}

export type VariationKind = 'more' | 'less' | 'same' | 'none'

/**
 * The line under the total (US-34): the API's percent, never a recomputed one.
 * `null` means the previous month had no expenses (AC7); `0` reads «Igual que a …» (AC3).
 */
export function variationLine(
  changePercent: number | null,
  previousMonth: string,
): { text: string; kind: VariationKind } {
  const previous = monthNameLower(previousMonth)
  if (changePercent === null) return { text: `Sense despeses a ${previous}`, kind: 'none' }
  if (changePercent === 0) return { text: `Igual que a ${previous}`, kind: 'same' }
  // U+2212 minus, like the mockups and `formatSignedCents`.
  const sign = changePercent > 0 ? '+' : '−'
  return {
    text: `${sign}${Math.abs(changePercent)} % respecte a ${previous}`,
    kind: changePercent > 0 ? 'more' : 'less',
  }
}

/**
 * The line under a category bar. Without a variation (the month before had no
 * expenses) the row shows only the weight and omits the comparison (PO, 29/11);
 * the lowercase «igual» copies the mockup.
 */
export function categorySubLine(
  percentOfTotal: number,
  changePercent: number | null,
  previousMonth: string,
): string {
  const percent = `${percentOfTotal} %`
  const previous = monthNameLower(previousMonth)
  if (changePercent === null) return percent
  if (changePercent === 0) return `${percent} · igual que a ${previous}`
  const sign = changePercent > 0 ? '+' : '−'
  return `${percent} · ${sign}${Math.abs(changePercent)} % respecte a ${previous}`
}

/** `2026-11` → `[2026, 11]`. The API always sends a valid `YYYY-MM` (422 otherwise). */
function monthParts(month: string): [number, number] {
  const [year, number] = month.split('-')
  return [Number(year), Number(number)]
}
