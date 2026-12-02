<script setup lang="ts">
import LevelUpCelebration from '@/components/LevelUpCelebration.vue'
import XpNotice from '@/components/XpNotice.vue'
import { useLevelUpCelebration } from '@/viewmodels/gamification/useLevelUpCelebration'
import { useXpNotices } from '@/viewmodels/useXpNotices'

// Here and not in a screen: the XP notices and the celebration outlive the screen that
// asked for them (US-23 and US-24, criterion 4).
const { current, dismiss } = useXpNotices()
const { celebration, dismiss: dismissCelebration } = useLevelUpCelebration()
</script>

<template>
  <router-view />
  <XpNotice :notice="current" @dismiss="dismiss" />
  <LevelUpCelebration :celebration="celebration" @dismiss="dismissCelebration" />
</template>

<style scoped></style>
