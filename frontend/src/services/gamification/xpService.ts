/** /api/xp — level, XP and history (US-24). One function per endpoint. */

import { apiGet } from '@/services/apiClient'
import { useMocks } from '@/mocks'
import { mockXpHistory, mockXpStatus } from '@/mocks/xp'
import {
  fromApiXpHistory,
  fromApiXpStatus,
  type XpEntry,
  type XpHistoryJson,
  type XpStatus,
  type XpStatusJson,
} from '@/models/xp'

export async function getXpStatus(): Promise<XpStatus> {
  const json = useMocks() ? mockXpStatus() : await apiGet<XpStatusJson>('/api/xp')
  return fromApiXpStatus(json)
}

export async function getXpHistory(): Promise<XpEntry[]> {
  const json = useMocks() ? mockXpHistory() : await apiGet<XpHistoryJson>('/api/xp/history')
  return fromApiXpHistory(json)
}
