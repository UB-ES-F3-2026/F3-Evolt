import { computed, ref, watch } from 'vue'
import { isApiError } from '@/models/apiError'
import {
  budgetBarValueText,
  budgetBarWidth,
  budgetSubLine,
  hasAmount,
  type Budget,
  type BudgetLevel,
  type MonthBudgets,
} from '@/models/budget'
import { amountErrorMessage, messageForCode, toUserMessage } from '@/models/errorMessages'
import { centsToTypedEuros, eurosToCents } from '@/models/money'
import { CATEGORY_LABELS, type MovementCategory } from '@/models/movementCategory'
import { getBudgets, removeBudget, saveBudget } from '@/services/analysis/budgetsService'

export const BUDGET_SAVED = 'Pressupost desat.'
export const BUDGET_REMOVED = 'Pressupost tret.'

// Long enough to read the confirmation, short enough to be gone before it looks
// like a line of the card (F6).
const CONFIRMATION_MS = 4000

/** One row of «Pressupostos del mes»: a category with or without a budget to paint. */
export interface BudgetRow {
  category: MovementCategory
  label: string
  hasBudget: boolean
  /** Integer cents spent this month; 0 without a budget. */
  spentCents: number
  /** Integer cents of the budget; 0 without a budget. */
  amountCents: number
  /** Widest bar is 100: the API's percent, clamped because an exceeded bar is full. */
  barWidth: number
  /** The API's percent unclamped, for `aria-valuetext` («85 %», «120 % · superat»). */
  barValueText: string
  level: BudgetLevel | null
  /** «85 % · et queden» / «Has superat el pressupost en», empty without a budget. */
  subPrefix: string
  /** Integer cents after `subPrefix`, painted by MoneyAmount so it can be masked. */
  subAmount: number
}

/**
 * «Pressupostos del mes» card of «Anàlisi» (US-35, docs/api.md §18.6 and §18.7): the six
 * categories of the month and the dialog that sets or removes a budget. The budgets are
 * read for the month the analysis is showing, and only the current month can be changed.
 * `spent`, `percent` and `level` are the backend's: this ViewModel never recomputes them.
 */
