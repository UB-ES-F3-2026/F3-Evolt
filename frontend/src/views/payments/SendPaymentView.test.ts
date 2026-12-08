// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { DefineComponent } from 'vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import { mockBalance } from '@/mocks'
import { mockAddSubaccount } from '@/mocks/currencies'
import { setMockCurrentUser } from '@/mocks/mockUser'
import { DEMO_IDENTIFIER } from '@/mocks/seed'
import type { CurrencyCode } from '@/models/currency'
import { messageForCode } from '@/models/errorMessages'
import { formatMinor } from '@/models/money'
import type { TransferQuote } from '@/models/transfer'
import { usdQuote } from '@/models/transferQuote.fixture'
import SendPaymentView from './SendPaymentView.vue'

// The «Enviar» screen with the mocks behind it (the default in tests): the «Divisa»
// line of US-28 criteri 1 is fixed here, in the template where it lives.

/** A quote ask held back by `quoteGate` until the test decides its answer (§21.2). */
interface DeferredQuote {
  resolve: (quote: TransferQuote) => void
  reject: (failure: unknown) => void
}

// The real mock answers the quote instantly, so the «Calculant el canvi…» state of
// US-28 criteri 4 would never be visible: `active` holds the asks until the test answers.
const quoteGate = vi.hoisted(() => ({ active: false, pending: [] as DeferredQuote[] }))

vi.mock('@/services/payments/transfersService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/payments/transfersService')>()
  return {
    ...actual,
    // Only the quote can be held back: the limit keeps the real mock, the other tests read it.
    getTransferQuote: (currency: CurrencyCode, amount: number) => {
      if (!quoteGate.active) return actual.getTransferQuote(currency, amount)
      return new Promise<TransferQuote>((resolve, reject) => quoteGate.pending.push({ resolve, reject }))
    },
  }
})

function makeRouter(): Router {
  const nothing = { render: () => null }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: nothing },
      { path: '/pagaments', name: 'payments', component: nothing },
      // The screen is mounted by hand below: the routes only have to exist.
      { path: '/pagaments/enviar', name: 'send-payment', component: nothing },
      { path: '/pagaments/confirmar', name: 'confirm-payment', component: nothing },
      { path: '/requests', name: 'money-requests', component: nothing },
    ],
  })
}

async function open() {
  const router = makeRouter()
  await router.push('/pagaments/enviar?to=usr-02')
  await router.isReady()
  const view = mount(SendPaymentView, {
    props: { to: 'usr-02' },
    global: { plugins: [router] },
    // Attached, so `document.activeElement` tracks the focus moves the screen makes.
    attachTo: document.body,
  })
  await flushPromises()
  return view
}

function plain(text: string): string {
  return text.replace(/[\u00a0\u202f]/g, ' ')
}

function key(view: Awaited<ReturnType<typeof open>>, label: string) {
  const found = view.findAll('button.key').find((button) => button.text() === label)
  if (found === undefined) throw new Error(`No keypad button «${label}»`)
  return found
}

/** Microtasks, then the 300 ms status floor: only then is the quote (or its failure) applied. */
async function flushQuoteStatus(): Promise<void> {
  await flushPromises()
  vi.advanceTimersByTime(300)
  await flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  // Twice on purpose: each call fires the mock-user change notification that wipes the
  // mock session (mocks/index.ts, mocks/currencies.ts), so the subaccounts of another
  // test are gone whichever user they belong to (`null` still reads the demo account).
  setMockCurrentUser(DEMO_IDENTIFIER)
  setMockCurrentUser(null)
  document.body.innerHTML = ''
  quoteGate.active = false
  quoteGate.pending = []
})

afterEach(() => {
  vi.useRealTimers()
})

