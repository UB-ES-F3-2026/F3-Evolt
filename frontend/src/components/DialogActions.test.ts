// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DialogActions from './DialogActions.vue'

describe('DialogActions', () => {
  it('shows the cancel and the confirm button in order and emits their events', async () => {
    const row = mount(DialogActions, { props: { cancelLabel: 'Cancel·lar', confirmLabel: 'Desar' } })

    expect(row.findAll('button').map((button) => button.text())).toEqual(['Cancel·lar', 'Desar'])
    await row.get('.cancel').trigger('click')
    await row.get('.confirm').trigger('click')

    expect(row.emitted('cancel')).toHaveLength(1)
    expect(row.emitted('confirm')).toHaveLength(1)
  })

  it('without a cancel label there is a single confirm button', () => {
    const row = mount(DialogActions, { props: { confirmLabel: "D'acord" } })

    expect(row.findAll('button').map((button) => button.text())).toEqual(["D'acord"])
  })

  it('danger paints the confirm button and busy disables both buttons', () => {
    const row = mount(DialogActions, {
      props: { cancelLabel: 'Cancel·lar', confirmLabel: 'Eliminar', danger: true, busy: true },
    })

    expect(row.get('.confirm').classes()).toContain('danger')
    expect(row.findAll('button').every((button) => button.attributes('disabled') !== undefined)).toBe(true)
  })

  it('confirmDisabled blocks only the confirm button, the way «Desar» waits for a valid amount', () => {
    const row = mount(DialogActions, {
      props: { cancelLabel: 'Cancel·lar', confirmLabel: 'Desar', confirmDisabled: true },
    })

    expect(row.get('.confirm').attributes('disabled')).toBeDefined()
    expect(row.get('.cancel').attributes('disabled')).toBeUndefined()
  })

  it('keeps the space each window draws above the row (gap)', () => {
    const wide = mount(DialogActions, { props: { confirmLabel: 'Desar', gap: '1.25rem' } })
    expect(wide.get('.buttons').attributes('style')).toContain('margin-top: 1.25rem')

    const tight = mount(DialogActions, { props: { confirmLabel: 'Desar' } })
    expect(tight.get('.buttons').attributes('style')).toContain('margin-top: 1rem')
  })

  it('renders the leading button before the row and the notice line after it', () => {
    const row = mount(DialogActions, {
      props: { confirmLabel: 'Desar' },
      slots: {
        leading: '<button class="remove">Treure pressupost</button>',
        notice: '<p class="error" role="alert">Error</p>',
      },
    })

    const buttons = row.get('.buttons').element
    expect(buttons.previousElementSibling?.className).toBe('remove')
    expect(buttons.nextElementSibling?.className).toBe('error')
  })

  it('puts the keyboard on the confirm button when the window that opens on a question asks for it', async () => {
    const row = mount(DialogActions, {
      props: { confirmLabel: 'Eliminar', focusOnMount: true },
      attachTo: document.body,
    })
    await flushPromises()

    expect(document.activeElement).toBe(row.get('.confirm').element)
    row.unmount()
  })
})
