// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BudgetDialog from './BudgetDialog.vue'

function mountDialog(props: Record<string, unknown> = {}, initial = '280,00') {
  const wrapper = mount(BudgetDialog, {
    attachTo: document.body,
    props: {
      title: 'Pressupost de Menjar',
      hasBudget: true,
      canSave: true,
      modelValue: initial,
      'onUpdate:modelValue': (amount: string) => wrapper.setProps({ modelValue: amount }),
      ...props,
    },
  })
  return wrapper
}

describe('BudgetDialog (US-35)', () => {
  it('AC3 · is a modal dialog with the category, the amount in euros and the two buttons', () => {
    const dialog = mountDialog()

    const window = dialog.get('[role="dialog"]')
    expect(window.attributes('aria-modal')).toBe('true')
    expect(dialog.get(`#${window.attributes('aria-labelledby')}`).text()).toBe('Pressupost de Menjar')
    expect(dialog.get('label').text()).toBe('Import mensual')
    expect(dialog.get('input').element.value).toBe('280,00')
    expect(dialog.findAll('button').map((button) => button.text())).toEqual([
      'Treure pressupost',
      'Cancel·lar',
      'Desar',
    ])
    dialog.unmount()
  })

  it('AC3 · without a budget there is no «Treure pressupost»', () => {
    const dialog = mountDialog({ hasBudget: false }, '')

    expect(dialog.findAll('button').map((button) => button.text())).toEqual(['Cancel·lar', 'Desar'])
    dialog.unmount()
  })

  it('AC4 · «Desar» is disabled while the amount cannot be saved, and the typed amount goes up', async () => {
    const dialog = mountDialog({ canSave: false }, '')

    expect(dialog.get('.confirm').attributes('disabled')).toBeDefined()

    await dialog.get('input').setValue('300')

    expect(dialog.props('modelValue')).toBe('300')
    dialog.unmount()
  })

  it('AC4 · the amount error shows under the field and is announced', () => {
    const dialog = mountDialog({ amountError: "L'import ha de ser més gran que 0.", canSave: false })

    expect(dialog.get('[role="alert"]').text()).toBe("L'import ha de ser més gran que 0.")
    expect(dialog.get('input').attributes('aria-invalid')).toBe('true')
    expect(dialog.get('.field').classes()).toContain('invalid')
    dialog.unmount()
  })

  it('AC3 · «Desar», «Cancel·lar» and «Treure pressupost» emit their event', async () => {
    const dialog = mountDialog()

    await dialog.get('.confirm').trigger('click')
    await dialog.get('.cancel').trigger('click')
    await dialog.get('.remove').trigger('click')

    expect(dialog.emitted('save')).toHaveLength(1)
    expect(dialog.emitted('cancel')).toHaveLength(1)
    expect(dialog.emitted('remove')).toHaveLength(1)
    dialog.unmount()
  })

  it('AC4 · Esc and a click outside cancel; a click inside does not', async () => {
    const dialog = mountDialog()

    await dialog.get('.dialog').trigger('click')
    await dialog.get('.backdrop').trigger('click')
    await dialog.get('.backdrop').trigger('keydown', { key: 'Escape' })

    expect(dialog.emitted('cancel')).toHaveLength(2)
    dialog.unmount()
  })

  it('AC9 · the answer of the server shows under the buttons and the window stays open', () => {
    const dialog = mountDialog({ error: 'No hi ha connexió amb el servidor. Torna-ho a provar.' })

    const alerts = dialog.findAll('[role="alert"]')
    expect(alerts).toHaveLength(1)
    expect(alerts[0]?.text()).toBe('No hi ha connexió amb el servidor. Torna-ho a provar.')
    expect(dialog.get('.buttons').element.nextElementSibling).toBe(alerts[0]?.element)
    dialog.unmount()
  })

  it('AC9 · while the request runs nothing closes the window', async () => {
    const dialog = mountDialog({ busy: true })

    expect(dialog.findAll('button').every((button) => button.attributes('disabled') !== undefined)).toBe(true)
    await dialog.get('.backdrop').trigger('click')
    await dialog.get('.backdrop').trigger('keydown', { key: 'Escape' })

    expect(dialog.emitted('cancel')).toBeUndefined()
    dialog.unmount()
  })

  it('starts with the keyboard on the amount', async () => {
    const dialog = mountDialog()

    // The focus runs after a nextTick in the component's onMounted.
    await flushPromises()

    expect(document.activeElement).toBe(dialog.get('input').element)
    dialog.unmount()
  })

  it('AC4 · Enter in the field saves, but only when the amount can be saved', async () => {
    const dialog = mountDialog()
    await flushPromises()

    await dialog.get('input').trigger('keydown', { key: 'Enter' })
    expect(dialog.emitted('save')).toHaveLength(1)

    await dialog.setProps({ canSave: false })
    await dialog.get('input').trigger('keydown', { key: 'Enter' })
    expect(dialog.emitted('save')).toHaveLength(1)
    dialog.unmount()
  })

  it('keeps Tab inside the window and gives the focus back to the row that opened it', async () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()

    const dialog = mountDialog()
    await flushPromises()
    const buttons = dialog.findAll('button')
    const last = buttons[buttons.length - 1]

    last.element.focus()
    await last?.trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(dialog.get('input').element)

    await dialog.get('input').trigger('keydown', { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last?.element)

    dialog.unmount()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  it('AC9 · while the request runs the window says it is busy', () => {
    const dialog = mountDialog({ busy: true })

    expect(dialog.get('[role="dialog"]').attributes('aria-busy')).toBe('true')
    dialog.unmount()
  })

  it('F2 · while the request runs the amount stays in the Tab order (readonly, not disabled)', async () => {
    const dialog = mountDialog({ busy: true })
    await flushPromises()

    const input = dialog.get('input')
    input.element.focus()
    // jsdom never moves the focus on Tab the way a browser does, so the trap is observed
    // through the key it cancels: with every button disabled the field is the only stop,
    // so Tab wraps onto it instead of escaping the window.
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
    input.element.dispatchEvent(tab)

    expect(tab.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(input.element)
    expect(input.attributes('readonly')).toBeDefined()
    expect(input.attributes('disabled')).toBeUndefined()
    dialog.unmount()
  })

  it('when the request starts the field takes the focus, so the busy state is announced', async () => {
    const dialog = mountDialog()
    await flushPromises()

    // The click that starts the request leaves the focus on the button it disables,
    // and a disabled button announces nothing: the readonly field takes the focus back.
    dialog.get<HTMLButtonElement>('.confirm').element.focus()
    await dialog.setProps({ busy: true })

    expect(document.activeElement).toBe(dialog.get('input').element)
    dialog.unmount()
  })
})
