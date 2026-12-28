<template>
	<SiteHeader />
	<div v-if="me?.is_banned && me.ban" class="ban-banner" role="alert">
		<div class="ban-banner-text">
			<strong>{{ t('ban.label') }}</strong>
			<span>{{ banMessage }}</span>
			<span v-if="me.ban.reason" class="ban-banner-reason">{{ t('ban.reason', { reason: me.ban.reason }) }}</span>
		</div>
		<RouterLink to="/guidelines">{{ t('ban.guidelinesLink') }}</RouterLink>
	</div>
	<main class="page">
		<RouterView />
	</main>
	<footer class="site-footer">
		<span>{{ t('footer.tagline') }} · </span>
		<a href="https://smtc2web.org" target="_blank" rel="noopener">smtc2web.org</a>
		<span> · </span>
		<a href="https://github.com/smtc2web" target="_blank" rel="noopener">GitHub</a>
		<span> · </span>
		<RouterLink to="/about">{{ t('footer.about') }}</RouterLink>
		<span> · </span>
		<RouterLink to="/guidelines">{{ t('footer.guidelines') }}</RouterLink>
	</footer>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink, RouterView } from 'vue-router';
import SiteHeader from '@/components/SiteHeader.vue';
import { useAuth } from '@/composables/useAuth';
import { useLocale } from '@/composables/useLocale';
import { loadSystemTimezone, useTimezone } from '@/composables/useTimezone';

const { t } = useI18n();
const { me } = useAuth();
const { formatDateTime } = useTimezone();
useLocale();

onMounted(() => {
	void loadSystemTimezone();
});

const banMessage = computed(() => {
	const ban = me.value?.ban;
	if (!ban) return '';
	if (ban.type === 'permanent') return t('ban.bannerPermanent');
	return t('ban.bannerTemporary', { date: formatDateTime(ban.expires_at ?? '') });
});
</script>

<style scoped>
.ban-banner {
	max-width: 1120px;
	margin: 16px auto 0;
	padding: 12px 20px;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	flex-wrap: wrap;
	border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
	border-radius: 10px;
	background: color-mix(in srgb, var(--danger) 12%, var(--bg-elevated));
	color: var(--danger);
	font-size: 14px;
}

.ban-banner-text {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
	align-items: center;
}

.ban-banner-reason {
	color: var(--text-muted);
}

.ban-banner a {
	color: var(--text);
	font-size: 13px;
}
</style>
