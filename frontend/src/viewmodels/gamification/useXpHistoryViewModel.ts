import { computed, ref } from 'vue'
import { toUserMessage } from '@/models/errorMessages'
import type { XpEntry } from '@/models/xp'
import { getXpHistory } from '@/services/gamification/xpService'

export interface XpHistoryDependencies {
  getXpHistory: () => Promise<XpEntry[]>
}

/** «Historial d'XP» screen (US-24, criteria 7 and 8): every change, newest first. */
export function useXpHistoryViewModel(dependencies: XpHistoryDependencies = { getXpHistory }) {
  const entries = ref<XpEntry[]>([])
  const isLoading = ref(true)
  const error = ref<string | null>(null)

  const isEmpty = computed(() => !isLoading.value && error.value === null && entries.value.length === 0)

  async function load(): Promise<void> {
    isLoading.value = true
    error.value = null
    try {
      // The server already sorts them, newest first (docs/api.md §20.7).
      entries.value = await dependencies.getXpHistory()
    } catch (failure) {
      error.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  return { entries, isLoading, error, isEmpty, load }
}
