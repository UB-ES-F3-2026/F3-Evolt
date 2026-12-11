/**
 * Contract error type (docs/api.md §5). Services reject with this shape.
 * The frontend decides from `code` (and `details`), never from `message`.
 */

// Type-only: the wire shape of a stale quote (docs/api.md §21.9). No runtime cycle.
import type { TransferQuoteJson } from './transfer'

/** Contract codes (docs/api.md §5) plus the frontend-only `NETWORK_ERROR`. */
const API_ERROR_CODES = [
  'INVALID_AMOUNT',
  'AMOUNT_OVER_LIMIT',
  'DAILY_LIMIT_EXCEEDED',
  'INVALID_POT_NAME',
  'INVALID_TARGET',
  'INSUFFICIENT_BALANCE',
  'INSUFFICIENT_POT_BALANCE',
  'POT_NOT_FOUND',
  'MOVEMENT_NOT_FOUND',
  // Categories de les despeses (US-33, docs/api.md §18.10).
  'CATEGORY_NOT_ALLOWED',
  'RECIPIENT_NOT_FOUND',
  'SELF_TRANSFER',
  'TRANSFER_LIMIT_EXCEEDED',
  'SELF_REQUEST',
  'INVALID_CONCEPT',
  'REQUEST_NOT_FOUND',
  'REQUEST_NOT_PENDING',
  'INVALID_DESCRIPTION',
  'VALIDATION_ERROR',
  'INTERNAL_ERROR',
  'NETWORK_ERROR',
  'WEAK_PASSWORD',
  'ALREADY_REGISTERED',
  'INVALID_CODE',
  'CODE_EXPIRED',
  'TOO_MANY_ATTEMPTS',
  'INVALID_CREDENTIALS',
  'ACCOUNT_LOCKED',
  'ACCOUNT_NOT_VERIFIED',
  'UNAUTHENTICATED',
  'SESSION_EXPIRED',
  'RESET_LINK_EXPIRED',
  // Multi-currency (US-25 and US-26, docs/api.md §12.10).
  'CURRENCY_EXISTS',
  'CURRENCY_NOT_SUPPORTED',
  'SUBACCOUNT_NOT_FOUND',
  'MAIN_ACCOUNT_NOT_DELETABLE',
  'SUBACCOUNT_NOT_EMPTY',
  // Currency exchange (US-27, docs/api.md §12.7).
  'AMOUNT_TOO_SMALL',
  'SAME_CURRENCY',
  // Auto contribution (US-21 and US-41, docs/api.md §19).
  'AUTO_CONTRIBUTION_EXISTS',
  'AUTO_CONTRIBUTION_NOT_FOUND',
  // Guardioles compartides (US-32, docs/api.md §23.10).
  'TOO_MANY_MEMBERS',
  'INVALID_INVITEES',
  'INVITATION_NOT_FOUND',
  'WITHDRAWAL_OVER_CONTRIBUTION',
  'CREATOR_CANNOT_LEAVE',
  'AUTO_CONTRIBUTION_NOT_ALLOWED',
  // Split expenses (US-30, docs/api.md §17.8).
  'INVALID_SHARE',
  'SHARES_DO_NOT_MATCH',
  // Payment in currency (US-28, docs/api.md §21.9): the subaccount that cannot pay it, and a stale quote.
  'INSUFFICIENT_SUBACCOUNT_BALANCE',
  'QUOTE_CHANGED',
  // Following a split expense (US-31, docs/api.md §17.8).
  'SPLIT_NOT_FOUND',
  'PART_NOT_FOUND',
  'PART_NOT_RESENDABLE',
  // Editing the profile (US-36, docs/api.md §22.8).
  'INVALID_NAME',
  'SAME_IDENTIFIER',
  // Changing the password (US-37, docs/api.md §22.8).
  'WRONG_CURRENT_PASSWORD',
  'SAME_PASSWORD',
  'TOO_MANY_PASSWORD_ATTEMPTS',
] as const

export type ApiErrorCode = (typeof API_ERROR_CODES)[number]

export interface ApiError {
  code: ApiErrorCode
  message: string
  /**
   * The numbers a screen needs to explain the code without guessing: what is left
   * today (`DAILY_LIMIT_EXCEEDED`), until when (`ACCOUNT_LOCKED`), how much the
   * person has contributed in the pot (§23.6, `WITHDRAWAL_OVER_CONTRIBUTION`), or the
   * currency and the new quote of a payment in another currency (US-28).
   */
  details?: {
    remainingToday?: number
    lockedUntil?: string
    contributed?: number
    currency?: string
    quote?: TransferQuoteJson
  }
}

/** True when `value` already has the contract error shape with a known `code`. */
export function isApiError(value: unknown): value is ApiError {
  if (typeof value !== 'object' || value === null) return false
  const { code, message } = value as Record<string, unknown>
  return (
    typeof code === 'string' &&
    (API_ERROR_CODES as readonly string[]).includes(code) &&
    typeof message === 'string'
  )
}
