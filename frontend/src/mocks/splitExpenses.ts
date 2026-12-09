/**
 * Split expenses, shaped exactly like docs/api.md §17. Nobody has one in the seed; each one is a group
 * of money requests kept in ./moneyRequests.ts, so they are not listed on their own (§17.6), and its
 * status is worked out from them every time it is read (§17.7).
 */

import { MAX_REQUEST_CENTS, MAX_REQUEST_CONCEPT_LENGTH, type MoneyRequestJson } from '@/models/moneyRequest'
import { MAX_SPLIT_PARTICIPANTS, type SplitExpenseJson } from '@/models/splitExpense'
import { mockError } from './index'
import { toContractDate } from './madridTime'
import { mockAddSplitRequests, mockMoneyRequest } from './moneyRequests'
import { mockCurrentUser, onMockUserChange } from './mockUser'
import { mockUser, mockUserIdByEmail } from './users'

interface StoredPart {
  toUserId: string
  amount: number
  /** Every request sent to this participant; the last one is the one that counts (§17.1). */
  requestIds: string[]
}

interface StoredSplit {
  id: string
  concept: string
  total: number
  myShare: number
  createdAt: Date
  seq: number
  parts: StoredPart[]
}

let splits: StoredSplit[] = []
let nextNumber = 1
onMockUserChange(() => {
  splits = []
  nextNumber = 1
})

interface SplitBody {
  concept?: unknown
  total?: unknown
  myShare?: unknown
  parts?: unknown
}

interface Part {
  toUserId: string
  amount: number
}

/**
 * POST /api/split-expenses — validations in the order of §17.2: body format → RECIPIENT_NOT_FOUND →
 * SELF_REQUEST → INVALID_AMOUNT → AMOUNT_OVER_LIMIT → INVALID_CONCEPT → INVALID_SHARE → SHARES_DO_NOT_MATCH.
 * All or nothing: on an error no request is created.
 */
export function mockCreateSplitExpense(body: SplitBody, currentEmail: string | null = mockCurrentUser()): SplitExpenseJson {
  const { concept, total, myShare } = body
  const parts = validParts(body.parts)
  if (typeof concept !== 'string' || !isInteger(total) || !isInteger(myShare) || parts === null) {
    throw mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
  }
  parts.forEach((part) => mockUser(part.toUserId))
  if (parts.some((part) => part.toUserId === mockUserIdByEmail(currentEmail))) {
    throw mockError('SELF_REQUEST', 'No et pots demanar diners a tu mateix.')
  }
  if (total <= 0) throw mockError('INVALID_AMOUNT', "L'import ha de ser més gran que 0.")
  if (total > MAX_REQUEST_CENTS) throw mockError('AMOUNT_OVER_LIMIT', "L'import màxim és d'1.000.000,00 €.")
  const cleaned = concept.trim()
  if (cleaned === '' || cleaned.length > MAX_REQUEST_CONCEPT_LENGTH) {
    throw mockError('INVALID_CONCEPT', 'El concepte ha de tenir entre 1 i 140 caràcters.')
  }
  if (myShare <= 0 || parts.some((part) => part.amount <= 0)) {
    throw mockError('INVALID_SHARE', 'Cada part ha de ser més gran que 0.')
  }
  if (myShare + parts.reduce((sum, part) => sum + part.amount, 0) !== total) {
    throw mockError('SHARES_DO_NOT_MATCH', 'La suma de les parts ha de ser igual al total.')
  }

  const number = nextNumber++
  const id = `split-${String(number).padStart(2, '0')}`
  const now = new Date()
  const requests = mockAddSplitRequests(id, cleaned, parts, now)
  const split: StoredSplit = {
    id,
    concept: cleaned,
    total,
    myShare,
    createdAt: now,
    seq: number,
    parts: parts.map((part, index) => ({ ...part, requestIds: [requests[index].id] })),
  }
  splits.push(split)
  return toJson(split, now)
}

/** GET /api/split-expenses — newest first; at the same time, the one created later first (§17.3). */
export function mockSplitExpenses(now: Date = new Date()): { items: SplitExpenseJson[] } {
  const newestFirst = [...splits].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.seq - a.seq)
  return { items: newestFirst.map((split) => toJson(split, now)) }
}

/** GET /api/split-expenses/{splitId} (§17.4). Another person's expense is never in the mocks. */
export function mockSplitExpense(splitId: string, now: Date = new Date()): SplitExpenseJson {
  return toJson(findSplit(splitId), now)
}

/**
 * POST /api/split-expenses/{splitId}/parts/{userId}/resend (§17.5): SPLIT_NOT_FOUND → PART_NOT_FOUND →
 * PART_NOT_RESENDABLE. The new request is pending for 7 days; the rejected or expired one stays as it was.
 */
export function mockResendSplitPart(splitId: string, userId: string, now: Date = new Date()): SplitExpenseJson {
  const split = findSplit(splitId)
  const part = split.parts.find((candidate) => candidate.toUserId === userId)
  if (part === undefined) throw mockError('PART_NOT_FOUND', 'Aquest usuari no forma part de la despesa.')
  const { status } = mockMoneyRequest(latest(part), now)
  if (status !== 'rejected' && status !== 'expired') {
    throw mockError('PART_NOT_RESENDABLE', 'Només es pot tornar a enviar una part rebutjada o caducada.')
  }
  const [created] = mockAddSplitRequests(split.id, split.concept, [part], now)
  part.requestIds.push(created.id)
  return toJson(split, now)
}

function findSplit(splitId: string): StoredSplit {
  const split = splits.find((candidate) => candidate.id === splitId)
  if (split === undefined) throw mockError('SPLIT_NOT_FOUND', 'No hem trobat aquesta despesa dividida.')
  return split
}

function latest(part: StoredPart): string {
  return part.requestIds[part.requestIds.length - 1]
}

/** 1 to 9 parts `{ toUserId, amount }`, no participant twice; null when the list is not that. */
function validParts(value: unknown): Part[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_SPLIT_PARTICIPANTS) return null
  const parts: Part[] = []
  for (const item of value as unknown[]) {
    if (typeof item !== 'object' || item === null) return null
    const { toUserId, amount } = item as Record<string, unknown>
    if (typeof toUserId !== 'string' || !isInteger(amount)) return null
    if (parts.some((part) => part.toUserId === toUserId)) return null
    parts.push({ toUserId, amount })
  }
  return parts
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

// The status, paidCount and pendingAmount come from the latest request of each participant (§17.7).
function toJson(split: StoredSplit, now: Date): SplitExpenseJson {
  const requests: MoneyRequestJson[] = split.parts.map((part) => mockMoneyRequest(latest(part), now))
  const pending = requests.filter((request) => request.status === 'pending')
  const allPaid = requests.every((request) => request.status === 'paid')
  return {
    id: split.id,
    concept: split.concept,
    total: split.total,
    myShare: split.myShare,
    createdAt: toContractDate(split.createdAt),
    status: pending.length > 0 ? 'pending' : allPaid ? 'completed' : 'closed',
    people: split.parts.length + 1,
    paidCount: requests.filter((request) => request.status === 'paid').length,
    pendingAmount: pending.reduce((sum, request) => sum + request.amount, 0),
    parts: requests.map((request) => ({ requestId: request.id, to: request.to, amount: request.amount, status: request.status })),
  }
}
