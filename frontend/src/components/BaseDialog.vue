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
    /** Id of the line that describes the content, when the window has one. */
    describedBy?: string
    /** A single-button notice centres its title; a question leaves it on the left. */
    titleCentered?: boolean
    /** While the request runs nothing closes the window. */
    busy?: boolean
    /** Keep Tab inside the window and give the focus back when it closes (WCAG 2.4.3). */
    trapFocus?: boolean
  }>(),
  { describedBy: undefined, titleCentered: false, busy: false, trapFocus: false },
)

const emit = defineEmits<{ cancel: [] }>()

const dialogWindow = useTemplateRef<HTMLDivElement>('dialogWindow')
// Every window names its title itself, so two dialogs never share a title id.
const titleId = useId()

/** Esc, a click on the backdrop and the wrappers all leave through this one gate. */
function cancel(): void {
  if (props.busy) return
  emit('cancel')
}

/** Tab goes round the window: the page behind it is not reachable while it is open. */
function keepFocusInside(event: KeyboardEvent): void {
  const focusable = dialogWindow.value?.querySelectorAll<HTMLElement>(
    'input:not([disabled]), button:not([disabled])',
  )
  if (!focusable || focusable.length === 0) {
    // Nothing to move to: the window itself holds the Tab instead of letting it escape.
    event.preventDefault()
    dialogWindow.value?.focus()
    return
  }
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last?.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first?.focus()
  }
}

/** Only a dialog that asked for the trap wraps Tab. */
function onTab(event: KeyboardEvent): void {
  if (props.trapFocus) keepFocusInside(event)
}

/** The element that opened the window, to give it the focus back when it closes. */
let opener: HTMLElement | null = null

onMounted(() => {
  if (!props.trapFocus) return
  // A child mounts before its wrapper focuses its field, so the opener is still the
  // focused element at this point; capturing it later would catch the field itself.
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
})

onBeforeUnmount(() => {
  if (!props.trapFocus) return
  opener?.focus()
})
</script>

<template>
  <div class="backdrop" @click.self="cancel" @keydown.esc="cancel" @keydown.tab="onTab">
    <div
      ref="dialogWindow"
      class="dialog"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      :aria-labelledby="titleId"
      :aria-describedby="describedBy"
      :aria-busy="busy"
    >
      <h2 :id="titleId" class="title" :class="{ centered: titleCentered }">{{ title }}</h2>
      <slot />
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
</style>
