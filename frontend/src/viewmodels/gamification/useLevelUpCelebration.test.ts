// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import type { XpChanges, XpEntry } from '@/models/xp'
import { endSession } from '@/services/session'
import { resetXpNoticesForTests, showXpNotices, useXpNotices } from '@/viewmodels/useXpNotices'
import { resetLevelUpCelebrationForTests, showLevelUp, useLevelUpCelebration } from './useLevelUpCelebration'

const contribution: XpEntry = {
  id: 'xp-09',
  amount: 10,
  type: 'gain',
  reason: 'contribution',
  concept: 'Aportació a Vacances',
  date: '2026-11-03T10:00:00+01:00',
}
const levelUp: XpChanges = { changes: [contribution], total: 250, level: 3, levelUp: true }
const noLevelUp: XpChanges = { changes: [contribution], total: 230, level: 2, levelUp: false }

beforeEach(() => {
  resetXpNoticesForTests()
  resetLevelUpCelebrationForTests()
})

describe('useLevelUpCelebration', () => {
  it('US-24, criterion 4: goes out after the «+X XP» notices have left the screen', async () => {
    const { current, dismiss } = useXpNotices()
    const { celebration } = useLevelUpCelebration()

    showXpNotices(levelUp.changes)
    showLevelUp(levelUp)
    await nextTick()

    expect(current.value).not.toBeNull()
    expect(celebration.value).toBeNull()

    dismiss()
    await nextTick()

    expect(celebration.value).toEqual({ level: 3, total: 250 })
  })

  it('US-24, criterion 4: says the final level when the answer levels up twice', async () => {
    const { dismiss } = useXpNotices()
    const { celebration } = useLevelUpCelebration()
    const twoLevels: XpChanges = { changes: [contribution], total: 260, level: 3, levelUp: true }

    showXpNotices(twoLevels.changes)
    showLevelUp(twoLevels)
    dismiss()
    await nextTick()

    expect(celebration.value).toEqual({ level: 3, total: 260 })
  })

  it('queues nothing when the answer has no level up', async () => {
    const { dismiss } = useXpNotices()
    const { celebration } = useLevelUpCelebration()

    showXpNotices(noLevelUp.changes)
    showLevelUp(noLevelUp)
    dismiss()
    await nextTick()

    expect(celebration.value).toBeNull()
  })

  it('shows straight away when there was no notice on screen', () => {
    const { celebration } = useLevelUpCelebration()

    showLevelUp(levelUp)

    expect(celebration.value).toEqual({ level: 3, total: 250 })
  })

  it('«Continuar» closes it, back to the screen where it was', async () => {
    const { celebration, dismiss } = useLevelUpCelebration()
    showLevelUp(levelUp)
    await nextTick()

    dismiss()

    expect(celebration.value).toBeNull()
  })

  it('a level up does not survive the session ending (no celebration for the next account)', () => {
    const { celebration } = useLevelUpCelebration()

    showLevelUp(levelUp) // no notice on screen → shows straight away
    expect(celebration.value).toEqual({ level: 3, total: 250 })

    endSession('unauthenticated')

    expect(celebration.value).toBeNull()
  })

  it('a celebration waiting behind a notice does not survive the session ending', async () => {
    const { current, dismiss } = useXpNotices()
    const { celebration } = useLevelUpCelebration()
    showXpNotices([contribution])   // a notice is on screen…
    showLevelUp(levelUp)            // …so the celebration is only pending, not visible
    expect(current.value).not.toBeNull()
    expect(celebration.value).toBeNull()

    endSession('unauthenticated')

    // The next account queues its own notice; when it drains, nothing from the previous session may appear.
    showXpNotices([contribution])
    dismiss()
    await nextTick()

    expect(celebration.value).toBeNull()
  })
})
