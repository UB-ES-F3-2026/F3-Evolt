/**
 * In-memory pots, shaped exactly like docs/api.md §9. The demo user starts with
 * the 3 pots of ./seed.ts and any other account with none, as with the backend.
 *
 * US-20 (issue #150): like the backend, every pot that leaves the mocks carries
 * the goal progress fields `percentage` and `goalStatus` of §11.1.
 *
 * US-21 (issue #298): a pot can also have one automatic contribution, read and
 * scheduled through §19. Scheduling it moves no money: it is only a plan.
 *
 * US-41 (issue #301): that plan can be paused, resumed, edited and deleted (§19.4,
 * §19.5). None of the four moves money either.
 */

import {
  DEFAULT_POT_COLOR,
  isPotColor,
  type AutoContributionEnvelopeJson,
  type AutoContributionFrequency,
  type AutoContributionJson,
  type ContributionJson,
  type GoalStatus,
  type PotColor,
  type PotCreatedJson,
  type PotJson,
  type PotMovementJson,
  type PotMovementsJson,
  type PotsJson,
  type ScheduleAutoContributionRequest,
  type WithdrawalJson,
} from '@/models/pot'
import { mockBalance, mockError, recordAccountMovement } from './index'
import { madridDayKey, madridDaysAgoAt, toContractDate } from './madridTime'
import { mockCurrentUser, onMockUserChange } from './mockUser'
import { DEMO_POTS, hasDemoData } from './seed'
import { xpForContribution, xpForCreatedPot, xpForWithdrawal } from './xp'

interface StoredPotMovement {
  potId: string
  json: PotMovementJson
  /** Instant in ms and creation order, to sort newest first with the P4 tie-break. */
  at: number
  seq: number
}

let pots: PotJson[] = []
let nextNumber = 0
let history: StoredPotMovement[] = []
let nextEntryNumber = 0
/** At most one automatic contribution per pot, keyed by pot id (docs/api.md §19.1). */
const autoContributions = new Map<string, AutoContributionJson>()
startPots()
onMockUserChange(startPots)

/** A pot as the backend sends it since US-20 (issue #150): with its goal progress. */
type PotJsonWithProgress = PotJson & { percentage: number | null; goalStatus: GoalStatus | null }

/**
 * US-20 (issue #150): the mock plays the backend, so the goal progress rule
 * lives here (docs/api.md §11.1). Round half-up, but below the target the
 * number never shows 100 % (79,99 € of 80,00 € → 99); from the target on the
 * real value stands (100 at equality, more above). No goal → both null.
 */
function goalProgressOf(
  balance: number,
  target: number | null,
): { percentage: number | null; goalStatus: GoalStatus | null } {
  if (target === null || target <= 0) {
    return { percentage: null, goalStatus: null }
  }
  // Half-up, never banker's rounding: 62,5 % of 8000 is 63, not 62.
  const rounded = Math.floor((balance * 100) / target + 0.5)
  if (balance >= target) {
    return { percentage: rounded, goalStatus: 'achieved' }
  }
  // Below the target a full bar would say «assolit»: 79,99 € of 80,00 € is 99, not 100.
  return { percentage: Math.min(99, rounded), goalStatus: 'in_progress' }
}

/** A pot as the backend sends it since US-20 (issue #150): with its goal progress. */
function withProgress(pot: PotJson): PotJsonWithProgress {
  return { ...pot, ...goalProgressOf(pot.balance, pot.target) }
}

/** The pots of whoever is logged in: the seed ones for the demo user, none for anyone else. */
function startPots(): void {
  pots = hasDemoData(mockCurrentUser())
    ? DEMO_POTS.map(([name, balance, target, color], index) => ({
        id: potId(index + 1),
        name,
        balance,
        target,
        color,
      }))
    : []
  nextNumber = DEMO_POTS.length + 1
  // Each seed pot starts with one «Saldo inicial» entry for its balance, before today (P32).
  history = pots.map((pot, index) =>
    toStoredEntry(index + 1, pot.id, madridDaysAgoAt(new Date(), 30, '10:00'), 'Saldo inicial', pot.balance),
  )
  nextEntryNumber = history.length + 1
  // The seed pots start with no automatic contribution: a new session starts clean (§19.1).
  autoContributions.clear()
}

/** GET /api/pots — in creation order (P23). Copies, so callers cannot change the state. */
export function mockPots(): PotsJson {
  return { items: pots.map((pot) => withProgress(pot)) }
}

/** `totalSaved` of GET /api/home: the sum of every pot's balance (docs/api.md §4.1). */
export function mockTotalSaved(): number {
  return pots.reduce((sum, pot) => sum + pot.balance, 0)
}

