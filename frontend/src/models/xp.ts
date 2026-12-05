/**
 * XP changes, levels and history: API JSON (docs/api.md §20) → app object.
 *
 * Contract invariants worth remembering:
 * - `amount` is always a positive integer; `type` gives the direction, never the sign.
 * - `changes` come in the order they happened: the contribution before its «objectiu assolit».
 * - The level, the missing XP and the percentage come from the server (§20.2): the
 *   frontend paints them and never computes them.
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

export function fromApiXpHistory(json: XpHistoryJson): XpEntry[] {
  return json.items.map(fromApiXpEntry)
}

export function fromApiXpStatus(json: XpStatusJson): XpStatus {
  return {
    total: json.total,
    level: json.level,
    nextLevel: json.nextLevel,
    nextLevelXp: json.nextLevelXp,
    remainingXp: json.remainingXp,
    percentage: json.percentage,
  }
}

export function fromApiXpChanges(json: XpChangesJson): XpChanges {
  return {
    changes: json.changes.map(fromApiXpEntry),
    total: json.total,
    level: json.level,
    levelUp: json.levelUp,
  }
}

/** «+10 XP · Aportació a Vacances», or «−10 XP · …» for a loss (U+2212, not a hyphen). */
export function xpNoticeText(entry: XpEntry): string {
  const sign = entry.type === 'loss' ? '−' : '+'
  // The goal notice never names the pot (US-23, mockup `US-23-objectiu-assolit`).
  const reason = entry.reason === 'goal_achieved' ? 'Objectiu assolit' : entry.concept
  return `${sign}${entry.amount} XP · ${reason}`
}
