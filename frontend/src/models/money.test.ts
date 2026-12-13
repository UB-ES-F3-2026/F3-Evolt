import { describe, expect, it } from 'vitest'
import {
  centsToTypedEuros,
  eurosToCents,
  formatCents,
  formatCentsPlain,
  formatSignedCents,
  typedCents,
} from './money'

describe('formatSignedCents', () => {
  it('puts «+» on an income and «−» on an expense', () => {
    expect(formatSignedCents(1500, 'positive')).toBe(`+${formatCents(1500)}`)
    expect(formatSignedCents(1000, 'negative')).toBe(`−${formatCents(1000)}`)
  })
})

describe('eurosToCents', () => {
  it.each([
    ['12', 1200],
    ['12,5', 1250],
    ['12.50', 1250],
    [' 7 ', 700],
    ['0', 0],
    ['0,01', 1],
    ['500', 50000],
    ['500,01', 50001],
  ])('reads %j as %i cents', (text, cents) => {
    expect(eurosToCents(text)).toBe(cents)
  })

  it.each(['', 'abc', '12,345', '-5', '12,', ',5', '1.000,00', '1e3', '99999999999999999'])(
    'rejects %j',
    (text) => {
      expect(eurosToCents(text)).toBeNull()
    },
  )
})

describe('formatCents', () => {
  it('shows cents as euros in Catalan format', () => {
    expect(formatCents(125050)).toMatch(/^1\.250,50\s€$/)
  })
})

describe('typedCents', () => {
  it.each([
    [2500, '25,00'],
    [4000, '40,00'],
    [5, '0,05'],
    [0, '0,00'],
  ])('prefills %i cents as %j in an amount field (US-41, AC-4)', (cents, typed) => {
    expect(typedCents(cents)).toBe(typed)
  })
})

describe('formatCentsPlain and centsToTypedEuros (US-35)', () => {
  it('formats an amount without the symbol, for the «238,10 / 280,00 €» line', () => {
    expect(formatCentsPlain(23810)).toBe('238,10')
    expect(formatCentsPlain(123456)).toBe('1.234,56')
    expect(formatCentsPlain(0)).toBe('0,00')
  })

  it('writes an amount a field can take back, without thousands separator', () => {
    expect(centsToTypedEuros(28000)).toBe('280,00')
    expect(centsToTypedEuros(123456)).toBe('1234,56')
    expect(centsToTypedEuros(5)).toBe('0,05')
  })

  it('round-trips every amount the field can send', () => {
    for (const cents of [1, 5, 99, 100, 4190, 28000, 123456, 999999]) {
      expect(eurosToCents(centsToTypedEuros(cents))).toBe(cents)
    }
  })
})
