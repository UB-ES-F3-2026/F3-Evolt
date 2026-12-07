<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { Star } from '@lucide/vue'
import PrimaryButton from '@/components/PrimaryButton.vue'
import XpAmount from '@/components/XpAmount.vue'
import type { LevelUpCelebration } from '@/viewmodels/gamification/useLevelUpCelebration'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'

const props = withDefaults(
  defineProps<{
    /** The level reached, or nothing to show. */
    celebration: LevelUpCelebration | null
  }>(),
  {},
)

defineEmits<{ dismiss: [] }>()

const { isHidden } = useBalanceVisibility()

const continueButton = ref<{ $el?: unknown } | null>(null)

// The card appears long after the app mounted, so `onMounted` would miss it: the focus
// follows «Continuar» as soon as the celebration shows, so the keyboard and the screen
// reader can continue without hunting for the button.
watch(
  () => props.celebration,
  async (value) => {
    if (value === null) return
    // The button only exists in the DOM once the re-render has run.
    await nextTick()
    const button = continueButton.value?.$el as HTMLButtonElement | null
    button?.focus()
  },
)
</script>

<template>
  <!-- A card fixed under the app bar (mockup US-24-nivell-pujat), not a full-screen
       overlay: the header stays visible and the screen stays reachable, and
       «Continuar» goes back to where it was. -->
  <div v-if="celebration" class="celebration" role="status">
    <div class="card">
      <div class="circle" aria-hidden="true">
        <Star :size="32" fill="currentColor" />
      </div>
      <p class="title">Has pujat al nivell {{ celebration.level }}!</p>
      <p class="total"><XpAmount :xp="celebration.total" :hidden="isHidden" /> XP en total</p>
      <PrimaryButton ref="continueButton" class="continue" @click="$emit('dismiss')">Continuar</PrimaryButton>
    </div>
  </div>
</template>

<style scoped>
/* Under the app bar on the content column (top 4.5rem like the XP notices), never
   over it: the mockup US-24-nivell-pujat keeps the header and the screen visible.
   The card lines up with the page's cards: AppShell's .content is max-width 48rem
   minus its 1.25rem padding on each side = 45.5rem. */
.celebration {
  position: fixed;
  top: 4.5rem;
  left: 1.25rem;
  right: 1.25rem;
  z-index: 1000;
  max-width: 45.5rem;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  animation: card-in 160ms ease-out;
}

@keyframes card-in {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .celebration {
    animation: none;
  }
}

/* The whole celebration is one visual unit, so the card holds the star, the text
   and the button. The scroll limit lives here (not on the container) so the
   container never clips the card's shadow, and «Continuar» stays reachable even
   on very short landscape screens. */
.card {
  max-height: calc(100vh - 5.25rem);
  padding: 2.25rem 1.25rem;
  overflow-y: auto;
  border-radius: var(--radius);
  background: var(--color-surface);
  box-shadow: 0 8px 24px color-mix(in srgb, var(--color-text) 12%, transparent);
  text-align: center;
}

.circle {
  display: grid;
  place-items: center;
  width: 4rem;
  height: 4rem;
  margin: 0 auto 0.875rem;
  border-radius: 50%;
  background: var(--color-primary);
  color: var(--color-surface);
}

.title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 700;
  line-height: 1.5;
}

.total {
  margin: 0.25rem 0 0;
  color: var(--color-muted);
}

.continue {
  margin-top: 1.25rem;
}
</style>
