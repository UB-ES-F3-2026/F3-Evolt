<script setup lang="ts">
import { onMounted } from 'vue'
import { ChevronRight } from '@lucide/vue'
import AppShell from '@/components/AppShell.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import ToastNotice from '@/components/ToastNotice.vue'
import XpAmount from '@/components/XpAmount.vue'
import XpLevelBar from '@/components/XpLevelBar.vue'
import XpProgressLine from '@/components/XpProgressLine.vue'
import { useProfileViewModel } from '@/viewmodels/gamification/useProfileViewModel'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'

const { status, isLoading, error, notice, showNavigationNotice, load } = useProfileViewModel()
const { isHidden } = useBalanceVisibility()

// Every visit reads the level again: an action on another screen can have raised it.
onMounted(() => {
  showNavigationNotice()
  void load()
})
</script>

<template>
  <AppShell title="Perfil" back>
    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="error" class="card">
      <ErrorState :message="error" @retry="load" />
    </section>

    <template v-else-if="status">
      <section class="card level-card">
        <p class="label">Nivell</p>
        <p class="level">{{ status.level }}</p>
        <p class="total"><XpAmount :xp="status.total" :hidden="isHidden" /> XP en total</p>
        <XpLevelBar class="bar" :percentage="status.percentage" :hidden="isHidden" />
        <p class="progress"><XpProgressLine :status="status" :hidden="isHidden" /></p>
        <p v-if="status.nextLevel === null" class="max">Has arribat al nivell màxim</p>
        <!-- A malformed answer can carry `remainingXp: null` with a next level: there is
             nothing to say, and `?? 0` would invent «Et falten 0 XP». -->
        <p v-else-if="status.remainingXp !== null" class="hint">
          Et falten <XpAmount :xp="status.remainingXp" :hidden="isHidden" /> XP per al nivell
          {{ status.nextLevel }}
        </p>
      </section>

      <section class="card">
        <router-link :to="{ name: 'edit-profile' }" class="row-link edit-row">
          <span>Editar el perfil</span>
          <ChevronRight :size="20" class="chevron" />
        </router-link>
        <router-link :to="{ name: 'change-password' }" class="row-link password-row">
          <span>Canviar la contrasenya</span>
          <ChevronRight :size="20" class="chevron" />
        </router-link>
        <router-link :to="{ name: 'notifications' }" class="row-link notifications-row">
          <span>Notificacions</span>
          <ChevronRight :size="20" class="chevron" />
        </router-link>
        <router-link :to="{ name: 'xp-history' }" class="row-link history-row">
          <span>Historial d'XP</span>
          <ChevronRight :size="20" class="chevron" />
        </router-link>
      </section>
    </template>

    <ToastNotice v-if="notice" :message="notice" />
  </AppShell>
</template>

<style scoped>
.card {
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1rem 1.25rem;
  margin-bottom: 1rem;
}

/* The level card is centered, as in the mockup US-24-perfil. */
.level-card {
  text-align: center;
}

.label {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--color-muted);
}

.level {
  margin: 0.25rem 0;
  font-size: 3.5rem;
  font-weight: 800;
  line-height: 1.1;
  color: var(--color-primary);
}

.total {
  margin: 0;
  color: var(--color-muted);
}

.bar {
  margin: 0.875rem 0 0.375rem;
}

.progress {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 700;
}

.max,
.hint {
  margin: 0.25rem 0 0;
  font-size: 0.875rem;
  color: var(--color-muted);
}

.row-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  /* A taller tap target that reaches into the card's own padding, so the card keeps
     its size (same hit area as the Inici level row). */
  padding: 0.5rem 0;
  margin: -0.5rem 0;
}

/* Two rows in a card: the margins cancel out, so their tap areas touch without overlapping. */
.row-link + .row-link {
  margin-top: 0.5rem;
}

.chevron {
  color: var(--color-muted);
}
</style>
