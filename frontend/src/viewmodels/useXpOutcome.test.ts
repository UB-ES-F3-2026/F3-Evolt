// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { XpChanges, XpEntry } from '@/models/xp'
import { closeSession, sessionGeneration } from '@/services/session'
import { showLevelUp } from '@/viewmodels/gamification/useLevelUpCelebration'
import { showXpNotices } from '@/viewmodels/useXpNotices'
import { showXpAnswer } from './useXpOutcome'

vi.mock('@/viewmodels/useXpNotices', () => ({ showXpNotices: vi.fn() }))
vi.mock('@/viewmodels/gamification/useLevelUpCelebration', () => ({ showLevelUp: vi.fn() }))

const contribution: XpEntry = {
  id: 'xp-09',
  amount: 10,
  type: 'gain',
  reason: 'contribution',
  concept: 'Aportació a Vacances',
  date: '2026-11-03T10:00:00+01:00',
}
const levelUp: XpChanges = {
  changes: [contribution],
  total: 260,
  level: 2,
  levelUp: true,
}

describe('useXpOutcome', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('the answer reaches the notices with its changes and the celebration with the same object', () => {
    showXpAnswer(levelUp, sessionGeneration())

    expect(showXpNotices).toHaveBeenCalledOnce()
    expect(showXpNotices).toHaveBeenCalledWith(levelUp.changes)
    expect(vi.mocked(showXpNotices).mock.calls[0][0]).toBe(levelUp.changes)
    expect(showLevelUp).toHaveBeenCalledOnce()
    expect(showLevelUp).toHaveBeenCalledWith(levelUp)
    const forwarded = vi.mocked(showLevelUp).mock.calls[0][0]
    expect(forwarded).toBe(levelUp)
  })

  it('the notices are queued before the celebration is asked for', () => {
    showXpAnswer(levelUp, sessionGeneration())

    const noticesOrder = vi.mocked(showXpNotices).mock.invocationCallOrder[0]
    const celebrationOrder = vi.mocked(showLevelUp).mock.invocationCallOrder[0]
    expect(noticesOrder).toBeLessThan(celebrationOrder)
  })

  it('an answer of a session that already closed is dropped: no notice, no celebration', () => {
    const generation = sessionGeneration()
    closeSession()

    showXpAnswer(levelUp, generation)

    expect(showXpNotices).not.toHaveBeenCalled()
    expect(showLevelUp).not.toHaveBeenCalled()
  })
})
