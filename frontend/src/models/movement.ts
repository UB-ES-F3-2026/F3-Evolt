/**
 * Movement type and mapper: API JSON (docs/api.md §3) → app object.
 *
 * Contract invariants worth remembering:
 * - `amount` is always a positive integer in cents; direction comes from `type`.
 * - `icon` is a closed list; unknown values fall back to `other`.
 * - `status` is a closed list; an unknown value reads as `pending`, never as done.
 * - `category` is a closed list (§18.1) or `null` for incomes, pot contributions
 *   and exchanges; an unknown value reads as `null`, never as a guess.
 */

import { isCurrencyCode, rateMinorFromBps } from './currency'
import { toCategory, type MovementCategory, type MovementCategoryFilter } from './movementCategory'
import { formatMinor } from './money'

// `savings` is the main-account movement of a contribution to a pot (docs/api.md §9.4).
const ICONS = ['topup', 'salary', 'transfer', 'shopping', 'food', 'transport', 'savings', 'other'] as const
const TYPES = ['income', 'expense'] as const
const STATUSES = ['completed', 'pending'] as const

export type MovementIcon = (typeof ICONS)[number]
export type MovementType = (typeof TYPES)[number]
export type MovementStatus = (typeof STATUSES)[number]

export const MOVEMENT_STATUS_LABELS: Record<MovementStatus, string> = {
  completed: 'Completat',
  pending: 'Pendent',
}

export interface Movement {
  id: string
  amount: number
  concept: string
  date: string
  type: MovementType
  icon: MovementIcon
  category: MovementCategory | null
  /** Commission charged by an exchange, in cents of euro (§21.4); null when the movement has none. */
  commission: number | null
  /**
   * The conversion behind a euro movement that came from another currency (§21.4):
   * the grey «150,00 $ · 1 € = 1,10 $» line (US-42 criteri 5); null when the
   * movement has no currency behind it.
   */
  fx: MovementFx | null
}

/** The conversion behind a euro movement that came from another currency (§21.4, P154). */
export interface MovementFx {
  currency: string
  amount: number
  rateBps: number
}

/** What the «Detall del moviment» screen adds to a row of the list (US-11, docs/api.md §10.1). */
export interface MovementDetail extends Movement {
  /** Who pays or gets paid; null when the concept already says it. */
  counterparty: string | null
  status: MovementStatus
  /** Opaque: shown as it comes, never interpreted. */
  reference: string
}

/** A movement as the API sends it, before `type`, `icon`, `category` and `status` are checked. */
export interface MovementJson {
  id: string
  amount: number
  concept: string
  date: string
  type: string
  icon: string
  category: string | null
  /** Absent on older answers: reads as null. */
  commission?: number | null
  /** Absent on older answers: reads as null. */
  fx?: MovementFx | null
  counterparty: string | null
  status: string
  reference: string
}

/** GET /api/movements page (docs/api.md §4.2). */
export interface MovementsPageJson {
  items: MovementJson[]
  nextOffset: number | null
}

export interface MovementsPage {
  items: Movement[]
  nextOffset: number | null
}

/** «Tots» in the filters: no `type` sent, so every movement comes back. */
export type MovementTypeFilter = MovementType | 'all'

export const MOVEMENT_TYPE_FILTER_LABELS: Record<MovementTypeFilter, string> = {
  all: 'Tots',
  income: 'Ingressos',
  expense: 'Despeses',
}

/**
 * The filters of «Moviments» (US-10). An empty string means «not chosen», which is
 * what an empty date picker or search box gives. Days are `YYYY-MM-DD`.
 */
export interface MovementFilters {
  dateFrom: string
  dateTo: string
  type: MovementTypeFilter
  category: MovementCategoryFilter
  search: string
}

export const NO_FILTERS: Readonly<MovementFilters> = {
  dateFrom: '',
  dateTo: '',
  type: 'all',
  category: 'all',
  search: '',
}

/** Query parameters of GET /api/movements (docs/api.md §10.2). */
export interface MovementsQuery {
  dateFrom?: string
  dateTo?: string
  type?: MovementType
  category?: MovementCategory
  q?: string
}

