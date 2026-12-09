// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { XpEntry } from '@/models/xp'
import { closeSession } from '@/services/session'
import { resetXpNoticesForTests, showXpNotices, useXpNotices } from './useXpNotices'

const contribution: XpEntry = {
  id: 'xp-09',
  amount: 10,
  type: 'gain',
  reason: 'contribution',
  concept: 'Aportació a Vacances',
  date: '2026-11-03T10:00:00+01:00',
}
const goal: XpEntry = {
  id: 'xp-10',
  amount: 100,
  type: 'gain',
  reason: 'goal_achieved',
  concept: "Objectiu assolit · Regal d'aniversari",
  date: '2026-11-03T10:00:00+01:00',
}
const withdrawal: XpEntry = {
  id: 'xp-11',
  amount: 10,
  type: 'loss',
  reason: 'withdrawal',
  concept: 'Retirada de Vacances',
  date: '2026-11-03T10:05:00+01:00',
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  resetXpNoticesForTests()
  vi.useRealTimers()
})

describe('useXpNotices', () => {
  it('XPP-07: shows no notice when there are no changes', () => {
    const { current } = useXpNotices()

    showXpNotices([])

    expect(current.value).toBeNull()
  })

  it('XPP-07: shows two changes as two notices, in the same order', () => {
    const { current } = useXpNotices()

    showXpNotices([contribution, goal])

    expect(current.value).toEqual({ text: '+10 XP · Aportació a Vacances', isLoss: false })
    vi.advanceTimersByTime(3000)
    expect(current.value).toEqual({ text: '+100 XP · Objectiu assolit', isLoss: false })
    vi.advanceTimersByTime(3000)
    expect(current.value).toBeNull()
  })

  it('XPP-07: a loss is marked as a loss and says «−»', () => {
    const { current } = useXpNotices()

    showXpNotices([withdrawal])

    expect(current.value).toEqual({ text: '−10 XP · Retirada de Vacances', isLoss: true })
  })

  it('XPP-01: a notice goes away by itself after 3 s, not before', () => {
    const { current } = useXpNotices()
    showXpNotices([contribution])

    vi.advanceTimersByTime(2999)
    expect(current.value).not.toBeNull()
    vi.advanceTimersByTime(1)

    expect(current.value).toBeNull()
  })

  it('XPP-02: dismissing the current notice shows the next one right away and gives it its own 3 s', () => {
    const { current, dismiss } = useXpNotices()
    showXpNotices([contribution, goal])
    vi.advanceTimersByTime(1000)

    dismiss()

    expect(current.value?.text).toBe('+100 XP · Objectiu assolit')
    vi.advanceTimersByTime(2999)
    expect(current.value).not.toBeNull()
    vi.advanceTimersByTime(1)
    expect(current.value).toBeNull()
  })

  it('XPP-02: dismissing the last notice leaves nothing on screen', () => {
    const { current, dismiss } = useXpNotices()
    showXpNotices([contribution])

    dismiss()

    expect(current.value).toBeNull()
  })

  it('appends to the queue when more notices arrive while one is showing, without restarting its time', () => {
    const { current } = useXpNotices()
    showXpNotices([contribution])
    vi.advanceTimersByTime(2000)

    showXpNotices([withdrawal])

    expect(current.value?.text).toBe('+10 XP · Aportació a Vacances')
    vi.advanceTimersByTime(1000)
    expect(current.value?.isLoss).toBe(true)
  })

  it('a queued notice does not survive a closed session (logout never leaks XP to the next account)', () => {
    const { current } = useXpNotices()
    showXpNotices([contribution])
    expect(current.value).not.toBeNull()

    closeSession()

    expect(current.value).toBeNull()
  })
})
