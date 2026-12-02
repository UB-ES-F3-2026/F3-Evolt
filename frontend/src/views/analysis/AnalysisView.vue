<script setup lang="ts">
import { onMounted } from 'vue'
import AppShell from '@/components/AppShell.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import { useAnalysisViewModel } from '@/viewmodels/analysis/useAnalysisViewModel'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'

const {
  analysis,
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
} = useAnalysisViewModel()
const { isHidden } = useBalanceVisibility()

onMounted(load)
</script>

<template>
  <AppShell title="Anàlisi" back>
    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="error" class="card">
      <ErrorState :message="error" @retry="load" />
    </section>

    <template v-else-if="analysis">
      <section class="card">
        <div class="month-row">
          <button
            type="button"
            class="arrow"
            aria-label="Mes anterior"
            :disabled="!canGoPrevious || isLoading"
            @click="previousMonth"
          >
            ‹
          </button>
          <span class="month-name">{{ monthLabel }}</span>
          <button
            type="button"
            class="arrow"
            aria-label="Mes següent"
            :disabled="!canGoNext || isLoading"
            @click="nextMonth"
          >
            ›
          </button>
        </div>
        <div v-if="!isEmpty && totalLine" class="total">
          <span class="muted">Total gastat</span>
          <div class="big"><MoneyAmount :cents="totalLine.amount" :hidden="isHidden" /></div>
          <span class="variation" :class="totalLine.kind">{{ isHidden ? '••••' : totalLine.text }}</span>
        </div>
      </section>

      <section v-if="isEmpty" class="card">
        <EmptyState message="Aquest mes encara no tens despeses." />
      </section>

      <!-- A future budgets card goes here as its own section (US-35, out of this story). -->
      <section v-else class="card chart">
        <button
          v-for="row in rows"
          :key="row.category"
          type="button"
          class="row"
          @click="selectCategory(row.category)"
        >
          <span class="row-top">
            <span class="name">{{ row.label }}</span>
            <MoneyAmount :cents="row.amount" :hidden="isHidden" />
          </span>
          <span class="progress"><span :style="{ width: row.barWidth + '%' }"></span></span>
          <span class="subline">{{ isHidden ? '••••' : row.subLine }}</span>
        </button>
      </section>
    </template>
  </AppShell>
</template>

<style scoped>
.card {
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1rem 1.25rem;
  margin-bottom: 1rem;
}

.month-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.arrow {
  padding: 0.25rem 0.5rem;
  border: none;
  background: none;
  color: var(--color-primary);
  font-size: 1.25rem;
  font-weight: 600;
  cursor: pointer;
}

.arrow:disabled {
  color: #cbd3e1;
  cursor: default;
}

.month-name {
  font-weight: 600;
}

.total {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  margin-top: 0.5rem;
  text-align: center;
}

.muted {
  color: var(--color-muted);
  font-size: 0.8125rem;
}

.big {
  font-size: 1.75rem;
  font-weight: 700;
}

.variation {
  font-size: 0.875rem;
}

.variation.more {
  color: var(--color-error);
}

/* Green of the mockup, «menys despesa» (US-34). */
.variation.less {
  color: var(--color-income);
}

.variation.same,
.variation.none {
  color: var(--color-muted);
}

.chart .row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding: 0.5rem 0;
  border: none;
  background: none;
  text-align: left;
  font: inherit;
  color: inherit;
  cursor: pointer;
}

.row-top {
  display: flex;
  justify-content: space-between;
  font-weight: 600;
}

.progress {
  display: block;
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: #e6ebf4;
}

.progress > span {
  display: block;
  height: 100%;
  background: var(--color-primary);
}

.subline {
  color: var(--color-muted);
  font-size: 0.8125rem;
}
</style>
