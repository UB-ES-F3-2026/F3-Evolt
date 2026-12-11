import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { isApiError } from '@/models/apiError'
import type { ChangePasswordRequest, StatusJson } from '@/models/auth'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import { changePassword } from '@/services/profile/passwordService'
import { usePasswordFields } from '@/viewmodels/usePasswordFields'

/** What «Perfil» shows at the bottom for 2 s after the change (US-37, criterion 6). */
export const PASSWORD_CHANGED_NOTICE = 'Contrasenya canviada.'

export interface ChangePasswordDependencies {
  changePassword: (request: ChangePasswordRequest) => Promise<StatusJson>
  /** Back to «Perfil», with the notice in the router state. */
  goToProfile: (notice: string) => Promise<unknown>
}

/** «Canviar la contrasenya» screen (US-37): the three fields, their checks and the answers of the server. */
export function useChangePasswordViewModel(dependencies: ChangePasswordDependencies = defaultDependencies()) {
  const currentPassword = ref('')
  // The rule and the match are checked while typing, as at register (US-01) and new password (US-04).
  const {
    password: newPassword,
    repeatedPassword: repeatPassword,
    passwordError: ruleError,
    repeatedPasswordError: repeatPasswordError,
    arePasswordsValid,
  } = usePasswordFields()
  const currentPasswordError = ref<string | null>(null)
  /** WEAK_PASSWORD or SAME_PASSWORD from the server, until the new password changes. */
  const serverNewPasswordError = ref<string | null>(null)
  const submitError = ref<string | null>(null)
  const isSubmitting = ref(false)

  const isSameAsCurrent = computed(() => newPassword.value !== '' && newPassword.value === currentPassword.value)
  const newPasswordError = computed(
    () =>
      ruleError.value ??
      (isSameAsCurrent.value ? messageForCode('SAME_PASSWORD') : null) ??
      serverNewPasswordError.value,
  )

  const canSubmit = computed(
    () =>
      currentPassword.value !== '' &&
      newPassword.value !== '' &&
      repeatPassword.value !== '' &&
      !isSubmitting.value,
  )

  // New data makes the previous answer stale. `sync`: emptying the current password after
  // a WRONG_CURRENT_PASSWORD must not wipe the message that is set right after.
  watch(currentPassword, () => clearErrors(currentPasswordError), { flush: 'sync' })
  watch(newPassword, () => clearErrors(serverNewPasswordError), { flush: 'sync' })
  watch(repeatPassword, () => (submitError.value = null), { flush: 'sync' })

  function clearErrors(fieldError: { value: string | null }): void {
    fieldError.value = null
    submitError.value = null
  }

  async function submit(): Promise<boolean> {
    if (!canSubmit.value || !arePasswordsValid.value || isSameAsCurrent.value) return false
    submitError.value = null

    isSubmitting.value = true
    try {
      await dependencies.changePassword({
        currentPassword: currentPassword.value,
        newPassword: newPassword.value,
      })
      await dependencies.goToProfile(PASSWORD_CHANGED_NOTICE)
      return true
    } catch (failure) {
      showFailure(failure)
      return false
    } finally {
      isSubmitting.value = false
    }
  }

  function showFailure(failure: unknown): void {
    const code = isApiError(failure) ? failure.code : null
    if (code === 'WRONG_CURRENT_PASSWORD') {
      currentPassword.value = ''
      currentPasswordError.value = messageForCode(code)
    } else if (code === 'WEAK_PASSWORD' || code === 'SAME_PASSWORD') {
      serverNewPasswordError.value = messageForCode(code)
    } else if (code !== 'TOO_MANY_PASSWORD_ATTEMPTS') {
      // The 5th wrong one needs nothing here: the closed session sends the person to «Inicia sessió».
      submitError.value = toUserMessage(failure)
    }
  }

  return {
    currentPassword,
    newPassword,
    repeatPassword,
    currentPasswordError,
    newPasswordError,
    repeatPasswordError,
    submitError,
    canSubmit,
    isSubmitting,
    submit,
  }
}

function defaultDependencies(): ChangePasswordDependencies {
  const router = useRouter()
  return {
    changePassword,
    goToProfile: (notice) => router.push({ name: 'profile', state: { notice } }),
  }
}
