// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import {
  currentMadridMonth,
  monthLabel,
  monthsBefore,
  type MonthAnalysis,
} from '@/models/analysis'
import { messageForCode } from '@/models/errorMessages'
import { getAnalysis } from '@/services/analysis/analysisService'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'
import AnalysisView from './AnalysisView.vue'

// The view is thin over useAnalysisViewModel, so the real viewmodel runs and only
// the service it talks to is mocked: mount triggers `load` onMounted.
vi.mock('@/services/analysis/analysisService', () => ({ getAnalysis: vi.fn() }))

const current = currentMadridMonth()
const previous = monthsBefore(current, 1)

const analysis: MonthAnalysis = {
  month: current,
  previousMonth: previous,
  isCurrentMonth: true,
  isOldestMonth: false,
  total: 61240,
  changePercent: 8,
  categories: [{ category: 'food', amount: 61240, percentOfTotal: 100, changePercent: 8 }],
}

const emptyMonth: MonthAnalysis = {
  ...analysis,
  total: 0,
  changePercent: null,
  categories: [],
}

beforeEach(() => {
  document.body.innerHTML = ''
  vi.mocked(getAnalysis).mockReset()
})

function plain(text: string): string {
  return text.replace(/[\u00a0\u202f]/g, ' ')
}

async function mountView(
  answer: MonthAnalysis | { code: string; message: string },
): Promise<VueWrapper> {
  if ('code' in answer) vi.mocked(getAnalysis).mockRejectedValue(answer)
  else vi.mocked(getAnalysis).mockResolvedValue(answer)

  const empty = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: empty },
      { path: '/analisi', name: 'analysis', component: empty },
      { path: '/movements', name: 'movements', component: empty },
    ],
  })
  await router.push('/analisi')
  await router.isReady()
  const view = mount(AnalysisView, { global: { plugins: [router] } })
  await flushPromises()
  return view
}

describe('AnalysisView (US-34)', () => {
  it('shows the month, the total and the category rows the viewmodel builds', async () => {
    const view = await mountView(analysis)

    expect(view.text()).toContain('Anàlisi')
    expect(view.text()).toContain(monthLabel(current))
    expect(plain(view.text())).toContain('612,40 €')
    expect(plain(view.text())).toContain('+8 % respecte a')
    expect(view.text()).toContain('Menjar')
  })

  it('AC8 · shows the error and tries again with «Reintentar»', async () => {
    const view = await mountView({ code: 'INTERNAL_ERROR', message: 'x' })

    expect(view.text()).toContain(messageForCode('INTERNAL_ERROR'))

    await view.get('button.retry').trigger('click')
    await flushPromises()

    expect(getAnalysis).toHaveBeenCalledTimes(2)
  })

  it('AC6 · shows the empty state of the mockup', async () => {
    const view = await mountView(emptyMonth)

    expect(view.text()).toContain('Aquest mes encara no tens despeses.')
  })

  it('US-07 · masks the amounts but keeps the percents and the variation visible when «Amagar imports» is on', async () => {
    const { isHidden, toggle } = useBalanceVisibility()
    toggle()
    try {
      const view = await mountView(analysis)

      expect(isHidden.value).toBe(true)
      // Only the amounts are hidden (PO 2026-12-02): no euro figure reaches the screen.
      expect(plain(view.text())).not.toContain('612,40 €')
      // The variation and the percent are not amounts: they stay readable.
      expect(plain(view.text())).toContain('+8 % respecte a')
      expect(view.text()).toContain('100 %')
      expect(view.findAll('[aria-label="Import ocult"]')).toHaveLength(2)
      expect(view.text()).toContain('••••')
      // Only the figures are masked: the month and the categories stay readable.
      expect(view.text()).toContain(monthLabel(current))
      expect(view.text()).toContain('Menjar')
    } finally {
      toggle()
    }
  })
})
