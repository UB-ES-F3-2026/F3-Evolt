<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import {
  AUTO_CONTRIBUTION_NONE_TEXT,
  autoContributionBadge,
  autoContributionFrequencyLabel,
  autoContributionSubtitle,
  type AutoContribution,
} from '@/models/pot'

const props = withDefaults(
  defineProps<{
    potId: string
    /** The pot's plan, or null while none is scheduled (docs/api.md §19.1). */
    autoContribution: AutoContribution | null
    /** Masks the amount, like every other amount (T07.10). */
    hidden?: boolean
    /** True while the screen runs pause/resume/delete, so both buttons wait (US-41). */
    busy?: boolean
    /** Failure copy the screen prepared for the last action; the card only paints it (AC-6). */
    actionError?: string | null
  }>(),
  { hidden: false, busy: false, actionError: null },
)

// One `toggle`, not a `pause` and a `resume`: the badge already knows which way the plan goes,
// so the card never works the state out a second time.
const emit = defineEmits<{ toggle: []; delete: [] }>()

// «Pausar» / «Reprendre» disables the very button it was pressed on, and the browser drops the
// focus to the body with it. Once the action answers, the keyboard goes back to that control,
// now relabelled, instead of leaving a keyboard user stranded mid-task (ux F1).
const toggleButton = useTemplateRef<HTMLButtonElement>('toggleButton')
const returnFocusToToggle = ref(false)

function onToggle(): void {
  // Only a toggle takes its control away for a moment; a delete unmounts the whole card and
  // the screen moves the focus itself (PotView).
  returnFocusToToggle.value = true
  emit('toggle')
}

watch(
  () => props.busy,
  (busy) => {
    if (busy || !returnFocusToToggle.value) return
    returnFocusToToggle.value = false
    // Post-flush: the button is enabled again by then, and a disabled one takes no focus.
    toggleButton.value?.focus()
  },
  { flush: 'post' },
)

/** «Activa» while the plan runs, «Pausada» for either pause reason (models/pot.ts). */
const badge = computed(() => autoContributionBadge(props.autoContribution))

/** The line under the amount, empty while the model has nothing to announce (models/pot.ts). */
const subtitle = computed(() =>
  props.autoContribution === null ? '' : autoContributionSubtitle(props.autoContribution),
)

/** «cada mes» / «cada setmana», read mid-sentence from the one label the model owns. */
const frequencyPhrase = computed(() =>
  props.autoContribution === null
    ? ''
    : autoContributionFrequencyLabel(props.autoContribution.frequency).toLowerCase(),
)
</script>

<template>
  <!-- Without a plan the whole card is the tap target that opens the form; with a plan it
       paints the two states (running, or paused) plus the pause/resume, edit and delete
       actions of US-41. -->
  <router-link
    v-if="autoContribution === null"
    class="card auto-card"
    :to="{ name: 'auto-contribution', params: { potId } }"
  >
    <div class="row">
      <span>Aportació automàtica</span>
      <span class="chevron" aria-hidden="true">›</span>
    </div>
    <span class="muted small">{{ AUTO_CONTRIBUTION_NONE_TEXT }}</span>
  </router-link>

  <section v-else class="card auto-card">
    <span class="card-title">Aportació automàtica</span>
    <div class="row" aria-live="polite">
      <div class="left">
        <span class="line"><MoneyAmount :cents="autoContribution.amount" :hidden="hidden" /> {{ frequencyPhrase }}</span>
        <span v-if="subtitle" class="sub">{{ subtitle }}</span>
      </div>
      <span v-if="badge" class="badge" :class="badge.state">{{ badge.label }}</span>
    </div>

    <div class="actions">
      <button ref="toggleButton" type="button" class="action" :disabled="busy" @click="onToggle">
        {{ badge?.state === 'active' ? 'Pausar' : 'Reprendre' }}
      </button>
      <!-- While the card waits, «Editar» is a real disabled button: out of the pointer and the
           tab order, and a screen reader cannot activate it either (aria-disabled does not stop
           browse mode, ux F2). -->
      <button v-if="busy" type="button" class="action" disabled>Editar</button>
      <router-link
        v-else
        class="action"
        :to="{ name: 'auto-contribution', params: { potId }, query: { mode: 'edit' } }"
      >
        Editar
      </router-link>
      <button type="button" class="action danger" :disabled="busy" @click="emit('delete')">
        Eliminar
      </button>
    </div>

    <p v-if="actionError" class="action-error" role="alert">{{ actionError }}</p>
  </section>
</template>

<style scoped>
/* Components cannot see PotView's scoped styles, so the card surface is repeated here. */
.card {
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1rem 1.25rem;
  margin-bottom: 1rem;
}

.auto-card {
  display: block;
  /* The global `a` rule paints links in the primary colour; the empty card is a surface. */
  color: var(--color-text);
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.chevron {
  flex: none;
  color: var(--color-muted);
}

.muted {
  color: var(--color-muted);
}

.small {
  font-size: 0.875rem;
}

.card-title {
  display: block;
  margin-bottom: 0.5rem;
  color: var(--color-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.left {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.line {
  font-weight: 700;
}

.sub {
  color: var(--color-muted);
  font-size: 0.875rem;
}

.badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

/* Green while the plan runs, muted grey once paused (mockups US-21-programada, US-41-pausada). */
.badge.active {
  background: var(--color-goal-badge-bg);
  color: var(--color-goal-badge-text);
}

.badge.paused {
  background: var(--color-status-expired-bg);
  color: var(--color-status-expired-text);
}

/* Three equal-width controls under the plan (mockups US-41-programada / US-41-pausada). */
.actions {
  display: flex;
  /* Wraps 2+1 at 320px so «Eliminar» is never clipped (US-41 mockup order intact). */
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 8px;
}

/* Same box for the two buttons and the edit link, so the row looks like one control set. */
.action {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 11px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-text);
  font-family: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  /* The UA gives buttons line-height normal while the link inherits the body's:
     pinned, so every control shares the same ~45px box (mockup .btn touch target). */
  line-height: 1.5;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
}

/* Destructive action stays outlined: red text only, never a solid red box. */
.action.danger {
  color: var(--color-error);
}

/* Declared after .danger so a disabled danger button reads as muted, not enabled. */
.action:disabled {
  color: var(--color-muted);
  cursor: default;
}

.action-error {
  margin: 8px 0 0;
  color: var(--color-error);
  font-size: 0.875rem;
}
</style>
