<script setup lang="ts">
import { onMounted } from 'vue'
import AppShell from '@/components/AppShell.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import ToastNotice from '@/components/ToastNotice.vue'
import { NOTIFICATION_TYPES, SECURITY_NOTIFICATION } from '@/models/notificationPreferences'
import { useNotificationsViewModel } from '@/viewmodels/profile/useNotificationsViewModel'

const { preferences, isLoading, loadError, notice, saveError, load, toggle, isPending } = useNotificationsViewModel()

onMounted(load)
</script>

<template>
  <AppShell title="Notificacions" back back-to="/profile" back-label="← Perfil">
    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="loadError" class="card">
      <ErrorState :message="loadError" @retry="load" />
    </section>

    <template v-else-if="preferences">
      <section class="card">
        <div v-for="type in NOTIFICATION_TYPES" :key="type.key" class="row">
          <label :for="`notification-${type.key}`" class="text">
            <span class="name">{{ type.label }}</span>
            <span class="description">{{ type.description }}</span>
          </label>
          <input
            :id="`notification-${type.key}`"
            type="checkbox"
            role="switch"
            class="switch"
            :checked="preferences[type.key]"
            :disabled="isPending(type.key)"
            @change="toggle(type.key)"
          />
        </div>
      </section>

      <section class="card">
        <div class="row security-row">
          <div class="text">
            <span class="name">{{ SECURITY_NOTIFICATION.label }}</span>
            <span class="description">{{ SECURITY_NOTIFICATION.description }}</span>
          </div>
          <span class="description always">{{ SECURITY_NOTIFICATION.status }}</span>
        </div>
      </section>

      <p v-if="saveError" class="save-error" role="alert">{{ saveError }}</p>
    </template>

    <ToastNotice v-if="notice" :message="notice" />
  </AppShell>
</template>

<style scoped>
.card {
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 0.25rem 1.25rem;
  margin-bottom: 1rem;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.625rem 0;
  border-bottom: 1px solid var(--color-border);
}

.row:last-child {
  border-bottom: none;
}

.text {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.description {
  font-size: 0.875rem;
  color: var(--color-muted);
}

.always {
  flex: none;
}

/* The switch of the mockup: a 44 x 26 track with a 20 px white knob, purple when on. */
.switch {
  appearance: none;
  position: relative;
  flex: none;
  width: 44px;
  height: 26px;
  margin: 0;
  border-radius: 13px;
  background: #cbd3e1;
  cursor: pointer;
}

.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
}

.switch:checked {
  background: var(--color-primary);
}

.switch:checked::after {
  left: auto;
  right: 3px;
}

.switch:disabled {
  opacity: 0.6;
  cursor: default;
}

.switch:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.save-error {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-error);
}
</style>
