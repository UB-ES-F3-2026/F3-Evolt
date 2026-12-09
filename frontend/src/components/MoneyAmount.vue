<script setup lang="ts">
import HiddenAmount from '@/components/HiddenAmount.vue'
import { computed } from 'vue'
import { formatCents, formatSignedCents, type AmountSign } from '@/models/money'

const props = withDefaults(
  defineProps<{
    /** Integer cents, as in the contract. */
    cents: number
    /** Shows a mask instead of the amount (balance visibility, T07.10). */
    hidden?: boolean
    /** Adds `+` or `−` in front, for amounts with a direction (income / expense). */
    sign?: AmountSign
  }>(),
  { hidden: false, sign: undefined },
)

const text = computed(() => (props.sign ? formatSignedCents(props.cents, props.sign) : formatCents(props.cents)))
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
