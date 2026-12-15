/** /api/split-expenses — dividing an expense (US-30) and following it (US-31). One function per endpoint. */

import { apiGet, apiPost } from '@/services/apiClient'
import { useMocks } from '@/mocks'
import { mockCreateSplitExpense, mockResendSplitPart, mockSplitExpense, mockSplitExpenses } from '@/mocks/splitExpenses'
import {
  fromApiSplitExpense,
  fromApiSplitExpenses,
  type NewSplitExpense,
  type SplitExpense,
  type SplitExpenseJson,
  type SplitExpensesJson,
} from '@/models/splitExpense'

/** Creates one request per participant, all or none (docs/api.md §17.2). */
export async function createSplitExpense(expense: NewSplitExpense): Promise<SplitExpense> {
  const json = useMocks()
    ? mockCreateSplitExpense({ ...expense, parts: expense.parts.map((part) => ({ ...part })) })
    : await apiPost<SplitExpenseJson>('/api/split-expenses', expense)
  return fromApiSplitExpense(json)
}

/** The split expenses of the person, newest first (§17.3). */
export async function getSplitExpenses(): Promise<SplitExpense[]> {
  const json = useMocks() ? mockSplitExpenses() : await apiGet<SplitExpensesJson>('/api/split-expenses')
  return fromApiSplitExpenses(json)
}

/** One split expense with the status of each part (§17.4). */
export async function getSplitExpense(splitId: string): Promise<SplitExpense> {
  const json = useMocks()
    ? mockSplitExpense(splitId)
    : await apiGet<SplitExpenseJson>(`/api/split-expenses/${encodeURIComponent(splitId)}`)
  return fromApiSplitExpense(json)
}

/** «Tornar a enviar»: a new request for a rejected or expired part (§17.5). */
export async function resendSplitPart(splitId: string, userId: string): Promise<SplitExpense> {
  const json = useMocks()
    ? mockResendSplitPart(splitId, userId)
    : // No body (§17.5).
      await apiPost<SplitExpenseJson>(
        `/api/split-expenses/${encodeURIComponent(splitId)}/parts/${encodeURIComponent(userId)}/resend`,
        undefined,
      )
  return fromApiSplitExpense(json)
}
