// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it } from 'vitest'
import LevelUpCelebration from './LevelUpCelebration.vue'

const celebration = { level: 3, total: 250 }

describe('LevelUpCelebration', () => {
  it('US-24, criterion 4: the star, «Has pujat al nivell 3!», the total and «Continuar»', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration } })

    expect(wrapper.find('.circle').exists()).toBe(true)
    expect(wrapper.find('.title').text()).toBe('Has pujat al nivell 3!')
    expect(wrapper.find('.total').text()).toBe('250 XP en total')
    expect(wrapper.find('button.continue').text()).toBe('Continuar')
  })

  it('without a level up there is no card on screen', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration: null } })

    expect(wrapper.find('.celebration').exists()).toBe(false)
    expect(wrapper.get('.live-region').text()).toBe('')
  })

  it('«Continuar» closes the celebration', async () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration } })

    await wrapper.find('button.continue').trigger('click')

    expect(wrapper.emitted()).toHaveProperty('dismiss')
  })

  it('the hidden prop masks the total in the card and in the live region (balance visibility)', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration, hidden: true } })

    expect(wrapper.find('.total').text()).toBe('•••• XP en total')
    expect(wrapper.get('.live-region').text()).toContain('•••• XP en total')
  })

  it('US-24, criterion 4: the celebration is announced by a polite status region, never a modal dialog', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration } })
    const region = wrapper.get('.live-region')

    expect(region.attributes('role')).toBe('status')
    expect(region.attributes('aria-live')).toBe('polite')
    expect(wrapper.get('.celebration').attributes('aria-modal')).toBeUndefined()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(region.find('button').exists()).toBe(false)
    // The visible card copy is decorative for assistive tech (the live region is the
    // single announced copy) and must never carry the status role itself.
    expect(wrapper.get('.celebration').attributes('role')).toBeUndefined()
    expect(wrapper.get('.card [aria-hidden="true"] .title').text()).toBe('Has pujat al nivell 3!')
  })

  it('US-24, criterion 4: the star, the texts and «Continuar» all sit inside one card', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration } })
    const card = wrapper.get('.card')

    expect(card.find('.circle').exists()).toBe(true)
    expect(card.find('.title').exists()).toBe(true)
    expect(card.find('.total').exists()).toBe(true)
    expect(card.find('button.continue').exists()).toBe(true)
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

  it('the live region exists before any celebration, empty', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration: null } })
    const region = wrapper.get('.live-region')

    expect(region.attributes('role')).toBe('status')
    expect(region.text()).toBe('')
  })

  it('the live region announces only the title and the total, never the button', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration } })
    const region = wrapper.get('.live-region')

    expect(region.text()).toContain('Has pujat al nivell 3!')
    expect(region.text()).toContain('250 XP en total')
    expect(region.find('button').exists()).toBe(false)
  })

  it('dismissing returns the focus to where it was', async () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    const wrapper = mount(LevelUpCelebration, { props: { celebration: null }, attachTo: document.body })

    await wrapper.setProps({ celebration })
    await nextTick()
    expect(document.activeElement).toBe(wrapper.get('button.continue').element)

    await wrapper.setProps({ celebration: null })
    await nextTick()
    expect(document.activeElement).toBe(outside)

    wrapper.unmount()
    outside.remove()
  })

  it('unmounting while the celebration shows returns the focus to where it was', async () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    const wrapper = mount(LevelUpCelebration, { props: { celebration: null }, attachTo: document.body })

    await wrapper.setProps({ celebration })
    await nextTick()
    expect(document.activeElement).toBe(wrapper.get('button.continue').element)

    wrapper.unmount()

    expect(document.activeElement).toBe(outside)
    outside.remove()
  })

  it('Escape dismisses the celebration while it is shown', async () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration }, attachTo: document.body })
    await nextTick()

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

    expect(wrapper.emitted('dismiss')).toHaveLength(1)
    wrapper.unmount()
  })

  it('Escape does nothing while no celebration is shown', () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration: null }, attachTo: document.body })

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

    expect(wrapper.emitted('dismiss')).toBeUndefined()
    wrapper.unmount()
  })

  it('the Escape listener is gone once the component unmounts', async () => {
    const wrapper = mount(LevelUpCelebration, { props: { celebration }, attachTo: document.body })
    await nextTick()
    wrapper.unmount()

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

    expect(wrapper.emitted('dismiss')).toBeUndefined()
  })
})
