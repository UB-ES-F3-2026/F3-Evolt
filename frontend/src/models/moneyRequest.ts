/**
 * Money requests the logged-in person sent (docs/api.md §14) and received (§15).
 *
 * Contract invariants worth remembering:
 * - The frontend never works out the status: it shows the `status` it receives (§14.1).
 * - There is no «Cancel·lada»: cancelling deletes the request (§14.4).
 * - Amounts are integer cents up to 1.000.000,00 €; the concept has 1 to 140 characters.
 */

import { formatCents } from './money'
import { fromApiMovement, type Movement, type MovementJson } from './movement'
import { displayName, fromApiUser, type UserSummary, type UserSummaryJson } from './user'

export const MONEY_REQUEST_STATUSES = ['pending', 'paid', 'rejected', 'expired'] as const
export type MoneyRequestStatus = (typeof MONEY_REQUEST_STATUSES)[number]

/** The label of each status (US-15, US-16). A sent request also reaches «Pagada» and «Rebutjada» once US-39 and US-40 exist. */
export const MONEY_REQUEST_STATUS_LABELS: Record<MoneyRequestStatus, string> = {
  pending: 'Pendent',
  paid: 'Pagada',
  rejected: 'Rebutjada',
  expired: 'Caducada',
}

/** Most that can be asked for in one request: 1.000.000,00 € (docs/api.md §14.2). */
export const MAX_REQUEST_CENTS = 100000000
/** Longest concept (docs/api.md §14.2). */
export const MAX_REQUEST_CONCEPT_LENGTH = 140

export interface MoneyRequest {
  id: string
  to: UserSummary
  amount: number
  concept: string
  status: MoneyRequestStatus
  createdAt: string
  expiresAt: string
}

export interface MoneyRequestJson {
  id: string
  to: UserSummaryJson
  amount: number
  concept: string
  status: string
  createdAt: string
  expiresAt: string
}

/** GET /api/money-requests. */
export interface MoneyRequestsJson {
  items: MoneyRequestJson[]
}

/** POST /api/money-requests body. */
export interface NewMoneyRequest {
  toUserId: string
  amount: number
  concept: string
}

function isStatus(value: string): value is MoneyRequestStatus {
  return (MONEY_REQUEST_STATUSES as readonly string[]).includes(value)
}

/** An unknown status is safest shown as still pending: the server decides what can be done with it. */
function toStatus(value: string): MoneyRequestStatus {
  return isStatus(value) ? value : 'pending'
}

export function fromApiMoneyRequest(json: MoneyRequestJson): MoneyRequest {
  return {
    id: json.id,
    to: fromApiUser(json.to),
    amount: json.amount,
    concept: json.concept,
    status: toStatus(json.status),
    createdAt: json.createdAt,
    expiresAt: json.expiresAt,
  }
}

export function fromApiMoneyRequests(jsonList: MoneyRequestJson[] | null | undefined): MoneyRequest[] {
  return (jsonList ?? []).map(fromApiMoneyRequest)
}

/** A request someone sent to the logged-in person (§15.1): like `MoneyRequest`, with `from` instead of `to`. */
export interface ReceivedMoneyRequest {
  id: string
  from: UserSummary
  amount: number
  concept: string
  status: MoneyRequestStatus
  createdAt: string
  expiresAt: string
}

export interface ReceivedMoneyRequestJson {
  id: string
  from: UserSummaryJson
  amount: number
  concept: string
  status: string
  createdAt: string
  expiresAt: string
}

/** GET /api/money-requests/received. */
export interface ReceivedMoneyRequestsJson {
  items: ReceivedMoneyRequestJson[]
}

export function fromApiReceivedMoneyRequest(json: ReceivedMoneyRequestJson): ReceivedMoneyRequest {
  return {
    id: json.id,
    from: fromApiUser(json.from),
    amount: json.amount,
    concept: json.concept,
    status: toStatus(json.status),
    createdAt: json.createdAt,
    expiresAt: json.expiresAt,
  }
}

export function fromApiReceivedMoneyRequests(jsonList: ReceivedMoneyRequestJson[] | null | undefined): ReceivedMoneyRequest[] {
  return (jsonList ?? []).map(fromApiReceivedMoneyRequest)
}

/** «L'import màxim és d'1.000.000,00 €.», the text of «Demanar diners» for AMOUNT_OVER_LIMIT (§14.7). */
export const REQUEST_AMOUNT_OVER_LIMIT_MESSAGE = `L'import màxim és d'${formatCents(MAX_REQUEST_CENTS)}.`

/**
 * On «Sol·licituds rebudes», a request that is no longer pending and one that is gone read the same,
 * and the list is loaded again (docs/api.md §15.7, P91).
 */
export const RECEIVED_REQUEST_NOT_PENDING_MESSAGE = 'Aquesta sol·licitud ja no està pendent.'

/** POST /api/money-requests/{requestId}/pay answer (§15.3): the payer's new balance, their movement and the request, now paid. */
export interface PaidMoneyRequestJson {
  balance: number
  movement: MovementJson
  request: ReceivedMoneyRequestJson
}

export interface PaidMoneyRequest {
  balance: number
  movement: Movement
  request: ReceivedMoneyRequest
}

export function fromApiPaidMoneyRequest(json: PaidMoneyRequestJson): PaidMoneyRequest {
  return {
    balance: json.balance,
    movement: fromApiMovement(json.movement),
    request: fromApiReceivedMoneyRequest(json.request),
  }
}

/** POST /api/money-requests/{requestId}/reject answer (§15.4): the request, already rejected. */
export interface RejectedMoneyRequestJson {
  request: ReceivedMoneyRequestJson
}

/** In green at the top of «Sol·licituds rebudes» after rejecting one (US-40, criterion 2). */
export const REQUEST_REJECTED_NOTICE = 'Sol·licitud rebutjada.'

const VOWELS = 'aeiouàèéíòóúïü'

/**
 * «de» before a name, as Catalan writes it: «d'Alicia», «d'Izan», «de Junhao». The «e» goes before a
 * vowel, also after a silent «h», but not before an «i» or «u» that leads another vowel («de Huabin»).
 */
export function ofName(name: string): string {
  const word = name.toLowerCase()
  const sound = word.startsWith('h') ? word.slice(1) : word
  const [first, second] = [sound.charAt(0), sound.charAt(1)]
  const semivowel = (first === 'i' || first === 'u') && second !== '' && VOWELS.includes(second)
  return first !== '' && VOWELS.includes(first) && !semivowel ? `d'${name}` : `de ${name}`
}

/** The question of the «Rebutjar sol·licitud» dialog (US-40, criterion 1, mockup US-40-rebutjar-confirmacio). */
export function rejectQuestion(request: ReceivedMoneyRequest): string {
  return `Segur que vols rebutjar la sol·licitud ${ofName(displayName(request.from))} de ${formatCents(request.amount)}?`
}
