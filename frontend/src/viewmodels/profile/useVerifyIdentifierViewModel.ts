import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { isApiError } from '@/models/apiError'
import { CODE_LENGTH } from '@/models/auth'
import { toUserMessage } from '@/models/errorMessages'
import { identifierUpdatedMessage, type Profile } from '@/models/profile'
import { changeIdentifier, requestIdentifierCode } from '@/services/profile/profileService'

const NEW_CODE_SENT = "T'hem enviat un codi nou."

export interface VerifyIdentifierDependencies {
  /** The new email or phone being verified; null when someone opens the screen directly. */
  identifier: string | null
  changeIdentifier: (identifier: string, code: string) => Promise<Profile>
  requestIdentifierCode: (identifier: string) => Promise<string>
  /** Back to «Editar el perfil», which shows the notice at the bottom. */
  goToEditProfile: (notice: string) => Promise<unknown>
  goToChangeIdentifier: () => Promise<unknown>
}

/** «Verifica'l» screen (US-36, criteria 5 to 7): the 6 digits, «Verificar» and «Envia'm un codi nou». */
export function useVerifyIdentifierViewModel(dependencies: VerifyIdentifierDependencies = defaultDependencies()) {
  const { identifier } = dependencies
  const code = ref('')
  const error = ref<string | null>(null)
  const notice = ref<string | null>(null)
  const isLocked = ref(false)
  const isSubmitting = ref(false)
  const isResending = ref(false)

  // There is a «Verificar» button in the mockup: the last digit does not send the code.
  const canSubmit = computed(
    () => identifier !== null && code.value.length === CODE_LENGTH && !isLocked.value && !isSubmitting.value,
  )

  watch(code, (typed) => {
    if (typed === '') return
    error.value = null
    notice.value = null
  })

  async function start(): Promise<void> {
    if (identifier === null) await dependencies.goToChangeIdentifier()
  }

  async function submit(): Promise<boolean> {
    if (identifier === null || !canSubmit.value) return false
    isSubmitting.value = true

    try {
      const profile = await dependencies.changeIdentifier(identifier, code.value)
      await dependencies.goToEditProfile(identifierUpdatedMessage(profile.identifierType))
      return true
    } catch (failure) {
      error.value = toUserMessage(failure)
      isLocked.value = isApiError(failure) && failure.code === 'TOO_MANY_ATTEMPTS'
      // Empty boxes to type again; the watch above keeps the error until then.
      code.value = ''
      return false
    } finally {
      isSubmitting.value = false
    }
  }

  async function resend(): Promise<void> {
    if (identifier === null || isResending.value) return
    isResending.value = true
    notice.value = null

    try {
      await dependencies.requestIdentifierCode(identifier)
      code.value = ''
      error.value = null
      isLocked.value = false
      notice.value = NEW_CODE_SENT
    } catch (failure) {
      error.value = toUserMessage(failure)
    } finally {
      isResending.value = false
    }
  }

  return { identifier, code, codeLength: CODE_LENGTH, error, notice, isLocked, isSubmitting, isResending, canSubmit, start, submit, resend }
}

function defaultDependencies(): VerifyIdentifierDependencies {
  const router = useRouter()
  const state = window.history.state as { identifier?: unknown } | null
  const saved = state?.identifier
  return {
    identifier: typeof saved === 'string' ? saved : null,
    changeIdentifier,
    requestIdentifierCode,
    goToEditProfile: (notice) => router.replace({ name: 'edit-profile', state: { notice } }),
    goToChangeIdentifier: () => router.replace({ name: 'change-identifier' }),
  }
}
