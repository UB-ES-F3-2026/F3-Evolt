/**
 * In-memory mock data, shaped exactly like the API responses in docs/api.md.
 * The data copies the backend seed (see ./seed.ts), and each account logged in
 * to the mocks sees its own (see ./mockUser.ts), as with the backend.
 * On by default so the UI works before the backend exists; only an explicit
 * VITE_USE_MOCKS=false turns them off (so no .env copy is needed to run dev).
 */

import type { ApiError } from '@/models/apiError'
import type { HomeJson } from '@/models/home'
import type { MovementJson, MovementsPageJson, MovementsQuery } from '@/models/movement'
import type { MovementCategory } from '@/models/movementCategory'
import { CATEGORIES } from '@/models/movementCategory'
import { isValidReportDescription, type MovementReport } from '@/models/movementReport'
import type { TopupJson } from '@/models/topup'
import { madridDayKey, madridDaysAgoAt, toContractDate } from './madridTime'
import { mockCurrentUser, onMockUserChange } from './mockUser'
import { filterMovements } from './movementFilters'
import { categoryFor, canHaveCategory } from './movementCategory'
import { mockTotalSaved } from './pots'
import { mockPendingXp, mockXpStatus } from './xp'
import { DEMO_MOVEMENTS, hasDemoData } from './seed'

// Limits from docs/api.md §4.3, in cents.
const MAX_TOPUP = 50000
const DAILY_TOPUP_LIMIT = 100000
const LAST_MOVEMENTS = 5

interface StoredMovement {
  json: MovementJson
  /** Instant in ms, to sort and to find today's top-ups. */
  at: number
  /** Creation order, for the tie-break when two dates are equal (P4). */
  seq: number
  /**
   * The internal `kind` the backend gives the euro side of a currency exchange (§6),
   * which the API never exposes: its `category: null` alone reads like an income's,
   * so only the store can tell that expense apart (§18.1).
   */
  kind?: 'exchange'
}

let movements: StoredMovement[] = []
let balance = 0
let nextNumber = 0
let nextReportNumber = 1
startAccount()
onMockUserChange(startAccount)

export function useMocks(): boolean {
  const value = import.meta.env.VITE_USE_MOCKS
  // Missing (no .env copied) → mocks on, so `npm run dev` works out of the box.
  if (value === undefined || value === '') return true
  return String(value).toLowerCase() !== 'false'
}

/** GET /api/home (docs/api.md §4.1 and §20.8: `xp` for the level row of Inici, plus its `pendingXp`). */
export function mockHome(): HomeJson {
  return {
    balance,
    totalSaved: mockTotalSaved(),
    lastMovements: sortedMovements().slice(0, LAST_MOVEMENTS),
    xp: mockXpStatus(),
    pendingXp: mockPendingXp(),
  }
}

/** GET /api/movements?offset=&limit= plus the filters of docs/api.md §10.2, applied before paging. */
export function mockMovements(offset = 0, limit = 20, query: MovementsQuery = {}): MovementsPageJson {
  const all = filterMovements(sortedMovements(), query)
  const items = all.slice(offset, offset + limit)
  const nextOffset = offset + items.length < all.length ? offset + items.length : null
  return { items, nextOffset }
}

/** GET /api/movements/{movementId} (docs/api.md §10.3). */
export function mockMovement(movementId: string): MovementJson {
  const found = movements.find(({ json }) => json.id === movementId)
  if (found === undefined) throw mockError('MOVEMENT_NOT_FOUND', "No s'ha trobat el moviment.")
  return { ...found.json }
}

/** POST /api/movements/{movementId}/reports — the movement is checked before the description (§10.4). */
export function mockReportMovement(movementId: string, description: string): MovementReport {
  mockMovement(movementId)
  if (!isValidReportDescription(description)) {
    throw mockError('INVALID_DESCRIPTION', 'Explica què passa amb el moviment (com a màxim 500 caràcters).')
  }
  return {
    // Same opaque id format as the contract: `rep-01`, `rep-02`…
    id: `rep-${String(nextReportNumber++).padStart(2, '0')}`,
    movementId,
    description: description.trim(),
    createdAt: toContractDate(new Date()),
  }
}

/**
 * POST /api/movements/{movementId}/category — saves the category chosen by hand (US-33, §18.3).
 * Same validation order as the backend, stopping at the first error: the body
 * first (the router), then the movement, then whether it can have a category.
 */
export function mockSetMovementCategory(movementId: string, category: MovementCategory): MovementJson {
  if (!(CATEGORIES as readonly string[]).includes(category)) {
    throw mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
  }
  const found = movements.find(({ json }) => json.id === movementId)
  if (found === undefined) throw mockError('MOVEMENT_NOT_FOUND', "No s'ha trobat el moviment.")
  if (!canHaveCategory(found.json, found.kind)) {
    throw mockError('CATEGORY_NOT_ALLOWED', 'Aquest moviment no té categoria.')
  }
  // It is saved even when it matches the automatic one (§18.3), and there is no way back.
  found.json.category = category
  return { ...found.json }
}

