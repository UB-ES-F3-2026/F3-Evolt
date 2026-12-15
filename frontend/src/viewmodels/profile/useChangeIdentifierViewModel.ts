import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { toUserMessage } from '@/models/errorMessages'
import { requestIdentifierCode } from '@/services/profile/profileService'

export interface ChangeIdentifierDependencies {
  /** Asks for the code; answers the new identifier normalized. */
  requestIdentifierCode: (identifier: string) => Promise<string>
  /** To «Verifica'l», with the normalized identifier. */
  goToVerify: (identifier: string) => Promise<unknown>
}

/** «Canviar l'email o el telèfon» screen (US-36, criterion 4): the new one, and «Enviar codi». */
export function useChangeIdentifierViewModel(dependencies: ChangeIdentifierDependencies = defaultDependencies()) {
  const identifier = ref('')
  const error = ref<string | null>(null)
  const isSending = ref(false)

  const canSend = computed(() => identifier.value.trim() !== '' && !isSending.value)

  watch(identifier, () => {
    error.value = null
  })

  async function send(): Promise<void> {
    if (!canSend.value) return
    isSending.value = true
    error.value = null
    try {
      // The server normalizes it: «Verifica'l» shows and verifies that one, not the typed text.
      const normalized = await dependencies.requestIdentifierCode(identifier.value.trim())
      await dependencies.goToVerify(normalized)
    } catch (failure) {
      error.value = toUserMessage(failure)
    } finally {
      isSending.value = false
    }
  }

  return { identifier, error, isSending, canSend, send }
}

function defaultDependencies(): ChangeIdentifierDependencies {
  const router = useRouter()
  return {
    requestIdentifierCode,
    goToVerify: (identifier) => router.push({ name: 'verify-identifier', state: { identifier } }),
  }
}
