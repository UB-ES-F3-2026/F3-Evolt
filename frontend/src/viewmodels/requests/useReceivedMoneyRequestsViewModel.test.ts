import { describe, expect, it, vi } from 'vitest'
import { formatCents } from '@/models/money'
import { messageForCode } from '@/models/errorMessages'
import type { ReceivedMoneyRequest } from '@/models/moneyRequest'
import {
  useReceivedMoneyRequestsViewModel,
  type ReceivedMoneyRequestsDependencies,
} from './useReceivedMoneyRequestsViewModel'

const pending: ReceivedMoneyRequest = {
  id: 'req-06',
  from: { id: 'usr-03', name: 'Alicia', username: 'aliciaa415' },
  amount: 2500,
  concept: 'El sopar de divendres',
  status: 'pending',
  createdAt: '2026-11-23T19:30:00+01:00',
  expiresAt: '2026-11-30T00:00:00+01:00',
}
const paid: ReceivedMoneyRequest = {
  ...pending,
  id: 'req-05',
  from: { id: 'usr-07', name: 'Junhao', username: 'junhaozhang' },
  amount: 1200,
  concept: 'Cafès de la setmana',
  status: 'paid',
}

function setUp(overrides: Partial<ReceivedMoneyRequestsDependencies> = {}) {
  const dependencies = {
    getReceivedMoneyRequests: vi.fn(() => Promise.resolve([pending, paid])),
    rejectMoneyRequest: vi.fn((requestId: string) => Promise.resolve({ ...pending, id: requestId, status: 'rejected' as const })),
    ...overrides,
  }
  return { viewModel: useReceivedMoneyRequestsViewModel(dependencies), dependencies }
}

