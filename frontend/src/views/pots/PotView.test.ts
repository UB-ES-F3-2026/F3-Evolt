// @vitest-environment jsdom
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { Pot, PotMember } from '@/models/pot'
import { getPotMovements, getPots, leavePot } from '@/services/pots/potsService'
import PotView from './PotView.vue'

// The view is thin over usePotViewModel, so the services it talks to are mocked and
// the real viewmodel runs: mount triggers `load` onMounted (US-20).
vi.mock('@/services/pots/potsService', () => ({ getPots: vi.fn(), getPotMovements: vi.fn(), leavePot: vi.fn() }))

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
const emergencies: Pot = {
  id: 'pot-02',
  name: 'Emergències',
  balance: 42000,
  target: null,
  color: 'blue',
  percentage: null,
  goalStatus: null,
  shared: false,
  isCreator: true,
  myContribution: null,
  members: null,
}
const members: PotMember[] = [
  {
    user: { id: 'usr-05', name: 'Izan', username: 'izanfarreny47' },
    status: 'member',
    contributed: 15000,
    isCreator: true,
    isMe: false,
  },
  { user: { id: 'usr-01', name: 'Usuari demo', username: 'demo' }, status: 'member', contributed: 20000, isCreator: false, isMe: true },
  {
    user: { id: 'usr-08', name: 'Martí', username: 'sudo-itramplay' },
    status: 'pending',
    contributed: 0,
    isCreator: false,
    isMe: false,
  },
]
// Someone else's shared pot: the only kind that can be left (US-32 criterion 8).
const lisboa: Pot = {
  id: 'pot-04',
  name: 'Viatge a Lisboa',
  balance: 45000,
  target: 120000,
  color: 'teal',
  percentage: 38,
  goalStatus: 'in_progress',
  shared: true,
  isCreator: false,
  myContribution: 20000,
  members,
}

function makeRouter(): Router {
  const empty = { template: '<div />' }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: empty },
      { path: '/guardioles', name: 'pots', component: empty },
      { path: '/guardioles/:potId', name: 'pot', component: empty },
      { path: '/guardioles/:potId/aportar', name: 'contribute', component: empty },
      { path: '/guardioles/:potId/retirar', name: 'withdraw', component: empty },
    ],
  })
}

beforeEach(() => {
  vi.mocked(getPots).mockReset()
  vi.mocked(getPotMovements).mockReset()
  vi.mocked(leavePot).mockReset()
  vi.mocked(getPotMovements).mockResolvedValue([])
})

async function mountView(pot: Pot): Promise<{ wrapper: VueWrapper; router: Router }> {
  vi.mocked(getPots).mockResolvedValue({ items: [pot], invitations: [] })
  const router = makeRouter()
  await router.push(`/guardioles/${pot.id}`)
  await router.isReady()
  const wrapper = mount(PotView, {
    props: { potId: pot.id },
    global: {
      plugins: [router],
      stubs: {
        // The shell only provides layout; its slot is what the view renders.
        AppShell: { template: '<div><slot /></div>' },
        RouterLink: RouterLinkStub,
      },
    },
  })
  await flushPromises()
  return { wrapper, router }
}

function plain(text: string): string {
  return text.replace(/[\u00a0\u202f]/g, ' ')
}

describe('PotView', () => {
  it('shows the goal progress for a pot with a target (OP-01)', async () => {
    const { wrapper } = await mountView(vacances)

    expect(wrapper.find('[role="progressbar"]').exists()).toBe(true)
    expect(wrapper.find('.progress-percent').text()).toContain('15\u00A0%')
    expect(wrapper.text()).toContain('Objectiu:')
    expect(wrapper.text()).toContain('Aportar')
    expect(wrapper.text()).toContain('Saldo de la guardiola')
  })

  it('shows no progress for a pot without a target, but keeps «Aportar» (OP-02)', async () => {
    const { wrapper } = await mountView(emergencies)

    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
    expect(wrapper.find('.progress-percent').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Objectiu:')
    expect(wrapper.text()).toContain('Aportar')
  })

  it('a normal pot has no «Aportacions», no «Abandonar» and keeps its label', async () => {
    const { wrapper } = await mountView(vacances)

    expect(wrapper.text()).not.toContain('Aportacions')
    expect(wrapper.find('.leave').exists()).toBe(false)
    expect(wrapper.text()).toContain('Saldo de la guardiola')
  })

  it('US-32 criteria 1 and 4: a shared pot shows «Total de la guardiola · Compartida» and one row per member', async () => {
    const { wrapper } = await mountView(lisboa)

    expect(wrapper.text()).toContain('Total de la guardiola · Compartida')
    expect(wrapper.text()).toContain('Aportacions')
    expect(wrapper.findAll('.member-row')).toHaveLength(members.length)
    expect(wrapper.text()).toContain('Jo')
    expect(wrapper.text()).toContain('Pendent')
    expect(plain(wrapper.text())).toContain('0,00 €')
    expect(plain(wrapper.text())).toContain('200,00 €')
  })

  it('US-32 criterion 8: whoever created the pot has no «Abandonar la guardiola»', async () => {
    const { wrapper } = await mountView({ ...lisboa, isCreator: true })

    expect(wrapper.find('.leave').exists()).toBe(false)
  })

  it('US-32 criterion 7: «Abandonar la guardiola» asks first, with the amount that goes back', async () => {
    const { wrapper } = await mountView(lisboa)

    await wrapper.get('.leave').trigger('click')

    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.text()).toContain('Abandonar la guardiola')
    expect(plain(dialog.text())).toContain(
      'Sortiràs de «Viatge a Lisboa» i els 200,00 € que hi has aportat tornaran al teu saldo principal.',
    )
    expect(vi.mocked(leavePot)).not.toHaveBeenCalled()
  })

  it('«Cancel·lar» closes the window without leaving the pot', async () => {
    const { wrapper } = await mountView(lisboa)
    await wrapper.get('.leave').trigger('click')

    await wrapper.get('[role="dialog"] .cancel').trigger('click')

    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(vi.mocked(leavePot)).not.toHaveBeenCalled()
  })

  it('US-32 criterion 7: «Abandonar» leaves the pot and goes back to the list', async () => {
    vi.mocked(leavePot).mockResolvedValue({ balance: 382521, movement: null })
    const { wrapper, router } = await mountView(lisboa)
    await wrapper.get('.leave').trigger('click')

    await wrapper.get('[role="dialog"] .confirm').trigger('click')
    await flushPromises()

    expect(vi.mocked(leavePot)).toHaveBeenCalledWith('pot-04')
    expect(router.currentRoute.value.name).toBe('pots')
  })
})