/** Only the filters in use are sent; a search of only spaces does not filter (§10.2). */
export function toMovementsQuery(filters: MovementFilters): MovementsQuery {
  const query: MovementsQuery = {}
  if (filters.dateFrom) query.dateFrom = filters.dateFrom
  if (filters.dateTo) query.dateTo = filters.dateTo
  if (filters.type !== 'all') query.type = filters.type
  if (filters.category !== 'all') query.category = filters.category
  const text = filters.search.trim()
  if (text) query.q = text
  return query
}

export function hasFilters(filters: MovementFilters): boolean {
  return Object.keys(toMovementsQuery(filters)).length > 0
}

function isOneOf<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value)
}

/**
 * The `fx` of §21.4 as the API sends it, or null: like `commission`, anything
 * that is not a well-formed object — missing, null, malformed — reads as null,
 * never as a guess. `currency` stays the raw string: the label checks the closed
 * list later, where it can decide to drop the line instead of breaking the row.
 *
 * The amount and the rate must be positive integers, as the backend's `Fx`
 * guarantees (`__post_init__` refuses a zero or a negative one): the label divides
 * by `rateBps`, so a zero slipping through would render «1 € = ∞ $».
 */
function toFx(json: MovementJson['fx']): MovementFx | null {
  if (
    json === null ||
    typeof json !== 'object' ||
    typeof json.currency !== 'string' ||
    json.currency === '' ||
    !Number.isInteger(json.amount) ||
    json.amount <= 0 ||
    !Number.isInteger(json.rateBps) ||
    json.rateBps <= 0
  ) {
    return null
  }
  return { currency: json.currency, amount: json.amount, rateBps: json.rateBps }
}

export function fromApiMovement(json: MovementJson): Movement {
  return {
    id: json.id,
    amount: json.amount,
    concept: json.concept,
    date: json.date,
    type: isOneOf(TYPES, json.type) ? json.type : 'expense',
    icon: isOneOf(ICONS, json.icon) ? json.icon : 'other',
    category: toCategory(json.category),
    commission: typeof json.commission === 'number' ? json.commission : null,
    fx: toFx(json.fx),
  }
}

export function fromApiMovementDetail(json: MovementJson): MovementDetail {
  return {
    ...fromApiMovement(json),
    counterparty: json.counterparty,
    status: isOneOf(STATUSES, json.status) ? json.status : 'pending',
    reference: json.reference,
  }
}

export function fromApiMovements(jsonList: MovementJson[] | null | undefined): Movement[] {
  return (jsonList ?? []).map(fromApiMovement)
}

/**
 * The grey line under a euro movement paid in another currency (US-42 criteri 5,
 * §21.4): «150,00 $ · 1 € = 1,10 $». The amount and the rate go through the shared
 * `formatMinor`, so JPY (0 decimals) formats itself; the rate is the rounded §12.1
 * conversion of one euro computed with the movement's OWN `rateBps` — never the live
 * table — so a past movement keeps the rate it was charged at. Null for a code outside
 * §12.1: an unformattable label is worse than none.
 *
 * This lives here, next to `Movement.fx`, and not in `money.ts`: `currency.ts`
 * value-imports from `money.ts`, so a label needing `isCurrencyCode` there would
 * create a runtime cycle.
 */
export function movementFxLabel(fx: MovementFx): string | null {
  if (!isCurrencyCode(fx.currency)) return null
  const amount = formatMinor(fx.amount, fx.currency)
  const rate = `1 € = ${formatMinor(rateMinorFromBps(fx.rateBps), fx.currency)}`
  // NBSP inside each segment: at 375px the line may wrap, and «150,00 $» or
  // «1 € = 1,10 $» must never split in two — the « · » is the only wrap point.
  // `.replace(/ /g, …)` because `replaceAll` is ES2021 and the tsconfig is ES2020.
  return `${amount.replace(/ /g, '\u00a0')} · ${rate.replace(/ /g, '\u00a0')}`
}
