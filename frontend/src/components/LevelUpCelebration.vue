<script setup lang="ts">
import { nextTick, onUnmounted, useTemplateRef, watch } from 'vue'
import { Star } from '@lucide/vue'
import PrimaryButton from '@/components/PrimaryButton.vue'
import XpAmount from '@/components/XpAmount.vue'
import type { LevelUpCelebrationState } from '@/viewmodels/gamification/useLevelUpCelebration'

const props = defineProps<{
  /** The level reached, or nothing to show. */
  celebration: LevelUpCelebrationState | null
  /** Masks the total (••••) in both copies: App drives it with the shared balance visibility. */
  hidden?: boolean
}>()

const emit = defineEmits<{ dismiss: [] }>()

const continueButton = useTemplateRef<InstanceType<typeof PrimaryButton>>('continueButton')

// Plain TS (the type-aware linter) cannot type `.vue` imports (only vue-tsc can), so the
// instance type stays opaque there; all the focus code needs from the instance is its
// root element, read through this narrow shape instead of the `any`-typed `$el`.
interface WithRootElement {
  $el: unknown
}

// Where the focus was when the celebration appeared, so «Continuar» can give it back.
let previousFocus: HTMLElement | null = null

// The listener lives on `document` only while the celebration is on screen: with
// nothing to dismiss, Escape must stay free for whatever sits under the card.
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('dismiss')
}

// Hand the focus back to the element that had it before the celebration appeared,
// but only if it is still in the document (its screen may have changed meanwhile).
function restoreFocus(): void {
  if (previousFocus === null) return
  if (document.contains(previousFocus)) previousFocus.focus()
  previousFocus = null
}

// The card appears long after the app mounted, so `onMounted` would miss it: the focus
// follows «Continuar» as soon as the celebration shows, so the keyboard and the screen
// reader can continue without hunting for the button. `immediate` covers a celebration
// already queued when the component mounts.
watch(
  () => props.celebration,
  async (value) => {
    if (value === null) {
      document.removeEventListener('keydown', onKeydown)
      restoreFocus()
      return
    }
    // Remember the focus before moving it, while it still points at the page.
    // Only HTML elements take `focus()`, so a non-HTML active element (an SVG, say)
    // has nothing restorable.
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.addEventListener('keydown', onKeydown)
    // The button only exists in the DOM once the re-render has run.
    await nextTick()
    const element = (continueButton.value as WithRootElement | null)?.$el
    if (element instanceof HTMLButtonElement) element.focus()
  },
  { immediate: true },
)

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
  // If the celebration is showing when the component unmounts (a logout, a route
  // change), the focus would silently drop to <body>: give it back.
  if (props.celebration !== null) restoreFocus()
})
</script>

<template>
  <!-- Assistive tech only announces content inserted into a live region that already
       existed, so the host must always be rendered (empty when there is nothing to
       say): the celebration's text goes in here, never mounted together with it. -->
  <div class="live-region" role="status" aria-live="polite">
    <template v-if="celebration">
      <p>Has pujat al nivell {{ celebration.level }}!</p>
      <p><XpAmount :xp="celebration.total" :hidden="hidden" /> XP en total</p>
    </template>
  </div>

  <!-- A card fixed under the app bar (mockup US-24-nivell-pujat), not a full-screen
       overlay: the header stays visible and the screen stays reachable, and
       «Continuar» goes back to where it was. -->
  <div v-if="celebration" class="celebration">
    <div class="card">
      <div class="circle" aria-hidden="true">
        <Star :size="32" fill="currentColor" />
      </div>
      <!-- The live region above is the single announced copy: this visible text is
           hidden from assistive tech so it is never read twice. -->
      <div aria-hidden="true">
        <p class="title">Has pujat al nivell {{ celebration.level }}!</p>
        <p class="total"><XpAmount :xp="celebration.total" :hidden="hidden" /> XP en total</p>
      </div>
      <PrimaryButton ref="continueButton" class="continue" @click="emit('dismiss')">Continuar</PrimaryButton>
    </div>
  </div>
</template>

<style scoped>
/* Visually hidden but still in the accessibility tree (standard visually-hidden
   pattern): a `display: none` region is never announced, so the box stays in the
   layout and only shrinks to nothing on screen. */
.live-region {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

/* Under the app bar on the content column, never over it, via the shared layout
   vars: the mockup US-24-nivell-pujat keeps the header and the screen visible. */
.celebration {
  position: fixed;
  top: var(--overlay-top);
  left: var(--page-gutter);
  right: var(--page-gutter);
  z-index: 1000;
  max-width: calc(var(--page-max-width) - 2 * var(--page-gutter));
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
