<script setup lang="ts">
import { Inbox } from '@lucide/vue'
import type { Component } from 'vue'

withDefaults(
  defineProps<{
    message?: string
    /** Icon of the empty state; the mockups use a star (US-24), the default is the inbox. */
    icon?: Component
  }>(),
  // `icon: Inbox` would be CALLED by Vue as a default factory (lucide icons are functional
  // components) and `icon: undefined` is a no-op; wrapping it in a factory returns the real default.
  { message: 'Encara no tens moviments', icon: () => Inbox },
)
</script>

<template>
  <div class="empty-state">
    <component :is="icon ?? Inbox" class="icon" :size="32" />
    <p class="message">{{ message }}</p>
  </div>
</template>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  padding: 1.5rem 0;
  text-align: center;
}

.icon {
  color: var(--color-muted);
}

.message {
  margin: 0;
  color: var(--color-muted);
}
</style>
