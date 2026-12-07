// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it } from 'vitest'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'
import LevelUpCelebration from './LevelUpCelebration.vue'

const celebration = { level: 3, total: 250 }

describe('LevelUpCelebration', () => {
  it('US-24, criterion 4: the star, «Has pujat al nivell 3!», the total and «Continuar»', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration } })

    expect(wrapper.find('.title').text()).toBe('Has pujat al nivell 3!')
    expect(wrapper.find('.total').text()).toBe('250 XP en total')
    expect(wrapper.find('button.continue').text()).toBe('Continuar')
  })

  it('renders nothing without a level up', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration: null } })

    expect(wrapper.find('.celebration').exists()).toBe(false)
  })

  it('«Continuar» closes the celebration', async () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration } })

    await wrapper.find('button.continue').trigger('click')

    expect(wrapper.emitted()).toHaveProperty('dismiss')
  })

  it('masks the total when the amounts are hidden (balance visibility)', () => {
    const { isHidden, toggle } = useBalanceVisibility()
    if (!isHidden.value) toggle()
    try {
      const wrapper = mount(LevelUpCelebration, { props: { celebration } })

      expect(wrapper.find('.total').text()).toBe('•••• XP en total')
    } finally {
      if (isHidden.value) toggle()
    }
  })

  it('US-24, criterion 4: the celebration is a status under the app bar, never a modal dialog', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration } })

    expect(wrapper.get('.celebration').attributes('role')).toBe('status')
    expect(wrapper.get('.celebration').attributes('aria-modal')).toBeUndefined()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('US-24, criterion 4: the star, the title, the total and «Continuar» all sit inside one card', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration } })
    const card = wrapper.get('.card')

    expect(card.find('.title').text()).toBe('Has pujat al nivell 3!')
    expect(card.find('.total').text()).toBe('250 XP en total')
    expect(card.find('button.continue').text()).toBe('Continuar')
  })

  it('US-24, criterion 4: the star is decorative, hidden from screen readers', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration } })

    expect(wrapper.get('.circle').attributes('aria-hidden')).toBe('true')
  })

  it('US-24, criterion 4: «Continuar» takes the focus when the celebration appears', async () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration: null }, attachTo: document.body })

    await wrapper.setProps({ celebration })
    await nextTick()

    expect(document.activeElement).toBe(wrapper.get('button.continue').element)
    wrapper.unmount()
  })

  it('US-24, criterion 4: without a celebration nothing steals the focus', async () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    const wrapper = mount(LevelUpCelebration, { props: { celebration: null }, attachTo: document.body })

    await nextTick()

    expect(document.activeElement).toBe(outside)
    wrapper.unmount()
    outside.remove()
  })
})
