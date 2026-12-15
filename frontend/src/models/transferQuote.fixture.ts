// The USD quote of docs/api.md §21.2 that the sub-account can pay, with no commission; only tests import it.
import type { TransferQuote } from './transfer'

export function usdQuote(overrides: Partial<TransferQuote> = {}): TransferQuote {
  return {
    currency: 'USD',
    amount: 2000,
    rateBps: 9123,
    eurAmount: 1825,
    source: 'subaccount',
    subaccountBalance: 10961,
    commission: 0,
    charge: 1825,
    premium: null,
    ...overrides,
  }
}
