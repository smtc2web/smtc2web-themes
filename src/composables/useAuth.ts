import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, type Me } from '@/api';

const me = ref<Me | null>(null);
const loaded = ref(false);
let pending: Promise<void> | null = null;

async function loadMe(): Promise<void> {
	if (pending) return pending;
	pending = (async () => {
		try {
			me.value = await api.me();
		} catch {
			me.value = null;
		} finally {
			loaded.value = true;
		}
	})();
	return pending;
}

async function refreshMe(): Promise<void> {
	pending = null;
	await loadMe();
}

function login(next = '/'): void {
	const query = new URLSearchParams();
	if (next && next !== '/') query.set('next', next);
	window.location.href = `/api/auth/github${query.size ? `?${query}` : ''}`;
}

async function logout(): Promise<void> {
	await api.logout().catch(() => undefined);
	me.value = null;
}

export function useAuth() {
	const router = useRouter();
	return {
		me,
		loaded,
		loadMe,
		refreshMe,
		login,
		logout,
		goLogin: (next?: string) => router.push({ name: 'login', query: next ? { next } : {} }),
	};
}
