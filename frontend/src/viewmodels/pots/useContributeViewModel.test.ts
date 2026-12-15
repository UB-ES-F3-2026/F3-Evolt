// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { AMOUNT_FORMAT_MESSAGE, messageForCode } from '@/models/errorMessages'
import { makeHome } from '@/mocks/fixtures'
import type { Contribution, Pot } from '@/models/pot'
import type { XpChanges, XpEntry } from '@/models/xp'
import { closeSession } from '@/services/session'
import {
  resetLevelUpCelebrationForTests,
  useLevelUpCelebration,
} from '@/viewmodels/gamification/useLevelUpCelebration'
import { resetXpNoticesForTests, useXpNotices } from '@/viewmodels/useXpNotices'
import { showXpAnswer } from '@/viewmodels/useXpOutcome'
import { useContributeViewModel, type ContributeDependencies } from './useContributeViewModel'

const vacances: Pot = {
  id: 'pot-01',
  name: 'Vacances',
  balance: 15000,
  target: 100000,
  color: 'blue',
  shared: false,
  isCreator: true,
  myContribution: null,
  members: null,
}
const home = makeHome({ balance: 379521, totalSaved: 30000 })
const contributionXp: XpEntry = {
  id: 'xp-09',
  amount: 10,
  type: 'gain',
  reason: 'contribution',
  concept: 'Aportació a Vacances',
  date: '2026-11-03T10:00:00+01:00',
}
const done: Contribution = {
  balance: 376521,
  pot: { ...vacances, balance: 18000 },
  movement: {
    id: 'mov-31',
    amount: 3000,
    concept: 'Aportació a Vacances',
    date: '2026-11-03T10:00:00+01:00',
    type: 'expense',
    icon: 'savings',
    category: null,
    commission: null,
    fx: null,
  },
  xp: { changes: [contributionXp], total: 130, level: 2, levelUp: false },
}

function setUp(overrides: Partial<ContributeDependencies> = {}) {
  const dependencies = {
    getHome: vi.fn(() => Promise.resolve(home)),
    getPots: vi.fn(() => Promise.resolve([vacances])),
    contribute: vi.fn((_potId: string, _cents: number) => Promise.resolve(done)),
    goToPot: vi.fn(() => Promise.resolve()),
    pause: vi.fn(() => Promise.resolve()),
    showXpAnswer: vi.fn((_answer: XpChanges, _generation: number) => undefined),
    ...overrides,
  }
  return { viewModel: useContributeViewModel('pot-01', dependencies), dependencies }
}

async function type(field: { value: string }, text: string): Promise<void> {
  field.value = text
  await nextTick()
}