/**
 * POST /api/pots — same validations, order and errors as docs/api.md §9.3 (P26):
 * body format → INVALID_POT_NAME → INVALID_TARGET. An error creates nothing and
 * uses no id.
 */
export function mockCreatePot(body: { name?: unknown; target?: unknown; color?: unknown }): PotCreatedJson {
  const { name, target = null, color = null } = body

  if (typeof name !== 'string' || !isTargetFormat(target) || !isColorFormat(color)) {
    throw mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
  }
  if (name.trim() === '') {
    throw mockError('INVALID_POT_NAME', 'El nom de la guardiola no pot estar buit.')
  }
  if (target !== null && target <= 0) {
    throw mockError('INVALID_TARGET', "L'objectiu ha de ser més gran que 0.")
  }

  const pot: PotJson = {
    id: potId(nextNumber++),
    name: name.trim(),
    balance: 0,
    target,
    color: color ?? DEFAULT_POT_COLOR,
  }
  const hadPots = pots.length > 0
  pots.push(pot)
  // Since T23.2 the backend answers `{ pot, xp }` (docs/api.md §20.8).
  return { pot: withProgress(pot), xp: xpForCreatedPot(hadPots, new Date()) }
}

/** A strict JSON integer, or nothing: `"300"` and `300.5` are format errors (P5). */
function isTargetFormat(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value))
}

function isColorFormat(value: unknown): value is PotColor | null {
  return value === null || (typeof value === 'string' && isPotColor(value))
}

/** GET /api/pots/{potId}/movements — newest first, created later first on equal dates (P31, P4). */
export function mockPotMovements(potId: string): PotMovementsJson {
  findPot(potId)
  return {
    items: history
      .filter((entry) => entry.potId === potId)
      .sort((a, b) => b.at - a.at || b.seq - a.seq)
      .map(({ json }) => ({ ...json })),
  }
}

/**
 * POST /api/pots/{potId}/contributions — validations in the order of docs/api.md §9.4 (P28):
 * body format → POT_NOT_FOUND → INVALID_AMOUNT → INSUFFICIENT_BALANCE. All or nothing:
 * the four writes (account balance, pot balance, account movement, pot history) only
 * happen once everything is valid.
 */
export function mockContribute(potId: string, body: { amount?: unknown }): ContributionJson {
  const { amount } = body
  if (typeof amount !== 'number' || !Number.isInteger(amount)) {
    throw mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
  }
  const pot = findPot(potId)
  if (amount <= 0) {
    throw mockError('INVALID_AMOUNT', "L'import ha de ser més gran que 0.")
  }
  if (amount > mockBalance()) {
    throw mockError('INSUFFICIENT_BALANCE', 'No tens prou saldo.')
  }

  const now = new Date()
  const { balance, movement } = recordAccountMovement(`Aportació a ${pot.name}`, 'expense', 'savings', amount, now)
  const balanceBefore = pot.balance
  pot.balance += amount
  history.push(toStoredEntry(nextEntryNumber++, pot.id, now, 'Aportació', amount))
  const xp = xpForContribution(pot, balanceBefore, pot.balance, now)
  // US-20 (issue #150): the contribution answer carries the pot's fresh progress.
  return { balance, pot: withProgress(pot), movement, xp }
}

/**
 * POST /api/pots/{potId}/withdrawals — the inverse of a contribution, with the order of
 * docs/api.md §11.2: body format → POT_NOT_FOUND → INVALID_AMOUNT → INSUFFICIENT_POT_BALANCE.
 * All or nothing, as in §9.4. The account gets «Retirada de <nom>» as income and the pot
 * history «Retirada» as expense.
 */
export function mockWithdraw(potId: string, body: { amount?: unknown }): WithdrawalJson {
  const { amount } = body
  if (typeof amount !== 'number' || !Number.isInteger(amount)) {
    throw mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
  }
  const pot = findPot(potId)
  if (amount <= 0) {
    throw mockError('INVALID_AMOUNT', "L'import ha de ser més gran que 0.")
  }
  if (amount > pot.balance) {
    throw mockError('INSUFFICIENT_POT_BALANCE', 'La guardiola no té prou saldo per aquesta retirada.')
  }

  const now = new Date()
  const { balance, movement } = recordAccountMovement(`Retirada de ${pot.name}`, 'income', 'savings', amount, now)
  pot.balance -= amount
  history.push(toStoredEntry(nextEntryNumber++, pot.id, now, 'Retirada', amount, 'expense'))
  const xp = xpForWithdrawal(pot, now)
  return { balance, pot: { ...pot }, movement, xp }
}

