// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import type { NotificationPreferences } from '@/models/notificationPreferences'
import { flat } from '@/mocks/fixtures'
import {
  getNotificationPreferences,
  saveNotificationPreference,
} from '@/services/profile/notificationPreferencesService'
import NotificationsView from './NotificationsView.vue'

// The view is thin over useNotificationsViewModel: only the service is a fake, and the real ViewModel runs.
vi.mock('@/services/profile/notificationPreferencesService', () => ({
  getNotificationPreferences: vi.fn(),
  saveNotificationPreference: vi.fn(),
}))

const allOn: NotificationPreferences = { payments: true, requests: true, savings: true, budgets: true }

async function mountView(): Promise<VueWrapper> {
  const wrapper = mount(NotificationsView, {
    // The shell only provides the header and the menu; its slot is what this view renders.
    global: { stubs: { AppShell: { template: '<div><slot /></div>' } } },
  })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.mocked(getNotificationPreferences).mockReset().mockResolvedValue(allOn)
  vi.mocked(saveNotificationPreference).mockReset()
})

describe('NotificationsView', () => {
  it('NTP-01: four switches with their name and description in grey, all on', async () => {
    const wrapper = await mountView()

    const rows = wrapper.findAll('label.text')
    expect(rows.map((row) => row.find('.name').text())).toEqual(['Pagaments', 'Sol·licituds', 'Estalvi', 'Pressupostos'])
    expect(rows.map((row) => row.find('.description').text())).toEqual([
      "Enviaments fets i rebuts, i transferències d'altres bancs",
      'Et demanen diners o et rebutgen una sol·licitud',
      'Aportacions automàtiques i invitacions a guardioles',
      'Avisos del 80 % i del 100 %',
    ])
    const switches = wrapper.findAll('input[role="switch"]')
    expect(switches).toHaveLength(4)
    expect(switches.every((one) => (one.element as HTMLInputElement).checked)).toBe(true)
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('NTP-02: «Seguretat» shows «Sempre activa» in grey and has no switch', async () => {
    const wrapper = await mountView()

    const security = wrapper.find('.security-row')
    expect(security.find('.name').text()).toBe('Seguretat')
    expect(security.find('.text .description').text()).toBe('Codis, compte bloquejat i contrasenya')
    expect(security.find('.always').text()).toBe('Sempre activa')
    expect(security.find('input').exists()).toBe(false)
  })

  it('NTP-03: touching «Sol·licituds» saves that one key, flips the switch and shows «Preferències desades.»', async () => {
    vi.mocked(saveNotificationPreference).mockResolvedValue({ ...allOn, requests: false })
    const wrapper = await mountView()

    await wrapper.find('#notification-requests').setValue(false)
    await flushPromises()

    expect(saveNotificationPreference).toHaveBeenCalledExactlyOnceWith('requests', false)
    expect((wrapper.find('#notification-requests').element as HTMLInputElement).checked).toBe(false)
    expect(wrapper.find('.notice').text()).toBe('Preferències desades.')
  })

  it('NTP-04: a preference saved before shows off when the screen opens', async () => {
    vi.mocked(getNotificationPreferences).mockResolvedValue({ ...allOn, requests: false })
    const wrapper = await mountView()

    expect((wrapper.find('#notification-requests').element as HTMLInputElement).checked).toBe(false)
    expect((wrapper.find('#notification-payments').element as HTMLInputElement).checked).toBe(true)
  })

  it('NTP-05: when the save fails the switch goes back and the error message shows', async () => {
    vi.mocked(saveNotificationPreference).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
    const wrapper = await mountView()

    await wrapper.find('#notification-budgets').setValue(false)
    await flushPromises()

    expect((wrapper.find('#notification-budgets').element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.find('.save-error').text()).toBe("No s'han pogut desar les preferències. Torna-ho a provar.")
    expect(wrapper.find('.notice').exists()).toBe(false)
  })

  it('US-38, criterion 8: a load failure shows the generic message and «Reintentar» loads again', async () => {
    vi.mocked(getNotificationPreferences)
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce(allOn)
    const wrapper = await mountView()
    expect(flat(wrapper.find('.error-state'))).toBe(`${messageForCode('INTERNAL_ERROR')} Reintentar`)

    await wrapper.find('button.retry').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('input[role="switch"]')).toHaveLength(4)
  })
})
