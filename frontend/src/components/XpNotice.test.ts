// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import XpNotice from './XpNotice.vue'

// The queue, its order and the 3 s are in useXpNotices.test.ts; here, only what is painted.
describe('XpNotice', () => {
  it('XPP-07: renders nothing without a notice', () => {
    const notice = mount(XpNotice, { props: { notice: null } })

    expect(notice.find('[role="status"]').exists()).toBe(false)
  })

  it('XPP-02: shows «+X XP · concept» in the primary colour', () => {
    const notice = mount(XpNotice, { props: { notice: { text: '+10 XP · Aportació a Vacances', isLoss: false } } })

    const bar = notice.get('[role="status"]')
    expect(bar.text()).toBe('+10 XP · Aportació a Vacances')
    expect(bar.classes()).not.toContain('loss')
  })

  it('XPP-05: a loss is red', () => {
    const notice = mount(XpNotice, { props: { notice: { text: '−10 XP · Retirada de Vacances', isLoss: true } } })

    expect(notice.get('[role="status"]').classes()).toContain('loss')
  })

  it('XPP-02: a tap asks to close it', async () => {
    const notice = mount(XpNotice, { props: { notice: { text: '+10 XP · Aportació a Vacances', isLoss: false } } })

    await notice.get('[role="status"]').trigger('click')

    expect(notice.emitted('dismiss')).toHaveLength(1)
  })
})
