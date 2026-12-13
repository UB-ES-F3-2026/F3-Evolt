// @vitest-environment jsdom
import { flushPromises, mount, RouterLinkStub, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { messageForCode } from '@/models/errorMessages'
import type { AutoContribution, Pot } from '@/models/pot'
import {
  editAutoContribution,
  getAutoContribution,
  getPots,
  scheduleAutoContribution,
} from '@/services/pots/potsService'
import AutoContributionView from './AutoContributionView.vue'

// The view is thin over useAutoContributionViewModel, so the services and the router it talks
// to are mocked and the real viewmodel runs: mount triggers `load` onMounted (US-21).
vi.mock('@/services/pots/potsService', () => ({
  getPots: vi.fn(),
  scheduleAutoContribution: vi.fn(),
  getAutoContribution: vi.fn(),
  editAutoContribution: vi.fn(),
}))

const router = { replace: vi.fn(() => Promise.resolve()) }
// The viewmodel's default dependencies go back to the pot after the confirmation (AUP-05).
// A reactive `query`, like the real router's, so the view can follow `?mode=edit` while mounted.
const route = reactive<{ query: Record<string, string> }>({ query: {} })
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => router,
  useRoute: () => route,
}))

const vacances: Pot = {
  id: 'pot-01',
  name: 'Vacances',
  balance: 15000,
  target: 100000,
  color: 'blue',
  shared: false,
  isCreator: true,
  myContribution: null,
  members: null,
}
const scheduled: AutoContribution = {
  potId: 'pot-01',
  amount: 2500,
  frequency: 'monthly',
  day: 1,
  status: 'active',
  pausedReason: null,
  nextDate: '2026-12-01T00:00:00+01:00',
}

beforeEach(() => {
  vi.useRealTimers()
  vi.mocked(getPots).mockReset()
  vi.mocked(scheduleAutoContribution).mockReset()
  vi.mocked(getAutoContribution).mockReset()
  vi.mocked(editAutoContribution).mockReset()
  router.replace.mockClear()
  vi.mocked(getPots).mockResolvedValue({ items: [vacances], invitations: [] })
  // Back to create mode: a test that wants US-41 edit mode sets the query itself.
  setRouteQuery({})
})

/** The route the screen reads: an empty query is create mode, `{ mode: 'edit' }` is «Editar». */
function setRouteQuery(query: Record<string, string>): void {
  route.query = query
}

async function mountView(): Promise<VueWrapper> {
  const wrapper = mount(AutoContributionView, {
    props: { potId: 'pot-01' },
    global: {
      stubs: {
        // The shell only provides layout; its slot is what the view renders.
        AppShell: { template: '<div><slot /></div>' },
        RouterLink: RouterLinkStub,
      },
    },
  })
  await flushPromises()
  return wrapper
}

/** The option labels of the day select, placeholder left out. */
function dayOptionLabels(screen: VueWrapper): string[] {
  return screen
    .findAll('#auto-day option')
    .slice(1)
    .map((option) => option.text())
}

function submitButton(screen: VueWrapper): DOMWrapper<Element> {
  return screen.find('button[type="submit"]')
}

/** The value Vue keeps on an option: it must be the number the viewmodel holds, not its text. */
function optionValue(option: DOMWrapper<Element>): unknown {
  return (option.element as HTMLOptionElement & { _value?: unknown })._value
}

