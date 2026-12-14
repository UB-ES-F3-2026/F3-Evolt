/**
 * In-memory XP of the pot actions, with the rules of docs/api.md §20.4, and the levels,
 * status and history of §20.5 to §20.7: the mock plays the backend. The demo user starts
 * with the seed of §20.13 (120 XP, level 2 and eight entries) and any other account with
 * 0 XP, level 1 and an empty history.
 */

import type { XpChangesJson, XpEntryJson, XpHistoryJson, XpStatusJson } from '@/models/xp'
import { madridDayKey, madridDaysAgoAt, toContractDate } from './madridTime'
import { mockCurrentUser, onMockUserChange } from './mockUser'
import { hasDemoData } from './seed'

const FIRST_POT_XP = 50
const CONTRIBUTION_XP = 10
const GOAL_ACHIEVED_XP = 100
const MAX_CONTRIBUTIONS_WITH_XP_PER_DAY = 3
/** A withdrawal only takes back the XP of a contribution made less than 7 days (168 h) before. */
const WITHDRAWAL_WINDOW_MS = 168 * 60 * 60 * 1000

/** XP minimums of levels 1 to 5 (docs/api.md §20.5): the config file, at the moment. */
const LEVEL_XP = [0, 100, 250, 450, 700]
const MAX_LEVEL = LEVEL_XP.length

/** The seed history of the demo user (§20.13): id number, reason, amount, type, concept, days ago, hh:mm. */
type SeedEntry = readonly [number, XpEntryJson['reason'], number, XpEntryJson['type'], string, number, string]

const DEMO_HISTORY: readonly SeedEntry[] = [
  [1, 'first_pot', 50, 'gain', 'Primera guardiola', 30, '10:00'],
  [2, 'contribution', 10, 'gain', 'Aportació a Vacances', 28, '19:00'],
  [3, 'contribution', 10, 'gain', 'Aportació a Emergències', 25, '20:30'],
  [4, 'contribution', 10, 'gain', "Aportació a Regal d'aniversari", 21, '18:15'],
  [5, 'contribution', 10, 'gain', 'Aportació a Vacances', 18, '21:00'],
  [6, 'contribution', 10, 'gain', 'Aportació a Emergències', 15, '19:45'],
  [7, 'contribution', 10, 'gain', 'Aportació a Vacances', 12, '20:10'],
  [8, 'contribution', 10, 'gain', "Aportació a Regal d'aniversari", 10, '18:30'],
]
/** The seed history has `xp-01`…`xp-08`, so the first new entry is `xp-09` (§20.13). */
const DEMO_FIRST_NEW_NUMBER = 9

interface StoredXp {
  json: XpEntryJson
  /** Instant in ms, to sort the history (newest first). */
  at: number
  /** Creation order, for the tie-break when two dates are equal (P4). */
  seq: number
}

interface ContributionWithXp {
  potId: string
  amount: number
  at: Date
  /** Already taken back by a withdrawal: each contribution is subtracted once. */
  reversed: boolean
}

/** What the XP rules need to know about a pot, before and after a contribution. */
export interface PotForXp {
  id: string
  name: string
  target: number | null
}

let total = 0
let level = 1
/** Set by a gain that raised the level, and read by `answer()` of the same request (§20.3). */
let levelUp = false
let nextNumber = 1
let entries: StoredXp[] = []
let contributions: ContributionWithXp[] = []
let potsWithGoalXp = new Set<string>()
startXp()
onMockUserChange(startXp)

function startXp(): void {
  const now = new Date()
  const isDemo = hasDemoData(mockCurrentUser())
  entries = isDemo ? DEMO_HISTORY.map((seed) => storedSeedEntry(seed, now)) : []
  // The invariant of §20.13: the total is the sum of the entries with their sign.
  total = entries.reduce((sum, { json }) => sum + (json.type === 'loss' ? -json.amount : json.amount), 0)
  level = levelFor(total)
  levelUp = false
  nextNumber = isDemo ? DEMO_FIRST_NEW_NUMBER : 1
  contributions = []
  potsWithGoalXp = new Set()
}

function storedSeedEntry([number, reason, amount, type, concept, daysAgo, hhmm]: SeedEntry, now: Date): StoredXp {
  const date = toContractDate(madridDaysAgoAt(now, daysAgo, hhmm))
  return {
    json: { id: `xp-${String(number).padStart(2, '0')}`, amount, type, reason, concept, date },
    at: Date.parse(date),
    seq: number,
  }
}

/** Creating a pot gives +50 only to someone who had none (§20.4, P137). */
export function xpForCreatedPot(hadPots: boolean, now: Date): XpChangesJson {
  levelUp = false
  const changes: XpEntryJson[] = []
  if (!hadPots) changes.push(gain('first_pot', FIRST_POT_XP, 'Primera guardiola', now))
  return answer(changes)
}

