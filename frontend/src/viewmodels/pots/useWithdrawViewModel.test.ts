import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { AMOUNT_FORMAT_MESSAGE, messageForCode } from '@/models/errorMessages'
import type { Pot, Withdrawal } from '@/models/pot'
import type { XpChanges, XpEntry } from '@/models/xp'
import { showXpAnswer } from '@/viewmodels/useXpOutcome'
import { resetXpNoticesForTests, useXpNotices } from '@/viewmodels/useXpNotices'
import { resetLevelUpCelebrationForTests, useLevelUpCelebration } from '@/viewmodels/gamification/useLevelUpCelebration'
import { useWithdrawViewModel, type WithdrawDependencies } from './useWithdrawViewModel'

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
const withdrawalXp: XpEntry = {
  id: 'xp-10',
  amount: 10,
  type: 'loss',
  reason: 'withdrawal',
  concept: 'Retirada de Vacances',
  date: '2026-11-03T10:00:00+01:00',
}
const done: Withdrawal = {
  balance: 382521,
  pot: { ...vacances, balance: 12000 },
  movement: {
    id: 'mov-31',
    amount: 3000,
    concept: 'Retirada de Vacances',
    date: '2026-11-03T10:00:00+01:00',
    type: 'income',
    icon: 'savings',
    category: null,
    commission: null,
    fx: null,
  },
  xp: { changes: [withdrawalXp], total: 120, level: 2, levelUp: false },
}

/** A shared pot where this person put in 200,00 € of the 450,00 € the pot holds (US-32). */
const viatge: Pot = {
  id: 'pot-01',
  name: 'Viatge a Lisboa',
  balance: 45000,
  target: null,
  color: 'teal',
  shared: true,
  isCreator: false,
  myContribution: 20000,
  members: [],
}

function setUp(overrides: Partial<WithdrawDependencies> = {}) {
  const dependencies = {
    getPots: vi.fn(() => Promise.resolve([vacances])),
    withdraw: vi.fn((_potId: string, _cents: number) => Promise.resolve(done)),
    goToPot: vi.fn(() => Promise.resolve()),
    pause: vi.fn(() => Promise.resolve()),
    showXpAnswer: vi.fn((_answer: XpChanges, _generation: number) => undefined),
    ...overrides,
  }
  return { viewModel: useWithdrawViewModel('pot-01', dependencies), dependencies }
}

async function type(field: { value: string }, text: string): Promise<void> {
  field.value = text
  await nextTick()
}

