import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { currentMadridMonth, monthsBefore } from '@/models/analysis'
import type { Budget, MonthBudgets } from '@/models/budget'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import { getBudgets, removeBudget, saveBudget } from '@/services/analysis/budgetsService'
import { BUDGET_REMOVED, BUDGET_SAVED, useBudgetsViewModel } from './useBudgetsViewModel'

vi.mock('@/services/analysis/budgetsService', () => ({
  getBudgets: vi.fn(),
  saveBudget: vi.fn(),
  removeBudget: vi.fn(),
}))

const current = currentMadridMonth()
const previous = monthsBefore(current, 1)

const food: Budget = { category: 'food', amount: 28000, spent: 23810, percent: 85, level: 'warning' }
const leisure: Budget = { category: 'leisure', amount: 8000, spent: 9630, percent: 120, level: 'exceeded' }

const monthBudgets: MonthBudgets = {
  month: current,
  editable: true,
  items: [
    food,
    { category: 'transport', amount: null, spent: 5800, percent: null, level: null },
    { category: 'shopping', amount: null, spent: 0, percent: null, level: null },
    { category: 'home', amount: null, spent: 18000, percent: null, level: null },
    leisure,
    { category: 'other', amount: null, spent: 4000, percent: null, level: null },
  ],
}

beforeEach(() => {
  vi.mocked(getBudgets).mockReset()
  vi.mocked(saveBudget).mockReset()
  vi.mocked(removeBudget).mockReset()
})

async function loaded(data: MonthBudgets = monthBudgets) {
  vi.mocked(getBudgets).mockResolvedValue(data)
  // The screen shows the month its answer is for; asking for another one is what the
  // stale-answer test covers on its own.
  const month = ref(data.month)
  const viewModel = useBudgetsViewModel(() => month.value)
  await viewModel.load()
  return { viewModel, month }
}

