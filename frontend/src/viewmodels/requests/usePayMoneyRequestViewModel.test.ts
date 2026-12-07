import { describe, expect, it, vi } from 'vitest'
import type { Home } from '@/models/home'
import type { PaidMoneyRequest, ReceivedMoneyRequest } from '@/models/moneyRequest'
import type { Movement } from '@/models/movement'
import type { TransferLimit } from '@/models/transfer'
import { usePayMoneyRequestViewModel, type PayMoneyRequestDependencies } from './usePayMoneyRequestViewModel'

// req-06 of the seed (§15.8): Alicia asks for 25,00 € for «El sopar de divendres».
const alicia: ReceivedMoneyRequest = {
  id: 'req-06',
  from: { id: 'usr-03', name: 'Alicia', username: 'aliciaa415' },
  amount: 2500,
  concept: 'El sopar de divendres',
  status: 'pending',
  createdAt: '2026-11-23T19:30:00+01:00',
  expiresAt: '2026-11-30T00:00:00+01:00',
}
const home = (balance: number): Home => ({
  balance,
  totalSaved: 0,
  lastMovements: [],
  xp: { total: 0, level: 1, nextLevel: 2, nextLevelXp: 100, remainingXp: 100, percentage: 0 },
  pendingXp: { changes: [], total: 0, level: 1, levelUp: false },
})
const limit = (remainingToday: number): TransferLimit => ({ dailyLimit: 100000, remainingToday })
const movement = { id: 'mov-31', amount: 2500, concept: 'El sopar de divendres', type: 'expense' } as Movement
const paid: PaidMoneyRequest = { balance: 377021, movement, request: { ...alicia, status: 'paid' } }

function setUp(overrides: Partial<PayMoneyRequestDependencies> = {}, requestId = 'req-06') {
  const dependencies = {
    getReceivedMoneyRequests: vi.fn(() => Promise.resolve([alicia])),
    getHome: vi.fn(() => Promise.resolve(home(379521))),
    getTransferLimit: vi.fn(() => Promise.resolve(limit(100000))),
    payMoneyRequest: vi.fn((_id: string) => Promise.resolve(paid)),
    goToReceived: vi.fn(() => Promise.resolve()),
    goToTopUp: vi.fn(() => Promise.resolve()),
    pause: vi.fn(() => Promise.resolve()),
    ...overrides,
  }
  return { viewModel: usePayMoneyRequestViewModel(requestId, dependencies), dependencies }
}

