// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter, type RouteLocationNormalized, RouterView, type Router } from 'vue-router'
import { mockBalance } from '@/mocks'
import { mockAddSubaccount, mockSetSubaccountBalance } from '@/mocks/currencies'
import { setMockCurrentUser } from '@/mocks/mockUser'
import { setMockPremium } from '@/mocks/premium'
import { DEMO_IDENTIFIER } from '@/mocks/seed'
import ConfirmPaymentView from './ConfirmPaymentView.vue'
import HomeView from '@/views/home/HomeView.vue'
import MovementsView from '@/views/movements/MovementsView.vue'

// The whole refresh chain of US-14 (T14.4) with the real mocks behind the real
// screens: sending through «Confirmar» records the movement in the same mock
// account that «Inici» and «Moviments» read (mocks/transfers.ts → mocks/index.ts).
// The mocks only hold the sender's account, so the receiver's +amount is proved
// on the backend side; here it shows up as the recipient named in the tick.

const AMOUNT_CENTS = 2000
const CONCEPT = 'El sopar de divendres'
const confirmUrl = `/pagaments/confirmar?to=usr-02&amount=${AMOUNT_CENTS}&concept=${encodeURIComponent(CONCEPT)}`

// jsdom has no IntersectionObserver; an idle one keeps the sentinel quiet, so only
// the first page asked on mount loads.
class IdleObserver {
  constructor(_callback: IntersectionObserverCallback, _options?: IntersectionObserverInit) {}
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return []
  }
}

function plain(text: string): string {
  return text.replace(/[\u00a0\u202f]/g, ' ')
}

function queryText(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function makeRouter(): Router {
  const nothing = { render: () => null }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: HomeView },
      { path: '/movements', name: 'movements', component: MovementsView },
      // The menu and the level row of Inici link to «Perfil» (US-24).
      { path: '/profile', name: 'profile', component: { template: '<div />' } },
      {
        path: '/pagaments/confirmar',
        name: 'confirm-payment',
        component: ConfirmPaymentView,
        props: (route: RouteLocationNormalized) => ({
          to: queryText(route.query.to),
          amount: queryText(route.query.amount),
          concept: queryText(route.query.concept),
          currency: queryText(route.query.currency),
          source: queryText(route.query.source),
        }),
      },
      { path: '/pagaments', name: 'payments', component: nothing },
      // Test-only record: «Confirmar» links back to «Enviar» (US-28).
      { path: '/pagaments/enviar', name: 'send-payment', component: nothing },
      { path: '/recarregar', name: 'topup', component: nothing },
      { path: '/guardioles', name: 'pots', component: nothing },
      { path: '/divises', name: 'currencies', component: nothing },
      { path: '/movements/:movementId', name: 'movement', component: nothing },
    ],
  })
}

const Host = defineComponent({ render: () => h(RouterView) })

