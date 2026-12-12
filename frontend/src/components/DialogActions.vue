<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'

// The row both modal windows end with: the optional way out, the main button and the
// line an answer of the server sits in. ConfirmDialog and BudgetDialog drew this row
// twice with the same markup and styles; the row lives here once (DRY) and each window
// keeps its own texts, disabled rules and lines through props and slots.
const props = withDefaults(
  defineProps<{
    /** Text of the button that leaves without acting; without it there is one button. */
    cancelLabel?: string
    /** Text of the main button. */
    confirmLabel: string
    /** Red main button, for an action that cannot be undone. */
    danger?: boolean
    /** While the request runs both buttons are disabled. */
    busy?: boolean
    /** An extra reason the main button cannot work yet (the amount cannot be saved). */
    confirmDisabled?: boolean
    /** Space between the content above and this row; each window draws its own. */
    gap?: string
    /** Put the keyboard on the main button when the row mounts: a question opens with
     *  the focus there, so the answer needs no Tab first (WCAG 2.4.3). */
    focusOnMount?: boolean
  }>(),
  { cancelLabel: undefined, danger: false, busy: false, confirmDisabled: false, gap: '1rem', focusOnMount: false },
)

const emit = defineEmits<{ cancel: []; confirm: [] }>()

const confirmButton = ref<HTMLButtonElement | null>(null)

// The window that opens on a question asks for the keyboard on the main button; the
// row moves it after a nextTick, once the whole window (and its focus anchor) is up.
onMounted(async () => {
  await nextTick()
  if (props.focusOnMount) confirmButton.value?.focus()
})

/** Puts the keyboard back on the main button, for a window that stays open after an answer. */
function focusConfirm(): void {
  confirmButton.value?.focus()
}

defineExpose({ focusConfirm })
</script>

<template>
  <slot name="leading" />
  <div class="buttons" :style="{ marginTop: gap }">
    <button v-if="cancelLabel !== undefined" type="button" class="cancel" :disabled="busy" @click="emit('cancel')">
      {{ cancelLabel }}
    </button>
    <button
      ref="confirmButton"
      type="button"
      class="confirm"
      :class="{ danger }"
      :disabled="busy || confirmDisabled"
      @click="emit('confirm')"
    >
      {{ confirmLabel }}
    </button>
  </div>
  <slot name="notice" />
</template>

<style scoped>
.buttons {
  display: flex;
  gap: 0.75rem;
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
</style>
