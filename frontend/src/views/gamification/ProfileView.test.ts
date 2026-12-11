// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { messageForCode } from '@/models/errorMessages'
import type { XpStatus } from '@/models/xp'
import { flat } from '@/mocks/fixtures'
import { getXpStatus } from '@/services/gamification/xpService'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'
import ProfileView from './ProfileView.vue'

// The view is thin over useProfileViewModel: only the service is a fake, and the real
// ViewModel runs. The router is real, so the row to «Historial d'XP» is a real link.
vi.mock('@/services/gamification/xpService', () => ({ getXpStatus: vi.fn() }))

const status: XpStatus = { total: 180, level: 2, nextLevel: 3, nextLevelXp: 250, remainingXp: 70, percentage: 53 }
const maxLevel: XpStatus = { total: 720, level: 5, nextLevel: null, nextLevelXp: null, remainingXp: null, percentage: 100 }

async function mountView(): Promise<VueWrapper> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/profile', name: 'profile', component: { template: '<div />' } },
      { path: '/profile/edit', name: 'edit-profile', component: { template: '<div />' } },
      { path: '/profile/password', name: 'change-password', component: { template: '<div />' } },
      { path: '/profile/notifications', name: 'notifications', component: { template: '<div />' } },
      { path: '/profile/history', name: 'xp-history', component: { template: '<div />' } },
    ],
  })
  await router.push('/profile')
  const wrapper = mount(ProfileView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.mocked(getXpStatus).mockReset()
  window.history.replaceState(null, '')
})

