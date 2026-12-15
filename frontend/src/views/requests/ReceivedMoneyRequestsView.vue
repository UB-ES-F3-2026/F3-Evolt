<script setup lang="ts">
import { onMounted } from 'vue'
import AppShell from '@/components/AppShell.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { formatDateTime } from '@/models/date'
import { MONEY_REQUEST_STATUS_LABELS } from '@/models/moneyRequest'
import { atUsername, displayName } from '@/models/user'
import { useReceivedMoneyRequestsViewModel } from '@/viewmodels/requests/useReceivedMoneyRequestsViewModel'

const {
  requests,
  isLoading,
  loadError,
  isEmpty,
  requestToReject,
  rejectMessage,
  isRejecting,
  rejectError,
  notice,
  alert,
  load,
  askToReject,
  keepRequest,
  confirmReject,
} = useReceivedMoneyRequestsViewModel()

// Every visit reads the list again: a request can arrive or expire while the screen is closed.
onMounted(load)
</script>

<template>
  <AppShell title="Sol·licituds rebudes" back>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="alert" class="alert" role="alert">{{ alert }}</p>

    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="loadError" class="card">
      <ErrorState :message="loadError" @retry="load" />
    </section>

    <section v-else-if="isEmpty" class="card">
      <EmptyState message="Encara no has rebut cap sol·licitud." />
    </section>

    <!-- «Pagar» (US-39) and, next to it, «Rebutjar» (US-40) go at the bottom of the pending cards only. -->
    <ul v-else class="requests">
      <li v-for="request in requests" :key="request.id" class="card request">
        <div class="top">
          <div class="who">
            <p class="name">{{ displayName(request.from) }}</p>
            <p class="muted">{{ atUsername(request.from) }}</p>
            <p class="muted">{{ request.concept }}</p>
            <time class="muted" :datetime="request.createdAt">{{ formatDateTime(request.createdAt) }}</time>
          </div>
          <div class="side">
            <MoneyAmount class="amount" :cents="request.amount" />
            <StatusBadge :tone="request.status" :label="MONEY_REQUEST_STATUS_LABELS[request.status]" />
          </div>
        </div>
        <div v-if="request.status === 'pending'" class="actions">
          <router-link :to="{ name: 'pay-money-request', params: { requestId: request.id } }" class="action pay">
            Pagar
          </router-link>
          <button type="button" class="action reject" @click="askToReject(request)">Rebutjar</button>
        </div>
      </li>
    </ul>

    <ConfirmDialog
      v-if="requestToReject"
      title="Rebutjar sol·licitud"
      :message="rejectMessage"
      cancel-label="Cancel·lar"
      confirm-label="Rebutjar"
      danger
      :busy="isRejecting"
      :error="rejectError"
      @cancel="keepRequest"
      @confirm="confirmReject"
    />
  </AppShell>
</template>

<style scoped>
/* On the left, over the list, as in the mockup US-40-sollicitud-rebutjada. */
.notice,
.alert {
  margin: 0 0 0.75rem;
  font-weight: 700;
}

.notice {
  color: var(--color-income-text);
}

.alert {
  color: var(--color-error);
}

.requests {
  margin: 0;
  padding: 0;
  list-style: none;
}

.card {
  margin-bottom: 0.75rem;
  padding: 1rem 1.25rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.top {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
}

.who {
  min-width: 0;
}

.name,
.muted {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.muted {
  display: block;
  font-size: 0.875rem;
  color: var(--color-muted);
}

.side {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.5rem;
}

.amount {
  font-weight: 700;
}

.actions {
  display: flex;
  gap: 0.625rem;
  margin-top: 0.875rem;
}

.action {
  flex: 1;
  padding: 0.625rem;
  border: 1px solid transparent;
  border-radius: var(--radius);
  font-weight: 600;
  text-align: center;
  text-decoration: none;
}

.action.pay {
  background: var(--color-primary);
  color: var(--color-surface);
}

/* White with a red label, next to the lila «Pagar» (mockup US-40-rebutjar-confirmacio). */
.action.reject {
  border-color: var(--color-border);
  background: var(--color-surface);
  color: var(--color-error);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
</style>
