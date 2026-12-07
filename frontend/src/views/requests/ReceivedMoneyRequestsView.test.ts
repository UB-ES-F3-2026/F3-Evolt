// @vitest-environment jsdom
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { formatCents } from '@/models/money'
import { formatDateTime } from '@/models/date'
import type { ReceivedMoneyRequest } from '@/models/moneyRequest'
import { getReceivedMoneyRequests, rejectMoneyRequest } from '@/services/requests/moneyRequestsService'
import ReceivedMoneyRequestsView from './ReceivedMoneyRequestsView.vue'

// The view is thin over useReceivedMoneyRequestsViewModel, so only the service is mocked and the
// real ViewModel runs: mounting triggers `load` (US-16).
vi.mock('@/services/requests/moneyRequestsService', () => ({ getReceivedMoneyRequests: vi.fn(), rejectMoneyRequest: vi.fn() }))

function received(
  id: string,
  name: string,
  username: string,
  amount: number,
  status: ReceivedMoneyRequest['status'],
): ReceivedMoneyRequest {
  return {
    id,
    from: { id: `usr-${id.slice(-2)}`, name, username },
    amount,
    concept: `Concepte ${id}`,
    status,
    createdAt: '2026-11-23T19:30:00+01:00',
    expiresAt: '2026-11-30T00:00:00+01:00',
  }
}

// The four of the seed (docs/api.md §15.8), in the order the server sends them.
const seed = [
  received('req-06', 'Alicia', 'aliciaa415', 2500, 'pending'),
  received('req-05', 'Junhao', 'junhaozhang', 1200, 'paid'),
  received('req-04', 'Izan', 'izanfarreny47', 1800, 'rejected'),
  received('req-03', 'Jiajun', 'yayuuun', 4200, 'expired'),
]

beforeEach(() => {
  vi.mocked(getReceivedMoneyRequests).mockReset()
  vi.mocked(rejectMoneyRequest).mockReset()
})

async function mountView(): Promise<VueWrapper> {
  const wrapper = mount(ReceivedMoneyRequestsView, {
    attachTo: document.body,
    // The shell only provides the header and the menu; its slot is what this view renders.
    global: { stubs: { AppShell: { template: '<div><slot /></div>' }, RouterLink: RouterLinkStub } },
  })
  await flushPromises()
  return wrapper
}

