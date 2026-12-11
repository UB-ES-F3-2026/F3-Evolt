import { describe, expect, it, vi } from 'vitest'
import { PREFERENCES_ERROR_MESSAGE, type NotificationPreferences } from '@/models/notificationPreferences'
import { useNotificationsViewModel } from './useNotificationsViewModel'

const allOn: NotificationPreferences = { payments: true, requests: true, savings: true, budgets: true }

function setup(overrides: Partial<Parameters<typeof useNotificationsViewModel>[0]> = {}) {
  const dependencies = {
    getNotificationPreferences: vi.fn().mockResolvedValue(allOn),
    saveNotificationPreference: vi.fn(),
    ...overrides,
  }
  const timers: (() => void)[] = []
  const vm = useNotificationsViewModel(dependencies, (done) => timers.push(done))
  return { vm, dependencies, timers }
}

describe('useNotificationsViewModel', () => {
  it('US-38, criterion 4: loads the preferences of the server', async () => {
    const { vm } = setup()
    await vm.load()

    expect(vm.preferences.value).toEqual(allOn)
    expect(vm.isLoading.value).toBe(false)
  })

  it('US-38, criterion 8: a load error gives a message and «load» can be repeated', async () => {
    const getNotificationPreferences = vi
      .fn()
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce(allOn)
    const { vm } = setup({ getNotificationPreferences })

    await vm.load()
    expect(vm.loadError.value).not.toBeNull()
    await vm.load()
    expect(vm.loadError.value).toBeNull()
    expect(vm.preferences.value).toEqual(allOn)
  })

  it('US-38, criterion 5: the switch flips at once, saves ONE key and then shows «Preferències desades.»', async () => {
    let finish: (value: NotificationPreferences) => void = () => {}
    const saveNotificationPreference = vi.fn(() => new Promise<NotificationPreferences>((resolve) => (finish = resolve)))
    const { vm, timers } = setup({ saveNotificationPreference })
    await vm.load()

    const saving = vm.toggle('requests')
    expect(vm.preferences.value?.requests).toBe(false)
    expect(saveNotificationPreference).toHaveBeenCalledExactlyOnceWith('requests', false)
    expect(vm.notice.value).toBeNull()

    finish({ ...allOn, requests: false })
    await saving

    expect(vm.preferences.value).toEqual({ ...allOn, requests: false })
    expect(vm.notice.value).toBe('Preferències desades.')
    timers.forEach((done) => done())
    expect(vm.notice.value).toBeNull()
  })

  it('US-38, criterion 8: on any error the switch goes back and the error message shows', async () => {
    const saveNotificationPreference = vi.fn().mockRejectedValue(new Error('network'))
    const { vm } = setup({ saveNotificationPreference })
    await vm.load()

    await vm.toggle('budgets')

    expect(vm.preferences.value?.budgets).toBe(true)
    expect(vm.saveError.value).toBe(PREFERENCES_ERROR_MESSAGE)
    expect(vm.notice.value).toBeNull()
  })

  it('US-38, criterion 5: a switch is disabled while its save is pending, so a second tap does nothing', async () => {
    let finish: (value: NotificationPreferences) => void = () => {}
    const saveNotificationPreference = vi.fn(() => new Promise<NotificationPreferences>((resolve) => (finish = resolve)))
    const { vm } = setup({ saveNotificationPreference })
    await vm.load()

    const saving = vm.toggle('payments')
    expect(vm.isPending('payments')).toBe(true)
    expect(vm.isPending('savings')).toBe(false)
    await vm.toggle('payments')
    expect(saveNotificationPreference).toHaveBeenCalledTimes(1)

    finish({ ...allOn, payments: false })
    await saving
    expect(vm.isPending('payments')).toBe(false)
  })

  it('a new tap clears the previous save error', async () => {
    const saveNotificationPreference = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ ...allOn, payments: false })
    const { vm } = setup({ saveNotificationPreference })
    await vm.load()

    await vm.toggle('payments')
    expect(vm.saveError.value).not.toBeNull()
    await vm.toggle('payments')

    expect(vm.saveError.value).toBeNull()
    expect(vm.preferences.value?.payments).toBe(false)
  })
})