describe('useReceivedMoneyRequestsViewModel', () => {
  it('starts loading, with nothing to show yet', () => {
    const { viewModel } = setUp()

    expect(viewModel.isLoading.value).toBe(true)
    expect(viewModel.isEmpty.value).toBe(false)
  })

  it('SRP-02, SRP-03: lists the received requests in the order and with the status the server sends', async () => {
    const { viewModel } = setUp()

    await viewModel.load()

    expect(viewModel.requests.value).toEqual([pending, paid])
    expect(viewModel.isLoading.value).toBe(false)
    expect(viewModel.isEmpty.value).toBe(false)
  })

  it('SRP-05: with no received request the screen is empty', async () => {
    const { viewModel } = setUp({ getReceivedMoneyRequests: vi.fn(() => Promise.resolve([])) })

    await viewModel.load()

    expect(viewModel.isEmpty.value).toBe(true)
    expect(viewModel.loadError.value).toBeNull()
  })

  it('SRP-06: an error shows the generic text, not the empty state', async () => {
    const { viewModel } = setUp({
      getReceivedMoneyRequests: vi.fn(() => Promise.reject({ code: 'INTERNAL_ERROR', message: 'x' })),
    })

    await viewModel.load()

    expect(viewModel.loadError.value).toBe(messageForCode('INTERNAL_ERROR'))
    expect(viewModel.loadError.value).toBe("S'ha produït un error inesperat. Torna-ho a provar més tard.")
    expect(viewModel.isEmpty.value).toBe(false)
  })

  it('SRP-06: «Reintentar» loads the list again and clears the error', async () => {
    const getReceivedMoneyRequests = vi
      .fn<() => Promise<ReceivedMoneyRequest[]>>()
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce([pending])
    const { viewModel } = setUp({ getReceivedMoneyRequests })
    await viewModel.load()

    await viewModel.load()

    expect(viewModel.loadError.value).toBeNull()
    expect(viewModel.requests.value).toEqual([pending])
    expect(getReceivedMoneyRequests).toHaveBeenCalledTimes(2)
  })

  describe('«Rebutjar» (US-40)', () => {
    it('RBP-01: «Rebutjar» opens the dialog with the question about that request, and sends nothing yet', async () => {
      const { viewModel, dependencies } = setUp()
      await viewModel.load()

      viewModel.askToReject(pending)

      expect(viewModel.requestToReject.value).toEqual(pending)
      expect(viewModel.rejectMessage.value).toBe(`Segur que vols rebutjar la sol·licitud d'Alicia de ${formatCents(2500)}?`)
      expect(dependencies.rejectMoneyRequest).not.toHaveBeenCalled()
    })

    it('RBP-02: «Cancel·lar», Esc or a click outside close it without any call; the card stays «Pendent»', async () => {
      const { viewModel, dependencies } = setUp()
      await viewModel.load()
      viewModel.askToReject(pending)

      viewModel.keepRequest()

      expect(viewModel.requestToReject.value).toBeNull()
      expect(dependencies.rejectMoneyRequest).not.toHaveBeenCalled()
      expect(viewModel.requests.value[0].status).toBe('pending')
    })

    it('RBP-03: confirming rejects it: «Sol·licitud rebutjada.» and the card «Rebutjada», from the answer', async () => {
      const { viewModel, dependencies } = setUp()
      await viewModel.load()
      viewModel.askToReject(pending)

      await viewModel.confirmReject()

      expect(dependencies.rejectMoneyRequest).toHaveBeenCalledWith('req-06')
      expect(viewModel.requestToReject.value).toBeNull()
      expect(viewModel.notice.value).toBe('Sol·licitud rebutjada.')
      expect(viewModel.requests.value.map((request) => [request.id, request.status])).toEqual([
        ['req-06', 'rejected'],
        ['req-05', 'paid'],
      ])
      // No reload: the answer already has the request (§15.4).
      expect(dependencies.getReceivedMoneyRequests).toHaveBeenCalledTimes(1)
    })

    it.each(['REQUEST_NOT_PENDING', 'REQUEST_NOT_FOUND'])(
      'RBP-06: %s closes the dialog, says «Aquesta sol·licitud ja no està pendent.» and loads the list again',
      async (code) => {
        const { viewModel, dependencies } = setUp({
          rejectMoneyRequest: vi.fn(() => Promise.reject({ code, message: 'x' })),
        })
        await viewModel.load()
        vi.mocked(dependencies.getReceivedMoneyRequests).mockResolvedValueOnce([{ ...pending, status: 'paid' }, paid])
        viewModel.askToReject(pending)

        await viewModel.confirmReject()

        expect(viewModel.requestToReject.value).toBeNull()
        expect(viewModel.alert.value).toBe('Aquesta sol·licitud ja no està pendent.')
        expect(viewModel.notice.value).toBeNull()
        expect(dependencies.getReceivedMoneyRequests).toHaveBeenCalledTimes(2)
        expect(viewModel.requests.value[0].status).toBe('paid')
      },
    )

    it.each([
      ['INTERNAL_ERROR', "S'ha produït un error inesperat. Torna-ho a provar més tard."],
      ['NETWORK_ERROR', 'No hi ha connexió amb el servidor. Torna-ho a provar.'],
    ])('RBP-07: %s stays in the dialog, under the button; the card stays «Pendent»', async (code, message) => {
      const { viewModel, dependencies } = setUp({
        rejectMoneyRequest: vi.fn(() => Promise.reject({ code, message: 'x' })),
      })
      await viewModel.load()
      viewModel.askToReject(pending)

      await viewModel.confirmReject()

      expect(viewModel.requestToReject.value).toEqual(pending)
      expect(viewModel.rejectError.value).toBe(message)
      expect(viewModel.notice.value).toBeNull()
      expect(viewModel.requests.value[0].status).toBe('pending')
      expect(dependencies.getReceivedMoneyRequests).toHaveBeenCalledTimes(1)
    })

    it('RBP-03: a second tap while it is being sent does not send it again, and the dialog cannot be closed', async () => {
      let answer: (request: ReceivedMoneyRequest) => void = () => {}
      const { viewModel, dependencies } = setUp({
        rejectMoneyRequest: vi.fn(() => new Promise<ReceivedMoneyRequest>((resolve) => (answer = resolve))),
      })
      await viewModel.load()
      viewModel.askToReject(pending)

      const first = viewModel.confirmReject()
      await viewModel.confirmReject()
      viewModel.keepRequest()
      expect(viewModel.requestToReject.value).toEqual(pending)
      answer({ ...pending, status: 'rejected' })
      await first

      expect(dependencies.rejectMoneyRequest).toHaveBeenCalledTimes(1)
      expect(viewModel.requestToReject.value).toBeNull()
    })

    it('opening the dialog again clears the notice and the errors of the last time', async () => {
      const { viewModel } = setUp({
        rejectMoneyRequest: vi.fn(() => Promise.reject({ code: 'INTERNAL_ERROR', message: 'x' })),
      })
      await viewModel.load()
      viewModel.askToReject(pending)
      await viewModel.confirmReject()
      viewModel.keepRequest()

      viewModel.askToReject(pending)

      expect(viewModel.rejectError.value).toBeNull()
      expect(viewModel.alert.value).toBeNull()
    })
  })
})
