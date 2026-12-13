<script setup lang="ts">
import { onMounted } from 'vue'
import AppShell from '@/components/AppShell.vue'
import ErrorState from '@/components/ErrorState.vue'
import FormField from '@/components/FormField.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import PrimaryButton from '@/components/PrimaryButton.vue'
import ToastNotice from '@/components/ToastNotice.vue'
import { MAX_NAME_LENGTH } from '@/models/profile'
import { useEditProfileViewModel } from '@/viewmodels/profile/useEditProfileViewModel'

const { profile, avatar, name, nameError, canSave, isLoading, loadError, saveError, notice, start, load, save } =
  useEditProfileViewModel()

onMounted(start)
</script>

<template>
  <AppShell title="Editar el perfil" back back-to="/profile" back-label="← Perfil">
    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="loadError" class="card">
      <ErrorState :message="loadError" @retry="load" />
    </section>

    <form v-else-if="profile" class="card" novalidate @submit.prevent="save">
      <p class="avatar" aria-hidden="true">{{ avatar }}</p>

      <!-- No message for the limit: the field just stops at 40 characters (US-36, EPP-18). -->
      <FormField id="name" v-model="name" label="Nom visible" :maxlength="MAX_NAME_LENGTH" :error="nameError" />

      <!-- The @username cannot be edited: a disabled, greyed field. -->
      <FormField id="username" :model-value="`@${profile.username}`" label="@usuari" disabled />

      <div class="identifier">
        <span id="identifier-label" class="label">Email o telèfon</span>
        <div class="identifier-box" aria-labelledby="identifier-label">
          <span class="identifier-value">{{ profile.identifier }}</span>
          <router-link :to="{ name: 'change-identifier' }" class="change">Canviar</router-link>
        </div>
      </div>

      <PrimaryButton :disabled="!canSave">Desar</PrimaryButton>
      <p v-if="saveError" class="message" role="alert">{{ saveError }}</p>
    </form>

    <ToastNotice v-if="notice" :message="notice" />
  </AppShell>
</template>

<style scoped>
.card {
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1.25rem;
}

.avatar {
  display: grid;
  place-items: center;
  width: 4.5rem;
  height: 4.5rem;
  margin: 0 auto 1.25rem;
  border-radius: 50%;
  /* Same colours as the avatars of UserRow, as in the mockup US-36-editar. */
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  color: var(--color-primary);
  font-size: 1.5rem;
  font-weight: 700;
}

.identifier {
  margin-bottom: 1.25rem;
}

.label {
  display: block;
  margin-bottom: 0.25rem;
  font-size: 0.875rem;
  color: var(--color-muted);
}

.identifier-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.identifier-value {
  min-width: 0;
  overflow-wrap: anywhere;
}

.change {
  flex: none;
  color: var(--color-primary);
  font-weight: 600;
}

.message {
  margin: 0.75rem 0 0;
  font-size: 0.875rem;
  color: var(--color-error);
  text-align: center;
}
</style>
