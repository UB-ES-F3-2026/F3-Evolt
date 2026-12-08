<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue'

// Modal window over the screen (US-26: the two windows of «Eliminar subcompte").
// Without `cancelLabel` it is a notice with a single button; with it, a question
// whose confirm button is red when `danger`. Esc is always the way out and never confirms,
// and a click on the backdrop cancels a question or closes a notice.
const props = withDefaults(
  defineProps<{
    title: string
    /** Optional line under the title. */
    message?: string
    confirmLabel: string
    /** Without it there is only one button, and a click outside carries it out. */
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

/** Every control the keyboard could reach inside the window, before the busy call disables them. */
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

const dialog = ref<HTMLElement | null>(null)
const confirmButton = ref<HTMLButtonElement | null>(null)
const cancelButton = ref<HTMLButtonElement | null>(null)
// The control that opened the window: the focus goes back to it once the window closes (ux F1).
const opener = ref<HTMLElement | null>(null)

/** A click outside delivers a notice and cancels a question; while busy nothing closes it. */
function dismiss(): void {
  if (props.busy) return
  if (props.cancelLabel === undefined) emit('confirm')
  else emit('cancel')
}

/** Esc is always the way out, never the way in: it cancels, even in a single-button notice. */
function cancelFromKeyboard(): void {
  if (props.busy) return
  emit('cancel')
}

function focusableControls(): HTMLElement[] {
  if (dialog.value === null) return []
  return Array.from(dialog.value.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (control) => !control.hasAttribute('disabled'),
  )
}

/** Tab and Shift+Tab wrap inside the window, so the focus never reaches the page behind it. */
function trapTab(event: KeyboardEvent): void {
  if (event.key !== 'Tab' || dialog.value === null) return
  const controls = focusableControls()
  if (controls.length === 0) {
    // Every control is disabled (the action is in flight): the focus parks on the window itself
    // instead of leaving it, because the page behind it is not answering right now.
    event.preventDefault()
    dialog.value.focus()
    return
  }
  const active = document.activeElement
  const isInside = active instanceof Node && dialog.value.contains(active)
  if (event.shiftKey && (!isInside || active === controls[0])) {
    event.preventDefault()
    controls[controls.length - 1].focus()
  } else if (!event.shiftKey && (!isInside || active === controls[controls.length - 1])) {
    event.preventDefault()
    controls[0].focus()
  }
}

/**
 * A window behind another one must not take its keys, and a keyboard on the page behind this one
 * still belongs to it while it is the only window open.
 */
function isKeyboardOwner(): boolean {
  const active = document.activeElement
  if (active instanceof Node && dialog.value !== null && dialog.value.contains(active)) return true
  return document.querySelectorAll('[role="dialog"]').length <= 1
}

// One owner for the keyboard: there is no second Esc handler on the backdrop, so a key can never
// be handled twice, and no handler here can ever confirm by accident.
function onDocumentKeydown(event: KeyboardEvent): void {
  if (!isKeyboardOwner()) return
  if (event.key === 'Escape') {
    cancelFromKeyboard()
    return
  }
  trapTab(event)
}

onMounted(async () => {
  const active = document.activeElement
  // The page itself is not a control: there is nothing to go back to from a fresh screen.
  opener.value = active instanceof HTMLElement && active !== document.body ? active : null
  document.addEventListener('keydown', onDocumentKeydown)
  await nextTick()
  // A destructive question opens on the safe way out; any other window on its main action.
  const first = props.danger ? (cancelButton.value ?? confirmButton.value) : confirmButton.value
  first?.focus()
})

onUnmounted(() => {
  document.removeEventListener('keydown', onDocumentKeydown)
  // The screen behind must not lose its place: a delete that takes the opener away has no focus
  // to return to, and the screen that opened the window moves it itself (PotView, ux F1).
  if (opener.value !== null && document.contains(opener.value)) opener.value.focus()
})
</script>

<template>
  <div class="backdrop" @click.self="dismiss">
    <div
      ref="dialog"
      class="dialog"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      :aria-describedby="message ? 'confirm-dialog-message' : undefined"
    >
      <h2 id="confirm-dialog-title" class="title" :class="{ centered: cancelLabel === undefined }">{{ title }}</h2>
      <p v-if="message" id="confirm-dialog-message" class="message">{{ message }}</p>
      <div class="buttons">
        <button
          v-if="cancelLabel !== undefined"
          ref="cancelButton"
          type="button"
          class="cancel"
          :disabled="busy"
          @click="emit('cancel')"
        >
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
      <p v-if="error" class="error" role="alert">{{ error }}</p>
    </div>
  </div>
</template>

<style scoped>
.error {
  margin: 0.75rem 0 0;
  color: var(--color-error);
  font-weight: 600;
  text-align: center;
}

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

/* Busy, Tab parks the focus on the window itself: it keeps a visible ring, just a tidier one. */
.dialog:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.title {
  margin: 0;
  font-size: 1.125rem;
}

.title.centered {
  text-align: center;
}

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
</style>
