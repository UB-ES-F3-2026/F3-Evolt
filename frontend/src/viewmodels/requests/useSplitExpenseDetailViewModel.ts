import { computed, ref } from 'vue'
import { isApiError } from '@/models/apiError'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import { canResend, type SplitExpense, type SplitPart } from '@/models/splitExpense'
import { displayName } from '@/models/user'
import { getSplitExpense, resendSplitPart } from '@/services/requests/splitExpensesService'

export interface SplitExpenseDetailDependencies {
  getSplitExpense: (splitId: string) => Promise<SplitExpense>
  resendSplitPart: (splitId: string, userId: string) => Promise<SplitExpense>
}

/**
 * The detail of a split expense (`/requests/split/:splitId`, US-31): the total, how many have paid, what
 * is pending, and a row per participant with «Tornar a enviar» on the rejected and expired ones.
 * Everything comes from the server as it is (§17.1): nothing is counted here.
 */
export function useSplitExpenseDetailViewModel(
  splitId: string,
  dependencies: SplitExpenseDetailDependencies = { getSplitExpense, resendSplitPart },
) {
  const split = ref<SplitExpense | null>(null)
  const isLoading = ref(true)
  const loadError = ref<string | null>(null)

  /** The participant whose «Tornar a enviar» is on its way. */
  const resendingUserId = ref<string | null>(null)
  /** «Sol·licitud enviada a Martí.» at the top. */
  const notice = ref<string | null>(null)
  /** The error of a «Tornar a enviar», under the button of that row (US-31, criterion 8). */
  const resendError = ref<{ userId: string; message: string } | null>(null)

  /** «1 de 3 han pagat · Pendent: 30,00 €» */
  const paidOf = computed(() => (split.value === null ? '' : `${split.value.paidCount} de ${split.value.parts.length} han pagat`))

  async function load(): Promise<void> {
    isLoading.value = true
    loadError.value = null
    try {
      split.value = await dependencies.getSplitExpense(splitId)
    } catch (failure) {
      // Not found reads as any other failure: the generic text with «Reintentar» (§17.4).
      loadError.value =
        isApiError(failure) && failure.code === 'SPLIT_NOT_FOUND' ? messageForCode('INTERNAL_ERROR') : toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  async function resend(part: SplitPart): Promise<void> {
    if (!canResend(part) || resendingUserId.value !== null) return
    resendingUserId.value = part.to.id
    notice.value = null
    resendError.value = null
    try {
      split.value = await dependencies.resendSplitPart(splitId, part.to.id)
      notice.value = `Sol·licitud enviada a ${displayName(part.to)}.`
    } catch (failure) {
      if (isApiError(failure) && failure.code === 'PART_NOT_RESENDABLE') {
        // It changed in the meantime (paid, or already sent again): read the detail again (§17.8).
        await load()
      } else {
        // The row stays as it was (US-31, criterion 8).
        const message =
          isApiError(failure) && failure.code === 'PART_NOT_FOUND' ? messageForCode('INTERNAL_ERROR') : toUserMessage(failure)
        resendError.value = { userId: part.to.id, message }
      }
    } finally {
      resendingUserId.value = null
    }
  }

  return { split, isLoading, loadError, paidOf, resendingUserId, notice, resendError, load, resend, canResend }
}
