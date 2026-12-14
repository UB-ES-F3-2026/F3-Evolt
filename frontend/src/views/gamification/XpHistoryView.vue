<script setup lang="ts">
import { onMounted } from 'vue'
import { Star } from '@lucide/vue'
import AppShell from '@/components/AppShell.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import XpAmount from '@/components/XpAmount.vue'
import { formatDateTime } from '@/models/date'
import { useXpHistoryViewModel } from '@/viewmodels/gamification/useXpHistoryViewModel'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'

const { entries, isLoading, error, isEmpty, load } = useXpHistoryViewModel()
const { isHidden } = useBalanceVisibility()

// Every visit reads the list again: an action on another screen can have changed it.
onMounted(load)
</script>

<template>
  <AppShell title="Historial d'XP" back back-to="/profile" back-label="← Perfil">
    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="error" class="card">
      <ErrorState :message="error" @retry="load" />
    </section>

    <!-- Mockup US-24-historial-xp-buit: star and message straight on the page
         background, so the empty case has no card (loading and error keep theirs). -->
    <EmptyState
      v-else-if="isEmpty"
      message="Encara no has guanyat XP. Crea una guardiola per començar."
      :icon="Star"
    />

    <!-- The server sends them newest first (docs/api.md §20.7): painted in that order. -->
    <section v-else class="card">
      <ul class="entries">
        <li v-for="entry in entries" :key="entry.id" class="entry">
          <div class="what">
            <p class="concept">{{ entry.concept }}</p>
            <time class="date" :datetime="entry.date">{{ formatDateTime(entry.date) }}</time>
          </div>
          <span class="xp" :class="entry.type">
            <XpAmount :xp="entry.amount" :hidden="isHidden" :sign="entry.type" /> XP
          </span>
        </li>
      </ul>
    </section>
  </AppShell>
</template>

<style scoped>
.card {
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1rem 1.25rem;
  margin-bottom: 1rem;
}

.entries {
  margin: 0;
  padding: 0;
  list-style: none;
}

.entry {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.625rem 0;
}

.entry + .entry {
  border-top: 1px solid var(--color-border);
}

.what {
  min-width: 0;
}

.concept {
  margin: 0;
}

.date {
  font-size: 0.875rem;
  color: var(--color-muted);
}

/* Green with «+» for a gain, red with «−» for a loss (US-24, criterion 7). */
.xp {
  font-weight: 600;
  white-space: nowrap;
}

.xp.gain {
  color: var(--color-income-text);
}

.xp.loss {
  color: var(--color-expense);
}
</style>
