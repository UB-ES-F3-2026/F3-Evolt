/**
 * Monthly budget per category (US-35, docs/api.md §18.6): what the backend answers for
 * `GET /api/budgets`. The server sends `spent`, the truncated `percent` and the `level`
 * of the bar, and the screen paints those three as they are: recomputing them here
 * could disagree with the backend, which always wins (P117). This module only formats.
 * Amounts are integer cents until the screen paints them.
 */

import { toCategory, type MovementCategory } from './movementCategory'

const BUDGET_LEVELS = ['normal', 'warning', 'exceeded'] as const

/** Colour of the bar: purple under 80 %, orange from 80 % to 100 %, red when exceeded. */
export type BudgetLevel = (typeof BUDGET_LEVELS)[number]

export interface Budget {
  category: MovementCategory
  /** Integer cents of the monthly budget, or null when the category has none. */
  amount: number | null
  /** Integer cents already spent this month in that category. */
  spent: number
  /** Whole percent against the budget, truncated by the backend. Null without a budget. */
  percent: number | null
  /** Null without a budget. */
  level: BudgetLevel | null
}

export interface MonthBudgets {
  month: string
  /** False on the previous months: they show the budgets but cannot change them (AC8). */
  editable: boolean
  /** The six categories of §18.1, always in that order, with and without a budget. */
  items: Budget[]
}

export interface BudgetJson {
  category: string
  amount: number | null
  spent: number
  percent: number | null
  level: string | null
}

export interface MonthBudgetsJson {
  month: string
  editable: boolean
  items: BudgetJson[]
}

export function fromApiBudgets(json: MonthBudgetsJson): MonthBudgets {
  return {
    month: json.month,
    editable: json.editable,
    items: json.items.map(fromApiBudget),
  }
}

export function fromApiBudget(json: BudgetJson): Budget {
  const amount = toCents(json.amount)
  const spent = toCents(json.spent) ?? 0
  // A malformed answer must never reach the screen as «NaN €»: without a trustworthy
  // amount the row is not a budget at all, and `hasAmount` falls back to «Afegir ›».
  const percent = amount === null ? null : toPercent(json.percent)
  const level = amount === null || percent === null ? null : toBudgetLevel(json.level)
  return {
    // A closed list (docs/api.md §18.1): an unknown category reads as `other`,
    // like the analysis rows of US-34.
    category: toCategory(json.category) ?? 'other',
    amount,
    spent,
    percent,
    level,
  }
}

/** Integer cents out of the raw JSON: anything else (NaN, a float, a string) is no amount. */
function toCents(value: number | null): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null
}

/** A finite percent out of the raw JSON: NaN or Infinity would paint «NaN %» and a broken bar. */
function toPercent(value: number | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Guards a `level` that arrives as raw JSON: an unknown value is not a level. */
function toBudgetLevel(value: string | null): BudgetLevel | null {
  return (BUDGET_LEVELS as readonly string[]).includes(value as string) ? (value as BudgetLevel) : null
}

/**
 * A row to paint as a budget, with its bar and its line. The contract sends the three
 * fields together, so a row missing one of them is not trusted with a bar and shows
 * «Afegir ›» instead of an amount without a bar.
 */
export function hasAmount(budget: Budget): boolean {
  return budget.amount !== null && budget.percent !== null && budget.level !== null
}

/** Width of the bar, 0–100: the API's percent, and a full bar once it is exceeded. */
export function budgetBarWidth(budget: Budget): number {
  if (budget.percent === null) return 0
  return Math.min(100, Math.max(0, budget.percent))
}

/**
 * The raw percent for a screen reader. `budgetBarWidth` clamps an exceeded bar to 100,
 * so `aria-valuenow` alone would hide how far over the budget the month is.
 */
export function budgetBarValueText(budget: Budget): string {
  if (budget.percent === null) return ''
  return budget.level === 'exceeded' ? `${budget.percent} % · superat` : `${budget.percent} %`
}

/** The line under the bar, with its amount apart so the screen can mask it. */
export interface BudgetSubLine {
  /** Text before the amount, without the trailing space. */
  prefix: string
  /** Integer cents painted after `prefix`: what is left, or what was exceeded. */
  amount: number
}

/**
 * «85 % · et queden 41,90 €» while the budget holds, «Has superat el pressupost en
 * 16,30 €» once it is exceeded. Both amounts are the difference between `spent` and
 * `amount` that docs/api.md §18.6 pins down; the percent is the API's, never recomputed.
 */
export function budgetSubLine(budget: Budget): BudgetSubLine {
  const amount = budget.amount ?? 0
  if (budget.level === 'exceeded') {
    return { prefix: 'Has superat el pressupost en', amount: budget.spent - amount }
  }
  return { prefix: `${budget.percent ?? 0} % · et queden`, amount: amount - budget.spent }
}
