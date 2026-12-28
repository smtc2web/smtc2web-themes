<template>
	<div v-if="!loaded" class="loading">{{ t('common.loading') }}</div>
	<div v-else-if="!me" class="empty">
		<p>{{ t('adminUsers.loginRequired') }}</p>
		<RouterLink class="btn" :to="{ name: 'login', query: { next: '/admin/users' } }">{{ t('adminUsers.loginAction') }}</RouterLink>
	</div>
	<div v-else-if="!me.is_admin" class="empty">
		<p>{{ t('adminUsers.adminOnly') }}</p>
		<RouterLink class="btn" to="/">{{ t('detail.backToCatalog') }}</RouterLink>
	</div>
	<template v-else>
		<AdminTabs />
		<header class="page-header">
			<h1>{{ t('adminUsers.title') }}</h1>
			<form class="search-form" @submit.prevent="search">
				<input v-model="query" type="search" maxlength="60" :placeholder="t('adminUsers.searchPlaceholder')" />
				<button class="btn" type="submit" :disabled="loading">{{ t('adminUsers.search') }}</button>
			</form>
		</header>

		<p v-if="errorMsg" class="error-banner">{{ errorMsg }}</p>
		<div v-if="loading" class="loading">{{ t('common.loading') }}</div>
		<p v-else-if="!users.length" class="empty">{{ t('adminUsers.empty') }}</p>
		<div v-else class="user-list">
			<article v-for="user in users" :key="user.id" class="user-row">
				<div class="user-main">
					<img v-if="user.avatar_url" class="avatar" :src="user.avatar_url" alt="" />
					<div class="user-info">
						<div class="user-head">
							<span class="login">{{ user.login }}</span>
							<span v-if="user.name" class="name">{{ user.name }}</span>
							<span v-if="user.is_admin" class="badge admin">{{ t('header.admin') }}</span>
							<span v-if="user.is_banned && user.ban" class="badge banned">{{ banLabel(user.ban) }}</span>
						</div>
						<div class="user-meta">
							<span>{{ t('adminUsers.themeCount', { count: user.theme_count }) }}</span>
							<span>{{ t('adminUsers.joinedAt', { date: formatDate(user.created_at) }) }}</span>
							<span v-if="user.timezone">{{ t('adminUsers.timezone', { timezone: user.timezone }) }}</span>
						</div>
						<div v-if="user.is_banned && user.ban" class="ban-info">
							<span v-if="user.ban.type === 'temporary' && user.ban.expires_at">
								{{ t('ban.until', { date: formatDate(user.ban.expires_at) }) }}
							</span>
							<span>{{ user.ban.reason ? t('ban.reason', { reason: user.ban.reason }) : t('ban.noReason') }}</span>
						</div>
					</div>
				</div>
				<div class="user-actions">
					<template v-if="user.is_banned">
						<button class="btn btn-ghost" type="button" :disabled="busyId === user.id" @click="unban(user)">
							{{ t('adminUsers.unban') }}
						</button>
					</template>
					<template v-else-if="!user.is_admin">
						<button class="btn btn-ghost" type="button" :disabled="busyId === user.id" @click="openBan(user, 'temporary')">
							{{ t('adminUsers.banTemporary') }}
						</button>
						<button class="btn btn-danger" type="button" :disabled="busyId === user.id" @click="openBan(user, 'permanent')">
							{{ t('adminUsers.banPermanent') }}
						</button>
					</template>
				</div>
			</article>
		</div>

		<div v-if="banTarget" class="modal-backdrop" @click.self="closeBan">
			<div class="modal-card" role="dialog" aria-modal="true">
				<h2>{{ t('adminUsers.banTitle', { login: banTarget.login }) }}</h2>
				<p v-if="banError" class="error-banner">{{ banError }}</p>
				<div class="form-field">
					<span>{{ t('adminUsers.banTypeLabel') }}</span>
					<div class="type-options">
						<label>
							<input v-model="banType" type="radio" value="temporary" />
							{{ t('adminUsers.banTemporary') }}
						</label>
						<label>
							<input v-model="banType" type="radio" value="permanent" />
							{{ t('adminUsers.banPermanent') }}
						</label>
					</div>
				</div>
				<div v-if="banType === 'temporary'" class="form-field">
					<span>{{ t('adminUsers.durationLabel') }}</span>
					<div class="duration-row">
						<input v-model.number="durationValue" type="number" min="1" :max="durationUnit === 'days' ? 3650 : 87600" />
						<select v-model="durationUnit" class="select">
							<option value="hours">{{ t('adminUsers.durationUnitHours') }}</option>
							<option value="days">{{ t('adminUsers.durationUnitDays') }}</option>
						</select>
					</div>
				</div>
				<label class="form-field">
					<span>{{ t('adminUsers.reasonLabel') }}</span>
					<textarea
						v-model="banReason"
						rows="3"
						maxlength="300"
						:placeholder="t('adminUsers.reasonPlaceholder')"
					></textarea>
				</label>
				<div class="modal-actions">
					<button class="btn btn-danger" type="button" :disabled="banSubmitting" @click="submitBan">
						{{ banSubmitting ? t('adminUsers.submitting') : t('adminUsers.submitBan') }}
					</button>
					<button class="btn btn-ghost" type="button" :disabled="banSubmitting" @click="closeBan">
						{{ t('adminUsers.cancel') }}
					</button>
				</div>
				<p class="guidelines-link">
					<RouterLink to="/guidelines">{{ t('footer.guidelines') }}</RouterLink>
				</p>
			</div>
		</div>
	</template>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { api, type AdminUser, type BanInfo, type BanType } from '@/api';
