// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ProgressBar from './ProgressBar.vue'

describe('ProgressBar', () => {
  it('fills with the width it is given', () => {
    const bar = mount(ProgressBar, { props: { width: 85 } })

    expect(bar.get('.fill').attributes('style')).toContain('width: 85%')
  })

  it('clamps anything outside 0–100', () => {
    expect(mount(ProgressBar, { props: { width: -20 } }).get('.fill').attributes('style')).toContain(
      'width: 0%',
    )
    expect(mount(ProgressBar, { props: { width: 120 } }).get('.fill').attributes('style')).toContain(
      'width: 100%',
    )
  })

  it('paints the level of the budget the API sent', () => {
    expect(mount(ProgressBar, { props: { width: 85, level: 'warning' } }).get('.fill').classes()).toContain(
      'warning',
    )
    expect(
      mount(ProgressBar, { props: { width: 100, level: 'exceeded' } }).get('.fill').classes(),
    ).toContain('exceeded')
    // Without a level the bar keeps the purple of the chart, not a budget colour.
    expect(mount(ProgressBar, { props: { width: 60 } }).get('.fill').classes()).not.toContain('warning')
  })

  it('is a progressbar only when it has a name, with the raw percent as its value', () => {
    const unnamed = mount(ProgressBar, { props: { width: 100 } })

    expect(unnamed.find('[role="progressbar"]').exists()).toBe(false)
    expect(unnamed.attributes('aria-label')).toBeUndefined()
    expect(unnamed.attributes('aria-valuenow')).toBeUndefined()

    const named = mount(ProgressBar, {
      props: { width: 100, label: 'Pressupost de Menjar', valueText: '120 % · superat' },
    })
    const bar = named.get('[role="progressbar"]')

    expect(bar.attributes('aria-label')).toBe('Pressupost de Menjar')
    expect(bar.attributes('aria-valuemin')).toBe('0')
    expect(bar.attributes('aria-valuemax')).toBe('100')
    // Clamped to the track, so the screen reader needs `valueText` to hear «120 %».
    expect(bar.attributes('aria-valuenow')).toBe('100')
    expect(bar.attributes('aria-valuetext')).toBe('120 % · superat')
  })
})
