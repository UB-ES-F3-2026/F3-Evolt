<script setup lang="ts">
import { computed } from 'vue'

// The percentage comes from the server (docs/api.md §20.2): only its width is clamped here,
// as PotProgress does, so a bad answer can never paint a bar wider than the track.
const props = withDefaults(
  defineProps<{
    /** Part of the bar filled, 0–100. */
    percentage: number
    /** Inici variant: thinner track, without the full-size margins. */
    compact?: boolean
    /** Masks the percentage like every other amount (balance visibility). */
    hidden?: boolean
  }>(),
  { compact: false, hidden: false },
)

const clampedPercentage = computed(() => Math.max(0, Math.min(100, props.percentage)))

/**
 * Fill width while the amounts are hidden: a neutral placeholder, never the real
 * percentage. `aria-valuenow` is left out (the ARIA way of saying «value unknown»)
 * and `aria-valuetext` says «Progrés ocult»; the fill keeps this fixed width because
 * an empty bar would read as «0 XP» instead of hidden (US-24, criterion 9).
 */
const HIDDEN_FILL_WIDTH = '50%'
</script>

<template>
  <div
    class="track"
    :class="{ compact }"
    role="progressbar"
    aria-label="Progrés de nivell"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="hidden ? undefined : clampedPercentage"
    :aria-valuetext="hidden ? 'Progrés ocult' : `${clampedPercentage} % del nivell`"
  >
    <div class="fill" :style="{ width: hidden ? HIDDEN_FILL_WIDTH : `${clampedPercentage}%` }"></div>
  </div>
</template>

<style scoped>
.track {
  width: 100%;
  height: 10px;
  border-radius: 999px;
  background: var(--color-border);
  overflow: hidden;
}

.track.compact {
  height: 6px;
}

.fill {
  height: 100%;
  border-radius: 999px;
  background: var(--color-primary);
}
</style>
