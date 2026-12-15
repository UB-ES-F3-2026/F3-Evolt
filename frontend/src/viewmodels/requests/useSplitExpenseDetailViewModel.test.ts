import { describe, expect, it, vi } from 'vitest'
import type { SplitExpense, SplitPart } from '@/models/splitExpense'
import { useSplitExpenseDetailViewModel, type SplitExpenseDetailDependencies } from './useSplitExpenseDetailViewModel'

const izan: SplitPart = { requestId: 'req-07', to: { id: 'usr-05', name: 'Izan', username: 'izanfarreny47' }, amount: 1500, status: 'paid' }
const alicia: SplitPart = { requestId: 'req-08', to: { id: 'usr-03', name: 'Alicia', username: 'aliciaa415' }, amount: 1500, status: 'pending' }
const marti: SplitPart = { requestId: 'req-09', to: { id: 'usr-08', name: 'Martí', username: 'sudo-itramplay' }, amount: 1500, status: 'rejected' }

// The example of US-31 after Izan paid and Martí rejected it.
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
  parts: [izan, alicia, marti],
}
const resent: SplitExpense = { ...split, pendingAmount: 3000, parts: [izan, alicia, { ...marti, requestId: 'req-10', status: 'pending' }] }

function setUp(overrides: Partial<SplitExpenseDetailDependencies> = {}) {
  const dependencies = {
    getSplitExpense: vi.fn((_id: string) => Promise.resolve(split)),
    resendSplitPart: vi.fn((_splitId: string, _userId: string) => Promise.resolve(resent)),
    ...overrides,
  }
  return { viewModel: useSplitExpenseDetailViewModel('split-01', dependencies), dependencies }
}

describe('useSplitExpenseDetailViewModel', () => {
  it('SGP-03: reads the expense and says how many have paid, as the server counted it', async () => {
    const { viewModel, dependencies } = setUp()

    await viewModel.load()

    expect(dependencies.getSplitExpense).toHaveBeenCalledWith('split-01')
    expect(viewModel.split.value).toEqual(split)
    expect(viewModel.paidOf.value).toBe('1 de 3 han pagat')
  })

  it('SGP-04: only the rejected and expired parts can be sent again', () => {
    const { viewModel } = setUp()

    expect([izan, alicia, marti, { ...marti, status: 'expired' as const }].map(viewModel.canResend)).toEqual([
      false,
      false,
      true,
      true,
    ])
  })

  it('SGP-05: «Tornar a enviar» says «Sol·licitud enviada a Martí.» and the row is pending again', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()

    await viewModel.resend(marti)

    expect(dependencies.resendSplitPart).toHaveBeenCalledWith('split-01', 'usr-08')
    expect(viewModel.notice.value).toBe('Sol·licitud enviada a Martí.')
    expect(viewModel.split.value?.parts[2].status).toBe('pending')
  })

  it('SGP-07: if the detail cannot be read, the generic error, also when it is not found', async () => {
    const { viewModel } = setUp({ getSplitExpense: vi.fn(() => Promise.reject({ code: 'SPLIT_NOT_FOUND', message: 'x' })) })

    await viewModel.load()

    expect(viewModel.loadError.value).toBe("S'ha produït un error inesperat. Torna-ho a provar més tard.")
  })

  it('SGP-07: an error in «Tornar a enviar» goes under that row, and the row stays as it was', async () => {
    const { viewModel } = setUp({ resendSplitPart: vi.fn(() => Promise.reject({ code: 'NETWORK_ERROR', message: 'x' })) })
    await viewModel.load()

    await viewModel.resend(marti)

    expect(viewModel.resendError.value).toEqual({ userId: 'usr-08', message: 'No hi ha connexió amb el servidor. Torna-ho a provar.' })
    expect(viewModel.split.value?.parts[2].status).toBe('rejected')
    expect(viewModel.notice.value).toBeNull()
  })

  it('a part that can no longer be sent again (PART_NOT_RESENDABLE) reads the detail again', async () => {
    const paidNow: SplitExpense = { ...split, parts: [izan, alicia, { ...marti, status: 'paid' }] }
    const getSplitExpense = vi.fn().mockResolvedValueOnce(split).mockResolvedValueOnce(paidNow)
    const { viewModel } = setUp({
      getSplitExpense,
      resendSplitPart: vi.fn(() => Promise.reject({ code: 'PART_NOT_RESENDABLE', message: 'x' })),
    })
    await viewModel.load()

    await viewModel.resend(marti)

    expect(getSplitExpense).toHaveBeenCalledTimes(2)
    expect(viewModel.split.value?.parts[2].status).toBe('paid')
    expect(viewModel.resendError.value).toBeNull()
  })
})
