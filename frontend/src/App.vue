<script setup lang="ts">
import LevelUpCelebration from '@/components/LevelUpCelebration.vue'
import XpNotice from '@/components/XpNotice.vue'
import { useLevelUpCelebration } from '@/viewmodels/gamification/useLevelUpCelebration'
import { useBalanceVisibility } from '@/viewmodels/useBalanceVisibility'
import { useXpNotices } from '@/viewmodels/useXpNotices'

// Here and not in a screen: the XP notices and the celebration outlive the screen that
// asked for them (US-23 and US-24, criterion 4).
const { current, dismiss } = useXpNotices()
const { celebration, dismiss: dismissCelebration } = useLevelUpCelebration()
// App renders the celebration above every screen, so the single balance-visibility preference
// is read here and passed down; the component must not read global state.
const { isHidden } = useBalanceVisibility()
</script>

<template>
  <router-view />
  <XpNotice :notice="current" @dismiss="dismiss" />
  <LevelUpCelebration :celebration="celebration" :hidden="isHidden" @dismiss="dismissCelebration" />
</template>

<style scoped></style>
