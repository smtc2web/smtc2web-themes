<template>
	<div v-if="!loaded" class="loading">{{ t('common.loading') }}</div>
	<div v-else-if="!me" class="empty">
		<p>{{ t('adminSettings.loginRequired') }}</p>
		<RouterLink class="btn" :to="{ name: 'login', query: { next: '/admin/settings' } }">{{ t('adminSettings.loginAction') }}</RouterLink>
	</div>
	<div v-else-if="!me.is_admin" class="empty">
		<p>{{ t('adminSettings.adminOnly') }}</p>
		<RouterLink class="btn" to="/">{{ t('detail.backToCatalog') }}</RouterLink>
	</div>
	<template v-else>
		<AdminTabs />
		<header class="page-header">
			<h1>{{ t('adminSettings.title') }}</h1>
		</header>

		<section class="settings-card">
			<h2>{{ t('adminSettings.timezoneTitle') }}</h2>
			<p class="settings-desc">{{ t('adminSettings.timezoneDescription') }}</p>
			<p class="settings-hint">{{ t('adminSettings.serverHint') }}</p>
			<div class="settings-field">
				<label class="settings-label" for="default-timezone">{{ t('adminSettings.timezoneLabel') }}</label>
				<div class="settings-control">
					<select id="default-timezone" v-model="selectedTimezone" class="select" :disabled="loading || saving">
						<option value="">{{ t('adminSettings.followBrowser') }}</option>
						<option v-for="zone in timezoneOptions" :key="zone.value" :value="zone.value">{{ zone.label }}</option>
					</select>
					<button class="btn" type="button" :disabled="saving || loading || !dirty" @click="save">
						{{ saving ? t('adminSettings.saving') : t('adminSettings.save') }}
					</button>
				</div>
				<p class="settings-preview">{{ t('adminSettings.currentTime', { time: timezonePreview }) }}</p>
				<p v-if="saved" class="success-banner">{{ t('adminSettings.saved') }}</p>
				<p v-if="errorMsg" class="error-banner">{{ errorMsg }}</p>
			</div>
		</section>
	</template>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { api } from '@/api';
import AdminTabs from '@/components/AdminTabs.vue';
import { useAuth } from '@/composables/useAuth';
import { formatInTimeZone, loadSystemTimezone, refreshSystemTimezone } from '@/composables/useTimezone';
import { browserTimeZone, timeZoneOptions } from '@/timezones';

const { t } = useI18n();
const { me, loaded, loadMe } = useAuth();

const timezoneOptions = timeZoneOptions();
const selectedTimezone = ref('');
const savedTimezone = ref<string | null>(null);
const loading = ref(false);
const saving = ref(false);
const errorMsg = ref('');
const saved = ref(false);

const dirty = computed(() => (selectedTimezone.value || null) !== savedTimezone.value);
const timezonePreview = computed(() => {
	const timezone = selectedTimezone.value || browserTimeZone();
	return formatInTimeZone(new Date(), timezone, 'datetime');
});

watch(selectedTimezone, () => {
	saved.value = false;
});

async function loadSettings(): Promise<void> {
	loading.value = true;
	errorMsg.value = '';
	try {
		const result = await api.getAdminSettings();
		savedTimezone.value = result.settings.default_timezone ?? null;
		selectedTimezone.value = savedTimezone.value ?? '';
	} catch (error) {
		errorMsg.value = error instanceof Error ? error.message : t('adminSettings.loadFailed');
	} finally {
		loading.value = false;
	}
}

async function save(): Promise<void> {
	saving.value = true;
	errorMsg.value = '';
	saved.value = false;
	try {
		const result = await api.updateAdminSettings({ default_timezone: selectedTimezone.value || null });
		savedTimezone.value = result.settings.default_timezone ?? null;
		await refreshSystemTimezone();
		saved.value = true;
	} catch (error) {
		errorMsg.value = error instanceof Error ? error.message : t('adminSettings.saveFailed');
	} finally {
		saving.value = false;
	}
}

onMounted(async () => {
	await loadMe();
	if (me.value?.is_admin) {
		await Promise.all([loadSettings(), loadSystemTimezone()]);
	}
});
</script>

<style scoped>
.page-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	flex-wrap: wrap;
	margin: 24px 0;
}

.page-header h1 {
	margin: 0;
	font-size: 26px;
}

.settings-card {
	max-width: 720px;
	margin: 0 0 48px;
	padding: 20px;
	border: 1px solid var(--border);
	border-radius: 12px;
	background: var(--bg-elevated);
}

.settings-card h2 {
	margin: 0 0 4px;
	font-size: 18px;
}

.settings-desc {
	margin: 0;
	color: var(--text-muted);
	font-size: 13px;
	line-height: 1.6;
}

.settings-hint {
	margin: 6px 0 0;
	color: var(--text-faint);
	font-size: 12px;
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
</style>
