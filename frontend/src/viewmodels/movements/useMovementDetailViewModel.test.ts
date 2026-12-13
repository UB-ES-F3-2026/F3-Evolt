import { beforeEach, describe, expect, it, vi } from 'vitest'
import { messageForCode } from '@/models/errorMessages'
import { formatSignedCents } from '@/models/money'
import type { MovementDetail } from '@/models/movement'
import { saveFile } from '@/services/movements/fileDownload'
import { getMovement, setMovementCategory } from '@/services/movementsService'
import { makeReceiptPdf } from '@/services/movements/receiptPdf'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'
import { useMovementDetailViewModel } from './useMovementDetailViewModel'

vi.mock('@/services/movementsService', () => ({ getMovement: vi.fn(), setMovementCategory: vi.fn() }))
vi.mock('@/services/movements/receiptPdf', () => ({ makeReceiptPdf: vi.fn() }))
vi.mock('@/services/movements/fileDownload', () => ({ saveFile: vi.fn() }))

const bizum: MovementDetail = {
  id: 'mov-29',
  amount: 1000,
  concept: 'Bizum enviat',
  date: '2026-11-01T18:42:00+01:00',
  type: 'expense',
  icon: 'transfer',
  category: 'other',
  commission: null,
  fx: null,
  counterparty: 'Núria Soler',
  status: 'completed',
  reference: 'EVT-000029',
}

// The four rows the receipt has always had (US-11): pinned apart from the detail rows, which add «Categoria».
const RECEIPT_ROWS = [
  { label: 'Data i hora', value: '1/11/2026, 18:42' },
  { label: 'Estat', value: 'Completat' },
  { label: 'Contrapart', value: 'Núria Soler' },
  { label: 'Referència', value: 'EVT-000029' },
]

beforeEach(() => {
  vi.mocked(getMovement).mockReset()
  vi.mocked(setMovementCategory).mockReset()
  vi.mocked(makeReceiptPdf).mockReset()
  vi.mocked(saveFile).mockReset()
})

