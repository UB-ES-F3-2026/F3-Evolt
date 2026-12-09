import { beforeEach, describe, expect, it, vi } from 'vitest'

// The US-14 checks of paying a request (docs/api.md §15.3). Each test starts from the seed with
// fresh mocks, because paying or sending changes their state for the rest of the file.
async function freshMocks() {
  vi.resetModules()
  const account = await import('./index')
  const requests = await import('./moneyRequests')
  const transfers = await import('./transfers')
  return { ...account, ...requests, ...transfers }
}

const statusOfReq06 = (mocks: Awaited<ReturnType<typeof freshMocks>>) =>
  mocks.mockReceivedMoneyRequests().items.find((request) => request.id === 'req-06')?.status

describe('mockPayMoneyRequest, balance and daily limit (docs/api.md §15.3)', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('PG-09: without enough money, INSUFFICIENT_BALANCE; the request stays pending and nothing changes', async () => {
    const mocks = await freshMocks()
    // Leaves 10,00 € in the account, less than the 25,00 € of req-06.
    mocks.recordAccountMovement('Despesa de prova', 'expense', 'transfer', mocks.mockBalance() - 1000)
    const before = mocks.mockBalance()
    const movementsBefore = mocks.mockMovements(0, 1000).items.map(({ id }) => id)
    const remainingBefore = mocks.mockTransferLimit().remainingToday

    expect(() => mocks.mockPayMoneyRequest('req-06')).toThrow(
      expect.objectContaining({ code: 'INSUFFICIENT_BALANCE' }) as Error,
    )
    expect(statusOfReq06(mocks)).toBe('pending')
    expect(mocks.mockBalance()).toBe(before)
    // §15.3 all-or-nothing: the refused send wrote nothing — no movement, no daily-limit entry.
    expect(mocks.mockMovements(0, 1000).items.map(({ id }) => id)).toEqual(movementsBefore)
    expect(mocks.mockTransferLimit().remainingToday).toBe(remainingBefore)
  })

  it('PG-10: with 980,00 € sent today, TRANSFER_LIMIT_EXCEEDED; the request stays pending and nothing changes', async () => {
    const mocks = await freshMocks()
    mocks.mockSendTransfer({ toUserId: 'usr-02', amount: 98000 })
    const before = mocks.mockBalance()
    const movementsBefore = mocks.mockMovements(0, 1000).items.map(({ id }) => id)
    const remainingBefore = mocks.mockTransferLimit().remainingToday

    // The balance check passes (2815,21 € ≥ 25,00 €) and the later limit check refuses the send.
    expect(() => mocks.mockPayMoneyRequest('req-06')).toThrow(
      expect.objectContaining({ code: 'TRANSFER_LIMIT_EXCEEDED', details: { remainingToday: 2000 } }) as Error,
    )
    expect(statusOfReq06(mocks)).toBe('pending')
    expect(mocks.mockBalance()).toBe(before)
    // §15.3 all-or-nothing: the refused send wrote nothing — no movement, no daily-limit entry.
    expect(mocks.mockMovements(0, 1000).items.map(({ id }) => id)).toEqual(movementsBefore)
    expect(mocks.mockTransferLimit().remainingToday).toBe(remainingBefore)
  })

  it('PG-11: with 975,00 € sent today, reaching the limit exactly is allowed', async () => {
    const mocks = await freshMocks()
    mocks.mockSendTransfer({ toUserId: 'usr-02', amount: 97500 })

    expect(mocks.mockPayMoneyRequest('req-06').request.status).toBe('paid')
    expect(mocks.mockTransferLimit().remainingToday).toBe(0)
  })
})
