// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ProgressBar from './ProgressBar.vue'

describe('ProgressBar', () => {
  it('fills with the width it is given', () => {
    const bar = mount(ProgressBar, { props: { percent: 85 } })

    expect(bar.get('.fill').attributes('style')).toContain('width: 85%')
  })

  it('clamps anything outside 0–100', () => {
    expect(mount(ProgressBar, { props: { percent: -20 } }).get('.fill').attributes('style')).toContain(
      'width: 0%',
    )
    expect(mount(ProgressBar, { props: { percent: 120 } }).get('.fill').attributes('style')).toContain(
      'width: 100%',
    )
  })

  it('never paints a malformed percent: no «NaN %», no broken bar (S2)', () => {
    // The clamp alone does not stop NaN (Math.min(100, NaN) is NaN), and a string
    // would ride along until it reached the style: a percent that is not a finite
    // number reads as an empty track instead of a broken bar.
    for (const percent of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      '85' as unknown as number,
    ]) {
      const bar = mount(ProgressBar, { props: { percent, label: 'Pressupost de Menjar' } })

      expect(bar.get('.fill').attributes('style')).toContain('width: 0%')
      expect(bar.get('.fill').attributes('style')).not.toContain('NaN')
      expect(bar.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('0')
    }
  })

  it('paints the level of the budget the API sent', () => {
    expect(mount(ProgressBar, { props: { percent: 85, level: 'warning' } }).get('.fill').classes()).toContain(
      'warning',
    )
    expect(
      mount(ProgressBar, { props: { percent: 100, level: 'exceeded' } }).get('.fill').classes(),
    ).toContain('exceeded')
    // Without a level the bar keeps the purple of the chart, not a budget colour.
    expect(mount(ProgressBar, { props: { percent: 60 } }).get('.fill').classes()).not.toContain('warning')
  })

  it('is a progressbar only when it has a name, with the raw percent as its value', () => {
    const unnamed = mount(ProgressBar, { props: { percent: 100 } })

    expect(unnamed.find('[role="progressbar"]').exists()).toBe(false)
    expect(unnamed.attributes('aria-label')).toBeUndefined()
    expect(unnamed.attributes('aria-valuenow')).toBeUndefined()

    const named = mount(ProgressBar, {
      props: { percent: 100, label: 'Pressupost de Menjar', valueText: '120 % · superat' },
    })
    const bar = named.get('[role="progressbar"]')

    expect(bar.attributes('aria-label')).toBe('Pressupost de Menjar')
    expect(bar.attributes('aria-valuemin')).toBe('0')
    expect(bar.attributes('aria-valuemax')).toBe('100')
    // Clamped to the track, so the screen reader needs `valueText` to hear «120 %».
    expect(bar.attributes('aria-valuenow')).toBe('100')
    expect(bar.attributes('aria-valuetext')).toBe('120 % · superat')
  })

  it('keeps valueText off an unnamed bar (Q5)', () => {
    // Without a name there is no progressbar role, so a valuetext would hang on a
    // plain span where no assistive technology reads it.
    const unnamed = mount(ProgressBar, { props: { percent: 100, valueText: '120 % · superat' } })

    expect(unnamed.attributes('aria-valuetext')).toBeUndefined()
  })

  it('keeps one owner of the fill background (Q4)', () => {
    // The normal level paints the base colour of `.fill`: a second rule repeating
    // the same declaration would be a second owner of the same colour.
    // Vite rewrites a literal `new URL('./x', import.meta.url)` into the served asset
    // URL, so the base is held in a variable to read the real file.
    const here = import.meta.url
    const source = readFileSync(new URL('./ProgressBar.vue', here), 'utf8')

    expect(source).toContain('<style')
    const style = source.slice(source.indexOf('<style'))
    expect(style).not.toContain('.fill.normal')
    // Deleting the colour from every rule would also remove the second owner, so
    // the base `.fill` rule itself must still declare the background it owns.
    expect(style).toContain('.fill')
    expect(style.match(/\.fill\s*\{[^}]*background:/)).not.toBeNull()
  })
})
