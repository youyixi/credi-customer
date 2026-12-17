import { createRouter, createWebHashHistory } from 'vue-router';
import Dashboard from './views/Dashboard.vue';
import Customers from './views/Customers.vue';
import CustomerDetail from './views/CustomerDetail.vue';
import Reports from './views/Reports.vue';
import Login from './views/Login.vue';
import AdminUsers from './views/AdminUsers.vue';
import { getToken, getUser } from './api.js';

const routes = [
  { path: '/login', name: 'login', component: Login, meta: { title: '登录' } },
  { path: '/', name: 'dashboard', component: Dashboard, meta: { title: '概览' } },
  { path: '/customers', name: 'customers', component: Customers, meta: { title: '客户' } },
  { path: '/customers/:id', name: 'customer-detail', component: CustomerDetail, meta: { title: '客户详情' } },
  { path: '/reports', name: 'reports', component: Reports, meta: { title: '报表' } },
  { path: '/admin/users', name: 'admin-users', component: AdminUsers, meta: { title: '账号管理', admin: true } },
];

const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior() { return { top: 0 }; },
});

router.beforeEach((to) => {
  const token = getToken();
  if (to.path !== '/login' && !token) return { path: '/login' };
  if (to.path === '/login' && token) return { path: '/' };
  if (to.meta.admin) {
    const u = getUser();
    if (!u || u.role !== 'admin') return { path: '/' };
  }
  return true;
});

router.afterEach((to) => {
  document.title = `${to.meta.title || ''} · CrediCustomer`;
});

export default router;