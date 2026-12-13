import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import type { ApiErrorCode } from '@/models/apiError'
import { AMOUNT_FORMAT_MESSAGE, messageForCode } from '@/models/errorMessages'
import type { AutoContribution, Pot, ScheduleAutoContributionRequest } from '@/models/pot'
import {
  useAutoContributionViewModel,
  type AutoContributionDependencies,
} from './useAutoContributionViewModel'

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
const scheduled: AutoContribution = {
  potId: 'pot-01',
  amount: 2500,
  frequency: 'monthly',
  day: 1,
  status: 'active',
  pausedReason: null,
  nextDate: '2026-12-01T00:00:00+01:00',
}

function makeDependencies(
  overrides: Partial<AutoContributionDependencies> = {},
): AutoContributionDependencies {
  return {
    getPots: vi.fn(() => Promise.resolve([vacances])),
    scheduleAutoContribution: vi.fn(
      (_potId: string, _request: ScheduleAutoContributionRequest) => Promise.resolve(scheduled),
    ),
    // US-41: create mode never reads nor saves an existing plan.
    getAutoContribution: vi.fn((_potId: string) => Promise.resolve(null)),
    editAutoContribution: vi.fn(
      (_potId: string, _request: ScheduleAutoContributionRequest) => Promise.resolve(scheduled),
    ),
    goToPot: vi.fn(() => Promise.resolve()),
    wait: vi.fn(() => Promise.resolve()),
    ...overrides,
  }
}

function setUp(overrides: Partial<AutoContributionDependencies> = {}) {
  const dependencies = makeDependencies(overrides)
  return { viewModel: useAutoContributionViewModel('pot-01', { dependencies }), dependencies }
}

/** US-41 «Editar»: the same form opened on the plan the pot already has. */
function setUpEditing(overrides: Partial<AutoContributionDependencies> = {}) {
  const dependencies = makeDependencies({
    getAutoContribution: vi.fn((_potId: string) => Promise.resolve(scheduled)),
    ...overrides,
  })
  return {
    viewModel: useAutoContributionViewModel('pot-01', { mode: 'edit', dependencies }),
    dependencies,
  }
}

async function type(field: { value: string }, text: string): Promise<void> {
  field.value = text
  await nextTick()
}

async function chooseDay(field: { value: number | null }, value: number): Promise<void> {
  field.value = value
  await nextTick()
}


