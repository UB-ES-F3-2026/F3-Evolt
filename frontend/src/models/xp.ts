/**
 * XP changes and the text of their notice: API JSON (docs/api.md §20.1 and §20.3) → app object.
 *
 * Contract invariants worth remembering:
 * - `amount` is always a positive integer; `type` gives the direction, never the sign.
 * - `changes` come in the order they happened: the contribution before its «objectiu assolit».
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

export interface XpChanges {
  changes: XpEntry[]
  total: number
}

/** The `xp` key of the actions' answers (docs/api.md §20.3). `level` and `levelUp` come with T24.1. */
export interface XpChangesJson {
  changes: XpEntryJson[]
  total: number
}

export function fromApiXpEntry(json: XpEntryJson): XpEntry {
  return {
    id: json.id,
    amount: json.amount,
    type: json.type,
    reason: json.reason,
    concept: json.concept,
    date: json.date,
  }
}

export function fromApiXpChanges(json: XpChangesJson): XpChanges {
  return { changes: json.changes.map(fromApiXpEntry), total: json.total }
}

/** «+10 XP · Aportació a Vacances», or «−10 XP · …» for a loss (U+2212, not a hyphen). */
export function xpNoticeText(entry: XpEntry): string {
  const sign = entry.type === 'loss' ? '−' : '+'
  // The goal notice never names the pot (US-23, mockup `US-23-objectiu-assolit`).
  const reason = entry.reason === 'goal_achieved' ? 'Objectiu assolit' : entry.concept
  return `${sign}${entry.amount} XP · ${reason}`
}
