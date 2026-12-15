import type { RouteRecordRaw } from 'vue-router'

// US-24: «Perfil» from the menu of every screen and from the level row of Inici;
// «Historial d'XP» from «Perfil».
const routes: RouteRecordRaw[] = [
  { path: '/profile', name: 'profile', component: () => import('@/views/gamification/ProfileView.vue') },
  {
    path: '/profile/history',
    name: 'xp-history',
    component: () => import('@/views/gamification/XpHistoryView.vue'),
  },
]

export { routes }
