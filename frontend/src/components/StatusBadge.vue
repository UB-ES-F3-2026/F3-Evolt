<script setup lang="ts">
import type { MoneyRequestStatus } from '@/models/moneyRequest'

defineProps<{
  /** Colour of the label: yellow, green, red or grey, one per state of a money request. */
  tone: MoneyRequestStatus
  /** Text of the label, e.g. «Pendent» or «Completada». */
  label: string
}>()
</script>

<template>
  <span class="status" :class="tone">{{ label }}</span>
</template>

<style scoped>
/* The one copy of the state colours (US-16, US-31, US-39): tokens --color-status-* in style.css,
   taken from docs/us/_mockup/sprint3.css. */
.status {
  padding: 0.125rem 0.625rem;
  border-radius: 999px;
  font-size: 0.8125rem;
  font-weight: 700;
}

.status.pending {
  background: var(--color-status-pending-bg);
  color: var(--color-status-pending-text);
}

.status.paid {
  background: var(--color-status-paid-bg);
  color: var(--color-status-paid-text);
}

.status.rejected {
  background: var(--color-status-rejected-bg);
  color: var(--color-status-rejected-text);
}

.status.expired {
  background: var(--color-status-expired-bg);
  color: var(--color-status-expired-text);
}
</style>
