// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { BudgetRow as BudgetRowData } from '@/viewmodels/analysis/useBudgetsViewModel'
import BudgetRow from './BudgetRow.vue'

const withBudget: BudgetRowData = {
  category: 'food',
  label: 'Menjar',
  hasBudget: true,
  spentCents: 23810,
  amountCents: 28000,
  barWidth: 85,
  barValueText: '85 %',
  level: 'warning',
  subPrefix: '85 % · et queden',
  subAmount: 4190,
}

const withoutBudget: BudgetRowData = {
  category: 'shopping',
  label: 'Compres',
  hasBudget: false,
  spentCents: 0,
  amountCents: 0,
  barWidth: 0,
  barValueText: '',
  level: null,
  subPrefix: '',
  subAmount: 0,
}

function plain(text: string): string {
  return text.replace(/[\u00a0\u202f]/g, ' ')
}

describe('BudgetRow (US-35)', () => {
  it('AC1 · paints the name, the amounts, the bar and the line under it', () => {
    const row = mount(BudgetRow, { props: { row: withBudget } })

    expect(plain(row.text())).toContain('Menjar')
    expect(plain(row.text())).toContain('238,10 / 280,00 €')
    expect(plain(row.text())).toContain('85 % · et queden 41,90 €')
    expect(row.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('85')
    expect(row.get('[role="progressbar"]').attributes('aria-label')).toBe('Pressupost de Menjar')
    expect(row.get('[role="progressbar"]').attributes('aria-valuetext')).toBe('85 %')
    expect(row.get('.fill').attributes('style')).toContain('width: 85%')
    expect(row.get('.fill').classes()).toContain('warning')
  })

  it('AC2 · paints the colour of the level the API sent', () => {
    const row = mount(BudgetRow, {
      props: {
        row: {
          ...withBudget,
          label: 'Oci',
          barWidth: 100,
          barValueText: '120 % · superat',
          level: 'exceeded',
          subPrefix: 'Has superat el pressupost en',
          subAmount: 1630,
        },
      },
    })

    expect(row.get('.fill').classes()).toContain('exceeded')
    expect(row.get('.fill').attributes('style')).toContain('width: 100%')
    // The bar is full at 100, so the reader hears the real percent from `valueText`.
    expect(row.get('[role="progressbar"]').attributes('aria-valuetext')).toBe('120 % · superat')
    expect(plain(row.text())).toContain('Has superat el pressupost en 16,30 €')
  })

  it('AC1 · a category without a budget shows «Afegir ›» on the current month', () => {
    const row = mount(BudgetRow, { props: { row: withoutBudget, showAdd: true } })

    expect(row.text()).toContain('Compres')
    expect(row.text()).toContain('Afegir ›')
    expect(row.find('[role="progressbar"]').exists()).toBe(false)
  })

  it('AC8 · a previous month shows no «Afegir ›» at all', () => {
    const row = mount(BudgetRow, { props: { row: withoutBudget } })

    expect(row.text()).toContain('Compres')
    expect(row.text()).not.toContain('Afegir')
  })

  it('US-07 · masks the amounts and still shows the percent when they are hidden', () => {
    const row = mount(BudgetRow, { props: { row: withBudget, hidden: true } })

    expect(row.text()).not.toContain('238,10')
    expect(row.text()).not.toContain('41,90')
    expect(plain(row.text())).toContain('85 % · et queden')
    // The pair (spent / budget) and what is left: three amounts, each masked on its own.
    expect(row.findAll('[aria-label="Import ocult"]')).toHaveLength(3)
  })

  it('US-07 · the masked pair reads as «Import ocult», not as a bare «/ €» (Q3)', () => {
    const row = mount(BudgetRow, { props: { row: withBudget, hidden: true } })

    // The screen is unchanged: only the reading of it changes.
    expect(plain(row.text())).toContain('•••• / •••• €')
    const quiet = row.get('.amounts').findAll('[aria-hidden="true"]')
    expect(quiet.map((part) => part.element.textContent)).toEqual([' / ', ' €'])
    // Without the mask the separators keep their place in the reading.
    const visible = mount(BudgetRow, { props: { row: withBudget } })
    expect(visible.get('.amounts').findAll('[aria-hidden="true"]')).toHaveLength(0)
  })
})
