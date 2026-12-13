import type { RouteRecordRaw } from 'vue-router'

// US-36: «Editar el perfil» from «Perfil»; «Canviar» leads to the new email or phone and then to «Verifica'l».
const routes: RouteRecordRaw[] = [
  { path: '/profile/edit', name: 'edit-profile', component: () => import('@/views/profile/EditProfileView.vue') },
  {
    path: '/profile/edit/identifier',
    name: 'change-identifier',
    component: () => import('@/views/profile/ChangeIdentifierView.vue'),
  },
  {
    path: '/profile/edit/identifier/verify',
    name: 'verify-identifier',
    component: () => import('@/views/profile/VerifyIdentifierView.vue'),
  },
  // US-37: reached from the «Canviar la contrasenya ›» row of «Perfil».
  {
    path: '/profile/password',
    name: 'change-password',
    component: () => import('@/views/profile/ChangePasswordView.vue'),
  },
  // US-38: reached from the «Notificacions ›» row of «Perfil».
  {
    path: '/profile/notifications',
    name: 'notifications',
    component: () => import('@/views/profile/NotificationsView.vue'),
  },
]

export { routes }
