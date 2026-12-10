import { describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import { makeHome } from '@/mocks/fixtures'
import type { Transfer, TransferQuote, TransferQuoteJson } from '@/models/transfer'
import type { UserSummary } from '@/models/user'
import {
  useConfirmPaymentViewModel,
  type ConfirmPaymentDependencies,
  type ConfirmPaymentQuery,
} from './useConfirmPaymentViewModel'

const usuariNou: UserSummary = { id: 'usr-02', name: 'Usuari nou', username: 'buit' }
const izan: UserSummary = { id: 'usr-05', name: 'Izan', username: 'izanfarreny47' }
const home = makeHome({ balance: 379521, totalSaved: 30000 })
const sent: Transfer = {
  balance: 377521,
  recipient: usuariNou,
  movement: {
    id: 'mov-31',
    amount: 2000,
    concept: 'El sopar de divendres',
    date: '2026-11-15T21:15:00+01:00',
    type: 'expense',
    icon: 'transfer',
    category: 'other',
    commission: null,
    fx: null,
  },
  // Every 201 carries the origin account (docs/api.md §21.3); the euro one is `main`.
  from: { id: 'main', code: 'EUR', balance: 377521 },
}
/** A payment in a currency paid from the sub-account: no euro movement, the sub-account's balance moves. */
const sentUsd: Transfer = {
  balance: 379521,
  movement: null,
  recipient: izan,
  from: { id: 'sub-01', code: 'USD', balance: 8961 },
}
/** docs/api.md §21.2 for 20,00 $ with the sub-account's 109,61 $ of the US-28 example. */
const quote: TransferQuote = {
  currency: 'USD',
  amount: 2000,
  rateBps: 9123,
  eurAmount: 1825,
  source: 'subaccount',
  subaccountBalance: 10961,
  commission: 0,
  charge: 1825,
  premium: null,
}
const draft: ConfirmPaymentQuery = { to: 'usr-02', amount: '2000', concept: 'El sopar de divendres' }
const usdDraft: ConfirmPaymentQuery = {
  to: 'usr-05',
  amount: '2000',
  concept: 'Entrades del concert',
  currency: 'USD',
  source: 'subaccount',
}
/** docs/api.md §21.2 for 150,00 $ paid from the euros (US-42 PE-01, exemple estàndard): 136,85 € + 2,05 €. */
const mainQuote: TransferQuote = {
  currency: 'USD',
  amount: 15000,
  rateBps: 9123,
  eurAmount: 13685,
  source: 'main',
  subaccountBalance: 10961,
  commission: 205,
  charge: 13890,
  premium: null,
}
/** The same payment as a premium client inside the monthly limit (US-42 PM-09). */
const premiumQuote: TransferQuote = {
  ...mainQuote,
  commission: 0,
  charge: 13685,
  premium: { monthlyLimit: 500000, remainingThisMonth: 486315, overLimit: 0 },
}
/** Premium past the limit: only the excess pays, 0,55 € on 36,85 € (US-42 PM-11). */
const premiumOverLimitQuote: TransferQuote = {
  ...mainQuote,
  commission: 55,
  charge: 13740,
  premium: { monthlyLimit: 500000, remainingThisMonth: 0, overLimit: 3685 },
}
/** The same euro payment with a rate off the live table: 8000 bps, 150,00 $ → 120,00 € + 1,80 €. */
const offTableQuote: TransferQuote = {
  ...mainQuote,
  rateBps: 8000,
  eurAmount: 12000,
  commission: 180,
  charge: 12180,
}
/** The 201 of the euro origin (§21.3): the euros pay `charge`, so `movement` and `from: main` come back. */
const sentMain: Transfer = {
  balance: 365631, // 379521 − 13890
  recipient: izan,
  movement: {
    id: 'mov-32',
    amount: 13890,
    concept: 'Transferència enviada',
    date: '2026-11-28T18:00:00+01:00',
    type: 'expense',
    icon: 'transfer',
    category: null,
    commission: 205,
    fx: { currency: 'USD', amount: 15000, rateBps: 9123 },
  },
  from: { id: 'main', code: 'EUR', balance: 365631 },
}
const mainDraft: ConfirmPaymentQuery = { to: 'usr-05', amount: '15000', currency: 'USD', source: 'main' }

function setUp(overrides: Partial<ConfirmPaymentDependencies> = {}, query: ConfirmPaymentQuery = draft) {
  const dependencies = {
    getUser: vi.fn((_id: string) => Promise.resolve(usuariNou)),
    getHome: vi.fn(() => Promise.resolve(home)),
    getTransferQuote: vi.fn(() => Promise.resolve(quote)),
    getTransferLimit: vi.fn(() => Promise.resolve({ dailyLimit: 100000, remainingToday: 100000 })),
    sendTransfer: vi.fn(() => Promise.resolve(sent)),
    goHome: vi.fn(() => Promise.resolve()),
    pause: vi.fn(() => Promise.resolve()),
    ...overrides,
  }
  return { viewModel: useConfirmPaymentViewModel(query, dependencies), dependencies }
}

function rejectWith(code: string, details?: Record<string, unknown>) {
  return vi.fn(() => Promise.reject({ code, message: 'x', details }))
}

describe('useConfirmPaymentViewModel', () => {
  it('ENP-04: shows the recipient, the amount, the concept and the available balance', async () => {
    const { viewModel } = setUp()

    await viewModel.load()

    expect(viewModel.recipient.value).toEqual(usuariNou)
    expect(viewModel.amount).toBe(2000)
    expect(viewModel.concept).toBe('El sopar de divendres')
    expect(viewModel.balance.value).toBe(379521)
    expect(viewModel.canConfirm.value).toBe(true)
  })

  it('ENP-05: sends, shows the green tick with the new balance and goes back to Inici after 1,5 s', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()

    const done = await viewModel.confirm()

    expect(done).toBe(true)
    expect(dependencies.sendTransfer).toHaveBeenCalledWith({
      toUserId: 'usr-02',
      amount: 2000,
      concept: 'El sopar de divendres',
    })
    expect(viewModel.confirmation.value).toMatch(/^Has enviat 20,00\s€ a Usuari nou$/)
    expect(viewModel.balance.value).toBe(377521)
    expect(dependencies.pause).toHaveBeenCalledWith(1500)
    expect(dependencies.goHome).toHaveBeenCalledOnce()
  })

  it('ENP-10: without a concept nothing is sent as concept', async () => {
    const { viewModel, dependencies } = setUp({}, { to: 'usr-02', amount: '2000' })
    await viewModel.load()

    await viewModel.confirm()

    expect(dependencies.sendTransfer).toHaveBeenCalledWith({ toUserId: 'usr-02', amount: 2000, concept: null })
  })

  it.each([
    ['ENP-08', 'INSUFFICIENT_BALANCE', 'No tens prou saldo.'],
    ['ENP-09', 'SELF_TRANSFER', 'No et pots enviar diners a tu mateix.'],
    ['ENP-11', 'INTERNAL_ERROR', messageForCode('INTERNAL_ERROR')],
  ])('%s: %s shows «%s» under the button and moves nothing', async (_id, code, text) => {
    const { viewModel, dependencies } = setUp({ sendTransfer: rejectWith(code) })
    await viewModel.load()

    const done = await viewModel.confirm()

    expect(done).toBe(false)
    expect(viewModel.submitError.value).toBe(text)
    expect(viewModel.confirmation.value).toBeNull()
    expect(viewModel.balance.value).toBe(379521)
    expect(dependencies.goHome).not.toHaveBeenCalled()
  })

  it('ENP-08: a limit reached in the meantime says the same limit text as «Enviar»', async () => {
    const { viewModel } = setUp({ sendTransfer: rejectWith('TRANSFER_LIMIT_EXCEEDED', { remainingToday: 0 }) })
    await viewModel.load()

    await viewModel.confirm()

    expect(viewModel.submitError.value).toMatch(/^Has superat el límit diari de 1\.000,00\s€\.$/)
  })

  it('a recipient that is gone offers to choose another one', async () => {
    const { viewModel } = setUp({ sendTransfer: rejectWith('RECIPIENT_NOT_FOUND') })
    await viewModel.load()

    await viewModel.confirm()

    expect(viewModel.submitError.value).toBe(messageForCode('RECIPIENT_NOT_FOUND'))
    expect(viewModel.isRecipientMissing.value).toBe(true)
  })

  it.each([{ to: 'usr-02' }, { to: 'usr-02', amount: 'abc' }, { to: 'usr-02', amount: '0' }, { amount: '2000' }])(
    'a URL without a valid recipient or amount (%j) cannot be confirmed',
    async (query) => {
      const { viewModel, dependencies } = setUp({}, query)

      await viewModel.load()

      expect(viewModel.loadError.value).toBe(messageForCode('VALIDATION_ERROR'))
      expect(dependencies.getUser).not.toHaveBeenCalled()
    },
  )

  it('PDP-04 (US-28 criteri 3): a USD draft paints the amount, «Es cobra de: Subcompte USD» and the balance it keeps', async () => {
    const { viewModel, dependencies } = setUp({}, usdDraft)

    await viewModel.load()

    expect(viewModel.currency.value).toBe('USD')
    // The figures are the server's (docs/api.md §21.2), asked for exactly this draft and its origin.
    expect(dependencies.getTransferQuote).toHaveBeenCalledWith('USD', 2000, 'subaccount')
    // The euros play no role: no euro balance is read.
    expect(dependencies.getHome).not.toHaveBeenCalled()
    expect(viewModel.balance.value).toBeNull()
    expect(viewModel.canConfirm.value).toBe(true)
    // The mockup's rows (US-28-confirmar-subcompte), with the remaining balance of the AC:
    // 109,61 $ − 20,00 $ → 89,61 $.
    expect(viewModel.amountText.value).toMatch(/^20,00\s\$$/)
    expect(viewModel.chargeLabel.value).toBe('Es cobra de')
    expect(viewModel.chargeText.value).toBe('Subcompte USD')
    expect(viewModel.originLabel.value).toBe('Saldo en USD')
    expect(viewModel.originText.value).toMatch(/^89,61\s\$$/)
    // «Sense canvi ni comissió»: no commission, no rate and no euro figure on screen.
    const painted = [viewModel.amountText.value, viewModel.chargeText.value, viewModel.originText.value].join(' ')
    expect(painted).not.toMatch(/comissió|tipus de canvi|€/i)
  })

  it('PDP-05 (US-28 criteri 6): a USD send ticks «Has enviat 20,00 $ a Izan» with the sub-account balance and returns to Inici after 1,5 s', async () => {
    const { viewModel, dependencies } = setUp(
      { getUser: vi.fn(() => Promise.resolve(izan)), sendTransfer: vi.fn(() => Promise.resolve(sentUsd)) },
      usdDraft,
    )
    await viewModel.load()

    const done = await viewModel.confirm()

    expect(done).toBe(true)
    // Only the sub-account pays, and only the exact amount: `expectedCharge` is the euro origin's.
    expect(dependencies.sendTransfer).toHaveBeenCalledWith({
      toUserId: 'usr-05',
      amount: 2000,
      concept: 'Entrades del concert',
      currency: 'USD',
      source: 'subaccount',
    })
    expect(viewModel.confirmation.value).toMatch(/^Has enviat 20,00\s\$ a Izan$/)
    expect(viewModel.originBalanceLabel.value).toBe('Saldo en USD')
    expect(viewModel.originBalanceText.value).toMatch(/^89,61\s\$$/)
    expect(dependencies.pause).toHaveBeenCalledWith(1500)
    expect(dependencies.goHome).toHaveBeenCalledOnce()
  })

  it('US-28 criteri 4: a sub-account without enough says «No tens prou saldo en USD.» and sends nothing', async () => {
    const { viewModel, dependencies } = setUp(
      {
        getUser: vi.fn(() => Promise.resolve(izan)),
        sendTransfer: rejectWith('INSUFFICIENT_SUBACCOUNT_BALANCE', { currency: 'USD' }),
      },
      usdDraft,
    )
    await viewModel.load()

    const done = await viewModel.confirm()

    expect(done).toBe(false)
    expect(viewModel.submitError.value).toBe('No tens prou saldo en USD.')
    expect(viewModel.confirmation.value).toBeNull()
    expect(dependencies.sendTransfer).toHaveBeenCalledOnce()
    expect(dependencies.goHome).not.toHaveBeenCalled()
  })

  it('US-28 criteri 9 (§21.3 step 8): a stale quote shows its message, repaints the new figures and sends nothing', async () => {
    // The fresh figures the server sends with `details.quote`: 30,00 $ out of 109,61 $.
    const freshQuote: TransferQuoteJson = {
      currency: 'USD',
      amount: 3000,
      rateBps: 9123,
      eurAmount: 2737,
      source: 'main',
      subaccountBalance: 10961,
      commission: 91,
      charge: 2828,
      premium: null,
    }
    const { viewModel, dependencies } = setUp(
      {
        getUser: vi.fn(() => Promise.resolve(izan)),
        sendTransfer: rejectWith('QUOTE_CHANGED', { quote: freshQuote }),
      },
      usdDraft,
    )
    await viewModel.load()

    const done = await viewModel.confirm()

    expect(done).toBe(false)
    expect(viewModel.submitError.value).toBe("El tipus de canvi ha canviat. Revisa l'import.")
    expect(viewModel.confirmation.value).toBeNull()
    expect(dependencies.goHome).not.toHaveBeenCalled()
    // The screen paints the server's new numbers, and the person confirms again.
    expect(viewModel.amountText.value).toMatch(/^30,00\s\$$/)
    expect(viewModel.originText.value).toMatch(/^79,61\s\$$/)
    expect(viewModel.canConfirm.value).toBe(true)
  })

  it('PEP-01 (US-42 criteri 1, exemple estàndard): a draft from the euros paints «Compte en euros», the rate, the red commission and «Se\'t descomptaran 138,90 €»', async () => {
    const { viewModel, dependencies } = setUp(
      { getUser: vi.fn(() => Promise.resolve(izan)), getTransferQuote: vi.fn(() => Promise.resolve(mainQuote)) },
      mainDraft,
    )

    await viewModel.load()

    // The figures are the server's quote of §21.2, asked for exactly this draft and its origin.
    expect(dependencies.getTransferQuote).toHaveBeenCalledWith('USD', 15000, 'main')
    expect(viewModel.amountText.value).toMatch(/^150,00\s\$$/)
    // US-42-confirmar-euros: es cobra de → tipus de canvi → comissió → «Se't descomptaran».
    expect(viewModel.chargeLabel.value).toBe('Es cobra de')
    expect(viewModel.chargeText.value).toBe('Compte en euros')
    expect(viewModel.rateLabel.value).toBe('Tipus de canvi')
    expect(viewModel.rateText.value).toMatch(/^1 € = 1,10\s\$$/)
    expect(viewModel.commissionLabel.value).toBe('Comissió')
    expect(viewModel.commissionText.value).toMatch(/^2,05\s€$/)
    expect(viewModel.isCommissionFree.value).toBe(false)
    expect(viewModel.premiumNote.value).toBeNull()
    expect(viewModel.totalLabel.value).toBe("Se't descomptaran")
    expect(viewModel.totalText.value).toMatch(/^138,90\s€$/)
    // No sub-account row and no euro balance: the euros pay, the answer will say how much is left.
    expect(viewModel.originLabel.value).toBeNull()
    expect(viewModel.originText.value).toBeNull()
    expect(viewModel.balance.value).toBeNull()
    expect(viewModel.canConfirm.value).toBe(true)
  })

  it('US-42 (§21.2, P163): a euro draft asks the quote for its own origin, never an auto-selected one', async () => {
    const { viewModel, dependencies } = setUp(
      { getUser: vi.fn(() => Promise.resolve(izan)), getTransferQuote: vi.fn(() => Promise.resolve(mainQuote)) },
      mainDraft,
    )

    await viewModel.load()

    expect(dependencies.getTransferQuote).toHaveBeenCalledWith('USD', 15000, 'main')
    expect(viewModel.canConfirm.value).toBe(true)
  })

  it('US-42 (§21.1, P149): a quote that names the sub-account still paints the euro rows from the draft', async () => {
    // A response that reports the other origin with its own figures: painted as it
    // arrives, but it must not take over the screen the draft chose.
    const subaccountAnswer: TransferQuote = { ...mainQuote, source: 'subaccount', commission: 0, charge: 13685 }
    const { viewModel } = setUp(
      {
        getUser: vi.fn(() => Promise.resolve(izan)),
        getTransferQuote: vi.fn(() => Promise.resolve(subaccountAnswer)),
      },
      mainDraft,
    )

    await viewModel.load()

    // The response's figures are painted as they arrive…
    expect(viewModel.commissionText.value).toMatch(/^0,00\s€$/)
    expect(viewModel.totalText.value).toMatch(/^136,85\s€$/)
    // …but the origin rows are the euro draft's, never the sub-account's.
    expect(viewModel.chargeLabel.value).toBe('Es cobra de')
    expect(viewModel.chargeText.value).toBe('Compte en euros')
    expect(viewModel.rateText.value).toMatch(/^1 € = 1,10\s\$$/)
    expect(viewModel.originLabel.value).toBeNull()
    expect(viewModel.originText.value).toBeNull()
    expect(viewModel.balance.value).toBeNull()
  })

  it('US-42 criteri 2 (§21.2): a quote nobody can pay says «No tens prou saldo.» and confirms nothing, without switching origin', async () => {
    const nobodyQuote: TransferQuote = { ...mainQuote, source: null }
    const { viewModel } = setUp(
      {
        getUser: vi.fn(() => Promise.resolve(izan)),
        getTransferQuote: vi.fn(() => Promise.resolve(nobodyQuote)),
      },
      mainDraft,
    )

    await viewModel.load()

    expect(viewModel.insufficientMessage.value).toBe('No tens prou saldo.')
    expect(viewModel.canConfirm.value).toBe(false)
    // The rows keep the euro draft with the response's figures; the origin does not flip.
    expect(viewModel.chargeText.value).toBe('Compte en euros')
    expect(viewModel.totalText.value).toMatch(/^138,90\s€$/)
    expect(viewModel.originLabel.value).toBeNull()
  })

  it('US-42 criteri 1: the rate row reads the quote rateBps, not the live table', async () => {
    const { viewModel } = setUp(
      { getUser: vi.fn(() => Promise.resolve(izan)), getTransferQuote: vi.fn(() => Promise.resolve(offTableQuote)) },
      mainDraft,
    )

    await viewModel.load()

    // 8000 bps → «1 € = 1,25 $», and the rate follows the quote, not the live table.
    expect(viewModel.rateText.value).toMatch(/^1 € = 1,25\s\$$/)
    // The amount row keeps the currency's amount; the euro figures follow the same quote.
    expect(viewModel.amountText.value).toMatch(/^150,00\s\$$/)
    expect(viewModel.commissionText.value).toMatch(/^1,80\s€$/)
    expect(viewModel.totalText.value).toMatch(/^121,80\s€$/)
  })

  it('PEP-02 (US-42 criteri 4): the tick reads «Has enviat 150,00 $ a Izan» with the euro balance that remains and returns to Inici after 1,5 s', async () => {
    const { viewModel, dependencies } = setUp(
      {
        getUser: vi.fn(() => Promise.resolve(izan)),
        getTransferQuote: vi.fn(() => Promise.resolve(mainQuote)),
        sendTransfer: vi.fn(() => Promise.resolve(sentMain)),
      },
      mainDraft,
    )
    await viewModel.load()

    const done = await viewModel.confirm()

    expect(done).toBe(true)
    // The euros send the charge the screen confirmed (§21.3), so the server can answer QUOTE_CHANGED.
    expect(dependencies.sendTransfer).toHaveBeenCalledWith({
      toUserId: 'usr-05',
      amount: 15000,
      concept: null,
      currency: 'USD',
      source: 'main',
      expectedCharge: 13890,
    })
    expect(viewModel.confirmation.value).toMatch(/^Has enviat 150,00\s\$ a Izan$/)
    // Criteri 4: the tick carries the euro balance of the answer, not a seeded sub-account figure.
    expect(viewModel.balance.value).toBe(365631)
    expect(viewModel.originBalanceText.value).toBeNull()
    expect(dependencies.pause).toHaveBeenCalledWith(1500)
    expect(dependencies.goHome).toHaveBeenCalledOnce()
  })

  it('PEP-05 (US-42 criteri 3): a premium client inside the limit paints «Sense comissió», the grey note and «Se\'t descomptaran 136,85 €»', async () => {
    const { viewModel } = setUp(
      { getUser: vi.fn(() => Promise.resolve(izan)), getTransferQuote: vi.fn(() => Promise.resolve(premiumQuote)) },
      mainDraft,
    )

    await viewModel.load()

    expect(viewModel.commissionText.value).toBe('Sense comissió')
    expect(viewModel.isCommissionFree.value).toBe(true)
    expect(viewModel.premiumNote.value).toMatch(/^Et queden 4\.863,15\s€ sense comissió aquest mes$/)
    expect(viewModel.totalText.value).toMatch(/^136,85\s€$/)
    // The rows of the origin and the rate stay: the premium only changes the commission.
    expect(viewModel.chargeText.value).toBe('Compte en euros')
    expect(viewModel.rateText.value).toMatch(/^1 € = 1,10\s\$$/)
  })

  it('PEP-05 (US-42 criteri 3): past the limit only the excess pays: the red commission on it and the over-limit note', async () => {
    const { viewModel } = setUp(
      {
        getUser: vi.fn(() => Promise.resolve(izan)),
        getTransferQuote: vi.fn(() => Promise.resolve(premiumOverLimitQuote)),
      },
      mainDraft,
    )

    await viewModel.load()

    expect(viewModel.commissionText.value).toMatch(/^0,55\s€$/)
    expect(viewModel.isCommissionFree.value).toBe(false)
    expect(viewModel.premiumNote.value).toMatch(
      /^Passes el límit en 36,85\s€: només pagues comissió d'aquesta part$/,
    )
    expect(viewModel.totalText.value).toMatch(/^137,40\s€$/)
  })

  it('PEP-06 (US-42 AC-7): on 409 QUOTE_CHANGED the message shows, the new figures repaint and nothing is sent until it is confirmed again', async () => {
    // The premium month moved between the two screens: same payment, commission on the excess.
    const freshQuote: TransferQuoteJson = {
      currency: 'USD',
      amount: 15000,
      rateBps: 9123,
      eurAmount: 13685,
      source: 'main',
      subaccountBalance: 10961,
      commission: 55,
      charge: 13740,
      premium: { monthlyLimit: 500000, remainingThisMonth: 0, overLimit: 3685 },
    }
    let sends = 0
    const sendTransfer = vi.fn(() => {
      sends += 1
      if (sends === 1) {
        return Promise.reject({ code: 'QUOTE_CHANGED', message: 'x', details: { quote: freshQuote } })
      }
      return Promise.resolve(sentMain)
    })
    const { viewModel, dependencies } = setUp(
      { getUser: vi.fn(() => Promise.resolve(izan)), getTransferQuote: vi.fn(() => Promise.resolve(mainQuote)), sendTransfer },
      mainDraft,
    )
    await viewModel.load()

    const done = await viewModel.confirm()

    expect(done).toBe(false)
    expect(viewModel.submitError.value).toBe("El tipus de canvi ha canviat. Revisa l'import.")
    expect(viewModel.confirmation.value).toBeNull()
    expect(sends).toBe(1)
    // The screen paints the server's new numbers, which is what the next confirm sends.
    expect(viewModel.commissionText.value).toMatch(/^0,55\s€$/)
    expect(viewModel.premiumNote.value).toMatch(/^Passes el límit en 36,85\s€/)
    expect(viewModel.totalText.value).toMatch(/^137,40\s€$/)
    expect(viewModel.canConfirm.value).toBe(true)

    expect(await viewModel.confirm()).toBe(true)
    expect(dependencies.sendTransfer).toHaveBeenLastCalledWith(
      expect.objectContaining({ source: 'main', expectedCharge: 13740 }),
    )
  })

  it.each([
    ['INSUFFICIENT_BALANCE', 'No tens prou saldo.'],
    ['NETWORK_ERROR', messageForCode('NETWORK_ERROR')],
  ])('US-42 criteri 8: %s shows its message under the button and moves no balance', async (code, text) => {
    const { viewModel, dependencies } = setUp(
      { getTransferQuote: vi.fn(() => Promise.resolve(mainQuote)), sendTransfer: rejectWith(code) },
      mainDraft,
    )
    await viewModel.load()

    const done = await viewModel.confirm()

    expect(done).toBe(false)
    expect(viewModel.submitError.value).toBe(text)
    expect(viewModel.confirmation.value).toBeNull()
    expect(viewModel.balance.value).toBeNull()
    expect(dependencies.goHome).not.toHaveBeenCalled()
    // A failed send touches nothing: the confirmed quote stays on screen.
    expect(viewModel.totalText.value).toMatch(/^138,90\s€$/)
  })

  it.each<[string, ConfirmPaymentQuery]>([
    ['an unknown origin', { to: 'usr-05', amount: '2000', currency: 'USD', source: 'euros' }],
    ['an unknown currency', { to: 'usr-05', amount: '2000', currency: 'XYZ', source: 'subaccount' }],
    ['a currency draft with no source', { to: 'usr-05', amount: '2000', currency: 'USD' }],
    ['a euro draft that carries a source', { to: 'usr-05', amount: '2000', currency: 'EUR', source: 'subaccount' }],
  ])('a draft that is not one of ours (%s) cannot be confirmed', async (_case, query) => {
    const { viewModel, dependencies } = setUp({}, query)

    await viewModel.load()

    expect(viewModel.loadError.value).toBe(messageForCode('VALIDATION_ERROR'))
    expect(dependencies.getUser).not.toHaveBeenCalled()
    expect(dependencies.getTransferQuote).not.toHaveBeenCalled()
  })

  it('a euro draft that names EUR is still the euro send: no quote is asked', async () => {
    const { viewModel, dependencies } = setUp({}, { ...draft, currency: 'EUR' })

    await viewModel.load()

    expect(dependencies.getTransferQuote).not.toHaveBeenCalled()
    expect(viewModel.currency.value).toBeNull()
    expect(viewModel.amountText.value).toBeNull()
    expect(viewModel.balance.value).toBe(379521)
  })

  it('a quote that fails reads as its own message and leaves nothing to confirm', async () => {
    const { viewModel, dependencies } = setUp({ getTransferQuote: rejectWith('SUBACCOUNT_NOT_FOUND') }, usdDraft)

    await viewModel.load()

    expect(viewModel.loadError.value).toBe(messageForCode('SUBACCOUNT_NOT_FOUND'))
    expect(viewModel.recipient.value).toBeNull()
    expect(viewModel.canConfirm.value).toBe(false)
    expect(dependencies.sendTransfer).not.toHaveBeenCalled()
  })
})