describe('ReceivedMoneyRequestsView', () => {
  it('SRP-02: one card per received request, in the order the server sends them', async () => {
    vi.mocked(getReceivedMoneyRequests).mockResolvedValue(seed)

    const wrapper = await mountView()

    expect(wrapper.findAll('.request .name').map((name) => name.text())).toEqual(['Alicia', 'Junhao', 'Izan', 'Jiajun'])
  })

  it('SRP-03: the name, then the @username, the concept and the date in grey, and the amount on the right', async () => {
    vi.mocked(getReceivedMoneyRequests).mockResolvedValue([seed[0]])

    const wrapper = await mountView()

    expect(wrapper.findAll('.request .muted').map((line) => line.text())).toEqual([
      '@aliciaa415',
      'Concepte req-06',
      formatDateTime('2026-11-23T19:30:00+01:00'),
    ])
    expect(wrapper.find('.request .amount').text()).toContain('25,00')
  })

  it('SRP-03: «Pendent», «Pagada», «Rebutjada» and «Caducada», each with the class that gives its colour', async () => {
    vi.mocked(getReceivedMoneyRequests).mockResolvedValue(seed)

    const wrapper = await mountView()

    expect(wrapper.findAll('.status').map((label) => [label.text(), label.classes()])).toEqual([
      ['Pendent', ['status', 'pending']],
      ['Pagada', ['status', 'paid']],
      ['Rebutjada', ['status', 'rejected']],
      ['Caducada', ['status', 'expired']],
    ])
  })

  it('SRP-04: only the pending card has buttons, «Pagar» and «Rebutjar»', async () => {
    vi.mocked(getReceivedMoneyRequests).mockResolvedValue(seed)

    const wrapper = await mountView()

    const cards = wrapper.findAll('.request')
    expect(cards[0].find('.actions').text()).toBe('Pagar Rebutjar')
    expect(cards.slice(1).map((card) => card.find('.actions').exists())).toEqual([false, false, false])
  })

  it('SRP-05: with no received request, «Encara no has rebut cap sol·licitud.»', async () => {
    vi.mocked(getReceivedMoneyRequests).mockResolvedValue([])

    const wrapper = await mountView()

    expect(wrapper.text()).toContain('Encara no has rebut cap sol·licitud.')
    expect(wrapper.findAll('.request')).toHaveLength(0)
  })

  it('SRP-06: an error shows the generic text and «Reintentar», which loads the list', async () => {
    vi.mocked(getReceivedMoneyRequests)
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce(seed)
    const wrapper = await mountView()
    expect(wrapper.text()).toContain("S'ha produït un error inesperat. Torna-ho a provar més tard.")

    await wrapper.find('button.retry').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('.request')).toHaveLength(4)
  })

  it('PGP-01: only the pending request has «Pagar», and it opens «Confirmar» for that request', async () => {
    vi.mocked(getReceivedMoneyRequests).mockResolvedValue(seed)

    const wrapper = await mountView()

    const pay = wrapper.findAllComponents(RouterLinkStub).filter((link) => link.text() === 'Pagar')
    expect(pay).toHaveLength(1)
    expect(pay[0].props('to')).toEqual({ name: 'pay-money-request', params: { requestId: 'req-06' } })
  })

  describe('«Rebutjar» (US-40)', () => {
    async function openDialog(): Promise<VueWrapper> {
      vi.mocked(getReceivedMoneyRequests).mockResolvedValue(seed)
      const wrapper = await mountView()
      await wrapper.find('.request button.reject').trigger('click')
      return wrapper
    }

    it('RBP-01: the dialog «Rebutjar sol·licitud», with the question, «Cancel·lar» and a red «Rebutjar»', async () => {
      const wrapper = await openDialog()

      const dialog = wrapper.find('[role="dialog"]')
      expect(dialog.find('h2').text()).toBe('Rebutjar sol·licitud')
      expect(dialog.find('.message').text()).toBe(`Segur que vols rebutjar la sol·licitud d'Alicia de ${formatCents(2500)}?`)
      expect(dialog.find('button.cancel').text()).toBe('Cancel·lar')
      expect(dialog.find('button.confirm').text()).toBe('Rebutjar')
      expect(dialog.find('button.confirm').classes()).toContain('danger')
      wrapper.unmount()
    })

    it.each([
      ['«Cancel·lar»', (wrapper: VueWrapper) => wrapper.find('button.cancel').trigger('click')],
      ['Esc', (wrapper: VueWrapper) => wrapper.find('.backdrop').trigger('keydown', { key: 'Escape' })],
      ['a click outside', (wrapper: VueWrapper) => wrapper.find('.backdrop').trigger('click')],
    ])('RBP-02: %s closes it without any call', async (_how, close) => {
      const wrapper = await openDialog()

      await close(wrapper)

      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
      expect(rejectMoneyRequest).not.toHaveBeenCalled()
      expect(wrapper.find('.request .status').text()).toBe('Pendent')
      wrapper.unmount()
    })

    it('RBP-03: «Rebutjar» shows «Sol·licitud rebutjada.» on top and the card «Rebutjada», with no buttons', async () => {
      vi.mocked(rejectMoneyRequest).mockResolvedValue({ ...seed[0], status: 'rejected' })
      const wrapper = await openDialog()

      await wrapper.find('button.confirm').trigger('click')
      await flushPromises()

      expect(rejectMoneyRequest).toHaveBeenCalledWith('req-06')
      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
      expect(wrapper.find('.notice').text()).toBe('Sol·licitud rebutjada.')
      const card = wrapper.findAll('.request')[0]
      expect(card.find('.status').text()).toBe('Rebutjada')
      expect(card.find('.status').classes()).toContain('rejected')
      expect(card.find('.actions').exists()).toBe(false)
      wrapper.unmount()
    })

    it('RBP-06: no longer pending: «Aquesta sol·licitud ja no està pendent.» and the list loaded again', async () => {
      vi.mocked(rejectMoneyRequest).mockRejectedValue({ code: 'REQUEST_NOT_PENDING', message: 'x' })
      const wrapper = await openDialog()
      vi.mocked(getReceivedMoneyRequests).mockResolvedValue([{ ...seed[0], status: 'paid' }, ...seed.slice(1)])

      await wrapper.find('button.confirm').trigger('click')
      await flushPromises()

      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
      expect(wrapper.find('.alert').text()).toBe('Aquesta sol·licitud ja no està pendent.')
      expect(getReceivedMoneyRequests).toHaveBeenCalledTimes(2)
      expect(wrapper.find('.request .status').text()).toBe('Pagada')
      wrapper.unmount()
    })

    it('RBP-07: a server error goes under the button, in the dialog; the card stays «Pendent»', async () => {
      vi.mocked(rejectMoneyRequest).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
      const wrapper = await openDialog()

      await wrapper.find('button.confirm').trigger('click')
      await flushPromises()

      const dialog = wrapper.find('[role="dialog"]')
      expect(dialog.find('[role="alert"]').text()).toBe("S'ha produït un error inesperat. Torna-ho a provar més tard.")
      expect(dialog.find('.buttons + [role="alert"]').exists()).toBe(true)
      expect(wrapper.find('.request .status').text()).toBe('Pendent')
      wrapper.unmount()
    })
  })
})
