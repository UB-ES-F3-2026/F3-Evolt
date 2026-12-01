// @vitest-environment jsdom
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { UserSummary } from '@/models/user'
import { searchUsers } from '@/services/usersService'
import CreatePotView from './CreatePotView.vue'

// The view is thin over useCreatePotViewModel, so the services it talks to are mocked
// and the real viewmodel runs: the «Compartida» block is what US-32 adds here.
vi.mock('@/services/pots/potsService', () => ({ createPot: vi.fn() }))
vi.mock('@/services/usersService', () => ({ searchUsers: vi.fn() }))

const people: UserSummary[] = [
  { id: 'usr-03', name: 'Alicia', username: 'aliciaa415' },
  { id: 'usr-04', name: 'Huabin', username: '123huabin123' },
  { id: 'usr-05', name: 'Izan', username: 'izanfarreny47' },
  { id: 'usr-06', name: 'Jiajun', username: 'yayuuun' },
  { id: 'usr-07', name: 'Junhao', username: 'junhaozhang' },
]

beforeEach(() => {
  document.body.innerHTML = ''
  vi.mocked(searchUsers).mockReset()
  vi.mocked(searchUsers).mockResolvedValue(people)
})

async function mountView(): Promise<VueWrapper> {
  const empty = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    // The screen is mounted by hand below: the routes only have to exist (its ViewModel uses useRouter).
    routes: [
      { path: '/', name: 'home', component: empty },
      { path: '/guardioles', name: 'pots', component: empty },
    ],
  })
  await router.push('/guardioles')
  await router.isReady()
  const wrapper = mount(CreatePotView, {
    global: {
      plugins: [router],
      stubs: {
        // The shell only provides layout; its slot is what the view renders.
        AppShell: { template: '<div><slot /></div>' },
        RouterLink: RouterLinkStub,
      },
    },
  })
  await flushPromises()
  return wrapper
}

/** Turns the switch on and types in «Convidar», letting the 250 ms pause and the answer go by. */
async function search(wrapper: VueWrapper, text: string): Promise<void> {
  await wrapper.find('#pot-invite').setValue(text)
  await new Promise((resolve) => setTimeout(resolve, 300))
  await flushPromises()
}

async function share(wrapper: VueWrapper, text = 'a'): Promise<void> {
  await wrapper.find('[role="switch"]').setValue(true)
  await search(wrapper, text)
}

describe('CreatePotView', () => {
  it('keeps the name, the target and the colours of US-17', async () => {
    const wrapper = await mountView()

    expect(wrapper.find('#pot-name').exists()).toBe(true)
    expect(wrapper.find('#pot-target').exists()).toBe(true)
    expect(wrapper.findAll('input[type="radio"]')).toHaveLength(6)
    expect(wrapper.find('[role="switch"]').exists()).toBe(true)
  })

  it('US-32: the «Compartida» switch reveals «Convidar», which is hidden for a normal pot', async () => {
    const wrapper = await mountView()
    expect(wrapper.find('#pot-invite').exists()).toBe(false)

    await wrapper.find('[role="switch"]').setValue(true)

    expect(wrapper.find('#pot-invite').exists()).toBe(true)
    expect(wrapper.find('#pot-invite').attributes('placeholder')).toBe('@usuari, telèfon o email')
  })

  it('US-32: a picked person shows «Convidat», and the «×» takes them out', async () => {
    const wrapper = await mountView()
    await share(wrapper)

    await wrapper.findAll('.results button.choice')[0].trigger('click')

    expect(wrapper.find('.invitee .name').text()).toBe('Alicia')
    expect(wrapper.find('.invitee .badge').text()).toBe('Convidat')

    await wrapper.find('.invitee .remove').trigger('click')

    expect(wrapper.find('.invitee').exists()).toBe(false)
  })

  it('US-32: at four invitees the search says «Màxim 5 membres» instead of offering a fifth', async () => {
    const wrapper = await mountView()
    await share(wrapper)

    for (let index = 0; index < 4; index += 1) {
      await wrapper.findAll('.results button.choice')[index].trigger('click')
    }

    expect(wrapper.findAll('.invitee')).toHaveLength(4)
    expect(wrapper.find('.results').exists()).toBe(false)
    expect(wrapper.text()).toContain('Màxim 5 membres')
  })

  it('US-32 / GCP-14: with nobody invited «Crear» is off and «Convida almenys una persona.» shows, until someone is picked', async () => {
    const wrapper = await mountView()
    await wrapper.find('#pot-name').setValue('Viatge')
    await wrapper.find('[role="switch"]').setValue(true)

    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Convida almenys una persona.')

    await search(wrapper, 'a')
    await wrapper.findAll('.results button.choice')[0].trigger('click')

    expect(wrapper.text()).not.toContain('Convida almenys una persona.')
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })
})
