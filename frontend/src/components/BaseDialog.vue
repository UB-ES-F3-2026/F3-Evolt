<script setup lang="ts">
import { onBeforeUnmount, onMounted, useId, useTemplateRef } from 'vue'

// Frame shared by the modal windows (ConfirmDialog, BudgetDialog): backdrop, title and
// the keyboard rules every dialog repeated on its own. Each dialog keeps its props,
// content and buttons; this shell only owns Esc, a click on the backdrop, the Tab trap
// and the focus that goes back to the opener, so the rules are written once (WCAG 2.4.3).
const props = withDefaults(
  defineProps<{
    /** Heading of the window; also the name a screen reader announces. */
    title: string
    /** Line under the title that describes the content; the window gives it its id. */
    message?: string
    /** Id of a description the caller renders itself, when it names that line. */
    describedBy?: string
    /** A single-button notice centres its title; a question leaves it on the left. */
    titleCentered?: boolean
    /** While the request runs nothing closes the window. */
    busy?: boolean
    /** Keep Tab inside the window and give the focus back when it closes (WCAG 2.4.3). */
    trapFocus?: boolean
  }>(),
  { message: undefined, describedBy: undefined, titleCentered: false, busy: false, trapFocus: false },
)

const emit = defineEmits<{ cancel: [] }>()

const dialogWindow = useTemplateRef<HTMLDivElement>('dialogWindow')
// Every window names its title and its description itself, so two dialogs never share ids.
const titleId = useId()
const descriptionId = useId()

/** What the Tab trap counts as reachable: what a keyboard can stop on, minus the
 *  disabled elements and the elements taken out of the order with [tabindex="-1"]. */
const FOCUSABLE = [
  'a[href]:not([disabled])',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
  '[contenteditable]',
].join(', ')

/** Esc, a click on the backdrop and the wrappers all leave through this one gate. */
function cancel(): void {
  if (props.busy) return
  emit('cancel')
}

/** Tab goes round the window: the page behind it is not reachable while it is open. */
function keepFocusInside(event: KeyboardEvent): void {
  const dialog = dialogWindow.value
  if (!dialog) return
  const focusable = dialog.querySelectorAll<HTMLElement>(FOCUSABLE)
  const first = focusable.item(0)
  const last = focusable.item(focusable.length - 1)

  // The focus can fall out of the window — a click on a button that then disables
  // itself drops it on the body — and the page behind would take the Tab. The window
  // pulls the focus back in, in the direction the key asks for (WCAG 2.4.3).
  if (!dialog.contains(document.activeElement)) {
    event.preventDefault()
    const landing = event.shiftKey ? last : first
    if (landing) landing.focus()
    else dialog.focus()
    return
  }
  if (!first || !last) {
    // Nothing to move to: the window itself holds the Tab instead of letting it escape.
    event.preventDefault()
    dialog.focus()
    return
  }
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

// One gate for both bindings of the same key. The document hears every key before the
// window does (capture), so Esc and Tab work whatever has the focus — even the body,
// after a click dropped it there. The window also listens for itself, so a dialog that
// is not in the page tree still answers its keys; the set keeps a key heard by both
// from acting twice.
const handledKeys = new WeakSet<KeyboardEvent>()

function handleKeydown(event: KeyboardEvent): void {
  if (handledKeys.has(event)) return
  handledKeys.add(event)
  // The window can already be gone while a key travels: the dialog is closing.
  if (!dialogWindow.value) return
  if (event.key === 'Escape') cancel()
  else if (event.key === 'Tab' && props.trapFocus) keepFocusInside(event)
}

/** The element that opened the window, to give it the focus back when it closes. */
let opener: HTMLElement | null = null

onMounted(() => {
  // Capture phase: a key on the page behind the backdrop reaches the window too.
  document.addEventListener('keydown', handleKeydown, true)
  if (props.trapFocus) {
    // A child mounts before its wrapper focuses its field, so the opener is still the
    // focused element at this point; capturing it later would catch the field itself.
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }
  // The window is the focus anchor of the modal: without it a key has nowhere to go
  // once the focus falls out (WCAG 2.4.3). A child that already focused itself — the
  // amount of BudgetDialog focuses on mount — keeps the focus it took.
  const dialog = dialogWindow.value
  if (dialog && !dialog.contains(document.activeElement)) dialog.focus()
})

onBeforeUnmount(() => {
  // Same listener reference and same capture flag as the add, or the key would outlive the window.
  document.removeEventListener('keydown', handleKeydown, true)
  if (props.trapFocus) opener?.focus()
})
</script>

<template>
  <div class="backdrop" @click.self="cancel" @keydown="handleKeydown">
    <div
      ref="dialogWindow"
      class="dialog"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      :aria-labelledby="titleId"
      :aria-describedby="describedBy ?? (message ? descriptionId : undefined)"
      :aria-busy="busy"
    >
      <h2 :id="titleId" class="title" :class="{ centered: titleCentered }">{{ title }}</h2>
      <p v-if="message" :id="descriptionId" class="message">{{ message }}</p>
      <slot :description-id="descriptionId" />
      <slot name="footer" />
      <slot name="alert" />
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

/* The window takes the focus for the trap, so it must not paint a ring around itself. */
.dialog:focus {
  outline: none;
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
</style>
