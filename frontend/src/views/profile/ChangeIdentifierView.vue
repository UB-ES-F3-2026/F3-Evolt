<script setup lang="ts">
import AppShell from '@/components/AppShell.vue'
import FormField from '@/components/FormField.vue'
import PrimaryButton from '@/components/PrimaryButton.vue'
import { useChangeIdentifierViewModel } from '@/viewmodels/profile/useChangeIdentifierViewModel'

const { identifier, error, isSending, canSend, send } = useChangeIdentifierViewModel()
</script>

<template>
  <AppShell
    title="Canviar l'email o el telèfon"
    back
    back-to="/profile/edit"
    back-label="← Editar el perfil"
  >
    <form class="card" novalidate @submit.prevent="send">
      <!-- The error goes under the input, as in the mockup US-36-email-repetit. -->
      <FormField
        id="identifier"
        v-model="identifier"
        label="Email o telèfon nou"
        autocomplete="off"
        :error="error"
        :disabled="isSending"
      />

      <PrimaryButton :disabled="!canSend">Enviar codi</PrimaryButton>
    </form>
  </AppShell>
</template>

<style scoped>
.card {
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1.25rem;
}
</style>