describe('useAutoContributionViewModel', () => {
  it('starts loading and shows the pot it will schedule for (US-21, criterion 2)', async () => {
    const { viewModel } = setUp()
    expect(viewModel.isLoading.value).toBe(true)
    expect(viewModel.title.value).toBe('Aportació automàtica')

    await viewModel.load()

    expect(viewModel.pot.value).toEqual(vacances)
    expect(viewModel.loadError.value).toBeNull()
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('cannot schedule for a pot that is not there', async () => {
    const { viewModel } = setUp({ getPots: vi.fn(() => Promise.resolve([])) })

    await viewModel.load()

    expect(viewModel.loadError.value).toBe(messageForCode('POT_NOT_FOUND'))
  })

  it('keeps "Programar" disabled until the amount is valid AND a day is chosen (AUP-04)', async () => {
    const { viewModel } = setUp()
    await viewModel.load()

    // An empty field is not an error yet: the button just stays disabled.
    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canSubmit.value).toBe(false)

    await type(viewModel.amount, '25')

    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canSubmit.value).toBe(false)

    await chooseDay(viewModel.day, 1)

    expect(viewModel.canSubmit.value).toBe(true)
  })

  it.each([
    ['0', messageForCode('INVALID_AMOUNT')],
    ['-5', messageForCode('INVALID_AMOUNT')],
    ['25,555', AMOUNT_FORMAT_MESSAGE],
  ])('rejects %j with its reason and keeps "Programar" disabled (AUP-04)', async (text, message) => {
    const { viewModel } = setUp()
    await viewModel.load()
    await chooseDay(viewModel.day, 1)

    await type(viewModel.amount, text)

    expect(viewModel.amountError.value).toBe(message)
    expect(viewModel.canSubmit.value).toBe(false)
  })

  it('forgets the chosen day when the frequency changes (a monthly day is not a weekly one)', async () => {
    const { viewModel } = setUp()
    await viewModel.load()
    await type(viewModel.amount, '25')
    await chooseDay(viewModel.day, 15)
    expect(viewModel.canSubmit.value).toBe(true)

    viewModel.frequency.value = 'weekly'
    await nextTick()

    expect(viewModel.day.value).toBeNull()
    expect(viewModel.canSubmit.value).toBe(false)
  })

  it('sends the amount in cents, shows the confirmation and goes back to the pot (AUP-05)', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()
    await type(viewModel.amount, '25')
    await chooseDay(viewModel.day, 1)

    const sent = await viewModel.submit()

    expect(sent).toBe(true)
    expect(dependencies.scheduleAutoContribution).toHaveBeenCalledWith('pot-01', {
      amount: 2500,
      frequency: 'monthly',
      day: 1,
    })
    expect(dependencies.wait).toHaveBeenCalledWith(1500)
    expect(dependencies.goToPot).toHaveBeenCalledOnce()
    expect(viewModel.confirmation.value).toBe('Aportació automàtica programada.')
    expect(viewModel.isSubmitting.value).toBe(false)
  })

  it('refuses a second submit while the first one is still in flight (no double scheduling)', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()
    await type(viewModel.amount, '25')
    await chooseDay(viewModel.day, 1)

    // Back-to-back calls with nothing awaited in between: the first submit has
    // already raised `isSubmitting` (synchronously), so the second hits the gate.
    // This proves the in-flight guard without depending on timers or promise ordering.
    const first = viewModel.submit()
    const second = await viewModel.submit()

    expect(second).toBe(false)
    expect(dependencies.scheduleAutoContribution).toHaveBeenCalledOnce()
    expect(await first).toBe(true)
    expect(viewModel.isSubmitting.value).toBe(false)
  })

  it.each(['INTERNAL_ERROR', 'NETWORK_ERROR', 'AUTO_CONTRIBUTION_EXISTS'] as ApiErrorCode[])(
    'shows the error under the button and stays on the form when the server rejects with %s (AUP-09 and AUP-10)',
    async (code) => {
      const { viewModel, dependencies } = setUp({
        scheduleAutoContribution: vi.fn(() => Promise.reject({ code, message: 'x' })),
      })
      await viewModel.load()
      await type(viewModel.amount, '25')
      await chooseDay(viewModel.day, 1)

      const sent = await viewModel.submit()

      expect(sent).toBe(false)
      expect(viewModel.submitError.value).toBe(messageForCode(code))
      expect(viewModel.confirmation.value).toBeNull()
      expect(dependencies.goToPot).not.toHaveBeenCalled()
    },
  )

  it('forgets the server error as soon as the amount changes', async () => {
    const { viewModel } = setUp({
      scheduleAutoContribution: vi.fn(() =>
        Promise.reject({ code: 'AUTO_CONTRIBUTION_EXISTS', message: 'x' }),
      ),
    })
    await viewModel.load()
    await type(viewModel.amount, '25')
    await chooseDay(viewModel.day, 1)
    await viewModel.submit()
    expect(viewModel.submitError.value).toBe(messageForCode('AUTO_CONTRIBUTION_EXISTS'))

    await type(viewModel.amount, '30')

    expect(viewModel.submitError.value).toBeNull()
  })

  it('does not send anything while the amount or the day is missing', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()

    // Both gates closed at once.
    const bothMissing = await viewModel.submit()

    expect(bothMissing).toBe(false)
    expect(dependencies.scheduleAutoContribution).not.toHaveBeenCalled()

    // A valid amount alone does not open the gate: the day is still missing.
    await type(viewModel.amount, '25')
    const dayMissing = await viewModel.submit()

    expect(dayMissing).toBe(false)
    expect(dependencies.scheduleAutoContribution).not.toHaveBeenCalled()

    // A chosen day alone does not open the gate: 0 € is not a valid amount.
    await chooseDay(viewModel.day, 1)
    await type(viewModel.amount, '0')
    const amountInvalid = await viewModel.submit()

    expect(amountInvalid).toBe(false)
    expect(dependencies.scheduleAutoContribution).not.toHaveBeenCalled()
  })

  it('prefills «25,00», «Cada mes» and day 1 with «Desar» when editing (US-41, AC-4)', async () => {
    const { viewModel } = setUpEditing()

    await viewModel.load()

    expect(viewModel.amount.value).toBe('25,00')
    expect(viewModel.frequency.value).toBe('monthly')
    expect(viewModel.day.value).toBe(1)
    expect(viewModel.isEditing.value).toBe(true)
    expect(viewModel.submitLabel.value).toBe('Desar')
    expect(viewModel.loadError.value).toBeNull()
  })

  it('keeps a prefilled weekly day 3, which the frequency reset would otherwise wipe (US-41, AC-4)', async () => {
    // The prefill writes the frequency (which clears the day) and the day back-to-back, with no
    // tick in between: the sync watcher has already run, so what lands last is the plan's day.
    const weeklyPlan: AutoContribution = {
      ...scheduled,
      frequency: 'weekly',
      day: 3,
      nextDate: '2026-12-02T00:00:00+01:00',
    }
    const { viewModel } = setUpEditing({
      getAutoContribution: vi.fn((_potId: string) => Promise.resolve(weeklyPlan)),
    })

    await viewModel.load()

    expect(viewModel.frequency.value).toBe('weekly')
    expect(viewModel.day.value).toBe(3)
    expect(viewModel.canSubmit.value).toBe(true)

    // Still there after every queued effect has run: nothing wipes it a tick later.
    await nextTick()
    expect(viewModel.day.value).toBe(3)
  })

  it('shows the generic error and an empty form when the pot has no plan to edit (US-41, AC-4)', async () => {
    const { viewModel } = setUpEditing({
      getAutoContribution: vi.fn((_potId: string) => Promise.resolve(null)),
    })

    await viewModel.load()

    expect(viewModel.loadError.value).toBe(messageForCode('AUTO_CONTRIBUTION_NOT_FOUND'))
    expect(viewModel.amount.value).toBe('')
    expect(viewModel.frequency.value).toBe('monthly')
    expect(viewModel.day.value).toBeNull()
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('saving an edit calls the edit endpoint and shows «Aportació automàtica actualitzada.» then goes back to the pot (US-41, AC-4)', async () => {
    const { viewModel, dependencies } = setUpEditing()
    await viewModel.load()
    await type(viewModel.amount, '40')

    const sent = await viewModel.submit()

    expect(sent).toBe(true)
    expect(dependencies.editAutoContribution).toHaveBeenCalledWith('pot-01', {
      amount: 4000,
      frequency: 'monthly',
      day: 1,
    })
    expect(dependencies.scheduleAutoContribution).not.toHaveBeenCalled()
    expect(viewModel.confirmation.value).toBe('Aportació automàtica actualitzada.')
    expect(dependencies.wait).toHaveBeenCalledWith(1500)
    expect(dependencies.goToPot).toHaveBeenCalledOnce()
    expect(viewModel.isSubmitting.value).toBe(false)
  })

  it('keeps the prefilled form when saving the edit fails (US-41, AC-4)', async () => {
    const { viewModel, dependencies } = setUpEditing({
      editAutoContribution: vi.fn(() => Promise.reject({ code: 'INTERNAL_ERROR', message: 'x' })),
    })
    await viewModel.load()
    await type(viewModel.amount, '40')

    const sent = await viewModel.submit()

    expect(sent).toBe(false)
    expect(viewModel.submitError.value).toBe(messageForCode('INTERNAL_ERROR'))
    expect(viewModel.confirmation.value).toBeNull()
    expect(viewModel.amount.value).toBe('40')
    expect(viewModel.day.value).toBe(1)
    expect(dependencies.wait).not.toHaveBeenCalled()
    expect(dependencies.goToPot).not.toHaveBeenCalled()
  })

  it('names the in-flight button after the job in hand: «Enviant…» to schedule, «Desant…» to save (Q9)', async () => {
    const { viewModel: creating } = setUp()
    await creating.load()
    await type(creating.amount, '25')
    await chooseDay(creating.day, 1)
    expect(creating.buttonLabel.value).toBe('Programar')

    const { viewModel: editing } = setUpEditing()
    await editing.load()
    await type(editing.amount, '40')
    expect(editing.buttonLabel.value).toBe('Desar')

    // While the request flies the button says what it is doing, in the words of its job.
    const inFlight = editing.submit()
    expect(editing.submittingLabel.value).toBe('Desant…')
    expect(editing.buttonLabel.value).toBe('Desant…')
    await inFlight
  })

  it('switching to edit reopens the form on the saved plan, and back to create empties it (Q9)', async () => {
    const { viewModel, dependencies } = setUp({
      getAutoContribution: vi.fn((_potId: string) => Promise.resolve(scheduled)),
    })
    await viewModel.load()
    await type(viewModel.amount, '30')
    await chooseDay(viewModel.day, 7)

    await viewModel.setMode('edit')

    expect(viewModel.isEditing.value).toBe(true)
    expect(viewModel.amount.value).toBe('25,00')
    expect(viewModel.day.value).toBe(1)

    await viewModel.setMode('create')

    expect(viewModel.isEditing.value).toBe(false)
    expect(viewModel.amount.value).toBe('')
    expect(viewModel.day.value).toBeNull()
    expect(dependencies.getAutoContribution).toHaveBeenCalledTimes(1)
  })

  it('drops a prefill that lands after the form went back to create (sec S1)', async () => {
    let answerPlan!: (plan: AutoContribution | null) => void
    const { viewModel, dependencies } = setUpEditing({
      getAutoContribution: vi.fn(
        (_potId: string) =>
          new Promise<AutoContribution | null>((resolve) => {
            answerPlan = resolve
          }),
      ),
    })

    const editLoad = viewModel.load()
    // Give the load time to reach the plan request, which stays pending (a slow server).
    await new Promise((resolve) => setTimeout(resolve, 0))

    // edit → create while the prefill of the edit form is still on its way.
    await viewModel.setMode('create')

    answerPlan(scheduled)
    await editLoad

    // The plan of the edit form never lands in the create form...
    expect(viewModel.amount.value).toBe('')
    expect(viewModel.day.value).toBeNull()
    expect(viewModel.frequency.value).toBe('monthly')

    // ...so what the person types is scheduled, not saved over the plan they left.
    await type(viewModel.amount, '30')
    await chooseDay(viewModel.day, 7)
    await viewModel.submit()

    expect(dependencies.scheduleAutoContribution).toHaveBeenCalledOnce()
    expect(dependencies.editAutoContribution).not.toHaveBeenCalled()
  })

  it('stays in create mode with «Programar» unless it is told to edit (US-41, AC-4 regression guard)', async () => {
    const { viewModel, dependencies } = setUp()

    await viewModel.load()

    expect(viewModel.isEditing.value).toBe(false)
    expect(viewModel.submitLabel.value).toBe('Programar')
    expect(viewModel.amount.value).toBe('')
    expect(dependencies.getAutoContribution).not.toHaveBeenCalled()
  })
})
