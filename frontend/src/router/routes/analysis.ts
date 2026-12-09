import type { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/analisi',
    name: 'analysis',
    component: () => import('@/views/analysis/AnalysisView.vue'),
  },
]

export { routes }
