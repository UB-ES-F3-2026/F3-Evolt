<script setup lang="ts">
import { Menu } from '@lucide/vue'
import type { RouteLocationRaw } from 'vue-router'
import { useSessionMenuViewModel } from '@/viewmodels/useSessionMenuViewModel'

withDefaults(defineProps<{ title: string; back?: boolean; backTo?: RouteLocationRaw; backLabel?: string }>(), {
  back: false,
  backTo: '/',
  backLabel: '← Inici',
})

// The one component with a ViewModel: every screen has this header, so the alternative
// is repeating the same menu and its logout in all of them.
const { isLoggedIn, logOut } = useSessionMenuViewModel()
</script>

<template>
  <div class="shell">
    <header class="header">
      <router-link v-if="back" :to="backTo" class="back">{{ backLabel }}</router-link>
      <h1 class="title">{{ title }}</h1>
      <details v-if="isLoggedIn" class="menu">
        <summary class="menu-button" aria-label="Menú" title="Menú">
          <Menu :size="20" />
        </summary>
        <div class="menu-list">
          <!-- US-24: first item of the menu, as in the mockup US-24-acces-menu. -->
          <router-link :to="{ name: 'profile' }" class="menu-item">Perfil</router-link>
          <!-- US-12: above «Sol·licituds enviades», as in the mockup US-12-acces-menu. -->
          <router-link :to="{ name: 'account-details' }" class="menu-item">Dades del compte</router-link>
          <!-- US-34: between «Dades del compte» and «Sol·licituds enviades», as in the mockup US-34-acces-menu. -->
          <router-link :to="{ name: 'analysis' }" class="menu-item">Anàlisi</router-link>
          <!-- US-15: Inici → menú → «Sol·licituds enviades» (PO decision: no card in Inici). -->
          <router-link :to="{ name: 'money-requests' }" class="menu-item">Sol·licituds enviades</router-link>
          <!-- US-16: just under «Sol·licituds enviades»; Inici keeps its 4 buttons. -->
          <router-link :to="{ name: 'received-money-requests' }" class="menu-item">Sol·licituds rebudes</router-link>
          <button type="button" class="menu-item" @click="logOut">Tancar sessió</button>
        </div>
      </details>
    </header>
    <main class="content">
      <slot />
    </main>
  </div>
</template>

<style scoped>
.shell {
  min-height: 100vh;
}

.header {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1rem var(--page-gutter);
  background: var(--color-surface);
  border-bottom: 1px solid #e6ebf4;
}

.title {
  margin: 0;
  font-size: 1.25rem;
}

.back {
  display: inline-block;
  flex: none;
  padding: 0.375rem 0.75rem;
  border: 1px solid var(--color-primary);
  border-radius: var(--radius);
  color: var(--color-primary);
  font-size: 0.875rem;
  /* «← Sol·licituds» stays on one line next to a long title (US-31). */
  white-space: nowrap;
}

.menu {
  position: relative;
  margin-left: auto;
}

.menu-button {
  display: grid;
  place-items: center;
  padding: 0.375rem;
  border-radius: 50%;
  color: var(--color-muted);
  cursor: pointer;
  list-style: none;
}

.menu-button::-webkit-details-marker {
  display: none;
}

.menu-button:hover {
  background: var(--color-bg);
}

.menu-list {
  position: absolute;
  top: 100%;
  right: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  margin-top: 0.25rem;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.menu-item {
  padding: 0.625rem 1rem;
  border: none;
  background: var(--color-surface);
  text-align: left;
  color: var(--color-text);
  font: inherit;
  font-size: 0.875rem;
  white-space: nowrap;
  cursor: pointer;
}

.menu-item:hover {
  background: var(--color-bg);
}

.content {
  padding: var(--page-gutter);
  max-width: var(--page-max-width);
  margin: 0 auto;
}
</style>
