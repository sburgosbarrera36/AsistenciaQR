import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '../stores/auth';

const LoginView = () => import('../views/LoginView.vue');
const AppShell = () => import('../views/AppShell.vue');
const DashboardView = () => import('../views/DashboardView.vue');
const ScannerView = () => import('../views/ScannerView.vue');
const StudentsView = () => import('../views/StudentsView.vue');
const TeachersView = () => import('../views/TeachersView.vue');
const QrView = () => import('../views/QrView.vue');
const ReportsView = () => import('../views/ReportsView.vue');
const ImportView = () => import('../views/ImportView.vue');

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'login', component: LoginView },
    {
      path: '/',
      component: AppShell,
      meta: { requiresAuth: true },
      children: [
        { path: '', redirect: '/dashboard' },
        { path: '/dashboard', name: 'dashboard', component: DashboardView },
        { path: '/scanner', name: 'scanner', component: ScannerView },
        { path: '/estudiantes', name: 'students', component: StudentsView },
        { path: '/docentes', name: 'teachers', component: TeachersView, meta: { requiresManageUsers: true } },
        { path: '/qrs', name: 'qrs', component: QrView },
        { path: '/reportes', name: 'reports', component: ReportsView },
        { path: '/importacion', name: 'import', component: ImportView, meta: { requiresAdmin: true } },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/dashboard' },
  ],
});

router.beforeEach((to) => {
  const auth = useAuthStore();
  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    return { name: 'login' };
  }
  if (to.meta.requiresAdmin && !auth.isAdmin) {
    return { name: 'dashboard' };
  }
  if (to.meta.requiresManageUsers && !auth.canManageUsers) {
    return { name: 'dashboard' };
  }
  if (to.name === 'login' && auth.isAuthenticated) {
    return { name: 'dashboard' };
  }
  return true;
});

export default router;
