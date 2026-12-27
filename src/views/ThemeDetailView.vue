<template>
	<div v-if="loading" class="loading">{{ t('common.loading') }}</div>
	<div v-else-if="errorMsg" class="empty">
		<p>{{ errorMsg }}</p>
		<RouterLink class="btn" to="/">{{ t('detail.backToCatalog') }}</RouterLink>
	</div>
	<template v-else-if="data">
		<RouterLink to="/" class="back">← {{ t('detail.backToCatalog') }}</RouterLink>

		<header class="detail-header">
			<div>
				<h1>{{ data.theme.name }}</h1>
				<div class="meta">
					<span class="author">
						<img v-if="data.theme.author.avatar_url" :src="data.theme.author.avatar_url" alt="" />
						{{ data.theme.author.login }}
					</span>
					<span>v{{ data.theme.version }}</span>
					<span>{{ t('common.downloadCount', { count: data.theme.downloads }) }}</span>
					<span>{{ t('detail.updated', { date: formatDate(data.theme.updated_at) }) }}</span>
				</div>
				<div v-if="data.theme.tags.length" class="tags">
					<RouterLink v-for="tag in data.theme.tags" :key="tag" class="tag" :to="`/?tag=${encodeURIComponent(tag)}`">
						{{ tag }}
					</RouterLink>
				</div>
			</div>
			<div class="actions">
				<a class="btn btn-lg" :href="data.theme.download_url">{{ t('detail.downloadZip') }}</a>
				<a v-if="gitUrl" class="btn btn-ghost" :href="gitUrl" target="_blank" rel="noopener">{{ t('detail.viewSource') }}</a>
				<button class="btn btn-ghost" type="button" :disabled="me?.is_banned" :title="me?.is_banned ? t('ban.bannedNotice') : ''" @click="openReport">
					{{ t('report.button') }}
				</button>
			</div>
		</header>

		<div v-if="canManage" class="admin-actions">
			<button class="btn btn-ghost" type="button" :disabled="busy" @click="toggleStatus">
				{{ data.theme.status === 'published' ? t('dashboard.hide') : t('dashboard.restore') }}
			</button>
			<button v-if="data.theme.status !== 'deleted'" class="btn btn-danger" type="button" :disabled="busy" @click="softDelete">
				{{ t('dashboard.delete') }}
			</button>
			<button v-else class="btn btn-danger" type="button" :disabled="busy" @click="removePermanently">
				{{ t('dashboard.permanentDelete') }}
			</button>
		</div>
		<p v-if="actionError" class="error-banner">{{ actionError }}</p>
		<p v-if="reportSuccess" class="success-banner">{{ t('report.success') }}</p>

		<section v-if="showReport" class="panel report-panel">
			<h2>{{ t('report.title') }}</h2>
			<p v-if="reportError" class="error-banner">{{ reportError }}</p>
			<div class="report-form">
				<label class="field">
					<span>{{ t('report.reasonLabel') }}</span>
					<select v-model="reportReason" class="select">
						<option value="spam">{{ t('report.reasonSpam') }}</option>
						<option value="malware">{{ t('report.reasonMalware') }}</option>
						<option value="inappropriate">{{ t('report.reasonInappropriate') }}</option>
						<option value="copyright">{{ t('report.reasonCopyright') }}</option>
						<option value="other">{{ t('report.reasonOther') }}</option>
					</select>
				</label>
				<label class="field">
					<span>{{ t('report.detailsLabel') }}</span>
					<textarea
						v-model="reportDetails"
						rows="3"
						maxlength="500"
						:placeholder="t('report.detailsPlaceholder')"
					></textarea>
				</label>
				<div class="report-actions">
					<button class="btn" type="button" :disabled="reportBusy" @click="submitReport">
						{{ reportBusy ? t('report.submitting') : t('report.submit') }}
					</button>
					<button class="btn btn-ghost" type="button" :disabled="reportBusy" @click="closeReport">{{ t('report.cancel') }}</button>
				</div>
			</div>
			<p class="report-guidelines">
				<RouterLink to="/guidelines">{{ t('footer.guidelines') }}</RouterLink>
			</p>
		</section>

		<div class="preview">
			<img v-if="!broken" :src="data.theme.screenshot_url" :alt="data.theme.name" @error="broken = true" />
			<div v-else class="no-preview">{{ t('detail.noScreenshot') }}</div>
		</div>

		<div class="columns">
			<section class="panel">
				<h2>{{ t('detail.about') }}</h2>
				<p class="description">{{ data.theme.description || t('detail.noDescription') }}</p>

				<h2>{{ t('detail.installTitle') }}</h2>
				<ol class="install">
					<li>{{ t('detail.installStep1') }}</li>
					<li>{{ t('detail.installStep2') }}</li>
					<li v-if="gitUrl">{{ t('detail.installStep3') }}</li>
				</ol>
			</section>

			<section class="panel">
				<h2>{{ t('detail.versionHistory') }}</h2>
				<table class="versions">
					<thead>
						<tr>
							<th>{{ t('detail.colVersion') }}</th>
							<th>{{ t('detail.colSize') }}</th>
							<th>{{ t('detail.colDownloads') }}</th>
							<th>{{ t('detail.colPublishedAt') }}</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="version in data.versions" :key="version.version">
							<td>v{{ version.version }}</td>
							<td>{{ formatSize(version.size) }}</td>
							<td>{{ version.downloads }}</td>
							<td>{{ formatDate(version.created_at) }}</td>
						</tr>
					</tbody>
				</table>
				<p class="hint">
					{{ data.theme.published_via === 'actions' ? t('detail.publishedViaActions') : t('detail.publishedViaWeb') }}
					<span v-if="data.theme.source_repo"> · {{ t('detail.sourceRepo') }} {{ data.theme.source_repo }}</span>
				</p>
			</section>
		</div>

		<section class="panel comments-section">
			<h2>
				{{ t('comments.title') }}
				<span v-if="comments.length" class="comment-count">{{ comments.length }}</span>
			</h2>
			<p v-if="commentsError" class="error-banner">{{ commentsError }}</p>
			<div v-if="me && !me.is_banned" class="comment-form">
				<textarea v-model="commentText" rows="3" maxlength="2000" :placeholder="t('comments.placeholder')"></textarea>
				<div class="comment-form-footer">
					<span class="comment-limit">{{ commentText.length }} / 2000</span>
					<button class="btn" type="button" :disabled="commentBusy || !commentText.trim()" @click="submitComment">
						{{ commentBusy ? t('comments.submitting') : t('comments.submit') }}
					</button>
				</div>
			</div>
			<p v-else-if="me?.is_banned" class="comment-login-hint comment-banned">
				{{ t('ban.bannedNotice') }}
				<RouterLink to="/guidelines">{{ t('ban.guidelinesLink') }}</RouterLink>
			</p>
			<p v-else class="comment-login-hint">
				{{ t('comments.loginRequired') }}
				<RouterLink :to="{ name: 'login', query: { next: route.fullPath } }">{{ t('comments.loginAction') }}</RouterLink>
			</p>
			<div v-if="commentsLoading" class="comments-empty">{{ t('common.loading') }}</div>
			<p v-else-if="!comments.length" class="comments-empty">{{ t('comments.empty') }}</p>
			<ul v-else class="comment-list">
				<li v-for="comment in comments" :key="comment.id" class="comment-item">
					<img v-if="comment.author.avatar_url" class="comment-avatar" :src="comment.author.avatar_url" alt="" />
					<div class="comment-main">
						<div class="comment-head">
							<span class="comment-author">{{ comment.author.login }}</span>
							<span class="comment-date">{{ formatDate(comment.created_at) }}</span>
							<button
								v-if="comment.can_delete"
								class="comment-delete"
								type="button"
								:disabled="deletingCommentId === comment.id"
								@click="removeComment(comment)"
							>
								{{ t('comments.delete') }}
							</button>
						</div>
						<p class="comment-content">{{ comment.content }}</p>
					</div>
				</li>
			</ul>
		</section>
	</template>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { api, ApiError, type ReportReason, type ThemeComment, type ThemeDetail } from '@/api';
