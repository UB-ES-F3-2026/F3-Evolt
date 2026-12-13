// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { Profile } from '@/models/profile'
import { getProfile, saveName } from '@/services/profile/profileService'
import EditProfileView from './EditProfileView.vue'

// The view is thin over useEditProfileViewModel: only the service is a fake, and the real
// ViewModel and router run.
vi.mock('@/services/profile/profileService', () => ({ getProfile: vi.fn(), saveName: vi.fn() }))

const demo: Profile = {
  id: 'usr-01',
  name: 'Usuari demo',
  username: 'demo',
  identifier: 'demo@evolt.test',
  identifierType: 'email',
}

let router: Router

async function mountView(): Promise<VueWrapper> {
  router = createRouter({
    history: createMemoryHistory(),
    routes: ['/', '/profile', '/profile/edit', '/profile/edit/identifier'].map((path) => ({
      path,
      name: { '/': 'home', '/profile': 'profile', '/profile/edit': 'edit-profile', '/profile/edit/identifier': 'change-identifier' }[path],
      component: { template: '<div />' },
    })),
  })
  await router.push('/profile/edit')
  const wrapper = mount(EditProfileView, {
    global: { plugins: [router], stubs: { AppShell: { template: '<div><slot /></div>' } } },
  })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.mocked(getProfile).mockReset().mockResolvedValue(demo)
  vi.mocked(saveName).mockReset()
  window.history.replaceState(null, '')
})

describe('EditProfileView', () => {
  it('EPP-01: the avatar «UD», «Nom visible», «@demo» greyed, «Email o telèfon» with «Canviar» and «Desar»', async () => {
    const wrapper = await mountView()

    expect(wrapper.find('.avatar').text()).toBe('UD')
    expect((wrapper.find('#name').element as HTMLInputElement).value).toBe('Usuari demo')
    expect(wrapper.text()).toContain('Nom visible')
    const username = wrapper.find('#username')
    expect((username.element as HTMLInputElement).value).toBe('@demo')
    expect(username.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('@usuari')
    expect(wrapper.text()).toContain('demo@evolt.test')
    expect(wrapper.find('a.change').text()).toBe('Canviar')
    expect(wrapper.find('a.change').attributes('href')).toBe('/profile/edit/identifier')
    expect(wrapper.find('button.primary-button').text()).toBe('Desar')
  })

  it('EPP-02: «Desar» is disabled until the name changes', async () => {
    const wrapper = await mountView()

    expect(wrapper.find('button.primary-button').attributes('disabled')).toBeDefined()
    await wrapper.find('#name').setValue('Huabin Fu')
    expect(wrapper.find('button.primary-button').attributes('disabled')).toBeUndefined()
  })

  it('EPP-03: an empty name shows «El nom no pot estar buit.» and disables «Desar»', async () => {
    const wrapper = await mountView()

    await wrapper.find('#name').setValue('')

    expect(wrapper.find('[role="alert"]').text()).toBe('El nom no pot estar buit.')
    expect(wrapper.find('button.primary-button').attributes('disabled')).toBeDefined()
  })

  it('EPP-04: «Desar» saves the name and goes back to «Perfil»', async () => {
    vi.mocked(saveName).mockResolvedValue({ ...demo, name: 'Huabin Fu' })
    const wrapper = await mountView()
    await wrapper.find('#name').setValue('Huabin Fu')

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(saveName).toHaveBeenCalledWith('Huabin Fu')
    expect(router.currentRoute.value.name).toBe('profile')
  })

  it('EPP-17: a server error shows its text under the button', async () => {
    vi.mocked(saveName).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
    const wrapper = await mountView()
    await wrapper.find('#name').setValue('Huabin Fu')

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('p.message').text()).toBe("S'ha produït un error inesperat. Torna-ho a provar més tard.")
    expect(router.currentRoute.value.name).toBe('edit-profile')
  })

  it('EPP-18: the name box stops at 40 characters and says nothing about it', async () => {
    const wrapper = await mountView()

    expect(wrapper.find('#name').attributes('maxlength')).toBe('40')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('EPP-12: the notice of «Verifica\'l» shows at the bottom with the new identifier', async () => {
    window.history.replaceState({ notice: 'Email actualitzat.' }, '')
    vi.mocked(getProfile).mockResolvedValue({ ...demo, identifier: 'usuari.demo@evolt.test' })

    const wrapper = await mountView()

    expect(wrapper.find('.notice').text()).toBe('Email actualitzat.')
    expect(wrapper.find('.notice').attributes('role')).toBe('status')
    expect(wrapper.text()).toContain('usuari.demo@evolt.test')
  })

  it('US-36: a failure to load shows the generic text and «Reintentar» loads again', async () => {
    vi.mocked(getProfile)
      .mockReset()
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce(demo)
    const wrapper = await mountView()
    expect(wrapper.text()).toContain("S'ha produït un error inesperat. Torna-ho a provar més tard.")

    await wrapper.find('button.retry').trigger('click')
    await flushPromises()

    expect(wrapper.find('.avatar').text()).toBe('UD')
  })
})
