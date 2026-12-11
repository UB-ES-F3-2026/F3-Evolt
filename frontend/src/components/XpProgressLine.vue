<script setup lang="ts">
import XpAmount from '@/components/XpAmount.vue'
import type { XpStatus } from '@/models/xp'

withDefaults(
  defineProps<{
    /** The `XpStatus` of the screen: only its numbers are painted (docs/api.md §20.2). */
    status: XpStatus
    /** Masks the numbers like every other amount (balance visibility). */
    hidden?: boolean
  }>(),
  { hidden: false },
)
</script>

<template>
  <!-- «180 / 250 XP»; at the maximum level only the total, «720 XP» (US-24, criterion 3). -->
  <span class="progress-line">
    <XpAmount :xp="status.total" :hidden="hidden" />
    <template v-if="status.nextLevelXp !== null"> / <XpAmount :xp="status.nextLevelXp" :hidden="hidden" /></template>
    XP
  </span>
</template>

<style scoped>
.progress-line {
  font-variant-numeric: tabular-nums;
}
</style>
