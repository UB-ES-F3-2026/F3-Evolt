/** GET /api/home types (docs/api.md §4.1 and §20.8). Amounts in cents. */

import type { Movement, MovementJson } from './movement'
import type { XpStatus, XpStatusJson } from './xp'

export interface HomeJson {
  balance: number
  totalSaved: number
  lastMovements: MovementJson[]
  /** The level row of Inici (US-24). It arrives with T24.1 (backend #307). */
  xp?: XpStatusJson
}

export interface Home {
  balance: number
  totalSaved: number
  lastMovements: Movement[]
  /** `null` until the backend sends it (T24.1, #307): Inici then shows no level row. */
  xp: XpStatus | null
}