/**
 * GET /api/pots/{potId}/auto-contribution — the pot's automatic contribution, or null when
 * none is scheduled (docs/api.md §19.1). A pot of another user answers like a missing one,
 * and the caller gets a copy so it cannot change the stored state.
 */
export function mockGetAutoContribution(potId: string): AutoContributionEnvelopeJson {
  findPot(potId)
  const stored = autoContributions.get(potId)
  return { autoContribution: stored === undefined ? null : { ...stored } }
}

/**
 * POST /api/pots/{potId}/auto-contribution — validations in the order of docs/api.md §19.3:
 * body format → POT_NOT_FOUND → INVALID_AMOUNT → AUTO_CONTRIBUTION_EXISTS. Scheduling moves
 * no money and changes no pot: it only stores the plan (no balance check, PO 29/11).
 */
export function mockScheduleAutoContribution(
  potId: string,
  body: { amount?: unknown; frequency?: unknown; day?: unknown },
): AutoContributionJson {
  const { amount, frequency, day } = validateScheduleRequest(body, potId)
  if (autoContributions.has(potId)) {
    throw mockError('AUTO_CONTRIBUTION_EXISTS', "S'ha produït un error inesperat. Torna-ho a provar més tard.")
  }

  const created: AutoContributionJson = {
    potId,
    amount,
    frequency,
    day,
    status: 'active',
    pausedReason: null,
    nextDate: firstNextDate(frequency, day),
  }
  autoContributions.set(potId, created)
  return { ...created }
}

/**
 * POST /api/pots/{potId}/auto-contribution/pause — validations in the order of docs/api.md §19.4:
 * POT_NOT_FOUND → AUTO_CONTRIBUTION_NOT_FOUND. A plan that is already paused is answered as it is,
 * also when the goal paused it: pausing again changes nothing. The plan itself (amount, frequency,
 * day) is kept; only its state stops it.
 */
export function mockPauseAutoContribution(potId: string): AutoContributionJson {
  findPot(potId)
  const stored = findAutoContribution(potId)
  if (stored.status === 'paused') return { ...stored }

  const paused: AutoContributionJson = { ...stored, status: 'paused', pausedReason: 'user', nextDate: null }
  autoContributions.set(potId, paused)
  return { ...paused }
}

/**
 * POST /api/pots/{potId}/auto-contribution/resume — same validations as pause (§19.4). A plan that
 * is already active is answered as it is, not even its next date changes. Days missed while paused
 * are never replayed (US-41, criteri 2): the next date is the first scheduled day from tomorrow.
 */
export function mockResumeAutoContribution(potId: string): AutoContributionJson {
  findPot(potId)
  const stored = findAutoContribution(potId)
  if (stored.status === 'active') return { ...stored }

  // The map holds raw JSON, whose `frequency` is a string; the mock only ever stores a valid one,
  // so the fallback just narrows the type.
  const frequency: AutoContributionFrequency = stored.frequency === 'weekly' ? 'weekly' : 'monthly'
  const resumed: AutoContributionJson = {
    ...stored,
    status: 'active',
    pausedReason: null,
    nextDate: firstNextDate(frequency, stored.day),
  }
  autoContributions.set(potId, resumed)
  return { ...resumed }
}

/**
 * POST /api/pots/{potId}/auto-contribution/edit — steps 1 to 3 of docs/api.md §19.3 and then the
 * missing plan (§19.5): body format → POT_NOT_FOUND → INVALID_AMOUNT → AUTO_CONTRIBUTION_NOT_FOUND.
 * An active plan recalculates its next date with the «primer dia» rule even if only the amount
 * changed; a paused plan stays paused with its reason and no next date: editing never resumes.
 */
export function mockEditAutoContribution(
  potId: string,
  body: { amount?: unknown; frequency?: unknown; day?: unknown },
): AutoContributionJson {
  const { amount, frequency, day } = validateScheduleRequest(body, potId)
  const stored = findAutoContribution(potId)

  const edited: AutoContributionJson = { ...stored, amount, frequency, day }
  if (stored.status === 'active') {
    edited.pausedReason = null
    edited.nextDate = firstNextDate(frequency, day)
  } else {
    edited.nextDate = null
  }
  autoContributions.set(potId, edited)
  return { ...edited }
}

/**
 * POST /api/pots/{potId}/auto-contribution/delete — POT_NOT_FOUND → AUTO_CONTRIBUTION_NOT_FOUND,
 * as pause and resume (§19.5). Only the plan goes: the contributions already made keep their
 * account movements, pot history entries and balances (US-41). Afterwards the pot can schedule a
 * new one (§19.3), because the one-per-pot rule no longer finds a plan.
 */
export function mockDeleteAutoContribution(potId: string): void {
  findPot(potId)
  findAutoContribution(potId)
  autoContributions.delete(potId)
}

