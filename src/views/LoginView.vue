<template>
	<section class="login-page">
		<div class="login-card">
			<div class="login-brand">
				<img class="login-icon" src="/app-icon.png" alt="" />
				<h1>{{ t('login.title') }}</h1>
				<p class="subtitle">{{ t('login.subtitle') }}</p>
			</div>

			<p v-if="errorMessage" class="error-banner" role="alert">{{ errorMessage }}</p>

			<div class="login-actions">
				<button class="btn btn-lg btn-github" type="button" :disabled="githubBusy" @click="githubLogin">
					<svg class="icon" viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
						<path
							fill="currentColor"
							d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.42 7.42 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
						/>
					</svg>
					{{ t('login.withGithub') }}
				</button>

				<button class="btn btn-lg btn-passkey" type="button" :disabled="passkeyBusy || !supported" @click="passkeyLogin">
					<svg class="icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
						<circle cx="9" cy="9" r="4" />
						<path d="M12.5 12.5 21 21" />
						<path d="M16.5 16.5 19 14" />
						<path d="M19.5 19.5 22 17" />
					</svg>
					{{ passkeyBusy ? t('login.passkeyPending') : t('login.withPasskey') }}
				</button>
			</div>

			<p v-if="!supported" class="hint">{{ t('login.unsupported') }}</p>
			<p v-else class="hint">{{ t('login.passkeyHint') }}</p>
		</div>
	</section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { api, ApiError } from '@/api';
import { useAuth } from '@/composables/useAuth';
import { classifyPasskeyError, getPasskeyCredential, passkeySupported } from '@/passkey';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const { me, loadMe, login } = useAuth();

onMounted(async () => {
	await loadMe();
	if (me.value) await router.replace(next.value);
});

const supported = passkeySupported();
const githubBusy = ref(false);
const passkeyBusy = ref(false);
const errorMsg = ref('');

const next = computed(() => {
	const raw = typeof route.query.next === 'string' ? route.query.next : '';
	return raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\') ? raw : '/';
});

const errorMessage = computed(() => {
	if (errorMsg.value) return errorMsg.value;
	const code = typeof route.query.auth_error === 'string' ? route.query.auth_error : '';
	if (!code) return '';
	const keys: Record<string, string> = {
		state: 'authError.state',
		token: 'authError.token',
		user: 'authError.user',
		config: 'authError.config',
		denied: 'authError.denied',
	};
	const key = keys[code];
	return key ? t(key) : t('authError.fallback');
});

function githubLogin(): void {
	githubBusy.value = true;
	login(next.value);
}

async function passkeyLogin(): Promise<void> {
	if (!supported) return;
	passkeyBusy.value = true;
	errorMsg.value = '';
	try {
		const options = await api.passkeyLoginOptions();
		const credential = await getPasskeyCredential(options);
		const result = await api.passkeyLoginVerify(credential, next.value);
		const target = result.next && result.next.startsWith('/') && !result.next.startsWith('//') ? result.next : '/';
		await router.push(target);
	} catch (error) {
		if (error instanceof ApiError) {
			errorMsg.value = error.message || t('login.passkeyFailed');
		} else {
			errorMsg.value = t(`passkeyError.${classifyPasskeyError(error)}`);
		}
	} finally {
		passkeyBusy.value = false;
	}
}
</script>

<style scoped>
.login-page {
	display: flex;
	justify-content: center;
	padding: 56px 0 80px;
}

.login-card {
	width: 100%;
	max-width: 420px;
	background: var(--bg-elevated);
	border: 1px solid var(--border);
	border-radius: 16px;
	padding: 32px;
	box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25);
}

.login-brand {
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	margin-bottom: 24px;
}

.login-icon {
	width: 48px;
	height: 48px;
	border-radius: 12px;
	margin-bottom: 12px;
}

h1 {
	font-size: 22px;
	margin: 0 0 6px;
}

.subtitle {
	color: var(--text-muted);
	font-size: 14px;
	margin: 0;
	line-height: 1.6;
}

.login-actions {
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.btn-github,
.btn-passkey {
	width: 100%;
}

.btn-github {
	background: #24292f;
	color: #fff;
	border-color: var(--border-strong);
}

.btn-passkey {
	background: transparent;
	color: var(--text);
	border-color: var(--accent);
}

.btn-passkey:hover:not(:disabled) {
	background: color-mix(in srgb, var(--accent) 12%, transparent);
	filter: none;
}

.hint {
	color: var(--text-faint);
	font-size: 13px;
	line-height: 1.6;
	margin: 20px 0 0;
	text-align: center;
}

.icon {
	flex: none;
}
</style>
