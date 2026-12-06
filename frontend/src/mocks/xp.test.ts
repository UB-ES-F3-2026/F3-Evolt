// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { setMockCurrentUser } from './mockUser'
import { xpForContribution, xpForCreatedPot, xpForWithdrawal, type PotForXp } from './xp'

const DEMO = 'demo@evolt.test'
const EMPTY = 'buit@evolt.test'

const vacances: PotForXp = { id: 'pot-01', name: 'Vacances', target: 100000 }
const regal: PotForXp = { id: 'pot-03', name: "Regal d'aniversari", target: 8000 }
const fons: PotForXp = { id: 'pot-02', name: 'Emergències', target: null }

const T0 = new Date('2026-11-03T10:00:00+01:00')
const hoursAfter = (start: Date, hours: number): Date => new Date(start.getTime() + hours * 3600_000)

/** Starts the XP of a user from zero: logging in as another person resets the mock. */
function startAs(identifier: string): void {
  setMockCurrentUser('other@evolt.test')
  setMockCurrentUser(identifier)
}

beforeEach(() => {
  startAs(DEMO)
})

describe('xp mock: starting state (docs/api.md §20.13)', () => {
  it('the demo user starts with 120 XP and the first new entry is xp-09', () => {
    const result = xpForContribution(vacances, 15000, 18000, T0)

    expect(result.total).toBe(130)
    expect(result.changes.map((change) => change.id)).toEqual(['xp-09'])
  })

  it('another account starts with 0 XP and the first entry is xp-01', () => {
    startAs(EMPTY)

    const result = xpForCreatedPot(false, T0)

    expect(result.total).toBe(50)
    expect(result.changes.map((change) => change.id)).toEqual(['xp-01'])
  })
})

describe('xp mock: first pot (P137)', () => {
  it('XPP-01: gives +50 «Primera guardiola» to someone with no pots', () => {
    startAs(EMPTY)

    const result = xpForCreatedPot(false, T0)

    expect(result.changes).toEqual([
      {
        id: 'xp-01',
        amount: 50,
        type: 'gain',
        reason: 'first_pot',
        concept: 'Primera guardiola',
        date: '2026-11-03T10:00:00+01:00',
      },
    ])
  })

  it('gives nothing to someone who already had a pot', () => {
    expect(xpForCreatedPot(true, T0)).toEqual({ changes: [], total: 120 })
  })
})

describe('xp mock: contributions (P138, P139)', () => {
  it('XPP-02: gives +10 «Aportació a <nom>»', () => {
    const result = xpForContribution(vacances, 15000, 17000, T0)

    expect(result.changes).toEqual([
      {
        id: 'xp-09',
        amount: 10,
        type: 'gain',
        reason: 'contribution',
        concept: 'Aportació a Vacances',
        date: '2026-11-03T10:00:00+01:00',
      },
    ])
  })

  it('XPP-04: gives XP to three contributions a day and none to the fourth', () => {
    const results = [1, 2, 3, 4].map((n) => xpForContribution(vacances, 15000, 16000, hoursAfter(T0, n / 10)))

    expect(results.map((result) => result.changes.length)).toEqual([1, 1, 1, 0])
    expect(results[3].total).toBe(150)
  })

  it('XPP-04: counts the day in Madrid time, so the next day starts again', () => {
    for (let n = 0; n < 4; n++) xpForContribution(vacances, 15000, 16000, T0)

    const nextDay = xpForContribution(vacances, 15000, 16000, hoursAfter(T0, 24))

    expect(nextDay.changes).toHaveLength(1)
  })

  it('XPP-03: gives +100 «Objectiu assolit · <nom>» after the +10 when the pot reaches its target', () => {
    const result = xpForContribution(regal, 5000, 8000, T0)

    expect(result.changes.map((change) => [change.id, change.reason, change.amount, change.concept])).toEqual([
      ['xp-09', 'contribution', 10, "Aportació a Regal d'aniversari"],
      ['xp-10', 'goal_achieved', 100, "Objectiu assolit · Regal d'aniversari"],
    ])
    expect(result.total).toBe(230)
  })

  it('gives the goal XP also when the contribution jumps over the target', () => {
    const result = xpForContribution(regal, 5000, 20000, T0)

    expect(result.changes.map((change) => change.reason)).toEqual(['contribution', 'goal_achieved'])
  })

  it('gives the goal XP only once per pot', () => {
    xpForContribution(regal, 5000, 8000, T0)

    const again = xpForContribution(regal, 7000, 9000, T0)

    expect(again.changes.map((change) => change.reason)).toEqual(['contribution'])
  })

  it('gives no goal XP when the pot was already at the target, or stays below it', () => {
    expect(xpForContribution(regal, 8000, 9000, T0).changes.map((change) => change.reason)).toEqual(['contribution'])
    expect(xpForContribution(regal, 5000, 7999, T0).changes.map((change) => change.reason)).toEqual(['contribution'])
  })

  it('gives no goal XP to a pot without target', () => {
    const result = xpForContribution(fons, 10000, 99999999, T0)

    expect(result.changes.map((change) => change.reason)).toEqual(['contribution'])
  })

  it('gives the goal XP even when the daily cap has already been reached', () => {
    for (let n = 0; n < 3; n++) xpForContribution(vacances, 15000, 16000, T0)

    const result = xpForContribution(regal, 5000, 8000, T0)

    expect(result.changes.map((change) => change.reason)).toEqual(['goal_achieved'])
    expect(result.total).toBe(250)
  })
})

