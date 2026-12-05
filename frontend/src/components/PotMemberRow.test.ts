// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { PotMember } from '@/models/pot'
import PotMemberRow from './PotMemberRow.vue'

function member(overrides: Partial<PotMember> = {}): PotMember {
  return {
    user: { id: 'usr-05', name: 'Izan', username: 'izanfarreny47' },
    status: 'member',
    contributed: 15000,
    isCreator: false,
    isMe: false,
    ...overrides,
  }
}

describe('PotMemberRow', () => {
  it('US-32 criterion 4: shows the initials, the name, the @username and what the member contributed', () => {
    const row = mount(PotMemberRow, { props: { member: member() } })

    expect(row.find('.avatar').text()).toBe('IZ')
    expect(row.find('.name').text()).toBe('Izan')
    expect(row.find('.username').text()).toBe('@izanfarreny47')
    expect(row.find('.amount').text()).toMatch(/150,00\s€/)
    expect(row.find('.badge').exists()).toBe(false)
  })

  it('US-32 criterion 4: my own row says «Jo» instead of my name', () => {
    const row = mount(PotMemberRow, {
      props: { member: member({ isMe: true, user: { id: 'usr-01', name: 'Usuari demo', username: 'demo' } }) },
    })

    expect(row.find('.name').text()).toBe('Jo')
    // The @username still says who it is, as in the mockup.
    expect(row.find('.username').text()).toBe('@demo')
    expect(row.text()).not.toContain('Usuari demo')
  })

  it('US-32 criterion 4: an invitee who has not answered shows «Pendent» and 0,00 €', () => {
    const row = mount(PotMemberRow, {
      props: { member: member({ status: 'pending', contributed: 0, user: { id: 'usr-08', name: 'Martí', username: 'sudo-itramplay' } }) },
    })

    expect(row.find('.badge').text()).toBe('Pendent')
    expect(row.find('.amount').text()).toMatch(/0,00\s€/)
    expect(row.find('.name').text()).toBe('Martí')
  })

  it('hides the amount when the balances are masked (T07.10)', () => {
    const row = mount(PotMemberRow, { props: { member: member(), hidden: true } })

    expect(row.text()).not.toMatch(/150,00/)
    expect(row.find('.amount').text()).toContain('••••')
  })
})
