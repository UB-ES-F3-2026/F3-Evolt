<script setup lang="ts">
import AppShell from '@/components/AppShell.vue'
import FormField from '@/components/FormField.vue'
import PrimaryButton from '@/components/PrimaryButton.vue'
import { useChangePasswordViewModel } from '@/viewmodels/profile/useChangePasswordViewModel'

const {
  currentPassword,
  newPassword,
  repeatPassword,
  currentPasswordError,
  newPasswordError,
  repeatPasswordError,
  submitError,
  canSubmit,
  isSubmitting,
  submit,
} = useChangePasswordViewModel()
</script>

<template>
  <AppShell title="Canviar la contrasenya" back back-to="/profile" back-label="← Perfil">
    <form class="card" novalidate @submit.prevent="submit">
      <FormField
        id="current-password"
        v-model="currentPassword"
        label="Contrasenya actual"
        type="password"
        autocomplete="current-password"
        :error="currentPasswordError"
        :disabled="isSubmitting"
      />
      <FormField
        id="new-password"
        v-model="newPassword"
        label="Contrasenya nova"
        type="password"
        autocomplete="new-password"
        :error="newPasswordError"
        :disabled="isSubmitting"
      />
      <p class="hint">Mínim 8 caràcters, amb una majúscula i un número.</p>
      <FormField
        id="repeat-password"
        v-model="repeatPassword"
        label="Repeteix la contrasenya nova"
        type="password"
        autocomplete="new-password"
        :error="repeatPasswordError"
        :disabled="isSubmitting"
      />

      <p v-if="submitError" class="error" role="alert">{{ submitError }}</p>

      <PrimaryButton :disabled="!canSubmit">
        Canviar la contrasenya
      </PrimaryButton>
    </form>
  </AppShell>
</template>

<style scoped>
.card {
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1.25rem;
}

/* Right under «Contrasenya nova»: it cancels the space the field leaves below itself. */
.hint {
  margin: -0.5rem 0 1rem;
  font-size: 0.875rem;
  color: var(--color-muted);
}

.error {
  margin: 0 0 1rem;
  font-size: 0.875rem;
  color: var(--color-error);
}
</style>
