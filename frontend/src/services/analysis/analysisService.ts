/**
 * /api/analysis — the monthly expenses by category (US-34, docs/api.md §18.5).
 * One function per endpoint; the caller passes the month or gets the current one.
 */

import { useMocks } from '@/mocks'
import { mockAnalysis } from '@/mocks/analysis'
import { fromApiAnalysis, type AnalysisJson, type MonthAnalysis } from '@/models/analysis'
import { apiGet } from '../apiClient'

export async function getAnalysis(month?: string): Promise<MonthAnalysis> {
  const json = useMocks()
    ? mockAnalysis(month)
    : await apiGet<AnalysisJson>(
        `/api/analysis${month === undefined ? '' : `?${new URLSearchParams({ month })}`}`,
      )
  return fromApiAnalysis(json)
}
