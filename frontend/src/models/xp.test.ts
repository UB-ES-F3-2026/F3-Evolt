import { describe, expect, it } from 'vitest'
import {
  fromApiXpChanges,
  fromApiXpHistory,
  fromApiXpStatus,
  xpNoticeText,
  type XpEntry,
  type XpEntryJson,
  type XpHistoryJson,
  type XpStatusJson,
} from './xp'

const contribution: XpEntryJson = {
  id: 'xp-09',
  amount: 10,
  type: 'gain',
  reason: 'contribution',
  concept: 'Aportació a Vacances',
  date: '2026-11-03T10:00:00+01:00',
}

describe('fromApiXpChanges', () => {
  it('keeps the changes in order, the total and the level up (docs/api.md §20.3)', () => {
    const goal: XpEntryJson = { ...contribution, id: 'xp-10', amount: 100, reason: 'goal_achieved' }

    const result = fromApiXpChanges({ changes: [contribution, goal], total: 340, level: 3, levelUp: true })

    expect(result.changes.map((entry) => entry.id)).toEqual(['xp-09', 'xp-10'])
    expect(result.total).toBe(340)
    expect(result.level).toBe(3)
    expect(result.levelUp).toBe(true)
  })

  it('accepts an empty list of changes with no level up', () => {
    expect(fromApiXpChanges({ changes: [], total: 120, level: 2, levelUp: false })).toEqual({
      changes: [],
      total: 120,
      level: 2,
      levelUp: false,
    })
  })
})

describe('fromApiXpStatus', () => {
  it('keeps the six keys of the contract (docs/api.md §20.2)', () => {
    const json: XpStatusJson = { total: 180, level: 2, nextLevel: 3, nextLevelXp: 250, remainingXp: 70, percentage: 53 }

    expect(fromApiXpStatus(json)).toEqual(json)
  })

  it('keeps the nulls of the maximum level (US-24, criterion 3)', () => {
    const json: XpStatusJson = { total: 720, level: 5, nextLevel: null, nextLevelXp: null, remainingXp: null, percentage: 100 }

    expect(fromApiXpStatus(json)).toEqual(json)
  })
})

describe('fromApiXpHistory', () => {
  it('maps the items in the order the server sends them, newest first (docs/api.md §20.7)', () => {
    const goal: XpEntryJson = { ...contribution, id: 'xp-10', amount: 100, reason: 'goal_achieved' }
    const json: XpHistoryJson = { items: [goal, contribution] }

    expect(fromApiXpHistory(json).map((entry) => entry.id)).toEqual(['xp-10', 'xp-09'])
  })

  it('accepts an empty history', () => {
    expect(fromApiXpHistory({ items: [] })).toEqual([])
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
