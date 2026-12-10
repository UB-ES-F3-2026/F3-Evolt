<script setup lang="ts">
import { onMounted } from 'vue'
import AppShell from '@/components/AppShell.vue'
import CodeInput from '@/components/CodeInput.vue'
import PrimaryButton from '@/components/PrimaryButton.vue'
import { useVerifyIdentifierViewModel } from '@/viewmodels/profile/useVerifyIdentifierViewModel'

const { identifier, code, codeLength, error, notice, isLocked, isSubmitting, isResending, canSubmit, start, submit, resend } =
  useVerifyIdentifierViewModel()

onMounted(start)
</script>

<template>
  <AppShell
    title="Verifica'l"
    back
    back-to="/profile/edit/identifier"
    back-label="← Canviar l'email o el telèfon"
  >
    <form class="card" novalidate @submit.prevent="submit">
      <p class="intro">Hem enviat un codi a</p>
      <p class="identifier">{{ identifier }}</p>

      <CodeInput
        v-model="code"
        :length="codeLength"
        label="Codi de verificació"
        :invalid="error !== null"
        :disabled="isLocked || isSubmitting"
      />

      <p v-if="error" class="message error" role="alert">{{ error }}</p>
      <p v-else-if="notice" class="message notice" role="status">{{ notice }}</p>

      <PrimaryButton class="verify" :disabled="!canSubmit">Verificar</PrimaryButton>

      <button type="button" class="link" :disabled="isResending" @click="resend">Envia'm un codi nou</button>
    </form>
  </AppShell>
</template>

<style scoped>
.card {
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1.25rem;
  text-align: center;
}

.intro {
  margin: 0;
  color: var(--color-muted);
  font-size: 0.875rem;
}

.identifier {
  margin: 0.25rem 0 1rem;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.message {
  margin: 0.75rem 0 0;
  font-size: 0.875rem;
}

.error {
  color: var(--color-error);
}

.notice {
  color: var(--color-muted);
}

.verify {
  margin-top: 1.25rem;
}

.link {
  margin-top: 1rem;
  padding: 0;
  border: none;
  background: none;
  color: var(--color-primary);
  font: inherit;
  cursor: pointer;
}

.link:disabled {
  color: var(--color-muted);
  cursor: not-allowed;
}
</style>