describe('useWithdrawViewModel', () => {
  // A failing assertion mid-test must not leak the live 3 s setTimeout or queue state into the next test.
  beforeEach(() => {
    resetXpNoticesForTests()
    resetLevelUpCelebrationForTests()
  })
  afterEach(() => {
    resetXpNoticesForTests()
    resetLevelUpCelebrationForTests()
  })

  it('REP-02: shows the pot balance, with «Retirar de Vacances» as the title', async () => {
    const { viewModel } = setUp()
    expect(viewModel.title.value).toBe('Retirar')

    await viewModel.load()

    expect(viewModel.pot.value).toEqual(vacances)
    expect(viewModel.title.value).toBe('Retirar de Vacances')
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('POT_NOT_FOUND: cannot withdraw from a pot that is not there', async () => {
    const { viewModel } = setUp({ getPots: vi.fn(() => Promise.resolve([])) })

    await viewModel.load()

    expect(viewModel.loadError.value).toBe(messageForCode('POT_NOT_FOUND'))
  })

  it('REP-03: shows no message and keeps "Confirmar" disabled while the amount is empty', async () => {
    const { viewModel } = setUp()
    await viewModel.load()

    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canSubmit.value).toBe(false)
  })

  it.each([
    ['0', messageForCode('INVALID_AMOUNT')],
    ['-5', messageForCode('INVALID_AMOUNT')],
    ['abc', AMOUNT_FORMAT_MESSAGE],
    ['150,01', messageForCode('INSUFFICIENT_POT_BALANCE')],
  ])('REP-03, REP-04: rejects %j under the field while typing and keeps "Confirmar" disabled', async (text, message) => {
    const { viewModel } = setUp()
    await viewModel.load()

    await type(viewModel.amount, text)

    expect(viewModel.amountError.value).toBe(message)
    expect(viewModel.submitError.value).toBeNull()
    expect(viewModel.canSubmit.value).toBe(false)
  })

  it('REP-10: allows taking exactly the whole pot balance', async () => {
    const { viewModel } = setUp()
    await viewModel.load()

    await type(viewModel.amount, '150,00')

    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canSubmit.value).toBe(true)
  })

  it('REP-05: sends the amount in cents, shows the green tick with both balances and goes back to the pot', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()
    await type(viewModel.amount, '30')

    const sent = await viewModel.submit()

    expect(sent).toBe(true)
    expect(dependencies.withdraw).toHaveBeenCalledWith('pot-01', 3000)
    expect(viewModel.confirmation.value).toMatch(/^Has retirat 30,00\s€ de Vacances$/)
    expect(viewModel.balance.value).toBe(382521)
    expect(viewModel.pot.value?.balance).toBe(12000)
    expect(dependencies.pause).toHaveBeenCalledWith(1500)
    expect(dependencies.goToPot).toHaveBeenCalledOnce()
  })

  it('XPP-05: answers with the withdrawal XP once it is back on the pot', async () => {
    const calls: string[] = []
    const { viewModel, dependencies } = setUp({
      goToPot: vi.fn(() => Promise.resolve(calls.push('goToPot'))),
      showXpAnswer: vi.fn(() => void calls.push('showXpAnswer')),
    })
    await viewModel.load()
    await type(viewModel.amount, '30')

    await viewModel.submit()

    expect(dependencies.showXpAnswer).toHaveBeenCalledOnce()
    expect(dependencies.showXpAnswer).toHaveBeenCalledWith(done.xp, expect.any(Number))
    expect(calls).toEqual(['goToPot', 'showXpAnswer'])
  })

  it('US-24, criterion 4: a withdrawal queues its notice and releases no celebration when it is dismissed', async () => {
    const { viewModel } = setUp({ showXpAnswer })
    await viewModel.load()
    await type(viewModel.amount, '30')
    await viewModel.submit()

    const { current, dismiss } = useXpNotices()
    expect(current.value).toEqual({ text: '−10 XP · Retirada de Vacances', isLoss: true })
    expect(useLevelUpCelebration().celebration.value).toBeNull()

    dismiss()
    expect(current.value).toBeNull()
    expect(useLevelUpCelebration().celebration.value).toBeNull()
  })

  it('XPP-05: answers with an empty change list when the withdrawal takes back no XP', async () => {
    const { viewModel, dependencies } = setUp({
      withdraw: vi.fn(() => Promise.resolve({ ...done, xp: { changes: [], total: 120, level: 2, levelUp: false } })),
    })
    await viewModel.load()
    await type(viewModel.amount, '30')

    await viewModel.submit()

    expect(dependencies.showXpAnswer).toHaveBeenCalledWith(
      { changes: [], total: 120, level: 2, levelUp: false },
      expect.any(Number),
    )
  })

  it('XPP-05: answers with no XP when the withdrawal fails', async () => {
    const { viewModel, dependencies } = setUp({
      withdraw: vi.fn(() => Promise.reject({ code: 'INTERNAL_ERROR', message: 'x' })),
    })
    await viewModel.load()
    await type(viewModel.amount, '30')

    await viewModel.submit()

    expect(dependencies.showXpAnswer).not.toHaveBeenCalled()
  })

  it.each(['INTERNAL_ERROR', 'NETWORK_ERROR', 'INSUFFICIENT_POT_BALANCE'] as const)(
    'REP-08, REP-09: shows %s under the button, keeps the amount typed, the field valid and the pot balance unchanged',
    async (code) => {
      const { viewModel, dependencies } = setUp({
        withdraw: vi.fn(() => Promise.reject({ code, message: 'x' })),
      })
      await viewModel.load()
      await type(viewModel.amount, '30')

      const sent = await viewModel.submit()

      expect(sent).toBe(false)
      expect(viewModel.submitError.value).toBe(messageForCode(code))
      expect(viewModel.amountError.value).toBeNull()
      expect(viewModel.amount.value).toBe('30')
      expect(viewModel.confirmation.value).toBeNull()
      expect(viewModel.pot.value?.balance).toBe(15000)
      expect(dependencies.goToPot).not.toHaveBeenCalled()
    },
  )

  it('forgets the server error as soon as the amount changes', async () => {
    const { viewModel } = setUp({
      withdraw: vi.fn(() => Promise.reject({ code: 'INTERNAL_ERROR', message: 'x' })),
    })
    await viewModel.load()
    await type(viewModel.amount, '30')
    await viewModel.submit()

    await type(viewModel.amount, '20')

    expect(viewModel.submitError.value).toBeNull()
  })

  it('does not send anything while the amount is not valid', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()

    const sent = await viewModel.submit()

    expect(sent).toBe(false)
    expect(dependencies.withdraw).not.toHaveBeenCalled()
  })
})

