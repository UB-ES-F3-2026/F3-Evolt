// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { Star } from '@lucide/vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import EmptyState from './EmptyState.vue'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('EmptyState', () => {
  it('renders the inbox icon and the default message when mounted with no props, with no Vue warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const wrapper = mount(EmptyState)

    expect(wrapper.find('.message').text()).toBe('Encara no tens moviments')
    expect(wrapper.find('svg.icon').exists()).toBe(true)
    expect(warn).not.toHaveBeenCalled()
  })

  it('renders the message and the icon passed as props', () => {
    const wrapper = mount(EmptyState, { props: { message: 'Cap resultat', icon: Star } })

    expect(wrapper.find('.message').text()).toBe('Cap resultat')
    expect(wrapper.find('.icon').exists()).toBe(true)
  })
})
