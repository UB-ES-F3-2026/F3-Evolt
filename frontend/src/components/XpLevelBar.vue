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
  }>(),
  { compact: false },
)

const clampedPercentage = computed(() => Math.max(0, Math.min(100, props.percentage)))
</script>

<template>
  <div
    class="track"
    :class="{ compact }"
    role="progressbar"
    aria-label="Progrés de nivell"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="clampedPercentage"
    :aria-valuetext="`${clampedPercentage} % del nivell`"
  >
    <div class="fill" :style="{ width: clampedPercentage + '%' }"></div>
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
