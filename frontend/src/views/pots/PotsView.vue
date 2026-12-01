<script setup lang="ts">
import { onMounted } from 'vue'
import { Plus } from '@lucide/vue'
import AppShell from '@/components/AppShell.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import PotInvitationCard from '@/components/PotInvitationCard.vue'
import PotRow from '@/components/PotRow.vue'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'
import { usePotsViewModel } from '@/viewmodels/pots/usePotsViewModel'

const { pots, invitations, isLoading, error, actionError, busyPotId, isEmpty, load, accept, reject } =
  usePotsViewModel()
const { isHidden } = useBalanceVisibility()

// Every visit reloads, so a pot created on the form shows up when coming back.
onMounted(load)
</script>

<template>
  <AppShell title="Guardioles" back>
    <LoadingIndicator v-if="isLoading" />

    <section v-else-if="error" class="card">
      <ErrorState :message="error" @retry="load" />
    </section>

    <template v-else>
      <!-- US-32 criterion 2: the invitations are the first thing on the screen. -->
      <ul v-if="invitations.length > 0" class="invitations">
        <li v-for="invitation in invitations" :key="invitation.potId">
          <PotInvitationCard
            :invitation="invitation"
            :busy="busyPotId === invitation.potId"
            :hidden="isHidden"
            @accept="accept(invitation.potId)"
            @reject="reject(invitation.potId)"
          />
        </li>
      </ul>
      <!-- Outside the list: a stale invitation still has to explain itself once it is gone. -->
      <p v-if="actionError" class="error action-error" role="alert">{{ actionError }}</p>

      <section v-if="isEmpty" class="card empty">
        <EmptyState message="Encara no tens cap guardiola" />
        <router-link :to="{ name: 'create-pot' }" class="create">Crear guardiola</router-link>
      </section>

      <section v-else-if="pots.length > 0" class="card">
        <ul class="pots">
          <PotRow v-for="pot in pots" :key="pot.id" :pot="pot" :hidden="isHidden" />
        </ul>
      </section>

      <router-link v-if="!isEmpty" :to="{ name: 'create-pot' }" class="create">
        <Plus :size="18" />
        Crear guardiola
      </router-link>
    </template>
  </AppShell>
</template>

<style scoped>
.card {
  background: var(--color-surface);
  border-radius: var(--radius);
  padding: 1rem 1.25rem;
  margin-bottom: 1rem;
}

.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-bottom: 1.5rem;
}

.invitations {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
}

/* Under the invitation cards, where the answer was asked for (US-32 criterion 10). */
.error {
  margin: 0 0 1rem;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-error);
}

.pots {
  margin: 0;
  padding: 0;
}

.create {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.625rem 1rem;
  border-radius: var(--radius);
  background: var(--color-primary);
  color: var(--color-surface);
  font-weight: 600;
}
</style>