import AdminTabs from '@/components/AdminTabs.vue';
import { useAuth } from '@/composables/useAuth';
import { useTimezone } from '@/composables/useTimezone';

const { t } = useI18n();
const { me, loaded, loadMe } = useAuth();
const { formatDateTime: formatDate } = useTimezone();

const query = ref('');
const appliedQuery = ref('');
const users = ref<AdminUser[]>([]);
const loading = ref(false);
const errorMsg = ref('');
const busyId = ref<number | null>(null);

const banTarget = ref<AdminUser | null>(null);
const banType = ref<BanType>('temporary');
const durationValue = ref(7);
const durationUnit = ref<'hours' | 'days'>('days');
const banReason = ref('');
const banSubmitting = ref(false);
const banError = ref('');

function banLabel(ban: BanInfo): string {
	return ban.type === 'permanent' ? t('ban.permanent') : t('ban.temporary');
}

async function loadUsers(q = appliedQuery.value): Promise<void> {
	loading.value = true;
	errorMsg.value = '';
	try {
		users.value = (await api.listAdminUsers(q)).users;
	} catch (error) {
		errorMsg.value = error instanceof Error ? error.message : t('adminUsers.loadFailed');
	} finally {
		loading.value = false;
	}
}

async function search(): Promise<void> {
	appliedQuery.value = query.value.trim();
	await loadUsers();
}

function openBan(user: AdminUser, type: BanType): void {
	banTarget.value = user;
	banType.value = type;
	durationValue.value = 7;
	durationUnit.value = 'days';
	banReason.value = '';
	banError.value = '';
}

function closeBan(): void {
	if (banSubmitting.value) return;
	banTarget.value = null;
	banError.value = '';
}

async function submitBan(): Promise<void> {
	const target = banTarget.value;
	if (!target) return;
	banError.value = '';
	let hours: number | undefined;
	if (banType.value === 'temporary') {
		const value = Number(durationValue.value);
		if (!Number.isInteger(value) || value < 1) {
			banError.value = t('adminUsers.invalidDuration');
			return;
		}
		hours = durationUnit.value === 'days' ? value * 24 : value;
		if (hours > 87600) {
			banError.value = t('adminUsers.invalidDuration');
			return;
		}
	}
	banSubmitting.value = true;
	try {
		await api.banUser(target.id, {
			type: banType.value,
			hours,
			reason: banReason.value.trim(),
		});
		banTarget.value = null;
		await loadUsers();
	} catch (error) {
		banError.value = error instanceof Error ? error.message : t('adminUsers.banFailed');
	} finally {
		banSubmitting.value = false;
	}
}

