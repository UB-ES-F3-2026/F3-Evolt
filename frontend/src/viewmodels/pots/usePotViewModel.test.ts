import { beforeEach, describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import type { AutoContribution, Pot, PotMovement } from '@/models/pot'
import {
  deleteAutoContribution,
  getAutoContribution,
  getPotMovements,
  getPots,
  pauseAutoContribution,
  resumeAutoContribution,
} from '@/services/pots/potsService'
import { usePotViewModel } from './usePotViewModel'

vi.mock('@/services/pots/potsService', () => ({
  getPots: vi.fn(),
  getPotMovements: vi.fn(),
  getAutoContribution: vi.fn(),
  pauseAutoContribution: vi.fn(),
  resumeAutoContribution: vi.fn(),
  deleteAutoContribution: vi.fn(),
}))

const vacances: Pot = { id: 'pot-01', name: 'Vacances', balance: 18000, target: 100000, color: 'blue' }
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
  vi.mocked(getAutoContribution).mockReset()
  vi.mocked(pauseAutoContribution).mockReset()
  vi.mocked(resumeAutoContribution).mockReset()
  vi.mocked(deleteAutoContribution).mockReset()
  // A pot without a plan is the seeded default, so every test starts from «Encara no n'has programat cap.».
  vi.mocked(getAutoContribution).mockResolvedValue(null)
})

/** Loads the screen with the given plan on it, so the US-41 actions start from a real state. */
async function loadedWithPlan(plan: AutoContribution) {
  vi.mocked(getPots).mockResolvedValue([vacances])
  vi.mocked(getPotMovements).mockResolvedValue([])
  vi.mocked(getAutoContribution).mockResolvedValue(plan)
  const viewModel = usePotViewModel('pot-01')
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
    vi.mocked(getPots).mockResolvedValue([vacances])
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
    vi.mocked(getPots).mockResolvedValue([{ ...vacances, balance: 0 }])
    vi.mocked(getPotMovements).mockResolvedValue([])
    const viewModel = usePotViewModel('pot-01')

    await viewModel.load()

    expect(viewModel.hasHistory.value).toBe(false)
  })

  it('says the pot does not exist when the backend answers POT_NOT_FOUND', async () => {
    vi.mocked(getPots).mockResolvedValue([vacances])
    vi.mocked(getPotMovements).mockRejectedValue({ code: 'POT_NOT_FOUND', message: 'x' })
    const viewModel = usePotViewModel('pot-99')

    await viewModel.load()

    expect(viewModel.error.value).toBe(messageForCode('POT_NOT_FOUND'))
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('says the pot does not exist when it is not in the list', async () => {
    vi.mocked(getPots).mockResolvedValue([])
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
    vi.mocked(getPots).mockResolvedValue([{ ...vacances, balance }])
    vi.mocked(getPotMovements).mockResolvedValue([])
    const viewModel = usePotViewModel('pot-01')

    await viewModel.load()

    expect(viewModel.canWithdraw.value).toBe(enabled)
  })

  it('US-21 criteri 1, AUP-01: exposes the auto contribution the backend answers', async () => {
    vi.mocked(getPots).mockResolvedValue([vacances])
    vi.mocked(getPotMovements).mockResolvedValue([])
    vi.mocked(getAutoContribution).mockResolvedValue(monthly25)
    const viewModel = usePotViewModel('pot-01')

    await viewModel.load()

    expect(vi.mocked(getAutoContribution)).toHaveBeenCalledWith('pot-01')
    expect(viewModel.autoContribution.value).toEqual(monthly25)
    expect(viewModel.error.value).toBeNull()
  })

  it('US-21 criteri 1, AUP-01: keeps the auto contribution null while the pot has none', async () => {
    vi.mocked(getPots).mockResolvedValue([vacances])
    vi.mocked(getPotMovements).mockResolvedValue([])
    const viewModel = usePotViewModel('pot-01')

    await viewModel.load()

    expect(vi.mocked(getAutoContribution)).toHaveBeenCalledWith('pot-01')
    expect(viewModel.autoContribution.value).toBeNull()
    expect(viewModel.error.value).toBeNull()
  })

  it('US-21: a failing auto contribution shows the screen error like the other calls', async () => {
    vi.mocked(getPots).mockResolvedValue([vacances])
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
})
