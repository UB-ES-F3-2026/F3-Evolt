import { computed, ref } from 'vue'
import { isApiError } from '@/models/apiError'
import { formatFullDateTime } from '@/models/date'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import { formatSignedCents } from '@/models/money'
import { MOVEMENT_STATUS_LABELS, type MovementDetail } from '@/models/movement'
import { CATEGORIES, CATEGORY_LABELS, type MovementCategory } from '@/models/movementCategory'
import { receiptFileName } from '@/models/receipt'
import { saveFile } from '@/services/movements/fileDownload'
import { getMovement, setMovementCategory } from '@/services/movementsService'
import { makeReceiptPdf } from '@/services/movements/receiptPdf'

const NO_COUNTERPARTY = '—'
// One label for the receipt row and for the spot after which «Categoria» is inserted, so
// renaming one cannot degrade the findIndex into a silent «first row».
const COUNTERPARTY_LABEL = 'Contrapart'
// The browser remembers a failed load of jsPDF or the font: trying again only works after a reload.
const RECEIPT_ERROR = "No s'ha pogut generar el justificant. Recarrega la pàgina i torna-ho a provar."
const CATEGORY_SAVED_MESSAGE = 'Categoria desada.'

/** One line of the detail. The category row doubles as the picker's button, so the View can tell it apart (US-33). */
export interface DetailRow {
  label: string
  value: string
  isCategory?: boolean
}

const CATEGORY_OPTIONS: { value: MovementCategory; label: string }[] = CATEGORIES.map((category) => ({
  value: category,
  label: CATEGORY_LABELS[category],
}))

/**
 * The text of a failed save (§18.10): only «no connection» has its own message here, and
 * every other failure — including `MOVEMENT_NOT_FOUND` and `VALIDATION_ERROR` — reads as
 * an unexpected error, so the screen never distinguishes codes it cannot act on.
 */
function categorySaveMessage(failure: unknown): string {
  if (isApiError(failure) && failure.code === 'NETWORK_ERROR') return toUserMessage(failure)
  return messageForCode('INTERNAL_ERROR')
}

/** «Detall del moviment» screen (US-11): the amount on top, the rest of the data in rows and the receipt. */
export function useMovementDetailViewModel(movementId: string) {
  const movement = ref<MovementDetail | null>(null)
  // Starts true so the screen never shows an empty detail before the first answer.
  const isLoading = ref(true)
  const error = ref<string | null>(null)
  const canRetry = ref(true)
  const isMakingReceipt = ref(false)
  const receiptError = ref<string | null>(null)
  const isCategoryPickerOpen = ref(false)
  // One save at a time, so two taps can never race into a double save.
  const isSavingCategory = ref(false)
  // The notice stays on screen until the next attempt clears it: opening the picker
  // again or a new save. `load` can only retry a failed first load, which happens
  // before any save is possible.
  const categoryNotice = ref<string | null>(null)
  const categoryError = ref<string | null>(null)

  const isIncome = computed(() => movement.value?.type === 'income')

  // The receipt keeps its own four rows (US-11): the PDF must not change when the screen gains the category.
  const receiptRows = computed<DetailRow[]>(() => {
    if (movement.value === null) return []
    const { date, status, counterparty, reference } = movement.value
    return [
      { label: 'Data i hora', value: formatFullDateTime(date) },
      { label: 'Estat', value: MOVEMENT_STATUS_LABELS[status] },
      { label: COUNTERPARTY_LABEL, value: counterparty ?? NO_COUNTERPARTY },
      { label: 'Referència', value: reference },
    ]
  })

  // Same rows as the receipt, plus «Categoria» after «Contrapart» for expenses (US-33). Incomes,
  // pot contributions and exchanges have no category, so they show no row (CTP-13).
  const detailRows = computed<DetailRow[]>(() => {
    const rows = receiptRows.value
    const category = movement.value?.category
    if (category === null || category === undefined) return rows
    const afterCounterparty = rows.findIndex((row) => row.label === COUNTERPARTY_LABEL) + 1
    return [
      ...rows.slice(0, afterCounterparty),
      { label: 'Categoria', value: CATEGORY_LABELS[category], isCategory: true },
      ...rows.slice(afterCounterparty),
    ]
  })

  async function load(): Promise<void> {
    isLoading.value = true
    error.value = null
    try {
      movement.value = await getMovement(movementId)
    } catch (failure) {
      error.value = toUserMessage(failure)
      // A movement that does not exist will not appear on a second try.
      canRetry.value = !(isApiError(failure) && failure.code === 'MOVEMENT_NOT_FOUND')
    } finally {
      isLoading.value = false
    }
  }

  async function downloadReceipt(): Promise<void> {
    if (movement.value === null || isMakingReceipt.value) return
    const { amount, concept, reference } = movement.value
    isMakingReceipt.value = true
    receiptError.value = null
    try {
      const pdf = await makeReceiptPdf({
        amount: formatSignedCents(amount, isIncome.value ? 'positive' : 'negative'),
        isIncome: isIncome.value,
        concept,
        rows: receiptRows.value,
      })
      saveFile(pdf, receiptFileName(reference))
    } catch {
      receiptError.value = RECEIPT_ERROR
    } finally {
      isMakingReceipt.value = false
    }
  }

  function toggleCategoryPicker(): void {
    // A message of the previous attempt must not reappear when the picker opens again.
    if (!isCategoryPickerOpen.value) {
      categoryNotice.value = null
      categoryError.value = null
    }
    isCategoryPickerOpen.value = !isCategoryPickerOpen.value
  }

  async function selectCategory(category: MovementCategory): Promise<void> {
    if (movement.value === null || isSavingCategory.value) return
    isSavingCategory.value = true
    categoryError.value = null
    categoryNotice.value = null
    try {
      // Always a POST, also for the category already marked: §18.3 saves it as chosen by
      // hand, which the automatic one is not. No optimistic update: the movement changes
      // only when the server answers with the saved one — only then the notice is true.
      movement.value = await setMovementCategory(movementId, category)
      categoryNotice.value = CATEGORY_SAVED_MESSAGE
      // The picker closes on success only; on error it stays open under the message (CTP-05, CTP-06).
      isCategoryPickerOpen.value = false
    } catch (failure) {
      // A failed save never touches the movement: the previous category stays on screen (AC8).
      categoryError.value = categorySaveMessage(failure)
    } finally {
      isSavingCategory.value = false
    }
  }

  return {
    movement,
    detailRows,
    categoryOptions: CATEGORY_OPTIONS,
    isCategoryPickerOpen,
    toggleCategoryPicker,
    isSavingCategory,
    categoryNotice,
    categoryError,
    selectCategory,
    isIncome,
    isLoading,
    error,
    canRetry,
    isMakingReceipt,
    receiptError,
    load,
    downloadReceipt,
  }
}
