// @vitest-environment jsdom
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import type { Pot, PotInvitation, PotsPage } from '@/models/pot'
import { acceptInvitation, getPots, rejectInvitation } from '@/services/pots/potsService'
import PotsView from './PotsView.vue'

// The view is thin over usePotsViewModel, so the service is mocked and the real
// viewmodel runs: mounting triggers `load` onMounted.
vi.mock('@/services/pots/potsService', () => ({
  getPots: vi.fn(),
  acceptInvitation: vi.fn(),
  rejectInvitation: vi.fn(),
}))

const vacances: Pot = {
  id: 'pot-01',
  name: 'Vacances',
  balance: 15000,
  target: 100000,
  color: 'blue',
  percentage: 15,
  goalStatus: 'in_progress',
  shared: false,
  isCreator: true,
  myContribution: null,
  members: null,
}

const lisboa: Pot = {
  id: 'pot-04',
  name: 'Viatge a Lisboa',
  balance: 0,
  target: 120000,
  color: 'teal',
  percentage: 0,
  goalStatus: 'in_progress',
  shared: true,
  isCreator: false,
  myContribution: 0,
  members: [],
}

/** The card of «Invitació de Huabin» (docs/api.md §23.4). */
const invitation: PotInvitation = {
  potId: 'pot-04',
  name: 'Viatge a Lisboa',
  target: 120000,
  color: 'teal',
  from: { id: 'usr-04', name: 'Huabin', username: '123huabin123' },
  date: '2026-11-30T10:00:00+01:00',
}

const onlyInvitation: PotsPage = { items: [], invitations: [invitation] }
const onlyPots: PotsPage = { items: [vacances], invitations: [] }
const nothing: PotsPage = { items: [], invitations: [] }

beforeEach(() => {
  vi.mocked(getPots).mockReset()
  vi.mocked(acceptInvitation).mockReset()
  vi.mocked(rejectInvitation).mockReset()
})

async function mountView(page: PotsPage): Promise<VueWrapper> {
  vi.mocked(getPots).mockResolvedValue(page)
  const wrapper = mount(PotsView, {
    global: {
      stubs: {
        // The shell only provides layout; its slot is what the view renders.
        AppShell: { template: '<div><slot /></div>' },
        RouterLink: RouterLinkStub,
      },
    },
  })
  await flushPromises()
  return wrapper
}

describe('PotsView', () => {
  it('US-32 criterion 2: shows the invitation card with who invites and the goal', async () => {
    const screen = await mountView(onlyInvitation)

    expect(screen.find('.invitations .invitation-card').exists()).toBe(true)
    expect(screen.find('.invitations .heading').text()).toBe('Invitació de Huabin')
    expect(screen.find('.invitations .name').text()).toBe('Viatge a Lisboa')
    expect(screen.find('.invitations .detail').text()).toMatch(/^Objectiu: 1\.200,00\s€ · Compartida$/)
  })

  it('US-32 criterion 2: an invitation to answer is not the empty state', async () => {
    const screen = await mountView(onlyInvitation)

    expect(screen.text()).not.toContain('Encara no tens cap guardiola')
    // The way to create one is still there, below the invitations.
    expect(screen.findAllComponents(RouterLinkStub).some((link) => link.props('to')?.name === 'create-pot')).toBe(true)
  })

  it('US-32 criterion 3: «Acceptar» sends the answer and the pot joins the list', async () => {
    vi.mocked(getPots)
      .mockResolvedValueOnce(onlyInvitation)
      .mockResolvedValueOnce({ items: [lisboa], invitations: [] })
    vi.mocked(acceptInvitation).mockResolvedValue(lisboa)
    const screen = mount(PotsView, {
      global: { stubs: { AppShell: { template: '<div><slot /></div>' }, RouterLink: RouterLinkStub } },
    })
    await flushPromises()

    await screen.find('.invitations .accept').trigger('click')
    await flushPromises()

    expect(acceptInvitation).toHaveBeenCalledWith('pot-04')
    expect(screen.find('.invitations').exists()).toBe(false)
    expect(screen.findAll('.pots .pot-row')).toHaveLength(1)
    // US-32 criterion 3: the accepted pot is marked as shared.
    expect(screen.find('.pots .badge-shared').text()).toBe('Compartida')
  })

  it('US-32 criterion 3: «Rebutjar» takes the invitation away, and the empty state is back', async () => {
    vi.mocked(getPots)
      .mockResolvedValueOnce(onlyInvitation)
      .mockResolvedValueOnce(nothing)
    vi.mocked(rejectInvitation).mockResolvedValue(undefined)
    const screen = mount(PotsView, {
      global: { stubs: { AppShell: { template: '<div><slot /></div>' }, RouterLink: RouterLinkStub } },
    })
    await flushPromises()

    await screen.find('.invitations .reject').trigger('click')
    await flushPromises()

    expect(rejectInvitation).toHaveBeenCalledWith('pot-04')
    expect(screen.find('.invitations').exists()).toBe(false)
    expect(screen.text()).toContain('Encara no tens cap guardiola')
  })

  it('US-32 criterion 10: the failure text goes under the invitation cards', async () => {
    vi.mocked(getPots)
      .mockResolvedValueOnce(onlyInvitation)
      .mockResolvedValueOnce(onlyInvitation)
    vi.mocked(acceptInvitation).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
    const screen = mount(PotsView, {
      global: { stubs: { AppShell: { template: '<div><slot /></div>' }, RouterLink: RouterLinkStub } },
    })
    await flushPromises()

    await screen.find('.invitations .accept').trigger('click')
    await flushPromises()

    const error = screen.find('.action-error')
    expect(error.text()).toBe(messageForCode('INTERNAL_ERROR'))
    expect(error.attributes('role')).toBe('alert')
    const cards = screen.find('.invitations').element
    // DOCUMENT_POSITION_FOLLOWING: the message comes after the cards.
    expect(cards.compareDocumentPosition(error.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // A failed answer leaves the invitation where it was.
    expect(screen.find('.invitations .invitation-card').exists()).toBe(true)
  })

  it('US-17: lists the pots with the same row as before when there is no invitation', async () => {
    const screen = await mountView(onlyPots)

    expect(screen.findAll('.pots .pot-row')).toHaveLength(1)
    expect(screen.text()).toContain('Vacances')
    expect(screen.find('.invitations').exists()).toBe(false)
    expect(screen.find('.action-error').exists()).toBe(false)
    expect(screen.text()).not.toContain('Encara no tens cap guardiola')
  })

  it('shows the invitation on top and the pots below', async () => {
    const screen = await mountView({ items: [vacances], invitations: [invitation] })

    expect(screen.find('.invitations .invitation-card').exists()).toBe(true)
    expect(screen.findAll('.pots .pot-row')).toHaveLength(1)
  })

  it('US-17 criterion 2: with nothing at all it shows the empty state and how to create one', async () => {
    const screen = await mountView(nothing)

    expect(screen.text()).toContain('Encara no tens cap guardiola')
    const create = screen.findAllComponents(RouterLinkStub).find((link) => link.props('to')?.name === 'create-pot')
    expect(create?.text()).toBe('Crear guardiola')
  })
})
