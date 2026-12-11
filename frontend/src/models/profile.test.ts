import { describe, expect, it } from 'vitest'
import { fromApiProfile, identifierUpdatedMessage, MAX_NAME_LENGTH, profileInitials, type Profile } from './profile'

const demo: Profile = {
  id: 'usr-01',
  name: 'Usuari demo',
  username: 'demo',
  identifier: 'demo@evolt.test',
  identifierType: 'email',
}

describe('profile model', () => {
  it('fromApiProfile keeps the five fields of docs/api.md §22.1 and reads a missing name as null', () => {
    expect(fromApiProfile(demo)).toEqual(demo)
    expect(fromApiProfile({ ...demo, name: undefined as unknown as null }).name).toBeNull()
  })

  it('EPP-01: the avatar of «Usuari demo» is «UD»', () => {
    expect(profileInitials(demo)).toBe('UD')
  })

  it('US-36, special cases: without a visible name the avatar uses the @username', () => {
    expect(profileInitials({ ...demo, name: null, username: 'buit' })).toBe('BU')
  })

  it('EPP-04: «Huabin Fu» gives «HF»', () => {
    expect(profileInitials({ ...demo, name: 'Huabin Fu' })).toBe('HF')
  })

  it('EPP-12 and EPP-14: the notice says «Email» or «Telèfon» according to the type', () => {
    expect(identifierUpdatedMessage('email')).toBe('Email actualitzat.')
    expect(identifierUpdatedMessage('phone')).toBe('Telèfon actualitzat.')
  })

  it('EPP-18: the visible name has at most 40 characters', () => {
    expect(MAX_NAME_LENGTH).toBe(40)
  })
})
