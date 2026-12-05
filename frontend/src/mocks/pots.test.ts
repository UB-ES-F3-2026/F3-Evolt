// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mockHome, mockMovements } from './index'
import { setMockCurrentUser } from './mockUser'
import {
  mockAcceptInvitation,
  mockContribute,
  mockCreatePot,
  mockLeavePot,
  mockPotMovements,
  mockPots,
  mockRejectInvitation,
  mockTotalSaved,
  mockWithdraw,
} from './pots'

// The mock keeps its state for the whole file, like `npm run dev` keeps it until a reload.
// The tests that create pots are therefore written in order. The US-32 block at the end
// resets the seed itself (`resetToDemoSeed`), because it needs the pending invitation
// and a known main-account balance.

describe('pots mock', () => {
  it('starts with the three pots of the seed (docs/api.md §9.8), in creation order', () => {
    expect(mockPots().items).toEqual([
      // US-20 (issue #150): the backend adds the goal progress to every pot.
      // US-32 (issue #335, §23.1): a normal pot carries the four default values.
      { id: 'pot-01', name: 'Vacances', balance: 15000, target: 100000, color: 'blue', percentage: 15, goalStatus: 'in_progress', shared: false, isCreator: true, myContribution: null, members: null },
      { id: 'pot-02', name: 'Emergències', balance: 10000, target: null, color: 'orange', percentage: null, goalStatus: null, shared: false, isCreator: true, myContribution: null, members: null },
      { id: 'pot-03', name: "Regal d'aniversari", balance: 5000, target: 8000, color: 'pink', percentage: 63, goalStatus: 'in_progress', shared: false, isCreator: true, myContribution: null, members: null },
    ])
  })

  it('computes the goal progress of every pot, rounded half-up, and null without a goal (US-20, issue #150)', () => {
    const [vacances, emergencies, regal] = mockPots().items

    expect(vacances).toMatchObject({ percentage: 15, goalStatus: 'in_progress' })
    // 5000 of 8000 is 62.5%, which rounds half-up to 63.
    expect(regal).toMatchObject({ percentage: 63, goalStatus: 'in_progress' })
    expect(emergencies).toMatchObject({ percentage: null, goalStatus: null })
  })

  it('gives the home the sum of the pots as total saved', () => {
    expect(mockTotalSaved()).toBe(30000)
    expect(mockHome().totalSaved).toBe(30000)
  })

  it('returns copies, so a caller cannot change the stored pots', () => {
    mockPots().items[0].balance = 0

    expect(mockPots().items[0].balance).toBe(15000)
  })
})

describe('mockCreatePot (docs/api.md §9.3)', () => {
  it.each([
    [{ name: 123 }, 'VALIDATION_ERROR'],
    [{ name: 'Viatge', target: '300' }, 'VALIDATION_ERROR'],
    [{ name: 'Viatge', target: 300.5 }, 'VALIDATION_ERROR'],
    [{ name: 'Viatge', color: 'red' }, 'VALIDATION_ERROR'],
    [{ name: '' }, 'INVALID_POT_NAME'],
    [{ name: '   ' }, 'INVALID_POT_NAME'],
    [{ name: 'Viatge', target: 0 }, 'INVALID_TARGET'],
    [{ name: 'Viatge', target: -500 }, 'INVALID_TARGET'],
    // The name is checked before the target (P26).
    [{ name: '', target: 0 }, 'INVALID_POT_NAME'],
  ])('rejects %j with %s and creates nothing', (body, code) => {
    expect(() => mockCreatePot(body)).toThrow(expect.objectContaining({ code }) as Error)
    expect(mockPots().items).toHaveLength(3)
  })

  it('creates the pot with balance 0, the trimmed name and the default colour, using the next id', () => {
    const { pot, xp } = mockCreatePot({ name: '  Viatge  ', target: 30000 })

    // The demo user already has pots, so there is no «Primera guardiola» XP (§20.4).
    expect(xp).toEqual({ changes: [], total: 120 })
    // The errors above did not use any id (P-15). The seed spends pot-01 to pot-04:
    // three pots of §9.8 and the invitation of US-32.
    expect(pot).toEqual({
      id: 'pot-05',
      name: 'Viatge',
      balance: 0,
      target: 30000,
      color: 'purple',
      percentage: 0,
      goalStatus: 'in_progress',
      shared: false,
      isCreator: true,
      myContribution: null,
      members: null,
    })
    expect(mockPots().items.at(-1)).toEqual(pot)
  })

  it('creates a pot without target, with the chosen colour', () => {
    const { pot } = mockCreatePot({ name: 'Fons', color: 'teal' })

    expect(pot).toMatchObject({ id: 'pot-06', target: null, color: 'teal', percentage: null, goalStatus: null })
  })

  it('does not change the total saved: a new pot is empty', () => {
    expect(mockHome().totalSaved).toBe(30000)
  })
})