describe('useBudgetsViewModel (US-35)', () => {
  it('starts loading, so no empty card shows before the first answer', () => {
    const viewModel = useBudgetsViewModel(() => current)

    expect(viewModel.isLoading.value).toBe(true)
    expect(viewModel.rows.value).toEqual([])
    expect(viewModel.editable.value).toBe(false)
  })

  it('AC1 · paints one row per category, in the order of the API, with and without a budget', async () => {
    const { viewModel } = await loaded()

    expect(viewModel.rows.value.map((row) => row.label)).toEqual([
      'Menjar',
      'Transport',
      'Compres',
      'Casa',
      'Oci',
      'Altres',
    ])
    expect(viewModel.rows.value[0]).toEqual({
      category: 'food',
      label: 'Menjar',
      hasBudget: true,
      spentCents: 23810,
      amountCents: 28000,
      barWidth: 85,
      barValueText: '85 %',
      level: 'warning',
      subPrefix: '85 % · et queden',
      subAmount: 4190,
    })
    expect(viewModel.rows.value[1]).toMatchObject({
      hasBudget: false,
      spentCents: 0,
      amountCents: 0,
      barValueText: '',
      subPrefix: '',
    })
  })

  it('AC2 · takes the percent and the level from the API, and fills the bar when it is exceeded', async () => {
    const { viewModel } = await loaded()

    expect(viewModel.rows.value[4]).toMatchObject({
      barWidth: 100,
      level: 'exceeded',
      subPrefix: 'Has superat el pressupost en',
      subAmount: 1630,
    })
  })

  it('AC3 · a row with a budget opens the dialog with its amount already typed', async () => {
    const { viewModel } = await loaded()

    viewModel.openDialog('food')

    expect(viewModel.isDialogOpen.value).toBe(true)
    expect(viewModel.dialogTitle.value).toBe('Pressupost de Menjar')
    expect(viewModel.dialogHasBudget.value).toBe(true)
    expect(viewModel.amount.value).toBe('280,00')
  })

  it('AC3 · «Afegir ›» opens the dialog empty', async () => {
    const { viewModel } = await loaded()

    viewModel.openDialog('shopping')

    expect(viewModel.dialogTitle.value).toBe('Pressupost de Compres')
    expect(viewModel.dialogHasBudget.value).toBe(false)
    expect(viewModel.amount.value).toBe('')
  })

  it('AC4 · «Desar» is disabled while the amount is empty or not a positive number', async () => {
    const { viewModel } = await loaded()
    viewModel.openDialog('shopping')

    expect(viewModel.canSave.value).toBe(false)
    expect(viewModel.amountError.value).toBeNull()

    viewModel.amount.value = '0'
    expect(viewModel.amountError.value).toBe("L'import ha de ser més gran que 0.")
    expect(viewModel.canSave.value).toBe(false)

    viewModel.amount.value = '-5'
    expect(viewModel.amountError.value).toBe("L'import ha de ser més gran que 0.")

    viewModel.amount.value = 'abc'
    expect(viewModel.amountError.value).toBe('Escriu un import en euros, amb 2 decimals com a màxim.')

    viewModel.amount.value = '300'
    expect(viewModel.amountError.value).toBeNull()
    expect(viewModel.canSave.value).toBe(true)
  })

  it('AC4 · saving sends the cents, updates the row, closes the dialog and confirms', async () => {
    const saved: Budget = { category: 'shopping', amount: 30000, spent: 0, percent: 0, level: 'normal' }
    vi.mocked(saveBudget).mockResolvedValue(saved)
    const { viewModel } = await loaded()
    viewModel.openDialog('shopping')
    viewModel.amount.value = '300,00'

    await viewModel.save()

    expect(saveBudget).toHaveBeenCalledWith('shopping', 30000)
    expect(viewModel.isDialogOpen.value).toBe(false)
    expect(viewModel.confirmation.value).toBe(BUDGET_SAVED)
    expect(viewModel.rows.value[2]).toMatchObject({
      hasBudget: true,
      spentCents: 0,
      amountCents: 30000,
      barValueText: '0 %',
      barWidth: 0,
      level: 'normal',
      subPrefix: '0 % · et queden',
      subAmount: 30000,
    })
  })

  it('AC4 · «Cancel·lar» closes without changing anything', async () => {
    const { viewModel } = await loaded()
    viewModel.openDialog('food')
    viewModel.amount.value = '999'

    viewModel.closeDialog()

    expect(viewModel.isDialogOpen.value).toBe(false)
    expect(viewModel.amount.value).toBe('')
    expect(saveBudget).not.toHaveBeenCalled()
    expect(viewModel.rows.value[0]).toMatchObject({ spentCents: 23810, amountCents: 28000 })
  })

  it('Q7 · the busy gate: closing does nothing while a save runs and closes it once it answers', async () => {
    let finishSave!: (saved: Budget) => void
    vi.mocked(saveBudget).mockReturnValue(
      new Promise<Budget>((resolve) => {
        finishSave = resolve
      }),
    )
    const { viewModel } = await loaded()
    viewModel.openDialog('shopping')
    viewModel.amount.value = '300,00'

    const saving = viewModel.save()
    expect(viewModel.isSaving.value).toBe(true)

    viewModel.closeDialog()

    // The write owns the dialog until it answers: nothing was closed or cleared.
    expect(viewModel.isDialogOpen.value).toBe(true)
    expect(viewModel.amount.value).toBe('300,00')

    finishSave({ category: 'shopping', amount: 30000, spent: 0, percent: 0, level: 'normal' })
    await saving

    expect(viewModel.isSaving.value).toBe(false)
    expect(viewModel.isDialogOpen.value).toBe(false)
  })

  it('AC5 and AC11 · removing takes the budget away and the row goes back to «Afegir ›»', async () => {
    vi.mocked(removeBudget).mockResolvedValue(undefined)
    const { viewModel } = await loaded()
    viewModel.openDialog('food')

    await viewModel.remove()

    expect(removeBudget).toHaveBeenCalledWith('food')
    expect(viewModel.isDialogOpen.value).toBe(false)
    expect(viewModel.confirmation.value).toBe(BUDGET_REMOVED)
    expect(viewModel.rows.value[0]).toMatchObject({
      hasBudget: false,
      spentCents: 0,
      amountCents: 0,
      barValueText: '',
      barWidth: 0,
      subPrefix: '',
    })
  })

  it('AC8 · a previous month paints the rows but cannot open the dialog', async () => {
    const { viewModel } = await loaded({ ...monthBudgets, month: previous, editable: false })

    expect(viewModel.editable.value).toBe(false)

    viewModel.openDialog('food')

    expect(viewModel.isDialogOpen.value).toBe(false)
    expect(viewModel.rows.value[0].hasBudget).toBe(true)
  })

  it('AC9 · a server error stays under the dialog and the budget does not change', async () => {
    vi.mocked(saveBudget).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
    const { viewModel } = await loaded()
    viewModel.openDialog('food')
    viewModel.amount.value = '300'

    await viewModel.save()

    expect(viewModel.isDialogOpen.value).toBe(true)
    expect(viewModel.dialogError.value).toBe(messageForCode('INTERNAL_ERROR'))
    expect(viewModel.rows.value[0]).toMatchObject({ spentCents: 23810, amountCents: 28000 })
    expect(viewModel.confirmation.value).toBeNull()
  })

  it('AC9 · a network error says there is no connection, decided by its code', async () => {
    vi.mocked(saveBudget).mockRejectedValue({ code: 'NETWORK_ERROR', message: 'x' })
    const { viewModel } = await loaded()
    viewModel.openDialog('food')
    viewModel.amount.value = '300'

    await viewModel.save()

    expect(viewModel.dialogError.value).toBe('No hi ha connexió amb el servidor. Torna-ho a provar.')
  })

  it('AC9 · any other code reads as the unexpected error, whatever the server said', async () => {
    vi.mocked(removeBudget).mockRejectedValue({ code: 'VALIDATION_ERROR', message: 'Text intern' })
    const { viewModel } = await loaded()
    viewModel.openDialog('food')

    await viewModel.remove()

    expect(viewModel.dialogError.value).toBe("S'ha produït un error inesperat. Torna-ho a provar més tard.")
    expect(viewModel.dialogError.value).not.toContain('Text intern')
    expect(viewModel.confirmation.value).toBeNull()
  })

  it('AC9 · a new amount clears the previous error', async () => {
    vi.mocked(saveBudget).mockRejectedValue({ code: 'INTERNAL_ERROR', message: 'x' })
    const { viewModel } = await loaded()
    viewModel.openDialog('food')
    viewModel.amount.value = '300'
    await viewModel.save()

    viewModel.amount.value = '500'
    await nextTick()

    expect(viewModel.dialogError.value).toBeNull()
  })

  it('AC1 · an error of the card is the text of its code and can be tried again', async () => {
    vi.mocked(getBudgets).mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
    vi.mocked(getBudgets).mockResolvedValue(monthBudgets)
    const viewModel = useBudgetsViewModel(() => current)

    await viewModel.load()
    expect(viewModel.error.value).toBe(toUserMessage({ code: 'INTERNAL_ERROR', message: 'x' }))
    expect(viewModel.rows.value).toEqual([])

    await viewModel.load()
    expect(viewModel.error.value).toBeNull()
    expect(viewModel.rows.value).toHaveLength(6)
  })

  it('Q9 · an answer for a month the screen already left is stale and paints nothing', async () => {
    // The screen asks for `current` and the answer carries `previous`: another month's
    // budgets must not reach the rows.
    vi.mocked(getBudgets).mockResolvedValue({ ...monthBudgets, month: previous })
    const viewModel = useBudgetsViewModel(() => current)

    await viewModel.load()

    expect(viewModel.rows.value).toEqual([])
    expect(viewModel.error.value).toBeNull()
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('S3 · a stale answer landing after the month changed clears the old month (S3)', async () => {
    // Every read hangs until the test lands it, so the test owns the order of the lands.
    const lands: ((answer: MonthBudgets) => void)[] = []
    vi.mocked(getBudgets).mockImplementation(
      () =>
        new Promise<MonthBudgets>((resolve) => {
          lands.push(resolve)
        }),
    )
    const month = ref(current)
    const viewModel = useBudgetsViewModel(() => month.value)

    // The current month is painted first…
    const first = viewModel.load()
    lands[0](monthBudgets)
    await first
    expect(viewModel.rows.value).toHaveLength(6)

    // …a second read of it is still on its way…
    const slow = viewModel.load()
    // …the screen moves to another month, which starts its own read…
    month.value = previous
    await vi.waitFor(() => expect(lands).toHaveLength(3))
    // …and only now the answer of the month the screen left lands.
    lands[1](monthBudgets)
    await slow

    // Nothing of the month the screen left stays under the new month's header (S3).
    expect(viewModel.rows.value).toEqual([])
    expect(viewModel.error.value).toBeNull()
  })

  it('F6 · the confirmation stays for a few seconds and then takes itself away', async () => {
    vi.useFakeTimers()
    try {
      const saved: Budget = { category: 'shopping', amount: 30000, spent: 0, percent: 0, level: 'normal' }
      vi.mocked(saveBudget).mockResolvedValue(saved)
      const { viewModel } = await loaded()
      viewModel.openDialog('shopping')
      viewModel.amount.value = '300,00'

      await viewModel.save()
      expect(viewModel.confirmation.value).toBe(BUDGET_SAVED)

      vi.advanceTimersByTime(3999)
      expect(viewModel.confirmation.value).toBe(BUDGET_SAVED)

      vi.advanceTimersByTime(1)
      expect(viewModel.confirmation.value).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('follows the month of the analysis: another month reloads and closes the dialog', async () => {
    const { viewModel, month } = await loaded()
    viewModel.openDialog('food')
    vi.mocked(getBudgets).mockResolvedValue({ ...monthBudgets, month: previous, editable: false })

    month.value = previous
    await nextTick()
    await vi.waitFor(() => expect(getBudgets).toHaveBeenCalledWith(previous))

    expect(viewModel.isDialogOpen.value).toBe(false)
    expect(viewModel.editable.value).toBe(false)
  })
})