describe('ProfileView', () => {
  it('US-24, criterion 3: «Perfil» with «Nivell» and the number in purple, the total, the bar and what is missing', async () => {
    vi.mocked(getXpStatus).mockResolvedValue(status)
    const wrapper = await mountView()

    expect(wrapper.find('h1.title').text()).toBe('Perfil')
    const back = wrapper.find('a.back')
    expect(flat(back)).toBe('← Inici')
    expect(back.attributes('href')).toBe('/')
    expect(wrapper.find('.label').text()).toBe('Nivell')
    expect(wrapper.find('.level').text()).toBe('2')
    expect(flat(wrapper.find('.total'))).toBe('180 XP en total')
    expect(flat(wrapper.find('.progress'))).toBe('180 / 250 XP')
    expect(flat(wrapper.find('.hint'))).toBe('Et falten 70 XP per al nivell 3')
    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('53')
    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuetext')).toBe('53 % del nivell')
  })

  it('does not invent «Et falten 0 XP» when the answer has no remaining XP', async () => {
    vi.mocked(getXpStatus).mockResolvedValue({ ...status, remainingXp: null })
    const wrapper = await mountView()

    expect(wrapper.find('.hint').exists()).toBe(false)
    expect(wrapper.find('.max').exists()).toBe(false)
    expect(flat(wrapper)).not.toContain('Et falten')
  })

  it("US-24, criterion 3: the row to «Historial d'XP» opens its screen", async () => {
    vi.mocked(getXpStatus).mockResolvedValue(status)
    const wrapper = await mountView()

    const link = wrapper.find('a.history-row')
    expect(flat(link)).toContain("Historial d'XP")
    expect(link.attributes('href')).toBe('/profile/history')
  })

  it('US-36, criterion 1 and EPP-01: «Editar el perfil ›» sits above «Historial d\'XP» and opens its screen', async () => {
    vi.mocked(getXpStatus).mockResolvedValue(status)
    const wrapper = await mountView()

    const rows = wrapper.findAll('.card a.row-link')
    expect(rows.map((row) => flat(row))).toEqual(['Editar el perfil', 'Canviar la contrasenya', 'Notificacions', "Historial d'XP"])
    expect(wrapper.find('a.edit-row').attributes('href')).toBe('/profile/edit')
  })

  it('US-36, criterion 3 and EPP-04: «Perfil actualitzat.» shows at the bottom when «Editar el perfil» brings it', async () => {
    window.history.replaceState({ notice: 'Perfil actualitzat.' }, '')
    vi.mocked(getXpStatus).mockResolvedValue(status)

    const wrapper = await mountView()

    expect(wrapper.find('.notice').text()).toBe('Perfil actualitzat.')
    expect(wrapper.find('.notice').attributes('role')).toBe('status')
  })

  it('US-37, criterion 1 and CCP-01: «Canviar la contrasenya ›» sits above «Historial d\'XP» and opens its screen', async () => {
    vi.mocked(getXpStatus).mockResolvedValue(status)
    const wrapper = await mountView()

    const rows = wrapper.findAll('.card a.row-link')
    expect(rows.map((row) => flat(row))).toEqual(['Editar el perfil', 'Canviar la contrasenya', 'Notificacions', "Historial d'XP"])
    expect(wrapper.find('a.password-row').attributes('href')).toBe('/profile/password')
  })

  it('US-37, criterion 6 and CCP-08: «Contrasenya canviada.» shows at the bottom when «Canviar la contrasenya» brings it', async () => {
    window.history.replaceState({ notice: 'Contrasenya canviada.' }, '')
    vi.mocked(getXpStatus).mockResolvedValue(status)

    const wrapper = await mountView()

    expect(wrapper.find('.notice').text()).toBe('Contrasenya canviada.')
    expect(wrapper.find('.notice').attributes('role')).toBe('status')
  })

  it("US-38, criterion 1 and NTP-01: «Notificacions ›» sits above «Historial d'XP» and opens its screen", async () => {
    vi.mocked(getXpStatus).mockResolvedValue(status)
    const wrapper = await mountView()

    const rows = wrapper.findAll('.card a.row-link')
    expect(rows.map((row) => flat(row))).toEqual(['Editar el perfil', 'Canviar la contrasenya', 'Notificacions', "Historial d'XP"])
    expect(wrapper.find('a.notifications-row').attributes('href')).toBe('/profile/notifications')
  })

  it('US-36, US-37 and US-38: without a notice from the navigation nothing shows at the bottom', async () => {
    vi.mocked(getXpStatus).mockResolvedValue(status)

    const wrapper = await mountView()

    expect(wrapper.find('.notice').exists()).toBe(false)
  })

  it('US-24, criterion 3: at the maximum level only the total shows, with the full bar and the max message', async () => {
    vi.mocked(getXpStatus).mockResolvedValue(maxLevel)
    const wrapper = await mountView()

    expect(flat(wrapper.find('.progress'))).toBe('720 XP')
    expect(flat(wrapper.find('.progress'))).not.toContain('/')
    expect(flat(wrapper.find('.max'))).toBe('Has arribat al nivell màxim')
    expect(wrapper.find('.hint').exists()).toBe(false)
    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('100')
  })

  it('US-24, criterion 9: a failure shows the generic message and «Reintentar» loads again', async () => {
    vi.mocked(getXpStatus)
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce(status)
    const wrapper = await mountView()
    expect(flat(wrapper.find('.error-state'))).toBe(`${messageForCode('INTERNAL_ERROR')} Reintentar`)

    await wrapper.find('button.retry').trigger('click')
    await flushPromises()

    expect(wrapper.find('.level').text()).toBe('2')
  })

  it('masks the XP when the amounts are hidden (balance visibility)', async () => {
    const { isHidden, toggle } = useBalanceVisibility()
    if (!isHidden.value) toggle()
    try {
      vi.mocked(getXpStatus).mockResolvedValue(status)
      const wrapper = await mountView()

      expect(flat(wrapper.find('.total'))).toBe('•••• XP en total')
      expect(flat(wrapper.find('.progress'))).toBe('•••• / •••• XP')
      expect(wrapper.find('.level').text()).toBe('2')
      const bar = wrapper.find('[role="progressbar"]')
      expect(bar.attributes('aria-valuenow')).toBeUndefined()
      expect(bar.attributes('aria-valuetext')).toBe('Progrés ocult')
      expect(bar.find('.fill').attributes('style') ?? '').not.toContain('53%')
    } finally {
      if (isHidden.value) toggle()
    }
  })
})
