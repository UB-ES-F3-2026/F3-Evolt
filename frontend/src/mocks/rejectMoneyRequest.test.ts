import { describe, expect, it } from 'vitest'
import { mockBalance } from './index'
import { mockPayMoneyRequest, mockReceivedMoneyRequests, mockRejectMoneyRequest } from './moneyRequests'
import { mockTransferLimit } from './transfers'

const statusOf = (requestId: string) =>
  mockReceivedMoneyRequests().items.find((request) => request.id === requestId)?.status

// Logged in as the user 1 of the seed (§15.8): req-06 from Alicia is pending, req-03 expired, req-04
// rejected and req-05 paid. The mocks keep their state for the whole file: tests in order.
describe('mockRejectMoneyRequest (docs/api.md §15.4)', () => {
  it('RB-06: an expired, a rejected or a paid request is REQUEST_NOT_PENDING', () => {
    for (const requestId of ['req-03', 'req-04', 'req-05']) {
      expect(() => mockRejectMoneyRequest(requestId)).toThrow(expect.objectContaining({ code: 'REQUEST_NOT_PENDING' }) as Error)
    }
  })

  it('RB-07: an unknown request, or one I sent, is REQUEST_NOT_FOUND', () => {
    expect(() => mockRejectMoneyRequest('req-99')).toThrow(expect.objectContaining({ code: 'REQUEST_NOT_FOUND' }) as Error)
    expect(() => mockRejectMoneyRequest('req-02')).toThrow(expect.objectContaining({ code: 'REQUEST_NOT_FOUND' }) as Error)
  })

  it('RB-01, RB-02: rejects req-06 and answers it already rejected; the list says the same', () => {
    const rejected = mockRejectMoneyRequest('req-06')

    expect(rejected.request).toMatchObject({ id: 'req-06', amount: 2500, concept: 'El sopar de divendres', status: 'rejected' })
    expect(statusOf('req-06')).toBe('rejected')
  })

  it('RB-04: no money moves: the balance and the daily limit are the same', () => {
    expect(mockBalance()).toBe(379521)
    expect(mockTransferLimit().remainingToday).toBe(100000)
  })

  it('RB-05: once rejected, rejecting or paying it again is REQUEST_NOT_PENDING', () => {
    expect(() => mockRejectMoneyRequest('req-06')).toThrow(expect.objectContaining({ code: 'REQUEST_NOT_PENDING' }) as Error)
    expect(() => mockPayMoneyRequest('req-06')).toThrow(expect.objectContaining({ code: 'REQUEST_NOT_PENDING' }) as Error)
    expect(statusOf('req-06')).toBe('rejected')
  })
})
