<template>
	<header class="site-header">
		<div class="site-header-inner">
			<RouterLink to="/" class="brand">
				<img class="brand-icon" src="/app-icon.png" alt="" />
				{{ t('common.siteTitle') }}
			</RouterLink>
			<nav class="nav">
				<RouterLink to="/">{{ t('header.allThemes') }}</RouterLink>
				<RouterLink v-if="me" to="/dashboard">{{ t('header.myThemes') }}</RouterLink>
				<RouterLink v-if="me" to="/submit">{{ t('header.publishTheme') }}</RouterLink>
				<RouterLink v-if="me" to="/settings">{{ t('header.settings') }}</RouterLink>
				<RouterLink v-if="me?.is_admin" to="/admin">{{ t('header.adminPanel') }}</RouterLink>
			</nav>
			<div class="user">
				<LocaleSwitcher />
				<template v-if="me">
					<RouterLink v-if="me.passkey_enabled" class="icon-link" to="/settings#passkeys" :title="t('header.passkeys')" :aria-label="t('header.passkeys')">
						<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
							<circle cx="9" cy="9" r="4" />
							<path d="M12.5 12.5 21 21" />
							<path d="M16.5 16.5 19 14" />
							<path d="M19.5 19.5 22 17" />
						</svg>
					</RouterLink>
					<img v-if="me.avatar_url" class="avatar" :src="me.avatar_url" :alt="me.login" />
					<span class="login">{{ me.login }}</span>
					<RouterLink v-if="me.is_admin" class="admin-badge" to="/admin">{{ t('header.admin') }}</RouterLink>
					<button class="btn btn-ghost" type="button" @click="logout">{{ t('header.logout') }}</button>
				</template>
				<RouterLink v-else-if="loaded" class="btn" to="/login">{{ t('header.login') }}</RouterLink>
			</div>
		</div>
	</header>
</template>

<script setup lang="ts">
import { onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useAuth } from '@/composables/useAuth';
import LocaleSwitcher from '@/components/LocaleSwitcher.vue';

const { t } = useI18n();
const { me, loaded, loadMe, logout } = useAuth();

onMounted(loadMe);
</script>

<style scoped>
.site-header {
	position: sticky;
	top: 0;
	z-index: 10;
	background: color-mix(in srgb, var(--bg) 88%, transparent);
	backdrop-filter: blur(8px);
	border-bottom: 1px solid var(--border);
}

.site-header-inner {
	max-width: 1120px;
	margin: 0 auto;
	padding: 12px 20px;
	display: flex;
	align-items: center;
	gap: 24px;
}

.brand {
	display: inline-flex;
	align-items: center;
	gap: 10px;
	font-weight: 700;
	font-size: 16px;
	color: var(--text);
	text-decoration: none;
	white-space: nowrap;
}

.brand-icon {
	width: 22px;
	height: 22px;
	border-radius: 4px;
}

.nav {
	display: flex;
	gap: 18px;
	flex: 1;
}

.nav a {
	color: var(--text-muted);
	text-decoration: none;
	font-size: 14px;
}

.nav a:hover,
.nav a.router-link-active {
	color: var(--text);
}

.user {
	display: flex;
	align-items: center;
	gap: 10px;
	margin-left: auto;
}

.avatar {
	width: 26px;
	height: 26px;
	border-radius: 50%;
}

.login {
	font-size: 14px;
	color: var(--text-muted);
}

.admin-badge {
	font-size: 11px;
	font-weight: 600;
	padding: 2px 8px;
	border-radius: 999px;
	color: var(--accent);
	border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
	background: color-mix(in srgb, var(--accent) 12%, transparent);
	white-space: nowrap;
	text-decoration: none;
}

.icon {
	flex: none;
}

.icon-link {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	color: var(--text-muted);
}

.icon-link:hover {
	color: var(--accent);
}
</style>