export function useBudgetsViewModel(getMonth: () => string) {
  const budgets = ref<MonthBudgets | null>(null)
  // Starts true, like the analysis, so no empty card flashes before the first answer.
  const isLoading = ref(true)
  const error = ref<string | null>(null)
  const confirmation = ref<string | null>(null)

  // The dialog: null while closed, the category it is about while open.
  const dialogCategory = ref<MovementCategory | null>(null)
  const amount = ref('')
  const isSaving = ref(false)
  const dialogError = ref<string | null>(null)

  const editable = computed(() => budgets.value?.editable === true)

  // One confirmation at a time: the new one replaces the timer of the previous one.
  let confirmationTimer: ReturnType<typeof setTimeout> | null = null

  const rows = computed<BudgetRow[]>(() => {
    const data = budgets.value
    if (data === null) return []
    // The API sorts them (docs/api.md §18.1) and a row is only painted with a budget
    // when the three fields that paint it are there.
    return data.items.map((item) => {
      const hasBudget = hasAmount(item)
      const subLine = budgetSubLine(item)
      return {
        category: item.category,
        label: CATEGORY_LABELS[item.category],
        hasBudget,
        spentCents: hasBudget ? item.spent : 0,
        amountCents: hasBudget ? item.amount ?? 0 : 0,
        barWidth: hasBudget ? budgetBarWidth(item) : 0,
        barValueText: hasBudget ? budgetBarValueText(item) : '',
        level: hasBudget ? item.level : null,
        subPrefix: hasBudget ? subLine.prefix : '',
        subAmount: hasBudget ? subLine.amount : 0,
      }
    })
  })

  const isDialogOpen = computed(() => dialogCategory.value !== null)
  const dialogTitle = computed(() =>
    dialogCategory.value === null ? '' : `Pressupost de ${CATEGORY_LABELS[dialogCategory.value]}`,
  )
  const dialogBudget = computed<Budget | null>(() => {
    const data = budgets.value
    if (data === null || dialogCategory.value === null) return null
    return data.items.find((item) => item.category === dialogCategory.value) ?? null
  })
  const dialogHasBudget = computed(() => dialogBudget.value !== null && hasAmount(dialogBudget.value))

  const cents = computed(() => eurosToCents(amount.value))
  // No maximum: the story sets none, so only the positive amount is checked (AC4).
  const amountError = computed(() => amountErrorMessage(amount.value))
  // An empty amount is not an error yet: «Desar» just stays disabled (AC4).
  const canSave = computed(
    () => amount.value.trim() !== '' && cents.value !== null && amountError.value === null && !isSaving.value,
  )

  // Another month means other budgets: the card follows the one the analysis shows.
  watch(getMonth, () => {
    closeDialog()
    confirmation.value = null
    void load()
  })

  // A new amount makes the previous answer from the backend stale.
  watch(amount, () => {
    dialogError.value = null
  })

  async function load(): Promise<void> {
    const requested = getMonth()
    isLoading.value = true
    error.value = null
    try {
      const answer = await getBudgets(requested)
      // The answer carries its month: one for a month the screen already left is stale,
      // and painting it would show another month's budgets.
      if (answer.month !== requested || getMonth() !== requested) return
      budgets.value = answer
    } catch (failure) {
      if (getMonth() !== requested) return
      // The error replaces the data, like the analysis: a half-card would lie.
      budgets.value = null
      error.value = toUserMessage(failure)
    } finally {
      if (getMonth() === requested) isLoading.value = false
    }
  }

  /** «Afegir ›» or a row with a budget: the dialog with the current amount already typed. */
  function openDialog(category: MovementCategory): void {
    // The previous months only show their budgets (AC8): no dialog, whatever the click.
    if (!editable.value) return
    const item = budgets.value?.items.find((candidate) => candidate.category === category) ?? null
    dialogCategory.value = category
    amount.value = item !== null && item.amount !== null ? centsToTypedEuros(item.amount) : ''
    dialogError.value = null
    confirmation.value = null
  }

  /** «Cancel·lar», Esc or a click outside: nothing changes. */
  function closeDialog(): void {
    if (isSaving.value) return
    dialogCategory.value = null
    amount.value = ''
    dialogError.value = null
  }

  /**
   * Runs a write of the dialog: on a failure the card stays as it was and the text shows
   * under the buttons with the window open (AC9); on success the caller has already
   * updated the card and the confirmation, and the window closes.
   */
  async function runDialogAction(action: () => Promise<void>): Promise<void> {
    isSaving.value = true
    dialogError.value = null
    try {
      await action()
    } catch (failure) {
      dialogError.value = dialogText(failure)
      return
    } finally {
      isSaving.value = false
    }
    // `closeDialog` refuses while `isSaving`, so the flag is already cleared here.
    closeDialog()
  }

  async function save(): Promise<void> {
    const category = dialogCategory.value
    const targetCents = cents.value
    if (!canSave.value || category === null || targetCents === null) return
    await runDialogAction(async () => {
      const saved = await saveBudget(category, targetCents)
      // The answer is the updated budget, so only that row changes (AC4).
      budgets.value = withItem(saved)
      showConfirmation(BUDGET_SAVED)
    })
  }

  /** AC5 and AC11: removing asks nothing more, and the row goes back to «Afegir ›». */
  async function remove(): Promise<void> {
    const category = dialogCategory.value
    if (category === null || isSaving.value || !dialogHasBudget.value) return
    await runDialogAction(async () => {
      await removeBudget(category)
      budgets.value = withoutBudget(category)
      showConfirmation(BUDGET_REMOVED)
    })
  }

  /** The confirmation lives on the card for a few seconds, then takes itself away (F6). */
  function showConfirmation(text: string): void {
    confirmation.value = text
    if (confirmationTimer !== null) clearTimeout(confirmationTimer)
    confirmationTimer = setTimeout(() => {
      confirmation.value = null
      confirmationTimer = null
    }, CONFIRMATION_MS)
  }

  function withItem(saved: Budget): MonthBudgets | null {
    const data = budgets.value
    if (data === null) return null
    return {
      ...data,
      items: data.items.map((item) => (item.category === saved.category ? saved : item)),
    }
  }

  function withoutBudget(category: MovementCategory): MonthBudgets | null {
    const data = budgets.value
    if (data === null) return null
    return {
      ...data,
      // `spent` stays: the money was spent, only the budget goes away (AC5).
      items: data.items.map((item) =>
        item.category === category ? { ...item, amount: null, percent: null, level: null } : item,
      ),
    }
  }

  return {
    isLoading,
    error,
    confirmation,
    editable,
    rows,
    isDialogOpen,
    dialogTitle,
    dialogHasBudget,
    amount,
    amountError,
    canSave,
    isSaving,
    dialogError,
    load,
    openDialog,
    closeDialog,
    save,
    remove,
  }
}

/**
 * The text under the dialog buttons (§18.10): only the amount and the connection have
 * their own text; everything else, `VALIDATION_ERROR` included, is unexpected here.
 * Decided by `code`, never by the message the server sent.
 */
function dialogText(failure: unknown): string {
  if (isApiError(failure) && (failure.code === 'INVALID_AMOUNT' || failure.code === 'NETWORK_ERROR')) {
    return messageForCode(failure.code)
  }
  return messageForCode('INTERNAL_ERROR')
}
