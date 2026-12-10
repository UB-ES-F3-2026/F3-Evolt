import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { totalInEurosMinor, type Subaccount, type SubaccountList } from '@/models/currency'
import { messageForCode } from '@/models/errorMessages'
import { makeHome } from '@/mocks/fixtures'
import type { TransferLimit, TransferQuote } from '@/models/transfer'
import { usdQuote } from '@/models/transferQuote.fixture'
import type { UserSummary } from '@/models/user'
import { useSendPaymentViewModel, type PaymentDraft, type SendPaymentDependencies } from './useSendPaymentViewModel'

const usuariNou: UserSummary = { id: 'usr-02', name: 'Usuari nou', username: 'buit' }
const home = makeHome({ balance: 379521, totalSaved: 30000 })
const fullLimit: TransferLimit = { dailyLimit: 100000, remainingToday: 100000 }

const USD_SUBACCOUNT: Subaccount = { id: 'sub-01', code: 'USD', balance: 10961 }
const JPY_SUBACCOUNT: Subaccount = { id: 'sub-02', code: 'JPY', balance: 1200 }

/** The §12.3 contract of GET /subaccounts: the owned rows plus the server's total in euros. */
function fakeList(...items: Subaccount[]): SubaccountList {
  return { items, totalInEuros: totalInEurosMinor(items) }
}

function setUp(overrides: Partial<SendPaymentDependencies> = {}, to: string | undefined = 'usr-02') {
  const dependencies: SendPaymentDependencies = {
    getUser: vi.fn((_id: string) => Promise.resolve(usuariNou)),
    getHome: vi.fn(() => Promise.resolve(home)),
    getTransferLimit: vi.fn(() => Promise.resolve(fullLimit)),
    getSubaccounts: vi.fn(() => Promise.resolve(fakeList())),
    getTransferQuote: vi.fn(() => Promise.resolve(usdQuote())),
    // No status floor unless a test asks for it, so the microtask helpers stay enough.
    quoteStatusMinMs: 0,
    goToConfirm: vi.fn(() => Promise.resolve()),
    ...overrides,
  }
  return { viewModel: useSendPaymentViewModel(to, dependencies), dependencies }
}

function typeOnKeypad(viewModel: ReturnType<typeof useSendPaymentViewModel>, keys: string): void {
  for (const key of keys) viewModel.pressKey(key)
}

/** The watcher asks the quote on the next flush; the answer lands on the microtask after it. */
async function flushQuote(): Promise<void> {
  await nextTick()
  await Promise.resolve()
  await Promise.resolve()
}

/** Non-breaking spaces normalised, so the literals of the mockups can be compared as written. */
function plain(text: string): string {
  return text.replace(/[\u00a0\u202f]/g, ' ')
}

