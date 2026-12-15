import { ref } from 'vue'
import { toUserMessage } from '@/models/errorMessages'
import type { XpStatus } from '@/models/xp'
import { getXpStatus } from '@/services/gamification/xpService'
import { useFlashNotice, type Later } from '@/viewmodels/useFlashNotice'

export interface ProfileDependencies {
  getXpStatus: () => Promise<XpStatus>
}

/** «Perfil» screen (US-24, criterion 3): the level, the total XP and the bar to the next level. */
export function useProfileViewModel(dependencies: ProfileDependencies = { getXpStatus }, later?: Later) {
  const status = ref<XpStatus | null>(null)
  const isLoading = ref(true)
  const error = ref<string | null>(null)
  /** «Perfil actualitzat.», brought by «Editar el perfil» (US-36, criterion 3), for 2 s. */
  const { notice, showNavigationNotice } = useFlashNotice(later)

  async function load(): Promise<void> {
    isLoading.value = true
    error.value = null
    try {
      // The server owns the level, the missing XP and the percentage (docs/api.md §20.2).
      status.value = await dependencies.getXpStatus()
    } catch (failure) {
      error.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  return { status, isLoading, error, notice, showNavigationNotice, load }
}
