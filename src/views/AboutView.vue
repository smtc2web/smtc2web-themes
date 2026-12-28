<template>
	<div class="about">
		<RouterLink to="/" class="back">← {{ t('detail.backToCatalog') }}</RouterLink>

		<header class="about-header">
			<h1>{{ t('about.title') }}</h1>
			<p class="intro">{{ t('about.intro') }}</p>
		</header>

		<section v-if="admins.length" class="panel">
			<h2>{{ t('about.adminsTitle') }}</h2>
			<p class="hint">{{ t('about.adminsHint') }}</p>
			<div class="admin-list">
				<a
					v-for="admin in admins"
					:key="admin.login"
					class="admin-card"
					:href="`https://github.com/${encodeURIComponent(admin.login)}`"
					target="_blank"
					rel="noopener"
				>
					<img v-if="admin.avatar_url" class="admin-avatar" :src="admin.avatar_url" :alt="admin.login" />
					<span v-else class="admin-avatar admin-avatar-fallback" aria-hidden="true">{{ admin.login.charAt(0).toUpperCase() }}</span>
					<span class="admin-info">
						<span class="admin-name">{{ admin.name || admin.login }}</span>
						<span v-if="admin.name" class="admin-login">@{{ admin.login }}</span>
					</span>
				</a>
			</div>
		</section>

		<div class="about-footer">
			<RouterLink class="btn" to="/">{{ t('detail.backToCatalog') }}</RouterLink>
		</div>
	</div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { api, type PublicAdmin } from '@/api';

const { t } = useI18n();

const admins = ref<PublicAdmin[]>([]);

onMounted(async () => {
	try {
		admins.value = (await api.listAdmins()).admins;
	} catch {
		/* the admins section is optional; keep the page usable on failure */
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

.about-header {
	margin-bottom: 24px;
}

.about-header h1 {
	margin: 0 0 10px;
	font-size: 28px;
}

.intro {
	margin: 0;
	max-width: 760px;
	color: var(--text-muted);
	line-height: 1.7;
}

.panel {
	background: var(--bg-elevated);
	border: 1px solid var(--border);
	border-radius: 14px;
	padding: 20px;
}

.panel h2 {
	margin: 0 0 6px;
	font-size: 16px;
}

.hint {
	margin: 0 0 16px;
	color: var(--text-muted);
	font-size: 14px;
	line-height: 1.75;
}

.admin-list {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
	gap: 12px;
}

.admin-card {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 12px;
	border: 1px solid var(--border);
	border-radius: 12px;
	background: var(--bg-inset);
	color: var(--text);
	text-decoration: none;
	transition: border-color 0.15s ease;
}

.admin-card:hover {
	border-color: var(--accent);
}

.admin-avatar {
	width: 44px;
	height: 44px;
	border-radius: 50%;
	flex: none;
}

.admin-avatar-fallback {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	background: color-mix(in srgb, var(--accent) 14%, transparent);
	border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
	color: var(--accent);
	font-weight: 600;
	font-size: 18px;
}

.admin-info {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.admin-name {
	font-size: 14px;
	font-weight: 600;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.admin-login {
	font-size: 12px;
	color: var(--text-muted);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.about-footer {
	margin: 28px 0 48px;
	display: flex;
	justify-content: center;
}
</style>
