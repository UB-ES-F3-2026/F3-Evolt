/**
 * In-memory pots, shaped exactly like docs/api.md §9 and §23. The demo user starts with
 * the 3 pots of ./seed.ts and one pending invitation, and any other account with none.
 *
 * US-20 (issue #150): like the backend, every pot that leaves the mocks carries
 * the goal progress fields `percentage` and `goalStatus` of §11.1.
 *
 * US-21 (issue #298): a pot can also have one automatic contribution, read and
 * scheduled through §19. Scheduling it moves no money: it is only a plan.
 *
 * US-41 (issue #301): that plan can be paused, resumed, edited and deleted (§19.4,
 * §19.5). None of the four moves money either.
 *
 * US-32 (§23): pots, members and the history are stored as the backend stores them
 * (§23.12), and every answer is computed as the person using the session sees it:
 * `myContribution` and `contributed` are the signed sum of that person's entries,
 * so nothing is written twice and no counter can drift.
 */

import {
  DEFAULT_POT_COLOR,
  isPotColor,
  MAX_POT_MEMBERS,
  type AutoContributionEnvelopeJson,
  type AutoContributionFrequency,
  type AutoContributionJson,
  type ContributionJson,
  type GoalStatus,
  type PotColor,
  type PotInvitationJson,
  type PotCreatedJson,
  type PotJson,
  type PotLeaveJson,
  type PotMemberJson,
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
import { mockUser, mockUserIdByEmail } from './users'
import { xpForContribution, xpForCreatedPot, xpForWithdrawal, xpUnchanged } from './xp'

interface StoredPotMovement {
  potId: string
  json: PotMovementJson
  /** Instant in ms and creation order, to sort newest first with the P4 tie-break. */
  at: number
  seq: number
  /**
   * Who made the entry (§23.12). `null` on the seed «Saldo inicial» ones, which the
   * contract reads as the creator's: a seed pot has no shared members to attribute them to.
   */
  userId: string | null
}

/** One row of a shared pot: invited until the person answers, then a member (§23.2, §23.12). */
interface StoredMember {
  userId: string
  status: 'member' | 'pending'
  /** Acceptance order, for the rows after the creator; 0 while pending. */
  seq: number
  invitedAt: string
}

interface StoredPot {
  id: string
  name: string
  balance: number
  target: number | null
  color: PotColor
  /** Decided when it is created and never changed (§23.1). */
  shared: boolean
  /** Who created it: the only member that cannot leave (§23.7). */
  creatorId: string
  /** Empty in a normal pot; in a shared one the creator is a `member` row from the start. */
  members: StoredMember[]
}

/** The seed account (docs/api.md §8.13), also used when nobody is logged in. */
const DEMO_USER_ID = 'usr-01'

/** Who creates the seed invitation: Huabin, another user, so the feature is reachable (§23.4). */
const INVITER_USER_ID = 'usr-04'

/** How many pot ids the seed spends: the three of §9.8 and the invitation of §23.4. */
const SEEDED_POT_COUNT = DEMO_POTS.length + 1

let pots: StoredPot[] = []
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

/**
 * The pots and the invitations of whoever is logged in: the seed ones for the demo
 * user, none for anyone else, and every answer computed as that person sees it.
 */
function startPots(): void {
  // The seed is the demo user's, whoever is looking when nobody is logged in: the id it
  // writes is a constant on purpose, so this runs without asking the users mock.
  pots = hasDemoData(mockCurrentUser()) ? demoPots() : []
  // The ids are the backend's own sequence, so the seed pots keep theirs whoever looks.
  nextNumber = SEEDED_POT_COUNT + 1
  // Each seed pot starts with one «Saldo inicial» entry for its balance, before today (P32).
  const seedPots = pots.slice(0, DEMO_POTS.length)
  history = seedPots.map((pot, index) =>
    toStoredEntry(index + 1, pot.id, madridDaysAgoAt(new Date(), 30, '10:00'), 'Saldo inicial', pot.balance),
  )
  nextEntryNumber = history.length + 1
  // The seed pots start with no automatic contribution: a new session starts clean (§19.1).
  autoContributions.clear()
}

/** The three pots of the seed, owned by the demo user, plus the invitation of §23.4. */
function demoPots(): StoredPot[] {
  const seed = DEMO_POTS.map(([name, balance, target, color], index) => ({
    id: potId(index + 1),
    name,
    balance,
    target,
    color,
    shared: false,
    creatorId: DEMO_USER_ID,
    members: [],
  }))
  return [...seed, invitedPot()]
}

/**
 * A pot created by another user with the demo user still pending: without it the
 * invitation card of «Guardioles» could only be reached by creating a pot first.
 * Why the mock breaks P188's «no shared pot in the seed»: that rule protects the
 * backend seed, whose ids and `totalSaved` the tests and the examples depend on;
 * these mocks are frontend-only, and no test of the app expects pot-04 to be free.
 */
function invitedPot(): StoredPot {
  const invitedAt = invitationDate()
  return {
    id: potId(DEMO_POTS.length + 1),
    name: 'Viatge a Lisboa',
    balance: 0,
    target: 120000,
    color: 'teal',
    shared: true,
    creatorId: INVITER_USER_ID,
    members: [
      { userId: INVITER_USER_ID, status: 'member', seq: 0, invitedAt },
      { userId: DEMO_USER_ID, status: 'pending', seq: 0, invitedAt },
    ],
  }
}

/** A few days ago, so the invitation never says «today» whatever the clock. */
function invitationDate(): string {
  return toContractDate(madridDaysAgoAt(new Date(), 3, '09:30'))
}

/** The API id of whoever is logged in; nobody logged in is the demo user (docs/api.md §8.13). */
function mockViewerId(): string {
  return mockUserIdByEmail(mockCurrentUser()) ?? DEMO_USER_ID
}

/**
 * GET /api/pots — in creation order (P23), plus the invitations to answer (P180).
 * Copies, so callers cannot change the state. Pots where the person is only invited
 * are not in `items`: the invitation card is all they see (§23.4).
 */
export function mockPots(): PotsJson {
  const viewer = mockViewerId()
  return {
    items: potsOf(viewer).map((pot) => withProgress(potAsSeenBy(pot, viewer))),
    invitations: invitationsOf(viewer),
  }
}

/**
 * `totalSaved` of GET /api/home (docs/api.md §4.1, P184): the balance of a normal pot,
 * but only `myContribution` of a shared one: the total saved is this person's money,
 * so another member contributing never changes it.
 */
export function mockTotalSaved(): number {
  const viewer = mockViewerId()
  return potsOf(viewer).reduce(
    (sum, pot) => sum + (pot.shared ? contributedBy(pot, viewer) : pot.balance),
    0,
  )
}

/** The pots the person is in: created by them or accepted as a member (§23.4). */
function potsOf(viewer: string): StoredPot[] {
  return pots.filter(
    (pot) =>
      pot.creatorId === viewer ||
      pot.members.some((member) => member.userId === viewer && member.status === 'member'),
  )
}

/** The invitations still to answer, newest first (§23.4). */
function invitationsOf(viewer: string): PotInvitationJson[] {
  return pots
    .flatMap((pot) => {
      const row = pot.members.find((member) => member.userId === viewer && member.status === 'pending')
      if (row === undefined) return []
      return [
        {
          potId: pot.id,
          name: pot.name,
          target: pot.target,
          color: pot.color,
          from: mockUser(pot.creatorId),
          date: row.invitedAt,
        },
      ]
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
}

/**
 * The pot as the person using the session sees it (§23.1): a normal pot keeps the
 * four default values, a shared one carries their contribution and the rows in the
 * contract's order (§23.2).
 */
function potAsSeenBy(pot: StoredPot, viewer: string): PotJson {
  return {
    id: pot.id,
    name: pot.name,
    balance: pot.balance,
    target: pot.target,
    color: pot.color,
    shared: pot.shared,
    isCreator: pot.creatorId === viewer,
    myContribution: pot.shared ? contributedBy(pot, viewer) : null,
    members: pot.shared ? membersOf(pot, viewer) : null,
  }
}

/**
 * The rows of «Aportacions» (§23.2): the creator, then the members in the order they
 * accepted, then the invited ones in the order they were invited. A pending row has
 * contributed nothing, whatever the history says.
 */
function membersOf(pot: StoredPot, viewer: string): PotMemberJson[] {
  const creator = pot.members.filter((member) => member.userId === pot.creatorId)
  const accepted = pot.members
    .filter((member) => member.status === 'member' && member.userId !== pot.creatorId)
    .sort((a, b) => a.seq - b.seq)
  const pending = pot.members.filter((member) => member.status === 'pending')
  return [...creator, ...accepted, ...pending].map((member) => ({
    user: mockUser(member.userId),
    status: member.status,
    contributed: member.status === 'pending' ? 0 : contributedBy(pot, member.userId),
    isCreator: member.userId === pot.creatorId,
    isMe: member.userId === viewer,
  }))
}

/**
 * What one member has put into the pot (§23.12): the signed sum of their own entries,
 * never negative. Computed from the history, so a withdrawal or a leave cannot leave
 * a stale number behind.
 */
function contributedBy(pot: StoredPot, userId: string): number {
  const total = history
    .filter((entry) => entry.potId === pot.id && entry.userId === userId)
    .reduce((sum, { json }) => sum + (json.type === 'expense' ? -json.amount : json.amount), 0)
  return Math.max(0, total)
}

/** The pot of the session's person, or POT_NOT_FOUND: another user's pot is the same as none (§9.4). */
function findPot(potId: string): StoredPot {
  const pot = pots.find((candidate) => candidate.id === potId)
  if (pot === undefined) throw mockError('POT_NOT_FOUND', "No s'ha trobat la guardiola.")
  return pot
}

/**
 * POST /api/pots — same validations, order and errors as docs/api.md §9.3 (P26) and
 * §23.3: body format → INVALID_POT_NAME → INVALID_TARGET → TOO_MANY_MEMBERS →
 * INVALID_INVITEES. An error creates nothing and uses no id.
 */
export function mockCreatePot(body: {
  name?: unknown
  target?: unknown
  color?: unknown
  shared?: unknown
  inviteeIds?: unknown
}): PotCreatedJson {
  const { name, target = null, color = null, shared = null, inviteeIds = [] } = body
  const viewer = mockViewerId()

  if (
    typeof name !== 'string' ||
    !isTargetFormat(target) ||
    !isColorFormat(color) ||
    !isSharedFormat(shared) ||
    !isInviteeIdsFormat(inviteeIds)
  ) {
    throw mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
  }
  // §23.3: absent or null reads as a normal pot, so everything below asks `isShared`.
  const isShared = shared === true
  // Invitations only make sense with a shared pot (§23.3): ids with `shared` false are a bad body.
  if (!isShared && inviteeIds.length > 0) {
    throw mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
  }
  if (name.trim() === '') {
    throw mockError('INVALID_POT_NAME', 'El nom de la guardiola no pot estar buit.')
  }
  if (target !== null && target <= 0) {
    throw mockError('INVALID_TARGET', "L'objectiu ha de ser més gran que 0.")
  }
  if (isShared && inviteeIds.length > MAX_POT_MEMBERS - 1) {
    throw mockError('TOO_MANY_MEMBERS', 'Una guardiola compartida pot tenir com a màxim 5 membres.')
  }
  if (isShared && !areValidInvitees(inviteeIds, viewer)) {
    throw mockError('INVALID_INVITEES', 'Revisa els convidats.')
  }

  const now = new Date()
  const pot: StoredPot = {
    id: potId(nextNumber++),
    name: name.trim(),
    balance: 0,
    target,
    color: color ?? DEFAULT_POT_COLOR,
    shared: isShared,
    creatorId: viewer,
    members: isShared ? invitedMembers(viewer, inviteeIds, now) : [],
  }
  const hadPots = pots.length > 0
  pots.push(pot)
  // Since T23.2 the backend answers `{ pot, xp }` (docs/api.md §20.8).
  return { pot: withProgress(potAsSeenBy(pot, viewer)), xp: xpForCreatedPot(hadPots, now) }
}

/** The creator as a member from the start, then each invitee pending, in the order chosen. */
function invitedMembers(creatorId: string, inviteeIds: string[], at: Date): StoredMember[] {
  const invitedAt = toContractDate(at)
  return [
    { userId: creatorId, status: 'member', seq: 0, invitedAt },
    ...inviteeIds.map((userId) => ({ userId, status: 'pending' as const, seq: 0, invitedAt })),
  ]
}

/**
 * The invitee list of §23.3: at least one person, no repeats, not the creator and
 * every id a user the API knows.
 */
function areValidInvitees(inviteeIds: string[], viewer: string): boolean {
  if (inviteeIds.length === 0) return false
  if (new Set(inviteeIds).size !== inviteeIds.length) return false
  if (inviteeIds.includes(viewer)) return false
  return inviteeIds.every(isKnownUser)
}

/** `mockUser` answers RECIPIENT_NOT_FOUND for an id that is not a user (§13.3). */
function isKnownUser(userId: string): boolean {
  try {
    mockUser(userId)
    return true
  } catch {
    return false
  }
}

/** A strict JSON integer, or nothing: `"300"` and `300.5` are format errors (P5). */
function isTargetFormat(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value))
}

function isColorFormat(value: unknown): value is PotColor | null {
  return value === null || (typeof value === 'string' && isPotColor(value))
}

/** `shared` is a boolean, absent, or null (§23.3: «Si no s'envia, o val null, és false»). */
function isSharedFormat(value: unknown): value is boolean | null {
  return value === null || typeof value === 'boolean'
}

function isInviteeIdsFormat(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'string')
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
 * happen once everything is valid. In a shared pot the entry belongs to whoever
 * contributes (§23.6), so their `contributed` and `myContribution` follow from it.
 */
export function mockContribute(potId: string, body: { amount?: unknown }): ContributionJson {
  const { amount } = body
  if (typeof amount !== 'number' || !Number.isInteger(amount)) {
    throw mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
  }
  const pot = findPot(potId)
  const viewer = mockViewerId()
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
  history.push(toStoredEntry(nextEntryNumber++, pot.id, now, 'Aportació', amount, 'income', viewer))
  const xp = xpForContribution(pot, balanceBefore, pot.balance, now)
  // US-20 (issue #150): the contribution answer carries the pot's fresh progress.
  return { balance, pot: withProgress(potAsSeenBy(pot, viewer)), movement, xp }
}

/**
 * POST /api/pots/{potId}/withdrawals — the inverse of a contribution, with the order of
 * docs/api.md §11.2: body format → POT_NOT_FOUND → INVALID_AMOUNT → then the limit.
 * That last step changes in a shared pot (§23.6, P182): nobody can take out more than
 * their own contribution, so `INSUFFICIENT_POT_BALANCE` cannot happen there.
 * All or nothing, as in §9.4. The account gets «Retirada de <nom>» as income and the pot
 * history «Retirada» as expense.
 */
export function mockWithdraw(potId: string, body: { amount?: unknown }): WithdrawalJson {
  const { amount } = body
  if (typeof amount !== 'number' || !Number.isInteger(amount)) {
    throw mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
  }
  const pot = findPot(potId)
  const viewer = mockViewerId()
  if (amount <= 0) {
    throw mockError('INVALID_AMOUNT', "L'import ha de ser més gran que 0.")
  }
  if (pot.shared) {
    const contributed = contributedBy(pot, viewer)
    // Taking out exactly the whole contribution is allowed and leaves it at 0 (§23.6).
    if (amount > contributed) {
      throw mockError('WITHDRAWAL_OVER_CONTRIBUTION', 'Només pots retirar el que has aportat.', { contributed })
    }
  } else if (amount > pot.balance) {
    throw mockError('INSUFFICIENT_POT_BALANCE', 'La guardiola no té prou saldo per aquesta retirada.')
  }

  const now = new Date()
  const { balance, movement } = recordAccountMovement(`Retirada de ${pot.name}`, 'income', 'savings', amount, now)
  pot.balance -= amount
  history.push(toStoredEntry(nextEntryNumber++, pot.id, now, 'Retirada', amount, 'expense', viewer))
  const xp = xpForWithdrawal(pot, now)
  return { balance, pot: withProgress(potAsSeenBy(pot, viewer)), movement, xp }
}

/**
 * GET /api/pots/{potId}/auto-contribution — the pot's automatic contribution, or null when
 * none is scheduled (docs/api.md §19.1). A pot of another user answers like a missing one,
 * and the caller gets a copy so it cannot change the stored state.
 */
export function mockGetAutoContribution(potId: string): AutoContributionEnvelopeJson {
  // A shared pot never has one (P187).
  if (findPot(potId).shared) return { autoContribution: null }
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
  const { amount, frequency, day } = validateScheduleRequest(body, potId, { refuseShared: true })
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
  { refuseShared = false } = {},
): ScheduleAutoContributionRequest {
  if (!isScheduleFormat(body)) {
    throw mockError('VALIDATION_ERROR', 'Les dades de la petició no són vàlides.')
  }
  // Only scheduling is refused (US-32, P187): a shared pot never has a plan to edit.
  if (findPot(potId).shared && refuseShared) {
    throw mockError('AUTO_CONTRIBUTION_NOT_ALLOWED', 'Una guardiola compartida no pot tenir aportació automàtica.')
  }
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

/**
 * POST /api/pots/{potId}/accept (§23.5): the invited person becomes a member, last in
 * the acceptance order. Without a pending invitation the answer is INVITATION_NOT_FOUND,
 * the same as for a pot that does not exist.
 */
export function mockAcceptInvitation(potId: string): { pot: PotJson } {
  const viewer = mockViewerId()
  const pot = potOfInvitation(potId)
  const row = pendingRowOf(pot, viewer)
  row.status = 'member'
  row.seq = nextMemberSeq(pot)
  return { pot: withProgress(potAsSeenBy(pot, viewer)) }
}

/**
 * POST /api/pots/{potId}/reject (§23.5): the invitation and the row go away, so the pot
 * disappears from the invited person's list. It cannot be undone: there is no way to
 * invite them again.
 */
export function mockRejectInvitation(potId: string): { status: 'ok' } {
  const viewer = mockViewerId()
  const pot = potOfInvitation(potId)
  const row = pendingRowOf(pot, viewer)
  pot.members = pot.members.filter((member) => member !== row)
  return { status: 'ok' }
}

/**
 * POST /api/pots/{potId}/leave (§23.7): what the person contributed goes back to the
 * main account. The order is the contract's: not a member (a pending invitee included)
 * → POT_NOT_FOUND, then the creator → CREATOR_CANNOT_LEAVE. With nothing contributed
 * there is no movement to answer with.
 */
export function mockLeavePot(potId: string): PotLeaveJson {
  const viewer = mockViewerId()
  const pot = pots.find((candidate) => candidate.id === potId)
  const isMember =
    pot !== undefined &&
    (pot.creatorId === viewer ||
      pot.members.some((member) => member.userId === viewer && member.status === 'member'))
  if (pot === undefined || !isMember) {
    throw mockError('POT_NOT_FOUND', "No s'ha trobat la guardiola.")
  }
  if (pot.creatorId === viewer) {
    throw mockError('CREATOR_CANNOT_LEAVE', 'Qui ha creat la guardiola no la pot abandonar.')
  }

  const amount = contributedBy(pot, viewer)
  let movement: PotLeaveJson['movement'] = null
  if (amount > 0) {
    const now = new Date()
    const result = recordAccountMovement(`Retirada de ${pot.name}`, 'income', 'savings', amount, now)
    movement = result.movement
    pot.balance -= amount
    history.push(toStoredEntry(nextEntryNumber++, pot.id, now, 'Retirada', amount, 'expense', viewer))
  }
  pot.members = pot.members.filter((member) => member.userId !== viewer)
  // Leaving counts as a withdrawal for XP; with nothing to give back, none is lost (P186).
  const xp = amount > 0 ? xpForWithdrawal(pot, new Date()) : xpUnchanged()
  return { balance: mockBalance(), movement, xp }
}

/**
 * The pot of an invitation id. A pot that does not exist answers INVITATION_NOT_FOUND
 * here and not POT_NOT_FOUND: accept and reject give the same body for both (§23.5).
 */
function potOfInvitation(potId: string): StoredPot {
  const pot = pots.find((candidate) => candidate.id === potId)
  if (pot === undefined) throw mockError('INVITATION_NOT_FOUND', 'Aquesta invitació ja no existeix.')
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

/** The row of a pending invitation in that pot, or INVITATION_NOT_FOUND (§23.5). */
function pendingRowOf(pot: StoredPot, viewer: string): StoredMember {
  const row = pot.members.find((member) => member.userId === viewer && member.status === 'pending')
  if (row === undefined) throw mockError('INVITATION_NOT_FOUND', 'Aquesta invitació ja no existeix.')
  return row
}

/** The last place in the acceptance order of a shared pot (§23.2). */
function nextMemberSeq(pot: StoredPot): number {
  return pot.members.reduce((max, member) => Math.max(max, member.seq), 0) + 1
}

/** `type` is seen from the pot: money in is income, a withdrawal is expense (§9.5, §11.3). */
function toStoredEntry(
  number: number,
  potId: string,
  at: Date,
  concept: string,
  amount: number,
  type: PotMovementJson['type'] = 'income',
  /** Who made the entry (§23.12); null only on the «Saldo inicial» of the seed. */
  userId: string | null = null,
): StoredPotMovement {
  const date = toContractDate(at)
  return {
    potId,
    json: { id: `pmov-${String(number).padStart(2, '0')}`, amount, concept, date, type },
    at: Date.parse(date),
    seq: number,
    userId,
  }
}

/** Same opaque id format as the backend (P21). */
function potId(number: number): string {
  return `pot-${String(number).padStart(2, '0')}`
}