describe('useMovementDetailViewModel', () => {
  it('starts loading, with nothing to show', () => {
    const viewModel = useMovementDetailViewModel('mov-29')

    expect(viewModel.isLoading.value).toBe(true)
    expect(viewModel.detailRows.value).toEqual([])
  })

  it('shows the date, the status, the counterparty, the category and the reference in rows (DP-01)', async () => {
    vi.mocked(getMovement).mockResolvedValue(bizum)
    const viewModel = useMovementDetailViewModel('mov-29')

    await viewModel.load()

    expect(vi.mocked(getMovement)).toHaveBeenCalledWith('mov-29')
    expect(viewModel.isLoading.value).toBe(false)
    expect(viewModel.isIncome.value).toBe(false)
    expect(viewModel.detailRows.value).toEqual([
      { label: 'Data i hora', value: '1/11/2026, 18:42' },
      { label: 'Estat', value: 'Completat' },
      { label: 'Contrapart', value: 'Núria Soler' },
      { label: 'Categoria', value: 'Altres', isCategory: true },
      { label: 'Referència', value: 'EVT-000029' },
    ])
  })

  it('shows a pending movement without counterparty with a dash (DP-02)', async () => {
    vi.mocked(getMovement).mockResolvedValue({ ...bizum, status: 'pending', counterparty: null })
    const viewModel = useMovementDetailViewModel('mov-30')

    await viewModel.load()

    expect(viewModel.detailRows.value).toContainEqual({ label: 'Estat', value: 'Pendent' })
    expect(viewModel.detailRows.value).toContainEqual({ label: 'Contrapart', value: '—' })
  })

  it('knows an income (DP-03)', async () => {
    vi.mocked(getMovement).mockResolvedValue({ ...bizum, type: 'income' })
    const viewModel = useMovementDetailViewModel('mov-24')

    await viewModel.load()

    expect(viewModel.isIncome.value).toBe(true)
  })

  it('says the movement does not exist, and does not offer to try again', async () => {
    vi.mocked(getMovement).mockRejectedValue({ code: 'MOVEMENT_NOT_FOUND', message: 'x' })
    const viewModel = useMovementDetailViewModel('mov-99')

    await viewModel.load()

    expect(viewModel.error.value).toBe(messageForCode('MOVEMENT_NOT_FOUND'))
    expect(viewModel.canRetry.value).toBe(false)
    expect(viewModel.movement.value).toBeNull()
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('offers to try again after any other failure, and a retry can recover', async () => {
    vi.mocked(getMovement).mockRejectedValueOnce({ code: 'NETWORK_ERROR', message: 'x' })
    const viewModel = useMovementDetailViewModel('mov-29')

    await viewModel.load()

    expect(viewModel.error.value).toBe(messageForCode('NETWORK_ERROR'))
    expect(viewModel.canRetry.value).toBe(true)

    vi.mocked(getMovement).mockResolvedValueOnce(bizum)
    await viewModel.load()

    expect(viewModel.error.value).toBeNull()
    expect(viewModel.movement.value).toEqual(bizum)
  })
})

describe('the category (US-33)', () => {
  const salary: MovementDetail = { ...bizum, type: 'income', category: null }

  async function loadedWith(movement: MovementDetail) {
    vi.mocked(getMovement).mockResolvedValue(movement)
    const viewModel = useMovementDetailViewModel(movement.id)
    await viewModel.load()
    return viewModel
  }

  it('shows no category row for a movement without one (CTP-13)', async () => {
    const viewModel = await loadedWith(salary)

    expect(viewModel.detailRows.value).toEqual(RECEIPT_ROWS)
  })

  it('offers the six categories, without «Totes»', () => {
    const viewModel = useMovementDetailViewModel('mov-29')

    expect(viewModel.categoryOptions).toEqual([
      { value: 'food', label: 'Menjar' },
      { value: 'transport', label: 'Transport' },
      { value: 'shopping', label: 'Compres' },
      { value: 'home', label: 'Casa' },
      { value: 'leisure', label: 'Oci' },
      { value: 'other', label: 'Altres' },
    ])
  })

  it('opens and closes the picker', () => {
    const viewModel = useMovementDetailViewModel('mov-29')

    viewModel.toggleCategoryPicker()

    expect(viewModel.isCategoryPickerOpen.value).toBe(true)

    viewModel.toggleCategoryPicker()

    expect(viewModel.isCategoryPickerOpen.value).toBe(false)
  })

  it('saves the chosen category on the server, closes the picker and says so (CTP-04)', async () => {
    const viewModel = await loadedWith(bizum)
    vi.mocked(setMovementCategory).mockResolvedValue({ ...bizum, category: 'leisure' })
    viewModel.toggleCategoryPicker()

    await viewModel.selectCategory('leisure')

    expect(vi.mocked(setMovementCategory)).toHaveBeenCalledWith('mov-29', 'leisure')
    expect(viewModel.categoryNotice.value).toBe('Categoria desada.')
    expect(viewModel.categoryError.value).toBeNull()
    expect(viewModel.isCategoryPickerOpen.value).toBe(false)
    expect(viewModel.isSavingCategory.value).toBe(false)
    expect(viewModel.movement.value?.category).toBe('leisure')
    expect(viewModel.detailRows.value).toContainEqual({ label: 'Categoria', value: 'Oci', isCategory: true })
  })

  // §18.3 (P110): a hand-picked category reaches the server even when it is the one the
  // automatic rule would give, so «Categoria desada.» only tells the truth after the POST.
  it('saves the category that is already marked instead of a false confirmation', async () => {
    const viewModel = await loadedWith(bizum)
    vi.mocked(setMovementCategory).mockResolvedValue({ ...bizum, category: 'other' })
    viewModel.toggleCategoryPicker()

    await viewModel.selectCategory('other')

    expect(vi.mocked(setMovementCategory)).toHaveBeenCalledWith('mov-29', 'other')
    expect(viewModel.isCategoryPickerOpen.value).toBe(false)
    expect(viewModel.categoryNotice.value).toBe('Categoria desada.')
    expect(viewModel.categoryError.value).toBeNull()
    expect(viewModel.movement.value?.category).toBe('other')
  })

  it('does not say the category is saved when that save fails', async () => {
    const viewModel = await loadedWith(bizum)
    vi.mocked(setMovementCategory).mockRejectedValueOnce({ code: 'NETWORK_ERROR', message: 'x' })
    viewModel.toggleCategoryPicker()

    await viewModel.selectCategory('other')

    expect(vi.mocked(setMovementCategory)).toHaveBeenCalledWith('mov-29', 'other')
    expect(viewModel.categoryNotice.value).toBeNull()
    expect(viewModel.categoryError.value).toBe(messageForCode('NETWORK_ERROR'))
    expect(viewModel.isCategoryPickerOpen.value).toBe(true)
  })

  it('does nothing before the movement has loaded', async () => {
    await useMovementDetailViewModel('mov-29').selectCategory('leisure')

    expect(vi.mocked(setMovementCategory)).not.toHaveBeenCalled()
  })

  it('says the connection failed and keeps the old category and the picker open (CTP-05)', async () => {
    const viewModel = await loadedWith(bizum)
    vi.mocked(setMovementCategory).mockRejectedValue({ code: 'NETWORK_ERROR', message: 'x' })
    viewModel.toggleCategoryPicker()

    await viewModel.selectCategory('leisure')

    expect(viewModel.categoryError.value).toBe(messageForCode('NETWORK_ERROR'))
    expect(viewModel.movement.value?.category).toBe('other')
    expect(viewModel.categoryNotice.value).toBeNull()
    expect(viewModel.isCategoryPickerOpen.value).toBe(true)
    expect(viewModel.isSavingCategory.value).toBe(false)
  })

  // §18.10: only «no connection» gets its own text on this screen; every other code the
  // save can answer — including `MOVEMENT_NOT_FOUND` and `VALIDATION_ERROR` — reads as
  // «S'ha produït un error inesperat. Torna-ho a provar més tard.»
  it.each(['CATEGORY_NOT_ALLOWED', 'MOVEMENT_NOT_FOUND', 'VALIDATION_ERROR'] as const)(
    'says the unexpected error for %s, keeping the old category (CTP-06)',
    async (code) => {
      const viewModel = await loadedWith(bizum)
      viewModel.toggleCategoryPicker()
      vi.mocked(setMovementCategory).mockRejectedValueOnce({ code, message: 'x' })

      await viewModel.selectCategory('leisure')

      expect(viewModel.categoryError.value).toBe(messageForCode('INTERNAL_ERROR'))
      expect(viewModel.categoryNotice.value).toBeNull()
      expect(viewModel.movement.value?.category).toBe('other')
      expect(viewModel.isCategoryPickerOpen.value).toBe(true)
    },
  )

  it('does not bring an old message back when the picker opens again', async () => {
    const viewModel = await loadedWith(bizum)
    vi.mocked(setMovementCategory).mockRejectedValueOnce({ code: 'NETWORK_ERROR', message: 'x' })
    viewModel.toggleCategoryPicker()
    await viewModel.selectCategory('leisure')
    expect(viewModel.categoryError.value).toBe(messageForCode('NETWORK_ERROR'))

    viewModel.toggleCategoryPicker() // close
    viewModel.toggleCategoryPicker() // reopen

    expect(viewModel.categoryError.value).toBeNull()
    expect(viewModel.categoryNotice.value).toBeNull()
  })

  it('clears «Categoria desada.» when the picker opens again after a success', async () => {
    const viewModel = await loadedWith(bizum)
    vi.mocked(setMovementCategory).mockResolvedValue({ ...bizum, category: 'leisure' })
    viewModel.toggleCategoryPicker()
    await viewModel.selectCategory('leisure')
    expect(viewModel.categoryNotice.value).toBe('Categoria desada.')

    viewModel.toggleCategoryPicker() // reopen

    expect(viewModel.categoryNotice.value).toBeNull()
    expect(viewModel.categoryError.value).toBeNull()
  })

  it('does not start a second save while one is pending', async () => {
    const viewModel = await loadedWith(bizum)
    let resolveSave: ((movement: MovementDetail) => void) | undefined
    vi.mocked(setMovementCategory).mockImplementation(() => new Promise((resolve) => (resolveSave = resolve)))

    const first = viewModel.selectCategory('leisure')
    expect(viewModel.isSavingCategory.value).toBe(true)

    await viewModel.selectCategory('transport')
    resolveSave?.({ ...bizum, category: 'leisure' })
    await first

    expect(vi.mocked(setMovementCategory)).toHaveBeenCalledOnce()
    expect(viewModel.movement.value?.category).toBe('leisure')
    expect(viewModel.categoryNotice.value).toBe('Categoria desada.')
  })
})

describe('the receipt (DP-04, DP-09, DP-10)', () => {
  const pdf = new Blob(['%PDF-'], { type: 'application/pdf' })

  async function loaded(movement: MovementDetail = bizum) {
    vi.mocked(getMovement).mockResolvedValue(movement)
    const viewModel = useMovementDetailViewModel(movement.id)
    await viewModel.load()
    return viewModel
  }

  it('says exactly what the screen says, and saves the file with the reference in its name', async () => {
    vi.mocked(makeReceiptPdf).mockResolvedValue(pdf)
    const viewModel = await loaded()

    await viewModel.downloadReceipt()

    expect(vi.mocked(makeReceiptPdf)).toHaveBeenCalledWith({
      amount: formatSignedCents(1000, 'negative'),
      isIncome: false,
      concept: 'Bizum enviat',
      rows: RECEIPT_ROWS,
    })
    expect(vi.mocked(saveFile)).toHaveBeenCalledWith(pdf, 'justificant-EVT-000029.pdf')
    expect(viewModel.isMakingReceipt.value).toBe(false)
    expect(viewModel.receiptError.value).toBeNull()
  })

  it('leaves the category row out of the receipt, although the screen has it', async () => {
    vi.mocked(makeReceiptPdf).mockResolvedValue(pdf)
    const viewModel = await loaded()

    await viewModel.downloadReceipt()

    expect(vi.mocked(makeReceiptPdf).mock.calls[0][0].rows).not.toContainEqual(
      expect.objectContaining({ label: 'Categoria' }),
    )
  })

  it('puts «+» on the amount of an income', async () => {
    vi.mocked(makeReceiptPdf).mockResolvedValue(pdf)
    const viewModel = await loaded({ ...bizum, type: 'income' })

    await viewModel.downloadReceipt()

    expect(vi.mocked(makeReceiptPdf)).toHaveBeenCalledWith(
      expect.objectContaining({ amount: formatSignedCents(1000, 'positive'), isIncome: true }),
    )
  })

  it('keeps the real amount with the amounts hidden on screen', async () => {
    // PO decision: a receipt without the amount is no use, so the eye only masks the screen.
    const { isHidden, toggle } = useBalanceVisibility()
    toggle()
    expect(isHidden.value).toBe(true)
    try {
      vi.mocked(makeReceiptPdf).mockResolvedValue(pdf)
      const viewModel = await loaded()

      await viewModel.downloadReceipt()

      expect(vi.mocked(makeReceiptPdf)).toHaveBeenCalledWith(
        expect.objectContaining({ amount: formatSignedCents(1000, 'negative') }),
      )
    } finally {
      toggle()
    }
  })

  it('does not make two at once', async () => {
    vi.mocked(makeReceiptPdf).mockResolvedValue(pdf)
    const viewModel = await loaded()

    const first = viewModel.downloadReceipt()
    expect(viewModel.isMakingReceipt.value).toBe(true)
    await viewModel.downloadReceipt()
    await first

    expect(vi.mocked(makeReceiptPdf)).toHaveBeenCalledOnce()
  })

  it('says it failed and leaves the detail on screen; another try clears the error', async () => {
    vi.mocked(makeReceiptPdf).mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
    const viewModel = await loaded()

    await viewModel.downloadReceipt()

    expect(viewModel.receiptError.value).toBe(
      "No s'ha pogut generar el justificant. Recarrega la pàgina i torna-ho a provar.",
    )
    expect(viewModel.error.value).toBeNull()
    expect(viewModel.movement.value).toEqual(bizum)
    expect(vi.mocked(saveFile)).not.toHaveBeenCalled()

    vi.mocked(makeReceiptPdf).mockResolvedValueOnce(pdf)
    await viewModel.downloadReceipt()

    expect(viewModel.receiptError.value).toBeNull()
  })

  it('does nothing before the movement has loaded', async () => {
    await useMovementDetailViewModel('mov-29').downloadReceipt()

    expect(vi.mocked(makeReceiptPdf)).not.toHaveBeenCalled()
  })
})
