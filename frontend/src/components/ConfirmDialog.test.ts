// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ConfirmDialog from './ConfirmDialog.vue'

describe('ConfirmDialog', () => {
  it('is a modal dialog named by its title, with the message under it', () => {
    const dialog = mount(ConfirmDialog, {
      props: { title: 'Segur?', message: 'No es pot desfer.', confirmLabel: 'Eliminar', cancelLabel: 'Cancel·lar' },
    })

    const window = dialog.get('[role="dialog"]')
    expect(window.attributes('aria-modal')).toBe('true')
    expect(dialog.get(`#${window.attributes('aria-labelledby')}`).text()).toBe('Segur?')
    expect(dialog.get(`#${window.attributes('aria-describedby')}`).text()).toBe('No es pot desfer.')
    expect(dialog.findAll('button').map((button) => button.text())).toEqual(['Cancel·lar', 'Eliminar'])
  })

  it('emits confirm and cancel from their buttons', async () => {
    const dialog = mount(ConfirmDialog, {
      props: { title: 'Segur?', confirmLabel: 'Eliminar', cancelLabel: 'Cancel·lar', danger: true },
    })

    expect(dialog.get('.confirm').classes()).toContain('danger')
    await dialog.get('.cancel').trigger('click')
    await dialog.get('.confirm').trigger('click')

    expect(dialog.emitted('cancel')).toHaveLength(1)
    expect(dialog.emitted('confirm')).toHaveLength(1)
  })

  it('Esc and a click on the backdrop cancel a question', async () => {
    const dialog = mount(ConfirmDialog, { props: { title: 'Segur?', confirmLabel: 'Sí', cancelLabel: 'No' } })

    await dialog.get('.backdrop').trigger('keydown', { key: 'Escape' })
    await dialog.get('.backdrop').trigger('click')
    // A click inside the window is not a click on the backdrop.
    await dialog.get('.dialog').trigger('click')

    expect(dialog.emitted('cancel')).toHaveLength(2)
    expect(dialog.emitted('confirm')).toBeUndefined()
  })

  it('a notice has a single button, and every way out confirms it', async () => {
    const dialog = mount(ConfirmDialog, { props: { title: 'Atenció', confirmLabel: "D'acord" } })

    expect(dialog.findAll('button').map((button) => button.text())).toEqual(["D'acord"])
    expect(dialog.find('[role="dialog"]').attributes('aria-describedby')).toBeUndefined()
    await dialog.get('.backdrop').trigger('keydown', { key: 'Escape' })
    await dialog.get('.backdrop').trigger('click')

    expect(dialog.emitted('confirm')).toHaveLength(2)
  })

  it('while busy both buttons are disabled and nothing closes it', async () => {
    const dialog = mount(ConfirmDialog, {
      props: { title: 'Segur?', confirmLabel: 'Eliminar', cancelLabel: 'Cancel·lar', busy: true },
    })

    expect(dialog.findAll('button').every((button) => button.attributes('disabled') !== undefined)).toBe(true)
    await dialog.get('.backdrop').trigger('keydown', { key: 'Escape' })
    await dialog.get('.backdrop').trigger('click')

    expect(dialog.emitted('cancel')).toBeUndefined()
  })

  it('moves the focus to the confirm button when it opens', async () => {
    const dialog = mount(ConfirmDialog, {
      props: { title: 'Segur?', confirmLabel: 'Eliminar', cancelLabel: 'Cancel·lar' },
      attachTo: document.body,
    })
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(document.activeElement).toBe(dialog.get('.confirm').element)
    dialog.unmount()
  })

  it('US-40: after a failed action the focus goes back to the window, so Esc still closes it', async () => {
    const dialog = mount(ConfirmDialog, {
      props: { title: 'Rebutjar sol·licitud', confirmLabel: 'Rebutjar', cancelLabel: 'Cancel·lar', danger: true },
      attachTo: document.body,
    })
    await new Promise((resolve) => setTimeout(resolve, 0))

    // The request runs: the buttons are disabled and the browser drops the focus out of
    // the window (jsdom does not do it by itself, so the test moves it out).
    await dialog.setProps({ busy: true })
    const outside = document.body.appendChild(document.createElement('button'))
    outside.focus()
    expect(document.activeElement).toBe(outside)

    // The server answers with an error: the window stays open with the text.
    await dialog.setProps({ busy: false, error: 'S\'ha produït un error inesperat. Torna-ho a provar més tard.' })
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(document.activeElement).toBe(dialog.get('.confirm').element)
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(dialog.emitted('cancel')).toHaveLength(1)
    dialog.unmount()
    outside.remove()
  })

  it('does not move the focus when it is already inside the window after the action', async () => {
    const dialog = mount(ConfirmDialog, {
      props: { title: 'Segur?', confirmLabel: 'Eliminar', cancelLabel: 'Cancel·lar' },
      attachTo: document.body,
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    await dialog.setProps({ busy: true })
    await dialog.setProps({ busy: false })
    ;(dialog.get('.cancel').element as HTMLButtonElement).focus()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(document.activeElement).toBe(dialog.get('.cancel').element)
    dialog.unmount()
  })

  it('US-40: an error goes in red under the buttons and the window stays open', () => {
    const wrapper = mount(ConfirmDialog, {
      props: { title: 'Rebutjar sol·licitud', confirmLabel: 'Rebutjar', cancelLabel: 'Cancel·lar', danger: true, error: 'Error' },
    })

    expect(wrapper.find('.buttons + .error[role="alert"]').text()).toBe('Error')
  })

  it('without an error there is no error line', () => {
    const wrapper = mount(ConfirmDialog, { props: { title: 'Títol', confirmLabel: 'D\'acord' } })

    expect(wrapper.find('.error').exists()).toBe(false)
  })

  it('F2 · Tab stays inside the question and closing gives the focus back to the opener', async () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()

    const dialog = mount(ConfirmDialog, {
      attachTo: document.body,
      props: { title: 'Segur?', confirmLabel: 'Eliminar', cancelLabel: 'Cancel·lar', danger: true },
    })
    await new Promise((resolve) => setTimeout(resolve, 0))

    const confirm = dialog.get<HTMLButtonElement>('.confirm')
    confirm.element.focus()
    await confirm.trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(dialog.get('.cancel').element)

    await dialog.get('.cancel').trigger('keydown', { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(confirm.element)

    dialog.unmount()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  it('F4 · while the request runs the window takes the focus back from the body', async () => {
    const dialog = mount(ConfirmDialog, {
      attachTo: document.body,
      props: { title: 'Segur?', confirmLabel: 'Eliminar', cancelLabel: 'Cancel·lar' },
    })
    await new Promise((resolve) => setTimeout(resolve, 0))

    // The click that starts the request disables the button it lands on.
    dialog.get<HTMLButtonElement>('.confirm').element.blur()
    await dialog.setProps({ busy: true })
    await new Promise((resolve) => setTimeout(resolve, 0))

    const window = dialog.get('[role="dialog"]')
    expect(document.activeElement).toBe(window.element)
    expect(window.attributes('aria-busy')).toBe('true')
    dialog.unmount()
  })
})

