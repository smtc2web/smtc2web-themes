import { createRouter, createWebHistory } from 'vue-router';
import HomeView from '@/views/HomeView.vue';

const router = createRouter({
	history: createWebHistory(import.meta.env.BASE_URL),
	routes: [
		{
			path: '/',
			name: 'home',
			component: HomeView,
		},
		{
			path: '/themes/:slug',
			name: 'theme',
			component: () => import('@/views/ThemeDetailView.vue'),
		},
		{
			path: '/login',
			name: 'login',
			component: () => import('@/views/LoginView.vue'),
		},
		{
			path: '/dashboard',
			name: 'dashboard',
			component: () => import('@/views/DashboardView.vue'),
		},
		{
			path: '/settings',
			name: 'settings',
			component: () => import('@/views/SettingsView.vue'),
		},
		{
			path: '/submit/:slug?',
			name: 'submit',
			component: () => import('@/views/SubmitView.vue'),
		},
		{
			path: '/admin',
			name: 'admin',
			component: () => import('@/views/AdminView.vue'),
		},
		{
			path: '/admin/users',
			name: 'admin-users',
			component: () => import('@/views/AdminUsersView.vue'),
		},
		{
			path: '/admin/settings',
			name: 'admin-settings',
			component: () => import('@/views/AdminSettingsView.vue'),
		},
		{
			path: '/guidelines',
			name: 'guidelines',
			component: () => import('@/views/GuidelinesView.vue'),
		},
		{
			path: '/about',
			name: 'about',
			component: () => import('@/views/AboutView.vue'),
		},
	],
	scrollBehavior() {
		return { top: 0 };
	},
});

export default router;
