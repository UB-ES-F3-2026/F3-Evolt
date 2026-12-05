import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  currentMadridMonth,
  monthNameLower,
  monthRange,
  monthsBefore,
  type MonthAnalysis,
} from '@/models/analysis'
import { messageForCode } from '@/models/errorMessages'
import { getAnalysis } from '@/services/analysis/analysisService'
import { useAnalysisViewModel } from './useAnalysisViewModel'

const router = { push: vi.fn() }

vi.mock('vue-router', () => ({ useRouter: () => router }))
vi.mock('@/services/analysis/analysisService', () => ({ getAnalysis: vi.fn() }))

const current = currentMadridMonth()
const previous = monthsBefore(current, 1)

// The month of the fixture is always the current one, so the test never depends on the clock.
const analysis: MonthAnalysis = {
  month: current,
  previousMonth: previous,
  isCurrentMonth: true,
  isOldestMonth: false,
  total: 61240,
  changePercent: -5,
  categories: [
    { category: 'food', amount: 30620, percentOfTotal: 50, changePercent: -5 },
    { category: 'home', amount: 15310, percentOfTotal: 25, changePercent: 0 },
    { category: 'other', amount: 15310, percentOfTotal: 25, changePercent: null },
  ],
}

const emptyMonth: MonthAnalysis = {
  month: current,
  previousMonth: previous,
  isCurrentMonth: true,
  isOldestMonth: false,
  total: 0,
  changePercent: null,
  categories: [],
}

beforeEach(() => {
  vi.mocked(getAnalysis).mockReset()
  router.push.mockReset()
})

describe('useAnalysisViewModel (US-34)', () => {
  it('starts loading, so the empty state never shows before the first answer', () => {
    const viewModel = useAnalysisViewModel()

    expect(viewModel.isLoading.value).toBe(true)
    expect(viewModel.analysis.value).toBeNull()
    expect(viewModel.rows.value).toEqual([])
    expect(viewModel.totalLine.value).toBeNull()
  })

  it('maps the categories to rows: biggest bar 100, the API percents untouched', async () => {
    vi.mocked(getAnalysis).mockResolvedValue(analysis)
    const viewModel = useAnalysisViewModel()

    await viewModel.load()

    expect(viewModel.rows.value).toHaveLength(3)
    expect(viewModel.rows.value[0]).toMatchObject({
      category: 'food',
      label: 'Menjar',
      amount: 30620,
      barWidth: 100,
      subLine: `50 % · −5 % respecte a ${monthNameLower(previous)}`,
    })
    expect(viewModel.rows.value[1]?.barWidth).toBe(50)
    expect(viewModel.rows.value[1]?.subLine).toBe(`25 % · igual que a ${monthNameLower(previous)}`)
    expect(viewModel.rows.value[2]?.subLine).toBe('25 %')
    expect(viewModel.totalLine.value).toEqual({
      amount: 61240,
      text: `−5 % respecte a ${monthNameLower(previous)}`,
      kind: 'less',
    })
    expect(viewModel.isEmpty.value).toBe(false)
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('AC6 · a month without expenses is empty', async () => {
    vi.mocked(getAnalysis).mockResolvedValue(emptyMonth)
    const viewModel = useAnalysisViewModel()

    await viewModel.load()

    expect(viewModel.isEmpty.value).toBe(true)
    expect(viewModel.rows.value).toEqual([])
    expect(viewModel.totalLine.value).toEqual({
      amount: 0,
      text: `Sense despeses a ${monthNameLower(previous)}`,
      kind: 'none',
    })
  })

  it('AC8 · shows the shared message for the code, and a later load clears it', async () => {
    vi.mocked(getAnalysis)
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce(analysis)
    const viewModel = useAnalysisViewModel()

    await viewModel.load()

    expect(viewModel.error.value).toBe(messageForCode('INTERNAL_ERROR'))
    expect(viewModel.analysis.value).toBeNull()

    await viewModel.load()

    expect(viewModel.error.value).toBeNull()
    expect(viewModel.rows.value).toHaveLength(3)
  })

  it('steps to the previous and the next month while the flags allow it', async () => {
    vi.mocked(getAnalysis)
      .mockResolvedValueOnce(analysis)
      // The previous month: still inside the range, so «›» becomes usable.
      .mockResolvedValueOnce({ ...analysis, month: previous, isCurrentMonth: false })
      .mockResolvedValueOnce(analysis)
    const viewModel = useAnalysisViewModel()
    await viewModel.load()
    vi.mocked(getAnalysis).mockClear()

    viewModel.previousMonth()

    expect(getAnalysis).toHaveBeenCalledWith(previous)
    // The next step waits for the answer, so wait for the previous load to finish.
    await vi.waitFor(() => expect(viewModel.isLoading.value).toBe(false))

    viewModel.nextMonth()

    expect(getAnalysis).toHaveBeenLastCalledWith(current)
  })

  it('ANP-02 · refuses to step past the flags the API sends', async () => {
    // The current month blocks «›» and the oldest one blocks «‹»: both flags come from the API.
    vi.mocked(getAnalysis).mockResolvedValue({
      ...analysis,
      isCurrentMonth: true,
      isOldestMonth: true,
    })
    const viewModel = useAnalysisViewModel()
    await viewModel.load()
    vi.mocked(getAnalysis).mockClear()

    viewModel.previousMonth()
    viewModel.nextMonth()

    expect(viewModel.canGoPrevious.value).toBe(false)
    expect(viewModel.canGoNext.value).toBe(false)
    expect(getAnalysis).not.toHaveBeenCalled()
    expect(viewModel.month.value).toBe(current)
  })

  it('AC5 · a category opens the movements of that month filtered by it', async () => {
    vi.mocked(getAnalysis).mockResolvedValue(analysis)
    const viewModel = useAnalysisViewModel()
    await viewModel.load()

    viewModel.selectCategory('food')

    const { from, to } = monthRange(current)
    expect(router.push).toHaveBeenCalledWith({
      name: 'movements',
      query: { category: 'food', from, to },
    })
  })
})
