<script setup lang="ts">
import HiddenAmount from '@/components/HiddenAmount.vue'
import { computed } from 'vue'
import { formatCents, formatCentsPlain, formatSignedCents, type AmountSign } from '@/models/money'

const props = withDefaults(
  defineProps<{
    /** Integer cents, as in the contract. */
    cents: number
    /** Shows a mask instead of the amount (balance visibility, T07.10). */
    hidden?: boolean
    /** Adds `+` or `−` in front, for amounts with a direction (income / expense). */
    sign?: AmountSign
    /**
     * Drops the currency symbol: for an amount that shares one symbol with a neighbour
     * («238,10 / 280,00 €»), so the pair reads with a single € at the end.
     */
    plain?: boolean
  }>(),
  { hidden: false, sign: undefined, plain: false },
)

// The mask wins over everything: a hidden amount shows no figure at all, whatever
// shape the visible one would take.
const text = computed(() => {
  if (props.plain) return formatCentsPlain(props.cents)
  return props.sign ? formatSignedCents(props.cents, props.sign) : formatCents(props.cents)
})
</script>

<template>
  <HiddenAmount v-if="hidden" class="money" />
  <span v-else class="money">{{ text }}</span>
</template>

<style scoped>
.money {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
</style>
