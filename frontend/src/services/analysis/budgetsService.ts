/**
 * /api/budgets — the monthly budget of each category (US-35, docs/api.md §18.6 and
 * §18.7). One function per endpoint; the amounts travel in integer cents.
 */

import { useMocks } from '@/mocks'
import { mockBudgets, mockRemoveBudget, mockSaveBudget } from '@/mocks/budgets'
import {
  fromApiBudget,
  fromApiBudgets,
  type Budget,
  type BudgetJson,
  type MonthBudgets,
  type MonthBudgetsJson,
} from '@/models/budget'
import type { MovementCategory } from '@/models/movementCategory'
import { apiGet, apiPost } from '../apiClient'

/** GET /api/budgets?month= — the six categories of that month, with or without a budget. */
export async function getBudgets(month?: string): Promise<MonthBudgets> {
  const json = useMocks()
    ? mockBudgets(month)
    : await apiGet<MonthBudgetsJson>(
        `/api/budgets${month === undefined ? '' : `?${new URLSearchParams({ month })}`}`,
      )
  return fromApiBudgets(json)
}

/** POST /api/budgets/{category} — sets or changes the budget of the current month. */
export async function saveBudget(category: MovementCategory, amountCents: number): Promise<Budget> {
  const json = useMocks()
    ? mockSaveBudget(category, amountCents)
    : await apiPost<BudgetJson>(`/api/budgets/${category}`, { amount: amountCents })
  return fromApiBudget(json)
}

/** POST /api/budgets/{category}/delete — removes it; the contract sends no body. */
export async function removeBudget(category: MovementCategory): Promise<void> {
  if (useMocks()) {
    mockRemoveBudget(category)
    return
  }
  await apiPost<{ status: string }>(`/api/budgets/${category}/delete`, undefined)
}
