// @vitest-environment jsdom
import { mount, RouterLinkStub } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Movement } from '@/models/movement'
import MovementRow from './MovementRow.vue'

function movement(overrides: Partial<Movement> = {}): Movement {
  return {
    id: 'mov-1',
    amount: 180000,
    concept: "Nòmina d'octubre",
    date: '2026-10-01T09:00:00+02:00',
    type: 'income',
    icon: 'salary',
    category: null,
    commission: null,
    ...overrides,
  }
}

describe('MovementRow', () => {
  it('shows concept, date and an income in green with +', () => {
    const row = mount(MovementRow, { props: { movement: movement() } })

    expect(row.text()).toContain("Nòmina d'octubre")
    expect(row.find('time').attributes('datetime')).toBe('2026-10-01T09:00:00+02:00')
    expect(row.find('.amount').classes()).toContain('income')
    expect(row.find('.amount').text()).toMatch(/^\+1\.800,00\s€$/)
  })

  it('shows an expense in red with −', () => {
    const row = mount(MovementRow, {
      props: { movement: movement({ amount: 2350, type: 'expense', icon: 'food', category: 'food' }) },
    })

    expect(row.find('.amount').classes()).toContain('expense')
    expect(row.find('.amount').text()).toMatch(/^−23,50\s€$/)
  })

  it('masks the amount when amounts are hidden, but keeps the colour', () => {
    const row = mount(MovementRow, { props: { movement: movement({ type: 'expense' }), hidden: true } })

    expect(row.find('.amount').text()).toBe('••••')
    expect(row.text()).not.toContain('1.800')
    expect(row.find('.amount').classes()).toContain('expense')
  })

  it('is a link only when it has somewhere to go', () => {
    const to = { name: 'movement', params: { movementId: 'mov-1' } }
    const stubs = { RouterLink: RouterLinkStub }

    const linked = mount(MovementRow, { props: { movement: movement(), to }, global: { stubs } })
    expect(linked.getComponent(RouterLinkStub).props('to')).toEqual(to)
    expect(linked.text()).toContain("Nòmina d'octubre")

    const plain = mount(MovementRow, { props: { movement: movement() }, global: { stubs } })
    expect(plain.findComponent(RouterLinkStub).exists()).toBe(false)
  })

  it('still renders with an icon outside the closed list', () => {
    const unknownIcon = { ...movement(), icon: 'pizza' } as unknown as Movement
    const row = mount(MovementRow, { props: { movement: unknownIcon } })

    expect(row.find('svg').exists()).toBe(true)
    expect(row.text()).toContain("Nòmina d'octubre")
  })

  it('PMP-03: shows «Comissió: 3,00 €» in grey under the date when the exchange had a commission', () => {
    const row = mount(MovementRow, {
      props: { movement: movement({ amount: 30300, type: 'expense', icon: 'transfer', commission: 300 }) },
    })

    expect(row.find('.commission').text()).toMatch(/^Comissió: 3,00\s€$/)
  })

  it('PMP-03: shows no commission line when it is 0 or null', () => {
    const free = mount(MovementRow, { props: { movement: movement({ commission: 0 }) } })
    const none = mount(MovementRow, { props: { movement: movement({ commission: null }) } })

    expect(free.find('.commission').exists()).toBe(false)
    expect(none.find('.commission').exists()).toBe(false)
  })

  it('US-29, criterion 6: hides the commission figure when amounts are hidden', () => {
    const row = mount(MovementRow, { props: { movement: movement({ commission: 300 }), hidden: true } })

    expect(row.find('.commission').text()).toContain('••••')
    expect(row.find('.commission').text()).not.toContain('3,00')
  })
})
