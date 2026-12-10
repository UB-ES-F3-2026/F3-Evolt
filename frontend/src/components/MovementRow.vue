<script setup lang="ts">
import { computed } from 'vue'
import {
  ArrowLeftRight,
  Briefcase,
  Bus,
  PiggyBank,
  Receipt,
  ShoppingBag,
  Utensils,
  Wallet,
  type LucideIcon,
} from '@lucide/vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import HiddenAmount from '@/components/HiddenAmount.vue'
import MoneyAmount from '@/components/MoneyAmount.vue'
import { formatDateTime } from '@/models/date'
import { movementFxLabel, type Movement, type MovementIcon } from '@/models/movement'

// The root element is an <li>: render rows inside a <ul>.
const props = withDefaults(
  defineProps<{
    movement: Movement
    /** Masks the amount, like the balance (T07.10). */
    hidden?: boolean
    /** Where tapping the row goes. Without it, the row does not react (a pot's history has no detail). */
    to?: RouteLocationRaw
  }>(),
  { hidden: false, to: undefined },
)

// One visual icon per value of the closed `icon` list (docs/api.md §3).
const ICON_COMPONENTS: Record<MovementIcon, LucideIcon> = {
  topup: Wallet,
  salary: Briefcase,
  transfer: ArrowLeftRight,
  shopping: ShoppingBag,
  food: Utensils,
  transport: Bus,
  savings: PiggyBank,
  other: Receipt,
}

// fromApiMovement already maps unknown icons to `other`; the row still guards itself.
const iconComponent = computed(() => ICON_COMPONENTS[props.movement.icon] ?? ICON_COMPONENTS.other)
// An exchange's commission (US-29, criterion 6): no line when there is none or it is 0.
const hasCommission = computed(() => (props.movement.commission ?? 0) > 0)
// Conversion line of a euro movement paid in another currency (US-42 criteri 5,
// docs/api.md §21.4). Null also for a code outside §12.1: no label can be
// written there, so the line drops instead of breaking the row.
const fxLabel = computed(() => (props.movement.fx ? movementFxLabel(props.movement.fx) : null))
const isIncome = computed(() => props.movement.type === 'income')
</script>

<template>
  <li class="movement-row">
    <component :is="to ? RouterLink : 'div'" :to="to" class="row">
      <span class="icon">
        <component :is="iconComponent" :size="20" />
      </span>
      <div class="details">
        <p class="concept">{{ movement.concept }}</p>
        <time class="date" :datetime="movement.date">{{ formatDateTime(movement.date) }}</time>
        <p v-if="fxLabel" class="fx">
          <HiddenAmount v-if="hidden" />
          <span v-else>{{ fxLabel }}</span>
        </p>
        <p v-if="hasCommission" class="commission">
          Comissió: <MoneyAmount :cents="movement.commission ?? 0" :hidden="hidden" />
        </p>
      </div>
      <MoneyAmount
        class="amount"
        :class="isIncome ? 'income' : 'expense'"
        :cents="movement.amount"
        :sign="isIncome ? 'positive' : 'negative'"
        :hidden="hidden"
      />
    </component>
  </li>
</template>

<style scoped>
.movement-row {
  list-style: none;
}

.row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.625rem 0;
  color: inherit;
}

.icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  background: var(--color-bg);
  color: var(--color-muted);
}

.details {
  flex: 1;
  min-width: 0;
}

.concept {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.date {
  font-size: 0.8125rem;
  color: var(--color-muted);
}

.commission,
.fx {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--color-muted);
}

.amount {
  flex: none;
  font-weight: 600;
}

.income {
  color: var(--color-income-text);
}

.expense {
  color: var(--color-expense);
}
</style>