describe('useWithdrawViewModel, shared pot (US-32)', () => {
  function setUpShared(pot: Pot = viatge, overrides: Partial<WithdrawDependencies> = {}) {
    return setUp({ getPots: vi.fn(() => Promise.resolve([pot])), ...overrides })
  }

  it('CA6: keeps a normal pot exactly as it was, with no «Has aportat» row and no hint', async () => {
    const { viewModel } = setUp()
    await viewModel.load()

    expect(viewModel.isShared.value).toBe(false)
    expect(viewModel.limit.value).toBe(15000)
    expect(viewModel.hasContributedLine.value).toBeNull()
    expect(viewModel.withdrawHint.value).toBeNull()
  })

  it('CA6: says how much can come out, which is what the person contributed, not the pot balance', async () => {
    const { viewModel } = setUpShared()
    await viewModel.load()

    expect(viewModel.isShared.value).toBe(true)
    expect(viewModel.limit.value).toBe(20000)
    expect(viewModel.withdrawHint.value).toMatch(/^Pots retirar fins a 200,00\s€$/)
    expect(viewModel.hasContributedLine.value).toMatch(/^Has aportat 200,00\s€$/)
  })

  it('CA6: typing more than the contribution shows the contributed limit under the field and blocks «Confirmar»', async () => {
    const { viewModel } = setUpShared()
    await viewModel.load()

    await type(viewModel.amount, '250,00')

    expect(viewModel.amountError.value).toBe(
      messageForCode('WITHDRAWAL_OVER_CONTRIBUTION', { contributed: 20000 }),
    )
    expect(viewModel.amountError.value).toMatch(/^Només pots retirar el que has aportat \(200,00\s€\)\.$/)
    expect(viewModel.canSubmit.value).toBe(false)
  })

  it('CA6: taking exactly the contribution is allowed, even though the pot holds more', async () => {
    const { viewModel } = setUpShared()
    await viewModel.load()

    await type(viewModel.amount, '200,00')

    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canSubmit.value).toBe(true)
  })

  it('CA6: a server answer with WITHDRAWAL_OVER_CONTRIBUTION shows the same text under the button', async () => {
    const { viewModel } = setUpShared(viatge, {
      withdraw: vi.fn(() =>
        Promise.reject({ code: 'WITHDRAWAL_OVER_CONTRIBUTION', message: 'x', details: { contributed: 20000 } }),
      ),
    })
    await viewModel.load()
    await type(viewModel.amount, '200,00')

    const sent = await viewModel.submit()

    expect(sent).toBe(false)
    expect(viewModel.submitError.value).toMatch(/^Només pots retirar el que has aportat \(200,00\s€\)\.$/)
    expect(viewModel.amountError.value).toBeNull()
  })

  it('CA6: having contributed nothing leaves no hint and rejects any positive amount', async () => {
    const { viewModel } = setUpShared({ ...viatge, myContribution: 0 })
    await viewModel.load()

    expect(viewModel.withdrawHint.value).toBeNull()

    await type(viewModel.amount, '0,01')

    expect(viewModel.amountError.value).toBe(
      messageForCode('WITHDRAWAL_OVER_CONTRIBUTION', { contributed: 0 }),
    )
    expect(viewModel.canSubmit.value).toBe(false)
  })
})
