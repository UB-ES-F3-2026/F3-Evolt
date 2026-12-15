// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { changePassword } from '@/services/profile/passwordService'
import ChangePasswordView from './ChangePasswordView.vue'

// The view is thin over useChangePasswordViewModel: only the service is a fake, and the real
// ViewModel runs. The router is real, so going back to «Perfil» is a real navigation.
vi.mock('@/services/profile/passwordService', () => ({ changePassword: vi.fn() }))

async function mountView(): Promise<{ wrapper: VueWrapper; router: Router }> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/profile', name: 'profile', component: { template: '<div />' } },
      { path: '/profile/password', name: 'change-password', component: { template: '<div />' } },
    ],
  })
  await router.push('/profile/password')
  const wrapper = mount(ChangePasswordView, {
    global: {
      plugins: [router],
      // The shell only provides the header and the menu; the back link is checked on its props.
      stubs: { AppShell: { props: ['title', 'back', 'backTo', 'backLabel'], template: '<div :data-title="title" :data-back-to="backTo" :data-back-label="backLabel"><slot /></div>' } },
    },
  })
  await flushPromises()
  return { wrapper: wrapper as VueWrapper, router }
}

async function fill(wrapper: VueWrapper, current: string, next: string, repeat: string): Promise<void> {
  await wrapper.find('#current-password').setValue(current)
  await wrapper.find('#new-password').setValue(next)
  await wrapper.find('#repeat-password').setValue(repeat)
}

beforeEach(() => {
  vi.mocked(changePassword).mockReset()
})

describe('ChangePasswordView', () => {
  it('US-37, criterion 1 and CCP-01: the three password fields, the grey hint and the disabled button', async () => {
    const { wrapper } = await mountView()

    const root = wrapper.find('[data-title]')
    expect(root.attributes('data-title')).toBe('Canviar la contrasenya')
    expect(root.attributes('data-back-to')).toBe('/profile')
    expect(root.attributes('data-back-label')).toBe('← Perfil')
    expect(wrapper.findAll('label').map((label) => label.text())).toEqual([
      'Contrasenya actual',
      'Contrasenya nova',
      'Repeteix la contrasenya nova',
    ])
    expect(wrapper.findAll('input').map((input) => input.attributes('type'))).toEqual(['password', 'password', 'password'])
    expect(wrapper.find('.hint').text()).toBe('Mínim 8 caràcters, amb una majúscula i un número.')
    expect(wrapper.find('button').text()).toBe('Canviar la contrasenya')
    expect(wrapper.find('button').attributes('disabled')).toBeDefined()
  })

  it('US-37, criterion 2 and CCP-02: the button stays disabled until the three fields are filled', async () => {
    const { wrapper } = await mountView()

    await wrapper.find('#current-password').setValue('Evolt2026')
    await wrapper.find('#new-password').setValue('Platja2026')
    expect(wrapper.find('button').attributes('disabled')).toBeDefined()

    await wrapper.find('#repeat-password').setValue('Platja2026')
    expect(wrapper.find('button').attributes('disabled')).toBeUndefined()
  })

  it('US-37, criterion 3 and CCP-04: «Les contrasenyes no coincideixen» shows under the third field', async () => {
    const { wrapper } = await mountView()
    await fill(wrapper, 'Evolt2026', 'Platja2026', 'Platja2025')

    await wrapper.find('form').trigger('submit')

    expect(wrapper.find('#repeat-password-error').text()).toBe('Les contrasenyes no coincideixen')
    expect(changePassword).not.toHaveBeenCalled()
  })

  it('US-37, criterion 4 and CCP-06: a wrong current password shows its message and empties the field', async () => {
    vi.mocked(changePassword).mockRejectedValue({ code: 'WRONG_CURRENT_PASSWORD', message: 'x' })
    const { wrapper } = await mountView()
    await fill(wrapper, 'Dolenta1', 'Platja2026', 'Platja2026')

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('#current-password-error').text()).toBe('La contrasenya actual no és correcta.')
    expect((wrapper.find('#current-password').element as HTMLInputElement).value).toBe('')
  })

  it('US-37, criterion 6 and CCP-08: changed, it goes back to «Perfil» carrying the notice', async () => {
    vi.mocked(changePassword).mockResolvedValue({ status: 'ok' })
    const { wrapper, router } = await mountView()
    const push = vi.spyOn(router, 'push')
    await fill(wrapper, 'Evolt2026', 'Platja2026', 'Platja2026')

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(changePassword).toHaveBeenCalledWith({ currentPassword: 'Evolt2026', newPassword: 'Platja2026' })
    expect(push).toHaveBeenCalledWith({ name: 'profile', state: { notice: 'Contrasenya canviada.' } })
    expect(router.currentRoute.value.name).toBe('profile')
  })

  it('US-37, criterion 9 and CCP-11: a server failure shows its text under the button', async () => {
    vi.mocked(changePassword).mockRejectedValue({ code: 'NETWORK_ERROR', message: 'x' })
    const { wrapper } = await mountView()
    await fill(wrapper, 'Evolt2026', 'Platja2026', 'Platja2026')

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    const alert = wrapper.find('form > p.error')
    expect(alert.text()).toBe('No hi ha connexió amb el servidor. Torna-ho a provar.')
    expect(alert.attributes('role')).toBe('alert')
  })
})