async function unban(user: AdminUser): Promise<void> {
	if (!window.confirm(t('adminUsers.confirmUnban', { login: user.login }))) return;
	busyId.value = user.id;
	errorMsg.value = '';
	try {
		await api.unbanUser(user.id);
		await loadUsers();
	} catch (error) {
		errorMsg.value = error instanceof Error ? error.message : t('adminUsers.unbanFailed');
	} finally {
		busyId.value = null;
	}
}

onMounted(async () => {
	await loadMe();
	if (me.value?.is_admin) await loadUsers();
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

.search-form {
	display: flex;
	gap: 8px;
	align-items: center;
}

.search-form input {
	min-width: 240px;
}

.user-list {
	display: flex;
	flex-direction: column;
	gap: 12px;
	margin-bottom: 48px;
}

.user-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	flex-wrap: wrap;
	background: var(--bg-elevated);
	border: 1px solid var(--border);
	border-radius: 12px;
	padding: 14px 18px;
}

.user-main {
	display: flex;
	align-items: flex-start;
	gap: 12px;
	flex: 1;
	min-width: 240px;
}

.avatar {
	width: 36px;
	height: 36px;
	border-radius: 50%;
	flex: none;
}

.user-info {
	min-width: 0;
}

.user-head {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}

.login {
	font-size: 15px;
	font-weight: 600;
}

.name {
	font-size: 13px;
	color: var(--text-faint);
}

.badge {
	padding: 2px 8px;
	border-radius: 999px;
	border: 1px solid var(--border);
	font-size: 12px;
	color: var(--text-muted);
}

.badge.admin {
	color: var(--accent);
	border-color: color-mix(in srgb, var(--accent) 45%, transparent);
	background: color-mix(in srgb, var(--accent) 12%, transparent);
}

.badge.banned {
	color: var(--danger);
	border-color: color-mix(in srgb, var(--danger) 45%, transparent);
}

.user-meta {
	display: flex;
	gap: 14px;
	flex-wrap: wrap;
	margin-top: 5px;
	color: var(--text-faint);
	font-size: 12px;
}

.ban-info {
	display: flex;
	gap: 12px;
	flex-wrap: wrap;
	margin-top: 6px;
	color: var(--danger);
	font-size: 12px;
}

.user-actions {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
}

.modal-backdrop {
	position: fixed;
	inset: 0;
	z-index: 50;
	background: rgba(0, 0, 0, 0.55);
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 20px;
}

.modal-card {
	width: 100%;
	max-width: 460px;
	background: var(--bg-elevated);
	border: 1px solid var(--border-strong);
	border-radius: 14px;
	padding: 22px;
	display: flex;
	flex-direction: column;
	gap: 14px;
	box-shadow: 0 16px 48px rgba(0, 0, 0, 0.45);
}

.modal-card h2 {
	margin: 0;
	font-size: 18px;
}

.form-field {
	display: flex;
	flex-direction: column;
	gap: 6px;
	font-size: 13px;
	color: var(--text-muted);
}

.form-field textarea,
.form-field input[type='number'],
.form-field select {
	width: 100%;
}

.form-field textarea {
	resize: vertical;
}

.type-options {
	display: flex;
	gap: 18px;
	flex-wrap: wrap;
	color: var(--text);
}

.type-options label {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	cursor: pointer;
}

.duration-row {
	display: flex;
	gap: 8px;
}

/* Override the width: 100% from .form-field: with flex-basis: 0% on the input,
   a select based at 100% would shrink the input to zero width. */
.duration-row input[type='number'] {
	flex: 1;
	min-width: 0;
	width: auto;
}

.duration-row select {
	flex: none;
	width: auto;
}

.modal-actions {
	display: flex;
	gap: 10px;
}

.guidelines-link {
	margin: 0;
	font-size: 12px;
}
</style>