import { useAuth } from '@/composables/useAuth';
import { useTimezone } from '@/composables/useTimezone';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const { me, loadMe, goLogin } = useAuth();
const { formatDateTime } = useTimezone();

const data = ref<ThemeDetail | null>(null);
const loading = ref(true);
const errorMsg = ref('');
const actionError = ref('');
const broken = ref(false);
const busy = ref(false);

const comments = ref<ThemeComment[]>([]);
const commentsLoading = ref(false);
const commentsError = ref('');
const commentText = ref('');
const commentBusy = ref(false);
const deletingCommentId = ref<number | null>(null);

const showReport = ref(false);
const reportReason = ref<ReportReason>('spam');
const reportDetails = ref('');
const reportBusy = ref(false);
const reportError = ref('');
const reportSuccess = ref(false);

const canManage = computed(() => me.value?.is_admin === true);

const gitUrl = computed(() => data.value?.theme.source_repo ? `https://github.com/${data.value.theme.source_repo}` : data.value?.theme.repo_url);

function formatDate(value: string): string {
	return formatDateTime(value);
}

function formatSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function toggleStatus(): Promise<void> {
	if (!data.value) return;
	busy.value = true;
	actionError.value = '';
	try {
		const status = data.value.theme.status === 'published' ? 'hidden' : 'published';
		const result = await api.setStatus(data.value.theme.slug, status);
		data.value.theme = result.theme;
	} catch (error) {
		actionError.value = error instanceof Error ? error.message : t('dashboard.operationFailed');
	} finally {
		busy.value = false;
	}
}

