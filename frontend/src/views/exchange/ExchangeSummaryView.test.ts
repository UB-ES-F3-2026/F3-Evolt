// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExchangeQuote } from '@/models/exchange'

// The screen reads `history.state` for its draft and the mocks answer by default in
// tests, so the service is replaced to give each case its own server quote.
const getExchangeQuote = vi.fn<() => Promise<ExchangeQuote>>()

vi.mock('@/services/exchange/exchangeService', () => ({
  getExchangeQuote: () => getExchangeQuote(),
  postExchange: vi.fn(),
}))
vi.mock('@/services/subaccountsService', () => ({
  getSubaccounts: () =>
    Promise.resolve({ items: [{ id: 'main', code: 'EUR', balance: 1000000 }], totalInEuros: 0 }),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('@/components/AppShell.vue', () => ({
  default: { template: '<div><slot /></div>' },
}))

import ExchangeSummaryView from './ExchangeSummaryView.vue'

async function open(quote: ExchangeQuote, amountMinor: number) {
  window.history.replaceState({ srcCurrency: 'EUR', tgtCurrency: 'USD', amountMinor }, '')
  getExchangeQuote.mockResolvedValue(quote)
  const view = mount(ExchangeSummaryView)
  await flushPromises()
  return view
}

describe('ExchangeSummaryView (US-29)', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('PMP-01: «Sense comissió» in green with the grey note under it', async () => {
    const view = await open(
      {
        amount: 10000,
        commission: 0,
        charge: 10000,
        received: 10961,
        premium: { monthlyLimit: 500000, remainingThisMonth: 490000, overLimit: 0 },
      },
      10000,
    )

    expect(view.find('.commission').text()).toBe('Sense comissió')
    expect(view.find('.commission').classes()).toContain('free')
    expect(view.find('.premium-note').text()).toMatch(
      /^Et queden 4\.900,00\s€ sense comissió aquest mes$/,
    )
  })

  it('PMP-02: the commission in red with the over-the-limit note', async () => {
    const view = await open(
      {
        amount: 30000,
        commission: 300,
        charge: 30300,
        received: 32884,
        premium: { monthlyLimit: 500000, remainingThisMonth: 0, overLimit: 20000 },
      },
      30000,
    )

    expect(view.find('.commission').text()).toMatch(/^Comissió: 3,00\s€$/)
    expect(view.find('.commission').classes()).not.toContain('free')
    expect(view.find('.premium-note').text()).toMatch(/^Passes el límit en 200,00\s€:/)
  })

  it('PMP-04: a standard client sees «Comissió: 1,50 €» in red and no note', async () => {
    const view = await open(
      { amount: 10000, commission: 150, charge: 10150, received: 10961, premium: null },
      10000,
    )

    expect(view.find('.commission').text()).toMatch(/^Comissió: 1,50\s€$/)
    expect(view.find('.commission').classes()).not.toContain('free')
    expect(view.find('.premium-note').exists()).toBe(false)
    expect(view.text()).not.toContain('Sense comissió')
  })
})
