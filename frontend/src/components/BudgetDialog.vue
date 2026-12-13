<script setup lang="ts">
import { nextTick, onMounted, useTemplateRef, watch } from 'vue'
import BaseDialog from './BaseDialog.vue'
import DialogActions from './DialogActions.vue'

// «Pressupost de <categoria>» (US-35, criterion 3): the monthly amount in euros, «Desar»,
// «Cancel·lar» and, only when a budget exists, «Treure pressupost» as an outline button.
// Like ConfirmDialog, Esc and a click on the backdrop cancel; the text of an answer stays
// under the buttons until the amount changes (criterion 9).
// Unlike a notice, this window opens from a list of rows, so it gives the focus back to
// the row that opened it and keeps Tab inside while it is open (WCAG 2.4.3): both rules
// live in BaseDialog, the shell the two modals share.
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

/** Enter in the field saves, like the button (a keyboard should not have to Tab to it). */
function submit(): void {
  if (props.canSave && !props.busy) emit('save')
}

// The keyboard (and a screen reader) starts on the amount.
onMounted(async () => {
  await nextTick()
  amountInput.value?.focus()
})

// The request usually starts on «Desar»: disabling the clicked button drops the focus
// on the body, where a screen reader cannot tell the window is working. The field stays
// in the Tab order while the buttons are off, so it takes the focus back and the busy
// state is perceivable (WCAG 4.1.3).
watch(
  () => props.busy,
  (busy) => {
    if (busy) amountInput.value?.focus()
  },
)
</script>

<template>
  <BaseDialog :title="title" :busy="busy" trap-focus @cancel="cancel">
    <label class="label" for="budget-dialog-amount">Import mensual</label>
    <div class="field" :class="{ invalid: amountError }">
      <!-- While the request runs the buttons are disabled, and a disabled field would
           leave the Tab trap with nothing to focus: readonly keeps the value, the
           appearance and the tab order, and the field cannot be edited anyway. -->
      <input
        id="budget-dialog-amount"
        ref="amountInput"
        v-model="amount"
        class="input"
        type="text"
        inputmode="decimal"
        autocomplete="off"
        placeholder="0,00"
        :readonly="busy"
        :aria-invalid="amountError !== null"
        :aria-describedby="amountError ? 'budget-dialog-amount-error' : undefined"
        @keydown.enter.prevent="submit"
      />
      <span class="currency" aria-hidden="true">€</span>
    </div>
    <p v-if="amountError" id="budget-dialog-amount-error" class="error" role="alert">{{ amountError }}</p>

    <template #footer>
      <DialogActions
        cancel-label="Cancel·lar"
        confirm-label="Desar"
        :busy="busy"
        :confirm-disabled="!canSave"
        @cancel="cancel"
        @confirm="emit('save')"
      >
        <template #leading>
          <button v-if="hasBudget" type="button" class="remove" :disabled="busy" @click="emit('remove')">
            Treure pressupost
          </button>
        </template>
        <template #notice>
          <p v-if="error" class="error server" role="alert">{{ error }}</p>
        </template>
      </DialogActions>
    </template>
  </BaseDialog>
</template>

<style scoped>
.label {
  display: block;
  /* The title above no longer carries the gap: the label keeps it. */
  margin: 1rem 0 0.25rem;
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

/* Readonly, not disabled: readonly keeps the value in the tab order, so the trap
   always finds the field while the buttons are disabled. */
.input[readonly] {
  cursor: default;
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

/* Outline, not bare red text: the mockup of US-35-posar draws it like .btn-danger-text. */
.remove {
  display: block;
  width: 100%;
  margin: 1rem 0 0;
  padding: 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-expense);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.remove:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
