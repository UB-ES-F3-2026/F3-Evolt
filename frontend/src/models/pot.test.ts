import { describe, expect, it } from 'vitest'
import { AMOUNT_FORMAT_MESSAGE, messageForCode } from './errorMessages'
import {
  DEFAULT_POT_COLOR,
  autoContributionSubtitle,
  fromApiAutoContribution,
  fromApiLeave,
  fromApiPot,
  fromApiPotInvitation,
  fromApiPotInvitations,
  fromApiPots,
  fromApiPotsPage,
  potAmountError,
  type AutoContribution,
  type AutoContributionJson,
  type PotJson,
} from './pot'

describe('fromApiPot', () => {
  it('keeps the fields of the contract', () => {
    const json = { id: 'pot-01', name: 'Vacances', balance: 15000, target: 100000, color: 'blue' }

    expect(fromApiPot(json)).toEqual({
      ...json,
      // US-32: a pot without the new fields is a normal one (docs/api.md §23.1).
      shared: false,
      isCreator: true,
      myContribution: null,
      members: null,
    })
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

describe('fromApiPot with the shared-pot fields (US-32, docs/api.md §23.1)', () => {
  const sharedJson: PotJson = {
    id: 'pot-04',
    name: 'Viatge a Lisboa',
    balance: 45000,
    target: 120000,
    color: 'teal',
    percentage: 38,
    goalStatus: 'in_progress',
    shared: true,
    isCreator: true,
    myContribution: 20000,
    members: [
      {
        user: { id: 'usr-01', name: 'Usuari demo', username: 'demo' },
        status: 'member',
        contributed: 20000,
        isCreator: true,
        isMe: true,
      },
      {
        user: { id: 'usr-05', name: 'Izan', username: 'izanfarreny47' },
        status: 'member',
        contributed: 15000,
        isCreator: false,
        isMe: false,
      },
      {
        user: { id: 'usr-08', name: 'Martí', username: 'sudo-itramplay' },
        status: 'pending',
        contributed: 0,
        isCreator: false,
        isMe: false,
      },
    ],
  }

  it('maps a shared pot with its members, in the order the API sends them', () => {
    const pot = fromApiPot(sharedJson)

    expect([pot.shared, pot.isCreator, pot.myContribution]).toEqual([true, true, 20000])
    expect(pot.members?.map((member) => member.user.id)).toEqual(['usr-01', 'usr-05', 'usr-08'])
    expect(pot.members?.map((member) => member.status)).toEqual(['member', 'member', 'pending'])
    expect(pot.members?.map((member) => member.isMe)).toEqual([true, false, false])
    expect(pot.members?.[0].isCreator).toBe(true)
    expect(pot.members?.[2].contributed).toBe(0)
  })

  it('fills the four fields of a normal pot when the API does not send them', () => {
    const pot = fromApiPot({ id: 'pot-01', name: 'Vacances', balance: 15000, target: 100000, color: 'blue' })

    expect(pot.shared).toBe(false)
    expect(pot.isCreator).toBe(true)
    expect(pot.myContribution).toBeNull()
    expect(pot.members).toBeNull()
  })

  it('keeps an explicit null member list as null, and an empty one as empty', () => {
    const base = { id: 'pot-05', name: 'Fons', balance: 0, target: null, color: 'teal' }

    expect(fromApiPot({ ...base, members: null }).members).toBeNull()
    expect(fromApiPot({ ...base, members: [] }).members).toEqual([])
  })
})

describe('fromApiPotInvitation (docs/api.md §23.4)', () => {
  it('maps the invitation, with the colour checked and the target kept', () => {
    const invitation = fromApiPotInvitation({
      potId: 'pot-04',
      name: 'Viatge a Lisboa',
      target: 120000,
      color: 'teal',
      from: { id: 'usr-04', name: 'Huabin', username: '123huabin123' },
      date: '2026-11-30T10:00:00+01:00',
    })

    expect(invitation).toEqual({
      potId: 'pot-04',
      name: 'Viatge a Lisboa',
      target: 120000,
      color: 'teal',
      from: { id: 'usr-04', name: 'Huabin', username: '123huabin123' },
      date: '2026-11-30T10:00:00+01:00',
    })
  })

  it('falls back to the default colour and to no target', () => {
    const invitation = fromApiPotInvitation({
      potId: 'pot-05',
      name: 'Fons',
      target: null,
      color: 'red',
      from: { id: 'usr-04', name: null, username: '123huabin123' },
      date: '2026-11-30T10:00:00+01:00',
    })

    expect(invitation.color).toBe(DEFAULT_POT_COLOR)
    expect(invitation.target).toBeNull()
    expect(invitation.from.name).toBeNull()
  })

  it('turns a missing invitation list into an empty one', () => {
    expect(fromApiPotInvitations(undefined)).toEqual([])
  })
})

describe('fromApiPotsPage (docs/api.md §9.2, §23.4)', () => {
  it('maps both lists', () => {
    const page = fromApiPotsPage({ items: [], invitations: [] })

    expect(page).toEqual({ items: [], invitations: [] })
  })

  it('reads answers from before US-32 as pots without invitations', () => {
    const page = fromApiPotsPage({
      items: [{ id: 'pot-01', name: 'Vacances', balance: 15000, target: 100000, color: 'blue' }],
    })

    expect(page.items.map((pot) => pot.id)).toEqual(['pot-01'])
    expect(page.invitations).toEqual([])
  })
})

describe('fromApiLeave (docs/api.md §23.7)', () => {
  it('maps the new balance and the money going back', () => {
    const leave = fromApiLeave({
      balance: 15000,
      movement: {
        id: 'mov-36',
        amount: 15000,
        concept: 'Retirada de Viatge a Lisboa',
        date: '2026-11-03T10:00:00+01:00',
        type: 'income',
        icon: 'savings',
        counterparty: null,
        status: 'completed',
        reference: 'EVT-000036',
        category: null,
      },
      xp: { changes: [], total: 10, level: 1, levelUp: false },
    })

    expect(leave.balance).toBe(15000)
    expect(leave.xp.total).toBe(10)
    expect(leave.movement).toMatchObject({
      amount: 15000,
      concept: 'Retirada de Viatge a Lisboa',
      type: 'income',
      icon: 'savings',
    })
  })

  it('keeps a missing movement as null: nothing to give back', () => {
    const xp = { changes: [], total: 0, level: 1, levelUp: false }

    expect(fromApiLeave({ balance: 379521, movement: null, xp })).toEqual({ balance: 379521, movement: null, xp })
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

  it('adds how much can be withdrawn when the answer brings the amount (US-32, criterion 6)', () => {
    expect(
      potAmountError('250,00', 20000, 'WITHDRAWAL_OVER_CONTRIBUTION', { contributed: 20000 }),
    ).toBe('Només pots retirar el que has aportat (200,00\u00a0€).')
  })

  it('keeps the short text when the amount is unknown, and the 3-argument calls unchanged', () => {
    expect(potAmountError('250,00', 20000, 'WITHDRAWAL_OVER_CONTRIBUTION')).toBe(
      messageForCode('WITHDRAWAL_OVER_CONTRIBUTION'),
    )
    expect(potAmountError('150,01', 15000, 'INSUFFICIENT_POT_BALANCE')).toBe(
      messageForCode('INSUFFICIENT_POT_BALANCE'),
    )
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

  it('says nothing while the plan is paused by the person (that state is US-41 T41.2)', () => {
    const ac = autoContribution({ status: 'paused', pausedReason: 'user', nextDate: null })

    expect(autoContributionSubtitle(ac)).toBe('')
  })

  it('says the goal was reached when the goal paused it (US-21 AC8 / AUP-08)', () => {
    const ac = autoContribution({ status: 'paused', pausedReason: 'goal_achieved', nextDate: null })

    expect(autoContributionSubtitle(ac)).toBe('Objectiu assolit')
  })
})
