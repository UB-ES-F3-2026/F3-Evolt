import { describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import type { Home } from '@/models/home'
import type { XpChanges, XpEntry } from '@/models/xp'
import { useHomeViewModel, type HomeDependencies } from './useHomeViewModel'

const xp = { total: 180, level: 2, nextLevel: 3, nextLevelXp: 250, remainingXp: 70, percentage: 53 }
/** §20.8: the pending XP carries the total and the level of the current status. */
const pendingXp: XpChanges = { changes: [], total: 180, level: 2, levelUp: false }
const home: Home = {
  balance: 125050,
  totalSaved: 30000,
  xp,
  pendingXp,
  lastMovements: [
    {
      id: 'mov-20',
      amount: 2350,
      concept: 'Restaurant La Plaça',
      date: '2026-10-11T21:15:00+02:00',
      type: 'expense',
      icon: 'food',
      category: 'food',
    },
  ],
}

function setUp(overrides: Partial<HomeDependencies> = {}) {
  const dependencies: HomeDependencies = {
    getHome: vi.fn(() => Promise.resolve(home)),
    showXpNotices: vi.fn((_changes: XpEntry[]) => undefined),
    showLevelUp: vi.fn((_answer: XpChanges) => undefined),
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
    const { viewModel } = setUp({ getHome: vi.fn(() => Promise.reject({ code: 'NETWORK_ERROR', message: 'x' })) })

    await viewModel.load()

    expect(viewModel.error.value).toBe(messageForCode('NETWORK_ERROR'))
    expect(viewModel.isLoading.value).toBe(false)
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
    const empty: Home = { balance: 0, totalSaved: 0, lastMovements: [], xp, pendingXp }
    const { viewModel } = setUp({ getHome: vi.fn(() => Promise.resolve(empty)) })

    await viewModel.load()

    expect(viewModel.hasMovements.value).toBe(false)
  })

  it('queues the pending budget XP as notices first and then the celebration (§20.8)', async () => {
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

    expect(dependencies.showXpNotices).toHaveBeenCalledWith([budgetEntry])
    expect(dependencies.showLevelUp).toHaveBeenCalledWith(leveledPending)
    // Notices before the celebration: the celebration releases only once the queue is empty.
    expect(vi.mocked(dependencies.showXpNotices).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(dependencies.showLevelUp).mock.invocationCallOrder[0],
    )
  })

  it('a pendingXp without changes still reaches both notices and celebration as a no-op answer', async () => {
    const { viewModel, dependencies } = setUp()

    await viewModel.load()

    expect(dependencies.showXpNotices).toHaveBeenCalledWith([])
    expect(dependencies.showLevelUp).toHaveBeenCalledWith(home.pendingXp)
  })
})