/**
 * The body of a schedule request is well formed, or nothing: `amount` and `day` are strict
 * JSON integers and `day` falls in the range of its frequency (weekly 1–7, monthly 1–28).
 * An out-of-range day or an unknown frequency is a format error, not a business one (§19.3).
 */
function isScheduleFormat(body: {
  amount?: unknown
  frequency?: unknown
  day?: unknown
}): body is { amount: number; frequency: AutoContributionFrequency; day: number } {
  const { amount, frequency, day } = body
  if (typeof amount !== 'number' || !Number.isInteger(amount)) return false
  if (typeof day !== 'number' || !Number.isInteger(day)) return false
  if (frequency === 'weekly') return day >= 1 && day <= 7
  if (frequency === 'monthly') return day >= 1 && day <= 28
  return false
}

/**
 * Steps 1 to 3 of docs/api.md §19.3, shared by schedule (§19.3) and edit (§19.5):
 * body format → POT_NOT_FOUND → INVALID_AMOUNT. Returns the validated body;
 * each caller adds its own extra check right after (§19.3 exists, §19.5 not found).
 */
function validateScheduleRequest(
  body: { amount?: unknown; frequency?: unknown; day?: unknown },
  potId: string,
): ScheduleAutoContributionRequest {
  if (!isScheduleFormat(body)) {
    throw mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
  }
  findPot(potId)
  if (body.amount <= 0) {
    throw mockError('INVALID_AMOUNT', "L'import ha de ser més gran que 0.")
  }
  return body
}

/**
 * The first scheduled day strictly after today in Madrid, at 00:00 Madrid, as the contract
 * writes dates (docs/api.md §19.3, «Primer dia»). The backend owns this rule; the mock
 * mirrors it by walking forward one calendar day at a time: which days it looks at depends
 * on the cadence, 7 are enough for a weekday and 31 always contain a day of month up to 28.
 */
function firstNextDate(frequency: AutoContributionFrequency, day: number): string {
  const now = new Date()
  const daysToScan = frequency === 'weekly' ? 7 : 31
  for (let ahead = 1; ahead <= daysToScan; ahead += 1) {
    const candidate = madridDaysAgoAt(now, -ahead, '00:00')
    const { weekday, dayOfMonth } = madridCalendarFields(candidate)
    if (frequency === 'weekly' ? weekday === day : dayOfMonth === day) {
      return toContractDate(candidate)
    }
  }
  // Unreachable: the scan range guarantees a match (weekly needs ≤ 7 days, monthly ≤ 31 for
  // days 1–28), but if ever hit it must still surface as a contract error.
  throw mockError('INTERNAL_ERROR', "S'ha produït un error inesperat. Torna-ho a provar més tard.")
}

/** The ISO weekday (Monday = 1) and the day of month of a Madrid wall-clock instant. */
function madridCalendarFields(instant: Date): { weekday: number; dayOfMonth: number } {
  const [year, month, dayOfMonth] = madridDayKey(instant).split('-').map(Number)
  // The Madrid calendar date read back as UTC: 0 = Sunday, so ISO Monday = 1 is (0 + 6) % 7 + 1.
  const weekday = ((new Date(Date.UTC(year, month - 1, dayOfMonth)).getUTCDay() + 6) % 7) + 1
  return { weekday, dayOfMonth }
}

/** A pot that does not exist gets the same answer as one of another user (§9.4). */
function findPot(potId: string): PotJson {
  const pot = pots.find((candidate) => candidate.id === potId)
  if (pot === undefined) throw mockError('POT_NOT_FOUND', "No s'ha trobat la guardiola.")
  return pot
}

/** A pot without a plan answers AUTO_CONTRIBUTION_NOT_FOUND (§19.9), after its own POT_NOT_FOUND. */
function findAutoContribution(potId: string): AutoContributionJson {
  const stored = autoContributions.get(potId)
  if (stored === undefined) {
    throw mockError('AUTO_CONTRIBUTION_NOT_FOUND', 'Aquesta guardiola no té cap aportació automàtica.')
  }
  return stored
}

/** `type` is seen from the pot: money in is income, a withdrawal is expense (§9.5, §11.3). */
function toStoredEntry(
  number: number,
  potId: string,
  at: Date,
  concept: string,
  amount: number,
  type: PotMovementJson['type'] = 'income',
): StoredPotMovement {
  const date = toContractDate(at)
  return {
    potId,
    json: { id: `pmov-${String(number).padStart(2, '0')}`, amount, concept, date, type },
    at: Date.parse(date),
    seq: number,
  }
}

/** Same opaque id format as the backend (P21). */
function potId(number: number): string {
  return `pot-${String(number).padStart(2, '0')}`
}
