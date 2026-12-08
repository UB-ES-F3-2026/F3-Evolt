// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BaseDialog from './BaseDialog.vue'

const slots = {
  default: '<p id="dialog-body" class="body">Contingut</p>',
  footer: '<div class="buttons"><button class="first">Primer</button><button class="last">Últim</button></div>',
  alert: '<p class="server-error" role="alert">Error del servidor</p>',
}

describe('BaseDialog', () => {
  it('is a dialog named by its title, with the body, footer and alert slots in DOM order', () => {
    const dialog = mount(BaseDialog, { props: { title: 'Títol', describedBy: 'dialog-body' }, slots })

    const window = dialog.get('[role="dialog"]')
    expect(window.attributes('aria-modal')).toBe('true')
    expect(dialog.get(`#${window.attributes('aria-labelledby')}`).text()).toBe('Títol')
    expect(window.attributes('aria-describedby')).toBe('dialog-body')
    expect(Array.from(window.element.children).map((element) => element.className)).toEqual([
      'title',
      'body',
      'buttons',
      'server-error',
    ])
  })

  it('emits cancel on Esc and on a click on the backdrop, but not on a click inside the window', async () => {
    const dialog = mount(BaseDialog, { props: { title: 'Títol' }, slots })

    await dialog.get('.backdrop').trigger('keydown', { key: 'Escape' })
    await dialog.get('.backdrop').trigger('click')
    await dialog.get('.dialog').trigger('click')

    expect(dialog.emitted('cancel')).toHaveLength(2)
  })

  it('while busy nothing closes the window and the screen reader is told', async () => {
    const dialog = mount(BaseDialog, { props: { title: 'Títol', busy: true }, slots })

    expect(dialog.get('[role="dialog"]').attributes('aria-busy')).toBe('true')
    await dialog.get('.backdrop').trigger('keydown', { key: 'Escape' })
    await dialog.get('.backdrop').trigger('click')

    expect(dialog.emitted('cancel')).toBeUndefined()
  })

  it('titleCentered centres the title of a single-button notice', () => {
    const centered = mount(BaseDialog, { props: { title: 'Atenció', titleCentered: true }, slots })
    expect(centered.get('.title').classes()).toContain('centered')

    const left = mount(BaseDialog, { props: { title: 'Segur?' }, slots })
    expect(left.get('.title').classes()).not.toContain('centered')
  })

  it('with trapFocus Tab goes round the window and the focus returns to the opener', async () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()

    const dialog = mount(BaseDialog, {
      attachTo: document.body,
      props: { title: 'Títol', trapFocus: true },
      slots,
    })

    const last = dialog.get<HTMLButtonElement>('.last')
    last.element.focus()
    await last.trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(dialog.get('.first').element)

    await dialog.get('.first').trigger('keydown', { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last.element)

    dialog.unmount()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  it('without trapFocus the window does not give the focus back to the opener', () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()

    const dialog = mount(BaseDialog, { attachTo: document.body, props: { title: 'Títol' }, slots })

    dialog.get<HTMLButtonElement>('.first').element.focus()
    expect(document.activeElement).toBe(dialog.get('.first').element)

    dialog.unmount()

    expect(document.activeElement).not.toBe(opener)
    opener.remove()
  })
})
