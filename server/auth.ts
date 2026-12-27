import { b64urlDecode, b64urlEncode } from './bytes';
import { getUserById, upsertUser, type UserRow } from './db';
import { HttpError, json } from './http';

const SESSION_COOKIE = 's2w_session';
const STATE_COOKIE = 's2w_oauth_state';
const PASSKEY_CHALLENGE_COOKIE = 's2w_passkey_challenge';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const PASSKEY_CHALLENGE_COOKIE_TTL_SECONDS = 600;

export function readCookie(request: Request, name: string): string | null {
	const header = request.headers.get('cookie');
	if (!header) return null;
	for (const part of header.split(';')) {
		const eq = part.indexOf('=');
		if (eq < 0) continue;
		if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
	}
	return null;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
	if (!secret) throw new Error('SESSION_SECRET is not configured');
	return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signPayload(env: Env, payload: string): Promise<string> {
	const signature = await crypto.subtle.sign('HMAC', await hmacKey(env.SESSION_SECRET), new TextEncoder().encode(payload));
	return `${payload}.${b64urlEncode(new Uint8Array(signature))}`;
}

async function verifySignedPayload(env: Env, token: string): Promise<Record<string, unknown> | null> {
	const dot = token.lastIndexOf('.');
	if (dot <= 0) return null;
	const payload = token.slice(0, dot);
	let valid: boolean;
	try {
		valid = await crypto.subtle.verify(
			'HMAC',
			await hmacKey(env.SESSION_SECRET),
			b64urlDecode(token.slice(dot + 1)),
			new TextEncoder().encode(payload),
		);
	} catch {
		return null;
	}
	if (!valid) return null;
	try {
		const data = JSON.parse(new TextDecoder().decode(b64urlDecode(payload))) as unknown;
		return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

export async function createSessionToken(env: Env, userId: number): Promise<string> {
	return signPayload(
		env,
		b64urlEncode(
			new TextEncoder().encode(JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS })),
		),
	);
}

export async function verifySessionToken(env: Env, token: string): Promise<number | null> {
	const data = await verifySignedPayload(env, token);
	if (!data) return null;
	if (typeof data.uid !== 'number' || typeof data.exp !== 'number') return null;
	if (data.exp < Math.floor(Date.now() / 1000)) return null;
	return data.uid;
}

export async function requireUser(request: Request, env: Env): Promise<UserRow> {
	const token = readCookie(request, SESSION_COOKIE);
	if (!token) throw new HttpError(401, '请先登录');
	const userId = await verifySessionToken(env, token);
	if (userId === null) throw new HttpError(401, '登录状态已失效，请重新登录');
	const user = await getUserById(env.DB, userId);
	if (!user) throw new HttpError(401, '用户不存在，请重新登录');
	return user;
}

export async function optionalUser(request: Request, env: Env): Promise<UserRow | null> {
	const token = readCookie(request, SESSION_COOKIE);
	if (!token) return null;
	const userId = await verifySessionToken(env, token);
	if (userId === null) return null;
	return getUserById(env.DB, userId);
}

export function isAdmin(env: Env, user: UserRow): boolean {
	return env.ADMIN_GITHUB_LOGINS.split(',')
		.map((login) => login.trim().toLowerCase())
		.filter(Boolean)
		.includes(user.login.toLowerCase());
}

export type BanType = 'temporary' | 'permanent';

export interface ActiveBan {
	type: BanType;
	expires_at: string | null;
	reason: string;
}

export function activeBan(user: UserRow, now = Date.now()): ActiveBan | null {
	if (user.ban_type === 'permanent') {
		return { type: 'permanent', expires_at: null, reason: user.ban_reason ?? '' };
	}
	if (user.ban_type !== 'temporary' || !user.ban_expires_at) return null;
	const expires = Date.parse(
		user.ban_expires_at.includes('T') ? user.ban_expires_at : `${user.ban_expires_at.replace(' ', 'T')}Z`,
	);
	if (!Number.isFinite(expires) || expires <= now) return null;
	return { type: 'temporary', expires_at: user.ban_expires_at, reason: user.ban_reason ?? '' };
}

export function assertNotBanned(user: UserRow): void {
	const ban = activeBan(user);
	if (!ban) return;
	if (ban.type === 'permanent') {
		throw new HttpError(403, ban.reason ? `账号已被永久封禁：${ban.reason}` : '账号已被永久封禁');
	}
	throw new HttpError(
		403,
		ban.reason ? `账号已被临时封禁至 ${ban.expires_at}：${ban.reason}` : `账号已被临时封禁至 ${ban.expires_at}`,
	);
}

export async function requireAdmin(request: Request, env: Env): Promise<UserRow> {
	const user = await requireUser(request, env);
	if (!isAdmin(env, user)) throw new HttpError(403, '需要管理员权限');
	return user;
}

export function sessionCookie(value: string): string {
	return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearCookie(name: string): string {
	return `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function stateCookie(value: string): string {
	return `${STATE_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
}

export function passkeyChallengeCookie(value: string): string {
	return `${PASSKEY_CHALLENGE_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${PASSKEY_CHALLENGE_COOKIE_TTL_SECONDS}`;
}

export { PASSKEY_CHALLENGE_COOKIE };

export function redirect(location: string, cookies: string[] = []): Response {
	const headers = new Headers({ location });
	for (const cookie of cookies) headers.append('set-cookie', cookie);
	return new Response(null, { status: 302, headers });
}

export function safeNext(value: unknown): string {
	const raw = typeof value === 'string' ? value : '';
	if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/';
	return raw;
}

function callbackUrl(request: Request): string {
	return new URL('/api/auth/github/callback', request.url).toString();
}

export function handleAuthStart(request: Request, _env: Env): Response {
	const state = crypto.randomUUID();
	const url = new URL('https://github.com/login/oauth/authorize');
	url.searchParams.set('client_id', _env.GITHUB_CLIENT_ID);
	url.searchParams.set('redirect_uri', callbackUrl(request));
	url.searchParams.set('scope', 'read:user');
	url.searchParams.set('state', state);
	const next = new URL(request.url).searchParams.get('next');
	const cookies = [stateCookie(state)];
	if (next) cookies.push(nextCookie(next));
	return redirect(url.toString(), cookies);
}

export function nextCookie(value: string): string {
	return `${NEXT_COOKIE}=${encodeURIComponent(safeNext(value))}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
}

const NEXT_COOKIE = 's2w_login_next';

export function readNextCookie(request: Request): string {
	return safeNext(decodeURIComponentStrict(readCookie(request, NEXT_COOKIE)));
}

function decodeURIComponentStrict(value: string | null): string {
	if (!value) return '';
	try {
		return decodeURIComponent(value);
	} catch {
		return '';
	}
}

export async function handleAuthCallback(request: Request, env: Env): Promise<Response> {
	const url = new URL(request.url);
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const expectedState = readCookie(request, STATE_COOKIE);
	const next = readNextCookie(request);
	const errorBase = next && next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login';
	const cookies = [clearCookie(STATE_COOKIE), clearCookie(NEXT_COOKIE)];
	if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
		console.warn('auth: missing client credentials configuration');
		return redirect(`${errorBase}${next && next !== '/' ? '&' : '?'}auth_error=config`, cookies);
	}
	if (url.searchParams.get('error')) {
		console.warn('auth: github returned error', url.searchParams.get('error'), url.searchParams.get('error_description'));
		return redirect(`${errorBase}${next && next !== '/' ? '&' : '?'}auth_error=denied`, cookies);
	}
	if (!code || !state || !expectedState || state !== expectedState) {
		console.warn('auth: state mismatch', { hasCode: Boolean(code), hasState: Boolean(state), hasCookie: Boolean(expectedState) });
		return redirect(`${errorBase}${next && next !== '/' ? '&' : '?'}auth_error=state`, cookies);
	}

	const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
		method: 'POST',
		headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'smtc2web-themes' },
		body: JSON.stringify({
			client_id: env.GITHUB_CLIENT_ID,
			client_secret: env.GITHUB_CLIENT_SECRET,
			code,
			redirect_uri: callbackUrl(request),
		}),
	});
	const tokenBody = (await tokenResponse.json()) as { access_token?: string; error?: string; error_description?: string };
	if (!tokenBody.access_token) {
		console.warn('auth: token exchange failed', tokenBody.error, tokenBody.error_description);
		return redirect(`${errorBase}${next && next !== '/' ? '&' : '?'}auth_error=token`, cookies);
	}

	const userResponse = await fetch('https://api.github.com/user', {
		headers: {
			authorization: `Bearer ${tokenBody.access_token}`,
			accept: 'application/vnd.github+json',
			'user-agent': 'smtc2web-themes',
		},
	});
	if (!userResponse.ok) {
		console.warn('auth: github user fetch failed', userResponse.status);
		return redirect(`${errorBase}${next && next !== '/' ? '&' : '?'}auth_error=user`, cookies);
	}
	const profile = (await userResponse.json()) as { id: number; login: string; name?: string | null; avatar_url?: string | null };
	const user = await upsertUser(env.DB, {
		githubId: profile.id,
		login: profile.login,
		name: profile.name ?? null,
		avatarUrl: profile.avatar_url ?? null,
	});

	let session: string;
	try {
		session = await createSessionToken(env, user.id);
	} catch (caught) {
		console.error('auth: failed to create session token', caught);
		return redirect(`${errorBase}${next && next !== '/' ? '&' : '?'}auth_error=config`, cookies);
	}
	console.log('auth: login ok', user.login);
	return redirect(next, [sessionCookie(session), ...cookies]);
}

export function handleLogout(): Response {
	return json({ ok: true }, 200, { 'set-cookie': clearCookie(SESSION_COOKIE) });
}
