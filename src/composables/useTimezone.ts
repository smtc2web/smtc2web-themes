import { computed, ref } from 'vue';
import { api } from '@/api';
import { useAuth } from '@/composables/useAuth';

const systemTimezone = ref<string | null>(null);
let loaded = false;
let pending: Promise<void> | null = null;

export async function loadSystemTimezone(): Promise<void> {
	if (loaded) return;
	if (pending) return pending;
	pending = (async () => {
		try {
			const result = await api.getSettings();
			systemTimezone.value = result.settings.default_timezone ?? null;
			loaded = true;
		} catch {
			// Keep the browser-local fallback when settings cannot be loaded.
		} finally {
			pending = null;
		}
	})();
	return pending;
}

export async function refreshSystemTimezone(): Promise<void> {
	loaded = false;
	await loadSystemTimezone();
}

export function parseServerDate(value: string): Date | null {
	if (!value) return null;
	const date = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
	return Number.isNaN(date.getTime()) ? null : date;
}

export function formatInTimeZone(
	date: Date,
	timeZone: string | undefined,
	kind: 'date' | 'datetime' = 'datetime',
): string {
	const options = timeZone ? { timeZone } : undefined;
	try {
		return kind === 'date' ? date.toLocaleDateString(undefined, options) : date.toLocaleString(undefined, options);
	} catch {
		return kind === 'date' ? date.toLocaleDateString() : date.toLocaleString();
	}
}

export function useTimezone() {
	const { me } = useAuth();
	const userTimezone = computed<string | null>(() => me.value?.timezone ?? null);
	const effectiveTimezone = computed<string | undefined>(() => userTimezone.value || systemTimezone.value || undefined);

	function formatDate(value: string | null | undefined): string {
		if (!value) return '';
		const date = parseServerDate(value);
		return date ? formatInTimeZone(date, effectiveTimezone.value, 'date') : value;
	}

	function formatDateTime(value: string | null | undefined): string {
		if (!value) return '';
		const date = parseServerDate(value);
		return date ? formatInTimeZone(date, effectiveTimezone.value, 'datetime') : value;
	}

	return { systemTimezone, userTimezone, effectiveTimezone, formatDate, formatDateTime };
}
