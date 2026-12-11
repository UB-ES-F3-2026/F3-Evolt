<script setup lang="ts">
import { computed, onMounted, useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { CircleCheck } from '@lucide/vue'
import AppShell from '@/components/AppShell.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import {
  WEEKDAY_LABELS,
  autoContributionFrequencyLabel,
  type AutoContributionFrequency,
} from '@/models/pot'
import { useAutoContributionViewModel } from '@/viewmodels/pots/useAutoContributionViewModel'

const props = defineProps<{ potId: string }>()

// The same screen serves create and edit (US-41): edit arrives through the ?mode=edit query,
// and any other value stays in create mode. A computed: the query is part of the address, so
// following a link to the other mode must not leave the screen painting the old job (sec S3).
const route = useRoute()
const mode = computed<'create' | 'edit'>(() => (route.query.mode === 'edit' ? 'edit' : 'create'))

// The ViewModel checks the amount while it is typed, so `amountError` is already there
// before submitting. A server answer (`submitError`) goes under the button and leaves the
// field as it is (US-21, criterion 2 / AC10).
const {
  pot,
  title,
  isLoading,
  loadError,
  amount,
  amountError,
  frequency,
  day,
  isSubmitting,
  submitError,
  confirmation,
  canSubmit,
  buttonLabel,
  load,
  setMode,
  submit,
} = useAutoContributionViewModel(props.potId, { mode: mode.value })

// Switching the address reopens the form for the job the new mode asks for.
watch(mode, (next) => setMode(next))

// The two frequencies of the contract (docs/api.md §19.1), in the order the mockup draws them;
// the wording itself comes from the model, so the card and the form never drift apart.
const frequencyOptions: { value: AutoContributionFrequency; label: string }[] = (
  ['weekly', 'monthly'] as const
).map((value) => ({ value, label: autoContributionFrequencyLabel(value) }))

// This screen's first question is the amount: open the keyboard as soon as the field exists.
const amountInput = useTemplateRef<HTMLInputElement>('amountInput')
watch(amountInput, (input) => input?.focus())

onMounted(load)
</script>

<template>
  <AppShell :title="title">
    <router-link :to="{ name: 'pot', params: { potId } }" class="back-link">
      ← {{ pot?.name ?? 'Guardiola' }}
    </router-link>

    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="loadError" class="card">
      <ErrorState :message="loadError" @retry="load" />
    </section>

    <section v-else-if="confirmation" class="card success" role="status">
      <CircleCheck class="success-icon" :size="40" />
      <p class="success-text">{{ confirmation }}</p>
    </section>

    <form v-else-if="pot" class="card" novalidate @submit.prevent="submit">
      <label class="label" for="auto-amount">Import</label>
      <div class="field" :class="{ invalid: amountError }">
        <input
          id="auto-amount"
          ref="amountInput"
          v-model="amount"
          class="input"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          placeholder="0,00"
          :disabled="isSubmitting"
          :aria-invalid="amountError !== null"
          :aria-describedby="amountError ? 'auto-amount-error' : undefined"
        />
        <span class="currency" aria-hidden="true">€</span>
      </div>
      <p v-if="amountError" id="auto-amount-error" class="error" role="alert">{{ amountError }}</p>

      <fieldset class="chips" :disabled="isSubmitting">
        <legend class="label">Freqüència</legend>
        <label
          v-for="option in frequencyOptions"
          :key="option.value"
          class="chip"
          :class="{ sel: frequency === option.value }"
        >
          <input
            v-model="frequency"
            class="chip-radio"
            type="radio"
            name="frequency"
            :value="option.value"
          />
          {{ option.label }}
        </label>
      </fieldset>

      <label class="label" for="auto-day">
        {{ frequency === 'monthly' ? 'Dia del mes' : 'Dia de la setmana' }}
      </label>
      <select id="auto-day" v-model="day" class="select" :disabled="isSubmitting">
        <!-- The day starts unset: the button waits for a real one (US-21, criterion 2). -->
        <option :value="null" disabled>Tria un dia</option>
        <template v-if="frequency === 'monthly'">
          <option v-for="n in 28" :key="n" :value="n">{{ n }}</option>
        </template>
        <template v-else>
          <option v-for="(label, key) in WEEKDAY_LABELS" :key="key" :value="Number(key)">
            {{ label }}
          </option>
        </template>
      </select>
      <p class="hint">{{ frequency === 'monthly' ? 'Del 1 al 28.' : 'De dilluns a diumenge.' }}</p>

      <button type="submit" class="button" :disabled="!canSubmit">
        {{ buttonLabel }}
      </button>
      <p v-if="submitError" class="error submit-error" role="alert">{{ submitError }}</p>
      <router-link :to="{ name: 'pot', params: { potId } }" class="cancel">Cancel·lar</router-link>
    </form>
  </AppShell>
</template>

<style scoped>
.back-link {
  display: inline-block;
  margin-bottom: 0.75rem;
  font-size: 0.875rem;
}

.card {
  display: flex;
  flex-direction: column;
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1.25rem;
}

.label {
  display: block;
  margin-bottom: 0.25rem;
  padding: 0;
  font-size: 0.875rem;
  color: var(--color-muted);
}

.field {
  display: flex;
  align-items: center;
  margin-bottom: 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.field:focus-within {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 1px var(--color-primary);
}

.field.invalid {
  border-color: var(--color-error);
}

.field.invalid:focus-within {
  box-shadow: 0 0 0 1px var(--color-error);
}

.input {
  flex: 1;
  min-width: 0;
  padding: 0.75rem;
  border: none;
  border-radius: var(--radius);
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-size: 1.5rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.input:focus {
  outline: none;
}

.currency {
  padding-right: 0.75rem;
  font-size: 1.5rem;
  font-weight: 600;
  color: var(--color-muted);
}

/* An error replaces the field's bottom space, so the form does not jump. */
.error {
  margin: -0.75rem 0 1rem;
  font-size: 0.875rem;
  color: var(--color-error);
}

.submit-error {
  margin: 0.5rem 0 0;
  text-align: center;
}

/* Without wrap the legend shares the line with the two flex: 1 chips and squeezes them;
   the mockup wants the label above two half-width pills (like `.colors` in CreatePotView). */
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0 0 1rem;
  padding: 0;
  border: none;
}

.chips .label {
  width: 100%;
}

.chip {
  flex: 1;
  padding: 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  color: var(--color-text);
  text-align: center;
  cursor: pointer;
}

.chip.sel {
  border-color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  font-weight: 600;
}

.chip:focus-within {
  box-shadow: 0 0 0 2px var(--color-primary);
}

.chips:disabled .chip {
  opacity: 0.5;
  cursor: not-allowed;
}

/* The radio stays for the keyboard and screen readers; the whole pill is the target. */
.chip-radio {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.select {
  margin-bottom: 0.25rem;
  padding: 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
}

.select:focus {
  outline: none;
  border-color: var(--color-primary);
  box-shadow: 0 0 0 1px var(--color-primary);
}

/* A hint is read with the field, so it keeps the muted small look of a label. */
.hint {
  margin: 0 0 1rem;
  font-size: 0.8125rem;
  color: var(--color-muted);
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

.success {
  align-items: center;
  gap: 0.75rem;
  padding: 2rem 1.25rem;
  text-align: center;
}

.success-icon {
  color: var(--color-income);
}

.success-text {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
}
</style>
