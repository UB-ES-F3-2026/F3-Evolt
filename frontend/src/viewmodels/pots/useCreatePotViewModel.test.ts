import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { AMOUNT_FORMAT_MESSAGE, messageForCode } from '@/models/errorMessages'
import type { CreatePotRequest, PotCreated } from '@/models/pot'
import type { XpChanges, XpEntry } from '@/models/xp'
import { useCreatePotViewModel, type CreatePotDependencies } from './useCreatePotViewModel'

const firstPotXp: XpEntry = {
  id: 'xp-01',
  amount: 50,
  type: 'gain',
  reason: 'first_pot',
  concept: 'Primera guardiola',
  date: '2026-11-03T10:00:00+01:00',
}
const created: PotCreated = {
  pot: { id: 'pot-04', name: 'Viatge', balance: 0, target: 30000, color: 'teal' },
  xp: { changes: [firstPotXp], total: 50, level: 1, levelUp: false },
}

function setUp(overrides: Partial<CreatePotDependencies> = {}) {
  const dependencies = {
    createPot: vi.fn((_request: CreatePotRequest) => Promise.resolve(created)),
    goToPots: vi.fn(() => Promise.resolve()),
    showXpAnswer: vi.fn((_answer: XpChanges, _generation: number) => undefined),
    ...overrides,
  }
  return { viewModel: useCreatePotViewModel(dependencies), dependencies }
}

async function type(field: { value: string }, text: string): Promise<void> {
  field.value = text
  await nextTick()
}

