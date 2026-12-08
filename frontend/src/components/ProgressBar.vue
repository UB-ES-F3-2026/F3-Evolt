<script setup lang="ts">
import { computed } from 'vue'
import type { BudgetLevel } from '@/models/budget'

const props = withDefaults(
  defineProps<{
    /** Percentage to fill, 0–100; anything outside is clamped. */
    width: number
    /** Colour of the budget level. Without one the bar is the primary purple of the chart. */
    level?: BudgetLevel | null
    /**
     * Accessible name. Only a labelled bar is a progressbar: the chart row is already
     * inside a button, whose label names it.
     */
    label?: string
    /** The raw percent for a screen reader. `width` is clamped, so an exceeded budget
     *  would read «100 %» without it (e.g. «120 % · superat»). */
    valueText?: string
  }>(),
  { level: null, label: undefined, valueText: undefined },
)

// The width and the colour are the backend's (P117): this component only paints them,
// and clamps the width so an exceeded budget never overflows its track.
const clampedWidth = computed(() => Math.min(100, Math.max(0, props.width)))
</script>

<template>
  <span
    class="progress"
    :role="label === undefined ? undefined : 'progressbar'"
    :aria-label="label"
    :aria-valuemin="label === undefined ? undefined : 0"
    :aria-valuemax="label === undefined ? undefined : 100"
    :aria-valuenow="label === undefined ? undefined : clampedWidth"
    :aria-valuetext="valueText"
  >
    <span class="fill" :class="level ?? undefined" :style="{ width: clampedWidth + '%' }"></span>
  </span>
</template>

<style scoped>
.progress {
  display: block;
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--color-border);
}

.fill {
  display: block;
  height: 100%;
  /* No level (the chart row) is the same purple as a normal budget. */
  background: var(--color-primary);
}

.fill.normal {
  background: var(--color-primary);
}

.fill.warning {
  background: var(--color-warning);
}

.fill.exceeded {
  background: var(--color-expense);
}
</style>