describe('mockPotMovements (docs/api.md §9.5)', () => {
  it('starts each seed pot with one «Saldo inicial» entry for its balance', () => {
    expect(mockPotMovements('pot-02').items).toEqual([
      expect.objectContaining({ id: 'pmov-02', amount: 10000, concept: 'Saldo inicial', type: 'income' }),
    ])
  })

  it('answers POT_NOT_FOUND for a pot that does not exist', () => {
    expect(() => mockPotMovements('pot-99')).toThrow(expect.objectContaining({ code: 'POT_NOT_FOUND' }) as Error)
  })
})

describe('mockContribute (docs/api.md §9.4)', () => {
  it.each([
    ['pot-01', { amount: '30' }, 'VALIDATION_ERROR'],
    ['pot-01', { amount: 30.5 }, 'VALIDATION_ERROR'],
    ['pot-01', {}, 'VALIDATION_ERROR'],
    ['pot-99', { amount: 3000 }, 'POT_NOT_FOUND'],
    // The pot is checked before the amount (P28).
    ['pot-99', { amount: 0 }, 'POT_NOT_FOUND'],
    ['pot-01', { amount: 0 }, 'INVALID_AMOUNT'],
    ['pot-01', { amount: -100 }, 'INVALID_AMOUNT'],
    ['pot-01', { amount: 379522 }, 'INSUFFICIENT_BALANCE'],
  ])('rejects %s with %j as %s and changes nothing (A-07…A-13)', (potId, body, code) => {
    const before = { home: mockHome(), pots: mockPots(), history: mockPotMovements('pot-01') }

    expect(() => mockContribute(potId, body)).toThrow(expect.objectContaining({ code }) as Error)

    expect(mockHome()).toEqual(before.home)
    expect(mockPots()).toEqual(before.pots)
    expect(mockPotMovements('pot-01')).toEqual(before.history)
  })

  it('moves the money from the account to the pot, with the movement «Aportació a Vacances» (A-01)', () => {
    const result = mockContribute('pot-01', { amount: 3000 })

    expect(result.balance).toBe(376521)
    // US-20 (issue #150): the contribution answer carries the pot's fresh progress.
    expect(result.pot).toMatchObject({
      id: 'pot-01',
      name: 'Vacances',
      balance: 18000,
      percentage: 18,
      goalStatus: 'in_progress',
    })
    expect(result.movement).toMatchObject({
      amount: 3000,
      concept: 'Aportació a Vacances',
      type: 'expense',
      icon: 'savings',
    })
    // XPP-02: the demo user's 120 XP plus the contribution (docs/api.md §20.3).
    expect(result.xp.total).toBe(130)
    expect(result.xp.changes).toEqual([
      expect.objectContaining({ id: 'xp-09', amount: 10, type: 'gain', reason: 'contribution', concept: 'Aportació a Vacances' }),
    ])
  })

  it('keeps balance + total saved the same, and shows the movement first in home and in the list (A-02, A-03)', () => {
    const home = mockHome()

    expect(home.balance).toBe(376521)
    expect(home.totalSaved).toBe(33000)
    expect(home.balance + home.totalSaved).toBe(379521 + 30000)
    expect(home.lastMovements[0].concept).toBe('Aportació a Vacances')
    expect(mockMovements(0, 1).items[0].concept).toBe('Aportació a Vacances')
  })

  it('adds «Aportació» to the top of the pot history; the history adds up to the pot balance (A-04)', () => {
    const items = mockPotMovements('pot-01').items

    expect(items.map((entry) => [entry.concept, entry.amount, entry.type])).toEqual([
      ['Aportació', 3000, 'income'],
      ['Saldo inicial', 15000, 'income'],
    ])
    expect(items.reduce((sum, entry) => sum + entry.amount, 0)).toBe(18000)
  })

  it('answers achieved with 100% once the contribution reaches the target (US-20, issue #150)', () => {
    const result = mockContribute('pot-03', { amount: 3000 })

    expect(result.pot).toMatchObject({ id: 'pot-03', balance: 8000, percentage: 100, goalStatus: 'achieved' })
    // XPP-03: the contribution first, then the goal (docs/api.md §20.3, example 1).
    expect(result.xp.changes.map((change) => [change.reason, change.amount])).toEqual([
      ['contribution', 10],
      ['goal_achieved', 100],
    ])
    expect(result.xp.total).toBe(240)
  })

  it('caps below the target at 99 %: 7999 of 8000 is 99 and in_progress (docs/api.md §11.1, US-20)', () => {
    const { pot } = mockCreatePot({ name: 'Just sota', target: 8000 })
    const result = mockContribute(pot.id, { amount: 7999 })

    // 7999 of 8000 is 99.98 %, but a bar that says 100 % would also say the goal is reached.
    expect(result.pot).toMatchObject({ balance: 7999, percentage: 99, goalStatus: 'in_progress' })
    // The third contribution of the day still gives XP, but the goal is not reached.
    expect(result.xp.changes.map((change) => change.reason)).toEqual(['contribution'])
  })

  it('keeps the real value above the target: 125 and achieved (docs/api.md §11.1, US-20)', () => {
    const { pot } = mockCreatePot({ name: 'De sobres', target: 8000 })
    const result = mockContribute(pot.id, { amount: 10000 })

    expect(result.pot).toMatchObject({ balance: 10000, percentage: 125, goalStatus: 'achieved' })
    // XPP-04: the fourth contribution of the day gives no +10, but the goal XP is independent of the cap.
    expect(result.xp.changes.map((change) => change.reason)).toEqual(['goal_achieved'])
  })

  it('allows moving exactly the whole main balance (A-06)', () => {
    const result = mockContribute('pot-02', { amount: mockHome().balance })

    expect(result.balance).toBe(0)
    // XPP-04: a fourth contribution is made, with empty changes.
    expect(result.xp.changes).toEqual([])
  })
})

