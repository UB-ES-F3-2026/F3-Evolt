<script setup lang="ts">
import HiddenAmount from '@/components/HiddenAmount.vue'
import { xpSign, type XpEntryType } from '@/models/xp'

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
  <HiddenAmount v-if="hidden" class="xp" />
  <span v-else class="xp">{{ sign === undefined ? xp : `${xpSign(sign)}${xp}` }}</span>
</template>

<style scoped>
.xp {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
</style>
