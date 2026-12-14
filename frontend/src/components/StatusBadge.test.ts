// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import StatusBadge from './StatusBadge.vue'

describe('StatusBadge', () => {
  it.each([
    ['pending', 'Pendent'],
    ['paid', 'Pagada'],
    ['rejected', 'Rebutjada'],
    ['expired', 'Caducada'],
  ] as const)('shows «%s» as the label with its colour class', (tone, label) => {
    const wrapper = mount(StatusBadge, { props: { tone, label } })

    expect(wrapper.text()).toBe(label)
    expect(wrapper.classes()).toEqual(['status', tone])
  })
})
