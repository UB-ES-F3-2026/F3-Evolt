import { beforeEach, describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import type { Pot, PotInvitation } from '@/models/pot'
import { acceptInvitation, getPots, rejectInvitation } from '@/services/pots/potsService'
import { usePotsViewModel } from './usePotsViewModel'

vi.mock('@/services/pots/potsService', () => ({
  getPots: vi.fn(),
  acceptInvitation: vi.fn(),
  rejectInvitation: vi.fn(),
}))

const pots: Pot[] = [
  {
    id: 'pot-01',
    name: 'Vacances',
    balance: 15000,
    target: 100000,
    color: 'blue',
    shared: false,
    isCreator: true,
    myContribution: null,
    members: null,
  },
  {
    id: 'pot-02',
    name: 'Emergències',
    balance: 10000,
    target: null,
    color: 'orange',
    shared: false,
    isCreator: true,
    myContribution: null,
    members: null,
  },
]

/** The card the invited person sees on top of «Guardioles» (docs/api.md §23.4). */
const invitation: PotInvitation = {
  potId: 'pot-04',
  name: 'Viatge a Lisboa',
  target: 120000,
  color: 'teal',
  from: { id: 'usr-04', name: 'Huabin', username: '123huabin123' },
  date: '2026-11-30T10:00:00+01:00',
}

beforeEach(() => {
  vi.mocked(getPots).mockReset()
  vi.mocked(acceptInvitation).mockReset()
  vi.mocked(rejectInvitation).mockReset()
})

describe('usePotsViewModel', () => {
  it('starts loading, so the empty state never shows before the first answer', () => {
    const viewModel = usePotsViewModel()

    expect(viewModel.isLoading.value).toBe(true)
    expect(viewModel.isEmpty.value).toBe(false)
    expect(viewModel.error.value).toBeNull()
  })

  it('lists the pots in the order the API sends them', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: pots, invitations: [] })
    const viewModel = usePotsViewModel()

    await viewModel.load()

    expect(viewModel.pots.value).toEqual(pots)
    expect(viewModel.invitations.value).toEqual([])
    expect(viewModel.isEmpty.value).toBe(false)
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('US-32 criterion 2: keeps the invitations apart from the pots', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: pots, invitations: [invitation] })
    const viewModel = usePotsViewModel()

    await viewModel.load()

    expect(viewModel.invitations.value).toEqual([invitation])
    expect(viewModel.pots.value).toHaveLength(2)
  })

  it('US-32 criterion 2: an invitation to answer is not the empty state', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: [], invitations: [invitation] })
    const viewModel = usePotsViewModel()

    await viewModel.load()

    expect(viewModel.isEmpty.value).toBe(false)
  })

  it('is empty when the user has no pots and no invitations (US-17, criterion 2)', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: [], invitations: [] })
    const viewModel = usePotsViewModel()

    await viewModel.load()

    expect(viewModel.isEmpty.value).toBe(true)
  })

  it('shows the shared message for the error code, and is not empty then', async () => {
    vi.mocked(getPots).mockRejectedValue({ code: 'NETWORK_ERROR', message: 'x' })
    const viewModel = usePotsViewModel()

    await viewModel.load()

    expect(viewModel.error.value).toBe(messageForCode('NETWORK_ERROR'))
    expect(viewModel.isEmpty.value).toBe(false)
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('keeps the pots it had when a later load fails', async () => {
    vi.mocked(getPots)
      .mockResolvedValueOnce({ items: pots, invitations: [invitation] })
      .mockRejectedValueOnce({ code: 'NETWORK_ERROR', message: 'x' })
    const viewModel = usePotsViewModel()

    await viewModel.load()
    await viewModel.load()

    expect(viewModel.pots.value).toEqual(pots)
    expect(viewModel.invitations.value).toEqual([invitation])
    expect(viewModel.error.value).toBe(messageForCode('NETWORK_ERROR'))
  })

  it('clears the error when a later load works', async () => {
    vi.mocked(getPots)
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce({ items: pots, invitations: [] })
    const viewModel = usePotsViewModel()

    await viewModel.load()
    await viewModel.load()

    expect(viewModel.error.value).toBeNull()
    expect(viewModel.pots.value).toHaveLength(2)
  })

  it('US-32 criterion 3: accepting reads the page again, so the pot is in the list', async () => {
    vi.mocked(getPots)
      .mockResolvedValueOnce({ items: [], invitations: [invitation] })
      .mockResolvedValueOnce({ items: [pots[0]], invitations: [] })
    vi.mocked(acceptInvitation).mockResolvedValue({ ...pots[0], id: 'pot-04', name: 'Viatge a Lisboa' })
    const viewModel = usePotsViewModel()
    await viewModel.load()

    await viewModel.accept('pot-04')

    expect(acceptInvitation).toHaveBeenCalledWith('pot-04')
    expect(getPots).toHaveBeenCalledTimes(2)
    expect(viewModel.invitations.value).toEqual([])
    expect(viewModel.pots.value).toHaveLength(1)
    expect(viewModel.actionError.value).toBeNull()
    expect(viewModel.busyPotId.value).toBeNull()
  })

  it('US-32 criterion 3: rejecting takes the card away without reading the page again', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: pots, invitations: [invitation] })
    vi.mocked(rejectInvitation).mockResolvedValue(undefined)
    const viewModel = usePotsViewModel()
    await viewModel.load()

    await viewModel.reject('pot-04')

    expect(rejectInvitation).toHaveBeenCalledWith('pot-04')
    expect(getPots).toHaveBeenCalledTimes(1)
    expect(viewModel.invitations.value).toEqual([])
    expect(viewModel.pots.value).toEqual(pots)
    expect(viewModel.busyPotId.value).toBeNull()
  })

  it('GCP-13: an invitation that no longer exists says so and reads the page again', async () => {
    vi.mocked(getPots)
      .mockResolvedValueOnce({ items: [], invitations: [invitation] })
      .mockResolvedValueOnce({ items: [], invitations: [] })
    vi.mocked(acceptInvitation).mockRejectedValue({
      code: 'INVITATION_NOT_FOUND',
      message: 'Aquesta invitació ja no existeix.',
    })
    const viewModel = usePotsViewModel()
    await viewModel.load()

    await viewModel.accept('pot-04')

    expect(viewModel.actionError.value).toBe(messageForCode('INVITATION_NOT_FOUND'))
    expect(getPots).toHaveBeenCalledTimes(2)
    // The card of an invitation that no longer exists stops being offered.
    expect(viewModel.invitations.value).toEqual([])
    expect(viewModel.busyPotId.value).toBeNull()
  })

  it('GCP-13: the same for «Rebutjar»', async () => {
    vi.mocked(getPots)
      .mockResolvedValueOnce({ items: [], invitations: [invitation] })
      .mockResolvedValueOnce({ items: [], invitations: [] })
    vi.mocked(rejectInvitation).mockRejectedValue({
      code: 'INVITATION_NOT_FOUND',
      message: 'Aquesta invitació ja no existeix.',
    })
    const viewModel = usePotsViewModel()
    await viewModel.load()

    await viewModel.reject('pot-04')

    expect(viewModel.actionError.value).toBe(messageForCode('INVITATION_NOT_FOUND'))
    expect(getPots).toHaveBeenCalledTimes(2)
    expect(viewModel.invitations.value).toEqual([])
  })

  it('answers one invitation at a time: a second click waits for the first answer', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: [], invitations: [invitation, { ...invitation, potId: 'pot-05' }] })
    // Never settles, so the answer is still on its way when the second click arrives.
    vi.mocked(acceptInvitation).mockReturnValue(new Promise<Pot>(() => {}))
    const viewModel = usePotsViewModel()
    await viewModel.load()

    void viewModel.accept('pot-04')
    await viewModel.accept('pot-05')

    expect(viewModel.busyPotId.value).toBe('pot-04')
    expect(acceptInvitation).toHaveBeenCalledTimes(1)
  })

  it('US-32 criterion 10: a generic failure shows its text and keeps the card', async () => {
    vi.mocked(getPots).mockResolvedValue({ items: [], invitations: [invitation] })
    vi.mocked(acceptInvitation).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
    const viewModel = usePotsViewModel()
    await viewModel.load()

    await viewModel.accept('pot-04')

    expect(viewModel.actionError.value).toBe(messageForCode('INTERNAL_ERROR'))
    expect(getPots).toHaveBeenCalledTimes(1)
    expect(viewModel.invitations.value).toEqual([invitation])
    expect(viewModel.busyPotId.value).toBeNull()
  })
})