describe('xp mock: withdrawals (P140)', () => {
  it('XPP-05: takes back the XP of the latest contribution of that pot, as a loss', () => {
    xpForContribution(vacances, 15000, 17000, T0)

    const result = xpForWithdrawal(vacances, hoursAfter(T0, 1))

    expect(result.changes).toEqual([
      {
        id: 'xp-10',
        amount: 10,
        type: 'loss',
        reason: 'withdrawal',
        concept: 'Retirada de Vacances',
        date: '2026-11-03T11:00:00+01:00',
      },
    ])
    expect(result.total).toBe(120)
  })

  it('takes back each contribution only once: 3 contributions and 4 withdrawals give −10, −10, −10 and nothing', () => {
    for (let n = 0; n < 3; n++) xpForContribution(vacances, 15000, 16000, T0)

    const results = [1, 2, 3, 4].map(() => xpForWithdrawal(vacances, hoursAfter(T0, 1)))

    expect(results.map((result) => result.changes.length)).toEqual([1, 1, 1, 0])
    expect(results[3].total).toBe(120)
  })

  it('takes back nothing when the contribution is exactly 168 h old, and does when it is a minute less', () => {
    xpForContribution(vacances, 15000, 16000, T0)
    expect(xpForWithdrawal(vacances, hoursAfter(T0, 168)).changes).toEqual([])

    xpForContribution(fons, 10000, 11000, T0)
    const justBefore = new Date(hoursAfter(T0, 168).getTime() - 60_000)
    expect(xpForWithdrawal(fons, justBefore).changes).toHaveLength(1)
  })

  it('takes back nothing when the pot has no contribution with XP (the seed ones are older than 7 days)', () => {
    expect(xpForWithdrawal(vacances, T0)).toEqual({ changes: [], total: 120 })
  })

  it('looks at the contribution with XP, not at the ones over the daily cap', () => {
    for (let n = 0; n < 4; n++) xpForContribution(vacances, 15000, 16000, T0)

    const results = [1, 2, 3, 4].map(() => xpForWithdrawal(vacances, T0))

    expect(results.map((result) => result.changes.length)).toEqual([1, 1, 1, 0])
  })

  it('does not take back the XP of the goal, nor those of another pot', () => {
    xpForContribution(regal, 5000, 8000, T0)

    expect(xpForWithdrawal(vacances, T0).changes).toEqual([])
    expect(xpForWithdrawal(regal, T0)).toMatchObject({ total: 220 })
  })
})
