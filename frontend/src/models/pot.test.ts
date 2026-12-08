import { describe, expect, it } from 'vitest'
import { AMOUNT_FORMAT_MESSAGE, messageForCode } from './errorMessages'
import { formatCents } from './money'
import {
  DEFAULT_POT_COLOR,
  autoContributionBadge,
  autoContributionDeleteMessage,
  autoContributionFrequencyLabel,
  autoContributionSubtitle,
  fromApiAutoContribution,
  fromApiPot,
  fromApiPots,
  potAmountError,
  type AutoContribution,
  type AutoContributionJson,
  type PotJson,
} from './pot'

describe('fromApiPot', () => {
  it('keeps the fields of the contract', () => {
    const json = { id: 'pot-01', name: 'Vacances', balance: 15000, target: 100000, color: 'blue' }

    expect(fromApiPot(json)).toEqual(json)
  })

  it('keeps a pot without target as null', () => {
    expect(fromApiPot({ id: 'pot-02', name: 'Fons', balance: 0, target: null, color: 'teal' }).target).toBeNull()
  })

  it('falls back to the default colour when an unknown one arrives', () => {
    const pot = fromApiPot({ id: 'pot-03', name: 'Regal', balance: 5000, target: 8000, color: 'red' })

    expect(pot.color).toBe(DEFAULT_POT_COLOR)
  })

  it('keeps the goal progress fields of US-20 when the API sends them', () => {
    const pot = fromApiPot({
      id: 'pot-04',
      name: 'Vacances',
      balance: 42000,
      target: 100000,
      color: 'blue',
      percentage: 42,
      goalStatus: 'achieved',
    })

    expect(pot.percentage).toBe(42)
    expect(pot.goalStatus).toBe('achieved')
  })

  it('leaves the goal progress fields absent when the API does not send them', () => {
    const pot = fromApiPot({ id: 'pot-05', name: 'Fons', balance: 0, target: null, color: 'teal' })

    expect(pot.percentage).toBeUndefined()
    expect(pot.goalStatus).toBeUndefined()
  })

  it('falls back to null when an unknown goalStatus arrives', () => {
    // What a bad server would send: the cast is the test input, not a way around the check.
    const answer = {
      id: 'pot-06',
      name: 'Fons',
      balance: 0,
      target: 8000,
      color: 'teal',
      percentage: 0,
      goalStatus: 'done',
    } as unknown as PotJson

    expect(fromApiPot(answer).goalStatus).toBeNull()
  })

  it('keeps null and the two valid goalStatus values of the contract', () => {
    const potWith = (goalStatus: PotJson['goalStatus']): PotJson => ({
      id: 'pot-07',
      name: 'Fons',
      balance: 0,
      target: 8000,
      color: 'teal',
      percentage: 0,
      goalStatus,
    })

    expect(fromApiPot(potWith(null)).goalStatus).toBeNull()
    expect(fromApiPot(potWith('in_progress')).goalStatus).toBe('in_progress')
    expect(fromApiPot(potWith('achieved')).goalStatus).toBe('achieved')
  })
})

describe('fromApiPots', () => {
  it('turns a missing list into an empty one', () => {
    expect(fromApiPots(undefined)).toEqual([])
  })
})

describe('potAmountError', () => {
  it.each([
    ['', null],
    ['  ', null],
    ['30', null],
    ['150,00', null],
    ['0', messageForCode('INVALID_AMOUNT')],
    ['-5', messageForCode('INVALID_AMOUNT')],
    ['abc', AMOUNT_FORMAT_MESSAGE],
    ['150,01', messageForCode('INSUFFICIENT_POT_BALANCE')],
  ])('reads %j with a limit of 150,00 € as %j', (typed, expected) => {
    expect(potAmountError(typed, 15000, 'INSUFFICIENT_POT_BALANCE')).toBe(expected)
  })

  it('does not check the limit while it is unknown', () => {
    expect(potAmountError('999999', null, 'INSUFFICIENT_BALANCE')).toBeNull()
  })
})

/** An auto contribution as the API answers it (docs/api.md §19.1), overridable per test. */
const autoContributionJson = (patch: Partial<AutoContribution> = {}): AutoContributionJson => ({
  potId: 'pot-01',
  amount: 2500,
  frequency: 'monthly',
  day: 1,
  status: 'active',
  pausedReason: null,
  nextDate: '2026-12-01T00:00:00+01:00',
  ...patch,
})

/** The same object once mapped, for the tests of the card line. */
const autoContribution = (patch: Partial<AutoContribution> = {}): AutoContribution =>
  fromApiAutoContribution(autoContributionJson(patch))

