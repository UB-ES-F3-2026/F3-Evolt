import { describe, expect, it } from 'vitest'
import {
  cleanConcept,
  fromApiTransfer,
  fromApiTransferQuote,
  pressAmountKey,
  transferAmountError,
  transferLimitMessage,
  transferQuoteError,
  type TransferQuote,
  type TransferQuoteJson,
  type TransferRequest,
} from './transfer'

const limit = { dailyLimit: 100000, remainingToday: 98000 }
const recipient = { id: 'usr-05', name: 'Izan', username: 'izanfarreny47' }

describe('transferAmountError (US-14)', () => {
  it.each([
    [null, null],
    [0, null],
    [2000, null],
    [98000, null],
    [98001, 'limit'],
    [379522, 'No tens prou saldo.'],
  ])('reads %j cents with 3.795,21 € and 980,00 € left as %j', (cents, expected) => {
    const message = transferAmountError(cents, 379521, limit)
    expect(message).toBe(expected === 'limit' ? transferLimitMessage(100000) : expected)
  })

  it('says the limit read from the API, exactly as US-14 writes it', () => {
    expect(transferLimitMessage(100000)).toMatch(/^Has superat el límit diari de 1\.000,00\s€\.$/)
  })
})

describe('pressAmountKey (keypad of US-14-import-teclat)', () => {
  it.each([
    ['', '2', '2'],
    ['2', '0', '20'],
    ['20', ',', '20,'],
    ['20,', '5', '20,5'],
    ['20,5', '0', '20,50'],
    ['20,50', '1', '20,50'],
    ['20,5', ',', '20,5'],
    ['', ',', '0,'],
    ['0', '5', '5'],
    ['20', '⌫', '2'],
    ['', '⌫', ''],
    ['1234567', '8', '1234567'],
  ])('%j + %j → %j', (amount, key, expected) => {
    expect(pressAmountKey(amount, key)).toBe(expected)
  })
})

describe('pressAmountKey with decimals 0 (whole minor units, US-28)', () => {
  it.each([
    ['', '2', '2'],
    ['2', '0', '20'],
    ['0', '5', '5'],
    ['20', ',', '20'],
    ['', ',', ''],
    ['20', '⌫', '2'],
    ['1234567', '8', '1234567'],
  ])('%j + %j → %j', (amount, key, expected) => {
    expect(pressAmountKey(amount, key, 0)).toBe(expected)
  })
})

describe('fromApiTransferQuote (US-28, docs/api.md §21.2)', () => {
  const quoteJson: TransferQuoteJson = {
    currency: 'USD',
    amount: 15000,
    rateBps: 9123,
    eurAmount: 13685,
    source: 'main',
    subaccountBalance: 10961,
    commission: 205,
    charge: 13890,
    premium: null,
  }

  it('maps the server quote field by field: the screen paints it, never computes it', () => {
    expect(fromApiTransferQuote(quoteJson)).toEqual(quoteJson)
  })

  it('keeps a null source and a null premium as they came', () => {
    const quote = fromApiTransferQuote({ ...quoteJson, source: null })
    expect(quote.source).toBeNull()
    expect(quote.premium).toBeNull()
  })

  it('throws on a currency outside the closed list', () => {
    expect(() => fromApiTransferQuote({ ...quoteJson, currency: 'AUD' })).toThrow()
  })
})

