// @vitest-environment jsdom
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AutoContribution, Pot } from '@/models/pot'
import { getAutoContribution, getPotMovements, getPots } from '@/services/pots/potsService'
import PotView from './PotView.vue'

// The view is thin over usePotViewModel, so the services it talks to are mocked and
// the real viewmodel runs: mount triggers `load` onMounted (US-20, US-21).
vi.mock('@/services/pots/potsService', () => ({
  getPots: vi.fn(),
  getPotMovements: vi.fn(),
  getAutoContribution: vi.fn(),
}))

const vacances: Pot = {
  id: 'pot-01',
  name: 'Vacances',
  balance: 15000,
  target: 100000,
  color: 'blue',
  percentage: 15,
  goalStatus: 'in_progress',
}
const emergencies: Pot = {
  id: 'pot-02',
  name: 'Emergències',
  balance: 42000,
  target: null,
  color: 'blue',
  percentage: null,
  goalStatus: null,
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
  vi.mocked(getAutoContribution).mockReset()
  vi.mocked(getPotMovements).mockResolvedValue([])
  // Most tests only care about the pot itself: no plan scheduled unless stated.
  vi.mocked(getAutoContribution).mockResolvedValue(null)
})

async function mountView(pot: Pot, autoContribution: AutoContribution | null = null): Promise<VueWrapper> {
  vi.mocked(getPots).mockResolvedValue([pot])
  vi.mocked(getAutoContribution).mockResolvedValue(autoContribution)
  const wrapper = mount(PotView, {
    props: { potId: pot.id },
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

/** The card's link to the form, only present while no plan is scheduled. */
function cardLink(wrapper: VueWrapper) {
  return wrapper
    .findAllComponents(RouterLinkStub)
    .find((link) => link.text().includes('Aportació automàtica'))
}

describe('PotView', () => {
  it('shows the goal progress for a pot with a target (OP-01)', async () => {
    const wrapper = await mountView(vacances)

    expect(wrapper.find('[role="progressbar"]').exists()).toBe(true)
    expect(wrapper.find('.progress-percent').text()).toContain('15\u00A0%')
    expect(wrapper.text()).toContain('Objectiu:')
    expect(wrapper.text()).toContain('Aportar')
  })

  it('shows no progress for a pot without a target, but keeps «Aportar» (OP-02)', async () => {
    const wrapper = await mountView(emergencies)

    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
    expect(wrapper.find('.progress-percent').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Objectiu:')
    expect(wrapper.text()).toContain('Aportar')
  })

  it('AUP-01: with no plan the whole card invites to program one and opens the form (US-21 criteri 1)', async () => {
    const wrapper = await mountView(vacances)

    const card = wrapper.find('.auto-card')
    expect(card.text()).toContain('Aportació automàtica')
    expect(card.text()).toContain("Encara no n'has programat cap.")
    expect(card.find('.chevron').exists()).toBe(true)
    expect(cardLink(wrapper)?.props('to')).toEqual({ name: 'auto-contribution', params: { potId: 'pot-01' } })
  })

  it('AUP-05: a running plan paints its amount, its next day and the «Activa» badge, with no link (US-21 criteri 3)', async () => {
    const wrapper = await mountView(vacances, monthly)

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
    const wrapper = await mountView(vacances, {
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

  it('shows a plan paused by the user with «Pausada» and its day, without a next date (US-41-pausada display)', async () => {
    const wrapper = await mountView(vacances, {
      ...monthly,
      status: 'paused',
      pausedReason: 'user',
      nextDate: null,
    })

    const card = wrapper.find('.auto-card')
    expect(card.find('.badge').text()).toBe('Pausada')
    // nextDate is null while paused, so no «propera:» is announced.
    expect(card.find('.sub').text()).toBe('El dia 1')
  })
})
