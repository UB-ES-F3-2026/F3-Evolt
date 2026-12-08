<script setup lang="ts">
import { computed } from 'vue'
import type { BudgetLevel } from '@/models/budget'

const props = withDefaults(
  defineProps<{
    /** Percentage to fill, 0–100; anything outside is clamped and a non-finite value reads as 0. */
    percent: number
    /** Colour of the budget level. Without one the bar is the primary purple of the chart. */
    level?: BudgetLevel | null
    /**
     * Accessible name. Only a labelled bar is a progressbar: the chart row is already
     * inside a button, whose label names it.
     */
    label?: string
    /** The raw percent for a screen reader. `percent` is clamped, so an exceeded budget
     *  would read «100 %» without it (e.g. «120 % · superat»). */
    valueText?: string
  }>(),
  { level: null, label: undefined, valueText: undefined },
)

// The percent and the colour are the backend's (P117): this component only paints them,
// and clamps the width so an exceeded budget never overflows its track. The clamp alone
// passes NaN through (Math.min(100, NaN) is NaN), which would paint «NaN %» and a broken
// bar, so anything that is not a finite number reads as an empty track.
const clampedPercent = computed(() =>
  Number.isFinite(props.percent) ? Math.min(100, Math.max(0, props.percent)) : 0,
)
</script>

<template>
  <span
    class="progress"
    :role="label === undefined ? undefined : 'progressbar'"
    :aria-label="label"
    :aria-valuemin="label === undefined ? undefined : 0"
    :aria-valuemax="label === undefined ? undefined : 100"
    :aria-valuenow="label === undefined ? undefined : clampedPercent"
    :aria-valuetext="label === undefined ? undefined : valueText"
  >
    <span class="fill" :class="level ?? undefined" :style="{ width: clampedPercent + '%' }"></span>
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
  /* The base colour doubles as the normal budget level and as the chart row, which
     has no level. */
  background: var(--color-primary);
}

.fill.warning {
  background: var(--color-warning);
}

.fill.exceeded {
  background: var(--color-expense);
}
</style>
