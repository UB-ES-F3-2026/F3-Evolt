<script setup lang="ts">
import MoneyAmount from '@/components/MoneyAmount.vue'
import type { PotInvitation } from '@/models/pot'
import { displayName } from '@/models/user'

withDefaults(
  defineProps<{
    invitation: PotInvitation
    /** True while an answer is on its way: both buttons stay disabled. */
    busy?: boolean
    /** Masks the goal, like every other amount (T07.10). */
    hidden?: boolean
  }>(),
  { busy: false, hidden: false },
)

const emit = defineEmits<{ accept: []; reject: [] }>()
</script>

<template>
  <article class="invitation-card" :style="{ '--pot-color': `var(--color-pot-${invitation.color})` }">
    <p class="heading">Invitació de {{ displayName(invitation.from) }}</p>
    <div class="summary">
      <span class="dot" aria-hidden="true"></span>
      <div class="text">
        <p class="name">{{ invitation.name }}</p>
        <!-- «Objectiu: 1.200,00 € · Compartida», or just «Compartida» without a goal (mockup US-32-invitacio). -->
        <!-- The goal goes through MoneyAmount so it is masked with the balances (T07.10). -->
        <p v-if="invitation.target !== null" class="detail">
          Objectiu: <MoneyAmount :cents="invitation.target" :hidden="hidden" /> · Compartida
        </p>
        <p v-else class="detail">Compartida</p>
      </div>
    </div>
    <div class="actions">
      <button type="button" class="reject" :disabled="busy" @click="emit('reject')">Rebutjar</button>
      <button type="button" class="accept" :disabled="busy" @click="emit('accept')">Acceptar</button>
    </div>
  </article>
</template>

<style scoped>
.invitation-card {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.875rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.heading {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--color-muted);
}

.summary {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.dot {
  flex: none;
  width: 0.625rem;
  height: 0.625rem;
  border-radius: 50%;
  background: var(--pot-color);
}

.text {
  min-width: 0;
}

.name,
.detail {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.name {
  font-weight: 700;
}

.detail {
  font-size: 0.8125rem;
  color: var(--color-muted);
}

.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.actions button {
  padding: 0.625rem 1rem;
  border: 1px solid transparent;
  border-radius: var(--radius);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.reject {
  border-color: var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
}

.accept {
  background: var(--color-primary);
  color: var(--color-surface);
}

.actions button:disabled {
  border-color: var(--color-border);
  background: var(--color-border);
  color: var(--color-muted);
  cursor: not-allowed;
}
</style>
