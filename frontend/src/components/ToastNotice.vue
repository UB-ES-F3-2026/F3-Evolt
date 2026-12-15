<script setup lang="ts">
defineProps<{ message: string }>()
</script>

<template>
  <p class="notice" role="status">{{ message }}</p>
</template>

<style scoped>
.notice {
  position: fixed;
  right: 1.25rem;
  bottom: 1.75rem;
  left: 1.25rem;
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: var(--radius);
  background: var(--color-text);
  color: var(--color-surface);
  text-align: center;
}
</style>
