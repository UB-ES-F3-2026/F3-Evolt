/**
 * XP changes, levels and history: API JSON (docs/api.md §20) → app object.
 *
 * Contract invariants worth remembering:
 * - `amount` is always a positive integer; `type` gives the direction, never the sign.
 * - `changes` come in the order they happened: the contribution before its «objectiu assolit».
 * - The level, the missing XP and the percentage come from the server (§20.2): the
 *   frontend paints them and never computes them.
 * - The answer is read defensively: an absent or non-array field never throws, no
 *   number reaches the screens as `NaN`, and an element inside a list that cannot be
 *   read (a `null`, an unknown type) is dropped instead of thrown.
 */

export type XpEntryType = 'gain' | 'loss'

/** Closed list of reasons (docs/api.md §20.1). */
export type XpReason = 'first_pot' | 'contribution' | 'goal_achieved' | 'withdrawal' | 'budget_month'

export interface XpEntry {
  id: string
  amount: number
  type: XpEntryType
  reason: XpReason
  /** The reason as the history shows it, saved when the change happened. */
  concept: string
  date: string
}

export type XpEntryJson = XpEntry

/** The two directions the wire can send (docs/api.md §20.1), as runtime values. */
const XP_ENTRY_TYPES: XpEntryType[] = ['gain', 'loss']
/** The closed list of reasons (docs/api.md §20.1), as runtime values. */
const XP_REASONS: XpReason[] = ['first_pot', 'contribution', 'goal_achieved', 'withdrawal', 'budget_month']

/** Total XP, level and progress towards the next level (docs/api.md §20.2). */
export interface XpStatus {
  total: number
  level: number
  nextLevel: number | null
  nextLevelXp: number | null
  remainingXp: number | null
  /** Part of the bar filled, 0–100; 100 at the maximum level. */
  percentage: number
}

export type XpStatusJson = XpStatus

/** `GET /api/xp/history` answer (docs/api.md §20.7): every change, newest first. */
export interface XpHistoryJson {
  items: XpEntryJson[]
}

export interface XpChanges {
  changes: XpEntry[]
  total: number
  level: number
  /** True when this answer took the user to a higher level (docs/api.md §20.3). */
  levelUp: boolean
}

/** The `xp` key of the actions' answers (docs/api.md §20.3). */
export interface XpChangesJson {
  changes: XpEntryJson[]
  total: number
  level: number
  levelUp: boolean
}

/** The number inside a JSON value, or null when there is none: `NaN`/Infinity are none. */
function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  // A numeric string («10») is still a number; a blank string is not one.
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/** Integer the screens can paint: truncated, or `fallback` when the answer has no usable number. */
function toFiniteInt(value: unknown, fallback: number): number {
  const numeric = toFiniteNumber(value)
  return numeric === null ? fallback : Math.trunc(numeric)
}

/**
 * The nullable numbers of the level (docs/api.md §20.2): they are `null` at the maximum
 * level, so an absent or broken one stays `null` — never `0`.
 */
function toFiniteIntOrNull(value: unknown): number | null {
  const numeric = toFiniteNumber(value)
  return numeric === null ? null : Math.trunc(numeric)
}

/** The bar is 0–100 whatever the answer says, so a bad percentage cannot paint outside the track. */
function clampPercentage(value: unknown): number {
  return Math.min(100, Math.max(0, toFiniteInt(value, 0)))
}

/**
 * One change of the history, or `null` when the wire sent something unusable: a
 * `null` element, no id, an unknown direction or reason, no date… The screens drop
 * those entries rather than paint `undefined` or throw (failure closed).
 */
export function fromApiXpEntry(json: Partial<XpEntryJson> | null | undefined): XpEntry | null {
  if (typeof json !== 'object' || json === null) return null
  if (typeof json.id !== 'string' || json.id === '') return null
  if (typeof json.concept !== 'string' || typeof json.date !== 'string') return null
  if (json.type === undefined || !XP_ENTRY_TYPES.includes(json.type)) return null
  if (json.reason === undefined || !XP_REASONS.includes(json.reason)) return null
  return {
    id: json.id,
    // A broken amount would paint «NaN XP» in the history and in the notice.
    amount: toFiniteInt(json.amount, 0),
    type: json.type,
    reason: json.reason,
    concept: json.concept,
    date: json.date,
  }
}

/** The entries a list can actually show, in the order the wire sent them. */
function usableEntries(items: XpEntryJson[]): XpEntry[] {
  return items.map(fromApiXpEntry).filter((entry): entry is XpEntry => entry !== null)
}

// The wire can lie (older backend, half-written answer), so each parser accepts
// a partial answer and answers with a usable default instead of throwing.
export function fromApiXpHistory(json: Partial<XpHistoryJson> | null | undefined): XpEntry[] {
  const source: Partial<XpHistoryJson> = json ?? {}
  return Array.isArray(source.items) ? usableEntries(source.items) : []
}

export function fromApiXpStatus(json: Partial<XpStatusJson> | null | undefined): XpStatus {
  const source: Partial<XpStatusJson> = json ?? {}
  return {
    total: toFiniteInt(source.total, 0),
    level: toFiniteInt(source.level, 0),
    nextLevel: toFiniteIntOrNull(source.nextLevel),
    nextLevelXp: toFiniteIntOrNull(source.nextLevelXp),
    remainingXp: toFiniteIntOrNull(source.remainingXp),
    percentage: clampPercentage(source.percentage),
  }
}

export function fromApiXpChanges(json: Partial<XpChangesJson> | null | undefined): XpChanges {
  const source: Partial<XpChangesJson> = json ?? {}
  return {
    changes: Array.isArray(source.changes) ? usableEntries(source.changes) : [],
    total: toFiniteInt(source.total, 0),
    level: toFiniteInt(source.level, 0),
    // An answer without `levelUp` (older backend) means no level up.
    levelUp: source.levelUp === true,
  }
}

/** The sign of an XP amount: «+», or «−» (U+2212, never a hyphen) for a loss. Shared by the notices and XpAmount. */
export function xpSign(type: XpEntryType): '+' | '−' {
  return type === 'loss' ? '−' : '+'
}

/** «+10 XP · Aportació a Vacances», or «−10 XP · …» for a loss (U+2212, not a hyphen). */
export function xpNoticeText(entry: XpEntry): string {
  // The goal notice never names the pot (US-23, mockup `US-23-objectiu-assolit`).
  const reason = entry.reason === 'goal_achieved' ? 'Objectiu assolit' : entry.concept
  return `${xpSign(entry.type)}${entry.amount} XP · ${reason}`
}