describe('useContributeViewModel', () => {
  it('shows the main balance and the pot at the top, with the pot name in the title (US-18, criteria 1 and 2)', async () => {
    const { viewModel } = setUp()
    expect(viewModel.title.value).toBe('Aportar')

    await viewModel.load()

    expect(viewModel.balance.value).toBe(379521)
    expect(viewModel.pot.value).toEqual(vacances)
    expect(viewModel.title.value).toBe('Aportar a Vacances')
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('cannot contribute to a pot that is not there', async () => {
    const { viewModel } = setUp({ getPots: vi.fn(() => Promise.resolve([])) })

    await viewModel.load()

    expect(viewModel.loadError.value).toBe(messageForCode('POT_NOT_FOUND'))
  })

  it.each([
    ['0', messageForCode('INVALID_AMOUNT')],
    ['-5', messageForCode('INVALID_AMOUNT')],
    ['abc', AMOUNT_FORMAT_MESSAGE],
    ['3795,22', messageForCode('INSUFFICIENT_BALANCE')],
  ])('rejects %j with its reason and keeps "Confirmar" disabled (criterion 3)', async (text, message) => {
    const { viewModel } = setUp()
    await viewModel.load()

    await type(viewModel.amount, text)

    expect(viewModel.error.value).toBe(message)
    expect(viewModel.canSubmit.value).toBe(false)
  })

  it('allows moving exactly the whole main balance', async () => {
    const { viewModel } = setUp()
    await viewModel.load()

    await type(viewModel.amount, '3795,21')

    expect(viewModel.error.value).toBeNull()
    expect(viewModel.canSubmit.value).toBe(true)
  })

  it('sends the amount in cents, shows the green tick text and goes back to the pot (criteria 4 and 5)', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()
    await type(viewModel.amount, '30')

    const sent = await viewModel.submit()

    expect(sent).toBe(true)
    expect(dependencies.contribute).toHaveBeenCalledWith('pot-01', 3000)
    expect(viewModel.confirmation.value).toMatch(/^Has aportat 30,00\s€ a Vacances$/)
    expect(viewModel.balance.value).toBe(376521)
    expect(viewModel.pot.value?.balance).toBe(18000)
    expect(dependencies.pause).toHaveBeenCalledOnce()
    expect(dependencies.goToPot).toHaveBeenCalledOnce()
  })

  it('XPP-02, XPP-03: forwards the XP of the answer to showXpAnswer once it is back on the pot, after the confirmation', async () => {
    const goalXp: XpEntry = { ...contributionXp, id: 'xp-10', amount: 100, reason: 'goal_achieved' }
    const calls: string[] = []
    const { viewModel, dependencies } = setUp({
      contribute: vi.fn(() =>
        Promise.resolve({ ...done, xp: { changes: [contributionXp, goalXp], total: 230, level: 2, levelUp: false } }),
      ),
      pause: vi.fn(() => Promise.resolve(void calls.push('pause'))),
      goToPot: vi.fn(() => Promise.resolve(calls.push('goToPot'))),
      showXpAnswer: vi.fn(() => void calls.push('showXpAnswer')),
    })
    await viewModel.load()
    await type(viewModel.amount, '30')

    await viewModel.submit()

    expect(dependencies.showXpAnswer).toHaveBeenCalledOnce()
    expect(dependencies.showXpAnswer).toHaveBeenCalledWith(
      { changes: [contributionXp, goalXp], total: 230, level: 2, levelUp: false },
      expect.any(Number),
    )
    expect(calls).toEqual(['pause', 'goToPot', 'showXpAnswer'])
  })

  it('US-24, criterion 4: forwards a level-up answer to showXpAnswer with the level and the total of the answer', async () => {
    const leveled: Contribution = { ...done, xp: { changes: [contributionXp], total: 250, level: 3, levelUp: true } }
    const { viewModel, dependencies } = setUp({ contribute: vi.fn(() => Promise.resolve(leveled)) })
    await viewModel.load()
    await type(viewModel.amount, '30')

    await viewModel.submit()

    expect(dependencies.showXpAnswer).toHaveBeenCalledOnce()
    expect(dependencies.showXpAnswer).toHaveBeenCalledWith(leveled.xp, expect.any(Number))
  })

  it('XPP-04: forwards an empty list of notices for a contribution that gives no XP', async () => {
    const { viewModel, dependencies } = setUp({
      contribute: vi.fn(() => Promise.resolve({ ...done, xp: { changes: [], total: 150, level: 2, levelUp: false } })),
    })
    await viewModel.load()
    await type(viewModel.amount, '30')

    await viewModel.submit()

    expect(dependencies.showXpAnswer).toHaveBeenCalledWith(
      { changes: [], total: 150, level: 2, levelUp: false },
      expect.any(Number),
    )
  })

  it('XPP-02: forwards no XP when the contribution fails', async () => {
    const { viewModel, dependencies } = setUp({
      contribute: vi.fn(() => Promise.reject({ code: 'INTERNAL_ERROR', message: 'x' })),
    })
    await viewModel.load()
    await type(viewModel.amount, '30')

    await viewModel.submit()

    expect(dependencies.showXpAnswer).not.toHaveBeenCalled()
  })

  it('shows the error in red and keeps both balances when the server fails (criterion 7)', async () => {
    const { viewModel, dependencies } = setUp({
      contribute: vi.fn(() => Promise.reject({ code: 'INTERNAL_ERROR', message: 'x' })),
    })
    await viewModel.load()
    await type(viewModel.amount, '30')

    const sent = await viewModel.submit()

    expect(sent).toBe(false)
    expect(viewModel.error.value).toBe(messageForCode('INTERNAL_ERROR'))
    expect(viewModel.confirmation.value).toBeNull()
    expect(viewModel.balance.value).toBe(379521)
    expect(viewModel.pot.value?.balance).toBe(15000)
    expect(dependencies.goToPot).not.toHaveBeenCalled()
  })

  it('forgets the server error as soon as the amount changes', async () => {
    const { viewModel } = setUp({
      contribute: vi.fn(() => Promise.reject({ code: 'INSUFFICIENT_BALANCE', message: 'x' })),
    })
    await viewModel.load()
    await type(viewModel.amount, '30')
    await viewModel.submit()
    expect(viewModel.error.value).toBe(messageForCode('INSUFFICIENT_BALANCE'))

    await type(viewModel.amount, '20')

    expect(viewModel.error.value).toBeNull()
  })

  it('does not send anything while the amount is not valid', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()

    const sent = await viewModel.submit()

    expect(sent).toBe(false)
    expect(dependencies.contribute).not.toHaveBeenCalled()
  })

  // The two tests below are the TOCTOU pair: the answer is produced by the server
  // while the session is still open, and the only difference is whether the session
  // closes before that answer comes back. The first one proves the second one's
  // assertions can fail (notice queued, celebration released), so it is not a
  // test that passes because it asserts nothing.
  it('control: with the session still open the answer is published, notice and celebration', async () => {
    resetXpNoticesForTests()
    resetLevelUpCelebrationForTests()
    let sendAnswer!: (value: Contribution) => void
    const inFlight = new Promise<Contribution>((resolve) => (sendAnswer = resolve))
    const { viewModel } = setUp({
      contribute: vi.fn(() => inFlight),
      showXpAnswer,
    })
    await viewModel.load()
    await type(viewModel.amount, '30')

    const sent = viewModel.submit()
    sendAnswer({ ...done, xp: { changes: [contributionXp], total: 230, level: 3, levelUp: true } })
    await sent

    expect(useXpNotices().current.value).not.toBeNull()
    useXpNotices().dismiss()
    expect(useLevelUpCelebration().celebration.value).toEqual({ level: 3, total: 230 })
  })

  it('S1: a session closed while the contribution is in flight publishes no XP and no celebration', async () => {
    resetXpNoticesForTests()
    resetLevelUpCelebrationForTests()
    let sendAnswer!: (value: Contribution) => void
    const inFlight = new Promise<Contribution>((resolve) => (sendAnswer = resolve))
    const { viewModel, dependencies } = setUp({
      contribute: vi.fn(() => inFlight),
      showXpAnswer,
    })
    await viewModel.load()
    await type(viewModel.amount, '30')

    const sent = viewModel.submit()
    // The person logs out (or gets a 401, or goes inactive) before the answer lands.
    closeSession()
    sendAnswer({ ...done, xp: { changes: [contributionXp], total: 230, level: 3, levelUp: true } })
    await sent

    expect(dependencies.contribute).toHaveBeenCalledOnce()
    expect(useXpNotices().current.value).toBeNull()
    expect(useLevelUpCelebration().celebration.value).toBeNull()
  })
})
