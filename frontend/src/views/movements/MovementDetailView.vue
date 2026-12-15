<script setup lang="ts">
import { onMounted } from 'vue'
import AppShell from '@/components/AppShell.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'
import { useGoBack } from '@/viewmodels/useGoBack'
import { useMovementDetailViewModel } from '@/viewmodels/movements/useMovementDetailViewModel'

const props = defineProps<{ movementId: string }>()

const {
  movement,
  detailRows,
  categoryOptions,
  isCategoryPickerOpen,
  isSavingCategory,
  categoryNotice,
  categoryError,
  toggleCategoryPicker,
  selectCategory,
  isIncome,
  isLoading,
  error,
  canRetry,
  isMakingReceipt,
  receiptError,
  load,
  downloadReceipt,
} = useMovementDetailViewModel(props.movementId)
const { isHidden } = useBalanceVisibility()
const goBack = useGoBack({ name: 'movements' })

onMounted(load)
</script>

<template>
  <AppShell title="Detall del moviment">
    <button type="button" class="back-link" @click="goBack">← Tornar</button>

    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="error" class="card">
      <ErrorState :message="error" :retryable="canRetry" @retry="load" />
    </section>

    <template v-else-if="movement">
      <section class="card summary">
        <MoneyAmount
          class="amount"
          :class="isIncome ? 'income' : 'expense'"
          :cents="movement.amount"
          :sign="isIncome ? 'positive' : 'negative'"
          :hidden="isHidden"
        />
        <p class="concept">{{ movement.concept }}</p>
      </section>

      <section class="card">
        <dl class="rows">
          <div v-for="row in detailRows" :key="row.label" class="row">
            <dt>{{ row.label }}</dt>
            <dd>
              <button
                v-if="row.isCategory"
                type="button"
                class="category-button"
                :disabled="isSavingCategory"
                @click="toggleCategoryPicker"
              >
                {{ row.value }} ▾
              </button>
              <template v-else>{{ row.value }}</template>
            </dd>
          </div>
        </dl>
      </section>

      <section
        v-if="isCategoryPickerOpen"
        class="card category-picker"
        aria-label="Canviar la categoria"
      >
        <button
          v-for="option in categoryOptions"
          :key="option.value"
          type="button"
          class="category-option"
          :class="{ selected: option.value === movement?.category }"
          :disabled="isSavingCategory"
          @click="selectCategory(option.value)"
        >
          {{ option.label }}<span v-if="option.value === movement?.category" aria-hidden="true"> ✓</span>
        </button>
      </section>

      <p v-if="categoryNotice" class="notice" role="status">{{ categoryNotice }}</p>
      <p v-if="categoryError" class="category-error" role="alert">{{ categoryError }}</p>

      <button type="button" class="receipt-button" :disabled="isMakingReceipt" @click="downloadReceipt">
        {{ isMakingReceipt ? 'Generant…' : 'Descarregar justificant' }}
      </button>
      <p v-if="receiptError" class="receipt-error" role="alert">{{ receiptError }}</p>

      <router-link :to="{ name: 'report-movement', params: { movementId } }" class="report-link">
        Reportar un problema
      </router-link>
    </template>
  </AppShell>
</template>

<style scoped>
.back-link {
  display: inline-block;
  margin-bottom: 0.75rem;
  padding: 0;
  border: none;
  background: none;
  color: var(--color-primary);
  font: inherit;
  font-size: 0.875rem;
  cursor: pointer;
}

.card {
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1rem 1.25rem;
  margin-bottom: 1rem;
}

.summary {
  text-align: center;
}

.amount {
  display: block;
  font-size: 2rem;
  font-weight: 700;
}

.income {
  color: var(--color-income-text);
}

.expense {
  color: var(--color-expense);
}

.concept {
  margin: 0.25rem 0 0;
  color: var(--color-muted);
  overflow-wrap: anywhere;
}

.rows {
  margin: 0;
}

.row {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.5rem 0;
}

.row dt {
  flex: none;
  color: var(--color-muted);
}

.row dd {
  margin: 0;
  font-weight: 600;
  text-align: right;
  overflow-wrap: anywhere;
}

.category-button {
  padding: 0;
  border: none;
  background: none;
  color: var(--color-primary);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.category-button:disabled {
  opacity: 0.6;
  cursor: default;
}

.category-picker {
  padding: 0;
  overflow: hidden;
}

.category-option {
  display: block;
  width: 100%;
  padding: 10px 14px;
  border: 0;
  border-top: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.category-option:first-child {
  border-top: 0;
}

.category-option.selected {
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  color: var(--color-primary);
  font-weight: 600;
}

.category-option:disabled {
  opacity: 0.6;
  cursor: default;
}

.notice {
  margin: 0 0 1rem;
  font-weight: 600;
  text-align: center;
  color: var(--color-income-text);
}

.category-error {
  margin: 0 0 1rem;
  font-weight: 600;
  text-align: center;
  color: var(--color-error);
}

.receipt-button {
  display: block;
  width: 100%;
  padding: 0.75rem;
  border: none;
  border-radius: var(--radius);
  background: var(--color-primary);
  color: var(--color-surface);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.receipt-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.receipt-error {
  margin: 0.5rem 0 0;
  font-size: 0.875rem;
  color: var(--color-error);
}

.report-link {
  display: block;
  padding: 0.5rem;
  font-size: 0.875rem;
  text-align: center;
}
</style>
