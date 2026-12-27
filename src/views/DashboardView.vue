<template>
	<div v-if="!loaded" class="loading">{{ t('common.loading') }}</div>
	<div v-else-if="!me" class="empty">
		<p>{{ t('dashboard.loginRequired') }}</p>
		<button class="btn" type="button" @click="goLogin('/dashboard')">{{ t('dashboard.loginAction') }}</button>
	</div>
	<template v-else>
		<header class="page-header">
			<h1>{{ t('dashboard.title') }}</h1>
			<RouterLink class="btn" to="/submit">{{ t('dashboard.publishNew') }}</RouterLink>
		</header>

		<p v-if="errorMsg" class="error-banner">{{ errorMsg }}</p>
		<div v-if="loading" class="loading">{{ t('common.loading') }}</div>
		<div v-else-if="!themes.length" class="empty">
			<p>{{ t('dashboard.empty') }}</p>
			<RouterLink class="btn" to="/submit">{{ t('dashboard.publishFirst') }}</RouterLink>
		</div>
		<div v-else class="theme-list">
			<article v-for="theme in themes" :key="theme.slug" class="theme-row">
				<div class="info">
					<RouterLink :to="`/themes/${theme.slug}`" class="name">{{ theme.name }}</RouterLink>
					<div class="sub">
						<span>v{{ theme.version }}</span>
						<span>{{ t('common.downloadCount', { count: theme.downloads }) }}</span>
						<span>{{ t('common.versionCount', { count: theme.version_count }) }}</span>
						<span class="badge" :class="theme.status">{{ statusLabel(theme.status) }}</span>
					</div>
				</div>
				<div class="row-actions">
					<RouterLink v-if="theme.status !== 'deleted'" class="btn btn-ghost" :to="`/submit/${theme.slug}`">{{ t('dashboard.publishNewVersion') }}</RouterLink>
					<template v-if="theme.status === 'deleted'">
						<button class="btn btn-ghost" type="button" :disabled="busy === theme.slug" @click="toggleStatus(theme)">
							{{ t('dashboard.restore') }}
						</button>
						<button class="btn btn-danger" type="button" :disabled="busy === theme.slug" @click="removePermanently(theme)">
							{{ t('dashboard.permanentDelete') }}
						</button>
					</template>
					<template v-else>
						<button class="btn btn-ghost" type="button" :disabled="busy === theme.slug" @click="toggleStatus(theme)">
							{{ theme.status === 'published' ? t('dashboard.hide') : t('dashboard.restore') }}
						</button>
						<button class="btn btn-danger" type="button" :disabled="busy === theme.slug" @click="softDelete(theme)">{{ t('dashboard.delete') }}</button>
					</template>
				</div>
			</article>
		</div>

		<section id="passkeys" class="passkey-section">
			<div class="passkey-header">
				<div>
					<h2>{{ t('passkey.title') }}</h2>
					<p class="passkey-desc">{{ t('passkey.description') }}</p>
				</div>
				<button class="btn" type="button" :disabled="passkeyBusy || !passkeySupport" @click="addPasskey">
					{{ t('passkey.add') }}
				</button>
			</div>
			<p v-if="passkeyError" class="error-banner">{{ passkeyError }}</p>
			<p v-if="!passkeySupport" class="passkey-empty">{{ t('login.unsupported') }}</p>
			<p v-else-if="!passkeys.length" class="passkey-empty">{{ t('passkey.empty') }}</p>
			<ul v-else class="passkey-list">
				<li v-for="item in passkeys" :key="item.id" class="passkey-row">
					<svg class="passkey-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
						<circle cx="9" cy="9" r="4" />
						<path d="M12.5 12.5 21 21" />
						<path d="M16.5 16.5 19 14" />
						<path d="M19.5 19.5 22 17" />
					</svg>
					<div class="passkey-info">
						<span class="passkey-name">{{ item.name || t('passkey.unnamed') }}</span>
						<span class="passkey-meta">
							{{ t('passkey.createdAt', { date: formatDate(item.created_at) }) }}
							<template v-if="item.last_used_at"> · {{ t('passkey.lastUsed', { date: formatDate(item.last_used_at) }) }}</template>
						</span>
					</div>
					<button class="btn btn-danger" type="button" :disabled="passkeyBusy" @click="removePasskey(item)">{{ t('passkey.remove') }}</button>
				</li>
			</ul>
		</section>

		<section id="settings" class="settings-section">
			<div class="settings-header">
				<h2>{{ t('settings.title') }}</h2>
				<p class="settings-desc">{{ t('settings.timezoneDescription') }}</p>
			</div>
			<div class="settings-field">
				<label class="settings-label" for="user-timezone">{{ t('settings.timezoneLabel') }}</label>
				<div class="settings-control">
					<select id="user-timezone" v-model="selectedTimezone" class="select">
						<option value="">{{ t('settings.followSystem', { timezone: systemTimezoneLabel }) }}</option>
						<option v-for="zone in timezoneOptions" :key="zone.value" :value="zone.value">{{ zone.label }}</option>
					</select>
					<button class="btn" type="button" :disabled="timezoneSaving || !timezoneDirty" @click="saveTimezone">
						{{ timezoneSaving ? t('settings.saving') : t('settings.save') }}
					</button>
				</div>
				<p class="settings-preview">{{ t('settings.currentTime', { time: timezonePreview }) }}</p>
				<p v-if="timezoneSaved" class="success-banner">{{ t('settings.saved') }}</p>
				<p v-if="timezoneError" class="error-banner">{{ timezoneError }}</p>
			</div>
		</section>
	</template>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { api, ApiError, type PasskeyInfo, type ThemeSummary } from '@/api';