/** POST /api/topups — same validations, order and errors as docs/api.md §4.3. */
export function mockTopup(amountCents: number): TopupJson {
  const now = new Date()

  if (!Number.isInteger(amountCents)) {
    throw mockError('VALIDATION_ERROR', "L'import ha de ser un enter en cèntims.")
  }
  if (amountCents <= 0) {
    throw mockError('INVALID_AMOUNT', "L'import ha de ser més gran que 0.")
  }
  if (amountCents > MAX_TOPUP) {
    throw mockError('AMOUNT_OVER_LIMIT', "L'import màxim per recàrrega és de 500,00 €.")
  }
  const toppedUpToday = toppedUpOn(madridDayKey(now))
  if (toppedUpToday + amountCents > DAILY_TOPUP_LIMIT) {
    const remainingToday = Math.max(0, DAILY_TOPUP_LIMIT - toppedUpToday)
    throw mockError(
      'DAILY_LIMIT_EXCEEDED',
      `Has superat el límit diari de recàrrega. Avui encara pots recarregar ${(remainingToday / 100).toFixed(2).replace('.', ',')} €.`,
      { remainingToday },
    )
  }

  return recordAccountMovement('Recàrrega', 'income', 'topup', amountCents, now)
}

/** Balance of the main account: what a contribution to a pot can spend (docs/api.md §9.4). */
export function mockBalance(): number {
  return balance
}

/**
 * Adds a movement to the main account and moves its balance with it, so the balance stays
 * the sum of the movements. The top-up and the pots mock (contributions) both go through here.
 * An exchange passes `category: null` because it has none, like the backend `kind`
 * «exchange» (§18.1); the rest get the automatic one of US-33.
 *
 * The §21.4 fields (`fx`, `commission`) are stored only when the caller hands them in, so
 * the seed and every other caller keep answering without those keys — the movement mapper
 * reads an absent one as null (§21.4).
 */
export function recordAccountMovement(
  concept: string,
  type: MovementJson['type'],
  icon: MovementJson['icon'],
  amount: number,
  at: Date = new Date(),
  category?: MovementCategory | null,
  fields?: { fx?: MovementJson['fx']; commission?: number | null },
): TopupJson {
  const stored = toStored(nextNumber++, at, concept, type, icon, amount, null, category, fields)
  balance += signedAmount(stored.json)
  movements.push(stored)
  return { balance, movement: { ...stored.json } }
}

/** The main account of whoever is logged in: the seed for the demo user, empty for anyone else. */
function startAccount(): void {
  movements = hasDemoData(mockCurrentUser()) ? buildDemoMovements(new Date()) : []
  balance = movements.reduce((sum, { json }) => sum + signedAmount(json), 0)
  nextNumber = DEMO_MOVEMENTS.length + 1
}

function buildDemoMovements(now: Date): StoredMovement[] {
  return DEMO_MOVEMENTS.map(([daysAgo, hhmm, concept, type, icon, amount, counterparty], index) =>
    toStored(index + 1, madridDaysAgoAt(now, daysAgo, hhmm), concept, type, icon, amount, counterparty),
  )
}

function toStored(
  number: number,
  at: Date,
  concept: string,
  type: MovementJson['type'],
  icon: MovementJson['icon'],
  amount: number,
  counterparty: string | null = null,
  category?: MovementCategory | null,
  fields?: { fx?: MovementJson['fx']; commission?: number | null },
): StoredMovement {
  const date = toContractDate(at)
  const json: MovementJson = {
    // Same opaque id and reference formats as `movement_id()` and `movement_reference()` in seed.py.
    id: `mov-${String(number).padStart(2, '0')}`,
    amount,
    concept,
    date,
    type,
    icon,
    // US-33: the category is computed once when the mock creates the movement, the
    // way the API derives it; incomes and pot contributions have none.
    category: category === undefined ? categoryFor(concept, type, icon) : category,
    counterparty,
    // Only the newest movement of the seed is pending (docs/api.md §10.7).
    status: number === DEMO_MOVEMENTS.length ? 'pending' : 'completed',
    reference: `EVT-${String(number).padStart(6, '0')}`,
  }
  // The §21.4 fields only when given: the seed movements carry neither, so the mapper
  // still answers `fx: null` / `commission: null` for them (US-42).
  if (fields?.fx !== undefined) json.fx = fields.fx
  if (fields?.commission !== undefined) json.commission = fields.commission
  return {
    json,
    at: Date.parse(date),
    seq: number,
    // An explicit `category: null` declares a movement without one: in the mock that is
    // only the currency exchange (§12.8), the same fact the backend keeps as `kind` (§6).
    kind: category === null ? 'exchange' : undefined,
  }
}

/** Newest first; equal dates → the one created later first (docs/api.md §4.2, P4). Copies. */
function sortedMovements(): MovementJson[] {
  return [...movements]
    .sort((a, b) => b.at - a.at || b.seq - a.seq)
    .map(({ json }) => ({ ...json }))
}

/** Sum of the top-ups made on a Madrid calendar day (the backend uses `kind == "topup"`). */
function toppedUpOn(dayKey: string): number {
  return movements
    .filter(({ json, at }) => json.icon === 'topup' && madridDayKey(new Date(at)) === dayKey)
    .reduce((sum, { json }) => sum + json.amount, 0)
}

function signedAmount(movement: MovementJson): number {
  return movement.type === 'income' ? movement.amount : -movement.amount
}

export function mockError(code: ApiError['code'], message: string, details?: ApiError['details']): ApiError {
  return details === undefined ? { code, message } : { code, message, details }
}
