// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { closeSession, saveToken } from '@/services/session'
import AppShell from './AppShell.vue'

async function mountShell() {
  const router = createRouter({
    history: createMemoryHistory(),
    // One stub per route the menu links to, so every router-link resolves.
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/profile', name: 'profile', component: { template: '<div />' } },
      { path: '/account', name: 'account-details', component: { template: '<div />' } },
      { path: '/analisi', name: 'analysis', component: { template: '<div />' } },
      { path: '/requests', name: 'money-requests', component: { template: '<div />' } },
      { path: '/requests/received', name: 'received-money-requests', component: { template: '<div />' } },
    ],
  })
  await router.push('/')
  return mount(AppShell, { props: { title: 'Inici' }, global: { plugins: [router] } })
}

afterEach(() => {
  closeSession()
})

describe('AppShell', () => {
  it('US-24, criterion 2: «Perfil» is the first entry of the ☰ menu, and it opens «Perfil»', async () => {
    saveToken('token-de-prova')
    const wrapper = await mountShell()

    const entries = wrapper.findAll('.menu-item')
    expect(entries[0].text()).toBe('Perfil')
    expect(entries[0].attributes('href')).toBe('/profile')
  })

  it('shows the whole ☰ menu in its order, ending with «Tancar sessió» (US-12, US-34, US-15, US-16)', async () => {
    saveToken('token-de-prova')
    const wrapper = await mountShell()

    const entries = wrapper.findAll('.menu-item')
    expect(entries.map((entry) => entry.text())).toEqual([
      'Perfil',
      'Dades del compte',
      'Anàlisi',
      'Sol·licituds enviades',
      'Sol·licituds rebudes',
      'Tancar sessió',
    ])
    expect(entries[entries.length - 1]?.element.tagName).toBe('BUTTON')
  })
})
