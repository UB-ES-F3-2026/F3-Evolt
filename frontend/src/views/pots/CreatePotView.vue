<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'
import { Search } from '@lucide/vue'
import AppShell from '@/components/AppShell.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import UserRow from '@/components/UserRow.vue'
import { atUsername, displayName, initials } from '@/models/user'
import { useCreatePotViewModel } from '@/viewmodels/pots/useCreatePotViewModel'

const {
  name,
  target,
  color,
  colorOptions,
  nameError,
  targetError,
  submitError,
  canSubmit,
  isSubmitting,
  touchName,
  submit,
  isShared,
  invitees,
  isMembersFull,
  inviteError,
  query,
  results,
  isSearching,
  hasLoaded,
  searchError,
  isPicked,
  pick,
  removeInvitee,
} = useCreatePotViewModel()

const nameInput = useTemplateRef<HTMLInputElement>('nameInput')
onMounted(() => nameInput.value?.focus())
</script>

<template>
  <AppShell title="Crear guardiola">
    <form class="card" novalidate @submit.prevent="submit">
      <label class="label" for="pot-name">Nom</label>
      <input
        id="pot-name"
        ref="nameInput"
        v-model="name"
        class="input"
        :class="{ invalid: nameError }"
        type="text"
        autocomplete="off"
        placeholder="P. ex. Vacances"
        :disabled="isSubmitting"
        :aria-invalid="nameError !== null"
        :aria-describedby="nameError ? 'pot-name-error' : undefined"
        @blur="touchName"
      />
      <p v-if="nameError" id="pot-name-error" class="error" role="alert">{{ nameError }}</p>

      <label class="label" for="pot-target">Objectiu (opcional)</label>
      <div class="amount" :class="{ invalid: targetError }">
        <input
          id="pot-target"
          v-model="target"
          class="amount-input"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          placeholder="0,00"
          :disabled="isSubmitting"
          :aria-invalid="targetError !== null"
          :aria-describedby="targetError ? 'pot-target-error' : undefined"
        />
        <span class="currency" aria-hidden="true">€</span>
      </div>
      <p v-if="targetError" id="pot-target-error" class="error" role="alert">{{ targetError }}</p>

      <fieldset class="colors" :disabled="isSubmitting">
        <legend class="label">Color</legend>
        <label v-for="option in colorOptions" :key="option.value" class="swatch" :title="option.label">
          <input v-model="color" class="swatch-input" type="radio" name="pot-color" :value="option.value" />
          <span
            class="swatch-dot"
            :style="{ background: `var(--color-pot-${option.value})` }"
            aria-hidden="true"
          />
          <span class="visually-hidden">{{ option.label }}</span>
        </label>
      </fieldset>

      <!-- US-32: a shared pot invites 1 to 4 people, the creator being the fifth member. -->
      <div class="switch-row">
        <div class="switch-label">
          <span>Compartida</span>
          <span class="muted">Com a màxim 5 membres</span>
        </div>
        <input
          v-model="isShared"
          class="switch-input"
          type="checkbox"
          role="switch"
          aria-label="Compartida"
          :disabled="isSubmitting"
        />
      </div>

      <template v-if="isShared">
        <label class="label" for="pot-invite">Convidar</label>
        <label class="search">
          <Search class="search-icon" :size="20" aria-hidden="true" />
          <span class="visually-hidden">Cerca una persona</span>
          <input
            id="pot-invite"
            v-model="query"
            class="search-input"
            type="search"
            placeholder="@usuari, telèfon o email"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            :disabled="isSubmitting"
          />
        </label>

        <ul v-if="invitees.length > 0" class="invitees">
          <li v-for="invitee in invitees" :key="invitee.id" class="invitee">
            <span class="avatar" aria-hidden="true">{{ initials(invitee) }}</span>
            <div class="details">
              <p class="name">{{ displayName(invitee) }}</p>
              <p class="username">{{ atUsername(invitee) }}</p>
            </div>
            <span class="badge">Convidat</span>
            <button
              type="button"
              class="remove"
              :aria-label="`Treu ${displayName(invitee)}`"
              @click="removeInvitee(invitee.id)"
            >
              ×
            </button>
          </li>
        </ul>

        <p v-if="searchError" class="error invite-error" role="alert">{{ searchError }}</p>
        <LoadingIndicator v-else-if="isSearching" />
        <!-- At four invitees the pot is full: the search says so instead of offering a fifth. -->
        <p v-else-if="isMembersFull" class="hint">Màxim 5 membres</p>
        <ul v-else-if="results.length > 0" class="results">
          <UserRow
            v-for="user in results"
            :key="user.id"
            :user="user"
            :selected="isPicked(user.id)"
            @select="pick(user)"
          />
        </ul>
        <p v-else-if="hasLoaded && query.trim() !== ''" class="hint">No hi ha resultats</p>
      </template>

      <p v-if="inviteError" class="error invite-error" role="alert">{{ inviteError }}</p>

      <p v-if="submitError" class="error submit-error" role="alert">{{ submitError }}</p>

      <button type="submit" class="button" :disabled="!canSubmit">
        {{ isSubmitting ? 'Creant…' : 'Crear' }}
      </button>
      <router-link :to="{ name: 'pots' }" class="cancel">Cancel·lar</router-link>
    </form>
  </AppShell>
