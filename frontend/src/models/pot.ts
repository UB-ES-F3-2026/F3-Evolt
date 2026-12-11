/**
 * Pot (guardiola) type and mapper: API JSON (docs/api.md §9.1) → app object.
 *
 * Contract invariants worth remembering:
 * - `balance` and `target` are integer cents; `target` is null when the pot has none.
 * - `color` is a closed list; an unknown value falls back to the default one.
 */

import type { ApiErrorCode } from './apiError'
import { formatDay } from './date'
import { AMOUNT_FORMAT_MESSAGE, messageForCode } from './errorMessages'
import { eurosToCents, formatCents } from './money'
import { fromApiMovement, type Movement, type MovementJson, type MovementType } from './movement'
import { fromApiXpChanges, type XpChanges, type XpChangesJson } from './xp'

export const POT_COLORS = ['purple', 'blue', 'teal', 'orange', 'pink', 'yellow'] as const

export type PotColor = (typeof POT_COLORS)[number]

/** State of a pot's goal, as the backend names it in `goalStatus` (docs/api.md §11.1). */
export type GoalStatus = 'in_progress' | 'achieved'

/** The values `goalStatus` can take in the contract (docs/api.md §11.1). */
const GOAL_STATUSES: readonly GoalStatus[] = ['in_progress', 'achieved']

/** The colour of a pot created without choosing one (docs/api.md §9.3). */
export const DEFAULT_POT_COLOR: PotColor = 'purple'

/** How each colour is named to the person (screen readers and the colour picker). */
export const POT_COLOR_LABELS: Record<PotColor, string> = {
  purple: 'Lila',
  blue: 'Blau',
  teal: 'Turquesa',
  orange: 'Taronja',
  pink: 'Rosa',
  yellow: 'Groc',
}

export interface Pot {
  id: string
  name: string
  balance: number
  target: number | null
  color: PotColor
  /**
   * Goal progress as the backend sends it since US-20 (docs/api.md §11.1, issue #150);
   * absent on answers from before, so both fields are optional. The frontend paints
   * them, it never derives them: `percentage` and `goalStatus` come from the API.
   */
  percentage?: number | null
  goalStatus?: GoalStatus | null
}

/** A pot as the API sends it, before `color` is checked. */
export interface PotJson {
  id: string
  name: string
  balance: number
  target: number | null
  color: string
  /** Same goal progress fields of the contract (§11.1, issue #150); optional until the backend sends them. */
  percentage?: number | null
  goalStatus?: GoalStatus | null
}

/** GET /api/pots (docs/api.md §9.2). */
export interface PotsJson {
  items: PotJson[]
}

/** POST /api/pots answer since T23.2 (docs/api.md §20.8, P136): `{ pot, xp }` instead of the pot alone. */
export interface PotCreatedJson {
  pot: PotJson
  xp: XpChangesJson
}

export interface PotCreated {
  pot: Pot
  xp: XpChanges
}

/** POST /api/pots body (docs/api.md §9.3). `target` in cents, null for a pot without one. */
export interface CreatePotRequest {
  name: string
  target: number | null
  color: PotColor
}

/**
 * One entry of a pot's history (docs/api.md §9.5). `type` is seen from the pot:
 * a contribution brings money in, so it is `income` here and `expense` in the main account.
 */
export interface PotMovement {
  id: string
  amount: number
  concept: string
  date: string
  type: MovementType
}

export interface PotMovementJson {
  id: string
  amount: number
  concept: string
  date: string
  type: string
}

/** GET /api/pots/{potId}/movements (docs/api.md §9.5). */
export interface PotMovementsJson {
  items: PotMovementJson[]
}

/** POST /api/pots/{potId}/contributions answer (docs/api.md §9.4, §20.3): both new balances, the new movement and the XP changes. */
export interface ContributionJson {
  balance: number
  pot: PotJson
  movement: MovementJson
  xp: XpChangesJson
}

export interface Contribution {
  balance: number
  pot: Pot
  movement: Movement
  xp: XpChanges
}

/** POST /api/pots/{potId}/withdrawals answer (docs/api.md §11.2): the same shape as a contribution. */
export type WithdrawalJson = ContributionJson
export type Withdrawal = Contribution

/** How often a pot is topped up automatically: «Cada setmana» / «Cada mes» (docs/api.md §19.1). */
export type AutoContributionFrequency = 'weekly' | 'monthly'

/**
 * The one place that words a cadence: the card reads it mid-sentence («25,00 € cada mes»),
 * the edit form as a chip label («Cada mes»), so both import it instead of writing it again.
 */
