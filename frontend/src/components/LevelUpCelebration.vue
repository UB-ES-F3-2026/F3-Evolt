<script setup lang="ts">
import { Star } from '@lucide/vue'
import PrimaryButton from '@/components/PrimaryButton.vue'
import XpAmount from '@/components/XpAmount.vue'
import type { LevelUpCelebration } from '@/viewmodels/gamification/useLevelUpCelebration'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'

withDefaults(
  defineProps<{
    /** The level reached, or nothing to show. */
    celebration: LevelUpCelebration | null
  }>(),
  {},
)

defineEmits<{ dismiss: [] }>()

const { isHidden } = useBalanceVisibility()
</script>

<template>
  <!-- Over the whole screen, as the mockup US-24-nivell-pujat: «Continuar» goes back to where it was. -->
  <div v-if="celebration" class="celebration" role="dialog" aria-modal="true" :aria-label="`Has pujat al nivell ${celebration.level}!`">
    <div class="circle">
      <Star :size="40" fill="currentColor" />
    </div>
    <p class="title">Has pujat al nivell {{ celebration.level }}!</p>
    <p class="total"><XpAmount :xp="celebration.total" :hidden="isHidden" /> XP en total</p>
    <PrimaryButton class="continue" @click="$emit('dismiss')">Continuar</PrimaryButton>
  </div>
</template>

<style scoped>
.celebration {
  position: fixed;
  inset: 0;
  z-index: 1100;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 1.25rem;
  background: var(--color-surface);
  text-align: center;
}

.circle {
  display: grid;
  place-items: center;
  width: 5rem;
  height: 5rem;
  border-radius: 50%;
  background: var(--color-primary);
  color: var(--color-surface);
}

.title {
  margin: 0.5rem 0 0;
  font-size: 1.5rem;
  font-weight: 700;
}

.total {
  margin: 0;
  color: var(--color-muted);
}

.continue {
  max-width: 20rem;
  margin-top: 1rem;
}
</style>