describe('useCreatePotViewModel', () => {
  it('starts with "Crear" disabled but nothing in red, because nobody has made a mistake yet', () => {
    const { viewModel } = setUp()

    expect(viewModel.canSubmit.value).toBe(false)
    expect(viewModel.nameError.value).toBeNull()
    expect(viewModel.targetError.value).toBeNull()
    expect(viewModel.color.value).toBe('purple')
  })

  it('offers the six colours of the contract with their names', () => {
    const { viewModel } = setUp()

    expect(viewModel.colorOptions.map((option) => option.label)).toEqual([
      'Lila',
      'Blau',
      'Turquesa',
      'Taronja',
      'Rosa',
      'Groc',
    ])
  })

  it.each(['', '   '])('turns the name red when it is left as %j (US-17, criterion 4)', async (text) => {
    const { viewModel } = setUp()

    await type(viewModel.name, 'Viatge')
    await type(viewModel.name, text)

    expect(viewModel.nameError.value).toBe(messageForCode('INVALID_POT_NAME'))
    expect(viewModel.canSubmit.value).toBe(false)
  })

  it('turns the name red when it is left empty, so filling only the target shows why "Crear" is off', async () => {
    const { viewModel } = setUp()

    viewModel.touchName()
    await type(viewModel.target, '300')

    expect(viewModel.nameError.value).toBe(messageForCode('INVALID_POT_NAME'))
    expect(viewModel.canSubmit.value).toBe(false)
  })

  it.each([
    ['0', messageForCode('INVALID_TARGET')],
    ['0,00', messageForCode('INVALID_TARGET')],
    ['-5', messageForCode('INVALID_TARGET')],
    ['abc', AMOUNT_FORMAT_MESSAGE],
    ['300,555', AMOUNT_FORMAT_MESSAGE],
  ])('rejects the target %j with its reason and keeps "Crear" disabled', async (text, message) => {
    const { viewModel } = setUp()
    await type(viewModel.name, 'Viatge')

    await type(viewModel.target, text)

    expect(viewModel.targetError.value).toBe(message)
    expect(viewModel.canSubmit.value).toBe(false)
  })

  it('sends the name, the target in cents and the chosen colour, then opens the list', async () => {
    const { viewModel, dependencies } = setUp()
    await type(viewModel.name, 'Viatge')
    await type(viewModel.target, '300')
    viewModel.color.value = 'teal'

    const sent = await viewModel.submit()

    expect(sent).toBe(true)
    expect(dependencies.createPot).toHaveBeenCalledWith({ name: 'Viatge', target: 30000, color: 'teal' })
    expect(dependencies.goToPots).toHaveBeenCalledOnce()
  })

  it('XPP-01: forwards the «Primera guardiola» notice to showXpAnswer once it has gone to the list', async () => {
    const calls: string[] = []
    const { viewModel, dependencies } = setUp({
      goToPots: vi.fn(() => Promise.resolve(calls.push('goToPots'))),
      showXpAnswer: vi.fn(() => void calls.push('showXpAnswer')),
    })
    await type(viewModel.name, 'Viatge')

    await viewModel.submit()

    expect(dependencies.showXpAnswer).toHaveBeenCalledOnce()
    expect(dependencies.showXpAnswer).toHaveBeenCalledWith(created.xp, expect.any(Number))
    expect(calls).toEqual(['goToPots', 'showXpAnswer'])
  })

  it('US-24, criterion 4: forwards a level-up answer to showXpAnswer with the level and the total of the answer', async () => {
    const leveled: PotCreated = {
      ...created,
      xp: { changes: [firstPotXp], total: 160, level: 2, levelUp: true },
    }
    const { viewModel, dependencies } = setUp({ createPot: vi.fn(() => Promise.resolve(leveled)) })
    await type(viewModel.name, 'Viatge')

    await viewModel.submit()

    expect(dependencies.showXpAnswer).toHaveBeenCalledWith(leveled.xp, expect.any(Number))
  })

  it('XPP-01: a user who already had pots gets an empty answer', async () => {
    const { viewModel, dependencies } = setUp({
      createPot: vi.fn(() => Promise.resolve({ ...created, xp: { changes: [], total: 120, level: 2, levelUp: false } })),
    })
    await type(viewModel.name, 'Viatge')

    await viewModel.submit()

    expect(dependencies.showXpAnswer).toHaveBeenCalledWith(
      { changes: [], total: 120, level: 2, levelUp: false },
      expect.any(Number),
    )
  })

  it('XPP-01: forwards no answer to showXpAnswer when creating the pot fails', async () => {
    const { viewModel, dependencies } = setUp({
      createPot: vi.fn(() => Promise.reject({ code: 'NETWORK_ERROR', message: 'x' })),
    })
    await type(viewModel.name, 'Viatge')

    await viewModel.submit()

    expect(dependencies.showXpAnswer).not.toHaveBeenCalled()
  })

  it('creates a pot without target, with the default colour', async () => {
    const { viewModel, dependencies } = setUp()
    await type(viewModel.name, 'Fons')

    await viewModel.submit()

    expect(dependencies.createPot).toHaveBeenCalledWith({ name: 'Fons', target: null, color: 'purple' })
  })

  it('does not send anything while the form is not valid', async () => {
    const { viewModel, dependencies } = setUp()

    const sent = await viewModel.submit()

    expect(sent).toBe(false)
    expect(viewModel.nameError.value).toBe(messageForCode('INVALID_POT_NAME'))
    expect(dependencies.createPot).not.toHaveBeenCalled()
  })

  it('shows a name rejected by the backend under the name, until it changes', async () => {
    const { viewModel, dependencies } = setUp({
      createPot: vi.fn(() => Promise.reject({ code: 'INVALID_POT_NAME', message: 'x' })),
    })
    await type(viewModel.name, 'Viatge')

    await viewModel.submit()
    expect(viewModel.nameError.value).toBe(messageForCode('INVALID_POT_NAME'))
    expect(dependencies.goToPots).not.toHaveBeenCalled()

    await type(viewModel.name, 'Viatge a Roma')
    expect(viewModel.nameError.value).toBeNull()
  })

  it('keeps what was typed when the server fails, so the person only has to try again', async () => {
    const { viewModel, dependencies } = setUp({
      createPot: vi.fn(() => Promise.reject({ code: 'NETWORK_ERROR', message: 'x' })),
    })
    await type(viewModel.name, 'Viatge')
    await type(viewModel.target, '300')

    await viewModel.submit()

    expect(viewModel.submitError.value).toBe(messageForCode('NETWORK_ERROR'))
    expect(viewModel.name.value).toBe('Viatge')
    expect(viewModel.target.value).toBe('300')
    expect(viewModel.canSubmit.value).toBe(true)
    expect(dependencies.goToPots).not.toHaveBeenCalled()
  })

  it('disables "Crear" while the pot is being created', async () => {
    let finish!: (result: PotCreated) => void
    const { viewModel } = setUp({
      createPot: vi.fn(() => new Promise<PotCreated>((resolve) => (finish = resolve))),
    })
    await type(viewModel.name, 'Viatge')

    const sending = viewModel.submit()
    expect(viewModel.isSubmitting.value).toBe(true)
    expect(viewModel.canSubmit.value).toBe(false)

    finish(created)
    await sending
    expect(viewModel.isSubmitting.value).toBe(false)
  })
})