// After the contributions above: Vacances (pot-01) holds 18000 and the main account 0.
describe('mockWithdraw (docs/api.md §11.2)', () => {
  it.each([
    ['pot-01', { amount: '30' }, 'VALIDATION_ERROR'],
    ['pot-01', { amount: 30.5 }, 'VALIDATION_ERROR'],
    ['pot-01', {}, 'VALIDATION_ERROR'],
    ['pot-99', { amount: 3000 }, 'POT_NOT_FOUND'],
    // The pot is checked before the amount.
    ['pot-99', { amount: 0 }, 'POT_NOT_FOUND'],
    ['pot-01', { amount: 0 }, 'INVALID_AMOUNT'],
    ['pot-01', { amount: -100 }, 'INVALID_AMOUNT'],
    ['pot-01', { amount: 18001 }, 'INSUFFICIENT_POT_BALANCE'],
  ])('RE-07, RE-09, RE-10, RE-11, RE-13: rejects %s with %j as %s and changes nothing', (potId, body, code) => {
    const before = { home: mockHome(), pots: mockPots(), history: mockPotMovements('pot-01') }

    expect(() => mockWithdraw(potId, body)).toThrow(expect.objectContaining({ code }) as Error)

    expect(mockHome()).toEqual(before.home)
    expect(mockPots()).toEqual(before.pots)
    expect(mockPotMovements('pot-01')).toEqual(before.history)
  })

  it('RE-01, RE-02, RE-03: moves the money from the pot to the account, with the movement «Retirada de Vacances»', () => {
    const before = mockHome()

    const result = mockWithdraw('pot-01', { amount: 3000 })

    expect(result.balance).toBe(before.balance + 3000)
    expect(result.pot).toMatchObject({ id: 'pot-01', name: 'Vacances', balance: 15000 })
    expect(result.movement).toMatchObject({
      amount: 3000,
      concept: 'Retirada de Vacances',
      type: 'income',
      icon: 'savings',
    })
    const after = mockHome()
    expect(after.balance + after.totalSaved).toBe(before.balance + before.totalSaved)
    expect(after.lastMovements[0].concept).toBe('Retirada de Vacances')
    // XPP-05: takes back the +10 of the contribution to Vacances (350 XP before).
    expect(result.xp.total).toBe(340)
    expect(result.xp.changes).toEqual([
      expect.objectContaining({ amount: 10, type: 'loss', reason: 'withdrawal', concept: 'Retirada de Vacances' }),
    ])
  })


  it('RE-04: adds «Retirada» as expense to the top of the pot history', () => {
    const items = mockPotMovements('pot-01').items

    expect(items[0]).toMatchObject({ concept: 'Retirada', amount: 3000, type: 'expense' })
  })

  it('RE-06, RE-08: allows taking exactly the whole pot balance, leaving it at 0', () => {
    // 8000: the 5000 of the seed plus the 3000 that reached the target in mockContribute (US-20).
    const result = mockWithdraw('pot-03', { amount: 8000 })

    expect(result.pot.balance).toBe(0)
    // The +10 of its contribution (the +100 of the goal is never taken back).
    expect(result.xp.changes).toEqual([expect.objectContaining({ amount: 10, concept: "Retirada de Regal d'aniversari" })])
    expect(() => mockWithdraw('pot-03', { amount: 1 })).toThrow(
      expect.objectContaining({ code: 'INSUFFICIENT_POT_BALANCE' }) as Error,
    )
  })

  it('XPP-05: a second withdrawal from Vacances takes back nothing, the contribution was already taken back', () => {
    const result = mockWithdraw('pot-01', { amount: 1 })

    // 350 − 10 (Vacances) − 10 (Regal d'aniversari) = 330.
    expect(result.xp).toEqual({ changes: [], total: 330 })
  })
})

