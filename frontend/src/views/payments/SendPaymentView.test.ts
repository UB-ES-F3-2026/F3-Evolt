// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { mockBalance } from '@/mocks'
import { mockAddSubaccount } from '@/mocks/currencies'
import { setMockCurrentUser } from '@/mocks/mockUser'
import { DEMO_IDENTIFIER } from '@/mocks/seed'
import { formatMinor } from '@/models/money'
import SendPaymentView from './SendPaymentView.vue'

// The «Enviar» screen with the mocks behind it (the default in tests): the «Divisa»
// line of US-28 criteri 1 is fixed here, in the template where it lives.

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
  const view = mount(SendPaymentView, { props: { to: 'usr-02' }, global: { plugins: [router] } })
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

beforeEach(() => {
  // Twice on purpose: each call fires the mock-user change notification that wipes the
  // mock session (mocks/index.ts, mocks/currencies.ts), so the subaccounts of another
  // test are gone whichever user they belong to (`null` still reads the demo account).
  setMockCurrentUser(DEMO_IDENTIFIER)
  setMockCurrentUser(null)
  document.body.innerHTML = ''
})

describe('SendPaymentView (US-28)', () => {
  it('PDP-01: with no currency subaccount the screen has no «Divisa» line and is the US-14 one', async () => {
    const view = await open()

    expect(view.find('.subaccount-picker').exists()).toBe(false)
    expect(view.find('#send-currency').exists()).toBe(false)
    expect(view.find('.amount-card').exists()).toBe(true)
    expect(plain(view.find('.amount').text())).toBe('0,00 €')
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
    await flushPromises()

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
})
