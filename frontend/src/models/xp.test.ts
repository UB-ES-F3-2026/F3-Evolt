import { describe, expect, it } from 'vitest'
import {
  fromApiXpChanges,
  fromApiXpEntry,
  fromApiXpHistory,
  fromApiXpStatus,
  xpNoticeText,
  xpSign,
  type XpChangesJson,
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

  it('an older backend without the `changes` key answers an empty list instead of throwing', () => {
    expect(fromApiXpChanges({ total: 120, level: 2 })).toEqual({
      changes: [],
      total: 120,
      level: 2,
      levelUp: false,
    })
  })

  it('a `changes` that is not a list does not throw either', () => {
    const json = { changes: null, total: 120, level: 2, levelUp: false } as unknown as XpChangesJson

    expect(fromApiXpChanges(json).changes).toEqual([])
  })

  it('an unusable element inside `changes` is dropped, the usable ones keep their order', () => {
    const json = { changes: [null, contribution], total: 120, level: 2, levelUp: false } as unknown as XpChangesJson

    expect(fromApiXpChanges(json).changes.map((entry) => entry.id)).toEqual(['xp-09'])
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

  it('never paints NaN: a missing or broken number falls back, a numeric string is accepted', () => {
    const json = {
      total: NaN,
      level: undefined,
      nextLevel: '3',
      nextLevelXp: '250',
      remainingXp: NaN,
      percentage: NaN,
    } as unknown as XpStatusJson

    expect(fromApiXpStatus(json)).toEqual({
      total: 0,
      level: 0,
      nextLevel: 3,
      nextLevelXp: 250,
      remainingXp: null,
      percentage: 0,
    })
  })

  it('keeps the nullable level fields null when the answer omits them (never 0)', () => {
    const result = fromApiXpStatus({ total: 180, level: 2, percentage: 53 })

    expect(result.nextLevel).toBeNull()
    expect(result.nextLevelXp).toBeNull()
    expect(result.remainingXp).toBeNull()
  })

  it('clamps the percentage to the 0–100 of the bar', () => {
    expect(fromApiXpStatus({ percentage: -20 }).percentage).toBe(0)
    expect(fromApiXpStatus({ percentage: 150 }).percentage).toBe(100)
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

  it('an older backend without `items` answers an empty history instead of throwing', () => {
    expect(fromApiXpHistory({})).toEqual([])
    expect(fromApiXpHistory(null)).toEqual([])
  })

  it('an unusable element inside `items` is dropped, the usable ones keep their order', () => {
    const json = { items: [null, contribution, 'xp-10', { ...contribution, reason: 'nonsense' }] } as unknown as XpHistoryJson

    expect(fromApiXpHistory(json).map((entry) => entry.id)).toEqual(['xp-09'])
  })
})

describe('fromApiXpEntry', () => {
  it('a broken amount never reaches the screen as NaN', () => {
    const broken = { ...contribution, amount: NaN }

    expect(fromApiXpEntry(broken)?.amount).toBe(0)
  })

  it('accepts a numeric string amount, so it never becomes NaN', () => {
    const numericString = { ...contribution, amount: '10' } as unknown as XpEntryJson

    expect(fromApiXpEntry(numericString)?.amount).toBe(10)
  })

  it('keeps an entry the wire can show as it came (docs/api.md §20.1)', () => {
    expect(fromApiXpEntry(contribution)).toEqual(contribution)
  })

  it('answers null for an element nobody can show, instead of throwing (failure closed)', () => {
    expect(fromApiXpEntry(null)).toBeNull()
    expect(fromApiXpEntry(undefined)).toBeNull()
    expect(fromApiXpEntry({})).toBeNull()
    expect(fromApiXpEntry({ ...contribution, id: null } as unknown as XpEntryJson)).toBeNull()
    expect(fromApiXpEntry({ ...contribution, date: 1_700_000_000 } as unknown as XpEntryJson)).toBeNull()
    expect(fromApiXpEntry({ ...contribution, concept: 12 } as unknown as XpEntryJson)).toBeNull()
    expect(fromApiXpEntry({ ...contribution, type: 'sideways' } as unknown as XpEntryJson)).toBeNull()
    expect(fromApiXpEntry({ ...contribution, reason: 'who_knows' } as unknown as XpEntryJson)).toBeNull()
    expect(fromApiXpEntry('xp-09' as unknown as XpEntryJson)).toBeNull()
  })
})

describe('xpSign', () => {
  it('a gain is «+» and a loss «−» (U+2212): the sign the notices and the history share', () => {
    expect(xpSign('gain')).toBe('+')
    expect(xpSign('loss')).toBe('−')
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