/**
 * Back to the demo seed, as a reload would: the three pots, the pending invitation of
 * «Viatge a Lisboa» and the main account with its 379521. Switching to an account
 * without data and back is what re-runs `startPots` (each account sees its own, §8.13).
 */
function resetToDemoSeed(): void {
  setMockCurrentUser('buit@evolt.test')
  setMockCurrentUser(null)
}

/** Accepts the seed invitation of «Viatge a Lisboa» (pot-04) as the demo user. */
function acceptSeedInvitation(): void {
  mockAcceptInvitation('pot-04')
}

/** The untrusted body `mockCreatePot` receives, as the service forwards it (§23.3). */
type CreatePotMockBody = Parameters<typeof mockCreatePot>[0]

/** Every §23.3 body check, in the order the contract stops at the first error. */
const invalidCreates: [CreatePotMockBody, string][] = [
  [{ name: 'Viatge', shared: 'true', inviteeIds: ['usr-05'] }, 'VALIDATION_ERROR'],
  [{ name: 'Viatge', shared: true, inviteeIds: 'usr-05' }, 'VALIDATION_ERROR'],
  [{ name: 'Viatge', shared: true, inviteeIds: [5] }, 'VALIDATION_ERROR'],
  // Invitations without `shared` are a bad body (§23.3): they only make sense in a shared pot.
  [{ name: 'Viatge', inviteeIds: ['usr-05'] }, 'VALIDATION_ERROR'],
  [{ name: 'Viatge', shared: false, inviteeIds: ['usr-05'] }, 'VALIDATION_ERROR'],
  // The name is checked before the target, and both before the invitees (P26, §23.3).
  [{ name: '', shared: true, inviteeIds: ['usr-05'] }, 'INVALID_POT_NAME'],
  [{ name: 'Viatge', target: 0, shared: true, inviteeIds: [] }, 'INVALID_TARGET'],
  [{ name: 'Viatge', target: 0, shared: true, inviteeIds: ['usr-05'] }, 'INVALID_TARGET'],
  // More than 4 invitees is TOO_MANY_MEMBERS, before looking at who they are.
  [
    { name: 'Viatge', shared: true, inviteeIds: ['usr-05', 'usr-05', 'usr-05', 'usr-05', 'usr-05'] },
    'TOO_MANY_MEMBERS',
  ],
  [{ name: 'Viatge', shared: true, inviteeIds: [] }, 'INVALID_INVITEES'],
  [{ name: 'Viatge', shared: true, inviteeIds: ['usr-05', 'usr-05'] }, 'INVALID_INVITEES'],
  [{ name: 'Viatge', shared: true, inviteeIds: ['usr-01'] }, 'INVALID_INVITEES'],
  [{ name: 'Viatge', shared: true, inviteeIds: ['usr-05', 'usr-99'] }, 'INVALID_INVITEES'],
]