/**
 * A contribution gives +10 up to 3 a day (P138), then +100 once per pot when it
 * takes the pot from below its target to the target or more (P139), after the +10.
 */
export function xpForContribution(pot: PotForXp, balanceBefore: number, balanceAfter: number, now: Date): XpChangesJson {
  levelUp = false
  const changes: XpEntryJson[] = []

  const today = madridDayKey(now)
  const countedToday = contributions.filter((entry) => madridDayKey(entry.at) === today).length
  if (countedToday < MAX_CONTRIBUTIONS_WITH_XP_PER_DAY) {
    changes.push(gain('contribution', CONTRIBUTION_XP, `Aportació a ${pot.name}`, now))
    contributions.push({ potId: pot.id, amount: CONTRIBUTION_XP, at: now, reversed: false })
  }

  const reachesGoal = pot.target !== null && balanceBefore < pot.target && balanceAfter >= pot.target
  if (reachesGoal && !potsWithGoalXp.has(pot.id)) {
    potsWithGoalXp.add(pot.id)
    changes.push(gain('goal_achieved', GOAL_ACHIEVED_XP, `Objectiu assolit · ${pot.name}`, now))
  }

  return answer(changes)
}

/**
 * A withdrawal takes back the XP of the most recent contribution with XP of that pot that
 * is not yet taken back, if it is less than 7 days old (P140). The total never goes below 0
 * and the level never goes down (US-24, criterion 6).
 */
export function xpForWithdrawal(pot: PotForXp, now: Date): XpChangesJson {
  levelUp = false
  const changes: XpEntryJson[] = []

  const candidate = contributions.filter((entry) => entry.potId === pot.id && !entry.reversed).at(-1)
  if (candidate !== undefined && now.getTime() - candidate.at.getTime() < WITHDRAWAL_WINDOW_MS) {
    candidate.reversed = true
    const taken = Math.min(candidate.amount, total)
    total -= taken
    // An entry has `amount > 0` (§20.1): with nothing left to take, there is no change.
    if (taken > 0) changes.push(entry('withdrawal', 'loss', taken, `Retirada de ${pot.name}`, now))
  }

  return answer(changes)
}

/** The `xp` of an action that neither gives nor takes any (docs/api.md §20.3). */
export function xpUnchanged(): XpChangesJson {
  levelUp = false
  return answer([])
}

/** GET /api/xp: the six keys of `XpStatus`, always (docs/api.md §20.2 and §20.6). */
export function mockXpStatus(): XpStatusJson {
  const isMaxLevel = level >= MAX_LEVEL
  const nextLevelXp = isMaxLevel ? null : LEVEL_XP[level]
  return {
    total,
    level,
    nextLevel: isMaxLevel ? null : level + 1,
    nextLevelXp,
    remainingXp: nextLevelXp === null ? null : nextLevelXp - total,
    percentage: percentage(),
  }
}

/** The `pendingXp` of GET /api/home (§20.8). The mock holds no budget_month XP, so it is always the empty answer. */
export function mockPendingXp(): XpChangesJson {
  return { changes: [], total, level, levelUp: false }
}

/** GET /api/xp/history: every entry, newest first (docs/api.md §20.7). */
export function mockXpHistory(): XpHistoryJson {
  const sorted = [...entries].sort((a, b) => b.at - a.at || b.seq - a.seq)
  return { items: sorted.map(({ json }) => ({ ...json })) }
}

function gain(reason: XpEntryJson['reason'], amount: number, concept: string, now: Date): XpEntryJson {
  total += amount
  const reached = levelFor(total)
  if (reached > level) {
    level = reached
    levelUp = true
  }
  return entry(reason, 'gain', amount, concept, now)
}

/** The highest level whose minimum is at or below the total (§20.5). */
function levelFor(xp: number): number {
  let reached = 1
  for (let candidate = 2; candidate <= MAX_LEVEL; candidate++) {
    if (xp >= LEVEL_XP[candidate - 1]) reached = candidate
  }
  return reached
}

/** Progress inside the current level, rounded half up, 0–99 unless the maximum level (§20.5). */
function percentage(): number {
  if (level >= MAX_LEVEL) return 100
  const floorXp = LEVEL_XP[level - 1]
  const nextXp = LEVEL_XP[level]
  const within = Math.round(((total - floorXp) / (nextXp - floorXp)) * 100)
  return Math.max(0, Math.min(99, within))
}

function entry(
  reason: XpEntryJson['reason'],
  type: XpEntryJson['type'],
  amount: number,
  concept: string,
  now: Date,
): XpEntryJson {
  const number = nextNumber++
  const json: XpEntryJson = {
    id: `xp-${String(number).padStart(2, '0')}`,
    amount,
    type,
    reason,
    concept,
    date: toContractDate(now),
  }
  entries.push({ json, at: now.getTime(), seq: number })
  return json
}

function answer(changes: XpEntryJson[]): XpChangesJson {
  return { changes, total, level, levelUp }
}
