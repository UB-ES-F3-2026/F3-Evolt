// @vitest-environment jsdom
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { formatCents } from '@/models/money'
import type { AutoContribution, Pot, PotMember } from '@/models/pot'
import {
  deleteAutoContribution,
  getAutoContribution,
  getPotMovements,
  getPots,
  leavePot,
  pauseAutoContribution,
  resumeAutoContribution,
} from '@/services/pots/potsService'
import PotView from './PotView.vue'

// The view is thin over usePotViewModel, so the services it talks to are mocked and
// the real viewmodel runs: mount triggers `load` onMounted (US-20, US-21, US-32).
vi.mock('@/services/pots/potsService', () => ({
  getPots: vi.fn(),
  getPotMovements: vi.fn(),
  getAutoContribution: vi.fn(),
  leavePot: vi.fn(),
  pauseAutoContribution: vi.fn(),
  resumeAutoContribution: vi.fn(),
  deleteAutoContribution: vi.fn(),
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

// The plan of the mockup US-41-pausada: stopped by the person, so the server sends no next date.
const pausedByPerson: AutoContribution = {
  ...monthly,
  status: 'paused',
  pausedReason: 'user',
  nextDate: null,
}

beforeEach(() => {
  vi.mocked(getPots).mockReset()
  vi.mocked(getPotMovements).mockReset()
  vi.mocked(leavePot).mockReset()
  vi.mocked(getAutoContribution).mockReset()
  vi.mocked(pauseAutoContribution).mockReset()
  vi.mocked(resumeAutoContribution).mockReset()
  vi.mocked(deleteAutoContribution).mockReset()
  vi.mocked(getPotMovements).mockResolvedValue([])
  // Most tests only care about the pot itself: no plan scheduled unless stated.
  vi.mocked(getAutoContribution).mockResolvedValue(null)
})

async function mountView(
  pot: Pot,
  autoContribution: AutoContribution | null = null,
  attachToBody = false,
) {
  vi.mocked(getPots).mockResolvedValue({ items: [pot], invitations: [] })
  vi.mocked(getAutoContribution).mockResolvedValue(autoContribution)
  const router = makeRouter()
  await router.push(`/guardioles/${pot.id}`)
  await router.isReady()
  const wrapper = mount(PotView, {
    props: { potId: pot.id },
    // Only the tests that read the document's focus need the screen inside the page.
    ...(attachToBody ? { attachTo: document.body } : {}),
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
    // A plan card paints no link and no chevron; the actions row lives under it (US-41).
    expect(cardLink(wrapper)).toBeUndefined()
    expect(card.find('.chevron').exists()).toBe(false)
  })

  it('AC-1 GAP-01: an active plan carries «Pausar», «Editar» and an outlined red «Eliminar» (US-41)', async () => {
    const { wrapper } = await mountView(vacances, monthly)

    const card = wrapper.find('.auto-card')
    const buttons = card.findAll('button.action')
    expect(buttons.map((button) => button.text())).toEqual(['Pausar', 'Eliminar'])
    // «Eliminar» is red text on the same outlined box as the rest, never a solid red button.
    expect(buttons[1].classes()).toEqual(['action', 'danger'])
    expect(buttons[0].classes()).toEqual(['action'])

    // «Editar» opens the US-21 form in edit mode for this pot.
    const edit = wrapper.findAllComponents(RouterLinkStub).find((link) => link.text() === 'Editar')
    expect(edit?.props('to')).toEqual({
      name: 'auto-contribution',
      params: { potId: 'pot-01' },
      query: { mode: 'edit' },
    })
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

  it('AC-3 GAP-09: a plan paused by the reached goal also offers «Reprendre» (US-41)', async () => {
    const { wrapper } = await mountView(vacances, {
      ...monthly,
      status: 'paused',
      pausedReason: 'goal_achieved',
      nextDate: null,
    })

    const card = wrapper.find('.auto-card')
    expect(card.find('.badge').text()).toBe('Pausada')
    // Resume works for either pause reason, so the first action flips to «Reprendre».
    expect(card.findAll('button.action')[0].text()).toBe('Reprendre')
  })

  it('AC-2 GAP-02: a plan paused by the person paints «Pausada», the day line and «Reprendre» (US-41)', async () => {
    const { wrapper } = await mountView(vacances, pausedByPerson)

    const card = wrapper.find('.auto-card')
    expect(card.find('.badge').text()).toBe('Pausada')
    expect(card.find('.badge').classes()).toContain('paused')
    // The server sends no next date while paused: the line keeps the day, without «propera».
    expect(card.find('.sub').text()).toBe('El dia 1')
    expect(card.find('.sub').text()).not.toContain('propera')
    expect(card.findAll('button.action')[0].text()).toBe('Reprendre')
  })

  describe('«Eliminar» (US-41 AC-5)', () => {
    /** «Eliminar» on the plan card only opens the dialog; nothing is sent yet. */
    async function openDeleteDialog(): Promise<Awaited<ReturnType<typeof mountView>>['wrapper']> {
      const { wrapper } = await mountView(vacances, monthly)
      await wrapper.find('.auto-card button.danger').trigger('click')
      return wrapper
    }

    it('AC-5 GAP-06: it opens «Eliminar aportació automàtica» with the copy and both buttons', async () => {
      const wrapper = await openDeleteDialog()

      const dialog = wrapper.find('[role="dialog"]')
      expect(dialog.find('h2').text()).toBe('Eliminar aportació automàtica')
      expect(dialog.find('.message').text()).toBe(
        `Ja no es faran més aportacions de ${formatCents(2500)} a Vacances. Les que ja s'han fet es queden.`,
      )
      expect(dialog.find('button.cancel').text()).toBe('Cancel·lar')
      expect(dialog.find('button.confirm').text()).toBe('Eliminar')
      // Opening the question deletes nothing.
      expect(deleteAutoContribution).not.toHaveBeenCalled()
      wrapper.unmount()
    })

    it('AC-5 GAP-07: «Cancel·lar» closes it and the plan stays as it was', async () => {
      const wrapper = await openDeleteDialog()

      await wrapper.find('button.cancel').trigger('click')

      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
      expect(deleteAutoContribution).not.toHaveBeenCalled()
      expect(wrapper.find('.auto-card .badge').text()).toBe('Activa')
      wrapper.unmount()
    })

    it('AC-5 GAP-08: «Eliminar» deletes the plan and the card invites to program one', async () => {
      vi.mocked(deleteAutoContribution).mockResolvedValue(undefined)
      const wrapper = await openDeleteDialog()

      await wrapper.find('button.confirm').trigger('click')
      await flushPromises()

      expect(deleteAutoContribution).toHaveBeenCalledWith('pot-01')
      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
      // Back to the empty card, which is again the link to the form.
      expect(wrapper.find('.auto-card').text()).toContain("Encara no n'has programat cap.")
      expect(cardLink(wrapper)?.props('to')).toEqual({ name: 'auto-contribution', params: { potId: 'pot-01' } })
      wrapper.unmount()
    })

    it('AC-5: a failed delete keeps the dialog open with the red text and the plan untouched', async () => {
      vi.mocked(deleteAutoContribution).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
      const wrapper = await openDeleteDialog()

      await wrapper.find('button.confirm').trigger('click')
      await flushPromises()

      const dialog = wrapper.find('[role="dialog"]')
      expect(dialog.exists()).toBe(true)
      expect(dialog.find('[role="alert"]').text()).toBe("S'ha produït un error inesperat. Torna-ho a provar més tard.")
      expect(wrapper.find('.auto-card .badge').text()).toBe('Activa')
      wrapper.unmount()
    })
  })

  it('Q5: while a pause is in flight every control of the card waits, and comes back when it answers', async () => {
    let answer!: (plan: AutoContribution) => void
    vi.mocked(pauseAutoContribution).mockReturnValue(
      new Promise<AutoContribution>((resolve) => {
        answer = resolve
      }),
    )
    const { wrapper } = await mountView(vacances, monthly)

    await wrapper.find('.auto-card button.action').trigger('click')

    const card = wrapper.find('.auto-card')
    expect(card.findAll('button.action').every((button) => button.attributes('disabled') !== undefined)).toBe(true)
    // «Editar» is a real disabled button while the card waits: a link with aria-disabled could
    // still be activated from a screen reader's browse mode (ux F2).
    expect(card.findAll('button.action').map((button) => button.text())).toEqual(['Pausar', 'Editar', 'Eliminar'])
    expect(wrapper.findAllComponents(RouterLinkStub).find((link) => link.text() === 'Editar')).toBeUndefined()

    answer({ ...monthly, status: 'paused', pausedReason: 'user', nextDate: null })
    await flushPromises()

    expect(card.findAll('button.action').every((button) => button.attributes('disabled') === undefined)).toBe(true)
    // The card paints what the server answered, and it is usable again.
    expect(card.findAll('button.action').map((button) => button.text())).toEqual(['Reprendre', 'Eliminar'])
    expect(wrapper.findAllComponents(RouterLinkStub).find((link) => link.text() === 'Editar')?.props('to')).toEqual({
      name: 'auto-contribution',
      params: { potId: 'pot-01' },
      query: { mode: 'edit' },
    })
    wrapper.unmount()
  })

  it('Q5: while the delete is in flight the card behind the dialog waits too', async () => {
    let answer!: () => void
    vi.mocked(deleteAutoContribution).mockReturnValue(
      new Promise<void>((resolve) => {
        answer = resolve
      }),
    )
    const { wrapper } = await mountView(vacances, monthly)

    await wrapper.find('.auto-card button.danger').trigger('click')
    await wrapper.find('button.confirm').trigger('click')
    await flushPromises()

    const card = wrapper.find('.auto-card')
    expect(card.findAll('button.action').every((button) => button.attributes('disabled') !== undefined)).toBe(true)
    expect(wrapper.findAllComponents(RouterLinkStub).find((link) => link.text() === 'Editar')).toBeUndefined()

    answer()
    await flushPromises()
    wrapper.unmount()
  })

  it('ux F1: after a pause the focus goes back to the control that ran it, now «Reprendre»', async () => {
    let answer!: (plan: AutoContribution) => void
    vi.mocked(pauseAutoContribution).mockReturnValue(
      new Promise<AutoContribution>((resolve) => {
        answer = resolve
      }),
    )
    const { wrapper } = await mountView(vacances, monthly, true)

    const toggle = wrapper.find('.auto-card button.action')
    ;(toggle.element as HTMLElement).focus()
    await toggle.trigger('click')

    // A browser drops the focus of a control that becomes disabled: the page takes it.
    const behind = document.createElement('button')
    document.body.appendChild(behind)
    behind.focus()
    expect(document.activeElement).toBe(behind)

    answer({ ...monthly, status: 'paused', pausedReason: 'user', nextDate: null })
    await flushPromises()

    const restored = wrapper.find('.auto-card button.action')
    // The control is the same one, relabelled, and the keyboard is back on it (ux F1).
    expect(restored.text()).toBe('Reprendre')
    expect(document.activeElement).toBe(restored.element)
    behind.remove()
    wrapper.unmount()
  })

  it('AC-5: after a delete the focus lands on the card and the empty state is announced (ux F1, ux F5)', async () => {
    vi.mocked(deleteAutoContribution).mockResolvedValue(undefined)
    const { wrapper } = await mountView(vacances, monthly, true)

    await wrapper.find('.auto-card button.danger').trigger('click')
    await wrapper.find('button.confirm').trigger('click')
    await flushPromises()

    // The card swapped to its empty state with no focus change of its own: the status says it.
    expect(wrapper.find('.visually-hidden[role="status"]').text()).toBe("Encara no n'has programat cap.")
    // The «Eliminar» button went away with the plan, so the focus goes to the card that took its place.
    expect(document.activeElement).toBe(wrapper.find('.auto-card-host').element)
    wrapper.unmount()
  })

  it('AC-6 GAP-10: a failed «Pausar» paints the error under the buttons and the plan stays active', async () => {
    vi.mocked(pauseAutoContribution).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
    const { wrapper } = await mountView(vacances, monthly)

    await wrapper.find('.auto-card button.action').trigger('click')
    await flushPromises()

    const card = wrapper.find('.auto-card')
    expect(card.find('.action-error').text()).toBe("S'ha produït un error inesperat. Torna-ho a provar més tard.")
    // Right under the button row, as the AC asks (not floating over the screen).
    expect(card.find('.actions + .action-error').exists()).toBe(true)
    // The failed call changes nothing on screen: still «Activa», the button still «Pausar».
    expect(card.find('.badge').text()).toBe('Activa')
    expect(card.findAll('button.action')[0].text()).toBe('Pausar')
    wrapper.unmount()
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
