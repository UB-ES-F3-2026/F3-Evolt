<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { Check } from '@lucide/vue'
import type { RouteLocationRaw } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import UserRow from '@/components/UserRow.vue'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'
import { useConfirmPaymentViewModel } from '@/viewmodels/payments/useConfirmPaymentViewModel'

const props = defineProps<{
  to?: string
  amount?: string
  concept?: string
  currency?: string
  source?: string
}>()

// The mockup (US-28-confirmar-subcompte) goes back to «Enviar» with the same
// recipient; without one there is nothing to send again, so fall back to the
// recipients list. Both links are addressed by named route, so vue-router
// encodes the query (a `to` with &, # or a space survives the round trip)
// instead of interpolating the raw value into a path. The label must name the
// destination the link really goes to: AppShell's default «← Inici» would lie
// about `/pagaments`, which is the recipients list.
const backTo = computed<RouteLocationRaw>(() =>
  props.to ? { name: 'send-payment', query: { to: props.to } } : { name: 'payments' },
)
const backLabel = computed(() => (props.to ? '← Enviar' : '← Destinataris'))

const {
  recipient,
  amount,
  amountText,
  currency,
  chargeLabel,
  chargeText,
  originLabel,
  originText,
  rateLabel,
  rateText,
  commissionLabel,
  commissionText,
  isCommissionFree,
  premiumNote,
  totalLabel,
  totalText,
  originBalanceLabel,
  originBalanceText,
  insufficientMessage,
  concept,
  balance,
  isLoading,
  loadError,
  isRecipientMissing,
  isSubmitting,
  submitError,
  confirmation,
  canConfirm,
  load,
  confirm,
} = useConfirmPaymentViewModel({
  to: props.to,
  amount: props.amount,
  concept: props.concept,
  currency: props.currency,
  source: props.source,
})
const { isHidden } = useBalanceVisibility()

onMounted(load)
</script>

<template>
  <AppShell title="Confirmar" back :back-to="backTo" :back-label="backLabel">
    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="loadError" class="card">
      <ErrorState :message="loadError" :retryable="!isRecipientMissing" @retry="load" />
      <router-link v-if="isRecipientMissing" :to="{ name: 'payments' }" class="choose-again">
        Torna a triar el destinatari
      </router-link>
    </section>

    <!-- The success is a state of this screen, not a route, with no button
         (mockups US-14-exit-tic-verd and US-28-exit). -->
    <section v-else-if="confirmation" class="card success" role="status">
      <span class="tick"><Check :size="40" /></span>
      <p class="success-text">{{ confirmation }}</p>
      <!-- The origin's balance: the sub-account's (US-28 criteri 6) or, paid from the
           euros, the euro balance the answer brings (US-42 AC-4). -->
      <p v-if="originBalanceText" class="success-balance">{{ originBalanceLabel }}: {{ originBalanceText }}</p>
      <p v-else-if="balance !== null" class="success-balance">
        Saldo disponible: <MoneyAmount :cents="balance" :hidden="isHidden" />
      </p>
    </section>

    <template v-else-if="recipient">
      <section class="card">
        <dl class="summary">
          <div class="row">
            <dt>Destinatari</dt>
            <dd>
              <ul class="recipient"><UserRow :user="recipient" /></ul>
            </dd>
          </div>
          <div class="row">
            <dt>Import</dt>
            <dd class="amount">
              <MoneyAmount v-if="currency === null" :cents="amount" />
              <template v-else>{{ amountText }}</template>
            </dd>
          </div>
          <div v-if="concept" class="row">
            <dt>Concepte</dt>
            <dd class="strong">{{ concept }}</dd>
          </div>
          <!-- A payment in a currency is charged from its own sub-account, with no
               conversion and no commission (US-28 criteri 3, mockup US-28-confirmar-subcompte). -->
          <div v-if="chargeText !== null" class="row">
            <dt>{{ chargeLabel }}</dt>
            <dd class="strong">{{ chargeText }}</dd>
          </div>
          <div v-if="originText !== null" class="row">
            <dt>{{ originLabel }}</dt>
            <dd class="strong">{{ originText }}</dd>
          </div>
          <!-- Paid from the euros (US-42 AC-1, mockups US-42-confirmar-euros and
               US-42-confirmar-euros-premium): es cobra de → tipus de canvi → comissió →
               nota del premium → «Se't descomptaran». -->
          <div v-if="rateText !== null" class="row">
            <dt>{{ rateLabel }}</dt>
            <dd class="strong">{{ rateText }}</dd>
          </div>
          <div v-if="commissionText !== null" class="row">
            <dt>{{ commissionLabel }}</dt>
            <dd class="strong commission" :class="{ free: isCommissionFree }">{{ commissionText }}</dd>
          </div>
          <div v-if="premiumNote !== null" class="note-row">
            <!-- dl only admits dt/dd (or div-wrapped dt/dd groups): the note is the dd
                 of a hidden dt so the summary stays valid HTML. -->
            <dt class="visually-hidden">Nota</dt>
            <dd class="premium-note">{{ premiumNote }}</dd>
          </div>
          <div v-if="totalText !== null" class="row">
            <dt>{{ totalLabel }}</dt>
            <dd class="strong">{{ totalText }}</dd>
          </div>
          <div v-if="currency === null && balance !== null" class="row">
            <dt>Saldo disponible</dt>
            <dd class="strong"><MoneyAmount :cents="balance" :hidden="isHidden" /></dd>
          </div>
        </dl>
      </section>

      <button type="button" class="button" :disabled="!canConfirm" @click="confirm">
        {{ isSubmitting ? 'Enviant…' : 'Confirmar enviament' }}
      </button>
      <!-- The quote reported no origin able to pay (§21.2): the contract's message and
           nothing to confirm. It cannot coincide with a send error, which needs a send. -->
      <p v-if="insufficientMessage !== null" class="error" role="alert">{{ insufficientMessage }}</p>
      <p v-if="submitError" class="error" role="alert">{{ submitError }}</p>
      <router-link v-if="isRecipientMissing" :to="{ name: 'payments' }" class="choose-again">
        Torna a triar el destinatari
      </router-link>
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

.row + .row,
.row + .note-row,
.note-row + .row {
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

/* The commission is money leaving the account, so red; a premium client pays none. */
.commission {
  color: var(--color-expense);
}

.commission.free {
  color: var(--color-income-text);
}

.note-row {
  padding: 0.5rem 0;
}

.premium-note {
  margin: 0;
  color: var(--color-muted);
  font-size: 0.875rem;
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

.choose-again {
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