describe('useSendPaymentViewModel', () => {
  it('CUP-08, CUP-09, ENP-01: asks the recipient of `?to=`, the balance and the limit on opening', async () => {
    const { viewModel, dependencies } = setUp()

    await viewModel.load()

    expect(dependencies.getUser).toHaveBeenCalledWith('usr-02')
    expect(viewModel.recipient.value).toEqual(usuariNou)
    expect(viewModel.balance.value).toBe(379521)
    expect(dependencies.getTransferLimit).toHaveBeenCalledOnce()
  })

  it('CUP-10: an id that is not a user shows «No hem trobat aquest destinatari.» and offers to choose again', async () => {
    const { viewModel } = setUp({ getUser: vi.fn(() => Promise.reject({ code: 'RECIPIENT_NOT_FOUND', message: 'x' })) })

    await viewModel.load()

    expect(viewModel.error.value).toBe(messageForCode('RECIPIENT_NOT_FOUND'))
    expect(viewModel.isRecipientMissing.value).toBe(true)
  })

  it('without `?to=` there is nobody to send to, without asking the API', async () => {
    // An empty `?to=` reads like a missing one.
    const { viewModel, dependencies } = setUp({}, '')

    await viewModel.load()

    expect(dependencies.getUser).not.toHaveBeenCalled()
    expect(viewModel.isRecipientMissing.value).toBe(true)
  })

  it('a network error can be tried again: it is not a missing recipient', async () => {
    const { viewModel } = setUp({ getHome: vi.fn(() => Promise.reject({ code: 'NETWORK_ERROR', message: 'x' })) })

    await viewModel.load()

    expect(viewModel.error.value).toBe(messageForCode('NETWORK_ERROR'))
    expect(viewModel.isRecipientMissing.value).toBe(false)
  })

  it('«Continuar» stays disabled, with no message, while the amount is empty or zero', async () => {
    const { viewModel } = setUp()
    await viewModel.load()

    expect(viewModel.canContinue.value).toBe(false)
    typeOnKeypad(viewModel, '0')
    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canContinue.value).toBe(false)
  })

  it('ENP-02: more than the balance says «No tens prou saldo.» and disables «Continuar»', async () => {
    const { viewModel } = setUp()
    await viewModel.load()

    typeOnKeypad(viewModel, '4000')

    expect(viewModel.amountError.value).toBe('No tens prou saldo.')
    expect(viewModel.canContinue.value).toBe(false)
  })

  it('ENP-03: more than what is left of today\'s limit says the limit and disables «Continuar»', async () => {
    const { viewModel } = setUp({ getTransferLimit: vi.fn(() => Promise.resolve({ dailyLimit: 100000, remainingToday: 98000 })) })
    await viewModel.load()

    typeOnKeypad(viewModel, '981')

    expect(viewModel.amountError.value).toMatch(/^Has superat el límit diari de 1\.000,00\s€\.$/)
    expect(viewModel.canContinue.value).toBe(false)
  })

  it('EN-12: exactly the daily limit of a fresh day is allowed (1.000,00 €)', async () => {
    const { viewModel } = setUp({ getTransferLimit: vi.fn(() => Promise.resolve({ dailyLimit: 100000, remainingToday: 100000 })) })
    await viewModel.load()

    typeOnKeypad(viewModel, '1000')

    // Only strictly over is blocked (ENP-03); arriving exactly at the limit is not (docs/api.md §13.5).
    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canContinue.value).toBe(true)
  })

  it('ENP-04: «Continuar» hands the recipient, the amount in cents and the clean concept to «Confirmar»', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()
    typeOnKeypad(viewModel, '20')
    viewModel.concept.value = '  El sopar de divendres  '

    const went = await viewModel.continueToConfirm()

    expect(went).toBe(true)
    expect(dependencies.goToConfirm).toHaveBeenCalledWith({ to: 'usr-02', amount: 2000, concept: 'El sopar de divendres' })
  })

  it('ENP-10: a blank concept is no concept', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()
    typeOnKeypad(viewModel, '20')
    viewModel.concept.value = '   '

    await viewModel.continueToConfirm()

    expect(dependencies.goToConfirm).toHaveBeenCalledWith({ to: 'usr-02', amount: 2000, concept: null })
  })

  it('does not go on while the amount cannot be sent', async () => {
    const { viewModel, dependencies } = setUp()
    await viewModel.load()

    expect(await viewModel.continueToConfirm()).toBe(false)
    expect(dependencies.goToConfirm).not.toHaveBeenCalled()
  })

  it('#212: a new `?to=` in the same screen asks the new recipient on the next load', async () => {
    const huabin: UserSummary = { id: 'usr-04', name: 'Huabin', username: '123huabin123' }
    const to = ref('usr-02')
    const getUser = vi.fn((id: string) => Promise.resolve(id === 'usr-04' ? huabin : usuariNou))
    const viewModel = useSendPaymentViewModel(to, {
      getUser,
      getHome: () => Promise.resolve(home),
      getTransferLimit: () => Promise.resolve(fullLimit),
      getSubaccounts: () => Promise.resolve(fakeList()),
      getTransferQuote: () => Promise.resolve(usdQuote()),
      quoteStatusMinMs: 0,
      goToConfirm: () => Promise.resolve(),
    })
    await viewModel.load()

    to.value = 'usr-04'
    await viewModel.load()

    expect(getUser).toHaveBeenLastCalledWith('usr-04')
    expect(viewModel.recipient.value).toEqual(huabin)
  })

  it('PDP-01: with no currency sub-account there is no selector and «Enviar» is the US-14 screen', async () => {
    const drafts: PaymentDraft[] = []
    const goToConfirm = vi.fn((draft: PaymentDraft) => {
      drafts.push(draft)
      return Promise.resolve()
    })
    const { viewModel } = setUp({ goToConfirm })

    await viewModel.load()

    expect(viewModel.hasCurrencySelector.value).toBe(false)
    expect(viewModel.currency.value).toBe('EUR')
    typeOnKeypad(viewModel, '20')
    expect(plain(viewModel.amountText.value)).toBe('20,00 €')
    expect(viewModel.currencyBalanceText.value).toBeNull()
    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canContinue.value).toBe(true)
    await viewModel.continueToConfirm()
    // No currency, no source: the euro draft is exactly the US-14 one.
    expect(goToConfirm).toHaveBeenCalledWith({ to: 'usr-02', amount: 2000, concept: null })
    expect(Object.keys(drafts[0])).toEqual(['to', 'amount', 'concept'])
  })

  it('PDP-02: the selector offers EUR with the live balance first, then every currency sub-account', async () => {
    const { viewModel } = setUp({ getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT, JPY_SUBACCOUNT))) })

    await viewModel.load()

    expect(viewModel.hasCurrencySelector.value).toBe(true)
    expect(viewModel.currencyOptions.value).toEqual([
      { code: 'EUR', name: 'Euro', balanceMinor: 379521 },
      { code: 'USD', name: 'Dòlar nord-americà', balanceMinor: 10961 },
      { code: 'JPY', name: 'Ien japonès', balanceMinor: 1200 },
    ])
    // EUR is the default of the mockup (US-28 criteri 1).
    expect(viewModel.currency.value).toBe('EUR')
  })

  it('PDP-03: with USD chosen the amount is written in dollars and the grey subaccount balance sits under it', async () => {
    const { viewModel } = setUp({ getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))) })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    await flushQuote()

    // Nothing typed yet: «Continuar» is disabled and the balance line is already there.
    expect(plain(viewModel.amountText.value)).toBe('0,00 $')
    expect(plain(viewModel.currencyBalanceText.value ?? '')).toBe('109,61 $')
    expect(viewModel.canContinue.value).toBe(false)

    typeOnKeypad(viewModel, '20')
    await flushQuote()

    expect(plain(viewModel.amountText.value)).toBe('20,00 $')
    expect(plain(viewModel.currencyBalanceText.value ?? '')).toBe('109,61 $')
    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canContinue.value).toBe(true)
  })

  it('PDP-03: an amount of 0 keeps «Continuar» disabled and asks no quote', async () => {
    const { viewModel, dependencies } = setUp({ getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))) })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(viewModel, '0')
    await flushQuote()

    expect(viewModel.canContinue.value).toBe(false)
    expect(viewModel.quote.value).toBeNull()
    expect(dependencies.getTransferQuote).not.toHaveBeenCalled()
  })

  // The PDP-06 row of docs/proves-multidivisa.md is the pre-US-42 one: it expected the
  // subaccount text for both quotes. US-42 makes the euros a valid origin, so only the
  // null source blocks now (§21.2).
  it('PDP-06 (US-42 AC-1/AC-2): a quote the euros can pay goes on, and only no origin at all says «No tens prou saldo.»', async () => {
    // 109,62 $ is one cent over the sub-account's 109,61 $, so §21.2 answers `source: 'main'`
    // with the coherent figures of §21.1: 100,01 € + the 1,50 € commission.
    const { viewModel } = setUp({
      getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
      getTransferQuote: vi.fn(() =>
        Promise.resolve(usdQuote({ amount: 10962, source: 'main', eurAmount: 10001, commission: 150, charge: 10151 })),
      ),
    })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(viewModel, '109,62')
    await flushQuote()

    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canContinue.value).toBe(true)

    // The no-origin example of the view test: 4.100,00 $ cost 3.796,54 € with the
    // commission, 1,33 € more than the 3.795,21 € of the euros.
    const blocked = setUp({
      getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
      getTransferQuote: vi.fn(() =>
        Promise.resolve(
          usdQuote({ amount: 410000, source: null, eurAmount: 374043, commission: 5611, charge: 379654 }),
        ),
      ),
    })
    await blocked.viewModel.load()

    blocked.viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(blocked.viewModel, '4100')
    await flushQuote()

    expect(blocked.viewModel.amountError.value).toBe('No tens prou saldo.')
    expect(blocked.viewModel.canContinue.value).toBe(false)
  })

  it('US-42 AC-1: a quote the euros can pay keeps «Continuar» active and hands the draft its origin and charge', async () => {
    // 109,62 $ is one cent over the sub-account's 109,61 $, so §21.2 answers `source: 'main'`.
    const { viewModel, dependencies } = setUp({
      getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
      getTransferQuote: vi.fn(() =>
        Promise.resolve(usdQuote({ amount: 10962, source: 'main', eurAmount: 10001, commission: 150, charge: 10151 })),
      ),
    })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(viewModel, '109,62')
    await flushQuote()

    // The euros origin pays it (§21.2): no «No tens prou saldo.» and the screen goes on.
    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canContinue.value).toBe(true)

    expect(await viewModel.continueToConfirm()).toBe(true)
    // The origin and the charge it confirmed travel to «Confirmar» (§21.3).
    expect(dependencies.goToConfirm).toHaveBeenCalledWith({
      to: 'usr-02',
      amount: 10962,
      concept: null,
      currency: 'USD',
      source: 'main',
      expectedCharge: 10151,
    })
  })

  it('US-42 AC-2: no origin at all says «No tens prou saldo.», disables «Continuar» and sends nothing', async () => {
    // The same no-origin example as the view test: 4.100,00 $ cost 3.796,54 € with the
    // commission, 1,33 € more than the euros hold, so no origin can pay.
    const { viewModel, dependencies } = setUp({
      getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
      getTransferQuote: vi.fn(() =>
        Promise.resolve(
          usdQuote({ amount: 410000, source: null, eurAmount: 374043, commission: 5611, charge: 379654 }),
        ),
      ),
    })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(viewModel, '4100')
    await flushQuote()

    // The null origin wins over the limit: `transferQuoteError` checks `source` first
    // (§21.3 balance before limit), so this is never the daily-limit text.
    expect(viewModel.amountError.value).toBe('No tens prou saldo.')
    expect(viewModel.canContinue.value).toBe(false)
    expect(await viewModel.continueToConfirm()).toBe(false)
    expect(dependencies.goToConfirm).not.toHaveBeenCalled()
  })

  it('US-42 AC-12: over the daily limit from the euros says the limit, not the balance', async () => {
    const { viewModel } = setUp({
      getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
      getTransferLimit: vi.fn(() => Promise.resolve({ dailyLimit: 100000, remainingToday: 1000 })),
      getTransferQuote: vi.fn(() => Promise.resolve(usdQuote({ source: 'main', eurAmount: 1825, charge: 1875 }))),
    })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(viewModel, '20')
    await flushQuote()

    // §21.5 counts `eurAmount` for both origins: the limit wins, never the balance text.
    expect(viewModel.amountError.value).toMatch(/^Has superat el límit diari de 1\.000,00\s€\.$/)
    expect(viewModel.amountError.value).not.toBe('No tens prou saldo.')
    expect(viewModel.canContinue.value).toBe(false)
  })

  it('US-42 AC-12: the limit counts the converted euros, not the charge with its commission', async () => {
    const { viewModel } = setUp({
      getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
      getTransferLimit: vi.fn(() => Promise.resolve({ dailyLimit: 100000, remainingToday: 1850 })),
      getTransferQuote: vi.fn(() => Promise.resolve(usdQuote({ source: 'main', eurAmount: 1825, commission: 50, charge: 1875 }))),
    })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(viewModel, '20')
    await flushQuote()

    // §21.5 counts `eurAmount` (18,25 €) without the commission: the 18,75 € charge over
    // the 18,50 € left must not block, or the check would be reading `charge`.
    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canContinue.value).toBe(true)
  })

  it('PDP-07 (US-28 criteri 5): the daily limit counts the euros of the quote and blocks above it', async () => {
    const { viewModel } = setUp({
      getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
      getTransferLimit: vi.fn(() => Promise.resolve({ dailyLimit: 100000, remainingToday: 1000 })),
      getTransferQuote: vi.fn(() => Promise.resolve(usdQuote({ eurAmount: 1825, charge: 1825 }))),
    })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(viewModel, '20')
    await flushQuote()

    expect(viewModel.amountError.value).toMatch(/^Has superat el límit diari de 1\.000,00\s€\.$/)
    expect(viewModel.canContinue.value).toBe(false)
  })

  it('PDP-07: a subaccount with enough balance and within the limit goes on with no message', async () => {
    const { viewModel } = setUp({
      getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
      getTransferLimit: vi.fn(() => Promise.resolve({ dailyLimit: 100000, remainingToday: 5000 })),
    })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(viewModel, '20')
    await flushQuote()

    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canContinue.value).toBe(true)
  })

  it('with the yen the amount has no decimals, the comma is not a key and the quote asks whole yen', async () => {
    const { viewModel, dependencies } = setUp({ getSubaccounts: vi.fn(() => Promise.resolve(fakeList(JPY_SUBACCOUNT))) })
    await viewModel.load()

    viewModel.currency.value = 'JPY'
    await flushQuote()
    typeOnKeypad(viewModel, '5700,')
    await flushQuote()

    // The comma of `pressAmountKey` never lands on a currency without decimals.
    expect(viewModel.amount.value).toBe('5700')
    expect(plain(viewModel.amountText.value)).toBe('5.700 ¥')
    expect(dependencies.getTransferQuote).toHaveBeenCalledWith('JPY', 5700)
  })

  it('only the answer of the last amount asked lands in the quote', async () => {
    const answers: ((quote: TransferQuote) => void)[] = []
    const { viewModel } = setUp({
      getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
      getTransferQuote: vi.fn(() => new Promise<TransferQuote>((resolve) => answers.push(resolve))),
    })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(viewModel, '2')
    await flushQuote()
    typeOnKeypad(viewModel, '0')
    await flushQuote()
    expect(answers).toHaveLength(2)

    // The latest amount answers first; the stale answer of «2,00 $» arrives later and is dropped.
    answers[1](usdQuote({ amount: 2000, eurAmount: 1825 }))
    await flushQuote()
    answers[0](usdQuote({ amount: 200, eurAmount: 183, source: 'main' }))
    await flushQuote()

    expect(viewModel.quote.value?.amount).toBe(2000)
    expect(viewModel.quote.value?.eurAmount).toBe(1825)
    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canContinue.value).toBe(true)
  })

  it('a quote that cannot be asked shows the message of its code and disables «Continuar»', async () => {
    const { viewModel } = setUp({
      getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
      getTransferQuote: vi.fn(() => Promise.reject({ code: 'NETWORK_ERROR', message: 'lookup failed' })),
    })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(viewModel, '20')
    await flushQuote()

    // Read from `code`, never from the server's `message`.
    expect(viewModel.amountError.value).toBe(messageForCode('NETWORK_ERROR'))
    expect(viewModel.canContinue.value).toBe(false)
  })

  it('PDP-04: a payment in a currency travels to «Confirmar» with its currency and its source', async () => {
    const { viewModel, dependencies } = setUp({ getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))) })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(viewModel, '20')
    await flushQuote()

    expect(await viewModel.continueToConfirm()).toBe(true)
    expect(dependencies.goToConfirm).toHaveBeenCalledWith({
      to: 'usr-02',
      amount: 2000,
      concept: null,
      currency: 'USD',
      source: 'subaccount',
    })
  })

  it('US-28 AC1: every entry to «Enviar» starts on the euros, even when the currency is still owned', async () => {
    const { viewModel } = setUp({ getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))) })
    await viewModel.load()
    viewModel.currency.value = 'USD'
    await flushQuote()
    typeOnKeypad(viewModel, '20')
    viewModel.concept.value = 'El sopar de divendres'

    await viewModel.load()
    await flushQuote()

    // Neither the currency nor the typed draft survives a reload (#212): even a currency the
    // account still owns goes back, and its foreign digits are not re-read with EUR decimals.
    expect(viewModel.hasCurrencySelector.value).toBe(true)
    expect(viewModel.currency.value).toBe('EUR')
    expect(viewModel.amount.value).toBe('')
    expect(viewModel.concept.value).toBe('')
    expect(viewModel.quote.value).toBeNull()
    expect(plain(viewModel.amountText.value)).toBe('0,00 €')
  })

  it('while the quote is in flight the VM exposes it, with no verdict and «Continuar» disabled', async () => {
    const answers: ((quote: TransferQuote) => void)[] = []
    const { viewModel, dependencies } = setUp({
      getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
      getTransferQuote: vi.fn(() => new Promise<TransferQuote>((resolve) => answers.push(resolve))),
    })
    await viewModel.load()

    viewModel.currency.value = 'USD'
    typeOnKeypad(viewModel, '20')
    await flushQuote()

    expect(dependencies.getTransferQuote).toHaveBeenCalledWith('USD', 2000)
    expect(viewModel.isQuoting.value).toBe(true)
    expect(viewModel.canRetryQuote.value).toBe(false)
    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canContinue.value).toBe(false)

    // The answer clears the in-flight state and the screen can go on.
    answers[answers.length - 1](usdQuote())
    await flushQuote()
    expect(viewModel.isQuoting.value).toBe(false)
    expect(viewModel.canContinue.value).toBe(true)
  })

  it('retryQuote asks the quote again after a failure and clears it', async () => {
    const calls: { resolve: (quote: TransferQuote) => void; reject: (failure: unknown) => void }[] = []
    const { viewModel, dependencies } = setUp({
      getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
      getTransferQuote: vi.fn(
        () => new Promise<TransferQuote>((resolve, reject) => calls.push({ resolve, reject })),
      ),
    })
    await viewModel.load()
    typeOnKeypad(viewModel, '20')
    viewModel.currency.value = 'USD'
    await flushQuote()
    calls[0].reject({ code: 'NETWORK_ERROR', message: 'lookup failed' })
    await flushQuote()

    // Read from `code`, never from the server's `message` (the same contract as the screen).
    expect(viewModel.canRetryQuote.value).toBe(true)
    expect(viewModel.canContinue.value).toBe(false)

    viewModel.retryQuote()
    await flushQuote()
    calls[calls.length - 1].resolve(usdQuote())
    await flushQuote()

    expect(dependencies.getTransferQuote).toHaveBeenCalledTimes(2)
    expect(viewModel.quote.value).toEqual(usdQuote())
    expect(viewModel.canRetryQuote.value).toBe(false)
    expect(viewModel.canContinue.value).toBe(true)
  })

  it('retryQuote does nothing without a failure to retry', async () => {
    const { viewModel, dependencies } = setUp({ getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))) })
    await viewModel.load()
    typeOnKeypad(viewModel, '20')
    viewModel.currency.value = 'USD'
    await flushQuote()

    expect(viewModel.canRetryQuote.value).toBe(false)
    viewModel.retryQuote()
    await flushQuote()

    expect(dependencies.getTransferQuote).toHaveBeenCalledOnce()
    expect(viewModel.canContinue.value).toBe(true)
  })

  it('a quote that never answers reads as a network failure after the timeout, and a late answer is ignored', async () => {
    vi.useFakeTimers()
    try {
      const answers: ((quote: TransferQuote) => void)[] = []
      const { viewModel } = setUp({
        getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
        getTransferQuote: vi.fn(() => new Promise<TransferQuote>((resolve) => answers.push(resolve))),
      })
      await viewModel.load()
      viewModel.currency.value = 'USD'
      typeOnKeypad(viewModel, '20')
      await flushQuote()

      expect(viewModel.isQuoting.value).toBe(true)

      vi.advanceTimersByTime(8000)

      expect(viewModel.isQuoting.value).toBe(false)
      expect(viewModel.quote.value).toBeNull()
      expect(viewModel.canRetryQuote.value).toBe(true)
      expect(viewModel.canContinue.value).toBe(false)
      expect(viewModel.amountError.value).toBe(messageForCode('NETWORK_ERROR'))

      // A late answer of the ask that timed out is dropped: its sequence no longer matches.
      answers[answers.length - 1](usdQuote())
      await flushQuote()
      expect(viewModel.quote.value).toBeNull()
      expect(viewModel.canRetryQuote.value).toBe(true)
      expect(viewModel.isQuoting.value).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('the «Calculant el canvi…» status stays up at least the floor before a fast answer lands', async () => {
    vi.useFakeTimers()
    try {
      const { viewModel } = setUp({
        getSubaccounts: vi.fn(() => Promise.resolve(fakeList(USD_SUBACCOUNT))),
        quoteStatusMinMs: 300,
      })
      await viewModel.load()
      viewModel.currency.value = 'USD'
      typeOnKeypad(viewModel, '20')
      await flushQuote()

      // The answer has arrived, but the floor has not elapsed: the status is still up.
      expect(viewModel.isQuoting.value).toBe(true)
      expect(viewModel.quote.value).toBeNull()

      vi.advanceTimersByTime(299)
      await flushQuote()
      expect(viewModel.isQuoting.value).toBe(true)

      vi.advanceTimersByTime(1)
      await flushQuote()
      expect(viewModel.isQuoting.value).toBe(false)
      expect(viewModel.quote.value?.amount).toBe(2000)
      expect(viewModel.canContinue.value).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})
