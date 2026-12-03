import { describe, expect, it } from 'vitest'
import { fromApiXpChanges, xpNoticeText, type XpEntry, type XpEntryJson } from './xp'

const contribution: XpEntryJson = {
  id: 'xp-09',
  amount: 10,
  type: 'gain',
  reason: 'contribution',
  concept: 'Aportació a Vacances',
  date: '2026-11-03T10:00:00+01:00',
}

describe('fromApiXpChanges', () => {
  it('keeps the changes in order and the total (docs/api.md §20.3)', () => {
    const goal: XpEntryJson = { ...contribution, id: 'xp-10', amount: 100, reason: 'goal_achieved' }

    const result = fromApiXpChanges({ changes: [contribution, goal], total: 230 })

    expect(result.changes.map((entry) => entry.id)).toEqual(['xp-09', 'xp-10'])
    expect(result.total).toBe(230)
  })

  it('accepts an empty list of changes', () => {
    expect(fromApiXpChanges({ changes: [], total: 120 })).toEqual({ changes: [], total: 120 })
  })
})

describe('xpNoticeText', () => {
  it('XPP-07: a gain says «+X XP · concept», with the number from amount', () => {
    expect(xpNoticeText(contribution)).toBe('+10 XP · Aportació a Vacances')
    expect(xpNoticeText({ ...contribution, amount: 20 })).toBe('+20 XP · Aportació a Vacances')
  })

  it('XPP-07: a loss says «−X XP» with the minus sign U+2212', () => {
    const loss: XpEntry = { ...contribution, type: 'loss', reason: 'withdrawal', concept: 'Retirada de Vacances' }

    expect(xpNoticeText(loss)).toBe('−10 XP · Retirada de Vacances')
  })

  it('XPP-07: goal_achieved says «Objectiu assolit» without the name of the pot', () => {
    const goal: XpEntry = {
      ...contribution,
      amount: 100,
      reason: 'goal_achieved',
      concept: "Objectiu assolit · Regal d'aniversari",
    }

    expect(xpNoticeText(goal)).toBe('+100 XP · Objectiu assolit')
  })
})