describe('fromApiAutoContribution', () => {
  it('keeps the fields of the contract', () => {
    const json = autoContributionJson()

    expect(fromApiAutoContribution(json)).toEqual(json)
  })

  it('keeps a weekly schedule with the day of the week', () => {
    const ac = fromApiAutoContribution(autoContributionJson({ frequency: 'weekly', day: 3 }))

    expect(ac.frequency).toBe('weekly')
    expect(ac.day).toBe(3)
  })

  it('keeps a paused contribution and the reason it was paused', () => {
    const ac = fromApiAutoContribution(
      autoContributionJson({ status: 'paused', pausedReason: 'goal_achieved', nextDate: null }),
    )

    expect(ac.status).toBe('paused')
    expect(ac.pausedReason).toBe('goal_achieved')
    expect(ac.nextDate).toBeNull()
  })

  it('falls back to active, monthly and no reason when the server sends unknown values', () => {
    // What a bad server would send: the cast is the test input, not a way around the checks.
    const answer = {
      potId: 'pot-08',
      amount: 2500,
      frequency: 'daily',
      day: 1,
      status: 'cancelled',
      pausedReason: 'holiday',
      nextDate: null,
    } as unknown as AutoContributionJson

    const ac = fromApiAutoContribution(answer)

    expect(ac.frequency).toBe('monthly')
    expect(ac.status).toBe('active')
    expect(ac.pausedReason).toBeNull()
  })
})

describe('autoContributionSubtitle', () => {
  it('announces the next run of an active monthly contribution (US-21 AC3)', () => {
    expect(autoContributionSubtitle(autoContribution())).toBe('El dia 1 · propera: 1 de des.')
  })

  it('names the weekday in plural of an active weekly contribution (P-Q1)', () => {
    const ac = autoContribution({ frequency: 'weekly', day: 3, nextDate: '2026-12-03T00:00:00+01:00' })

    expect(autoContributionSubtitle(ac)).toBe('Els dimecres · propera: 3 de des.')
  })

  it('reads a Monday plan in plural with its next date (P-Q1)', () => {
    const ac = autoContribution({ frequency: 'weekly', day: 1, nextDate: '2026-12-07T00:00:00+01:00' })

    expect(autoContributionSubtitle(ac)).toBe('Els dilluns · propera: 7 de des.')
  })

  it('prints the number of a weekly day outside the weekdays instead of «undefined»', () => {
    const ac = autoContribution({ frequency: 'weekly', day: 8, nextDate: '2026-12-08T00:00:00+01:00' })

    expect(autoContributionSubtitle(ac)).toBe('El dia 8 · propera: 8 de des.')
  })

  it('shows only the day line, without «propera», while the person has paused the plan (US-41, AC-2)', () => {
    const ac = autoContribution({ status: 'paused', pausedReason: 'user', nextDate: null })

    const subtitle = autoContributionSubtitle(ac)

    expect(subtitle).toBe('El dia 1')
    expect(subtitle).not.toContain('propera')
  })

  it('says the goal was reached when the goal paused it (US-21 AC8 / AUP-08)', () => {
    const ac = autoContribution({ status: 'paused', pausedReason: 'goal_achieved', nextDate: null })

    expect(autoContributionSubtitle(ac)).toBe('Objectiu assolit')
  })
})

describe('autoContributionFrequencyLabel', () => {
  it('names each cadence of the contract once, for the card and the form (Q8)', () => {
    expect(autoContributionFrequencyLabel('weekly')).toBe('Cada setmana')
    expect(autoContributionFrequencyLabel('monthly')).toBe('Cada mes')
  })
})

describe('autoContributionBadge', () => {
  it('labels an active plan «Activa» (US-41 AC-1)', () => {
    expect(autoContributionBadge(autoContribution())).toEqual({ label: 'Activa', state: 'active' })
  })

  it('labels a plan the person paused «Pausada» (US-41, AC-2)', () => {
    const ac = autoContribution({ status: 'paused', pausedReason: 'user', nextDate: null })

    expect(autoContributionBadge(ac)).toEqual({ label: 'Pausada', state: 'paused' })
  })

  it('labels a plan the goal paused «Pausada» too: both pause reasons read the same (US-41, AC-3; §19.1)', () => {
    const ac = autoContribution({ status: 'paused', pausedReason: 'goal_achieved', nextDate: null })

    expect(autoContributionBadge(ac)).toEqual({ label: 'Pausada', state: 'paused' })
  })

  it('gives no badge when there is no scheduled plan (US-41)', () => {
    expect(autoContributionBadge(null)).toBeNull()
  })
})

describe('autoContributionDeleteMessage', () => {
  it('warns the plan stops and the contributions already made stay (US-41, AC-5)', () => {
    const ac = autoContribution({ amount: 4000 })

    const message = autoContributionDeleteMessage(ac, 'Vacances')

    expect(message).toBe(`Ja no es faran més aportacions de ${formatCents(4000)} a Vacances. Les que ja s'han fet es queden.`)
    expect(message).toContain('40,00')
  })
})
