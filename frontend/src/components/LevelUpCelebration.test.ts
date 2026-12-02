// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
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
})
