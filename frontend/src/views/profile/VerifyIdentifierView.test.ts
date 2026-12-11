// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { Profile } from '@/models/profile'
import { changeIdentifier, requestIdentifierCode } from '@/services/profile/profileService'
import VerifyIdentifierView from './VerifyIdentifierView.vue'

vi.mock('@/services/profile/profileService', () => ({ changeIdentifier: vi.fn(), requestIdentifierCode: vi.fn() }))

const changed: Profile = {
  id: 'usr-01',
  name: 'Usuari demo',
  username: 'demo',
  identifier: 'usuari.demo@evolt.test',
  identifierType: 'email',
}

let router: Router

async function mountView(identifier: string | null = 'usuari.demo@evolt.test'): Promise<VueWrapper> {
  window.history.replaceState(identifier === null ? null : { identifier }, '')
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/profile/edit', name: 'edit-profile', component: { template: '<div />' } },
      { path: '/profile/edit/identifier', name: 'change-identifier', component: { template: '<div />' } },
      { path: '/profile/edit/identifier/verify', name: 'verify-identifier', component: { template: '<div />' } },
    ],
  })
  await router.push('/profile/edit/identifier/verify')
  const wrapper = mount(VerifyIdentifierView, {
    attachTo: document.body,
    global: { plugins: [router], stubs: { AppShell: { template: '<div><slot /></div>' } } },
  })
  await flushPromises()
  return wrapper
}

async function typeCode(wrapper: VueWrapper, code: string): Promise<void> {
  const boxes = wrapper.findAll('input.box')
  for (const [index, digit] of [...code].entries()) await boxes[index].setValue(digit)
}

beforeEach(() => {
  vi.mocked(changeIdentifier).mockReset()
  vi.mocked(requestIdentifierCode).mockReset()
  document.body.innerHTML = ''
})

describe('VerifyIdentifierView', () => {
  it('EPP-10: «Hem enviat un codi a» the new identifier, 6 boxes, «Verificar» and «Envia\'m un codi nou»', async () => {
    const wrapper = await mountView()

    expect(wrapper.text()).toContain('Hem enviat un codi a')
    expect(wrapper.find('.identifier').text()).toBe('usuari.demo@evolt.test')
    expect(wrapper.findAll('input.box')).toHaveLength(6)
    expect(wrapper.find('button.primary-button').text()).toBe('Verificar')
    expect(wrapper.find('button.link').text()).toBe("Envia'm un codi nou")
  })

  it('EPP-12: the right code, sent with «Verificar», goes back to «Editar el perfil»', async () => {
    vi.mocked(changeIdentifier).mockResolvedValue(changed)
    const wrapper = await mountView()
    await typeCode(wrapper, '048213')
    expect(changeIdentifier).not.toHaveBeenCalled()

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(changeIdentifier).toHaveBeenCalledWith('usuari.demo@evolt.test', '048213')
    expect(router.currentRoute.value.name).toBe('edit-profile')
  })

  it('«Verificar» is disabled until the six digits are typed', async () => {
    const wrapper = await mountView()
    expect(wrapper.find('button.primary-button').attributes('disabled')).toBeDefined()

    await typeCode(wrapper, '048213')

    expect(wrapper.find('button.primary-button').attributes('disabled')).toBeUndefined()
  })

  it('EPP-11: a wrong code shows «El codi no és correcte o ha caducat.» under the boxes', async () => {
    vi.mocked(changeIdentifier).mockRejectedValue({ code: 'INVALID_CODE', message: 'x' })
    const wrapper = await mountView()
    await typeCode(wrapper, '000000')

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').text()).toBe('El codi no és correcte o ha caducat.')
    expect(wrapper.findAll('input.box').every((box) => (box.element as HTMLInputElement).value === '')).toBe(true)
  })

  it('EPP-15: TOO_MANY_ATTEMPTS locks the boxes and «Envia\'m un codi nou» unlocks them', async () => {
    vi.mocked(changeIdentifier).mockRejectedValue({ code: 'TOO_MANY_ATTEMPTS', message: 'x' })
    vi.mocked(requestIdentifierCode).mockResolvedValue('usuari.demo@evolt.test')
    const wrapper = await mountView()
    await typeCode(wrapper, '000000')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').text()).toBe('Has fet massa intents. Demana un codi nou.')
    expect(wrapper.findAll('input.box').every((box) => box.attributes('disabled') !== undefined)).toBe(true)

    await wrapper.find('button.link').trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="status"]').text()).toBe("T'hem enviat un codi nou.")
    expect(wrapper.findAll('input.box').every((box) => box.attributes('disabled') === undefined)).toBe(true)
  })

  it('opened with no identifier, it goes back to «Canviar l\'email o el telèfon»', async () => {
    await mountView(null)

    expect(router.currentRoute.value.name).toBe('change-identifier')
  })
})