import { useAuth } from '@/composables/useAuth';
import { formatInTimeZone, loadSystemTimezone, useTimezone } from '@/composables/useTimezone';
import { classifyPasskeyError, createPasskeyCredential, passkeySupported } from '@/passkey';
import { browserTimeZone, timeZoneOptions } from '@/timezones';

const { t } = useI18n();
const { me, loaded, loadMe, refreshMe, goLogin } = useAuth();
const { systemTimezone, formatDate } = useTimezone();

const themes = ref<ThemeSummary[]>([]);
const loading = ref(false);
const errorMsg = ref('');
const busy = ref('');

const passkeySupport = passkeySupported();
const passkeys = ref<PasskeyInfo[]>([]);
const passkeyBusy = ref(false);
const passkeyError = ref('');

const timezoneOptions = timeZoneOptions();
const selectedTimezone = ref('');
const timezoneSaving = ref(false);
const timezoneError = ref('');
const timezoneSaved = ref(false);

const systemTimezoneLabel = computed(() => systemTimezone.value ?? t('settings.browserTimezone'));
const timezoneDirty = computed(() => (selectedTimezone.value || null) !== (me.value?.timezone ?? null));
const timezonePreview = computed(() => {
	const timezone = selectedTimezone.value || systemTimezone.value || browserTimeZone();
	return formatInTimeZone(new Date(), timezone, 'datetime');
});

watch(selectedTimezone, () => {
	timezoneSaved.value = false;
	timezoneError.value = '';
});

async function saveTimezone(): Promise<void> {
	timezoneSaving.value = true;
	timezoneError.value = '';
	timezoneSaved.value = false;
	try {
		await api.updateMySettings({ timezone: selectedTimezone.value || null });
		await refreshMe();
		timezoneSaved.value = true;
	} catch (error) {
		timezoneError.value = error instanceof Error ? error.message : t('settings.saveFailed');
	} finally {
		timezoneSaving.value = false;
	}
}

async function loadPasskeys(): Promise<void> {
	try {
		passkeys.value = (await api.listPasskeys()).passkeys;
	} catch (error) {
		passkeyError.value = error instanceof Error ? error.message : t('passkey.loadFailed');
	}
}

async function addPasskey(): Promise<void> {
	if (!passkeySupport) return;
	passkeyBusy.value = true;
	passkeyError.value = '';
	try {
		const options = await api.passkeyRegisterOptions();
		const credential = await createPasskeyCredential(options);
		const name = window.prompt(t('passkey.namePrompt'), 'Passkey');
		if (name === null) return;
		await api.passkeyRegisterVerify({ credential, name: name.trim() || undefined });
		await loadPasskeys();
		await refreshMe();
	} catch (error) {
		if (error instanceof ApiError) passkeyError.value = error.message || t('passkey.addFailed');
		else passkeyError.value = t(`passkeyError.${classifyPasskeyError(error)}`);
	} finally {
		passkeyBusy.value = false;
	}
}

async function removePasskey(item: PasskeyInfo): Promise<void> {
	if (!window.confirm(t('passkey.confirmRemove', { name: item.name || t('passkey.unnamed') }))) return;
	passkeyBusy.value = true;
	passkeyError.value = '';
	try {
		await api.deletePasskey(item.id);
		await loadPasskeys();
		await refreshMe();
	} catch (error) {
		passkeyError.value = error instanceof Error ? error.message : t('passkey.removeFailed');
	} finally {
		passkeyBusy.value = false;
	}
}

async function loadThemes(): Promise<void> {
	loading.value = true;
	errorMsg.value = '';
	try {
		themes.value = (await api.myThemes()).themes;
	} catch (error) {
		errorMsg.value = error instanceof Error ? error.message : t('dashboard.loadFailed');
	} finally {
		loading.value = false;
	}
}

function statusLabel(status?: string): string {
	return status === 'published' ? t('dashboard.published') : status === 'deleted' ? t('dashboard.deleted') : t('dashboard.hidden');
}

