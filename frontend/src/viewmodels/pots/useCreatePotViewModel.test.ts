import { describe, expect, it, vi, type Mock } from 'vitest'
import { nextTick } from 'vue'
import { AMOUNT_FORMAT_MESSAGE, messageForCode } from '@/models/errorMessages'
import { MAX_POT_MEMBERS, type CreatePotRequest, type PotCreated } from '@/models/pot'
import type { UserSummary } from '@/models/user'
import type { XpChanges, XpEntry } from '@/models/xp'
import { useCreatePotViewModel, type CreatePotDependencies } from './useCreatePotViewModel'

const alicia: UserSummary = { id: 'usr-03', name: 'Alicia', username: 'aliciaa415' }
const huabin: UserSummary = { id: 'usr-04', name: 'Huabin', username: '123huabin123' }
const izan: UserSummary = { id: 'usr-05', name: 'Izan', username: 'izanfarreny47' }
const jiajun: UserSummary = { id: 'usr-06', name: 'Jiajun', username: 'yayuuun' }
const junhao: UserSummary = { id: 'usr-07', name: 'Junhao', username: 'junhaozhang' }
const found = [alicia, huabin, izan, jiajun, junhao]

const firstPotXp: XpEntry = {
  id: 'xp-01',
  amount: 50,
  type: 'gain',
  reason: 'first_pot',
  concept: 'Primera guardiola',
  date: '2026-11-03T10:00:00+01:00',
}
const created: PotCreated = {
  pot: {
    id: 'pot-04',
    name: 'Viatge',
    balance: 0,
    target: 30000,
    color: 'teal',
    shared: false,
    isCreator: true,
    myContribution: null,
    members: null,
  },
  xp: { changes: [firstPotXp], total: 50, level: 1, levelUp: false },
}

function setUp(overrides: Partial<CreatePotDependencies> = {}) {
  const dependencies = {
    createPot: vi.fn((_request: CreatePotRequest) => Promise.resolve(created)),
    goToPots: vi.fn(() => Promise.resolve()),
    searchUsers: vi.fn((_q: string) => Promise.resolve(found)),
    wait: vi.fn(() => Promise.resolve()),
    showXpAnswer: vi.fn((_answer: XpChanges, _generation: number) => undefined),
    ...overrides,
  }
  return { viewModel: useCreatePotViewModel(dependencies), dependencies }
}

async function type(field: { value: string }, text: string): Promise<void> {
  field.value = text
  await nextTick()
}

