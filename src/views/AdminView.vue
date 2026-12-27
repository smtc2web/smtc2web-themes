<template>
	<div v-if="!loaded" class="loading">{{ t('common.loading') }}</div>
	<div v-else-if="!me" class="empty">
		<p>{{ t('adminReports.loginRequired') }}</p>
		<RouterLink class="btn" :to="{ name: 'login', query: { next: '/admin' } }">{{ t('adminReports.loginAction') }}</RouterLink>
	</div>
	<div v-else-if="!me.is_admin" class="empty">
		<p>{{ t('adminReports.adminOnly') }}</p>
		<RouterLink class="btn" to="/">{{ t('detail.backToCatalog') }}</RouterLink>
	</div>
	<template v-else>
		<AdminTabs />
		<header class="page-header">
			<h1>{{ t('adminReports.title') }}</h1>
			<div class="filters">
				<button
					v-for="item in filters"
					:key="item.value"
					class="filter-btn"
					:class="{ active: status === item.value }"
					type="button"
					@click="setStatus(item.value)"
				>
					{{ t(item.labelKey) }}
				</button>
			</div>
		</header>

		<p v-if="errorMsg" class="error-banner">{{ errorMsg }}</p>
		<div v-if="loading" class="loading">{{ t('common.loading') }}</div>
		<p v-else-if="!reports.length" class="empty">{{ t('adminReports.empty') }}</p>
		<div v-else class="report-list">
			<article v-for="report in reports" :key="report.id" class="report-row">
				<div class="report-main">
					<div class="report-head">
						<RouterLink class="theme-link" :to="`/themes/${report.theme.slug}`">{{ report.theme.name }}</RouterLink>
						<span v-if="report.theme.status !== 'published'" class="badge theme-status">
							{{ report.theme.status === 'deleted' ? t('adminReports.themeDeleted') : t('adminReports.themeHidden') }}
						</span>
						<span class="badge" :class="report.status">{{ statusLabel(report.status) }}</span>
						<span class="reason">{{ reasonLabel(report.reason) }}</span>
					</div>
					<p v-if="report.details" class="details">{{ report.details }}</p>
					<div class="report-meta">
						<span class="reporter">
							<img v-if="report.reporter.avatar_url" :src="report.reporter.avatar_url" alt="" />
							{{ report.reporter.login }}
						</span>
						<span>{{ t('adminReports.createdAt', { date: formatDate(report.created_at) }) }}</span>
						<span v-if="report.resolved_by && report.resolved_at">
							{{ t('adminReports.resolvedBy', { login: report.resolved_by, date: formatDate(report.resolved_at) }) }}
						</span>
					</div>
				</div>
				<div class="report-actions">
					<template v-if="report.status === 'open'">
						<button class="btn" type="button" :disabled="busy === report.id" @click="updateStatus(report, 'resolved')">
							{{ t('adminReports.resolve') }}
						</button>
						<button class="btn btn-ghost" type="button" :disabled="busy === report.id" @click="updateStatus(report, 'dismissed')">
							{{ t('adminReports.dismiss') }}
						</button>
					</template>
					<button v-else class="btn btn-ghost" type="button" :disabled="busy === report.id" @click="updateStatus(report, 'open')">
						{{ t('adminReports.reopen') }}
					</button>
					<RouterLink class="btn btn-ghost" :to="`/themes/${report.theme.slug}`">{{ t('adminReports.viewTheme') }}</RouterLink>
				</div>
			</article>
		</div>
	</template>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { api, type ReportInfo, type ReportReason, type ReportStatus } from '@/api';
import AdminTabs from '@/components/AdminTabs.vue';
import { useAuth } from '@/composables/useAuth';

type FilterStatus = ReportStatus | 'all';

const { t } = useI18n();
const { me, loaded, loadMe } = useAuth();

const filters: Array<{ value: FilterStatus; labelKey: string }> = [
	{ value: 'open', labelKey: 'adminReports.filterOpen' },
	{ value: 'resolved', labelKey: 'adminReports.filterResolved' },
	{ value: 'dismissed', labelKey: 'adminReports.filterDismissed' },
	{ value: 'all', labelKey: 'adminReports.filterAll' },
];

const status = ref<FilterStatus>('open');
const reports = ref<ReportInfo[]>([]);
const loading = ref(false);
const errorMsg = ref('');
const busy = ref<number | null>(null);

