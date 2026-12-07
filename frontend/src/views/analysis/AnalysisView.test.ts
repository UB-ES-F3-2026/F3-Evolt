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
import type { Budget, MonthBudgets } from '@/models/budget'
import { messageForCode } from '@/models/errorMessages'
import { getAnalysis } from '@/services/analysis/analysisService'
import { getBudgets, removeBudget, saveBudget } from '@/services/analysis/budgetsService'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'
import AnalysisView from './AnalysisView.vue'

// The view is thin over its two viewmodels (US-34 and US-35), so the real ones run and
// only the services they talk to are mocked: mount triggers both `load`s onMounted.
vi.mock('@/services/analysis/analysisService', () => ({ getAnalysis: vi.fn() }))
vi.mock('@/services/analysis/budgetsService', () => ({
  getBudgets: vi.fn(),
  saveBudget: vi.fn(),
  removeBudget: vi.fn(),
}))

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

/** An account without budgets: the US-34 tests do not depend on the US-35 card. */
const noBudgets: MonthBudgets = { month: current, editable: true, items: [] }

const food: Budget = { category: 'food', amount: 28000, spent: 23810, percent: 85, level: 'warning' }

const monthBudgets: MonthBudgets = {
  month: current,
  editable: true,
  items: [
    food,
    { category: 'transport', amount: null, spent: 5800, percent: null, level: null },
    { category: 'shopping', amount: null, spent: 0, percent: null, level: null },
    { category: 'home', amount: null, spent: 18000, percent: null, level: null },
    { category: 'leisure', amount: 8000, spent: 9630, percent: 120, level: 'exceeded' },
    { category: 'other', amount: null, spent: 4000, percent: null, level: null },
  ],
}

beforeEach(() => {
  document.body.innerHTML = ''
  vi.mocked(getAnalysis).mockReset()
  vi.mocked(getBudgets).mockReset()
  vi.mocked(saveBudget).mockReset()
  vi.mocked(removeBudget).mockReset()
  vi.mocked(getBudgets).mockResolvedValue(noBudgets)
})

function plain(text: string): string {
  return text.replace(/[\u00a0\u202f]/g, ' ')
}

async function mountView(
  answer: MonthAnalysis | { code: string; message: string },
  budgets: MonthBudgets = noBudgets,
): Promise<VueWrapper> {
  if ('code' in answer) vi.mocked(getAnalysis).mockRejectedValue(answer)
  else vi.mocked(getAnalysis).mockResolvedValue(answer)
  vi.mocked(getBudgets).mockResolvedValue(budgets)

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

describe('AnalysisView · «Pressupostos del mes» (US-35)', () => {
  it('AC1 · shows the card under the chart, with one row per category in the order of the API', async () => {
    const view = await mountView(analysis, monthBudgets)

    expect(view.text()).toContain('Pressupostos del mes')
    const rows = view.findAll('.budget-list li')
    expect(rows.map((row) => row.get('.name').text())).toEqual([
      'Menjar',
      'Transport',
      'Compres',
      'Casa',
      'Oci',
      'Altres',
    ])
    expect(plain(rows[0]?.text() ?? '')).toContain('238,10 / 280,00 €')
    expect(plain(rows[0]?.text() ?? '')).toContain('85 % · et queden 41,90 €')
    expect(rows[1]?.text()).toContain('Afegir ›')
  })

  it('AC2 · paints the level the API sent: purple, orange and red with a full bar', async () => {
    const view = await mountView(analysis, monthBudgets)

    const fills = view.findAll('.budget-list .fill')
    expect(fills[0]?.classes()).toContain('warning')
    expect(fills[1]?.classes()).toContain('exceeded')
    expect(fills[1]?.attributes('style')).toContain('width: 100%')
    expect(plain(view.text())).toContain('Has superat el pressupost en 16,30 €')
  })

  it('AC3 and AC4 · «Afegir ›» opens the dialog, and saving updates the row', async () => {
    const saved: Budget = { category: 'shopping', amount: 30000, spent: 0, percent: 0, level: 'normal' }
    vi.mocked(saveBudget).mockResolvedValue(saved)
    const view = await mountView(analysis, monthBudgets)

    await view.findAll('.budget-hit')[2]?.trigger('click')

    const dialog = view.get('[role="dialog"]')
    expect(dialog.text()).toContain('Pressupost de Compres')
    expect(dialog.find('.remove').exists()).toBe(false)

    await dialog.get('input').setValue('300')
    await dialog.get('.confirm').trigger('click')
    await flushPromises()

    expect(saveBudget).toHaveBeenCalledWith('shopping', 30000)
    expect(view.find('[role="dialog"]').exists()).toBe(false)
    expect(view.text()).toContain('Pressupost desat.')
    expect(plain(view.findAll('.budget-list li')[2]?.text() ?? '')).toContain('0,00 / 300,00 €')
  })

  it('AC3 · a row with a budget opens the dialog with the amount and «Treure pressupost»', async () => {
    const view = await mountView(analysis, monthBudgets)

    await view.findAll('.budget-hit')[0]?.trigger('click')

    const dialog = view.get('[role="dialog"]')
    expect(dialog.text()).toContain('Pressupost de Menjar')
    expect(dialog.get('input').element.value).toBe('280,00')
    expect(dialog.get('.remove').text()).toBe('Treure pressupost')
  })

  it('AC5 · «Treure pressupost» takes it away and the row goes back to «Afegir ›»', async () => {
    vi.mocked(removeBudget).mockResolvedValue(undefined)
    const view = await mountView(analysis, monthBudgets)
    await view.findAll('.budget-hit')[0]?.trigger('click')

    await view.get('.remove').trigger('click')
    await flushPromises()

    expect(removeBudget).toHaveBeenCalledWith('food')
    expect(view.text()).toContain('Pressupost tret.')
    const foodRow = view.findAll('.budget-list li')[0]
    expect(foodRow?.text()).toContain('Afegir ›')
    expect(foodRow?.find('.progress').exists()).toBe(false)
  })

  it('AC8 · a previous month shows the budgets but no way to change them', async () => {
    const view = await mountView(analysis, { ...monthBudgets, editable: false })

    expect(plain(view.findAll('.budget-list li')[0]?.text() ?? '')).toContain('238,10 / 280,00 €')
    expect(view.text()).not.toContain('Afegir ›')
    expect(view.find('.budget-hit').exists()).toBe(false)
  })

  it('AC9 · a failed save shows the text under the buttons and leaves the budget as it was', async () => {
    vi.mocked(saveBudget).mockRejectedValue({ code: 'NETWORK_ERROR', message: 'x' })
    const view = await mountView(analysis, monthBudgets)
    await view.findAll('.budget-hit')[0]?.trigger('click')
    await view.get('[role="dialog"] input').setValue('300')

    await view.get('[role="dialog"] .confirm').trigger('click')
    await flushPromises()

    expect(view.get('[role="dialog"] .server').text()).toBe(
      'No hi ha connexió amb el servidor. Torna-ho a provar.',
    )
    expect(plain(view.findAll('.budget-list li')[0]?.text() ?? '')).toContain('238,10 / 280,00 €')
  })
})