describe('usePayMoneyRequestViewModel', () => {
  it('PGP-01: «Confirmar» has the request as it is and the «Saldo disponible»', async () => {
    const { viewModel } = setUp()

    await viewModel.load()

    expect(viewModel.request.value).toEqual(alicia)
    expect(viewModel.balance.value).toBe(379521)
    expect(viewModel.blocker.value).toBeNull()
    expect(viewModel.canConfirm.value).toBe(true)
  })

  it('PGP-05: without enough money, «No tens prou saldo.», «Afegir diners» opens the top-up and nothing can be confirmed', async () => {
    const { viewModel, dependencies } = setUp({ getHome: vi.fn(() => Promise.resolve(home(1240))) })
    await viewModel.load()

    expect(viewModel.blocker.value).toBe('balance')
    expect(viewModel.blockerMessage.value).toBe('No tens prou saldo.')
    expect(viewModel.canConfirm.value).toBe(false)
    await viewModel.addMoney()
    expect(dependencies.goToTopUp).toHaveBeenCalled()
  })

  it('PGP-06: over the daily limit, «Has superat el límit diari de 1.000,00 €.» and nothing can be confirmed', async () => {
    const { viewModel } = setUp({ getTransferLimit: vi.fn(() => Promise.resolve(limit(2000))) })
    await viewModel.load()

    expect(viewModel.blocker.value).toBe('limit')
    expect(viewModel.blockerMessage.value).toBe('Has superat el límit diari de 1.000,00 €.')
    expect(viewModel.canConfirm.value).toBe(false)
  })

  it('PGP-03: confirming pays it, shows «Has pagat 25,00 € a Alicia» with the new balance and goes back after 1,5 s', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()

    expect(await viewModel.confirm()).toBe(true)

    expect(dependencies.payMoneyRequest).toHaveBeenCalledWith('req-06')
    expect(viewModel.confirmation.value).toBe('Has pagat 25,00 € a Alicia')
    expect(viewModel.balance.value).toBe(377021)
    expect(dependencies.pause).toHaveBeenCalledWith(1500)
    expect(dependencies.goToReceived).toHaveBeenCalled()
  })

  it.each(['REQUEST_NOT_PENDING', 'REQUEST_NOT_FOUND'])(
    'PGP-07: %s on confirming says «Aquesta sol·licitud ja no està pendent.» and goes back to the list',
    async (code) => {
      const { viewModel, dependencies } = setUp({ payMoneyRequest: vi.fn(() => Promise.reject({ code, message: 'x' })) })
      await viewModel.load()

      expect(await viewModel.confirm()).toBe(false)

      expect(viewModel.submitError.value).toBe('Aquesta sol·licitud ja no està pendent.')
      expect(viewModel.confirmation.value).toBeNull()
      expect(dependencies.goToReceived).toHaveBeenCalled()
    },
  )

  it('PGP-07: a second tap while «Aquesta sol·licitud ja no està pendent.» is on screen sends nothing more', async () => {
    let endPause: () => void = () => {}
    const { viewModel, dependencies } = setUp({
      payMoneyRequest: vi.fn(() => Promise.reject({ code: 'REQUEST_NOT_PENDING', message: 'x' })),
      pause: vi.fn(() => new Promise<void>((resolve) => (endPause = resolve))),
    })
    await viewModel.load()

    const first = viewModel.confirm()
    await vi.waitFor(() => expect(dependencies.pause).toHaveBeenCalled())
    expect(viewModel.canConfirm.value).toBe(false)
    expect(await viewModel.confirm()).toBe(false)
    endPause()
    await first

    expect(dependencies.payMoneyRequest).toHaveBeenCalledTimes(1)
    expect(dependencies.goToReceived).toHaveBeenCalledTimes(1)
  })

  it('PGP-05: if the money ran out meanwhile, the server says so and «Afegir diners» shows', async () => {
    const { viewModel } = setUp({
      payMoneyRequest: vi.fn(() => Promise.reject({ code: 'INSUFFICIENT_BALANCE', message: 'x' })),
    })
    await viewModel.load()

    await viewModel.confirm()

    expect(viewModel.blocker.value).toBe('balance')
    expect(viewModel.blockerMessage.value).toBe('No tens prou saldo.')
  })

  // PGP-08 is the 500 of SIMULATE_ERROR_RATE=100; no connection is the other half of US-39, criterion 8.
  it.each([
    ['INTERNAL_ERROR', "S'ha produït un error inesperat. Torna-ho a provar més tard."],
    ['NETWORK_ERROR', 'No hi ha connexió amb el servidor. Torna-ho a provar.'],
  ])('PGP-08: %s goes under the button; the request stays and can be confirmed again', async (code, message) => {
    const { viewModel, dependencies } = setUp({
      payMoneyRequest: vi.fn(() => Promise.reject({ code, message: 'x' })),
    })
    await viewModel.load()

    expect(await viewModel.confirm()).toBe(false)

    expect(viewModel.submitError.value).toBe(message)
    expect(viewModel.confirmation.value).toBeNull()
    expect(viewModel.canConfirm.value).toBe(true)
    expect(dependencies.goToReceived).not.toHaveBeenCalled()
  })

  it('PGP-07: a request that is no longer pending, or gone, when the screen opens: the message and no retry', async () => {
    const { viewModel } = setUp({}, 'req-03')

    await viewModel.load()

    expect(viewModel.loadError.value).toBe('Aquesta sol·licitud ja no està pendent.')
    expect(viewModel.isNotPending.value).toBe(true)
    expect(viewModel.request.value).toBeNull()
  })
})