async function toggleStatus(theme: ThemeSummary): Promise<void> {
	busy.value = theme.slug;
	errorMsg.value = '';
	try {
		await api.setStatus(theme.slug, theme.status === 'published' ? 'hidden' : 'published');
		await loadThemes();
	} catch (error) {
		errorMsg.value = error instanceof Error ? error.message : t('dashboard.operationFailed');
	} finally {
		busy.value = '';
	}
}

async function softDelete(theme: ThemeSummary): Promise<void> {
	if (!window.confirm(t('dashboard.confirmSoftDelete', { name: theme.name }))) return;
	busy.value = theme.slug;
	errorMsg.value = '';
	try {
		await api.setStatus(theme.slug, 'deleted');
		await loadThemes();
	} catch (error) {
		errorMsg.value = error instanceof Error ? error.message : t('dashboard.deleteFailed');
	} finally {
		busy.value = '';
	}
}

async function removePermanently(theme: ThemeSummary): Promise<void> {
	if (!window.confirm(t('dashboard.confirmDelete', { name: theme.name }))) return;
	busy.value = theme.slug;
	errorMsg.value = '';
	try {
		await api.deleteTheme(theme.slug);
		await loadThemes();
	} catch (error) {
		errorMsg.value = error instanceof Error ? error.message : t('dashboard.deleteFailed');
	} finally {
		busy.value = '';
	}
}

onMounted(async () => {
	await loadMe();
	if (me.value) {
		selectedTimezone.value = me.value.timezone ?? '';
		await Promise.all([loadThemes(), loadPasskeys(), loadSystemTimezone()]);
	}
});
</script>

<style scoped>
.page-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin: 32px 0 24px;
}

.page-header h1 {
	margin: 0;
	font-size: 26px;
}

.theme-list {
	display: flex;
	flex-direction: column;
	gap: 12px;
	margin-bottom: 48px;
}

.theme-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	background: var(--bg-elevated);
	border: 1px solid var(--border);
	border-radius: 12px;
	padding: 14px 18px;
	flex-wrap: wrap;
}

.name {
	font-size: 16px;
	font-weight: 600;
	color: var(--text);
	text-decoration: none;
}

.name:hover {
	color: var(--accent);
}

.sub {
	display: flex;
	gap: 14px;
	color: var(--text-faint);
	font-size: 12px;
	margin-top: 6px;
	align-items: center;
}

.badge {
	padding: 2px 8px;
	border-radius: 999px;
	border: 1px solid var(--border);
}

.badge.published {
	color: var(--ok);
	border-color: color-mix(in srgb, var(--ok) 40%, transparent);
}

.badge.hidden {
	color: var(--warn);
	border-color: color-mix(in srgb, var(--warn) 40%, transparent);
}

.badge.deleted {
	color: var(--danger);
	border-color: color-mix(in srgb, var(--danger) 40%, transparent);
}

.row-actions {
	display: flex;
	gap: 8px;
}

.passkey-section,
.settings-section {
	margin: 32px 0;
	padding: 20px;
	border: 1px solid var(--border);
	border-radius: 12px;
	background: var(--bg-elevated);
}

.settings-section {
	margin-bottom: 48px;
}

.settings-header h2 {
	margin: 0 0 4px;
	font-size: 18px;
}

.settings-desc {
	margin: 0;
	color: var(--text-muted);
	font-size: 13px;
	line-height: 1.6;
}

.settings-field {
	margin-top: 16px;
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.settings-label {
	font-size: 13px;
	font-weight: 600;
	color: var(--text-muted);
}

.settings-control {
	display: flex;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
}

.settings-control select {
	flex: 1;
	min-width: 220px;
	max-width: 420px;
}

.settings-preview {
	margin: 0;
	font-size: 12px;
	color: var(--text-faint);
}

.settings-field .error-banner,
.settings-field .success-banner {
	margin: 0;
}

.passkey-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	flex-wrap: wrap;
}

.passkey-header h2 {
	margin: 0 0 4px;
	font-size: 18px;
}

.passkey-desc {
	margin: 0;
	color: var(--text-muted);
	font-size: 13px;
	line-height: 1.6;
}

.passkey-empty {
	margin: 16px 0 0;
	color: var(--text-faint);
	font-size: 13px;
}

.passkey-list {
	list-style: none;
	margin: 16px 0 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.passkey-row {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 10px 12px;
	border: 1px solid var(--border);
	border-radius: 10px;
	background: var(--bg-inset);
}

.passkey-icon {
	flex: none;
	color: var(--accent);
}

.passkey-info {
	display: flex;
	flex-direction: column;
	flex: 1;
	min-width: 0;
}

.passkey-name {
	font-size: 14px;
	font-weight: 600;
}

.passkey-meta {
	font-size: 12px;
	color: var(--text-faint);
}
</style>
