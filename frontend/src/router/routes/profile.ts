import type { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  // US-37: reached from the «Canviar la contrasenya ›» row of «Perfil».
  {
    path: '/profile/password',
    name: 'change-password',
    component: () => import('@/views/profile/ChangePasswordView.vue'),
  },
]

export { routes }
