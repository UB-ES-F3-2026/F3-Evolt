// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import HiddenAmount from './HiddenAmount.vue'
import MoneyAmount from './MoneyAmount.vue'
import XpAmount from './XpAmount.vue'

describe('HiddenAmount', () => {
  it('masks the amount with the «Import ocult» label of balance visibility (T07.10)', () => {
    const wrapper = mount(HiddenAmount)
    const mask = wrapper.get('span')

    expect(mask.text()).toBe('••••')
    expect(mask.attributes('role')).toBe('img')
    expect(mask.attributes('aria-label')).toBe('Import ocult')
  })

  it('keeps the class of the amount that hides it («money», «xp»)', () => {
    const money = mount(MoneyAmount, { props: { cents: 5000, hidden: true } })
    const moneyMask = money.get('.money')

    expect(moneyMask.attributes('aria-label')).toBe('Import ocult')
    expect(moneyMask.text()).toBe('••••')

    const xp = mount(XpAmount, { props: { xp: 10, hidden: true } })

    expect(xp.get('.xp').attributes('aria-label')).toBe('Import ocult')
    expect(xp.get('.xp').text()).toBe('••••')
  })
})
