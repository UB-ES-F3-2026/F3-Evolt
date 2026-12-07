import type { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  // US-15: reached from the menu of every screen; «Demanar diners» lives inside the list.
  { path: '/requests', name: 'money-requests', component: () => import('@/views/requests/MoneyRequestsView.vue') },
  { path: '/requests/new', name: 'new-money-request', component: () => import('@/views/requests/NewMoneyRequestView.vue') },
  // US-16: reached from the menu, under «Sol·licituds enviades».
  {
    path: '/requests/received',
    name: 'received-money-requests',
    component: () => import('@/views/requests/ReceivedMoneyRequestsView.vue'),
  },
  // US-39: «Pagar» on a pending received request opens «Confirmar» with its data.
  {
    path: '/requests/received/:requestId/pay',
    name: 'pay-money-request',
    component: () => import('@/views/requests/PayMoneyRequestView.vue'),
    props: true,
  },
  // US-31: the detail of a split expense, from its card in «Sol·licituds enviades».
  {
    path: '/requests/split/:splitId',
    name: 'split-expense',
    component: () => import('@/views/requests/SplitExpenseView.vue'),
    props: true,
  },
]

export { routes }