async function softDelete(): Promise<void> {
	if (!data.value) return;
	if (!window.confirm(t('dashboard.confirmSoftDelete', { name: data.value.theme.name }))) return;
	busy.value = true;
	actionError.value = '';
	try {
		const result = await api.setStatus(data.value.theme.slug, 'deleted');
		data.value.theme = result.theme;
	} catch (error) {
		actionError.value = error instanceof Error ? error.message : t('dashboard.deleteFailed');
	} finally {
		busy.value = false;
	}
}

async function removePermanently(): Promise<void> {
	if (!data.value) return;
	if (!window.confirm(t('dashboard.confirmDelete', { name: data.value.theme.name }))) return;
	busy.value = true;
	actionError.value = '';
	try {
		await api.deleteTheme(data.value.theme.slug);
		await router.push('/');
	} catch (error) {
		actionError.value = error instanceof Error ? error.message : t('dashboard.deleteFailed');
		busy.value = false;
	}
}

async function loadComments(slug: string): Promise<void> {
	commentsLoading.value = true;
	commentsError.value = '';
	try {
		comments.value = (await api.listComments(slug)).comments;
	} catch (error) {
		commentsError.value = error instanceof Error ? error.message : t('comments.loadFailed');
	} finally {
		commentsLoading.value = false;
	}
}

async function submitComment(): Promise<void> {
	if (!data.value) return;
	const content = commentText.value.trim();
	if (!content) return;
	commentBusy.value = true;
	commentsError.value = '';
	try {
		const result = await api.addComment(data.value.theme.slug, content);
		comments.value.unshift(result.comment);
		commentText.value = '';
	} catch (error) {
		commentsError.value = error instanceof Error ? error.message : t('comments.postFailed');
	} finally {
		commentBusy.value = false;
	}
}

async function removeComment(comment: ThemeComment): Promise<void> {
	if (!data.value) return;
	if (!window.confirm(t('comments.confirmDelete'))) return;
	deletingCommentId.value = comment.id;
	commentsError.value = '';
	try {
		await api.deleteComment(data.value.theme.slug, comment.id);
		comments.value = comments.value.filter((item) => item.id !== comment.id);
	} catch (error) {
		commentsError.value = error instanceof Error ? error.message : t('comments.deleteFailed');
	} finally {
		deletingCommentId.value = null;
	}
}

function openReport(): void {
	reportError.value = '';
	if (!me.value) {
		goLogin(route.fullPath);
		return;
	}
	reportSuccess.value = false;
	showReport.value = true;
}

function closeReport(): void {
	showReport.value = false;
	reportError.value = '';
}

async function submitReport(): Promise<void> {
	if (!data.value) return;
	reportBusy.value = true;
	reportError.value = '';
	try {
		await api.reportTheme(data.value.theme.slug, reportReason.value, reportDetails.value.trim());
		showReport.value = false;
		reportSuccess.value = true;
		reportReason.value = 'spam';
		reportDetails.value = '';
	} catch (error) {
		if (error instanceof ApiError && error.status === 409) reportError.value = t('report.alreadyReported');
		else reportError.value = error instanceof Error ? error.message : t('report.failed');
	} finally {
		reportBusy.value = false;
	}
}

onMounted(async () => {
	await loadMe();
	try {
		data.value = await api.getTheme(String(route.params.slug));
		void loadComments(data.value.theme.slug);
	} catch (error) {
		errorMsg.value = error instanceof Error ? error.message : t('detail.loadFailed');
	} finally {
		loading.value = false;
	}
});
</script>

<style scoped>
.back {
	display: inline-block;
	margin: 24px 0 16px;
	color: var(--text-muted);
	text-decoration: none;
	font-size: 14px;
}

.back:hover {
	color: var(--text);
}

.detail-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 24px;
	flex-wrap: wrap;
}

.detail-header h1 {
	margin: 0 0 10px;
	font-size: 28px;
}

.meta {
	display: flex;
	flex-wrap: wrap;
	gap: 16px;
	color: var(--text-muted);
	font-size: 13px;
	align-items: center;
}

