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
    fx: null,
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

  it('US-42 criteri 5: shows «150,00 $ · 1 € = 1,10 $» between the date and the commission', () => {
    const row = mount(MovementRow, {
      props: {
        movement: movement({
          amount: 13890,
          type: 'expense',
          icon: 'transfer',
          commission: 205,
          fx: { currency: 'USD', amount: 15000, rateBps: 9123 },
        }),
      },
    })

    expect(row.find('.amount').text()).toMatch(/^−138,90\s€$/)
    expect(row.find('.amount').classes()).toContain('expense')
    expect(row.find('.fx').text()).toMatch(/^150,00\u00a0\$ · 1\u00a0€\u00a0=\u00a01,10\u00a0\$$/)
    expect(row.find('.commission').text()).toMatch(/^Comissió: 2,05\s€$/)
    expect(row.text()).toMatch(/^.*150,00\u00a0\$ · 1\u00a0€\u00a0=\u00a01,10\u00a0\$.*Comissió.*$/s)
    // «…between the date and the commission» is a claim about the children's order, not just text order.
    expect([...row.find('.details').element.children].map((el) => el.className)).toEqual([
      'concept',
      'date',
      'fx',
      'commission',
    ])
  })

  it('US-42 criteri 5: shows the fx line even when the movement has no commission', () => {
    const row = mount(MovementRow, {
      props: {
        movement: movement({
          type: 'expense',
          icon: 'transfer',
          commission: null,
          fx: { currency: 'USD', amount: 15000, rateBps: 9123 },
        }),
      },
    })

    expect(row.find('.fx').text()).toMatch(/^150,00\u00a0\$ · 1\u00a0€\u00a0=\u00a01,10\u00a0\$$/)
    expect(row.find('.commission').exists()).toBe(false)
  })

  it('US-42 criteri 5: shows no fx line for a plain euro movement', () => {
    const row = mount(MovementRow, {
      props: { movement: movement({ commission: null }) },
    })

    expect(row.find('.fx').exists()).toBe(false)
    expect(row.find('.commission').exists()).toBe(false)
  })

  it('US-42 criteri 5: hides the fx amounts like every other amount', () => {
    const row = mount(MovementRow, {
      props: {
        movement: movement({
          type: 'expense',
          icon: 'transfer',
          fx: { currency: 'USD', amount: 15000, rateBps: 9123 },
        }),
        hidden: true,
      },
    })

    expect(row.find('.fx').text()).toContain('••••')
    expect(row.find('.fx').text()).not.toContain('150,00')
    expect(row.find('.fx').text()).not.toContain('1,10')
    // The mask must hold for the whole row, not just inside the fx line.
    expect(row.text()).not.toContain('150,00')
    expect(row.text()).not.toContain('1,10')
  })

  it('US-42 criteri 5: formats a yen movement with its thousands dot and no decimals', () => {
    const row = mount(MovementRow, {
      props: {
        movement: movement({
          type: 'expense',
          icon: 'transfer',
          fx: { currency: 'JPY', amount: 5000, rateBps: 5700 },
        }),
      },
    })

    expect(row.find('.fx').text()).toMatch(/^5\.000\u00a0¥ · 1\u00a0€\u00a0=\u00a0175\u00a0¥$/)
  })

  it('US-42 criteri 5: drops the fx line for a currency without a symbol', () => {
    const row = mount(MovementRow, {
      props: {
        movement: movement({
          type: 'expense',
          icon: 'transfer',
          fx: { currency: 'AUD', amount: 15000, rateBps: 9123 },
        }),
      },
    })

    expect(row.find('.fx').exists()).toBe(false)
  })
})