export function autoContributionFrequencyLabel(frequency: AutoContributionFrequency): 'Cada setmana' | 'Cada mes' {
  return frequency === 'weekly' ? 'Cada setmana' : 'Cada mes'
}

/** Whether the schedule is running or stopped (docs/api.md §19.1). */
export type AutoContributionStatus = 'active' | 'paused'

/** Why the schedule is paused; null while it is active (docs/api.md §19.1). */
export type AutoContributionPauseReason = 'user' | 'goal_achieved'

/**
 * A pot's automatic contribution (docs/api.md §19.1): one per pot at most, found by
 * `potId` because it has no id of its own. `amount` is integer cents and `day` is the
 * ISO weekday (weekly) or the day of month (monthly). The frontend paints what the
 * backend answers: it never computes `status` or `nextDate`.
 */
export interface AutoContribution {
  potId: string
  amount: number
  frequency: AutoContributionFrequency
  day: number
  status: AutoContributionStatus
  /** Why it is paused; null when active. */
  pausedReason: AutoContributionPauseReason | null
  /** ISO with the Madrid offset, 00:00 of the scheduled day; null when paused. */
  nextDate: string | null
}

/** An auto contribution as the API sends it, before the closed-list fields are checked. */
export interface AutoContributionJson {
  potId: string
  amount: number
  frequency: string
  day: number
  status: string
  pausedReason: string | null
  nextDate: string | null
}

/** GET /api/pots/{potId}/auto-contribution (docs/api.md §19.1): `null` when none is scheduled. */
export interface AutoContributionEnvelopeJson {
  autoContribution: AutoContributionJson | null
}

/** POST /api/pots/{potId}/auto-contribution body (docs/api.md §19.1). `amount` in cents. */
export interface ScheduleAutoContributionRequest {
  amount: number
  frequency: AutoContributionFrequency
  day: number
}

export function isPotColor(value: string): value is PotColor {
  return (POT_COLORS as readonly string[]).includes(value)
}

/** Guards a `goalStatus` that arrives as raw JSON: an unknown value is not a status. */
function isGoalStatus(value: unknown): value is GoalStatus {
  return typeof value === 'string' && (GOAL_STATUSES as readonly string[]).includes(value)
}

export function fromApiPot(json: PotJson): Pot {
  return {
    id: json.id,
    name: json.name,
    balance: json.balance,
    target: json.target ?? null,
    color: isPotColor(json.color) ? json.color : DEFAULT_POT_COLOR,
    // Pass-through: `undefined` keeps the field absent, as with answers from before US-20.
    // No check: the contract guarantees `percentage` is an integer, and `goalStatus`
    // below is the only field the API could send with an unknown value.
    percentage: json.percentage,
    // A bad value from the server is not a status: null (absent) is not the same as unknown.
    goalStatus: json.goalStatus === undefined ? undefined : (isGoalStatus(json.goalStatus) ? json.goalStatus : null),
  }
}

export function fromApiPots(jsonList: PotJson[] | null | undefined): Pot[] {
  return (jsonList ?? []).map(fromApiPot)
}

export function fromApiPotMovements(jsonList: PotMovementJson[] | null | undefined): PotMovement[] {
  return (jsonList ?? []).map((json) => ({
    id: json.id,
    amount: json.amount,
    concept: json.concept,
    date: json.date,
    type: json.type === 'expense' ? 'expense' : 'income',
  }))
}

export function fromApiContribution(json: ContributionJson): Contribution {
  return {
    balance: json.balance,
    pot: fromApiPot(json.pot),
    movement: fromApiMovement(json.movement),
    xp: fromApiXpChanges(json.xp),
  }
}

export function fromApiPotCreated(json: PotCreatedJson): PotCreated {
  return { pot: fromApiPot(json.pot), xp: fromApiXpChanges(json.xp) }
}

export const fromApiWithdrawal: (json: WithdrawalJson) => Withdrawal = fromApiContribution

/** The values `pausedReason` can take in the contract (docs/api.md §19.1). */
const PAUSE_REASONS: readonly AutoContributionPauseReason[] = ['user', 'goal_achieved']

/** Guards a `pausedReason` that arrives as raw JSON: an unknown value is not a reason. */
function isPauseReason(value: unknown): value is AutoContributionPauseReason {
  return typeof value === 'string' && (PAUSE_REASONS as readonly string[]).includes(value)
}

/**
 * Maps the contract's auto contribution (docs/api.md §19.1). The frontend paints what
 * the backend answers, so an unknown value from the server is not a status: `frequency`
 * falls back to monthly, `status` to active and `pausedReason` to null.
 */
