// @vitest-environment jsdom
import { mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { Pot } from '@/models/pot'
import { useWithdrawViewModel } from '@/viewmodels/pots/useWithdrawViewModel'
import WithdrawView from './WithdrawView.vue'

vi.mock('@/viewmodels/pots/useWithdrawViewModel', () => ({ useWithdrawViewModel: vi.fn() }))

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

/** The ViewModel state the screen draws: a loaded pot and a valid amount, unless overridden. */
function viewModel(
  overrides: {
    amountError?: string | null
    submitError?: string | null
    pot?: Pot
    withdrawHint?: string | null
    hasContributedLine?: string | null
  } = {},
) {
  const pot = overrides.pot ?? vacances
  return {
    pot: ref<Pot | null>(pot),
    balance: ref<number | null>(null),
    title: ref('Retirar de Vacances'),
    isLoading: ref(false),
    loadError: ref<string | null>(null),
    amount: ref('30'),
    isShared: ref(pot.shared),
    withdrawHint: ref(overrides.withdrawHint ?? null),
    hasContributedLine: ref(overrides.hasContributedLine ?? null),
    amountError: ref(overrides.amountError ?? null),
    submitError: ref(overrides.submitError ?? null),
    canSubmit: ref(true),
    isSubmitting: ref(false),
    confirmation: ref<string | null>(null),
    load: vi.fn(() => Promise.resolve()),
    submit: vi.fn(() => Promise.resolve(true)),
  }
}

function mountWith(state: ReturnType<typeof viewModel>) {
  vi.mocked(useWithdrawViewModel).mockReturnValue(state as unknown as ReturnType<typeof useWithdrawViewModel>)
  return mount(WithdrawView, { props: { potId: 'pot-01' }, global: { stubs: { RouterLink: RouterLinkStub } } })
}

function linkTo(screen: ReturnType<typeof mountWith>, text: string) {
  return screen.findAllComponents(RouterLinkStub).find((link) => link.text() === text)?.props('to')
}

beforeEach(() => {
  vi.mocked(useWithdrawViewModel).mockReset()
})

describe('WithdrawView', () => {
  it('US-19 «Pantalles»: «← Inici» at the top goes back to the home screen', () => {
    const screen = mountWith(viewModel())

    expect(linkTo(screen, '← Inici')).toBe('/')
  })

  it('REP-12: «Cancel·lar» opens the «Retirada cancel·lada» notice without withdrawing', () => {
    const state = viewModel()
    const screen = mountWith(state)

    expect(linkTo(screen, 'Cancel·lar')).toEqual({ name: 'withdraw-cancelled', params: { potId: 'pot-01' } })
    expect(state.submit).not.toHaveBeenCalled()
  })

  it('REP-04: an amount error goes under the field, which turns red', () => {
    const screen = mountWith(viewModel({ amountError: 'La guardiola no té prou saldo per aquesta retirada.' }))

    expect(screen.find('.field').classes()).toContain('invalid')
    expect(screen.find('input').attributes('aria-invalid')).toBe('true')
    expect(screen.find('#withdrawal-amount-error').text()).toBe('La guardiola no té prou saldo per aquesta retirada.')
    expect(screen.find('.submit-error').exists()).toBe(false)
  })

  it('REP-08: a server error goes under «Confirmar» and leaves the field as it is', () => {
    const message = "S'ha produït un error inesperat. Torna-ho a provar més tard."
    const screen = mountWith(viewModel({ submitError: message }))

    const button = screen.find('button[type="submit"]').element
    const error = screen.find('.submit-error').element
    expect(error.textContent).toBe(message)
    // DOCUMENT_POSITION_FOLLOWING: the message comes after the button.
    expect(button.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.find('.field').classes()).not.toContain('invalid')
    expect(screen.find('input').attributes('aria-invalid')).toBe('false')
  })

  it('a normal pot shows neither the hint nor the «Has aportat» row', () => {
    const screen = mountWith(viewModel())

    expect(screen.find('.hint').exists()).toBe(false)
    const rows = screen.findAll('.balance-row')
    expect(rows).toHaveLength(1)
    expect(rows[0].text()).toMatch(/^Saldo de la guardiola\s*150,00\s€$/)
    expect(screen.text()).not.toContain('Total de la guardiola')
    expect(screen.text()).not.toContain('Has aportat')
  })

  it('US-32 CA6: a shared pot shows «Total de la guardiola» first and «Has aportat» below', () => {
    const screen = mountWith(
      viewModel({
        pot: viatge,
        withdrawHint: 'Pots retirar fins a 200,00\u00A0€',
        hasContributedLine: 'Has aportat 200,00\u00A0€',
      }),
    )

    const rows = screen.findAll('.balance-row')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toMatch(/^Total de la guardiola\s*450,00\s€$/)
    expect(rows[0].find('.money').text()).toMatch(/^450,00\s€$/)
    expect(rows[1].text()).toMatch(/^Has aportat\s*200,00\s€$/)
    expect(rows[1].find('.money').text()).toMatch(/^200,00\s€$/)
  })

  it('US-32 CA6: the ceiling goes under the field in muted text, before a red error', () => {
    const screen = mountWith(
      viewModel({
        pot: viatge,
        withdrawHint: 'Pots retirar fins a 200,00\u00A0€',
        hasContributedLine: 'Has aportat 200,00\u00A0€',
        amountError: 'Només pots retirar el que has aportat (200,00\u00A0€).',
      }),
    )

    const hint = screen.find('.hint').element
    const error = screen.find('#withdrawal-amount-error').element
    expect(hint.textContent).toMatch(/^Pots retirar fins a 200,00\s€$/)
    // DOCUMENT_POSITION_FOLLOWING: the red message comes after the muted hint.
    expect(hint.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(error.textContent).toMatch(/^Només pots retirar el que has aportat \(200,00\s€\)\.$/)
    expect(screen.find('.field').classes()).toContain('invalid')
  })
})
