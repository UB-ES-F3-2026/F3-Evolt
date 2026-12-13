<script setup lang="ts">
import { onMounted } from 'vue'
import AppShell from '@/components/AppShell.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import { formatCents } from '@/models/money'
import { MONEY_REQUEST_STATUS_LABELS } from '@/models/moneyRequest'
import { displayName, initials } from '@/models/user'
import { useSplitExpenseDetailViewModel } from '@/viewmodels/requests/useSplitExpenseDetailViewModel'

const props = defineProps<{ splitId: string }>()

const { split, isLoading, loadError, paidOf, resendingUserId, notice, resendError, load, resend, canResend } =
  useSplitExpenseDetailViewModel(props.splitId)

// Every visit reads it again, so a part paid meanwhile shows (US-31, criterion 5).
onMounted(load)
</script>

<template>
  <AppShell :title="split?.concept ?? 'Despesa dividida'" back back-to="/requests" back-label="← Sol·licituds">
    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="loadError || split === null" class="card">
      <ErrorState :message="loadError ?? ''" @retry="load" />
    </section>

    <template v-else>
      <p v-if="notice" class="notice" role="status">{{ notice }}</p>

      <section class="card summary">
        <p class="label">Total</p>
        <MoneyAmount class="total" :cents="split.total" />
        <p class="muted">{{ paidOf }} · Pendent: {{ formatCents(split.pendingAmount) }}</p>
      </section>

      <ul class="card parts">
        <li v-for="part in split.parts" :key="part.to.id" class="part">
          <span class="avatar" aria-hidden="true">{{ initials(part.to) }}</span>
          <span class="who">
            <span class="name">{{ displayName(part.to) }}</span>
            <MoneyAmount class="muted" :cents="part.amount" />
          </span>
          <span class="side">
            <span class="status" :class="part.status">{{ MONEY_REQUEST_STATUS_LABELS[part.status] }}</span>
            <!-- Only a rejected or expired part can be sent again (US-31, criterion 4). -->
            <button
              v-if="canResend(part)"
              type="button"
              class="resend"
              :disabled="resendingUserId !== null"
              @click="resend(part)"
            >
              {{ resendingUserId === part.to.id ? 'Enviant…' : 'Tornar a enviar' }}
            </button>
          </span>
          <p v-if="resendError?.userId === part.to.id" class="error" role="alert">{{ resendError.message }}</p>
        </li>
      </ul>
    </template>
  </AppShell>
</template>

<style scoped>
.card {
  margin: 0 0 0.75rem;
  padding: 1rem 1.25rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.notice {
  margin: 0 0 0.75rem;
  color: var(--color-income-text);
  font-weight: 600;
}

.summary {
  text-align: center;
}

.label,
.muted {
  margin: 0;
  color: var(--color-muted);
  font-size: 0.875rem;
}

.total {
  display: block;
  margin: 0.25rem 0;
  font-size: 2rem;
  font-weight: 700;
}

.parts {
  list-style: none;
}

.part {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  padding: 0.625rem 0;
}

.avatar {
  display: grid;
  flex: none;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  background: var(--color-bg);
  color: var(--color-primary);
  font-size: 0.875rem;
  font-weight: 700;
}

.who {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.5rem;
}

.status {
  padding: 0.125rem 0.625rem;
  border-radius: 999px;
  font-size: 0.8125rem;
  font-weight: 700;
}

/* The colours of the mockup US-31-detall: yellow, green, red and grey (US-31). */
.status.pending {
  background: var(--color-status-pending-bg);
  color: var(--color-status-pending-text);
}

.status.paid {
  background: var(--color-status-paid-bg);
  color: var(--color-status-paid-text);
}

.status.rejected {
  background: var(--color-status-rejected-bg);
  color: var(--color-status-rejected-text);
}

.status.expired {
  background: var(--color-status-expired-bg);
  color: var(--color-status-expired-text);
}

.resend {
  padding: 0.375rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.resend:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.error {
  flex-basis: 100%;
  margin: 0;
  color: var(--color-error);
  font-size: 0.875rem;
  text-align: right;
}
</style>
