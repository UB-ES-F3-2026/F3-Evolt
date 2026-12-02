<script setup lang="ts">
import XpNotice from '@/components/XpNotice.vue'
import { useXpNotices } from '@/viewmodels/useXpNotices'

// Here and not in a screen: the XP notices outlive the screen that asked for them (US-23).
const { current, dismiss } = useXpNotices()
</script>

<template>
  <router-view />
  <XpNotice :notice="current" @dismiss="dismiss" />
</template>

<style scoped></style>