describe('AutoContributionView', () => {
  it('draws the form with «Cada mes» already chosen and «Programar» waiting for a day (AUP-02)', async () => {
    const screen = await mountView()

    expect(screen.find('.back-link').text()).toContain('Vacances')
    expect(screen.text()).toContain('Import')
    expect(screen.text()).toContain('Freqüència')

    const chips = screen.findAll('.chip')
    expect(chips.map((chip) => chip.text())).toEqual(['Cada setmana', 'Cada mes'])
    // Decision: «Cada mes» is the frequency the mockup shows selected.
    expect(chips[0].classes()).not.toContain('sel')
    expect(chips[1].classes()).toContain('sel')

    expect(screen.text()).toContain('Dia del mes')
    expect(dayOptionLabels(screen)).toEqual(Array.from({ length: 28 }, (_, index) => `${index + 1}`))
    expect(screen.find('.hint').text()).toBe('Del 1 al 28.')
    // The day starts unset: the select sits on its disabled placeholder (US-21, criterion 2).
    const select = screen.find('#auto-day').element as HTMLSelectElement
    expect(select.selectedIndex).toBe(0)
    expect(select.options[0].text).toBe('Tria un dia')
    // Nothing typed yet, so no field error message is rendered.
    expect(screen.find('#auto-amount-error').exists()).toBe(false)

    expect(submitButton(screen).text()).toBe('Programar')
    expect(submitButton(screen).attributes('disabled')).toBeDefined()
  })

  it('swaps the day select to the weekdays and forgets the chosen day on «Cada setmana» (AUP-03)', async () => {
    const screen = await mountView()
    await screen.find('#auto-day').setValue('15')
    expect((screen.find('#auto-day').element as HTMLSelectElement).value).toBe('15')

    await screen.findAll('.chip')[0].find('input').setValue(true)

    expect(screen.findAll('.chip')[0].classes()).toContain('sel')
    expect(screen.text()).toContain('Dia de la setmana')
    expect(dayOptionLabels(screen)).toEqual([
      'dilluns',
      'dimarts',
      'dimecres',
      'dijous',
      'divendres',
      'dissabte',
      'diumenge',
    ])
    expect(screen.find('.hint').text()).toBe('De dilluns a diumenge.')
    // The option values are the ISO weekdays the contract asks for, not their names.
    expect(optionValue(screen.findAll('#auto-day option')[4])).toBe(4)
    // A monthly day is not a weekly one, so the select goes back to «Tria un dia».
    const select = screen.find('#auto-day').element as HTMLSelectElement
    expect(select.selectedIndex).toBe(0)
    expect(select.options[0].text).toBe('Tria un dia')
  })

  it('enables «Programar» only with a valid amount AND a day, and explains a zero (AUP-02 and AUP-04)', async () => {
    const screen = await mountView()

    await screen.find('#auto-amount').setValue('25')
    expect(submitButton(screen).attributes('disabled')).toBeDefined()

    await screen.find('#auto-day').setValue('1')
    expect(submitButton(screen).attributes('disabled')).toBeUndefined()

    await screen.find('#auto-amount').setValue('0')

    expect(screen.find('#auto-amount-error').text()).toBe(messageForCode('INVALID_AMOUNT'))
    expect(screen.find('.field').classes()).toContain('invalid')
    expect(submitButton(screen).attributes('disabled')).toBeDefined()
  })

  it('sends cents and shows «Aportació automàtica programada.» before going back (AUP-05)', async () => {
    vi.mocked(scheduleAutoContribution).mockResolvedValue(scheduled)
    const screen = await mountView()
    await screen.find('#auto-amount').setValue('25')
    await screen.find('#auto-day').setValue('1')

    // The confirmation stays 1500 ms on screen before going back, so the clock is faked from
    // here: `advanceTimersByTimeAsync` also flushes the pending POST promise.
    vi.useFakeTimers()
    await screen.find('form').trigger('submit')
    await vi.advanceTimersByTimeAsync(0)

    expect(scheduleAutoContribution).toHaveBeenCalledWith('pot-01', {
      amount: 2500,
      frequency: 'monthly',
      day: 1,
    })
    const success = screen.find('[role="status"]')
    expect(success.text()).toContain('Aportació automàtica programada.')
    expect(screen.find('form').exists()).toBe(false)

    await vi.advanceTimersByTimeAsync(1500)

    expect(router.replace).toHaveBeenCalledWith({ name: 'pot', params: { potId: 'pot-01' } })
  })

  it('keeps the form and puts a server error after «Programar» (AC10 and AUP-09)', async () => {
    vi.mocked(scheduleAutoContribution).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
    const screen = await mountView()
    await screen.find('#auto-amount').setValue('25')
    await screen.find('#auto-day').setValue('1')

    await screen.find('form').trigger('submit')
    await flushPromises()

    const message = messageForCode('INTERNAL_ERROR')
    const error = screen.find('.submit-error').element
    expect(error.textContent).toBe(message)
    expect(error.getAttribute('role')).toBe('alert')
    // DOCUMENT_POSITION_FOLLOWING: the message comes after the button.
    expect(
      submitButton(screen).element.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(screen.find('form').exists()).toBe(true)
    expect(screen.find('[role="status"]').exists()).toBe(false)
  })

  it('edit form preloads «25,00», «Cada mes» and day 1 and asks to «Desar» (US-41, AC-4)', async () => {
    setRouteQuery({ mode: 'edit' })
    vi.mocked(getAutoContribution).mockResolvedValue(scheduled)
    const screen = await mountView()

    expect((screen.find('#auto-amount').element as HTMLInputElement).value).toBe('25,00')
    const chips = screen.findAll('.chip')
    expect(chips[0].classes()).not.toContain('sel')
    expect(chips[1].classes()).toContain('sel')
    // The day survives the frequency watcher: the prefill shows the saved plan, not an empty select.
    expect((screen.find('#auto-day').element as HTMLSelectElement).value).toBe('1')

    expect(submitButton(screen).text()).toBe('Desar')
    expect(screen.text()).not.toContain('Programar')
    expect(submitButton(screen).attributes('disabled')).toBeUndefined()
  })

  it('saving the edit calls the edit endpoint and shows «Aportació automàtica actualitzada.» (US-41, AC-4)', async () => {
    setRouteQuery({ mode: 'edit' })
    vi.mocked(getAutoContribution).mockResolvedValue(scheduled)
    vi.mocked(editAutoContribution).mockResolvedValue({ ...scheduled, amount: 4000 })
    const screen = await mountView()
    await screen.find('#auto-amount').setValue('40')

    // Same 1500 ms confirmation as the create flow, so the clock is faked from here (AUP-05).
    vi.useFakeTimers()
    await screen.find('form').trigger('submit')
    await vi.advanceTimersByTimeAsync(0)

    expect(editAutoContribution).toHaveBeenCalledWith('pot-01', {
      amount: 4000,
      frequency: 'monthly',
      day: 1,
    })
    expect(scheduleAutoContribution).not.toHaveBeenCalled()
    expect(screen.find('[role="status"]').text()).toContain('Aportació automàtica actualitzada.')

    await vi.advanceTimersByTimeAsync(1500)

    expect(router.replace).toHaveBeenCalledWith({ name: 'pot', params: { potId: 'pot-01' } })
  })

  it('follows ?mode=edit while it is mounted and reopens the form for the other job (Q9)', async () => {
    vi.mocked(getAutoContribution).mockResolvedValue(scheduled)
    const screen = await mountView()
    expect(submitButton(screen).text()).toBe('Programar')

    // Following the «Editar» link of the card swaps the query without leaving the screen.
    setRouteQuery({ mode: 'edit' })
    await flushPromises()

    expect(submitButton(screen).text()).toBe('Desar')
    expect((screen.find('#auto-amount').element as HTMLInputElement).value).toBe('25,00')
    expect((screen.find('#auto-day').element as HTMLSelectElement).value).toBe('1')

    // And back: the form drops the plan it was editing instead of saving over it.
    setRouteQuery({})
    await flushPromises()

    expect(submitButton(screen).text()).toBe('Programar')
    expect((screen.find('#auto-amount').element as HTMLInputElement).value).toBe('')
    expect(submitButton(screen).attributes('disabled')).toBeDefined()
  })

  it('editing a plan that no longer exists shows the generic §19.9 text (US-41, AC-4)', async () => {
    setRouteQuery({ mode: 'edit' })
    vi.mocked(getAutoContribution).mockResolvedValue(null)
    const screen = await mountView()

    expect(screen.find('.error-state .message').text()).toBe(
      messageForCode('AUTO_CONTRIBUTION_NOT_FOUND'),
    )
    expect(screen.find('form').exists()).toBe(false)
  })
})
