// @vitest-environment jsdom
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { AutoContribution, Pot, PotMember } from '@/models/pot'
import { getAutoContribution, getPotMovements, getPots, leavePot } from '@/services/pots/potsService'
import PotView from './PotView.vue'

// The view is thin over usePotViewModel, so the services it talks to are mocked and
// the real viewmodel runs: mount triggers `load` onMounted (US-20, US-21, US-32).
vi.mock('@/services/pots/potsService', () => ({
  getPots: vi.fn(),
  getPotMovements: vi.fn(),
  getAutoContribution: vi.fn(),
  leavePot: vi.fn(),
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

// The fixture of the mockup US-21-programada: «25,00 € cada mes», next on 1 December.
const monthly: AutoContribution = {
  potId: 'pot-01',
  amount: 2500,
  frequency: 'monthly',
  day: 1,
  status: 'active',
  pausedReason: null,
  nextDate: '2026-12-01T00:00:00+01:00',
}

beforeEach(() => {
  vi.mocked(getPots).mockReset()
  vi.mocked(getPotMovements).mockReset()
  vi.mocked(leavePot).mockReset()
  vi.mocked(getAutoContribution).mockReset()
  vi.mocked(getPotMovements).mockResolvedValue([])
  // Most tests only care about the pot itself: no plan scheduled unless stated.
  vi.mocked(getAutoContribution).mockResolvedValue(null)
})

async function mountView(pot: Pot, autoContribution: AutoContribution | null = null) {
  vi.mocked(getPots).mockResolvedValue({ items: [pot], invitations: [] })
  vi.mocked(getAutoContribution).mockResolvedValue(autoContribution)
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

/** The card's link to the form, only present while no plan is scheduled. */
function cardLink(wrapper: Awaited<ReturnType<typeof mountView>>['wrapper']) {
  return wrapper
    .findAllComponents(RouterLinkStub)
    .find((link) => link.text().includes('Aportació automàtica'))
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

  it('AUP-01: with no plan the whole card invites to program one and opens the form (US-21 criteri 1)', async () => {
    const { wrapper } = await mountView(vacances)

    const card = wrapper.find('.auto-card')
    expect(card.text()).toContain('Aportació automàtica')
    expect(card.text()).toContain("Encara no n'has programat cap.")
    expect(card.find('.chevron').exists()).toBe(true)
    expect(cardLink(wrapper)?.props('to')).toEqual({ name: 'auto-contribution', params: { potId: 'pot-01' } })
  })

  it('AUP-05: a running plan paints its amount, its next day and the «Activa» badge, with no link (US-21 criteri 3)', async () => {
    const { wrapper } = await mountView(vacances, monthly)

    const card = wrapper.find('.auto-card')
    expect(card.find('.line').text()).toContain('25,00\u00A0€')
    expect(card.find('.line').text()).toContain('cada mes')
    expect(card.find('.sub').text()).toBe('El dia 1 · propera: 1 de des.')
    expect(card.find('.badge').text()).toBe('Activa')
    // Green pill, the same one the mockup paints for a running plan.
    expect(card.find('.badge').classes()).toContain('active')
    // US-41 adds the actions: until then the card only shows the plan (no link, no chevron).
    expect(cardLink(wrapper)).toBeUndefined()
    expect(card.find('.chevron').exists()).toBe(false)
  })

  it('AUP-08: a plan paused by the reached goal says «Pausada» and «Objectiu assolit» (US-21 criteri 8)', async () => {
    const { wrapper } = await mountView(vacances, {
      ...monthly,
      status: 'paused',
      pausedReason: 'goal_achieved',
      nextDate: null,
    })

    const card = wrapper.find('.auto-card')
    expect(card.find('.badge').text()).toBe('Pausada')
    expect(card.find('.badge').classes()).toContain('paused')
    expect(card.find('.sub').text()).toBe('Objectiu assolit')
  })

  it('paints no badge and no line while the plan is paused by the person (that state is US-41 T41.2)', async () => {
    const { wrapper } = await mountView(vacances, {
      ...monthly,
      status: 'paused',
      pausedReason: 'user',
      nextDate: null,
    })

    const card = wrapper.find('.auto-card')
    expect(card.find('.badge').exists()).toBe(false)
    expect(card.find('.sub').exists()).toBe(false)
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

  it('P187: a shared pot has no «Aportació automàtica» card', async () => {
    const { wrapper } = await mountView(lisboa)

    expect(wrapper.find('.auto-card').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Aportació automàtica')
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
    vi.mocked(leavePot).mockResolvedValue({ balance: 382521, movement: null, xp: { changes: [], total: 0, level: 1, levelUp: false } })
    const { wrapper, router } = await mountView(lisboa)
    await wrapper.get('.leave').trigger('click')

    await wrapper.get('[role="dialog"] .confirm').trigger('click')
    await flushPromises()

    expect(vi.mocked(leavePot)).toHaveBeenCalledWith('pot-04')
    expect(router.currentRoute.value.name).toBe('pots')
  })
})
