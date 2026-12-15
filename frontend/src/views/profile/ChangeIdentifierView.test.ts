// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { requestIdentifierCode } from '@/services/profile/profileService'
import ChangeIdentifierView from './ChangeIdentifierView.vue'

vi.mock('@/services/profile/profileService', () => ({ requestIdentifierCode: vi.fn() }))

let router: Router

async function mountView(): Promise<VueWrapper> {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/profile/edit/identifier', name: 'change-identifier', component: { template: '<div />' } },
      { path: '/profile/edit/identifier/verify', name: 'verify-identifier', component: { template: '<div />' } },
    ],
  })
  await router.push('/profile/edit/identifier')
  const wrapper = mount(ChangeIdentifierView, {
    global: { plugins: [router], stubs: { AppShell: { template: '<div><slot /></div>' } } },
  })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.mocked(requestIdentifierCode).mockReset()
})

describe('ChangeIdentifierView', () => {
  it('EPP-07: a box «Email o telèfon nou» and «Enviar codi», disabled while empty', async () => {
    const wrapper = await mountView()

    expect(wrapper.text()).toContain('Email o telèfon nou')
    expect(wrapper.find('button.primary-button').text()).toBe('Enviar codi')
    expect(wrapper.find('button.primary-button').attributes('disabled')).toBeDefined()
  })

  it.each([
    ['EPP-08', 'ALREADY_REGISTERED', 'Aquest email o telèfon ja té un compte.'],
    ['EPP-09', 'SAME_IDENTIFIER', 'Aquest ja és el teu email o telèfon.'],
    ['EPP-16', 'NETWORK_ERROR', 'No hi ha connexió amb el servidor. Torna-ho a provar.'],
  ])('%s: %s shows «%s» under the box', async (_id, code, text) => {
    vi.mocked(requestIdentifierCode).mockRejectedValue({ code, message: 'x' })
    const wrapper = await mountView()
    await wrapper.find('#identifier').setValue('huabin@evolt.test')

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').text()).toBe(text)
    expect(router.currentRoute.value.name).toBe('change-identifier')
  })

  it('EPP-10: «Enviar codi» asks for the code and opens «Verifica\'l»', async () => {
    vi.mocked(requestIdentifierCode).mockResolvedValue('usuari.demo@evolt.test')
    const wrapper = await mountView()
    await wrapper.find('#identifier').setValue('Usuari.Demo@Evolt.test')

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(requestIdentifierCode).toHaveBeenCalledWith('Usuari.Demo@Evolt.test')
    expect(router.currentRoute.value.name).toBe('verify-identifier')
  })
})
