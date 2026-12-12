<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import BaseDialog from './BaseDialog.vue'
import DialogActions from './DialogActions.vue'

// Modal window over the screen (US-26: the two windows of «Eliminar subcompte").
// Without `cancelLabel` it is a notice with a single button; with it, a question
// whose confirm button is red when `danger`. Esc, the click on the backdrop, the ids
// and the keyboard rules live in BaseDialog, the shell both modals share; the row of
// buttons lives in DialogActions, the row both modals share. Both windows pass
// `trap-focus`, so Tab stays inside the window and the focus goes back to the opener
// when it closes (WCAG 2.4.3).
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

// The busy gate sits in BaseDialog (Esc and the backdrop do not reach here while the
// request runs) and is repeated here as a second line of defence: a way out that
// slipped through would close a window the server is still answering for. This only
// picks the way out: a notice confirms, a question cancels.
function dismiss(): void {
  if (props.busy) return
  if (props.cancelLabel === undefined) emit('confirm')
  else emit('cancel')
}

/** What DialogActions exposes (`defineExpose`). */
interface DialogActionsHandle {
  focusConfirm: () => void
}

const actions = useTemplateRef<DialogActionsHandle>('actions')

// If the window stays open after the answer (an error, US-40 criterion 6), the keyboard
// goes back to the main button (#431), so it can be tried again or left with Esc. While
// the request ran, BaseDialog kept the focus on the window itself; the focus can also have
// fallen out of it. A control the person already chose inside the window keeps the focus.
watch(
  () => props.busy,
  async (busy, wasBusy) => {
    if (busy || !wasBusy) return
    await nextTick()
    const active = document.activeElement
    const onAControl = active?.closest('[role="dialog"]') && active.getAttribute('role') !== 'dialog'
    if (onAControl) return
    actions.value?.focusConfirm()
  },
)
</script>

<template>
  <BaseDialog
    :title="title"
    :message="message"
    :title-centered="cancelLabel === undefined"
    :busy="busy"
    trap-focus
    @cancel="dismiss"
  >
    <template #footer>
      <DialogActions
        ref="actions"
        :cancel-label="cancelLabel"
        :confirm-label="confirmLabel"
        :danger="danger"
        :busy="busy"
        gap="1.25rem"
        focus-on-mount
        @cancel="emit('cancel')"
        @confirm="emit('confirm')"
      >
        <template #notice>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
        </template>
      </DialogActions>
    </template>
  </BaseDialog>
</template>

<style scoped>
.error {
  margin: 0.75rem 0 0;
  color: var(--color-error);
  font-weight: 600;
  text-align: center;
}
</style>
