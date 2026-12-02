// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { messageForCode } from '@/models/errorMessages'
import type { XpEntry } from '@/models/xp'
import { getXpHistory } from '@/services/gamification/xpService'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'
import XpHistoryView from './XpHistoryView.vue'

// The view is thin over useXpHistoryViewModel: only the service is a fake, and the real
// ViewModel runs. The router is real, so the header link back to «Perfil» is a real link.
vi.mock('@/services/gamification/xpService', () => ({ getXpHistory: vi.fn() }))

const contribution: XpEntry = {
  id: 'xp-09',
  amount: 10,
  type: 'gain',
  reason: 'contribution',
  concept: 'Aportació a Vacances',
  date: '2026-11-03T10:00:00+01:00',
}
const withdrawal: XpEntry = {
  ...contribution,
  id: 'xp-10',
  type: 'loss',
  reason: 'withdrawal',
  concept: 'Retirada de Vacances',
  date: '2026-11-03T11:00:00+01:00',
}

/** The whitespace of the templates collapses in the browser; the assertions ignore it. */
function flat(element: { text: () => string }): string {
  return element.text().replace(/\s+/g, ' ').trim()
}

async function mountView(): Promise<VueWrapper> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/profile', name: 'profile', component: { template: '<div />' } },
      { path: '/profile/history', name: 'xp-history', component: { template: '<div />' } },
    ],
  })
  await router.push('/profile/history')
  const wrapper = mount(XpHistoryView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.mocked(getXpHistory).mockReset()
})

describe('XpHistoryView', () => {
  it('US-24, criterion 7: one row per change, concept, date and the signed XP, newest first', async () => {
    vi.mocked(getXpHistory).mockResolvedValue([withdrawal, contribution])
    const wrapper = await mountView()

    expect(wrapper.find("h1.title").text()).toBe("Historial d'XP")
    const back = wrapper.find('a.back')
    expect(flat(back)).toBe('← Perfil')
    expect(back.attributes('href')).toBe('/profile')

    const rows = wrapper.findAll('li.entry')
    expect(rows).toHaveLength(2)
    expect(flat(rows[0].find('.concept'))).toBe('Retirada de Vacances')
    expect(rows[0].find('time').text()).toMatch(/3 de nov\. · 11:00/)
    expect(flat(rows[0].find('.xp'))).toBe('−10 XP')
    expect(rows[0].find('.xp').classes()).toContain('loss')
    expect(flat(rows[1].find('.concept'))).toBe('Aportació a Vacances')
    expect(flat(rows[1].find('.xp'))).toBe('+10 XP')
    expect(rows[1].find('.xp').classes()).toContain('gain')
  })

  it('US-24, criterion 8: with no change at all, the empty state with its message', async () => {
    vi.mocked(getXpHistory).mockResolvedValue([])
    const wrapper = await mountView()

    expect(flat(wrapper.find('.empty-state'))).toBe(
      'Encara no has guanyat XP. Crea una guardiola per començar.',
    )
  })

  it('US-24, criterion 9: a failure shows the generic message and «Reintentar» loads again', async () => {
    vi.mocked(getXpHistory)
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce([contribution])
    const wrapper = await mountView()
    expect(flat(wrapper.find('.error-state'))).toBe(`${messageForCode('INTERNAL_ERROR')} Reintentar`)

    await wrapper.find('button.retry').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('li.entry')).toHaveLength(1)
  })

  it('masks the XP when the amounts are hidden (balance visibility)', async () => {
    const { isHidden, toggle } = useBalanceVisibility()
    if (!isHidden.value) toggle()
    try {
      vi.mocked(getXpHistory).mockResolvedValue([contribution])
      const wrapper = await mountView()

      expect(flat(wrapper.find('.xp'))).toBe('•••• XP')
    } finally {
      if (isHidden.value) toggle()
    }
  })
})
