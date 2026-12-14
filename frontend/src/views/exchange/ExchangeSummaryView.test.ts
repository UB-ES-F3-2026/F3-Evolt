// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExchangeQuote } from '@/models/exchange'
import type { ExchangeResult } from '@/services/exchange/exchangeService'

// The screen reads `history.state` for its draft and the mocks answer by default in
// tests, so the service is replaced to give each case its own server quote.
const getExchangeQuote = vi.fn<() => Promise<ExchangeQuote>>()
const postExchange = vi.fn<() => Promise<ExchangeResult>>()

vi.mock('@/services/exchange/exchangeService', () => ({
  getExchangeQuote: () => getExchangeQuote(),
  postExchange: () => postExchange(),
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
    postExchange.mockReset()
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

  it('US-29, criterion 8: the «Canvi fet» card keeps the colour and the note of the charged commission', async () => {
    postExchange.mockResolvedValue({
      from: { id: 'main', code: 'EUR', balance: 979700 },
      to: { id: 'sub-01', code: 'USD', balance: 64639 },
      amount: 30000,
      commission: 300,
      received: 32884,
      premium: { monthlyLimit: 500000, remainingThisMonth: 0, overLimit: 20000 },
    })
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

    await view.find('button').trigger('click')
    await flushPromises()

    // Same classes as the summary row: the colour of the money moving must not vanish.
    expect(view.find('.charged-commission').classes()).toContain('commission')
    expect(view.find('.charged-commission').classes()).not.toContain('free')
    expect(view.find('.charged-commission').text()).toMatch(/^Comissió: 3,00\s€$/)
    expect(view.find('.charged-premium-note').text()).toMatch(/^Passes el límit en 200,00\s€/)
  })

  it('the free label paints with the AA text green, and the fill green stays on the icon', () => {
    const css = readFileSync(resolve(__dirname, '../../style.css'), 'utf8')
    const view = readFileSync(resolve(__dirname, 'ExchangeSummaryView.vue'), 'utf8')

    const token = /--color-income-text:\s*(#[0-9a-f]{6})/.exec(css)?.[1] ?? ''
    expect(token).toMatch(/^#/)
    // 15px/600 text on white needs 4,5:1 (WCAG AA); #16a34a only reaches 3,30:1.
    expect(contrastOnWhite(token)).toBeGreaterThanOrEqual(4.5)
    expect(view).toMatch(/\.commission\.free\s*\{[^}]*var\(--color-income-text\)/)
    expect(view).toMatch(/\.success-icon\s*\{[^}]*var\(--color-income\)/)
    expect(view).not.toMatch(/\.commission\.free\s*\{[^}]*var\(--color-income\)/)
  })
})

/** WCAG relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const channel = (value: number) => {
    const srgb = value / 255
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  }
  const [red, green, blue] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16))
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue)
}

/** Contrast ratio of a colour against white. */
function contrastOnWhite(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05)
}
