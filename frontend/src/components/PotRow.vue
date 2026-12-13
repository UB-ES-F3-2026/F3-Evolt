<script setup lang="ts">
import { ChevronRight, PiggyBank } from '@lucide/vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import PotProgress from '@/components/PotProgress.vue'
import type { Pot } from '@/models/pot'

// The root element is an <li>: render rows inside a <ul>. The whole row opens the pot.
withDefaults(
  defineProps<{
    pot: Pot
    /** Masks the balance, like every other amount (T07.10). */
    hidden?: boolean
  }>(),
  { hidden: false },
)
</script>

<template>
  <li class="pot-row-item">
    <router-link
      :to="{ name: 'pot', params: { potId: pot.id } }"
      class="pot-row"
      :style="{ '--pot-color': `var(--color-pot-${pot.color})` }"
    >
      <span class="icon">
        <PiggyBank :size="20" />
      </span>
      <div class="row-name-col">
        <span class="name">{{ pot.name }}</span>
        <!-- US-32 criterion 3: a shared pot says so; a normal one paints exactly as before. -->
        <span v-if="pot.shared" class="badge-shared">Compartida</span>
        <PotProgress :pot="pot" compact />
      </div>
      <MoneyAmount class="balance" :cents="pot.balance" :hidden="hidden" />
      <ChevronRight class="chevron" :size="18" />
    </router-link>
  </li>
</template>

<style scoped>
.pot-row-item {
  list-style: none;
}

.pot-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.625rem 0;
  color: var(--color-text);
}

.icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  background: color-mix(in srgb, var(--pot-color) 14%, var(--color-surface));
  color: var(--pot-color);
}

.row-name-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The pill of «Compartida» (US-32): a tint of the app's primary colour, like the icon. */
.badge-shared {
  align-self: flex-start;
  padding: 1px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 12%, var(--color-surface));
  color: var(--color-primary);
  font-size: 0.6875rem;
  font-weight: 700;
  white-space: nowrap;
}

.balance {
  flex: none;
  font-weight: 600;
}

.chevron {
  flex: none;
  color: var(--color-muted);
}
</style>
