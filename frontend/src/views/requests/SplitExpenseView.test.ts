// @vitest-environment jsdom
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { SplitExpense } from '@/models/splitExpense'
import { getSplitExpense, resendSplitPart } from '@/services/requests/splitExpensesService'
import SplitExpenseView from './SplitExpenseView.vue'

// The view is thin over its ViewModel: only the service is a fake, and the real ViewModel runs.
vi.mock('@/services/requests/splitExpensesService', () => ({ getSplitExpense: vi.fn(), resendSplitPart: vi.fn() }))

const split: SplitExpense = {
  id: 'split-01',
  concept: "Sopar d'aniversari",
  total: 6000,
  myShare: 1500,
  createdAt: '2026-11-24T21:30:00+01:00',
  status: 'pending',
  people: 4,
  paidCount: 1,
  pendingAmount: 1500,
  parts: [
    { requestId: 'req-07', to: { id: 'usr-05', name: 'Izan', username: 'izanfarreny47' }, amount: 1500, status: 'paid' },
    { requestId: 'req-08', to: { id: 'usr-03', name: 'Alicia', username: 'aliciaa415' }, amount: 1500, status: 'pending' },
    { requestId: 'req-09', to: { id: 'usr-08', name: 'Martí', username: 'sudo-itramplay' }, amount: 1500, status: 'rejected' },
  ],
}

async function mountView() {
  const wrapper = mount(SplitExpenseView, {
    props: { splitId: 'split-01' },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
  await flushPromises()
  return wrapper
}

describe('SplitExpenseView', () => {
  it('SGP-03: «← Sol·licituds», the concept, the total, what is pending and a row per participant', async () => {
    vi.mocked(getSplitExpense).mockResolvedValue(split)

    const wrapper = await mountView()

    expect(wrapper.find('.back').text()).toBe('← Sol·licituds')
    expect(wrapper.find('h1').text()).toBe("Sopar d'aniversari")
    expect(wrapper.find('.summary').text()).toContain('1 de 3 han pagat · Pendent: 15,00 €')
    expect(wrapper.findAll('.part').map((row) => [row.find('.name').text(), row.find('.status').text()])).toEqual([
      ['Izan', 'Pagada'],
      ['Alicia', 'Pendent'],
      ['Martí', 'Rebutjada'],
    ])
  })

  it('SGP-04 and SGP-05: only Martí has «Tornar a enviar»; it says «Sol·licitud enviada a Martí.» and the row is pending', async () => {
    vi.mocked(getSplitExpense).mockResolvedValue(split)
    const parts = split.parts.map((part) => (part.to.id === 'usr-08' ? { ...part, requestId: 'req-10', status: 'pending' as const } : part))
    vi.mocked(resendSplitPart).mockResolvedValue({ ...split, pendingAmount: 3000, parts })
    const wrapper = await mountView()
    expect(wrapper.findAll('.resend')).toHaveLength(1)

    await wrapper.find('.resend').trigger('click')
    await flushPromises()

    expect(resendSplitPart).toHaveBeenCalledWith('split-01', 'usr-08')
    expect(wrapper.find('.notice').text()).toBe('Sol·licitud enviada a Martí.')
    expect(wrapper.findAll('.part')[2].find('.status').text()).toBe('Pendent')
    expect(wrapper.findAll('.resend')).toHaveLength(0)
  })

  it('SGP-07: if it cannot be read, the error with «Reintentar»', async () => {
    vi.mocked(getSplitExpense).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })

    const wrapper = await mountView()

    expect(wrapper.text()).toContain("S'ha produït un error inesperat. Torna-ho a provar més tard.")
    expect(wrapper.text()).toContain('Reintentar')
  })
})
