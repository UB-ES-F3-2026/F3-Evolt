<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import BaseDialog from './BaseDialog.vue'

// Modal window over the screen (US-26: the two windows of «Eliminar subcompte").
// Without `cancelLabel` it is a notice with a single button; with it, a question
// whose confirm button is red when `danger`. Esc, the click on the backdrop and
// the keyboard rules live in BaseDialog, the shell both modals share.
const props = withDefaults(
  defineProps<{
    title: string
    /** Optional line under the title. */
    message?: string
    confirmLabel: string
    /** Without it there is only one button, and every way out emits `confirm`. */
    cancelLabel?: string
    /** Red confirm button, for an action that cannot be undone. */
    danger?: boolean
    /** While the action runs: both buttons are disabled and nothing closes the window. */
    busy?: boolean
    /** An answer of the server, in red under the buttons; the window stays open (US-40, criterion 6). */
    error?: string | null
  }>(),
  { message: undefined, cancelLabel: undefined, danger: false, busy: false, error: null },
)

const emit = defineEmits<{ confirm: []; cancel: [] }>()

const confirmButton = ref<HTMLButtonElement | null>(null)

// The busy gate sits in BaseDialog (Esc and the backdrop do not reach here while the
// request runs), so this only picks the way out: a notice confirms, a question cancels.
function dismiss(): void {
  if (props.cancelLabel === undefined) emit('confirm')
  else emit('cancel')
}

// The focus goes into the window, so the keyboard (and a screen reader) starts there.
onMounted(async () => {
  await nextTick()
  confirmButton.value?.focus()
})
</script>

<template>
  <BaseDialog
    :title="title"
    :described-by="message ? 'confirm-dialog-message' : undefined"
    :title-centered="cancelLabel === undefined"
    :busy="busy"
    @cancel="dismiss"
  >
    <p v-if="message" id="confirm-dialog-message" class="message">{{ message }}</p>
    <template #footer>
      <div class="buttons">
        <button v-if="cancelLabel !== undefined" type="button" class="cancel" :disabled="busy" @click="emit('cancel')">
          {{ cancelLabel }}
        </button>
        <button
          ref="confirmButton"
          type="button"
          class="confirm"
          :class="{ danger }"
          :disabled="busy"
          @click="emit('confirm')"
        >
          {{ confirmLabel }}
        </button>
      </div>
    </template>
    <template #alert>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
    </template>
  </BaseDialog>
</template>

<style scoped>
.message {
  margin: 0.75rem 0 0;
  color: var(--color-text);
}

.buttons {
  display: flex;
  gap: 0.75rem;
  margin-top: 1.25rem;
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

.confirm.danger {
  background: var(--color-expense);
}

.cancel:disabled,
.confirm:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.error {
  margin: 0.75rem 0 0;
  color: var(--color-error);
  font-weight: 600;
  text-align: center;
}
</style>
