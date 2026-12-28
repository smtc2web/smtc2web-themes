<template>
	<div v-if="!loaded" class="loading">{{ t('common.loading') }}</div>
	<div v-else-if="!me" class="empty">
		<p>{{ t('settings.loginRequired') }}</p>
		<button class="btn" type="button" @click="goLogin('/settings')">{{ t('settings.loginAction') }}</button>
	</div>
	<template v-else>
		<header class="page-header">
			<h1>{{ t('header.settings') }}</h1>
		</header>

		<section id="passkeys" class="settings-section">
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

		<section id="timezone" class="settings-section settings-section-last">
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
import { useI18n } from 'vue-i18n';
import { api, ApiError, type PasskeyInfo } from '@/api';
import { useAuth } from '@/composables/useAuth';
import { formatInTimeZone, loadSystemTimezone, useTimezone } from '@/composables/useTimezone';
import { classifyPasskeyError, createPasskeyCredential, passkeySupported } from '@/passkey';
import { browserTimeZone, timeZoneOptions } from '@/timezones';

const { t } = useI18n();
const { me, loaded, loadMe, refreshMe, goLogin } = useAuth();
const { systemTimezone, formatDate } = useTimezone();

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

onMounted(async () => {
	await loadMe();
	if (me.value) {
		selectedTimezone.value = me.value.timezone ?? '';
		await Promise.all([loadPasskeys(), loadSystemTimezone()]);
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

.settings-section {
	margin: 32px 0;
	padding: 20px;
	border: 1px solid var(--border);
	border-radius: 12px;
	background: var(--bg-elevated);
}

.settings-section-last {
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