.author {
	display: inline-flex;
	align-items: center;
	gap: 6px;
}

.author img {
	width: 20px;
	height: 20px;
	border-radius: 50%;
}

.tags {
	display: flex;
	gap: 6px;
	margin-top: 10px;
	flex-wrap: wrap;
}

.tag {
	font-size: 12px;
	padding: 3px 10px;
	border-radius: 999px;
	background: var(--bg-inset);
	border: 1px solid var(--border);
	color: var(--text-muted);
	text-decoration: none;
}

.actions {
	display: flex;
	gap: 10px;
	flex-wrap: wrap;
}

.admin-actions {
	display: flex;
	gap: 10px;
	margin-top: 18px;
}

.preview {
	margin: 24px 0;
	border: 1px solid var(--border);
	border-radius: 14px;
	overflow: hidden;
	background: var(--bg-inset);
}

.preview img {
	display: block;
	width: 100%;
}

.no-preview {
	padding: 80px 0;
	text-align: center;
	color: var(--text-faint);
}

.columns {
	display: grid;
	grid-template-columns: 1.2fr 1fr;
	gap: 24px;
	margin-bottom: 48px;
}

@media (max-width: 800px) {
	.columns {
		grid-template-columns: 1fr;
	}
}

.panel {
	background: var(--bg-elevated);
	border: 1px solid var(--border);
	border-radius: 14px;
	padding: 20px;
}

.panel h2 {
	font-size: 15px;
	margin: 0 0 10px;
}

.panel h2:not(:first-child) {
	margin-top: 24px;
}

.description {
	white-space: pre-line;
	color: var(--text-muted);
	line-height: 1.7;
	margin: 0;
}

.install {
	margin: 0;
	padding-left: 20px;
	color: var(--text-muted);
	line-height: 1.9;
	font-size: 14px;
}

.versions {
	width: 100%;
	border-collapse: collapse;
	font-size: 13px;
}

.versions th,
.versions td {
	text-align: left;
	padding: 8px 6px;
	border-bottom: 1px solid var(--border);
}

.versions th {
	color: var(--text-faint);
	font-weight: 500;
}

.hint {
	color: var(--text-faint);
	font-size: 12px;
	margin: 14px 0 0;
}

.success-banner {
	margin-top: 16px;
}

.report-panel {
	margin-top: 20px;
}

.report-form {
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.field {
	display: flex;
	flex-direction: column;
	gap: 6px;
	font-size: 13px;
	color: var(--text-muted);
}

.field select,
.field textarea {
	width: 100%;
}

.field textarea {
	resize: vertical;
}

.report-actions {
	display: flex;
	gap: 10px;
}

.report-guidelines {
	margin: 12px 0 0;
	font-size: 12px;
}

.comment-banned {
	color: var(--danger);
}

.comments-section {
	margin-bottom: 48px;
}

.comment-count {
	margin-left: 6px;
	font-size: 12px;
	font-weight: 500;
	color: var(--text-faint);
}

.comment-form {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.comment-form textarea {
	width: 100%;
	resize: vertical;
}

.comment-form-footer {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
}

.comment-limit {
	font-size: 12px;
	color: var(--text-faint);
}

.comment-login-hint {
	margin: 0;
	color: var(--text-muted);
	font-size: 14px;
}

.comments-empty {
	margin: 18px 0 0;
	color: var(--text-faint);
	font-size: 13px;
}

.comment-list {
	list-style: none;
	margin: 18px 0 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.comment-item {
	display: flex;
	gap: 12px;
	padding-top: 14px;
	border-top: 1px solid var(--border);
}

.comment-item:first-child {
	border-top: none;
	padding-top: 0;
}

.comment-avatar {
	width: 32px;
	height: 32px;
	border-radius: 50%;
	flex: none;
}

.comment-main {
	flex: 1;
	min-width: 0;
}

.comment-head {
	display: flex;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
}

.comment-author {
	font-size: 14px;
	font-weight: 600;
}

.comment-date {
	font-size: 12px;
	color: var(--text-faint);
}

.comment-delete {
	margin-left: auto;
	background: none;
	border: none;
	padding: 0;
	color: var(--text-faint);
	font-size: 12px;
	cursor: pointer;
}

.comment-delete:hover:not(:disabled) {
	color: var(--danger);
}

.comment-delete:disabled {
	opacity: 0.55;
	cursor: not-allowed;
}

.comment-content {
	margin: 6px 0 0;
	color: var(--text-muted);
	font-size: 14px;
	line-height: 1.65;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}
</style>
