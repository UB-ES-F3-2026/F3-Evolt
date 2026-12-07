<script setup lang="ts">
import { nextTick, onMounted, useTemplateRef } from 'vue'

// «Pressupost de <categoria>» (US-35, criterion 3): the monthly amount in euros, «Desar»,
// «Cancel·lar» and, only when a budget exists, «Treure pressupost» in red. Like
// ConfirmDialog, Esc and a click on the backdrop cancel; the text of an answer stays
// under the buttons until the amount changes (criterion 9).
const props = withDefaults(
  defineProps<{
    title: string
    /** The dialog takes the budget back: it has one, so a way to remove it shows. */
    hasBudget: boolean
    /** Why the typed amount cannot be saved yet; null while it can. */
    amountError?: string | null
    /** The amount is a positive number: «Desar» is enabled (criterion 4). */
    canSave: boolean
    /** While the request runs: nothing closes the window and no button works. */
    busy?: boolean
    /** An answer of the server, in red under the buttons; the window stays open. */
    error?: string | null
  }>(),
  { amountError: null, busy: false, error: null },
)

const amount = defineModel<string>({ required: true })

const emit = defineEmits<{ save: []; remove: []; cancel: [] }>()

const amountInput = useTemplateRef<HTMLInputElement>('amountInput')

function cancel(): void {
  if (!props.busy) emit('cancel')
}

// The keyboard (and a screen reader) starts on the amount, and Esc reaches the window.
onMounted(async () => {
  await nextTick()
  amountInput.value?.focus()
})
</script>

<template>
  <div class="backdrop" @click.self="cancel" @keydown.esc="cancel">
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="budget-dialog-title">
      <h2 id="budget-dialog-title" class="title">{{ title }}</h2>

      <label class="label" for="budget-dialog-amount">Import mensual</label>
      <div class="field" :class="{ invalid: amountError }">
        <input
          id="budget-dialog-amount"
          ref="amountInput"
          v-model="amount"
          class="input"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          placeholder="0,00"
          :disabled="busy"
          :aria-invalid="amountError !== null"
          :aria-describedby="amountError ? 'budget-dialog-amount-error' : undefined"
        />
        <span class="currency" aria-hidden="true">€</span>
      </div>
      <p v-if="amountError" id="budget-dialog-amount-error" class="error" role="alert">{{ amountError }}</p>

      <button v-if="hasBudget" type="button" class="remove" :disabled="busy" @click="emit('remove')">
        Treure pressupost
      </button>

      <div class="buttons">
        <button type="button" class="cancel" :disabled="busy" @click="cancel">Cancel·lar</button>
        <button type="button" class="confirm" :disabled="!canSave || busy" @click="emit('save')">Desar</button>
      </div>

      <p v-if="error" class="error server" role="alert">{{ error }}</p>
    </div>
  </div>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgb(26 34 51 / 50%);
}

.dialog {
  width: 100%;
  max-width: 24rem;
  padding: 1.5rem;
  border-radius: calc(var(--radius) * 1.5);
  background: var(--color-surface);
}

.title {
  margin: 0 0 1rem;
  font-size: 1.125rem;
}

.label {
  display: block;
  margin-bottom: 0.25rem;
  font-size: 0.875rem;
  color: var(--color-muted);
}

.field {
  display: flex;
  align-items: center;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.field:focus-within {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 1px var(--color-primary);
}

.field.invalid,
.field.invalid:focus-within {
  border-color: var(--color-error);
}

.field.invalid:focus-within {
  box-shadow: 0 0 0 1px var(--color-error);
}

.input {
  flex: 1;
  min-width: 0;
  padding: 0.75rem;
  border: none;
  border-radius: var(--radius);
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-size: 1.25rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.input:focus {
  outline: none;
}

.currency {
  padding-right: 0.75rem;
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--color-muted);
}

.error {
  margin: 0.25rem 0 0;
  font-size: 0.875rem;
  color: var(--color-error);
}

.error.server {
  margin-top: 0.75rem;
  font-weight: 600;
  text-align: center;
}

.remove {
  display: block;
  width: 100%;
  margin: 1rem 0 0;
  padding: 0.5rem;
  border: none;
  border-radius: var(--radius);
  background: none;
  color: var(--color-expense);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.buttons {
  display: flex;
  gap: 0.75rem;
  margin-top: 1rem;
}

.cancel,
.confirm {
  flex: 1;
  padding: 0.75rem;
  border-radius: var(--radius);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.cancel {
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
}

.confirm {
  border: none;
  background: var(--color-primary);
  color: var(--color-surface);
}

.cancel:disabled,
.confirm:disabled,
.remove:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
