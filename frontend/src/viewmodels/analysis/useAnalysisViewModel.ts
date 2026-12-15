import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  categorySubLine,
  currentMadridMonth,
  monthLabel as formatMonthLabel,
  monthRange,
  monthsBefore,
  variationLine,
  type MonthAnalysis,
  type VariationKind,
} from '@/models/analysis'
import { toUserMessage } from '@/models/errorMessages'
import { CATEGORY_LABELS, type MovementCategory } from '@/models/movementCategory'
import { getAnalysis } from '@/services/analysis/analysisService'

export interface AnalysisRow {
  category: MovementCategory
  label: string
  /** Integer cents, so the View can paint it with MoneyAmount and mask it. */
  amount: number
  /** Percent of the widest bar, which is always 100. */
  barWidth: number
  subLine: string
}

export interface AnalysisTotal {
  /** Integer cents: MoneyAmount paints it, and masks it when the amounts are hidden. */
  amount: number
  text: string
  kind: VariationKind
}

/** «Anàlisi» screen (US-34): one month of expenses, its variation and a bar per category. */
export function useAnalysisViewModel() {
  const router = useRouter()
  const analysis = ref<MonthAnalysis | null>(null)
  const month = ref(currentMadridMonth())
  // Starts true so the empty state never flashes before the first answer.
  const isLoading = ref(true)
  const error = ref<string | null>(null)

  const isEmpty = computed(
    () => analysis.value !== null && analysis.value.categories.length === 0,
  )
  // The flags come from the API: it alone knows which months can be asked for.
  const canGoPrevious = computed(() => analysis.value !== null && !analysis.value.isOldestMonth)
  const canGoNext = computed(() => analysis.value !== null && !analysis.value.isCurrentMonth)
  const monthLabel = computed(() => formatMonthLabel(month.value))

  const rows = computed<AnalysisRow[]>(() => {
    const data = analysis.value
    if (data === null) return []
    // Only the bar width is derived (the biggest category fills it): the percents
    // and variations in the sub-line are the API's, never recomputed here.
    const maxAmount = Math.max(...data.categories.map((category) => category.amount))
    return data.categories.map((category) => ({
      category: category.category,
      label: CATEGORY_LABELS[category.category],
      amount: category.amount,
      barWidth: maxAmount === 0 ? 0 : (category.amount / maxAmount) * 100,
      subLine: categorySubLine(
        category.percentOfTotal,
        category.changePercent,
        data.previousMonth,
      ),
    }))
  })

  const totalLine = computed<AnalysisTotal | null>(() => {
    const data = analysis.value
    if (data === null) return null
    return {
      amount: data.total,
      ...variationLine(data.changePercent, data.previousMonth),
    }
  })

  async function load(): Promise<void> {
    isLoading.value = true
    error.value = null
    try {
      analysis.value = await getAnalysis(month.value)
    } catch (failure) {
      // The error replaces the data (AC8): a half-loaded month would lie.
      analysis.value = null
      error.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  function previousMonth(): void {
    if (!canGoPrevious.value || isLoading.value) return
    month.value = monthsBefore(month.value, 1)
    void load()
  }

  function nextMonth(): void {
    if (!canGoNext.value || isLoading.value) return
    month.value = monthsBefore(month.value, -1)
    void load()
  }

  /** AC5: a category opens «Moviments» filtered by that category and that month. */
  function selectCategory(category: MovementCategory): void {
    const data = analysis.value
    if (data === null) return
    const { from, to } = monthRange(data.month)
    void router.push({ name: 'movements', query: { category, from, to } })
  }

  return {
    analysis,
    month,
    isLoading,
    error,
    isEmpty,
    canGoPrevious,
    canGoNext,
    monthLabel,
    rows,
    totalLine,
    load,
    previousMonth,
    nextMonth,
    selectCategory,
  }
}
