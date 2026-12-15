import { describe, expect, it } from 'vitest'
import { mockBalance } from './index'
import { mockPayMoneyRequest, mockReceivedMoneyRequests } from './moneyRequests'
import { mockTransferLimit } from './transfers'

// Logged in as the user 1 of the seed (§15.8): req-06 from Alicia is pending and req-03 expired.
// The mocks keep their state for the whole file: tests in order.
describe('mockPayMoneyRequest (docs/api.md §15.3)', () => {
  it('PG-01: pays req-06: the balance goes down 25,00 €, the movement has its concept and the request is paid', () => {
    const before = mockBalance()

    const paid = mockPayMoneyRequest('req-06')

    expect(paid.balance).toBe(before - 2500)
    expect(paid.movement).toMatchObject({ amount: 2500, concept: 'El sopar de divendres', type: 'expense' })
    expect(paid.request).toMatchObject({ id: 'req-06', status: 'paid' })
    expect(mockReceivedMoneyRequests().items.find((request) => request.id === 'req-06')?.status).toBe('paid')
  })

  it('PG-05: it counts for the daily limit like a transfer', () => {
    expect(mockTransferLimit().remainingToday).toBe(97500)
  })

  it('PG-06, PG-07: paying it again is REQUEST_NOT_PENDING, and so is an expired one; nothing moves', () => {
    const before = mockBalance()

    expect(() => mockPayMoneyRequest('req-06')).toThrow(expect.objectContaining({ code: 'REQUEST_NOT_PENDING' }) as Error)
    expect(() => mockPayMoneyRequest('req-03')).toThrow(expect.objectContaining({ code: 'REQUEST_NOT_PENDING' }) as Error)
    expect(mockBalance()).toBe(before)
  })

  it('PG-08: an unknown request, or one I sent, is REQUEST_NOT_FOUND', () => {
    expect(() => mockPayMoneyRequest('req-99')).toThrow(expect.objectContaining({ code: 'REQUEST_NOT_FOUND' }) as Error)
    expect(() => mockPayMoneyRequest('req-02')).toThrow(expect.objectContaining({ code: 'REQUEST_NOT_FOUND' }) as Error)
  })
})
