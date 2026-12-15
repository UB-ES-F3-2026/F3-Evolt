import type { Home } from '@/models/home'

/** A complete, valid `Home`; overrides replace whole keys (shallow merge). */
export function makeHome(overrides: Partial<Home> = {}): Home {
  return {
    balance: 0,
    totalSaved: 0,
    lastMovements: [],
    xp: { total: 0, level: 1, nextLevel: 2, nextLevelXp: 100, remainingXp: 100, percentage: 0 },
    pendingXp: { changes: [], total: 0, level: 1, levelUp: false },
    ...overrides,
  }
}

/** The whitespace of the templates collapses in the browser; the assertions ignore it. */
export function flat(element: { text: () => string }): string {
  return element.text().replace(/\s+/g, ' ').trim()
}
