import { beforeEach, describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import type { AutoContribution, Pot, PotMember, PotMovement } from '@/models/pot'
import type { XpChanges } from '@/models/xp'
import {
  deleteAutoContribution,
  getAutoContribution,
  getPotMovements,
  getPots,
  leavePot,
  pauseAutoContribution,
  resumeAutoContribution,
} from '@/services/pots/potsService'
import { showXpAnswer } from '@/viewmodels/useXpOutcome'
import { usePotViewModel } from './usePotViewModel'

vi.mock('@/services/pots/potsService', () => ({
  getPots: vi.fn(),
  getPotMovements: vi.fn(),
  getAutoContribution: vi.fn(),
  leavePot: vi.fn(),
  pauseAutoContribution: vi.fn(),
  resumeAutoContribution: vi.fn(),
  deleteAutoContribution: vi.fn(),
}))
// What the notices and the celebration do with an XP answer is tested in useXpOutcome.test.ts.
vi.mock('@/viewmodels/useXpOutcome', () => ({ showXpAnswer: vi.fn() }))

// The screen only names the route it goes back to; the factory reads `router` when it is used, not when it is created.
const router = { replace: vi.fn(() => Promise.resolve()) }
vi.mock('vue-router', () => ({ useRouter: () => router }))

const vacances: Pot = {
  id: 'pot-01',
  name: 'Vacances',
  balance: 18000,
  target: 100000,
  color: 'blue',
  shared: false,
  isCreator: true,
  myContribution: null,
  members: null,
}
// Contract order (docs/api.md §23.2): the creator, then the accepted members, then the invitees.
const lisboaMembers: PotMember[] = [
  {
    user: { id: 'usr-05', name: 'Izan', username: 'izanfarreny47' },
    status: 'member',
    contributed: 15000,
    isCreator: true,
    isMe: false,
  },
  {
    user: { id: 'usr-01', name: 'Usuari demo', username: 'demo' },
    status: 'member',
    contributed: 20000,
    isCreator: false,
    isMe: true,
  },
  {
    user: { id: 'usr-08', name: 'Martí', username: 'sudo-itramplay' },
    status: 'pending',
    contributed: 0,
    isCreator: false,
    isMe: false,
  },
]
// Someone else's shared pot: its creator is not the person using the session.
const lisboa: Pot = {
  id: 'pot-04',
  name: 'Viatge a Lisboa',
  balance: 45000,
  target: 120000,
  color: 'teal',
  shared: true,
  isCreator: false,
  myContribution: 20000,
  members: lisboaMembers,
}
const entries: PotMovement[] = [
  { id: 'pmov-04', amount: 3000, concept: 'Aportació', date: '2026-11-03T10:00:00+01:00', type: 'income' },
  { id: 'pmov-01', amount: 15000, concept: 'Saldo inicial', date: '2026-10-04T10:00:00+02:00', type: 'income' },
]
const monthly25: AutoContribution = {
  potId: 'pot-01',
  amount: 2500,
  frequency: 'monthly',
  day: 1,
  status: 'active',
  pausedReason: null,
  nextDate: '2026-12-01T00:00:00+01:00',
}
/** The same plan stopped by the person (US-41 AC-2): a paused plan has no next date. */
const pausedByUser: AutoContribution = {
  ...monthly25,
  status: 'paused',
  pausedReason: 'user',
  nextDate: null,
}
/** A plan the goal stopped (US-41 AC-3): it resumes exactly like one paused by the person. */
const pausedByGoal: AutoContribution = {
  ...monthly25,
  status: 'paused',
  pausedReason: 'goal_achieved',
  nextDate: null,
}

beforeEach(() => {
  vi.mocked(getPots).mockReset()
  vi.mocked(getPotMovements).mockReset()
  vi.mocked(leavePot).mockReset()
  vi.mocked(showXpAnswer).mockReset()
  router.replace.mockReset()
  vi.mocked(getAutoContribution).mockReset()
  vi.mocked(pauseAutoContribution).mockReset()
  vi.mocked(resumeAutoContribution).mockReset()
  vi.mocked(deleteAutoContribution).mockReset()
  // A pot without a plan is the seeded default, so every test starts from «Encara no n'has programat cap.».
  vi.mocked(getAutoContribution).mockResolvedValue(null)
})

/** Loads the screen with the given plan on it, so the US-41 actions start from a real state. */
async function loadedWithPlan(plan: AutoContribution) {
  vi.mocked(getPots).mockResolvedValue({ items: [vacances], invitations: [] })
  vi.mocked(getPotMovements).mockResolvedValue([])
  vi.mocked(getAutoContribution).mockResolvedValue(plan)
  const viewModel = usePotViewModel('pot-01')
  await viewModel.load()
  return viewModel
}

const noXp: XpChanges = { changes: [], total: 0, level: 1, levelUp: false }

/** A loaded pot, with the list and the history already answered. */
async function loadPot(pot: Pot) {
  vi.mocked(getPots).mockResolvedValue({ items: [pot], invitations: [] })
  vi.mocked(getPotMovements).mockResolvedValue([])
  const viewModel = usePotViewModel(pot.id)
  await viewModel.load()
  return viewModel
}

describe('usePotViewModel', () => {
  it('starts loading, with the generic title', () => {
    const viewModel = usePotViewModel('pot-01')

    expect(viewModel.isLoading.value).toBe(true)
    expect(viewModel.title.value).toBe('Guardiola')
  })

  it('shows the pot and its history, newest first, drawn as income with the pot icon', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: [vacances], invitations: [] })
    vi.mocked(getPotMovements).mockResolvedValue(entries)
    const viewModel = usePotViewModel('pot-01')

    await viewModel.load()

    expect(vi.mocked(getPotMovements)).toHaveBeenCalledWith('pot-01')
    expect(viewModel.pot.value).toEqual(vacances)
    expect(viewModel.title.value).toBe('Vacances')
    expect(viewModel.history.value.map((entry) => [entry.concept, entry.type, entry.icon])).toEqual([
      ['Aportació', 'income', 'savings'],
      ['Saldo inicial', 'income', 'savings'],
    ])
    expect(viewModel.hasHistory.value).toBe(true)
    expect(viewModel.error.value).toBeNull()
  })

  it('knows when a pot has no history yet', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: [{ ...vacances, balance: 0 }], invitations: [] })
    vi.mocked(getPotMovements).mockResolvedValue([])
    const viewModel = usePotViewModel('pot-01')

    await viewModel.load()

    expect(viewModel.hasHistory.value).toBe(false)
  })

  it('says the pot does not exist when the backend answers POT_NOT_FOUND', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: [vacances], invitations: [] })
    vi.mocked(getPotMovements).mockRejectedValue({ code: 'POT_NOT_FOUND', message: 'x' })
    const viewModel = usePotViewModel('pot-99')

    await viewModel.load()

    expect(viewModel.error.value).toBe(messageForCode('POT_NOT_FOUND'))
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('says the pot does not exist when it is not in the list', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: [], invitations: [] })
    vi.mocked(getPotMovements).mockResolvedValue([])
    const viewModel = usePotViewModel('pot-01')

    await viewModel.load()

    expect(viewModel.pot.value).toBeNull()
    expect(viewModel.error.value).toBe(messageForCode('POT_NOT_FOUND'))
  })

  it.each([
    [18000, true],
    [0, false],
  ])('REP-01, REP-11: with %i cents in the pot, «Retirar» is enabled: %s', async (balance, enabled) => {
    vi.mocked(getPots).mockResolvedValue({ items: [{ ...vacances, balance }], invitations: [] })
    vi.mocked(getPotMovements).mockResolvedValue([])
    const viewModel = usePotViewModel('pot-01')

    await viewModel.load()

    expect(viewModel.canWithdraw.value).toBe(enabled)
  })

  it('US-21 criteri 1, AUP-01: exposes the auto contribution the backend answers', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: [vacances], invitations: [] })
    vi.mocked(getPotMovements).mockResolvedValue([])
    vi.mocked(getAutoContribution).mockResolvedValue(monthly25)
    const viewModel = usePotViewModel('pot-01')

    await viewModel.load()

    expect(vi.mocked(getAutoContribution)).toHaveBeenCalledWith('pot-01')
    expect(viewModel.autoContribution.value).toEqual(monthly25)
    expect(viewModel.error.value).toBeNull()
  })

  it('US-21 criteri 1, AUP-01: keeps the auto contribution null while the pot has none', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: [vacances], invitations: [] })
    vi.mocked(getPotMovements).mockResolvedValue([])
    const viewModel = usePotViewModel('pot-01')

    await viewModel.load()

    expect(vi.mocked(getAutoContribution)).toHaveBeenCalledWith('pot-01')
    expect(viewModel.autoContribution.value).toBeNull()
    expect(viewModel.error.value).toBeNull()
  })

  it('US-21: a failing auto contribution shows the screen error like the other calls', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: [vacances], invitations: [] })
    vi.mocked(getPotMovements).mockResolvedValue([])
    // NETWORK_ERROR only comes from this rejection: POT_NOT_FOUND would also match the pot-null path.
    vi.mocked(getAutoContribution).mockRejectedValue({ code: 'NETWORK_ERROR', message: 'x' })
    const viewModel = usePotViewModel('pot-99')

    await viewModel.load()

    expect(viewModel.error.value).toBe(messageForCode('NETWORK_ERROR'))
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('US-41 AC-2: «Pausar» sends the pause for the pot and paints the answer with nothing recomputed', async () => {
    const viewModel = await loadedWithPlan(monthly25)
    vi.mocked(pauseAutoContribution).mockResolvedValue(pausedByUser)

    await viewModel.toggleAutoContribution()

    expect(vi.mocked(pauseAutoContribution)).toHaveBeenCalledWith('pot-01')
    expect(vi.mocked(resumeAutoContribution)).not.toHaveBeenCalled()
    // The whole plan is the API answer: paused, paused by the user and with no next date.
    expect(viewModel.autoContribution.value).toEqual(pausedByUser)
    expect(viewModel.actionError.value).toBeNull()
    expect(viewModel.isActionPending.value).toBe(false)
  })

  it('US-41 AC-3: «Reprendre» sends the resume and paints the answer with its backend next date', async () => {
    const viewModel = await loadedWithPlan(pausedByUser)
    const resumed: AutoContribution = { ...monthly25, nextDate: '2027-01-01T00:00:00+01:00' }
    vi.mocked(resumeAutoContribution).mockResolvedValue(resumed)

    await viewModel.toggleAutoContribution()

    expect(vi.mocked(resumeAutoContribution)).toHaveBeenCalledWith('pot-01')
    expect(vi.mocked(pauseAutoContribution)).not.toHaveBeenCalled()
    expect(viewModel.autoContribution.value).toEqual(resumed)
    expect(viewModel.autoContribution.value?.status).toBe('active')
    expect(viewModel.autoContribution.value?.nextDate).toBe('2027-01-01T00:00:00+01:00')
    expect(viewModel.actionError.value).toBeNull()
  })

  it('US-41 AC-3: a plan paused by the goal resumes the same way', async () => {
    const viewModel = await loadedWithPlan(pausedByGoal)
    vi.mocked(resumeAutoContribution).mockResolvedValue(monthly25)

    await viewModel.toggleAutoContribution()

    expect(vi.mocked(resumeAutoContribution)).toHaveBeenCalledWith('pot-01')
    expect(vi.mocked(pauseAutoContribution)).not.toHaveBeenCalled()
    expect(viewModel.autoContribution.value).toEqual(monthly25)
  })

  it('US-41 AC-2: a second tap while the first one is in flight sends nothing', async () => {
    const viewModel = await loadedWithPlan(monthly25)
    let resolvePause!: (plan: AutoContribution) => void
    vi.mocked(pauseAutoContribution).mockReturnValue(
      new Promise<AutoContribution>((resolve) => {
        resolvePause = resolve
      }),
    )

    // Nothing awaited between the taps: the first call already raised `isActionPending`
    // synchronously, so the second one hits the guard. This proves the in-flight guard
    // without depending on timers (same technique as useAutoContributionViewModel's test).
    const first = viewModel.toggleAutoContribution()
    const second = viewModel.toggleAutoContribution()

    expect(viewModel.isActionPending.value).toBe(true)
    expect(vi.mocked(pauseAutoContribution)).toHaveBeenCalledOnce()

    resolvePause(pausedByUser)
    await first
    await second

    expect(viewModel.isActionPending.value).toBe(false)
    expect(vi.mocked(pauseAutoContribution)).toHaveBeenCalledOnce()
    expect(viewModel.autoContribution.value).toEqual(pausedByUser)
  })

  it('US-41 AC-6: a pause the server rejects shows the generic error and leaves the plan untouched', async () => {
    const viewModel = await loadedWithPlan(monthly25)
    vi.mocked(pauseAutoContribution).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })

    await viewModel.toggleAutoContribution()

    expect(viewModel.actionError.value).toBe("S'ha produït un error inesperat. Torna-ho a provar més tard.")
    expect(viewModel.autoContribution.value).toEqual(monthly25)
    expect(viewModel.isActionPending.value).toBe(false)
  })

  it('US-41 AC-6: a pause without connection shows the network error and leaves the plan untouched', async () => {
    const viewModel = await loadedWithPlan(monthly25)
    vi.mocked(pauseAutoContribution).mockRejectedValue({ code: 'NETWORK_ERROR', message: 'x' })

    await viewModel.toggleAutoContribution()

    expect(viewModel.actionError.value).toBe('No hi ha connexió amb el servidor. Torna-ho a provar.')
    expect(viewModel.autoContribution.value).toEqual(monthly25)
    expect(viewModel.isActionPending.value).toBe(false)
  })

  it('US-41 AC-5: confirming the delete removes the plan, closes the dialog and does not reload', async () => {
    const viewModel = await loadedWithPlan(monthly25)
    vi.mocked(deleteAutoContribution).mockResolvedValue()
    // A pause that failed earlier left its error on the card (AC-6)...
    vi.mocked(pauseAutoContribution).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
    await viewModel.toggleAutoContribution()
    expect(viewModel.actionError.value).not.toBeNull()

    viewModel.askToDeleteAutoContribution()
    expect(viewModel.isDeleteDialogOpen.value).toBe(true)

    await viewModel.confirmDeleteAutoContribution()

    expect(vi.mocked(deleteAutoContribution)).toHaveBeenCalledWith('pot-01')
    expect(viewModel.autoContribution.value).toBeNull()
    expect(viewModel.isDeleteDialogOpen.value).toBe(false)
    expect(viewModel.isDeleting.value).toBe(false)
    // ...and the successful delete clears it: no stale error outlives the plan.
    expect(viewModel.actionError.value).toBeNull()
    // Deleting the plan moves no money: the pot and its history are not fetched again.
    expect(vi.mocked(getPots)).toHaveBeenCalledOnce()
    expect(vi.mocked(getPotMovements)).toHaveBeenCalledOnce()
  })

  it('US-41 AC-5: cancelling the delete closes the dialog and sends nothing', async () => {
    const viewModel = await loadedWithPlan(monthly25)
    viewModel.askToDeleteAutoContribution()

    viewModel.keepAutoContribution()

    expect(viewModel.isDeleteDialogOpen.value).toBe(false)
    expect(vi.mocked(deleteAutoContribution)).not.toHaveBeenCalled()
    expect(viewModel.autoContribution.value).toEqual(monthly25)
  })

  it('US-41 AC-5 and AC-6: a failed delete keeps the dialog open with the error and the plan untouched', async () => {
    const viewModel = await loadedWithPlan(monthly25)
    vi.mocked(deleteAutoContribution).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
    viewModel.askToDeleteAutoContribution()

    await viewModel.confirmDeleteAutoContribution()

    expect(viewModel.isDeleteDialogOpen.value).toBe(true)
    expect(viewModel.deleteError.value).toBe("S'ha produït un error inesperat. Torna-ho a provar més tard.")
    expect(viewModel.autoContribution.value).toEqual(monthly25)
    expect(viewModel.isDeleting.value).toBe(false)
  })

  it('US-32 criterion 1: a shared pot lists its members in contract order and totals everybody\'s money', async () => {
    const viewModel = await loadPot(lisboa)

    expect(viewModel.isShared.value).toBe(true)
    expect(viewModel.members.value.map((member) => member.user.username)).toEqual([
      'izanfarreny47',
      'demo',
      'sudo-itramplay',
    ])
    expect(viewModel.summaryLabel.value).toBe('Total de la guardiola · Compartida')
  })

  it('a normal pot has no members, keeps the old label and cannot be left', async () => {
    const viewModel = await loadPot(vacances)

    expect(viewModel.isShared.value).toBe(false)
    expect(viewModel.members.value).toEqual([])
    expect(viewModel.summaryLabel.value).toBe('Saldo de la guardiola')
    expect(viewModel.canLeave.value).toBe(false)
  })

  it.each([
    [20000, true],
    [0, false],
  ])('US-32 criterion 6: with %i cents contributed, «Retirar» is enabled: %s', async (myContribution, enabled) => {
    const viewModel = await loadPot({ ...lisboa, myContribution })

    expect(viewModel.withdrawLimit.value).toBe(myContribution)
    expect(viewModel.canWithdraw.value).toBe(enabled)
  })

  it('US-32 criterion 8: only the people who joined someone else\'s pot can leave it', async () => {
    expect((await loadPot(lisboa)).canLeave.value).toBe(true)
    expect((await loadPot({ ...lisboa, isCreator: true })).canLeave.value).toBe(false)
  })

  it('US-32 criterion 7: leaving calls the backend and goes back to the list', async () => {
    vi.mocked(leavePot).mockResolvedValue({ balance: 382521, movement: null, xp: noXp })
    const viewModel = await loadPot(lisboa)

    await expect(viewModel.confirmLeave()).resolves.toBe(true)

    expect(vi.mocked(leavePot)).toHaveBeenCalledWith('pot-04')
    expect(router.replace).toHaveBeenCalledWith({ name: 'pots' })
    expect(viewModel.leaveError.value).toBeNull()
  })

  it('US-23 criterion 7, P186: leaving shows the XP it takes back, over the list', async () => {
    const xp: XpChanges = {
      changes: [
        { id: 'xp-12', amount: 10, type: 'loss', reason: 'withdrawal', concept: 'Retirada de Viatge a Lisboa', date: '2026-11-03T10:00:00+01:00' },
      ],
      total: 0,
      level: 1,
      levelUp: false,
    }
    vi.mocked(leavePot).mockResolvedValue({ balance: 382521, movement: null, xp })
    const viewModel = await loadPot(lisboa)

    await viewModel.confirmLeave()

    expect(vi.mocked(showXpAnswer)).toHaveBeenCalledWith(xp, expect.any(Number))
  })

  it('US-32 criterion 8: the creator\'s pot rejects leaving, and the window stays with the reason', async () => {
    vi.mocked(leavePot).mockRejectedValue({ code: 'CREATOR_CANNOT_LEAVE', message: 'x' })
    const viewModel = await loadPot({ ...lisboa, isCreator: true })
    viewModel.openLeave()

    await expect(viewModel.confirmLeave()).resolves.toBe(false)

    expect(viewModel.leaveError.value).toBe(messageForCode('CREATOR_CANNOT_LEAVE'))
    expect(viewModel.isLeaveDialogOpen.value).toBe(true)
    expect(viewModel.isLeaving.value).toBe(false)
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('a new window drops the previous reason', async () => {
    vi.mocked(leavePot).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
    const viewModel = await loadPot(lisboa)
    viewModel.openLeave()
    await viewModel.confirmLeave()

    viewModel.closeLeave()
    viewModel.openLeave()

    expect(viewModel.leaveError.value).toBeNull()
    expect(viewModel.isLeaveDialogOpen.value).toBe(true)
  })

  it('«Cancel·lar» does not close the window while the request runs', async () => {
    const viewModel = await loadPot(lisboa)
    viewModel.openLeave()

    // The answer has not come back yet: `isLeaving` is what keeps the window on screen.
    let resolveLeave: (leave: { balance: number; movement: null; xp: XpChanges }) => void = () => {}
    vi.mocked(leavePot).mockReturnValue(new Promise((resolve) => (resolveLeave = resolve)))
    const leaving = viewModel.confirmLeave()
    viewModel.closeLeave()

    expect(viewModel.isLeaveDialogOpen.value).toBe(true)
    expect(viewModel.isLeaving.value).toBe(true)

    resolveLeave({ balance: 382521, movement: null, xp: noXp })
    await leaving
  })
})
