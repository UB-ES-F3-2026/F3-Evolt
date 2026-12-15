<script setup lang="ts">
import MoneyAmount from '@/components/MoneyAmount.vue'
import ProgressBar from '@/components/ProgressBar.vue'
import type { BudgetRow as BudgetRowData } from '@/viewmodels/analysis/useBudgetsViewModel'

withDefaults(
  defineProps<{
    /** The category, its amounts, the bar and the line under it. */
    row: BudgetRowData
    /** Masks the amounts, like every other amount (T07.10); the percent stays. */
    hidden?: boolean
    /** «Afegir ›» only on the current month: the previous ones cannot be changed (AC8). */
    showAdd?: boolean
  }>(),
  { hidden: false, showAdd: false },
)
</script>

<template>
  <!-- The line itself paints and does not act: the card decides whether it is a button
       (current month) or plain text (previous months, US-35 criterion 8). -->
  <span class="budget-line">
    <span class="row-top">
      <span class="name">{{ row.label }}</span>
      <span v-if="row.hasBudget" class="amounts">
        <!-- When the amounts are masked their separators stay on screen but leave the
             accessibility tree, so the pair reads as «Import ocult» like every hidden
             amount instead of a bare «/ €». -->
        <MoneyAmount :cents="row.spentCents" :hidden="hidden" plain /><span
          :aria-hidden="hidden ? 'true' : undefined"
        > / </span><MoneyAmount :cents="row.amountCents" :hidden="hidden" plain /><span
          :aria-hidden="hidden ? 'true' : undefined"
        > €</span>
      </span>
      <span v-else-if="showAdd" class="add">Afegir ›</span>
    </span>

    <template v-if="row.hasBudget">
      <ProgressBar
        :percent="row.barWidth"
        :level="row.level"
        :label="`Pressupost de ${row.label}`"
        :value-text="row.barValueText"
      />
      <span class="subline">
        {{ row.subPrefix }} <MoneyAmount :cents="row.subAmount" :hidden="hidden" />
      </span>
    </template>
  </span>
</template>

<style scoped>
.budget-line {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
}

.row-top {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
}

.name {
  font-weight: 600;
}

.amounts {
  color: var(--color-text);
}

.add {
  color: var(--color-primary);
  font-size: 0.8125rem;
  font-weight: 700;
  white-space: nowrap;
}

.subline {
  color: var(--color-muted);
  font-size: 0.8125rem;
}
</style>