describe('shared pots (US-32, docs/api.md §23)', () => {
  it('§23.1: a normal pot carries the four values of a pot that is not shared', () => {
    resetToDemoSeed()
    const [vacances] = mockPots().items

    expect(vacances).toMatchObject({ shared: false, isCreator: true, myContribution: null, members: null })
    // Nothing changes for them: the same three pots and the same savings as before US-32.
    expect(mockPots().items.map((pot) => pot.id)).toEqual(['pot-01', 'pot-02', 'pot-03'])
    expect(mockTotalSaved()).toBe(30000)
  })

  it('§23.4: the seed leaves one invitation for the demo user, and none of its pots', () => {
    resetToDemoSeed()
    const { items, invitations } = mockPots()

    // The invited pot is not in `items`: being invited is not being a member.
    expect(items.map((pot) => pot.id)).not.toContain('pot-04')
    expect(invitations ?? []).toHaveLength(1)
    const invitation = (invitations ?? [])[0]
    expect(invitation).toMatchObject({
      potId: 'pot-04',
      name: 'Viatge a Lisboa',
      target: 120000,
      color: 'teal',
      from: { id: 'usr-04', name: 'Huabin', username: '123huabin123' },
    })
    expect(typeof invitation.date).toBe('string')
  })

  it('§23.4: an account without pots nor invitations gets two empty lists', () => {
    setMockCurrentUser('buit@evolt.test')

    expect(mockPots()).toEqual({ items: [], invitations: [] })
    expect(mockTotalSaved()).toBe(0)

    resetToDemoSeed()
  })

  it.each(invalidCreates)('§23.3: rejects %j as %s and creates nothing', (body, code) => {
    resetToDemoSeed()

    expect(() => mockCreatePot(body)).toThrow(expect.objectContaining({ code }) as Error)
    expect(mockPots().items).toHaveLength(3)
  })

  it('§23.3: creates the shared pot with the creator as the only member and the invitees pending', () => {
    resetToDemoSeed()

    const { pot } = mockCreatePot({
      name: 'Viatge a Lisboa',
      target: 120000,
      color: 'teal',
      shared: true,
      inviteeIds: ['usr-05', 'usr-03', 'usr-08'],
    })

    expect(pot).toMatchObject({
      id: 'pot-05',
      name: 'Viatge a Lisboa',
      balance: 0,
      target: 120000,
      color: 'teal',
      shared: true,
      isCreator: true,
      myContribution: 0,
    })
    // The creator first, then the invitees in the order they were chosen (§23.2).
    expect(pot.members).toEqual([
      {
        user: { id: 'usr-01', name: 'Usuari demo', username: 'demo' },
        status: 'member',
        contributed: 0,
        isCreator: true,
        isMe: true,
      },
      {
        user: { id: 'usr-05', name: 'Izan', username: 'izanfarreny47' },
        status: 'pending',
        contributed: 0,
        isCreator: false,
        isMe: false,
      },
      {
        user: { id: 'usr-03', name: 'Alicia', username: 'aliciaa415' },
        status: 'pending',
        contributed: 0,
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
    ])
    // Four members counting the creator, under the 5 of §23.3, and already in the list.
    expect(mockPots().items.at(-1)?.id).toBe('pot-05')
  })

  it('§23.5: accepting the invitation turns the person into a member, once', () => {
    resetToDemoSeed()

    const { pot } = mockAcceptInvitation('pot-04')

    expect(pot).toMatchObject({ id: 'pot-04', shared: true, isCreator: false, myContribution: 0 })
    expect(pot.members).toEqual([
      // Huabin created it, so his row goes first; the new member goes after him.
      {
        user: { id: 'usr-04', name: 'Huabin', username: '123huabin123' },
        status: 'member',
        contributed: 0,
        isCreator: true,
        isMe: false,
      },
      {
        user: { id: 'usr-01', name: 'Usuari demo', username: 'demo' },
        status: 'member',
        contributed: 0,
        isCreator: false,
        isMe: true,
      },
    ])
    // It is now in the list, and no invitation is left.
    expect(mockPots().items.map((item) => item.id)).toContain('pot-04')
    expect(mockPots().invitations).toEqual([])
    // A second answer on the same invitation finds nothing (§23.5).
    expect(() => mockAcceptInvitation('pot-04')).toThrow(
      expect.objectContaining({ code: 'INVITATION_NOT_FOUND' }) as Error,
    )
  })

  it('§23.5: rejecting removes the invitation and the pot from the list, once', () => {
    resetToDemoSeed()

    expect(mockRejectInvitation('pot-04')).toEqual({ status: 'ok' })

    expect(mockPots().invitations).toEqual([])
    expect(mockPots().items.map((item) => item.id)).not.toContain('pot-04')
    expect(() => mockRejectInvitation('pot-04')).toThrow(
      expect.objectContaining({ code: 'INVITATION_NOT_FOUND' }) as Error,
    )
    // Accepting after rejecting finds nothing either: there is no way back in (§23.5).
    expect(() => mockAcceptInvitation('pot-04')).toThrow(
      expect.objectContaining({ code: 'INVITATION_NOT_FOUND' }) as Error,
    )
  })

  it('§23.5: an unknown pot answers INVITATION_NOT_FOUND, not POT_NOT_FOUND', () => {
    resetToDemoSeed()

    for (const potId of ['pot-99', 'pot-01', '']) {
      expect(() => mockAcceptInvitation(potId)).toThrow(
        expect.objectContaining({ code: 'INVITATION_NOT_FOUND' }) as Error,
      )
      expect(() => mockRejectInvitation(potId)).toThrow(
        expect.objectContaining({ code: 'INVITATION_NOT_FOUND' }) as Error,
      )
    }
  })

  it('§23.6, P184: only myContribution counts as saved, and my row carries it', () => {
    resetToDemoSeed()
    acceptSeedInvitation()

    mockContribute('pot-04', { amount: 20000 })

    const pot = mockPots().items.find((item) => item.id === 'pot-04')
    expect(pot).toMatchObject({ balance: 20000, myContribution: 20000 })
    // The pot's balance is the members' money; the total saved is only mine.
    expect(mockTotalSaved()).toBe(50000)
    expect(mockHome().totalSaved).toBe(50000)
    expect(pot?.members?.map((member) => [member.user.id, member.contributed])).toEqual([
      ['usr-04', 0],
      ['usr-01', 20000],
    ])
    // The pot history keeps the entry with the pot's own sign.
    expect(mockPotMovements('pot-04').items[0]).toMatchObject({
      concept: 'Aportació',
      amount: 20000,
      type: 'income',
    })
  })

  it('§23.6, P182: lets a member take out exactly what they put in, and no more', () => {
    resetToDemoSeed()
    acceptSeedInvitation()
    const afterContributing = mockContribute('pot-04', { amount: 2000 }).balance

    expect(() => mockWithdraw('pot-04', { amount: 2001 })).toThrow(
      expect.objectContaining({
        code: 'WITHDRAWAL_OVER_CONTRIBUTION',
        details: { contributed: 2000 },
      }) as Error,
    )

    const result = mockWithdraw('pot-04', { amount: 2000 })

    expect(result.balance).toBe(afterContributing + 2000)
    expect(result.pot).toMatchObject({ id: 'pot-04', balance: 0, myContribution: 0 })
    // With nothing contributed, any amount is over the limit, and the limit is 0 (§23.6).
    expect(() => mockWithdraw('pot-04', { amount: 1 })).toThrow(
      expect.objectContaining({
        code: 'WITHDRAWAL_OVER_CONTRIBUTION',
        details: { contributed: 0 },
      }) as Error,
    )
    expect(mockTotalSaved()).toBe(30000)
  })

  it('§23.7: leaving gives back the contribution and takes the member out', () => {
    resetToDemoSeed()
    acceptSeedInvitation()
    mockContribute('pot-04', { amount: 20000 })

    const result = mockLeavePot('pot-04')

    expect(result.movement).toMatchObject({
      amount: 20000,
      concept: 'Retirada de Viatge a Lisboa',
      type: 'income',
      icon: 'savings',
    })
    // The main account is back where it started, and the pot keeps only the others' money.
    expect(result.balance).toBe(379521)
    expect(mockHome().balance).toBe(379521)
    // The pot's history says «Retirada», so its balance dropped by the same amount (§23.7).
    expect(mockPotMovements('pot-04').items[0]).toMatchObject({
      concept: 'Retirada',
      amount: 20000,
      type: 'expense',
    })
    expect(mockPots().items.map((item) => item.id)).not.toContain('pot-04')
    expect(mockTotalSaved()).toBe(30000)
    // Nobody can come back: the invitation is gone too (§23.5, §23.7).
    expect(() => mockLeavePot('pot-04')).toThrow(
      expect.objectContaining({ code: 'POT_NOT_FOUND' }) as Error,
    )
  })

  it('§23.7: leaving without having contributed moves no money', () => {
    resetToDemoSeed()
    acceptSeedInvitation()

    const result = mockLeavePot('pot-04')

    expect(result).toEqual({ balance: 379521, movement: null })
    expect(mockPots().items.map((item) => item.id)).not.toContain('pot-04')
  })

  it('§23.7: the creator cannot leave, and a pending invitee is not a member', () => {
    resetToDemoSeed()

    // Pending: the pot does not exist for this person yet.
    expect(() => mockLeavePot('pot-04')).toThrow(expect.objectContaining({ code: 'POT_NOT_FOUND' }) as Error)
    // A normal pot always belongs to its creator: the answer is not POT_NOT_FOUND.
    expect(() => mockLeavePot('pot-01')).toThrow(
      expect.objectContaining({ code: 'CREATOR_CANNOT_LEAVE' }) as Error,
    )

    acceptSeedInvitation()

    expect(() => mockLeavePot('pot-04')).not.toThrow()
  })
})