export function fromApiAutoContribution(json: AutoContributionJson): AutoContribution {
  return {
    potId: json.potId,
    amount: json.amount,
    frequency: json.frequency === 'weekly' ? 'weekly' : 'monthly',
    day: json.day,
    status: json.status === 'paused' ? 'paused' : 'active',
    pausedReason: isPauseReason(json.pausedReason) ? json.pausedReason : null,
    nextDate: json.nextDate ?? null,
  }
}

/**
 * Why an amount typed in euros cannot move between the account and a pot, or null if it can.
 * The backend owns these rules (docs/api.md §9.4 and §11.2); the screens repeat them only to
 * answer before sending. `limit` is the most that can move (the main balance to contribute,
 * the pot balance to withdraw), null while it is unknown; going over it reads as `overLimit`.
 * An empty field is not an error yet: the button just stays disabled.
 */
export function potAmountError(typed: string, limit: number | null, overLimit: ApiErrorCode): string | null {
  const text = typed.trim()
  if (text === '') return null
  // eurosToCents only reads digits, so a minus sign would read as a format error: US-18 asks for this text.
  if (text.startsWith('-')) return messageForCode('INVALID_AMOUNT')
  const cents = eurosToCents(text)
  if (cents === null) return AMOUNT_FORMAT_MESSAGE
  if (cents <= 0) return messageForCode('INVALID_AMOUNT')
  if (limit !== null && cents > limit) return messageForCode(overLimit)
  return null
}

/** A history entry drawn with the same row as the account movements, with the pot icon. */
export function potMovementAsMovement(entry: PotMovement): Movement {
  // Pot contributions have no category (US-33): only expenses of the main account do.
  return { ...entry, icon: 'savings', category: null }
}

/** The ISO weekday (docs/api.md §19.1): Monday = 1, Sunday = 7. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

/** The weekly `day` values named to the person, ISO Monday = 1 (docs/api.md §19.1). */
export const WEEKDAY_LABELS: Record<Weekday, string> = {
  1: 'dilluns',
  2: 'dimarts',
  3: 'dimecres',
  4: 'dijous',
  5: 'divendres',
  6: 'dissabte',
  7: 'diumenge',
}

/** Reads the label of any `day` the server may send; a value outside the weekdays gives undefined. */
function weekdayLabel(day: number): string | undefined {
  return day >= 1 && day <= 7 ? WEEKDAY_LABELS[day as Weekday] : undefined
}

/**
 * The line under the auto contribution card (docs/api.md §19.1). An active plan paints
 * «Els dimecres · propera: 3 de des.» (weekly) or «El dia 1 · propera: 1 de des.» (monthly).
 * The backend owns `nextDate`, so a plan paused by the person (US-41) shows only the day
 * line, and a pause by the goal shows «Objectiu assolit». A weekly plan names its weekday
 * in plural (P-Q1); a monthly day is a number, and so is a day outside the weekdays.
 */
export function autoContributionSubtitle(ac: AutoContribution): string {
  // A weekly plan reads «Els dimecres»; an unknown server value is not a weekday, so a
  // number outside 1–7 keeps «El dia 8» instead of «Els undefined».
  const weekday = ac.frequency === 'weekly' ? weekdayLabel(ac.day) : undefined
  const base = weekday === undefined ? `El dia ${ac.day}` : `Els ${weekday}`
  if (ac.status !== 'active') {
    if (ac.pausedReason === 'goal_achieved') return 'Objectiu assolit'
    if (ac.pausedReason === 'user') return base
    // A paused plan without a reason is a malformed server answer: no line.
    return ''
  }
  return ac.nextDate !== null ? `${base} · propera: ${formatDay(ac.nextDate)}` : base
}

/**
 * The empty card of the pot screen: the pot has no plan scheduled yet (US-21, criterion 1).
 * The card paints it and the screen reads it out after a delete (US-41), so both import it.
 */
export const AUTO_CONTRIBUTION_NONE_TEXT = "Encara no n'has programat cap."

/** Card badge for the schedule state (docs/api.md §19.1): both pause reasons read «Pausada». */
export function autoContributionBadge(
  ac: AutoContribution | null,
): { label: 'Activa'; state: 'active' } | { label: 'Pausada'; state: 'paused' } | null {
  if (ac === null) return null
  return ac.status === 'active' ? { label: 'Activa', state: 'active' } : { label: 'Pausada', state: 'paused' }
}

/** Confirmation copy for deleting the plan (US-41 AC-5): the contributions already made stay. */
export function autoContributionDeleteMessage(ac: AutoContribution, potName: string): string {
  return `Ja no es faran més aportacions de ${formatCents(ac.amount)} a ${potName}. Les que ja s'han fet es queden.`
}
