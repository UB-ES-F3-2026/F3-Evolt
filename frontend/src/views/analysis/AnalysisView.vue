<script setup lang="ts">
import { onMounted } from 'vue'
import AppShell from '@/components/AppShell.vue'
import BudgetDialog from '@/components/BudgetDialog.vue'
import BudgetRow from '@/components/BudgetRow.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import { useAnalysisViewModel } from '@/viewmodels/analysis/useAnalysisViewModel'
import { useBudgetsViewModel } from '@/viewmodels/analysis/useBudgetsViewModel'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'

const {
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
} = useAnalysisViewModel()

// The budgets card follows the month of the analysis (US-35): the getter is the one
// the header changes, so both sections always show the same month.
const {
  isLoading: budgetsLoading,
  error: budgetsError,
  confirmation: budgetConfirmation,
  editable: budgetEditable,
  rows: budgetRows,
  isDialogOpen: isBudgetDialogOpen,
  dialogTitle: budgetDialogTitle,
  dialogHasBudget: budgetDialogHasBudget,
  amount: budgetAmount,
  amountError: budgetAmountError,
  canSave: budgetCanSave,
  isSaving: budgetSaving,
  dialogError: budgetDialogError,
  load: loadBudgets,
  openDialog: openBudgetDialog,
  closeDialog: closeBudgetDialog,
  save: saveBudget,
  remove: removeBudget,
} = useBudgetsViewModel(() => month.value)

const { isHidden } = useBalanceVisibility()

onMounted(() => {
  void load()
  void loadBudgets()
})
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
            :disabled="!canGoPrevious"
            @click="previousMonth"
          >
            ‹
          </button>
          <span class="month-name">{{ monthLabel }}</span>
          <button
            type="button"
            class="arrow"
            aria-label="Mes següent"
            :disabled="!canGoNext"
            @click="nextMonth"
          >
            ›
          </button>
        </div>
        <div v-if="!isEmpty && totalLine" class="total">
          <span class="muted">Total gastat</span>
          <div class="big"><MoneyAmount :cents="totalLine.amount" :hidden="isHidden" /></div>
          <span class="variation" :class="totalLine.kind">{{ totalLine.text }}</span>
        </div>
      </section>

      <EmptyState v-if="isEmpty" message="Aquest mes encara no tens despeses." />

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
          <span class="subline">{{ row.subLine }}</span>
        </button>
      </section>

      <!-- US-35: under the chart, the budgets of the same month (docs/api.md §18.6). -->
      <section class="card budgets">
        <h2 class="budgets-title">Pressupostos del mes</h2>

        <LoadingIndicator v-if="budgetsLoading" inline />
        <ErrorState v-else-if="budgetsError" :message="budgetsError" inline @retry="loadBudgets" />

        <template v-else>
          <p v-if="budgetConfirmation" class="confirmation" role="status">{{ budgetConfirmation }}</p>
          <ul class="budget-list">
            <li v-for="row in budgetRows" :key="row.category">
              <!-- Only the current month can be changed (AC8): the previous ones paint the row only. -->
              <button
                v-if="budgetEditable"
                type="button"
                class="budget-hit"
                @click="openBudgetDialog(row.category)"
              >
                <BudgetRow :row="row" :hidden="isHidden" show-add />
              </button>
              <div v-else class="budget-static">
                <BudgetRow :row="row" :hidden="isHidden" />
              </div>
            </li>
          </ul>
        </template>
      </section>

      <BudgetDialog
        v-if="isBudgetDialogOpen"
        v-model="budgetAmount"
        :title="budgetDialogTitle"
        :has-budget="budgetDialogHasBudget"
        :amount-error="budgetAmountError"
        :can-save="budgetCanSave"
        :busy="budgetSaving"
        :error="budgetDialogError"
        @save="saveBudget"
        @remove="removeBudget"
        @cancel="closeBudgetDialog"
      />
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
  /* A button centres (or, in Chrome, left-aligns) its content by default: the row
     stretches to the card, as the mockup draws it, instead of hugging its text. */
  align-items: stretch;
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
}

.name {
  font-weight: 600;
}

.progress {
  display: block;
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--color-border);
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

/* «Pressupostos del mes» (US-35): the label of the mockup over one row per category. */
.budgets-title {
  margin: 0;
  color: var(--color-muted);
  font-size: 0.8125rem;
  font-weight: 700;
}

/* The dark green of «Objectiu assolit»: the income green does not reach 4.5:1 at this size. */
.confirmation {
  margin: 0.5rem 0 0;
  color: var(--color-goal-badge-text);
  font-size: 0.875rem;
  font-weight: 600;
}

.budget-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.budget-hit,
.budget-static {
  display: block;
  width: 100%;
  padding: 0.5rem 0;
}

.budget-hit {
  border: none;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.budget-hit:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}
</style>