/** Types in «Convidar» and lets the 250 ms pause and the answer go by. */
async function searchFor(
  viewModel: ReturnType<typeof useCreatePotViewModel>,
  text: string,
): Promise<void> {
  viewModel.query.value = text
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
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

  it('sends a shared pot with «shared» and the invited ids, and a normal one with none of those keys', async () => {
    const { viewModel, dependencies } = setUp()
    await type(viewModel.name, 'Viatge')
    await type(viewModel.target, '300')
    viewModel.color.value = 'teal'
    viewModel.isShared.value = true
    viewModel.pick(alicia)
    viewModel.pick(izan)
    await nextTick()

    await viewModel.submit()

    expect(dependencies.createPot).toHaveBeenCalledWith({
      name: 'Viatge',
      target: 30000,
      color: 'teal',
      shared: true,
      inviteeIds: ['usr-03', 'usr-05'],
    })

    const normal = setUp()
    await type(normal.viewModel.name, 'Fons')
    await normal.viewModel.submit()

    const createPot = normal.dependencies.createPot as Mock<(request: CreatePotRequest) => Promise<PotCreated>>
    expect(Object.keys(createPot.mock.calls[0][0])).toEqual(['name', 'target', 'color'])
  })

  it('US-32 / P179: a shared pot with nobody invited keeps «Crear» off and says «Convida almenys una persona.»', async () => {
    const { viewModel, dependencies } = setUp()
    await type(viewModel.name, 'Viatge')

    viewModel.isShared.value = true
    await nextTick()

    expect(viewModel.inviteError.value).toBe('Convida almenys una persona.')
    expect(viewModel.canSubmit.value).toBe(false)
    expect(await viewModel.submit()).toBe(false)
    expect(dependencies.createPot).not.toHaveBeenCalled()

    viewModel.pick(alicia)

    expect(viewModel.inviteError.value).toBeNull()
    expect(viewModel.canSubmit.value).toBe(true)
  })

  it('drops the invitees when «Compartida» is turned off, so a normal pot never carries them', async () => {
    const { viewModel } = setUp()
    await type(viewModel.name, 'Viatge')
    viewModel.isShared.value = true
    await nextTick()
    viewModel.pick(alicia)
    await searchFor(viewModel, 'iza')

    viewModel.isShared.value = false
    await nextTick()

    expect(viewModel.invitees.value).toEqual([])
    expect(viewModel.query.value).toBe('')
    expect(viewModel.results.value).toEqual([])
    expect(viewModel.inviteError.value).toBeNull()
  })

  it('invites each person once and stops at four, because the fifth member is who creates the pot', async () => {
    const { viewModel } = setUp()
    viewModel.isShared.value = true
    await nextTick()

    viewModel.pick(alicia)
    viewModel.pick(alicia)
    expect(viewModel.invitees.value).toEqual([alicia])
    expect(viewModel.isPicked(alicia.id)).toBe(true)

    viewModel.pick(huabin)
    viewModel.pick(izan)
    viewModel.pick(jiajun)

    expect(viewModel.invitees.value).toHaveLength(MAX_POT_MEMBERS - 1)
    expect(viewModel.isMembersFull.value).toBe(true)

    viewModel.pick(junhao)
    expect(viewModel.invitees.value.map((user) => user.id)).toEqual(['usr-03', 'usr-04', 'usr-05', 'usr-06'])

    viewModel.removeInvitee(huabin.id)
    expect(viewModel.isPicked(huabin.id)).toBe(false)
    expect(viewModel.isMembersFull.value).toBe(false)
  })

  it('searches after a short pause, and only while the pot is shared', async () => {
    const { viewModel, dependencies } = setUp()

    await searchFor(viewModel, 'a')
    expect(dependencies.searchUsers).not.toHaveBeenCalled()
    expect(viewModel.results.value).toEqual([])

    viewModel.isShared.value = true
    await nextTick()
    await searchFor(viewModel, 'izan')

    expect(dependencies.wait).toHaveBeenCalledWith(250)
    expect(dependencies.searchUsers).toHaveBeenLastCalledWith('izan')
    expect(viewModel.results.value).toEqual(found)
    expect(viewModel.hasLoaded.value).toBe(true)
  })

  it('drops an answer that arrives after a newer one, so the list matches what is typed', async () => {
    let answerOld: (users: UserSummary[]) => void = () => undefined
    const searchUsers = vi
      .fn<(q: string) => Promise<UserSummary[]>>()
      .mockImplementationOnce(() => new Promise((resolve) => (answerOld = resolve)))
      .mockImplementationOnce(() => Promise.resolve([huabin]))
    const { viewModel } = setUp({ searchUsers })
    viewModel.isShared.value = true
    await nextTick()

    await searchFor(viewModel, 'a') // its answer never arrives yet
    await searchFor(viewModel, 'huabin')
    expect(viewModel.results.value).toEqual([huabin])

    answerOld(found)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(viewModel.results.value).toEqual([huabin])
  })

  it('shows «Màxim 5 membres» under the invite area when the backend answers TOO_MANY_MEMBERS', async () => {
    const { viewModel } = setUp({
      createPot: vi.fn(() => Promise.reject({ code: 'TOO_MANY_MEMBERS', message: 'x' })),
    })
    await type(viewModel.name, 'Viatge')
    viewModel.isShared.value = true
    viewModel.pick(alicia)
    await nextTick()

    await viewModel.submit()

    expect(viewModel.inviteError.value).toBe('Màxim 5 membres')
    expect(viewModel.submitError.value).toBeNull()

    viewModel.pick(huabin)
    await nextTick()
    expect(viewModel.inviteError.value).toBeNull()
  })

  it('shows the generic validation text under the invite area for INVALID_INVITEES (§23.10)', async () => {
    const { viewModel } = setUp({
      createPot: vi.fn(() => Promise.reject({ code: 'INVALID_INVITEES', message: 'x' })),
    })
    await type(viewModel.name, 'Viatge')
    viewModel.isShared.value = true
    viewModel.pick(alicia)
    await nextTick()

    await viewModel.submit()

    expect(viewModel.inviteError.value).toBe(messageForCode('VALIDATION_ERROR'))
    expect(viewModel.submitError.value).toBeNull()
    expect(viewModel.invitees.value).toEqual([alicia])
  })
})