describe('fromApiTransfer with currency (US-28, docs/api.md §21.3)', () => {
  it('maps `from` to the shared Subaccount and keeps `movement` null when paid from a subaccount', () => {
    const transfer = fromApiTransfer({
      balance: 369371,
      movement: null,
      recipient,
      from: { id: 'sub-01', currency: 'USD', balance: 8961, isMain: false, rateBps: 9123 },
    })
    expect(transfer.movement).toBeNull()
    expect(transfer.from).toEqual({ id: 'sub-01', code: 'USD', balance: 8961 })
  })

  it('maps the euro send of §13.4 the same way, with the main account as `from`', () => {
    const transfer = fromApiTransfer({
      balance: 355481,
      movement: {
        id: 'mov-32',
        amount: 13890,
        concept: 'Transferència enviada',
        date: '2026-11-28T18:00:00+01:00',
        type: 'expense',
        icon: 'transfer',
        category: 'other',
        counterparty: 'Izan',
        status: 'completed',
        reference: 'EVT-000032',
      },
      recipient,
      from: { id: 'main', currency: 'EUR', balance: 355481, isMain: true, rateBps: 10000 },
    })
    expect(transfer.movement).toEqual({
      id: 'mov-32',
      amount: 13890,
      concept: 'Transferència enviada',
      date: '2026-11-28T18:00:00+01:00',
      type: 'expense',
      icon: 'transfer',
      category: 'other',
      // T29.2 (US-29): `commission` is mapped on every movement, `null` when it is missing.
      commission: null,
    })
    expect(transfer.from).toEqual({ id: 'main', code: 'EUR', balance: 355481 })
  })

  it('still maps a §13.4 answer without `from`, until the mocks send it (§21.3)', () => {
    const transfer = fromApiTransfer({
      balance: 377481,
      movement: {
        id: 'mov-31',
        amount: 2000,
        concept: 'Transferència enviada',
        date: '2026-11-28T17:00:00+01:00',
        type: 'expense',
        icon: 'transfer',
        category: 'other',
        counterparty: 'Izan',
        status: 'completed',
        reference: 'EVT-000031',
      },
      recipient,
    })
    expect(transfer.from).toBeUndefined()
    expect(transfer.movement).not.toBeNull()
  })

  it('throws when `from` carries a currency outside the closed list', () => {
    expect(() =>
      fromApiTransfer({
        balance: 1,
        movement: null,
        recipient,
        from: { id: 'sub-9', currency: 'AUD', balance: 1, isMain: false, rateBps: 1 },
      }),
    ).toThrow()
  })

  it('lets the request carry the §21.3 currency fields, optional so the euro send stays untouched', () => {
    const currencySend: TransferRequest = {
      toUserId: 'usr-05',
      amount: 2000,
      concept: null,
      currency: 'USD',
      source: 'subaccount',
    }
    expect(currencySend.currency).toBe('USD')
    const euroSend: TransferRequest = { toUserId: 'usr-05', amount: 2000, concept: null }
    expect(euroSend.currency).toBeUndefined()
    expect(euroSend.source).toBeUndefined()
    expect(euroSend.expectedCharge).toBeUndefined()
  })
})

describe('transferQuoteError (US-28 criteri 4/5)', () => {
  const quote = (source: TransferQuote['source'], eurAmount = 1825): TransferQuote => ({
    currency: 'USD',
    amount: 2000,
    rateBps: 9123,
    eurAmount,
    source,
    subaccountBalance: 10961,
    commission: 0,
    charge: eurAmount,
    premium: null,
  })

  it('accepts a subaccount payment whose euros still fit the day', () => {
    expect(transferQuoteError(quote('subaccount'), limit)).toBeNull()
  })

  it('warns about the subaccount balance when the quote falls back to the euros', () => {
    expect(transferQuoteError(quote('main'), limit)).toBe('No tens prou saldo en USD.')
  })

  it('warns the same when no account can pay (null source)', () => {
    expect(transferQuoteError(quote(null), limit)).toBe('No tens prou saldo en USD.')
  })

  it('checks the balance before the limit, in the contract validation order', () => {
    // Under the limit (1.825 € of 980,00 € left), but the source is not the subaccount.
    expect(transferQuoteError(quote('main', 1825), limit)).toBe('No tens prou saldo en USD.')
  })

  it('speaks of the daily limit when the subaccount pays but the euros pass it (US-28 criteri 5)', () => {
    expect(transferQuoteError(quote('subaccount', 98001), limit)).toBe(transferLimitMessage(100000))
  })
})

describe('cleanConcept', () => {
  it('keeps a concept without the spaces at the ends, and makes a blank one null (EN-04)', () => {
    expect(cleanConcept('  El sopar  ')).toBe('El sopar')
    expect(cleanConcept('   ')).toBeNull()
  })
})
