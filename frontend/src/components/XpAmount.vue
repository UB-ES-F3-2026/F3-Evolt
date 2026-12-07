<script setup lang="ts">
import type { XpEntryType } from '@/models/xp'

withDefaults(
  defineProps<{
    /** Positive integer XP, as the contract sends them (docs/api.md §20.1). */
    xp: number
    /** Shows a mask instead of the number (balance visibility), like MoneyAmount. */
    hidden?: boolean
    /** Adds «+» or «−» for the rows of the history, where `type` gives the direction. */
    sign?: XpEntryType
  }>(),
  { hidden: false, sign: undefined },
)
</script>

<template>
  <span v-if="hidden" class="xp" role="img" aria-label="Import ocult">••••</span>
  <span v-else class="xp">{{ sign === undefined ? xp : `${sign === 'loss' ? '−' : '+'}${xp}` }}</span>
</template>

<style scoped>
.xp {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
</style>
