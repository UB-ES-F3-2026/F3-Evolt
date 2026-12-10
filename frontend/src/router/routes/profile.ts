import type { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  // US-38: reached from the «Notificacions ›» row of «Perfil».
  {
    path: '/profile/notifications',
    name: 'notifications',
    component: () => import('@/views/profile/NotificationsView.vue'),
  },
]

export { routes }
