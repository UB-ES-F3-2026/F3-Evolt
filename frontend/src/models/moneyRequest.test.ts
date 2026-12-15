import { describe, expect, it } from 'vitest'
import { formatCents } from './money'
import {
  fromApiReceivedMoneyRequest,
  ofName,
  rejectQuestion,
  type ReceivedMoneyRequest,
  type ReceivedMoneyRequestJson,
} from './moneyRequest'

const json: ReceivedMoneyRequestJson = {
  id: 'req-06',
  from: { id: 'usr-03', name: 'Alicia', username: 'aliciaa415' },
  amount: 2500,
  concept: 'El sopar de divendres',
  status: 'pending',
  createdAt: '2026-11-23T19:30:00+01:00',
  expiresAt: '2026-11-30T00:00:00+01:00',
}

describe('fromApiReceivedMoneyRequest', () => {
  it('keeps the fields of the contract, with from instead of to (docs/api.md §15.1)', () => {
    const request = fromApiReceivedMoneyRequest(json)

    expect(request.id).toBe('req-06')
    expect(request.from.username).toBe('aliciaa415')
    expect(request.amount).toBe(2500)
    expect(request.status).toBe('pending')
    expect(request.expiresAt).toBe('2026-11-30T00:00:00+01:00')
  })

  it('shows an unknown status as still pending: the server decides what can be done with it', () => {
    expect(fromApiReceivedMoneyRequest({ ...json, status: 'cancelled' }).status).toBe('pending')
  })
})

describe('ofName and rejectQuestion (US-40)', () => {
  it.each([
    ['Alicia', "d'Alicia"],
    ['Izan', "d'Izan"],
    ['Usuari demo', "d'Usuari demo"],
    ['Junhao', 'de Junhao'],
    ['Martí', 'de Martí'],
    ['Huabin', 'de Huabin'],
    ['Helena', "d'Helena"],
    ['Iolanda', 'de Iolanda'],
    ['@buit', 'de @buit'],
  ])('«de» before %s is «%s»', (name, expected) => {
    expect(ofName(name)).toBe(expected)
  })

  it('RBP-01: the question of the dialog, as in the mockup US-40-rebutjar-confirmacio', () => {
    const request: ReceivedMoneyRequest = {
      id: 'req-06',
      from: { id: 'usr-03', name: 'Alicia', username: 'aliciaa415' },
      amount: 2500,
      concept: 'El sopar de divendres',
      status: 'pending',
      createdAt: '2026-11-23T19:30:00+01:00',
      expiresAt: '2026-11-30T00:00:00+01:00',
    }

    expect(rejectQuestion(request)).toBe(`Segur que vols rebutjar la sol·licitud d'Alicia de ${formatCents(2500)}?`)
    expect(rejectQuestion({ ...request, from: { id: 'usr-07', name: 'Junhao', username: 'junhaozhang' }, amount: 1200 })).toBe(
      `Segur que vols rebutjar la sol·licitud de Junhao de ${formatCents(1200)}?`,
    )
  })
})
