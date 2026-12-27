<template>
	<nav class="admin-tabs">
		<RouterLink to="/admin">{{ t('adminReports.title') }}</RouterLink>
		<RouterLink to="/admin/users">{{ t('adminUsers.title') }}</RouterLink>
		<RouterLink to="/admin/settings">{{ t('adminSettings.title') }}</RouterLink>
	</nav>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
</script>

<style scoped>
.admin-tabs {
	display: flex;
	gap: 8px;
	margin: 28px 0 0;
	border-bottom: 1px solid var(--border);
}

.admin-tabs a {
	padding: 8px 14px;
	color: var(--text-muted);
	text-decoration: none;
	font-size: 14px;
	border-bottom: 2px solid transparent;
	margin-bottom: -1px;
}

.admin-tabs a:hover {
	color: var(--text);
}

.admin-tabs a.router-link-active {
	color: var(--accent);
	border-bottom-color: var(--accent);
}
</style>
