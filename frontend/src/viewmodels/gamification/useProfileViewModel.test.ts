import { beforeEach, describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import type { XpStatus } from '@/models/xp'
import { getXpStatus } from '@/services/gamification/xpService'
import { useProfileViewModel } from './useProfileViewModel'

vi.mock('@/services/gamification/xpService', () => ({ getXpStatus: vi.fn() }))

const status: XpStatus = { total: 180, level: 2, nextLevel: 3, nextLevelXp: 250, remainingXp: 70, percentage: 53 }

beforeEach(() => {
  vi.mocked(getXpStatus).mockReset()
})

describe('useProfileViewModel', () => {
  it('starts loading, so nothing is painted before the first answer', () => {
    const viewModel = useProfileViewModel()

    expect(viewModel.isLoading.value).toBe(true)
    expect(viewModel.status.value).toBeNull()
    expect(viewModel.error.value).toBeNull()
  })

  it('fills the level, the total and the progress the server sends (US-24, criterion 3)', async () => {
    vi.mocked(getXpStatus).mockResolvedValue(status)
    const viewModel = useProfileViewModel()

    await viewModel.load()

    expect(viewModel.status.value).toEqual(status)
    expect(viewModel.isLoading.value).toBe(false)
    expect(viewModel.error.value).toBeNull()
  })

  it('US-24, criterion 9: a failure shows the message of its code and «Reintentar» loads again', async () => {
    vi.mocked(getXpStatus)
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce(status)
    const viewModel = useProfileViewModel()

    await viewModel.load()
    expect(viewModel.error.value).toBe(messageForCode('INTERNAL_ERROR'))

    await viewModel.load()
    expect(viewModel.error.value).toBeNull()
    expect(viewModel.status.value).toEqual(status)
  })
})
