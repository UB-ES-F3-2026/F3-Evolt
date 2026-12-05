/**
 * In-memory XP of the pot actions, with the rules of docs/api.md §20.4: the mock plays the
 * backend. The demo user starts with the 120 XP of the seed (§20.13) and any other account with 0.
 * The `xp` key of the answers carries `changes` and `total` only; `level` comes with T24.1.
 */

import type { XpChangesJson, XpEntryJson } from '@/models/xp'
import { madridDayKey, toContractDate } from './madridTime'
import { mockCurrentUser, onMockUserChange } from './mockUser'
import { hasDemoData } from './seed'

const FIRST_POT_XP = 50
const CONTRIBUTION_XP = 10
const GOAL_ACHIEVED_XP = 100
const MAX_CONTRIBUTIONS_WITH_XP_PER_DAY = 3
/** A withdrawal only takes back the XP of a contribution made less than 7 days (168 h) before. */
const WITHDRAWAL_WINDOW_MS = 168 * 60 * 60 * 1000

const DEMO_TOTAL = 120
/** The seed history has `xp-01`…`xp-08`, so the first new entry is `xp-09` (§20.13). */
const DEMO_FIRST_NEW_NUMBER = 9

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
let nextNumber = 1
let contributions: ContributionWithXp[] = []
let potsWithGoalXp = new Set<string>()
startXp()
onMockUserChange(startXp)

function startXp(): void {
  const isDemo = hasDemoData(mockCurrentUser())
  total = isDemo ? DEMO_TOTAL : 0
  nextNumber = isDemo ? DEMO_FIRST_NEW_NUMBER : 1
  contributions = []
  potsWithGoalXp = new Set()
}

/** Creating a pot gives +50 only to someone who had none (§20.4, P137). */
export function xpForCreatedPot(hadPots: boolean, now: Date): XpChangesJson {
  const changes: XpEntryJson[] = []
  if (!hadPots) changes.push(gain('first_pot', FIRST_POT_XP, 'Primera guardiola', now))
  return answer(changes)
}

/**
 * A contribution gives +10 up to 3 a day (P138), then +100 once per pot when it
 * takes the pot from below its target to the target or more (P139), after the +10.
 */
export function xpForContribution(pot: PotForXp, balanceBefore: number, balanceAfter: number, now: Date): XpChangesJson {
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
 * is not yet taken back, if it is less than 7 days old (P140). The total never goes below 0.
 */
export function xpForWithdrawal(pot: PotForXp, now: Date): XpChangesJson {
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

function gain(reason: XpEntryJson['reason'], amount: number, concept: string, now: Date): XpEntryJson {
  total += amount
  return entry(reason, 'gain', amount, concept, now)
}

function entry(
  reason: XpEntryJson['reason'],
  type: XpEntryJson['type'],
  amount: number,
  concept: string,
  now: Date,
): XpEntryJson {
  const id = `xp-${String(nextNumber++).padStart(2, '0')}`
  return { id, amount, type, reason, concept, date: toContractDate(now) }
}

function answer(changes: XpEntryJson[]): XpChangesJson {
  return { changes, total }
}
