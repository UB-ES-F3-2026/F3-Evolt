// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BaseDialog from './BaseDialog.vue'

const slots = {
  default: '<p id="dialog-body" class="body">Contingut</p>',
  footer: '<div class="buttons"><button class="first">Primer</button><button class="last">Últim</button></div><p class="server-error" role="alert">Error del servidor</p>',
}

describe('BaseDialog', () => {
  it('is a dialog named by its title, with the body and footer slots in DOM order', () => {
    const dialog = mount(BaseDialog, { props: { title: 'Títol' }, slots })

    const window = dialog.get('[role="dialog"]')
    expect(window.attributes('aria-modal')).toBe('true')
    expect(dialog.get(`#${window.attributes('aria-labelledby')}`).text()).toBe('Títol')
    expect(window.attributes('aria-describedby')).toBeUndefined()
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

  it('without trapFocus the focus still comes back to the opener, only Tab is not trapped', () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()

    const dialog = mount(BaseDialog, { attachTo: document.body, props: { title: 'Títol' }, slots })

    const last = dialog.get<HTMLButtonElement>('.last')
    last.element.focus()
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true, bubbles: true })
    document.body.dispatchEvent(tab)
    // Tab is the browser's: only a trapped window holds it.
    expect(tab.defaultPrevented).toBe(false)

    dialog.unmount()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })
  it('closes on Esc when the focus has fallen to the body, and not while the request runs', async () => {
    const dialog = mount(BaseDialog, { attachTo: document.body, props: { title: 'Títol' }, slots })

    // A click on a button that then disables itself drops the focus on the body, and the
    // page behind the window is what hears the key there.
    dialog.get<HTMLDivElement>('.dialog').element.blur()
    expect(document.activeElement).toBe(document.body)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true }))

    expect(dialog.emitted('cancel')).toHaveLength(1)

    await dialog.setProps({ busy: true })
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true }))

    expect(dialog.emitted('cancel')).toHaveLength(1)
    dialog.unmount()
  })

  it('with the focus on the body, Tab and Shift+Tab are caught and land inside the window', () => {
    const dialog = mount(BaseDialog, {
      attachTo: document.body,
      props: { title: 'Títol', trapFocus: true },
      slots,
    })

    dialog.get<HTMLDivElement>('.dialog').element.blur()
    expect(document.activeElement).toBe(document.body)
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true, bubbles: true })
    document.body.dispatchEvent(tab)

    expect(tab.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(dialog.get('.first').element)

    dialog.get<HTMLDivElement>('.dialog').element.blur()
    const shiftTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true, bubbles: true })
    document.body.dispatchEvent(shiftTab)

    expect(shiftTab.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(dialog.get('.last').element)

    dialog.unmount()
  })

  it('counts links and selects as part of the Tab order, like the buttons', async () => {
    const dialog = mount(BaseDialog, {
      attachTo: document.body,
      props: { title: 'Títol', trapFocus: true },
      slots: {
        default: '<select class="picker"><option>Op</option></select>',
        footer: '<div class="buttons"><button class="first">Primer</button><button class="last">Últim</button></div><a href="#fi" class="link">Fi</a>',
      },
    })

    const link = dialog.get<HTMLAnchorElement>('.link')
    link.element.focus()
    await link.trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(dialog.get('.picker').element)

    const picker = dialog.get<HTMLSelectElement>('.picker')
    picker.element.focus()
    await picker.trigger('keydown', { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(link.element)

    dialog.unmount()
  })

  it('names the description it renders itself, and only when it has one', () => {
    const dialog = mount(BaseDialog, { props: { title: 'Títol', message: 'No es pot desfer.' }, slots })

    const window = dialog.get('[role="dialog"]')
    expect(dialog.get(`#${window.attributes('aria-describedby')}`).text()).toBe('No es pot desfer.')

    const plain = mount(BaseDialog, { props: { title: 'Títol' }, slots })
    expect(plain.get('[role="dialog"]').attributes('aria-describedby')).toBeUndefined()
    dialog.unmount()
    plain.unmount()
  })

  it('while busy the window takes the focus back when it has fallen on the body', async () => {
    const dialog = mount(BaseDialog, { attachTo: document.body, props: { title: 'Títol' }, slots })

    // A click on a button that then disables itself drops the focus on the body.
    const first = dialog.get<HTMLButtonElement>('.first')
    first.element.focus()
    first.element.blur()
    await dialog.setProps({ busy: true })
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(document.activeElement).toBe(dialog.get('.dialog').element)
    dialog.unmount()
  })

  it('while busy it does not steal the focus a field inside the window holds', async () => {
    const dialog = mount(BaseDialog, {
      attachTo: document.body,
      props: { title: 'Títol' },
      slots: { default: '<input class="field" />', footer: '<button class="first">Primer</button>' },
    })

    const field = dialog.get<HTMLInputElement>('.field')
    field.element.focus()
    await dialog.setProps({ busy: true })
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(document.activeElement).toBe(field.element)
    dialog.unmount()
  })
})
