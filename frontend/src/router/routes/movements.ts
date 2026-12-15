import type { RouteRecordRaw } from 'vue-router'
import { queryText } from '../queryText'

const routes: RouteRecordRaw[] = [
  // The pre-filters travel in `?from=&to=&category=`, so a reload keeps them (US-34).
  {
    path: '/movements',
    name: 'movements',
    component: () => import('@/views/movements/MovementsView.vue'),
    props: (route) => ({
      from: queryText(route.query.from) ?? '',
      to: queryText(route.query.to) ?? '',
      category: queryText(route.query.category),
    }),
  },
  // `props: true` hands the id to the View, so it does not read the route itself.
  { path: '/movements/:movementId', name: 'movement', component: () => import('@/views/movements/MovementDetailView.vue'), props: true },
  { path: '/movements/:movementId/report', name: 'report-movement', component: () => import('@/views/movements/ReportProblemView.vue'), props: true },
]

export { routes }
