/**
 * Money requests, shaped exactly like docs/api.md §14 and §15. The demo user starts with the two
 * requests of the seed it sent (§14.8): one expired to Huabin and one pending to Alicia; and the four
 * it received (§15.8), one in each status. A new request is `req-07`, as in the backend.
 */

import {
  MAX_REQUEST_CENTS,
  MAX_REQUEST_CONCEPT_LENGTH,
  type MoneyRequestJson,
  type MoneyRequestsJson,
  type MoneyRequestStatus,
  type PaidMoneyRequestJson,
  type ReceivedMoneyRequestJson,
  type ReceivedMoneyRequestsJson,
  type RejectedMoneyRequestJson,
} from '@/models/moneyRequest'
import { mockError } from './index'
import { madridDaysAgoAt, toContractDate } from './madridTime'
import { mockCurrentUser, onMockUserChange } from './mockUser'
import { mockSendEuroTransfer } from './transfers'
import { mockUser, mockUserIdByEmail } from './users'
import { hasDemoData } from './seed'

interface StoredRequest {
  id: string
  toUserId: string
  amount: number
  concept: string
  /** Instant in ms and creation order, to sort newest first with the P4 tie-break. */
  at: number
  seq: number
  /** The split expense it belongs to (§17.6): such requests only show inside it. */
  splitId: string | null
}

/** A request someone sent to the logged-in person. `paid` and `rejected` are saved; `expired` never is (§15.5). */
interface StoredReceivedRequest {
  id: string
  fromUserId: string
  amount: number
  concept: string
  savedStatus: Exclude<MoneyRequestStatus, 'expired'>
  at: number
  seq: number
}

let requests: StoredRequest[] = []
let receivedRequests: StoredReceivedRequest[] = []
let nextNumber = 1
startRequests()
onMockUserChange(startRequests)

/** The seed of §14.8 and §15.8 for the demo user; nobody else has any. */
function startRequests(now: Date = new Date()): void {
  const demo = hasDemoData(mockCurrentUser())
  requests = demo
    ? [
        stored(1, 'usr-04', 4200, 'Pizza del diumenge', madridDaysAgoAt(now, 9, '21:15')),
        stored(2, 'usr-03', 2500, 'El sopar de divendres', madridDaysAgoAt(now, 1, '19:30')),
      ]
    : []
  // The paid one has no movement, so the demo balance does not change (P92).
  receivedRequests = demo
    ? [
        storedReceived(3, 'usr-06', 4200, 'Entrades del concert', 'pending', madridDaysAgoAt(now, 11, '21:15')),
        storedReceived(4, 'usr-05', 1800, "Taxi de l'aeroport", 'rejected', madridDaysAgoAt(now, 5, '08:10')),
        storedReceived(5, 'usr-07', 1200, 'Cafès de la setmana', 'paid', madridDaysAgoAt(now, 4, '10:05')),
        storedReceived(6, 'usr-03', 2500, 'El sopar de divendres', 'pending', madridDaysAgoAt(now, 2, '19:30')),
      ]
    : []
  // The ids are shared by sent and received requests, as in the backend: the next one is req-07.
  nextNumber = 7
}

/** GET /api/money-requests — newest first; the status is worked out now (§14.5). */
export function mockMoneyRequests(now: Date = new Date()): MoneyRequestsJson {
  // The parts of a split expense are not listed on their own (§17.6, P104).
  const single = requests.filter((request) => request.splitId === null)
  return { items: single.sort((a, b) => b.at - a.at || b.seq - a.seq).map((request) => toJson(request, now)) }
}

/**
 * The requests of a split expense, one per participant, as POST /api/split-expenses creates them (§17.2):
 * the same concept and date for all. The caller has already checked the body, so nothing here fails.
 */
export function mockAddSplitRequests(
  splitId: string,
  concept: string,
  parts: { toUserId: string; amount: number }[],
  at: Date,
): MoneyRequestJson[] {
  const created = parts.map((part) => ({ ...stored(nextNumber++, part.toUserId, part.amount, concept, at), splitId }))
  requests.push(...created)
  return created.map((request) => toJson(request, at))
}

/** GET /api/money-requests/received — every status, newest first; `expired` is worked out now (§15.2). */
export function mockReceivedMoneyRequests(now: Date = new Date()): ReceivedMoneyRequestsJson {
  return {
    items: [...receivedRequests].sort((a, b) => b.at - a.at || b.seq - a.seq).map((request) => toReceivedJson(request, now)),
  }
}

/**
 * POST /api/money-requests — validations in the order of §14.2: body format → RECIPIENT_NOT_FOUND →
 * SELF_REQUEST → INVALID_AMOUNT → AMOUNT_OVER_LIMIT → INVALID_CONCEPT. Nothing is saved on an error.
 */
/** A request as it reads now (its status can have expired, §14.5); for the parts of a split expense. */
export function mockMoneyRequest(requestId: string, now: Date = new Date()): MoneyRequestJson {
  const request = requests.find((candidate) => candidate.id === requestId)
  if (request === undefined) throw mockError('REQUEST_NOT_FOUND', 'Aquesta sol·licitud no existeix.')
  return toJson(request, now)
}

