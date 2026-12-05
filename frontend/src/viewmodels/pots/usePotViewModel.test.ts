import { beforeEach, describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import type { Pot, PotMember, PotMovement } from '@/models/pot'
import { getPotMovements, getPots, leavePot } from '@/services/pots/potsService'
import { usePotViewModel } from './usePotViewModel'

vi.mock('@/services/pots/potsService', () => ({ getPots: vi.fn(), getPotMovements: vi.fn(), leavePot: vi.fn() }))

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

beforeEach(() => {
  vi.mocked(getPots).mockReset()
  vi.mocked(getPotMovements).mockReset()
  vi.mocked(leavePot).mockReset()
  router.replace.mockReset()
})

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
    vi.mocked(leavePot).mockResolvedValue({ balance: 382521, movement: null })
    const viewModel = await loadPot(lisboa)

    await expect(viewModel.confirmLeave()).resolves.toBe(true)

    expect(vi.mocked(leavePot)).toHaveBeenCalledWith('pot-04')
    expect(router.replace).toHaveBeenCalledWith({ name: 'pots' })
    expect(viewModel.leaveError.value).toBeNull()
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
    let resolveLeave: (leave: { balance: number; movement: null }) => void = () => {}
    vi.mocked(leavePot).mockReturnValue(new Promise((resolve) => (resolveLeave = resolve)))
    const leaving = viewModel.confirmLeave()
    viewModel.closeLeave()

    expect(viewModel.isLeaveDialogOpen.value).toBe(true)
    expect(viewModel.isLeaving.value).toBe(true)

    resolveLeave({ balance: 382521, movement: null })
    await leaving
  })
})
