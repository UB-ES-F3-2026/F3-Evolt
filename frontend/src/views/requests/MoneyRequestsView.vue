<script setup lang="ts">
import { onMounted } from 'vue'
import { Plus } from '@lucide/vue'
import AppShell from '@/components/AppShell.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import { formatDateTime } from '@/models/date'
import { formatCents } from '@/models/money'
import { MONEY_REQUEST_STATUS_LABELS } from '@/models/moneyRequest'
import { SPLIT_EXPENSE_STATUS_LABELS } from '@/models/splitExpense'
import { atUsername, displayName } from '@/models/user'
import { useMoneyRequestsViewModel } from '@/viewmodels/requests/useMoneyRequestsViewModel'

const {
  entries,
  isLoading,
  loadError,
  isEmpty,
  requestToCancel,
  isCancelling,
  notice,
  cancelError,
  load,
  askToCancel,
  keepRequest,
  confirmCancel,
} = useMoneyRequestsViewModel()

// Every visit reads the list again, so a new request shows first (US-15).
onMounted(load)
</script>

<template>
  <AppShell title="Sol·licituds enviades" back>
    <!-- «Demanar diners» lives here, not in Inici (PO decision in US-15). -->
    <router-link :to="{ name: 'new-money-request' }" class="ask">
      <Plus :size="20" />
      Demanar diners
    </router-link>

    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="cancelError" class="cancel-error" role="alert">{{ cancelError }}</p>

    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="loadError" class="card">
      <ErrorState :message="loadError" @retry="load" />
    </section>

    <section v-else-if="isEmpty" class="card">
      <EmptyState message="Encara no has enviat cap sol·licitud." />
    </section>

    <ul v-else class="requests">
      <template v-for="entry in entries" :key="entry.kind === 'split' ? entry.split.id : entry.request.id">
        <!-- A split expense is one card that opens its detail (US-31). -->
        <li v-if="entry.kind === 'split'" class="card request split">
          <router-link :to="{ name: 'split-expense', params: { splitId: entry.split.id } }" class="split-link">
            <div class="top">
              <div class="who">
                <p class="name">{{ entry.split.concept }}</p>
                <p class="muted">Despesa dividida · {{ entry.split.people }} persones</p>
                <p class="muted">{{ entry.split.paidCount }} de {{ entry.split.parts.length }} han pagat</p>
                <time class="muted" :datetime="entry.split.createdAt">{{ formatDateTime(entry.split.createdAt) }}</time>
                <p class="muted">Pendent: {{ formatCents(entry.split.pendingAmount) }}</p>
              </div>
              <div class="side">
                <MoneyAmount class="amount" :cents="entry.split.total" />
                <span class="status" :class="`split-${entry.split.status}`">
                  {{ SPLIT_EXPENSE_STATUS_LABELS[entry.split.status] }}
                </span>
              </div>
            </div>
          </router-link>
        </li>
        <li v-else class="card request">
          <div class="top">
            <div class="who">
              <p class="name">{{ displayName(entry.request.to) }}</p>
              <p class="muted">{{ atUsername(entry.request.to) }}</p>
              <p class="muted">{{ entry.request.concept }}</p>
              <time class="muted" :datetime="entry.request.createdAt">{{ formatDateTime(entry.request.createdAt) }}</time>
            </div>
            <div class="side">
              <MoneyAmount class="amount" :cents="entry.request.amount" />
              <span class="status" :class="entry.request.status">{{ MONEY_REQUEST_STATUS_LABELS[entry.request.status] }}</span>
            </div>
          </div>
          <!-- Only a pending request can be cancelled (US-15). -->
          <button
            v-if="entry.request.status === 'pending'"
            type="button"
            class="cancel"
            @click="askToCancel(entry.request)"
          >
            Cancel·lar
          </button>
        </li>
      </template>
    </ul>

    <ConfirmDialog
      v-if="requestToCancel"
      title="Cancel·lar sol·licitud"
      message="Segur que vols cancel·lar aquesta sol·licitud?"
      cancel-label="Cancel·lar"
      confirm-label="Confirmar"
      danger
      :busy="isCancelling"
      @cancel="keepRequest"
      @confirm="confirmCancel"
    />
  </AppShell>
</template>

<style scoped>
.ask {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  margin-bottom: 1rem;
  padding: 0.875rem;
  border-radius: var(--radius);
  background: var(--color-primary);
  color: var(--color-surface);
  font-weight: 600;
}

.notice,
.cancel-error {
  margin: 0 0 0.75rem;
  font-weight: 600;
  text-align: center;
}

.notice {
  color: var(--color-income-text);
}

.cancel-error {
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

.status {
  padding: 0.125rem 0.625rem;
  border-radius: 999px;
  background: var(--color-border);
  font-size: 0.8125rem;
  font-weight: 700;
}

.split-link {
  display: block;
  color: inherit;
  text-decoration: none;
}

/* One request: the same colours as «Sol·licituds rebudes» (US-16), as in the mockups
   US-31-enviades and US-39-enviades-pagada. */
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

/* Yellow, green and grey, as in the mockup US-31-enviades (US-31). */
.status.split-pending {
  background: var(--color-status-pending-bg);
  color: var(--color-status-pending-text);
}

.status.split-completed {
  background: var(--color-status-paid-bg);
  color: var(--color-status-paid-text);
}

.status.split-closed {
  background: var(--color-status-expired-bg);
  color: var(--color-status-expired-text);
}

.cancel {
  width: 100%;
  margin-top: 1rem;
  padding: 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
</style>
