import { describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import type { ExchangeDraft, ExchangeQuote } from '@/models/exchange'
import type { Subaccount, SubaccountList } from '@/models/currency'
import type { ExchangeResult } from '@/services/exchange/exchangeService'
import {
  CONFIRMATION_MS,
  useExchangeSummaryViewModel,
  type ExchangeSummaryDependencies,
} from './useExchangeSummaryViewModel'

const eurToUsd: ExchangeDraft = { srcCurrency: 'EUR', tgtCurrency: 'USD', amountMinor: 10000 }

// The §12.7 answer to 100,00 € to USD (US-27, criterion 9): both accounts already
// updated by the server, plus the figures it applied.
const exchanged: ExchangeResult = {
  from: { id: 'main', code: 'EUR', balance: 114900 },
  to: { id: 'sub-01', code: 'USD', balance: 42716 },
  amount: 10000,
  commission: 150,
  received: 10961,
  premium: null,
}

// The §21.8 answer to 100,00 € to USD for a standard client: 1,50 % commission, no premium.
const standardQuote: ExchangeQuote = {
  amount: 10000,
  commission: 150,
  charge: 10150,
  received: 10961,
  premium: null,
}

function eurAccount(balanceMinor: number): Subaccount {
  return { id: 'main', code: 'EUR', balance: balanceMinor }
}

function usdAccount(balanceMinor: number): Subaccount {
  return { id: 'sub-01', code: 'USD', balance: balanceMinor }
}

/** GET /api/subaccounts (§12.3): the rows this screen reads the origin balance from. */
function subaccounts(eurBalanceMinor: number): Subaccount[] {
  return [eurAccount(eurBalanceMinor), usdAccount(31755)]
}

/** The §12.3 answer shape: the rows plus the server total, which this screen ignores. */
function list(items: Subaccount[]): SubaccountList {
  return { items, totalInEuros: 0 }
}

function fakeDependencies(overrides: Partial<ExchangeSummaryDependencies> = {}) {
  return {
    draft: eurToUsd,
    getSubaccounts: vi.fn(() => Promise.resolve(list(subaccounts(125050)))),
    getQuote: vi.fn(() => Promise.resolve(standardQuote)),
    confirmExchange: vi.fn(() => Promise.resolve(exchanged)),
    goHome: vi.fn(() => Promise.resolve()),
    goToExchange: vi.fn(() => Promise.resolve()),
    pause: vi.fn(() => Promise.resolve()),
    ...overrides,
  }
}

describe('useExchangeSummaryViewModel', () => {
  it('shows the rate, the commission, the charge and the exact amount (US-27, special cases)', async () => {
    const viewModel = useExchangeSummaryViewModel(fakeDependencies())

    await viewModel.start()

    expect(viewModel.isLoading.value).toBe(false)
    expect(viewModel.loadError.value).toBeNull()
    expect(viewModel.originLine.value).toMatch(/^100,00\s€ → USD$/)
    expect(viewModel.rateLabel.value).toBe('1 € =')
    expect(viewModel.rateValue.value).toMatch(/^1,10\s\$$/)
    expect(viewModel.commissionText.value).toMatch(/^Comissió: 1,50\s€$/)
    expect(viewModel.chargeNote.value).toMatch(
      /^Se't descomptaran 101,50\s€ del subcompte d'origen$/,
    )
    expect(viewModel.exactLine.value).toMatch(/^Rebràs exactament 109,61\s\$$/)
    expect(viewModel.insufficient.value).toBe(false)
    expect(viewModel.balanceNotLoaded.value).toBe(false)
  })

  it('quotes the rate per 100 ¥ when the origin is JPY and keeps whole yen', async () => {
    const jpyItems: Subaccount[] = [{ id: 'sub-01', code: 'JPY', balance: 20000 }]
    const viewModel = useExchangeSummaryViewModel(
      fakeDependencies({
        draft: { srcCurrency: 'JPY', tgtCurrency: 'EUR', amountMinor: 10000 },
        getSubaccounts: vi.fn(() => Promise.resolve(list(jpyItems))),
      }),
    )

    await viewModel.start()

    expect(viewModel.rateLabel.value).toBe('100 ¥ =')
    expect(viewModel.rateValue.value).toMatch(/^0,57\s€$/)
  })

  it('says "No tens prou saldo" and sends nothing when amount + commission does not fit (US-27)', async () => {
    // 101,49 € cannot pay a 101,50 € charge.
    const dependencies = fakeDependencies({
      getSubaccounts: vi.fn(() => Promise.resolve(list(subaccounts(10149)))),
    })
    const viewModel = useExchangeSummaryViewModel(dependencies)

    await viewModel.start()

    expect(viewModel.insufficient.value).toBe(true)

    await viewModel.confirm()

    expect(dependencies.confirmExchange).not.toHaveBeenCalled()
    expect(dependencies.pause).not.toHaveBeenCalled()
    expect(dependencies.goHome).not.toHaveBeenCalled()
  })

  it('keeps the button disabled while the origin balance is not loaded', async () => {
    const dependencies = fakeDependencies({
      getSubaccounts: vi.fn(() => Promise.reject({ code: 'NETWORK_ERROR', message: 'x' })),
    })
    const viewModel = useExchangeSummaryViewModel(dependencies)

    await viewModel.start()

    expect(viewModel.loadError.value).toBe(messageForCode('NETWORK_ERROR'))
    expect(viewModel.balanceNotLoaded.value).toBe(true)

    await viewModel.confirm()

    expect(dependencies.confirmExchange).not.toHaveBeenCalled()
  })

  it('sends the §12.7 body once, shows the tick and only then goes back to Home (US-27, criterion 9)', async () => {
    // Recorded by hand: the tick has to stay on screen before the ViewModel navigates.
    const order: string[] = []
    const dependencies = fakeDependencies({
      pause: vi.fn(() => {
        order.push('pause')
        return Promise.resolve()
      }),
      goHome: vi.fn(() => {
        order.push('goHome')
        return Promise.resolve()
      }),
    })
    const viewModel = useExchangeSummaryViewModel(dependencies)
    await viewModel.start()

    await viewModel.confirm()

    expect(dependencies.confirmExchange).toHaveBeenCalledOnce()
    // §12.7 request: the wire field names, not the screen's `src`/`tgt`/`amountMinor`.
    expect(dependencies.confirmExchange).toHaveBeenCalledWith({
      fromCurrency: 'EUR',
      toCurrency: 'USD',
      amount: 10000,
    })
    expect(viewModel.confirmed.value).toBe(true)
    expect(viewModel.newBalances.value).toEqual(exchanged)
    expect(viewModel.newBalanceRows.value.map((row) => row.label)).toEqual([
      'Compte en euros',
      'USD · Dòlar nord-americà',
    ])
    // The rows print `from.balance` and `to.balance` from the response.
    expect(viewModel.newBalanceRows.value[0]?.value).toMatch(/^1\.149,00\s€$/)
    expect(viewModel.newBalanceRows.value[1]?.value).toMatch(/^427,16\s\$$/)
    expect(dependencies.pause).toHaveBeenCalledWith(CONFIRMATION_MS)
    expect(order).toEqual(['pause', 'goHome'])
    expect(dependencies.goHome).toHaveBeenCalledOnce()
    expect(dependencies.goToExchange).not.toHaveBeenCalled()
  })

  it('keeps the summary and shows the reason when the server rejects the exchange', async () => {
    const dependencies = fakeDependencies({
      confirmExchange: vi.fn(() =>
        Promise.reject({ code: 'INSUFFICIENT_BALANCE', message: 'x' }),
      ),
    })
    const viewModel = useExchangeSummaryViewModel(dependencies)
    await viewModel.start()

    await viewModel.confirm()

    // The shared text speaks of a pot contribution: the summary says it without the pot copy.
    expect(viewModel.submitError.value).toBe('No tens prou saldo')
    expect(viewModel.confirmed.value).toBe(false)
    expect(viewModel.newBalances.value).toBeNull()
    expect(viewModel.isConfirming.value).toBe(false)
    expect(dependencies.goHome).not.toHaveBeenCalled()
  })

  it("shows the shared Catalan text of any other rejection (§12.7 SUBACCOUNT_NOT_FOUND)", async () => {
    const dependencies = fakeDependencies({
      confirmExchange: vi.fn(() =>
        Promise.reject({ code: 'SUBACCOUNT_NOT_FOUND', message: 'x' }),
      ),
    })
    const viewModel = useExchangeSummaryViewModel(dependencies)
    await viewModel.start()

    await viewModel.confirm()

    expect(viewModel.submitError.value).toBe("No s'ha trobat el subcompte.")
    expect(viewModel.confirmed.value).toBe(false)
    expect(dependencies.goHome).not.toHaveBeenCalled()
  })

  it('sends one request when the button is clicked twice', async () => {
    const dependencies = fakeDependencies()
    const viewModel = useExchangeSummaryViewModel(dependencies)
    await viewModel.start()

    const first = viewModel.confirm()
    const second = viewModel.confirm()
    await Promise.all([first, second])

    expect(dependencies.confirmExchange).toHaveBeenCalledOnce()
  })

  it('goes back to «Canviar» when the draft is missing, and cannot confirm', async () => {
    const dependencies = fakeDependencies({ draft: null })
    const viewModel = useExchangeSummaryViewModel(dependencies)

    await viewModel.start()

    expect(dependencies.goToExchange).toHaveBeenCalledOnce()
    expect(dependencies.getSubaccounts).not.toHaveBeenCalled()

    await viewModel.confirm()

    expect(dependencies.confirmExchange).not.toHaveBeenCalled()
  })

  it('treats a draft with the same origin and target as missing (SAME_CURRENCY)', async () => {
    const dependencies = fakeDependencies({
      draft: { srcCurrency: 'EUR', tgtCurrency: 'EUR', amountMinor: 10000 },
    })
    const viewModel = useExchangeSummaryViewModel(dependencies)

    expect(viewModel.draft).toBeNull()

    await viewModel.start()

    expect(dependencies.goToExchange).toHaveBeenCalledOnce()
    expect(dependencies.getSubaccounts).not.toHaveBeenCalled()
    // Never two success rows for the same subaccount.
    expect(viewModel.newBalanceRows.value).toEqual([])

    await viewModel.confirm()

    expect(dependencies.confirmExchange).not.toHaveBeenCalled()
  })

  it('PMP-04: a standard client keeps «Comissió: 1,50 €», never «Sense comissió», and no note', async () => {
    const viewModel = useExchangeSummaryViewModel(fakeDependencies())

    await viewModel.start()

    expect(viewModel.commissionText.value).toMatch(/^Comissió: 1,50\s€$/)
    expect(viewModel.commissionText.value).not.toContain('Sense comissió')
    expect(viewModel.isCommissionFree.value).toBe(false)
    expect(viewModel.premiumNote.value).toBeNull()
  })

  it('PMP-01: a premium client under the limit sees «Sense comissió» and what is left of the month', async () => {
    const viewModel = useExchangeSummaryViewModel(
      fakeDependencies({
        getQuote: vi.fn(() =>
          Promise.resolve({
            ...standardQuote,
            commission: 0,
            charge: 10000,
            premium: { monthlyLimit: 500000, remainingThisMonth: 490000, overLimit: 0 },
          }),
        ),
      }),
    )

    await viewModel.start()

    expect(viewModel.commissionText.value).toBe('Sense comissió')
    expect(viewModel.isCommissionFree.value).toBe(true)
    expect(viewModel.premiumNote.value).toMatch(
      /^Et queden 4\.900,00\s€ sense comissió aquest mes$/,
    )
    // The charge is the amount itself: no commission on top.
    expect(viewModel.chargeNote.value).toMatch(
      /^Se't descomptaran 100,00\s€ del subcompte d'origen$/,
    )
  })

  it('PMP-02: a premium client over the limit pays the commission and sees by how much', async () => {
    const viewModel = useExchangeSummaryViewModel(
      fakeDependencies({
        draft: { srcCurrency: 'EUR', tgtCurrency: 'USD', amountMinor: 30000 },
        getQuote: vi.fn(() =>
          Promise.resolve({
            amount: 30000,
            commission: 300,
            charge: 30300,
            received: 32884,
            premium: { monthlyLimit: 500000, remainingThisMonth: 0, overLimit: 20000 },
          }),
        ),
      }),
    )

    await viewModel.start()

    expect(viewModel.commissionText.value).toMatch(/^Comissió: 3,00\s€$/)
    expect(viewModel.isCommissionFree.value).toBe(false)
    expect(viewModel.premiumNote.value).toMatch(
      /^Passes el límit en 200,00\s€: només pagues comissió d'aquesta part$/,
    )
  })

  it('US-29, criterion 8: the quote asks the server for this exchange and decides the insufficient check', async () => {
    const dependencies = fakeDependencies({
      // 101,49 € covers the amount but not the server's charge.
      getSubaccounts: vi.fn(() => Promise.resolve(list(subaccounts(10149)))),
    })
    const viewModel = useExchangeSummaryViewModel(dependencies)

    await viewModel.start()

    expect(dependencies.getQuote).toHaveBeenCalledWith({
      fromCurrency: 'EUR',
      toCurrency: 'USD',
      amount: 10000,
    })
    expect(viewModel.insufficient.value).toBe(true)
  })

  it('US-29, criterion 8: a failing quote is a load error and keeps the button disabled', async () => {
    const dependencies = fakeDependencies({
      getQuote: vi.fn(() => Promise.reject({ code: 'NETWORK_ERROR', message: 'x' })),
    })
    const viewModel = useExchangeSummaryViewModel(dependencies)

    await viewModel.start()

    expect(viewModel.loadError.value).toBe(messageForCode('NETWORK_ERROR'))
    expect(viewModel.balanceNotLoaded.value).toBe(true)

    await viewModel.confirm()

    expect(dependencies.confirmExchange).not.toHaveBeenCalled()
  })

  it('US-29, criterion 8: the tick shows the commission actually charged', async () => {
    const standard = useExchangeSummaryViewModel(fakeDependencies())
    await standard.start()
    await standard.confirm()
    expect(standard.chargedCommissionText.value).toMatch(/^Comissió: 1,50\s€$/)

    const premium = useExchangeSummaryViewModel(
      fakeDependencies({
        confirmExchange: vi.fn(() =>
          Promise.resolve({
            ...exchanged,
            commission: 0,
            premium: { monthlyLimit: 500000, remainingThisMonth: 490000, overLimit: 0 },
          }),
        ),
      }),
    )
    await premium.start()
    await premium.confirm()
    expect(premium.chargedCommissionText.value).toBe('Sense comissió')
  })

  it('US-29, criterion 8: the tick card keeps the free/over-limit verdict of what was charged', async () => {
    const free = useExchangeSummaryViewModel(
      fakeDependencies({
        confirmExchange: vi.fn(() =>
          Promise.resolve({
            ...exchanged,
            commission: 0,
            premium: { monthlyLimit: 500000, remainingThisMonth: 490000, overLimit: 0 },
          }),
        ),
      }),
    )
    await free.start()
    await free.confirm()

    expect(free.isChargedCommissionFree.value).toBe(true)
    expect(free.chargedCommissionText.value).toBe('Sense comissió')
    expect(free.chargedPremiumNote.value).toMatch(/^Et queden 4\.900,00\s€ sense comissió aquest mes$/)

    const overLimit = useExchangeSummaryViewModel(
      fakeDependencies({
        draft: { srcCurrency: 'EUR', tgtCurrency: 'USD', amountMinor: 30000 },
        confirmExchange: vi.fn(() =>
          Promise.resolve({
            ...exchanged,
            amount: 30000,
            commission: 300,
            premium: { monthlyLimit: 500000, remainingThisMonth: 0, overLimit: 20000 },
          }),
        ),
      }),
    )
    await overLimit.start()
    await overLimit.confirm()

    expect(overLimit.isChargedCommissionFree.value).toBe(false)
    expect(overLimit.chargedCommissionText.value).toMatch(/^Comissió: 3,00\s€$/)
    expect(overLimit.chargedPremiumNote.value).toMatch(/^Passes el límit en 200,00\s€/)
  })
})
