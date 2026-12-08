// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import XpLevelBar from './XpLevelBar.vue'

// The percentage is the server's (docs/api.md §20.2): the bar only paints it,
// and only while the amounts are visible (balance visibility, US-24 criterion 9).
describe('XpLevelBar', () => {
  it('US-24, criterion 3: shows the percentage in the aria attributes and in the fill', () => {
    const bar = mount(XpLevelBar, { props: { percentage: 53 } })

    const track = bar.get('[role="progressbar"]')
    expect(track.attributes('aria-label')).toBe('Progrés de nivell')
    expect(track.attributes('aria-valuenow')).toBe('53')
    expect(track.attributes('aria-valuetext')).toBe('53 % del nivell')
    expect(bar.get('.fill').attributes('style') ?? '').toContain('53%')
  })

  it('clamps a bad answer so the fill can never be wider than the track', () => {
    const bar = mount(XpLevelBar, { props: { percentage: 140 } })

    expect(bar.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('100')
    expect(bar.get('.fill').attributes('style') ?? '').toContain('100%')
  })

  it('masks the percentage while the amounts are hidden (balance visibility)', () => {
    const bar = mount(XpLevelBar, { props: { percentage: 53, hidden: true } })

    const track = bar.get('[role="progressbar"]')
    expect(track.attributes('aria-valuenow')).toBeUndefined()
    expect(track.attributes('aria-valuetext')).toBe('Progrés ocult')
    const fill = bar.get('.fill').attributes('style') ?? ''
    expect(fill).not.toContain('53%')
    expect(fill).toContain('50%')
  })
})
