/** GET /api/home types (docs/api.md §4.1 and §20.8). Amounts in cents. */

import type { Movement, MovementJson } from './movement'
import type { XpChanges, XpChangesJson, XpStatus, XpStatusJson } from './xp'

export interface HomeJson {
  balance: number
  totalSaved: number
  lastMovements: MovementJson[]
  /** §20.8: both keys are always there since T24.1; no optional/absent case exists. */
  xp: XpStatusJson
  /** XP of fulfilled budgets not yet notified, with the §20.3 shape; `changes` is usually empty. */
  pendingXp: XpChangesJson
}

export interface Home {
  balance: number
  totalSaved: number
  lastMovements: Movement[]
  xp: XpStatus
  pendingXp: XpChanges
}
