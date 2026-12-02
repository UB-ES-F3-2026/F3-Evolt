/** GET /api/home — home summary (US-07). One function per endpoint. */

import { apiGet } from './apiClient'
import { mockHome, useMocks } from '@/mocks'
import { fromApiMovements } from '@/models/movement'
import { fromApiXpStatus } from '@/models/xp'
import type { Home, HomeJson } from '@/models/home'

export async function getHome(): Promise<Home> {
  const json = useMocks() ? mockHome() : await apiGet<HomeJson>('/api/home')
  return {
    balance: json.balance,
    totalSaved: json.totalSaved,
    lastMovements: fromApiMovements(json.lastMovements),
    // §20.8 sends `xp` with T24.1; without it there is no level row to paint.
    xp: json.xp === undefined ? null : fromApiXpStatus(json.xp),
  }
}