function formatDate(value: string | null): string {
	if (!value) return '';
	const date = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
	return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function statusLabel(value: string): string {
	if (value === 'resolved') return t('adminReports.statusResolved');
	if (value === 'dismissed') return t('adminReports.statusDismissed');
	return t('adminReports.statusOpen');
}

function reasonLabel(reason: ReportReason): string {
	const keys: Record<ReportReason, string> = {
		spam: 'report.reasonSpam',
		malware: 'report.reasonMalware',
		inappropriate: 'report.reasonInappropriate',
		copyright: 'report.reasonCopyright',
		other: 'report.reasonOther',
	};
	return t(keys[reason] ?? 'report.reasonOther');
}

async function loadReports(): Promise<void> {
	loading.value = true;
	errorMsg.value = '';
	try {
		reports.value = (await api.listReports(status.value)).reports;
	} catch (error) {
		errorMsg.value = error instanceof Error ? error.message : t('adminReports.loadFailed');
	} finally {
		loading.value = false;
	}
}

async function setStatus(next: FilterStatus): Promise<void> {
	if (status.value === next) return;
	status.value = next;
	await loadReports();
}

async function updateStatus(report: ReportInfo, next: ReportStatus): Promise<void> {
	busy.value = report.id;
	errorMsg.value = '';
	try {
		await api.setReportStatus(report.id, next);
		await loadReports();
	} catch (error) {
		errorMsg.value = error instanceof Error ? error.message : t('adminReports.actionFailed');
	} finally {
		busy.value = null;
	}
}

onMounted(async () => {
	await loadMe();
	if (me.value?.is_admin) await loadReports();
});
</script>

<style scoped>
.page-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	flex-wrap: wrap;
	margin: 24px 0 24px;
}

.page-header h1 {
	margin: 0;
	font-size: 26px;
}

.filters {
	display: flex;
	gap: 6px;
	flex-wrap: wrap;
}

.filter-btn {
	background: transparent;
	border: 1px solid var(--border);
	border-radius: 999px;
	color: var(--text-muted);
	font-size: 13px;
	padding: 5px 12px;
	cursor: pointer;
}

.filter-btn:hover {
	color: var(--text);
	border-color: var(--border-strong);
}

.filter-btn.active {
	color: var(--accent);
	border-color: color-mix(in srgb, var(--accent) 50%, transparent);
	background: color-mix(in srgb, var(--accent) 12%, transparent);
}

.report-list {
	display: flex;
	flex-direction: column;
	gap: 12px;
	margin-bottom: 48px;
}

.report-row {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 16px;
	flex-wrap: wrap;
	background: var(--bg-elevated);
	border: 1px solid var(--border);
	border-radius: 12px;
	padding: 14px 18px;
}

.report-main {
	flex: 1;
	min-width: 240px;
}

.report-head {
	display: flex;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
}

.theme-link {
	font-size: 16px;
	font-weight: 600;
	color: var(--text);
	text-decoration: none;
}

.theme-link:hover {
	color: var(--accent);
}

.badge {
	padding: 2px 8px;
	border-radius: 999px;
	border: 1px solid var(--border);
	font-size: 12px;
	color: var(--text-muted);
}

.badge.open {
	color: var(--warn);
	border-color: color-mix(in srgb, var(--warn) 40%, transparent);
}

.badge.resolved {
	color: var(--ok);
	border-color: color-mix(in srgb, var(--ok) 40%, transparent);
}

.badge.dismissed {
	color: var(--text-faint);
}

.badge.theme-status {
	color: var(--danger);
	border-color: color-mix(in srgb, var(--danger) 40%, transparent);
}

.reason {
	font-size: 13px;
	color: var(--text-muted);
}

.details {
	margin: 8px 0 0;
	color: var(--text-muted);
	font-size: 14px;
	line-height: 1.6;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

.report-meta {
	display: flex;
	align-items: center;
	gap: 14px;
	flex-wrap: wrap;
	margin-top: 8px;
	color: var(--text-faint);
	font-size: 12px;
}

.reporter {
	display: inline-flex;
	align-items: center;
	gap: 6px;
}

.reporter img {
	width: 18px;
	height: 18px;
	border-radius: 50%;
}

.report-actions {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
}
</style>