beforeEach(() => {
  globalThis.IntersectionObserver = IdleObserver as unknown as typeof IntersectionObserver
  // Twice on purpose: each call fires the mock-user change notification that wipes the
  // mock session (mocks/index.ts, mocks/transfers.ts), so leftovers from another test
  // are reset whichever user they belong to. Ending as `null` still reads the demo
  // account because `null` counts as the demo user in mocks/seed.ts (hasDemoData).
  setMockCurrentUser(DEMO_IDENTIFIER)
  setMockCurrentUser(null)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('T14.4 — cada text literal ha de quedar fixat per un test (D6, US-14)', () => {
  it('after a successful send the tick reads «Has enviat 20,00 € a Usuari nou», the viewmodel alone goes back to Inici, and Inici and Moviments show the fresh data just by mounting again, with no manual reload (ENP-04 summary, ENP-05 tick + 1,5 s return, ENP-06 Inici updated)', async () => {
    const router = makeRouter()
    await router.push(confirmUrl)
    await router.isReady()
    const view = mount(Host, { global: { plugins: [router] } })
    await flushPromises()

    // The summary before sending: recipient, amount and balance (mockup US-14).
    expect(view.text()).toContain('Usuari nou')
    expect(plain(view.text())).toContain('20,00 €')
    expect(view.text()).toContain(CONCEPT)
    expect(plain(view.text())).toContain('Saldo disponible')

    // D6: the exact literals of ENP-04, not just that something looks similar.
    expect(view.get('button.button').text()).toBe('Confirmar enviament')
    expect(view.findAll('.summary dt').map((dt) => dt.text())).toEqual([
      'Destinatari',
      'Import',
      'Concepte',
      'Saldo disponible',
    ])

    const balanceBefore = mockBalance()

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    // The click handler runs synchronously: it flips isSubmitting before the send
    // resolves, so the button re-renders «Enviant…» on the very next tick.
    const click = view.get('button.button').trigger('click')
    await view.vm.$nextTick()
    expect(view.get('button.button').text()).toBe('Enviant…')
    await click
    await flushPromises()

    // D6: the green tick is the literal of the success (mockup US-14-exit-tic-verd),
    // already with the new balance of the same response (§13.4), as ENP-05 reads it.
    const status = view.get('[role="status"]')
    expect(status.get('.success-text').text()).toMatch(/^Has enviat 20,00\s€ a Usuari nou$/)
    expect(plain(status.get('.success-balance').text())).toMatch(/^Saldo disponible:\s*3\.775,21\s€$/)

    // The 1,5 s of the confirmation pass and the viewmodel itself replaces the route:
    // nobody clicks or reloads anything.
    vi.advanceTimersByTime(1500)
    await flushPromises()
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('home')

    // The refresh contract: «Inici» is a new mount and its load() on mount brings the
    // state after the transfer — the balance went down by the amount sent.
    const balanceAfter = mockBalance()
    expect(balanceAfter).toBe(balanceBefore - AMOUNT_CENTS)
    const homeText = plain(view.text())
    // Display literals, not recomputed values: the seed balance after sending 20,00 €.
    expect(homeText).toContain('3.775,21 €')
    expect(homeText).toContain(CONCEPT)
    expect(homeText).toContain('−20,00 €')

    // The same for «Moviments»: mounted by the router it asks its first page on mount
    // and the new movement is the first row, newest first (docs/api.md §4.2, P4).
    await router.push({ name: 'movements' })
    await flushPromises()

    const rows = view.findAll('li.movement-row')
    expect(rows).toHaveLength(20)
    expect(rows[0].text()).toContain(CONCEPT)
    expect(plain(rows[0].text())).toContain('−20,00 €')
  })

  it('un enviament en dòlars des del subcompte mostra «Es cobra de: Subcompte USD» i el saldo que hi quedarà, i el tic verd porta el saldo del subcompte (US-28 criteri 3 i 6, PDP-04 i PDP-05)', async () => {
    // The US-28 starting point: the person owns the dollar sub-account with 109,61 $ (CV-01).
    mockAddSubaccount({ currency: 'USD' })
    mockSetSubaccountBalance('USD', 10961)

    const router = makeRouter()
    await router.push(`${confirmUrl}&currency=USD&source=subaccount`)
    await router.isReady()
    const view = mount(Host, { global: { plugins: [router] } })
    await flushPromises()

    // The summary of US-28-confirmar-subcompte: no conversion, no commission and no euro
    // figure, and the balance the sub-account keeps (109,61 $ − 20,00 $, criteri 3).
    const summary = view.get('.summary')
    expect(summary.findAll('dt').map((dt) => dt.text())).toEqual([
      'Destinatari',
      'Import',
      'Concepte',
      'Es cobra de',
      'Saldo en USD',
    ])
    expect(plain(summary.text())).toContain('20,00 $')
    expect(plain(summary.text())).toContain('Subcompte USD')
    expect(plain(summary.text())).toContain('89,61 $')
    expect(plain(summary.text())).not.toContain('€')
    expect(plain(summary.text())).not.toContain('Saldo disponible')

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await view.get('button.button').trigger('click')
    await flushPromises()

    // US-28-exit: the tick names the amount in the currency and the sub-account's balance.
    const status = view.get('[role="status"]')
    expect(plain(status.get('.success-text').text())).toMatch(/^Has enviat 20,00 \$ a Usuari nou$/)
    expect(plain(status.get('.success-balance').text())).toMatch(/^Saldo en USD:\s*89,61 \$?$/)

    vi.advanceTimersByTime(1500)
    await flushPromises()
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('home')
  })

  it('with a recipient that does not exist the screen reads «Torna a triar el destinatari» and renders neither a summary nor «Confirmar enviament» (US-14.md, casos especials: destinatari inexistent)', async () => {
    const router = makeRouter()
    await router.push('/pagaments/confirmar?to=usr-99&amount=2000')
    await router.isReady()
    const view = mount(Host, { global: { plugins: [router] } })
    await flushPromises()

    // The message and the way out, exactly as US-14 writes them.
    expect(view.text()).toContain('No hem trobat aquest destinatari.')
    expect(view.text()).toContain('Torna a triar el destinatari')
    // Nothing to confirm and nothing sent: the seed balance is untouched because
    // no movement was recorded (the mocks expose no submission counter).
    expect(view.find('.summary').exists()).toBe(false)
    expect(view.find('button.button').exists()).toBe(false)
    expect(mockBalance()).toBe(379521)
  })
})

describe('US-28 — the back link of «Confirmar» (mockups US-28-confirmar-subcompte / US-28-exit)', () => {
  it('with a recipient it reads «← Enviar» and returns to «Enviar» with the same recipient', async () => {
    const router = makeRouter()
    await router.push(confirmUrl)
    await router.isReady()
    const view = mount(Host, { global: { plugins: [router] } })
    await flushPromises()

    const back = view.get('.back')
    expect(back.text()).toBe('← Enviar')
    expect(back.attributes('href')).toBe('/pagaments/enviar?to=usr-02')
  })

  it('without a recipient it reads «← Destinataris» and points at the recipients list', async () => {
    const router = makeRouter()
    await router.push('/pagaments/confirmar?amount=2000')
    await router.isReady()
    const view = mount(Host, { global: { plugins: [router] } })
    await flushPromises()

    const back = view.get('.back')
    expect(back.text()).toBe('← Destinataris')
    expect(back.attributes('href')).toBe('/pagaments')
  })

  it('a recipient with &, # and a space is encoded by vue-router and the link resolves back to «Enviar» with the same value', async () => {
    const to = 'usr-0&1#2 3'
    const router = makeRouter()
    await router.push(`/pagaments/confirmar?to=${encodeURIComponent(to)}&amount=${AMOUNT_CENTS}`)
    await router.isReady()
    const view = mount(Host, { global: { plugins: [router] } })
    await flushPromises()

    const back = view.get('.back')
    const href = back.attributes('href') ?? ''
    expect(back.text()).toBe('← Enviar')
    // The literal vue-router writes for this location (pinned, not guessed).
    expect(href).toBe('/pagaments/enviar?to=usr-0%261%232+3')
    // No bare separator, fragment marker or raw space left in the value.
    expect(href).not.toContain('&')
    expect(href).not.toContain('#')
    expect(href).not.toContain(' ')
    // Following the link lands on «Enviar» with the original, decoded value.
    await router.push(href)
    expect(router.currentRoute.value.name).toBe('send-payment')
    expect(router.currentRoute.value.query.to).toBe(to)
  })
})

describe('US-42 — «Confirmar» des dels euros (T42.2)', () => {
  // US-42's example (PEP-01): 150,00 $ with only 109,61 $ in the dollar sub-account.
  const EUROS_DRAFT = '/pagaments/confirmar?to=usr-05&amount=15000&currency=USD&source=main'

  /** The starting point of PEP-01 (CV-01): the dollar sub-account with 109,61 $. */
  async function mountEurosDraft() {
    mockAddSubaccount({ currency: 'USD' })
    mockSetSubaccountBalance('USD', 10961)
    const router = makeRouter()
    await router.push(EUROS_DRAFT)
    await router.isReady()
    const view = mount(Host, { global: { plugins: [router] } })
    await flushPromises()
    return { router, view }
  }

  it('PEP-01/PEP-02 (US-42 criteris 1 and 4): the summary shows «Compte en euros», «1 € = 1,10 $», the red commission and «Se\'t descomptaran 138,90 €», and the tick carries the euro balance', async () => {
    const { router, view } = await mountEurosDraft()

    const summary = view.get('.summary')
    // The rows of US-42-confirmar-euros, in the mockup's order and with no sub-account balance.
    expect(summary.findAll('dt').map((dt) => dt.text())).toEqual([
      'Destinatari',
      'Import',
      'Es cobra de',
      'Tipus de canvi',
      'Comissió',
      "Se't descomptaran",
    ])
    const painted = plain(summary.text())
    expect(painted).toContain('150,00 $')
    expect(painted).toContain('Compte en euros')
    expect(painted).toContain('1 € = 1,10 $')
    expect(painted).toContain('138,90 €')
    expect(painted).not.toContain('Saldo disponible')
    expect(painted).not.toContain('Saldo en USD')
    // jsdom applies no CSS, so the class is what pins the commission's red colour.
    const commission = summary.findAll('dd').find((dd) => plain(dd.text()) === '2,05 €')
    expect(commission?.classes()).toContain('commission')
    expect(commission?.classes()).not.toContain('free')

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await view.get('button.button').trigger('click')
    await flushPromises()

    const status = view.get('[role="status"]')
    expect(status.get('.success-text').text()).toMatch(/^Has enviat 150,00\s\$ a Izan$/)
    expect(plain(status.get('.success-balance').text())).toMatch(/^Saldo disponible:\s*3\.656,31\s€$/)

    vi.advanceTimersByTime(1500)
    await flushPromises()
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('home')
  })

  it('PEP-05 (US-42 criteri 3): a premium client inside the limit sees «Sense comissió» in green, the grey «Et queden 4.863,15 €…» and «Se\'t descomptaran 136,85 €»', async () => {
    // Nothing used this month yet: the whole 136,85 € fits under the 5.000,00 € limit.
    setMockPremium(true)
    const { view } = await mountEurosDraft()

    const summary = view.get('.summary')
    const painted = plain(summary.text())
    expect(painted).toContain('Sense comissió')
    expect(painted).toContain('Et queden 4.863,15 € sense comissió aquest mes')
    expect(painted).toContain('136,85 €')
    expect(painted).not.toContain('2,05 €')
    // Free reads green, so the class is what the colour hangs on.
    const commission = summary.findAll('dd').find((dd) => plain(dd.text()) === 'Sense comissió')
    expect(commission?.classes()).toContain('commission')
    expect(commission?.classes()).toContain('free')
  })

  it('PEP-05 (US-42 criteri 3): the premium note is a dt+dd pair inside the dl — valid dl content model — with the hidden «Nota» dt keeping the mockup\'s visible order', async () => {
    setMockPremium(true)
    const { view } = await mountEurosDraft()

    const summary = view.get('.summary')
    // A dl only admits dt/dd (or div-wrapped dt/dd groups): the note must not be a bare <p>.
    const noteRow = summary.get('.note-row')
    expect(noteRow.get('dt').text()).toBe('Nota')
    expect(noteRow.get('dt').classes()).toContain('visually-hidden')
    expect(plain(noteRow.get('dd.premium-note').text())).toContain('Et queden 4.863,15 €')
    // The hidden dt takes its place in the summary's dt order without adding a visible row.
    expect(summary.findAll('dt').map((dt) => dt.text())).toEqual([
      'Destinatari',
      'Import',
      'Es cobra de',
      'Tipus de canvi',
      'Comissió',
      'Nota',
      "Se't descomptaran",
    ])
  })

  it('PEP-05 (US-42 criteri 3): past the limit only the excess pays: «0,55 €» in red and the over-limit note', async () => {
    // 4.900,00 € already used: only 10,00 € fit, so 36,85 € pay the 1,5 % commission.
    setMockPremium(true, 490000)
    const { view } = await mountEurosDraft()

    const summary = view.get('.summary')
    const painted = plain(summary.text())
    expect(painted).toContain("Passes el límit en 36,85 €: només pagues comissió d'aquesta part")
    expect(painted).toContain('137,40 €')
    const commission = summary.findAll('dd').find((dd) => plain(dd.text()) === '0,55 €')
    expect(commission?.classes()).toContain('commission')
    expect(commission?.classes()).not.toContain('free')
  })

  it('PEP-06 (US-42 AC-7): QUOTE_CHANGED shows its message, repaints the new figures and sends nothing until it is confirmed again', async () => {
    const { router, view } = await mountEurosDraft()

    expect(plain(view.get('.summary').text())).toContain('138,90 €')

    // The premium month moved between the two screens: the charge the server computes now
    // is 137,40 €, so the confirmed 138,90 € is no longer the one (§21.3-8).
    setMockPremium(true, 490000)
    await view.get('button.button').trigger('click')
    await flushPromises()

    expect(view.text()).toContain("El tipus de canvi ha canviat. Revisa l'import.")
    const repainted = plain(view.get('.summary').text())
    expect(repainted).toContain('137,40 €')
    expect(repainted).toContain('0,55 €')
    // Nothing moved: the message is not a send.
    expect(mockBalance()).toBe(379521)

    // Confirmed again against the repainted figures, the send goes through.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await view.get('button.button').trigger('click')
    await flushPromises()

    expect(view.find('[role="status"]').exists()).toBe(true)

    vi.advanceTimersByTime(1500)
    await flushPromises()
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('home')
  })
})
