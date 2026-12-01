<script setup lang="ts">
import { onMounted } from 'vue'
import { Check } from '@lucide/vue'
import AppShell from '@/components/AppShell.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import UserRow from '@/components/UserRow.vue'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'
import { usePayMoneyRequestViewModel } from '@/viewmodels/requests/usePayMoneyRequestViewModel'

const props = defineProps<{ requestId: string }>()

const {
  request,
  balance,
  isLoading,
  loadError,
  isNotPending,
  isSubmitting,
  submitError,
  blocker,
  blockerMessage,
  confirmation,
  canConfirm,
  load,
  confirm,
  addMoney,
} = usePayMoneyRequestViewModel(props.requestId)
const { isHidden } = useBalanceVisibility()

onMounted(load)
</script>

<template>
  <!-- «Confirmar» of US-14, opened from «Sol·licituds rebudes» (mockup US-39-pagar-confirmar). -->
  <AppShell title="Confirmar" back back-to="/requests/received" back-label="← Rebudes">
    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="loadError" class="card">
      <ErrorState :message="loadError" :retryable="!isNotPending" @retry="load" />
      <router-link v-if="isNotPending" :to="{ name: 'received-money-requests' }" class="back-to-list">
        Torna a les sol·licituds rebudes
      </router-link>
    </section>

    <!-- The success is a state of this screen, as in US-14 (mockup US-39-pagament-fet). -->
    <section v-else-if="confirmation" class="card success" role="status">
      <span class="tick"><Check :size="40" /></span>
      <p class="success-text">{{ confirmation }}</p>
      <p v-if="balance !== null" class="success-balance">
        Saldo disponible: <MoneyAmount :cents="balance" :hidden="isHidden" />
      </p>
    </section>

    <template v-else-if="request">
      <!-- Everything comes from the request and cannot be changed (US-39, criterion 1). -->
      <section class="card">
        <dl class="summary">
          <div class="row">
            <dt>Destinatari</dt>
            <dd>
              <ul class="recipient"><UserRow :user="request.from" /></ul>
            </dd>
          </div>
          <div class="row">
            <dt>Import</dt>
            <dd class="amount"><MoneyAmount :cents="request.amount" /></dd>
          </div>
          <div class="row">
            <dt>Concepte</dt>
            <dd class="strong">{{ request.concept }}</dd>
          </div>
          <div v-if="balance !== null" class="row">
            <dt>Saldo disponible</dt>
            <dd><MoneyAmount :cents="balance" :hidden="isHidden" /></dd>
          </div>
        </dl>
      </section>

      <p v-if="blockerMessage" class="blocker" role="alert">{{ blockerMessage }}</p>
      <!-- Without enough money, «Afegir diners» takes the place of «Confirmar enviament» (mockup US-39-sense-saldo). -->
      <button v-if="blocker === 'balance'" type="button" class="button" @click="addMoney">Afegir diners</button>
      <button v-else type="button" class="button" :disabled="!canConfirm" @click="confirm">
        {{ isSubmitting ? 'Enviant…' : 'Confirmar enviament' }}
      </button>
      <p v-if="submitError" class="error" role="alert">{{ submitError }}</p>
    </template>
  </AppShell>
</template>

<style scoped>
.card {
  display: flex;
  flex-direction: column;
  margin-bottom: 0.75rem;
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 0.5rem 1.25rem;
}

.summary {
  margin: 0;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.75rem 0;
}

.row + .row {
  border-top: 1px solid var(--color-border);
}

.row dt {
  color: var(--color-muted);
}

.row dd {
  margin: 0;
  min-width: 0;
  text-align: right;
}

.recipient {
  margin: 0;
  padding: 0;
}

.amount {
  font-size: 2rem;
  font-weight: 700;
}

.strong {
  font-weight: 600;
}

.button {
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

.button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.error {
  margin: 0.5rem 0 0;
  text-align: center;
  font-size: 0.875rem;
  color: var(--color-error);
}

.blocker {
  margin: 0.5rem 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-error);
}

.back-to-list {
  display: block;
  margin: 0.75rem auto 1rem;
  text-align: center;
  font-weight: 600;
}

.success {
  align-items: center;
  gap: 0.75rem;
  padding: 3rem 1.25rem;
  text-align: center;
}

.tick {
  display: grid;
  place-items: center;
  width: 4.5rem;
  height: 4.5rem;
  border-radius: 50%;
  background: var(--color-income);
  color: var(--color-surface);
}

.success-text {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.success-balance {
  margin: 0;
  color: var(--color-muted);
}
</style>
