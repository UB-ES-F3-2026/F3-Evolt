<script setup lang="ts">
import { computed } from 'vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import type { PotMember } from '@/models/pot'
import { atUsername, displayName, initials } from '@/models/user'

// The root element is an <li>: render rows inside a <ul>.
const props = withDefaults(
  defineProps<{
    member: PotMember
    /** Masks the amount, like every other amount (T07.10). */
    hidden?: boolean
  }>(),
  { hidden: false },
)

const avatar = computed(() => initials(props.member.user))
// The person reading is «Jo» on their own row: the screen never repeats their own name (mockup US-32-detall).
const name = computed(() => (props.member.isMe ? 'Jo' : displayName(props.member.user)))
const username = computed(() => atUsername(props.member.user))
</script>

<template>
  <li class="member-row">
    <div class="row">
      <span class="avatar" aria-hidden="true">{{ avatar }}</span>
      <div class="details">
        <p class="name">{{ name }}</p>
        <p class="username">{{ username }}</p>
      </div>
      <!-- An invited person who has not answered shows «Pendent» and 0,00 € (criterion 4). -->
      <span v-if="member.status === 'pending'" class="amount">
        <span class="badge">Pendent</span>
        <MoneyAmount :cents="0" :hidden="hidden" />
      </span>
      <span v-else class="amount">
        <MoneyAmount :cents="member.contributed" :hidden="hidden" />
      </span>
    </div>
  </li>
</template>

<style scoped>
.member-row {
  list-style: none;
}

.member-row + .member-row {
  border-top: 1px solid var(--color-border);
}

.row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.625rem 0;
}

.avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  color: var(--color-primary);
  font-weight: 700;
}

.details {
  flex: 1;
  min-width: 0;
}

.name,
.username {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.username {
  font-size: 0.8125rem;
  color: var(--color-muted);
}

.amount {
  flex: none;
  display: flex;
  align-items: center;
  gap: 0.375rem;
  font-weight: 600;
}

.badge {
  padding: 0.0625rem 0.5rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-muted) 18%, var(--color-surface));
  color: var(--color-muted);
  font-size: 0.75rem;
  font-weight: 600;
}
</style>