</template>

<style scoped>
.card {
  display: flex;
  flex-direction: column;
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1.25rem;
}

.label {
  margin-bottom: 0.25rem;
  padding: 0;
  font-size: 0.875rem;
  color: var(--color-muted);
}

.input,
.amount {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.input {
  margin-bottom: 1rem;
  padding: 0.75rem;
  color: var(--color-text);
  font: inherit;
}

.input:focus {
  outline: none;
  border-color: var(--color-primary);
  box-shadow: 0 0 0 1px var(--color-primary);
}

.amount {
  display: flex;
  align-items: center;
  margin-bottom: 1rem;
}

.amount:focus-within {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 1px var(--color-primary);
}

.amount-input {
  flex: 1;
  min-width: 0;
  padding: 0.75rem;
  border: none;
  border-radius: var(--radius);
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-variant-numeric: tabular-nums;
}

.amount-input:focus {
  outline: none;
}

.currency {
  padding-right: 0.75rem;
  color: var(--color-muted);
}

.input.invalid,
.amount.invalid {
  border-color: var(--color-error);
}

.input.invalid:focus,
.amount.invalid:focus-within {
  box-shadow: 0 0 0 1px var(--color-error);
}

/* An error replaces the field's bottom space, so the form does not jump. */
.error {
  margin: -0.75rem 0 1rem;
  font-size: 0.875rem;
  color: var(--color-error);
}

.submit-error {
  margin-top: 0;
}

.colors {
  display: flex;
  flex-wrap: wrap;
  gap: 0.625rem;
  margin: 0 0 1.25rem;
  padding: 0;
  border: none;
}

.colors .label {
  width: 100%;
}

.swatch {
  position: relative;
  cursor: pointer;
}

.swatch-input {
  position: absolute;
  opacity: 0;
}

.swatch-dot {
  display: block;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 50%;
  box-shadow: 0 0 0 2px var(--color-surface);
}

.swatch-input:checked + .swatch-dot {
  box-shadow:
    0 0 0 2px var(--color-surface),
    0 0 0 4px var(--color-text);
}

.swatch-input:focus-visible + .swatch-dot {
  outline: 2px solid var(--color-primary);
  outline-offset: 4px;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid var(--color-border);
}

.switch-label {
  display: flex;
  flex-direction: column;
}

.muted {
  font-size: 0.8125rem;
  color: var(--color-muted);
}

/* The checkbox itself is the switch (role="switch"): no extra wrapper to keep in sync. */
.switch-input {
  flex: none;
  width: 2.75rem;
  height: 1.625rem;
  margin: 0;
  border-radius: 999px;
  background: var(--color-border);
  cursor: pointer;
  appearance: none;
  position: relative;
}

.switch-input::after {
  content: '';
  position: absolute;
  top: 0.1875rem;
  left: 0.1875rem;
  width: 1.25rem;
  height: 1.25rem;
  border-radius: 50%;
  background: var(--color-surface);
  transition: transform 0.15s ease;
}

.switch-input:checked {
  background: var(--color-primary);
}

.switch-input:checked::after {
  transform: translateX(1.125rem);
}

.switch-input:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.search {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
  padding: 0 0.875rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.search:focus-within {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-primary) 15%, transparent);
}

.search-icon {
  flex: none;
  color: var(--color-muted);
}

.search-input {
  flex: 1;
  min-width: 0;
  padding: 0.75rem 0;
  border: none;
  background: transparent;
  color: var(--color-text);
  font: inherit;
}

.search-input:focus {
  outline: none;
}

.invitees,
.results {
  margin: 0 0 0.75rem;
  padding: 0;
}

.invitee {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.625rem 0;
  list-style: none;
}

.invitee + .invitee {
  border-top: 1px solid var(--color-border);
}

.avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  color: var(--color-primary);
  font-weight: 700;
}

.details {
  flex: 1;
  min-width: 0;
}

.name,
.username {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.username {
  font-size: 0.8125rem;
  color: var(--color-muted);
}

.badge {
  flex: none;
  padding: 0.0625rem 0.5rem;
  border-radius: 999px;
  background: var(--color-status-pending-bg);
  color: var(--color-status-pending-text);
  font-size: 0.75rem;
  font-weight: 600;
}

.remove {
  flex: none;
  padding: 0 0.25rem;
  border: none;
  background: none;
  color: var(--color-muted);
  font-size: 1.125rem;
  cursor: pointer;
}

.hint {
  margin: 0 0 0.75rem;
  font-size: 0.875rem;
  color: var(--color-muted);
}

.invite-error {
  margin: 0 0 0.75rem;
}

.button {
  padding: 0.75rem;
  border: none;
  border-radius: var(--radius);
  background: var(--color-primary);
  color: var(--color-surface);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.cancel {
  margin-top: 0.75rem;
  font-size: 0.875rem;
  text-align: center;
}
</style>
