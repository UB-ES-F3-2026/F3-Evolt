// @vitest-environment jsdom
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReceivedMoneyRequest } from '@/models/moneyRequest'
import { getHome } from '@/services/homeService'
import { getTransferLimit } from '@/services/payments/transfersService'
import { getReceivedMoneyRequests, payMoneyRequest } from '@/services/requests/moneyRequestsService'
import PayMoneyRequestView from './PayMoneyRequestView.vue'

// The view is thin over its ViewModel: only the services are fakes, and the real ViewModel runs.
vi.mock('@/services/requests/moneyRequestsService', () => ({ getReceivedMoneyRequests: vi.fn(), payMoneyRequest: vi.fn() }))
vi.mock('@/services/homeService', () => ({ getHome: vi.fn() }))
vi.mock('@/services/payments/transfersService', () => ({ getTransferLimit: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }))

const alicia: ReceivedMoneyRequest = {
  id: 'req-06',
  from: { id: 'usr-03', name: 'Alicia', username: 'aliciaa415' },
  amount: 2500,
  concept: 'El sopar de divendres',
  status: 'pending',
  createdAt: '2026-11-23T19:30:00+01:00',
  expiresAt: '2026-11-30T00:00:00+01:00',
}

beforeEach(() => {
  vi.mocked(getReceivedMoneyRequests).mockResolvedValue([alicia])
  vi.mocked(getHome).mockResolvedValue({
    balance: 379521,
    totalSaved: 0,
    lastMovements: [],
    xp: { total: 0, level: 1, nextLevel: 2, nextLevelXp: 100, remainingXp: 100, percentage: 0 },
    pendingXp: { changes: [], total: 0, level: 1, levelUp: false },
  })
  vi.mocked(getTransferLimit).mockResolvedValue({ dailyLimit: 100000, remainingToday: 100000 })
})

// Only the header's back link, which is what «← Rebudes» needs (US-39, PGP-02).
const appShell = {
  props: ['backTo', 'backLabel'],
  components: { RouterLink: RouterLinkStub },
  template: '<div><RouterLink class="back" :to="backTo">{{ backLabel }}</RouterLink><slot /></div>',
}

async function mountView() {
  const wrapper = mount(PayMoneyRequestView, {
    props: { requestId: 'req-06' },
    global: { stubs: { AppShell: appShell, RouterLink: RouterLinkStub } },
  })
  await flushPromises()
  return wrapper
}

describe('PayMoneyRequestView', () => {
  it('PGP-01: the recipient, the amount, the concept and the balance, and «Confirmar enviament»', async () => {
    const wrapper = await mountView()

    expect(wrapper.findAll('dt').map((term) => term.text())).toEqual(['Destinatari', 'Import', 'Concepte', 'Saldo disponible'])
    expect(wrapper.text()).toContain('Alicia')
    expect(wrapper.find('.amount').text()).toContain('25,00')
    expect(wrapper.find('.strong').text()).toBe('El sopar de divendres')
    // Nothing can be typed: the request decides everything (US-39, criterion 1).
    expect(wrapper.findAll('input')).toHaveLength(0)
    expect(wrapper.find('.button').text()).toBe('Confirmar enviament')
  })

  it('PGP-02: «← Rebudes» goes back to the list without paying', async () => {
    const wrapper = await mountView()

    const back = wrapper.findComponent(RouterLinkStub)
    expect(back.text()).toBe('← Rebudes')
    expect(back.props('to')).toBe('/requests/received')
    expect(payMoneyRequest).not.toHaveBeenCalled()
  })

  it('PGP-05: without enough money, «No tens prou saldo.» in red and «Afegir diners» instead', async () => {
    vi.mocked(getHome).mockResolvedValue({
      balance: 1240,
      totalSaved: 0,
      lastMovements: [],
      xp: { total: 0, level: 1, nextLevel: 2, nextLevelXp: 100, remainingXp: 100, percentage: 0 },
      pendingXp: { changes: [], total: 0, level: 1, levelUp: false },
    })

    const wrapper = await mountView()

    expect(wrapper.find('.blocker').text()).toBe('No tens prou saldo.')
    expect(wrapper.find('.button').text()).toBe('Afegir diners')
    expect(wrapper.text()).not.toContain('Confirmar enviament')
  })

  it('PGP-03: after confirming, the green tick with «Has pagat 25,00 € a Alicia» and the new balance', async () => {
    vi.mocked(payMoneyRequest).mockResolvedValue({
      balance: 377021,
      movement: { id: 'mov-31', amount: 2500, concept: 'El sopar de divendres', type: 'expense', date: '', icon: 'transfer' } as never,
      request: { ...alicia, status: 'paid' },
    })
    const wrapper = await mountView()

    await wrapper.find('.button').trigger('click')
    await flushPromises()

    expect(wrapper.find('.success-text').text()).toBe('Has pagat 25,00 € a Alicia')
    expect(wrapper.find('.success-balance').text()).toContain('3.770,21')
  })
})
