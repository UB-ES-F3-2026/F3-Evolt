/**
 * GET /api/budgets and the two writes for the mocks (US-35, docs/api.md §18.6 and §18.7).
 *
 * The spent amount of each category is the one the analysis mock answers for the same
 * month, so the chart and the budgets card can never disagree. The budgets of the
 * current month are the example of the story: Menjar 280,00 € (238,10 € spent, orange),
 * Oci 80,00 € (96,30 €, exceeded) and Transport 100,00 € (58,00 €, purple); the previous
 * month has its own, which cannot be changed (AC8).
 */

import type { BudgetJson, MonthBudgetsJson } from '@/models/budget'
import { currentMadridMonth } from '@/models/analysis'
import { CATEGORIES, toCategory, type MovementCategory } from '@/models/movementCategory'
import { mockAnalysis } from './analysis'
import { mockError } from './index'
import { mockCurrentUser, onMockUserChange } from './mockUser'
import { monthOffset, mockValidationError } from './monthWindow'
import { hasDemoData } from './seed'

type MonthAmounts = Partial<Record<MovementCategory, number>>

// offset 0 = the current month … 5 = the oldest one that can be asked for.
const CANNED: Record<number, MonthAmounts> = {
  0: { food: 28000, leisure: 8000, transport: 10000 },
  1: { food: 25000, home: 20000, leisure: 8000 },
}

/** The budgets of the current month, the only month the writes change (P116). */
let current: MonthAmounts = {}

startBudgets()
onMockUserChange(startBudgets)

/** GET /api/budgets?month= — every category, in the order of §18.1, with or without a budget. */
export function mockBudgets(month?: string): MonthBudgetsJson {
  const requested = month ?? currentMadridMonth()
  const offset = monthOffset(requested)
  const amounts = amountsFor(offset)
  const spent = spentByCategory(requested)
  return {
    month: requested,
    // Previous months can only be looked at (US-35, criterion 8).
    editable: offset === 0,
    items: CATEGORIES.map((category) => budgetJson(category, amounts[category] ?? null, spent[category] ?? 0)),
  }
}

/**
 * The editable month always answers with this account's own store, so a budget it saved is
 * still there when the screen reads the month again (S1). The canned amounts belong to the
 * demo user, like its analysis: any other account sees the older months with no budget and
 * nothing spent (docs/api.md §18.6).
 */
function amountsFor(offset: number): MonthAmounts {
  if (offset === 0) return current
  return hasDemoData(mockCurrentUser()) ? CANNED[offset] ?? {} : {}
}

/**
 * POST /api/budgets/{category} — the budget of the current month. A category outside the
 * list or an amount that is not an integer is `VALIDATION_ERROR`, and `amount <= 0` is
 * `INVALID_AMOUNT`, in that order (docs/api.md §18.7). There is no maximum.
 */
export function mockSaveBudget(category: MovementCategory, amountCents: number): BudgetJson {
  if (!(CATEGORIES as readonly string[]).includes(category)) {
    throw mockValidationError()
  }
  if (!Number.isInteger(amountCents)) throw mockValidationError()
  if (amountCents <= 0) throw mockError('INVALID_AMOUNT', "L'import ha de ser més gran que 0.")

  current[category] = amountCents
  const spent = spentByCategory(currentMadridMonth())[category] ?? 0
  return budgetJson(category, amountCents, spent)
}

/** POST /api/budgets/{category}/delete — `200` even without a budget, like the backend. */
export function mockRemoveBudget(category: MovementCategory): void {
  if (!(CATEGORIES as readonly string[]).includes(category)) throw mockValidationError()
  current[category] = undefined
}

/** The main account of whoever is logged in: the canned budgets for the demo user, none for anyone else. */
function startBudgets(): void {
  current = hasDemoData(mockCurrentUser()) ? { ...CANNED[0] } : {}
}

function budgetJson(category: MovementCategory, amount: number | null, spent: number): BudgetJson {
  if (amount === null) return { category, amount: null, spent, percent: null, level: null }
  return { category, amount, spent, percent: Math.floor((spent * 100) / amount), level: levelFor(spent, amount) }
}

/**
 * P117: the level is read from the exact amounts, not from the truncated percent, so
 * exactly 100 % is still a warning (it is not exceeded yet).
 */
function levelFor(spent: number, amount: number): 'normal' | 'warning' | 'exceeded' {
  if (spent > amount) return 'exceeded'
  return 5 * spent >= 4 * amount ? 'warning' : 'normal'
}

/** What the analysis mock says each category spent that month, so the two screens agree. */
function spentByCategory(month: string): MonthAmounts {
  const spent: MonthAmounts = {}
  for (const category of mockAnalysis(month).categories) {
    const known = toCategory(category.category)
    if (known !== null) spent[known] = category.amount
  }
  return spent
}
