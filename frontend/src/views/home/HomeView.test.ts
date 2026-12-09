// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Home } from '@/models/home'
import { flat, makeHome } from '@/mocks/fixtures'
import { getHome } from '@/services/homeService'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'
import HomeView from './HomeView.vue'

// The view is thin over useHomeViewModel: only the service is a fake, and the real
// ViewModel runs. The currencies list is another domain, so it stays out of the way.
vi.mock('@/services/homeService', () => ({ getHome: vi.fn() }))
vi.mock('@/viewmodels/currencies/useCurrenciesViewModel', () => ({
  useCurrenciesViewModel: () => ({
    rows: [],
    totalCents: 0,
    isLoading: false,
    error: null,
    load: () => undefined,
  }),
}))

const levelTwo = makeHome({
  balance: 379521,
  totalSaved: 30000,
  xp: { total: 180, level: 2, nextLevel: 3, nextLevelXp: 250, remainingXp: 70, percentage: 53 },
  pendingXp: { changes: [], total: 180, level: 2, levelUp: false },
})
const levelFive: Home = {
  ...levelTwo,
  xp: { total: 720, level: 5, nextLevel: null, nextLevelXp: null, remainingXp: null, percentage: 100 },
  pendingXp: { changes: [], total: 720, level: 5, levelUp: false },
}

async function mountView(): Promise<VueWrapper> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/movements', name: 'movements', component: { template: '<div />' } },
      { path: '/topup', name: 'topup', component: { template: '<div />' } },
      { path: '/pagaments', name: 'payments', component: { template: '<div />' } },
      { path: '/pots', name: 'pots', component: { template: '<div />' } },
      { path: '/divises', name: 'currencies', component: { template: '<div />' } },
      { path: '/profile', name: 'profile', component: { template: '<div />' } },
    ],
  })
  await router.push('/')
  const wrapper = mount(HomeView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.mocked(getHome).mockReset()
})

describe('HomeView level row (US-24, criterion 5)', () => {
  it('shows «Nivell X», «X / Y XP» and the small bar under the balance, linking to «Perfil»', async () => {
    vi.mocked(getHome).mockResolvedValue(levelTwo)
    const wrapper = await mountView()

    const row = wrapper.find('a.level-row')
    expect(row.exists()).toBe(true)
    expect(flat(row.find('.level-name'))).toBe('Nivell 2')
    expect(flat(row.find('.level-xp'))).toBe('180 / 250 XP')
    expect(row.attributes('href')).toBe('/profile')
    expect(wrapper.find('.level-bar').attributes('aria-valuenow')).toBe('53')
    expect(wrapper.find('.level-bar').attributes('aria-valuetext')).toBe('53 % del nivell')

    // Under «Total estalviat a guardioles» and before the action buttons.
    const text = flat(wrapper)
    expect(text.indexOf('Total estalviat a guardioles')).toBeLessThan(text.indexOf('Nivell 2'))
    expect(text.indexOf('Nivell 2')).toBeLessThan(text.indexOf('Afegir diners'))
  })

  it('at the maximum level it shows only the total, with the full bar', async () => {
    vi.mocked(getHome).mockResolvedValue(levelFive)
    const wrapper = await mountView()

    expect(flat(wrapper.find('.level-xp'))).toBe('720 XP')
    expect(flat(wrapper.find('.level-xp'))).not.toContain('/')
    expect(wrapper.find('.level-bar').attributes('aria-valuenow')).toBe('100')
  })

  it('US-24, criterion 5: the bar is inside the «Perfil» link, so tapping it navigates too', async () => {
    vi.mocked(getHome).mockResolvedValue(levelTwo)
    const wrapper = await mountView()

    const row = wrapper.find('a.level-row')
    expect(row.exists()).toBe(true)
    expect(wrapper.find('a.level-row > .level-bar').exists()).toBe(true)
    // Still one focusable element: nothing focusable inside the link.
    expect(row.findAll('a, button')).toHaveLength(0)
  })

  it('masks the level bar while the amounts are hidden (balance visibility)', async () => {
    const { isHidden, toggle } = useBalanceVisibility()
    if (!isHidden.value) toggle()
    try {
      vi.mocked(getHome).mockResolvedValue(levelTwo)
      const wrapper = await mountView()

      const bar = wrapper.find('.level-bar')
      expect(bar.attributes('aria-valuenow')).toBeUndefined()
      expect(bar.attributes('aria-valuetext')).toBe('Progrés ocult')
      expect(bar.find('.fill').attributes('style') ?? '').not.toContain('53%')
    } finally {
      if (isHidden.value) toggle()
    }
  })
})