export function mockCreateMoneyRequest(
  body: { toUserId?: unknown; amount?: unknown; concept?: unknown },
  currentEmail: string | null = mockCurrentUser(),
): MoneyRequestJson {
  const { toUserId, amount, concept } = body
  if (typeof toUserId !== 'string' || typeof amount !== 'number' || !Number.isInteger(amount) || typeof concept !== 'string') {
    throw mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
  }
  mockUser(toUserId)
  if (toUserId === mockUserIdByEmail(currentEmail)) {
    throw mockError('SELF_REQUEST', 'No et pots demanar diners a tu mateix.')
  }
  if (amount <= 0) throw mockError('INVALID_AMOUNT', "L'import ha de ser més gran que 0.")
  if (amount > MAX_REQUEST_CENTS) throw mockError('AMOUNT_OVER_LIMIT', "L'import màxim és d'1.000.000,00 €.")
  const cleaned = concept.trim()
  if (cleaned === '' || cleaned.length > MAX_REQUEST_CONCEPT_LENGTH) {
    throw mockError('INVALID_CONCEPT', 'El concepte ha de tenir entre 1 i 140 caràcters.')
  }

  const now = new Date()
  const request = stored(nextNumber++, toUserId, amount, cleaned, now)
  requests.push(request)
  return toJson(request, now)
}

/**
 * POST /api/money-requests/{requestId}/cancel — deletes a pending request (§14.4).
 * REQUEST_NOT_FOUND when it is not there; REQUEST_NOT_PENDING when it already expired.
 */
export function mockCancelMoneyRequest(requestId: string, now: Date = new Date()): { status: 'ok' } {
  // A part of a split expense cannot be cancelled: it reads as not there (§17.6, P105).
  const request = requests.find((candidate) => candidate.id === requestId && candidate.splitId === null)
  if (request === undefined) throw mockError('REQUEST_NOT_FOUND', 'Aquesta sol·licitud ja no existeix.')
  if (toJson(request, now).status !== 'pending') {
    throw mockError('REQUEST_NOT_PENDING', 'Només es poden cancel·lar les sol·licituds pendents.')
  }
  requests = requests.filter((candidate) => candidate !== request)
  return { status: 'ok' }
}

function requestId(number: number): string {
  return `req-${String(number).padStart(2, '0')}`
}

function stored(number: number, toUserId: string, amount: number, concept: string, at: Date): StoredRequest {
  return { id: requestId(number), toUserId, amount, concept, at: at.getTime(), seq: number, splitId: null }
}

function storedReceived(
  number: number,
  fromUserId: string,
  amount: number,
  concept: string,
  savedStatus: StoredReceivedRequest['savedStatus'],
  at: Date,
): StoredReceivedRequest {
  return { id: requestId(number), fromUserId, amount, concept, savedStatus, at: at.getTime(), seq: number }
}

/** 00:00 Madrid of the seventh day after the day it was created: from then it reads «Caducada» (§14.5). */
function expiresAt(createdAt: Date): Date {
  return madridDaysAgoAt(createdAt, -7, '00:00')
}

function toJson(request: StoredRequest, now: Date): MoneyRequestJson {
  const created = new Date(request.at)
  const expires = expiresAt(created)
  return {
    id: request.id,
    to: mockUser(request.toUserId),
    amount: request.amount,
    concept: request.concept,
    status: now.getTime() >= expires.getTime() ? 'expired' : 'pending',
    createdAt: toContractDate(created),
    expiresAt: toContractDate(expires),
  }
}

function toReceivedJson(request: StoredReceivedRequest, now: Date): ReceivedMoneyRequestJson {
  const created = new Date(request.at)
  const expires = expiresAt(created)
  // Only a pending one expires; a paid or rejected one never does (§15.5).
  const expired = request.savedStatus === 'pending' && now.getTime() >= expires.getTime()
  return {
    id: request.id,
    from: mockUser(request.fromUserId),
    amount: request.amount,
    concept: request.concept,
    status: expired ? 'expired' : request.savedStatus,
    createdAt: toContractDate(created),
    expiresAt: toContractDate(expires),
  }
}

/**
 * POST /api/money-requests/{requestId}/pay — REQUEST_NOT_FOUND → REQUEST_NOT_PENDING, then the checks
 * of a US-14 transfer (INSUFFICIENT_BALANCE → TRANSFER_LIMIT_EXCEEDED). Nothing changes until all of them
 * pass; then the money moves and the request is paid, together (§15.3).
 */
export function mockPayMoneyRequest(requestId: string, now: Date = new Date()): PaidMoneyRequestJson {
  const request = receivedRequests.find((candidate) => candidate.id === requestId)
  if (request === undefined) throw mockError('REQUEST_NOT_FOUND', 'Aquesta sol·licitud no existeix.')
  if (toReceivedJson(request, now).status !== 'pending') {
    throw mockError('REQUEST_NOT_PENDING', 'Aquesta sol·licitud ja no està pendent.')
  }
  // §15.3 all-or-nothing: paying is the euro send of §13.4, and that send validates everything
  // (recipient, self, amount, balance, daily limit) before writing anything. The request status
  // is written last, only after the send has gone through, so a refused send leaves balance,
  // movements, `sent` and the status untouched.
  const { balance, movement } = mockSendEuroTransfer({
    toUserId: request.fromUserId,
    amount: request.amount,
    concept: request.concept,
  })
  request.savedStatus = 'paid'
  return { balance, movement, request: toReceivedJson(request, now) }
}

/**
 * POST /api/money-requests/{requestId}/reject — REQUEST_NOT_FOUND → REQUEST_NOT_PENDING, the first two
 * checks of the payment. Then only the status changes: no money moves and the limit is not touched (§15.4).
 */
export function mockRejectMoneyRequest(requestId: string, now: Date = new Date()): RejectedMoneyRequestJson {
  const request = receivedRequests.find((candidate) => candidate.id === requestId)
  if (request === undefined) throw mockError('REQUEST_NOT_FOUND', 'Aquesta sol·licitud no existeix.')
  if (toReceivedJson(request, now).status !== 'pending') {
    throw mockError('REQUEST_NOT_PENDING', 'Aquesta sol·licitud ja no està pendent.')
  }
  request.savedStatus = 'rejected'
  return { request: toReceivedJson(request, now) }
}
