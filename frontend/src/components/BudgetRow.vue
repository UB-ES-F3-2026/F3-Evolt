<script setup lang="ts">
import MoneyAmount from '@/components/MoneyAmount.vue'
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
      <template v-if="row.hasBudget">
        <span v-if="hidden" class="amounts" role="img" aria-label="Import ocult">•••• / ••••</span>
        <span v-else class="amounts">{{ row.amountsText }}</span>
      </template>
      <span v-else-if="showAdd" class="add">Afegir ›</span>
    </span>

    <template v-if="row.hasBudget">
      <span
        class="progress"
        role="progressbar"
        :aria-label="`Pressupost de ${row.label}`"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="row.barWidth"
      >
        <!-- The level is the backend's: purple, orange from 80 % and red when exceeded. -->
        <span class="fill" :class="row.level" :style="{ width: row.barWidth + '%' }"></span>
      </span>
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

.progress {
  display: block;
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--color-border);
}

.fill {
  display: block;
  height: 100%;
}

.fill.normal {
  background: var(--color-primary);
}

.fill.warning {
  background: var(--color-warning);
}

.fill.exceeded {
  background: var(--color-expense);
}

.subline {
  color: var(--color-muted);
  font-size: 0.8125rem;
}
</style>
