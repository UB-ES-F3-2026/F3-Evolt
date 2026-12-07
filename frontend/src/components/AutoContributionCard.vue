<script setup lang="ts">
import { computed } from 'vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import { autoContributionSubtitle, type AutoContribution } from '@/models/pot'

const props = withDefaults(
  defineProps<{
    potId: string
    /** The pot's plan, or null while none is scheduled (docs/api.md §19.1). */
    autoContribution: AutoContribution | null
    /** Masks the amount, like every other amount (T07.10). */
    hidden?: boolean
  }>(),
  { hidden: false },
)

/**
 * The badge of the two states US-21 paints: «Activa» while the plan runs and «Pausada»
 * once the goal paused it. A pause by the person belongs to US-41 (T41.2), so until that
 * story the card shows no badge for it.
 */
const badge = computed(() => {
  const ac = props.autoContribution
  if (ac === null) return null
  if (ac.status === 'active') return { label: 'Activa', state: 'active' }
  return ac.pausedReason === 'goal_achieved' ? { label: 'Pausada', state: 'paused' } : null
})

/** The line under the amount, empty while the model has nothing to announce (models/pot.ts). */
const subtitle = computed(() =>
  props.autoContribution === null ? '' : autoContributionSubtitle(props.autoContribution),
)
</script>

<template>
  <!-- Without a plan the whole card is the tap target that opens the form; with a plan the
       card paints only the two US-21 states (running, or paused by the reached goal), and
       the pause/edit/delete actions arrive with US-41. -->
  <router-link
    v-if="autoContribution === null"
    class="card auto-card"
    :to="{ name: 'auto-contribution', params: { potId } }"
  >
    <div class="row">
      <span>Aportació automàtica</span>
      <span class="chevron" aria-hidden="true">›</span>
    </div>
    <span class="muted small">Encara no n'has programat cap.</span>
  </router-link>

  <section v-else class="card auto-card">
    <span class="card-title">Aportació automàtica</span>
    <div class="row">
      <div class="left">
        <span class="line"><MoneyAmount :cents="autoContribution.amount" :hidden="hidden" /> cada {{ autoContribution.frequency === 'weekly' ? 'setmana' : 'mes' }}</span>
        <span v-if="subtitle" class="sub">{{ subtitle }}</span>
      </div>
      <span v-if="badge" class="badge" :class="badge.state">{{ badge.label }}</span>
    </div>
  </section>
</template>

<style scoped>
/* Components cannot see PotView's scoped styles, so the card surface is repeated here. */
.card {
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1rem 1.25rem;
  margin-bottom: 1rem;
}

.auto-card {
  display: block;
  /* The global `a` rule paints links in the primary colour; the empty card is a surface. */
  color: var(--color-text);
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.chevron {
  flex: none;
  color: var(--color-muted);
}

.muted {
  color: var(--color-muted);
}

.small {
  font-size: 0.875rem;
}

.card-title {
  display: block;
  margin-bottom: 0.5rem;
  color: var(--color-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.left {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.line {
  font-weight: 700;
}

.sub {
  color: var(--color-muted);
  font-size: 0.875rem;
}

.badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

/* Green while the plan runs, muted grey once paused (mockups US-21-programada, US-41-pausada). */
.badge.active {
  background: var(--color-goal-badge-bg);
  color: var(--color-goal-badge-text);
}

.badge.paused {
  background: var(--color-border);
  color: var(--color-muted);
}
</style>
