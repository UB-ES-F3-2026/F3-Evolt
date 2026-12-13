import { describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import type { Home } from '@/models/home'
import type { XpChanges, XpEntry } from '@/models/xp'
import { makeHome } from '@/mocks/fixtures'
import { useHomeViewModel, type HomeDependencies } from './useHomeViewModel'

const xp = { total: 180, level: 2, nextLevel: 3, nextLevelXp: 250, remainingXp: 70, percentage: 53 }
const home = makeHome({
  balance: 125050,
  totalSaved: 30000,
  xp,
  lastMovements: [
    {
      id: 'mov-20',
      amount: 2350,
      concept: 'Restaurant La Plaça',
      date: '2026-10-11T21:15:00+02:00',
      type: 'expense',
      icon: 'food',
      category: 'food',
      commission: null,
      fx: null,
    },
  ],
})

function setUp(overrides: Partial<HomeDependencies> = {}) {
  const dependencies: HomeDependencies = {
    getHome: vi.fn(() => Promise.resolve(home)),
    showXpAnswer: vi.fn((_answer: XpChanges, _generation: number) => undefined),
    ...overrides,
  }
  return { viewModel: useHomeViewModel(dependencies), dependencies }
}

describe('useHomeViewModel', () => {
  it('starts loading, so the 0 placeholder never shows before the first answer', () => {
    const viewModel = useHomeViewModel()

    expect(viewModel.isLoading.value).toBe(true)
    expect(viewModel.error.value).toBeNull()
    expect(viewModel.xp.value).toBeNull()
  })

  it('fills balance, total saved and the last movements', async () => {
    const { viewModel, dependencies } = setUp()

    await viewModel.load()

    expect(viewModel.balance.value).toBe(125050)
    expect(viewModel.totalSaved.value).toBe(30000)
    expect(viewModel.lastMovements.value).toEqual(home.lastMovements)
    expect(viewModel.xp.value).toEqual(xp)
    expect(viewModel.hasMovements.value).toBe(true)
    expect(viewModel.isLoading.value).toBe(false)
    expect(viewModel.error.value).toBeNull()
    expect(dependencies.getHome).toHaveBeenCalledOnce()
  })

  it('is loading only while the request is pending', async () => {
    let resolveHome!: (value: Home) => void
    const { viewModel } = setUp({ getHome: () => new Promise((resolve) => (resolveHome = resolve)) })

    const loading = viewModel.load()
    expect(viewModel.isLoading.value).toBe(true)

    resolveHome(home)
    await loading
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('shows the shared message for the error code when the summary cannot be loaded', async () => {
    const { viewModel, dependencies } = setUp({
      getHome: vi.fn(() => Promise.reject({ code: 'NETWORK_ERROR', message: 'x' })),
    })

    await viewModel.load()

    expect(viewModel.error.value).toBe(messageForCode('NETWORK_ERROR'))
    expect(viewModel.isLoading.value).toBe(false)
    expect(dependencies.showXpAnswer).not.toHaveBeenCalled()
  })

  it('clears the error when a later load works', async () => {
    const getHome = vi
      .fn<() => Promise<Home>>()
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce(home)
    const { viewModel } = setUp({ getHome })

    await viewModel.load()
    await viewModel.load()

    expect(viewModel.error.value).toBeNull()
    expect(viewModel.balance.value).toBe(125050)
  })

  it('knows when there are no movements', async () => {
    const empty = makeHome()
    const { viewModel } = setUp({ getHome: vi.fn(() => Promise.resolve(empty)) })

    await viewModel.load()

    expect(viewModel.hasMovements.value).toBe(false)
  })

  it('the pending level-up answer reaches showXpAnswer once, whole (§20.8)', async () => {
    const budgetEntry: XpEntry = {
      id: 'xp-12',
      amount: 50,
      type: 'gain',
      reason: 'budget_month',
      concept: 'Pressupostos complerts a desembre',
      date: '2026-12-01T09:00:00+01:00',
    }
    const leveledPending: XpChanges = { changes: [budgetEntry], total: 180, level: 2, levelUp: true }
    const { viewModel, dependencies } = setUp({
      getHome: vi.fn(() => Promise.resolve({ ...home, pendingXp: leveledPending })),
    })

    await viewModel.load()

    expect(dependencies.showXpAnswer).toHaveBeenCalledOnce()
    expect(dependencies.showXpAnswer).toHaveBeenCalledWith(leveledPending, expect.any(Number))
  })

  it('a pendingXp without changes still reaches showXpAnswer as a no-op answer', async () => {
    const { viewModel, dependencies } = setUp()

    await viewModel.load()

    expect(dependencies.showXpAnswer).toHaveBeenCalledWith(home.pendingXp, expect.any(Number))
  })
})