describe('SendPaymentView (US-28)', () => {
  it('PDP-01: with no currency subaccount the screen has no «Divisa» line and is the US-14 one', async () => {
    const view = await open()

    expect(view.find('.subaccount-picker').exists()).toBe(false)
    expect(view.find('#send-currency').exists()).toBe(false)
    expect(view.find('.amount-card').exists()).toBe(true)
    expect(plain(view.find('.amount').text())).toBe('0,00 €')
    expect(view.get('#payment-concept').attributes('placeholder')).toBe('Opcional')
    expect(view.html()).not.toContain('Saldo en')
  })

  it('PDP-02: with a currency subaccount «Divisa» sits under the recipient, offers EUR first and its own balance', async () => {
    mockAddSubaccount({ currency: 'USD' })

    const view = await open()

    // The order of the mockup: recipient, «Divisa», then the amount card.
    const order = view
      .findAll('.recipient, .subaccount-picker, .amount-card')
      .map((element) => element.attributes('class'))
    expect(order).toEqual(['recipient', 'subaccount-picker', 'card amount-card'])

    expect(view.get('label[for="send-currency"]').text()).toBe('Divisa')
    const options = view.findAll('#send-currency option').map((option) => plain(option.text()))
    expect(options).toEqual([
      `EUR · Euro · ${plain(formatMinor(mockBalance(), 'EUR'))}`,
      'USD · Dòlar nord-americà · 0,00 $',
    ])
    // EUR is the one selected by default (US-28 criteri 1).
    expect((view.get('#send-currency').element as HTMLSelectElement).value).toBe('EUR')
    expect(plain(view.find('.amount').text())).toBe('0,00 €')
  })

  it('PDP-03, PDP-06: with USD chosen the amount reads in dollars, the grey «Saldo en USD» line shows and a subaccount without enough says so', async () => {
    mockAddSubaccount({ currency: 'USD' })
    const view = await open()

    await view.get('#send-currency').setValue('USD')
    await flushPromises()

    expect(plain(view.find('.amount').text())).toBe('0,00 $')
    expect(plain(view.get('.balance').text())).toBe('Saldo en USD: 0,00 $')

    await key(view, '2').trigger('click')
    await key(view, '0').trigger('click')
    await flushQuoteStatus()

    // The mock subaccount starts empty, so the quote cannot be paid from it (criteri 4).
    expect(plain(view.find('.amount').text())).toBe('20,00 $')
    expect(plain(view.get('.balance').text())).toBe('Saldo en USD: 0,00 $')
    expect(view.get('[role="alert"]').text()).toBe('No tens prou saldo en USD.')
    expect(view.get('button.button').attributes('disabled')).toBeDefined()
  })

  it('PDP-02: the yen has no decimals, so the keypad offers no comma', async () => {
    mockAddSubaccount({ currency: 'JPY' })
    const view = await open()

    expect(key(view, ',')).toBeDefined()

    await view.get('#send-currency').setValue('JPY')
    await flushPromises()

    expect(view.findAll('button.key').map((button) => button.text())).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '0',
      '⌫',
    ])
    expect(plain(view.find('.amount').text())).toBe('0 ¥')
  })

  it('US-28 criteris 4/5: while the quote is in flight the screen says «Calculant el canvi…», and a failed quote offers to retry', async () => {
    mockAddSubaccount({ currency: 'USD' })
    quoteGate.active = true
    const view = await open()

    await view.get('#send-currency').setValue('USD')
    await key(view, '2').trigger('click')
    await key(view, '0').trigger('click')
    await flushPromises()

    // Two keys, two asks; the rejection that lands is the latest ask's (§21.2).
    expect(quoteGate.pending).toHaveLength(2)
    expect(view.find('[role="status"]').exists()).toBe(true)
    // The props, not the rendered text: the label is the component's contract, not its markup.
    const indicator = view.findComponent(LoadingIndicator as DefineComponent<{ label?: string; inline?: boolean }>)
    expect(indicator.props('label')).toBe('Calculant el canvi…')
    expect(view.get('button.button').attributes('disabled')).toBeDefined()

    quoteGate.pending[1].reject({ code: 'NETWORK_ERROR', message: 'lookup failed' })
    await flushQuoteStatus()

    // The message reads from the `code`, and the button is additive to it, not a copy.
    expect(view.get('[role="alert"]').text()).toBe(messageForCode('NETWORK_ERROR'))
    expect(view.get('button.retry-quote').text()).toBe('Reintentar')

    await view.get('button.retry-quote').trigger('click')
    await flushPromises()
    // The retry moves the focus to the amount card, not back to the top of the screen.
    expect(document.activeElement).toBe(view.get('.amount-card').element)
    expect(quoteGate.pending).toHaveLength(3)
    expect(view.find('[role="status"]').exists()).toBe(true)

    // A quote the subaccount can pay recovers the screen with no message.
    quoteGate.pending[2].resolve(usdQuote())
    await flushQuoteStatus()

    expect(view.find('[role="status"]').exists()).toBe(false)
    expect(view.find('[role="alert"]').exists()).toBe(false)
    expect(view.find('button.retry-quote').exists()).toBe(false)
    expect(view.get('button.button').attributes('disabled')).toBeUndefined()
  })
})
