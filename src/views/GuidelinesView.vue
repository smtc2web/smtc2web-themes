<template>
	<div class="guidelines">
		<RouterLink to="/" class="back">← {{ t('detail.backToCatalog') }}</RouterLink>

		<header class="guidelines-header">
			<h1>{{ t('guidelines.title') }}</h1>
			<p class="intro">{{ t('guidelines.intro') }}</p>
		</header>

		<div class="sections">
			<section class="panel">
				<h2><span class="num">1</span>{{ t('guidelines.respectTitle') }}</h2>
				<p>{{ t('guidelines.respectBody') }}</p>
			</section>
			<section class="panel">
				<h2><span class="num">2</span>{{ t('guidelines.contentTitle') }}</h2>
				<p>{{ t('guidelines.contentBody') }}</p>
			</section>
			<section class="panel">
				<h2><span class="num">3</span>{{ t('guidelines.copyrightTitle') }}</h2>
				<p>{{ t('guidelines.copyrightBody') }}</p>
			</section>
			<section class="panel">
				<h2><span class="num">4</span>{{ t('guidelines.commentsTitle') }}</h2>
				<p>{{ t('guidelines.commentsBody') }}</p>
			</section>
			<section class="panel">
				<h2><span class="num">5</span>{{ t('guidelines.enforcementTitle') }}</h2>
				<p>{{ t('guidelines.enforcementBody') }}</p>
			</section>
			<section class="panel">
				<h2><span class="num">6</span>{{ t('guidelines.contactTitle') }}</h2>
				<p>
					{{ t('guidelines.contactBody') }}
					<a href="https://github.com/smtc2web/smtc2web-themes/issues" target="_blank" rel="noopener">GitHub Issues</a>
				</p>
			</section>
		</div>

		<div class="guidelines-footer">
			<RouterLink class="btn" to="/">{{ t('detail.backToCatalog') }}</RouterLink>
		</div>
	</div>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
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

.guidelines-header {
	margin-bottom: 24px;
}

.guidelines-header h1 {
	margin: 0 0 10px;
	font-size: 28px;
}

.intro {
	margin: 0;
	max-width: 760px;
	color: var(--text-muted);
	line-height: 1.7;
}

.sections {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 16px;
}

@media (max-width: 800px) {
	.sections {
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
	display: flex;
	align-items: center;
	gap: 10px;
	margin: 0 0 10px;
	font-size: 16px;
}

.num {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 24px;
	height: 24px;
	border-radius: 50%;
	font-size: 12px;
	font-weight: 600;
	color: var(--accent);
	background: color-mix(in srgb, var(--accent) 14%, transparent);
	border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
	flex: none;
}

.panel p {
	margin: 0;
	color: var(--text-muted);
	font-size: 14px;
	line-height: 1.75;
}

.guidelines-footer {
	margin: 28px 0 48px;
	display: flex;
	justify-content: center;
}
</style>
