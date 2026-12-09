<script setup lang="ts">
import type { XpNotice } from '@/viewmodels/useXpNotices'

defineProps<{ notice: XpNotice | null }>()
defineEmits<{ dismiss: [] }>()
</script>

<template>
  <div v-if="notice" class="xp-notice" :class="{ loss: notice.isLoss }" role="status" @click="$emit('dismiss')">
    {{ notice.text }}
  </div>
</template>

<style scoped>
/* Under the header and over the screen, as in the mockups US-23-* (`.toast`, top 72px). */
.xp-notice {
  position: fixed;
  top: var(--overlay-top);
  left: var(--page-gutter);
  right: var(--page-gutter);
  z-index: 1000;
  max-width: 28rem;
  margin: 0 auto;
  padding: 0.75rem 1rem;
  border-radius: var(--radius);
  background: var(--color-primary);
  color: #fff;
  font-weight: 700;
  box-shadow: 0 8px 24px color-mix(in srgb, var(--color-primary) 30%, transparent);
  cursor: pointer;
}

.xp-notice.loss {
  background: var(--color-expense);
  box-shadow: 0 8px 24px color-mix(in srgb, var(--color-expense) 30%, transparent);
}
</style>
