// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { PotInvitation } from '@/models/pot'
import PotInvitationCard from './PotInvitationCard.vue'

function invitation(overrides: Partial<PotInvitation> = {}): PotInvitation {
  return {
    potId: 'pot-04',
    name: 'Viatge a Lisboa',
    target: 120000,
    color: 'teal',
    from: { id: 'usr-04', name: 'Huabin', username: '123huabin123' },
    date: '2026-11-30T10:00:00+01:00',
    ...overrides,
  }
}

describe('PotInvitationCard', () => {
  it('US-32 criterion 2: says who invites, the pot name and its goal', () => {
    const card = mount(PotInvitationCard, { props: { invitation: invitation() } })

    expect(card.find('.heading').text()).toBe('Invitació de Huabin')
    expect(card.find('.name').text()).toBe('Viatge a Lisboa')
    expect(card.find('.detail').text()).toMatch(/^Objectiu: 1\.200,00\s€ · Compartida$/)
  })

  it('US-32 criterion 2: without a goal the card only says «Compartida»', () => {
    const card = mount(PotInvitationCard, { props: { invitation: invitation({ target: null }) } })

    expect(card.find('.detail').text()).toBe('Compartida')
    expect(card.text()).not.toContain('Objectiu')
  })

  it('hides the goal when the balances are masked (T07.10)', () => {
    const card = mount(PotInvitationCard, { props: { invitation: invitation(), hidden: true } })

    expect(card.text()).not.toMatch(/1\.200,00/)
    expect(card.find('.detail').text()).toContain('••••')
  })

  it('US-32 criterion 2: shows «Rebutjar» and «Acceptar»', () => {
    const card = mount(PotInvitationCard, { props: { invitation: invitation() } })

    expect(card.find('.reject').text()).toBe('Rebutjar')
    expect(card.find('.accept').text()).toBe('Acceptar')
  })

  it('emits reject and accept from the right button', async () => {
    const card = mount(PotInvitationCard, { props: { invitation: invitation() } })

    await card.find('.reject').trigger('click')
    await card.find('.accept').trigger('click')

    expect(card.emitted('reject')).toHaveLength(1)
    expect(card.emitted('accept')).toHaveLength(1)
  })

  it('keeps both buttons disabled while an answer is on its way', () => {
    const card = mount(PotInvitationCard, { props: { invitation: invitation(), busy: true } })

    expect(card.find('.reject').attributes('disabled')).toBeDefined()
    expect(card.find('.accept').attributes('disabled')).toBeDefined()
  })
})
