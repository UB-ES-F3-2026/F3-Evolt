import { beforeEach, describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import type { XpEntry } from '@/models/xp'
import { getXpHistory } from '@/services/gamification/xpService'
import { useXpHistoryViewModel } from './useXpHistoryViewModel'

vi.mock('@/services/gamification/xpService', () => ({ getXpHistory: vi.fn() }))

const contribution: XpEntry = {
  id: 'xp-09',
  amount: 10,
  type: 'gain',
  reason: 'contribution',
  concept: 'Aportació a Vacances',
  date: '2026-11-03T10:00:00+01:00',
}
const withdrawal: XpEntry = { ...contribution, id: 'xp-10', type: 'loss', reason: 'withdrawal', concept: 'Retirada de Vacances' }

beforeEach(() => {
  vi.mocked(getXpHistory).mockReset()
})

describe('useXpHistoryViewModel', () => {
  it('fills the entries in the order the server sends them, newest first', async () => {
    vi.mocked(getXpHistory).mockResolvedValue([withdrawal, contribution])
    const viewModel = useXpHistoryViewModel()

    await viewModel.load()

    expect(viewModel.entries.value).toEqual([withdrawal, contribution])
    expect(viewModel.isEmpty.value).toBe(false)
    expect(viewModel.error.value).toBeNull()
  })

  it('US-24, criterion 8: no entry at all is an empty state, not an error', async () => {
    vi.mocked(getXpHistory).mockResolvedValue([])
    const viewModel = useXpHistoryViewModel()

    await viewModel.load()

    expect(viewModel.isEmpty.value).toBe(true)
    expect(viewModel.error.value).toBeNull()
  })

  it('US-24, criterion 9: a failure shows the message of its code and «Reintentar» loads again', async () => {
    vi.mocked(getXpHistory)
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce([contribution])
    const viewModel = useXpHistoryViewModel()

    await viewModel.load()
    expect(viewModel.error.value).toBe(messageForCode('INTERNAL_ERROR'))

    await viewModel.load()
    expect(viewModel.error.value).toBeNull()
    expect(viewModel.entries.value).toEqual([contribution])
  })
})
