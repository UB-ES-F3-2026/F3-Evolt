/**
 * /api/transfers — sending money to another user (US-14) and paying in a currency
 * (US-28). One function per endpoint.
 */

import { apiGet, apiPost } from '@/services/apiClient'
import { useMocks } from '@/mocks'
import { mockSendTransfer, mockTransferLimit, mockTransferQuote } from '@/mocks/transfers'
import type { CurrencyCode } from '@/models/currency'
import {
  fromApiTransfer,
  fromApiTransferQuote,
  type Transfer,
  type TransferJson,
  type TransferLimit,
  type TransferQuote,
  type TransferQuoteJson,
  type TransferRequest,
  type TransferSource,
} from '@/models/transfer'

/** What can still be sent today (docs/api.md §13.5). */
export async function getTransferLimit(): Promise<TransferLimit> {
  return useMocks() ? mockTransferLimit() : await apiGet<TransferLimit>('/api/transfers/limit')
}

/**
 * The server's figures of a payment in a foreign currency (docs/api.md §21.2): the euros
 * it is worth, the commission, the charge and which account can pay it. It changes nothing.
 * An optional `source` (§21.2, P163) quotes for that origin instead of letting the server
 * choose: «Confirmar» asks for the origin the draft carries.
 */
export async function getTransferQuote(
  currency: CurrencyCode,
  amount: number,
  source?: TransferSource,
): Promise<TransferQuote> {
  const params = new URLSearchParams({ currency, amount: String(amount) })
  if (source !== undefined) params.set('source', source)
  const query = params.toString()
  const json = useMocks()
    ? mockTransferQuote({ currency, amount, source })
    : await apiGet<TransferQuoteJson>(`/api/transfers/quote?${query}`)
  return fromApiTransferQuote(json)
}

/** Sends the money; the server checks balance and limit again (docs/api.md §13.4, §21.3). */
export async function sendTransfer(request: TransferRequest): Promise<Transfer> {
  const json = useMocks() ? mockSendTransfer({ ...request }) : await apiPost<TransferJson>('/api/transfers', request)
  return fromApiTransfer(json)
}
