import {
	clearCookie,
	createSessionToken,
	passkeyChallengeCookie,
	PASSKEY_CHALLENGE_COOKIE,
	readCookie,
	requireUser,
	safeNext,
	sessionCookie,
} from './auth';
import { b64urlDecode, b64urlEncode } from './bytes';
import {
	deletePasskey,
	getPasskeyById,
	getPasskeyByCredentialId,
	getUserById,
	insertPasskey,
	listPasskeysByUser,
	updatePasskeyUsage,
	type PasskeyRow,
} from './db';
import { error, HttpError, json } from './http';
import type { Ctx } from './themes';
import {
	decodeB64url,
	encodePublicKey,
	importEs256PublicKey,
	parseAttestationObject,
	parseAuthData,
	parseAuthenticatorTransports,
	parseClientDataJSON,
	parseCosePublicKey,
	sha256,
	verifyClientData,
	verifyEs256Signature,
	verifyRpIdHash,
	WebAuthnError,
} from './webauthn';

export interface PasskeyChallenge {
	challenge: string;
	origin: string;
	rpId: string;
	exp: number;
}

export interface PasskeyInfo {
	id: number;
	name: string | null;
	created_at: string;
	last_used_at: string | null;
	transports: string[];
}

export type PasskeyCheckResult =
	| { ok: true; passkey: PasskeyRow; newCounter: number }
	| { ok: false; status: 400; code: string; message: string };

const RP_NAME = 'smtc2web 主题商店';
const MAX_PASSKEY_NAME = 64;
const CHALLENGE_TTL_SECONDS = 600;

/** Returns true when the `passkeys` table does not exist yet (migration 0002 not applied). */
function isMissingTableError(caught: unknown): boolean {
	const message = caught instanceof Error ? caught.message : String(caught);
	return /no such table: passkeys/i.test(message);
}

function passkeysUnavailableResponse(): Response {
	return json(
		{ error: '通行密钥功能尚未启用，请先使用 GitHub 登录', code: 'passkeys_not_migrated' },
		503,
		{ 'cache-control': 'no-store' },
	);
}

export function rpIdOf(request: Request, env: Env): string {
	return env.PASSKEY_RP_ID?.trim() || new URL(request.url).hostname;
}

function expectedOrigin(request: Request, env: Env): string {
	return env.PASSKEY_ORIGIN?.trim() || new URL(request.url).origin;
}

function randomChallenge(): string {
	return b64urlEncode(crypto.getRandomValues(new Uint8Array(32)));
}

function safeJsonArray(value: string): string[] {
	try {
		const parsed = JSON.parse(value) as unknown;
		return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
	} catch {
		return [];
	}
}

export function formatPasskey(row: PasskeyRow): PasskeyInfo {
	return {
		id: row.id,
		name: row.name,
		created_at: row.created_at,
		last_used_at: row.last_used_at,
		transports: safeJsonArray(row.transports),
	};
}

export function sanitizePasskeyName(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim().slice(0, MAX_PASSKEY_NAME);
	return trimmed || null;
}

export function registrationOptions(
	request: Request,
	env: Env,
	user: { id: number; login: string; name: string | null },
	existing: PasskeyRow[],
	challenge: string,
) {
	return {
		challenge,
		rp: { name: RP_NAME, id: rpIdOf(request, env) },
		user: {
			id: b64urlEncode(new TextEncoder().encode(`user:${user.id}`)),
			name: user.login,
			displayName: user.name ?? user.login,
		},
		pubKeyCredParams: [{ type: 'public-key' as const, alg: -7 }],
		timeout: 60000,
		attestation: 'none' as const,
		excludeCredentials: existing.map((row) => ({
			type: 'public-key' as const,
			alg: -7,
			id: row.credential_id,
			transports: safeJsonArray(row.transports).length ? safeJsonArray(row.transports) : undefined,
		})),
		authenticatorSelection: { residentKey: 'preferred' as const, userVerification: 'preferred' as const },
	};
}

export function assertionOptions(request: Request, env: Env, challenge: string) {
	return {
		challenge,
		rpId: rpIdOf(request, env),
		timeout: 60000,
		userVerification: 'required' as const,
		allowCredentials: [] as Array<{ type: 'public-key'; id: string; transports?: string[] }>,
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBase64urlValue(value: unknown): value is string {
	return typeof value === 'string' && value.length > 0 && /^[A-Za-z0-9_-]+$/.test(value);
}

function toMessage(caught: unknown): string {
	return caught instanceof WebAuthnError ? caught.message : 'passkey verification failed';
}

export async function verifyRegistration(
	request: Request,
	env: Env,
	challenge: PasskeyChallenge,
	body: unknown,
): Promise<{ credentialId: string; publicKey: string; signCount: number; transports: string[]; aaguid: string | null }> {
	if (!isRecord(body) || !isRecord(body.credential)) throw new WebAuthnError('缺少凭证');
	const credential = body.credential;
	const response = credential.response;
	if (!isRecord(response) || !isBase64urlValue(response.clientDataJSON) || !isBase64urlValue(response.attestationObject)) {
		throw new WebAuthnError('凭证响应无效');
	}

	const clientDataJSON = parseClientDataJSON(decodeB64url(response.clientDataJSON));
	verifyClientData(clientDataJSON, 'webauthn.create', challenge.challenge, expectedOrigin(request, env));

	const attestation = parseAttestationObject(decodeB64url(response.attestationObject));
	if (!(await verifyRpIdHash(attestation.authData.slice(0, 32), challenge.rpId))) throw new WebAuthnError('rpId mismatch');

	const authData = parseAuthData(attestation.authData);
	if (!(authData.flags & 0x40)) throw new WebAuthnError('缺少凭证公钥');
	const attested = authData.attestedCredentialData!;
	const coseKey = parseCosePublicKey(attested.credentialPublicKey);
	const credentialId = b64urlEncode(attested.credentialId);
	if (isBase64urlValue(credential.id) && credential.id !== credentialId) {
		throw new WebAuthnError('credential id mismatch');
	}
	if (isBase64urlValue(credential.rawId) && credential.rawId !== credentialId) {
		throw new WebAuthnError('credential rawId mismatch');
	}
	if (credential.type !== undefined && credential.type !== 'public-key') {
		throw new WebAuthnError('credential type must be public-key');
	}

	// Persist as a raw uncompressed point (0x04 || x || y), validated by importing it now.
	const publicKey = encodePublicKey(coseKey.x, coseKey.y);
	await importEs256PublicKey(publicKey);

	return {
		credentialId,
		publicKey,
		signCount: authData.signCount,
		transports: parseAuthenticatorTransports(body.transports),
		aaguid: b64urlEncode(attested.aaguid),
	};
}

export async function verifyAssertion(
	request: Request,
	env: Env,
	challenge: PasskeyChallenge,
	body: unknown,
): Promise<PasskeyCheckResult> {
	try {
		return await verifyAssertionInner(request, env, challenge, body);
	} catch (caught) {
		return { ok: false, status: 400, code: 'passkey_invalid', message: toMessage(caught) };
	}
}

async function verifyAssertionInner(
	request: Request,
	env: Env,
	challenge: PasskeyChallenge,
	body: unknown,
): Promise<PasskeyCheckResult> {
	if (!isRecord(body) || !isRecord(body.credential)) {
		return { ok: false, status: 400, code: 'passkey_invalid', message: '缺少凭证' };
	}
	const credential = body.credential;
	const { id, response } = credential;
	if (!isBase64urlValue(id) || !isRecord(response)) {
		return { ok: false, status: 400, code: 'passkey_invalid', message: '凭证格式无效' };
	}
	if (isBase64urlValue(credential.rawId) && credential.rawId !== id) {
		return { ok: false, status: 400, code: 'passkey_invalid', message: '凭证 ID 不一致' };
	}
	if (credential.type !== undefined && credential.type !== 'public-key') {
		return { ok: false, status: 400, code: 'passkey_invalid', message: '凭证类型无效' };
	}
	if (!isBase64urlValue(response.clientDataJSON) || !isBase64urlValue(response.authenticatorData) || !isBase64urlValue(response.signature)) {
		return { ok: false, status: 400, code: 'passkey_invalid', message: '凭证响应无效' };
	}

	const passkey = await getPasskeyByCredentialId(env.DB, id);
	if (!passkey) {
		return { ok: false, status: 400, code: 'passkey_unknown', message: '未找到对应的通行密钥' };
	}

	const clientDataJSON = parseClientDataJSON(decodeB64url(response.clientDataJSON));
	verifyClientData(clientDataJSON, 'webauthn.get', challenge.challenge, expectedOrigin(request, env));

	const authenticatorData = decodeB64url(response.authenticatorData);
	if (!(await verifyRpIdHash(authenticatorData.slice(0, 32), challenge.rpId))) {
		return { ok: false, status: 400, code: 'passkey_invalid', message: 'rpId mismatch' };
	}
	const parsedAuthData = parseAuthData(authenticatorData);
	if ((parsedAuthData.flags & 0x80) === 0 && authenticatorData.length > 37) {
		return { ok: false, status: 400, code: 'passkey_invalid', message: 'unexpected trailing authenticator data' };
	}
	if ((parsedAuthData.flags & 0x05) !== 0x05) {
		return { ok: false, status: 400, code: 'passkey_invalid', message: '用户验证未完成' };
	}

	// WebAuthn signature base: authenticatorData || SHA-256(clientDataJSON).
	const clientDataHash = await sha256(decodeB64url(response.clientDataJSON));
	const signed = new Uint8Array(authenticatorData.length + clientDataHash.length);
	signed.set(authenticatorData, 0);
	signed.set(clientDataHash, authenticatorData.length);
	const key = await importEs256PublicKey(passkey.public_key);
	const valid = await verifyEs256Signature(key, decodeB64url(response.signature), signed);
	if (!valid) {
		return { ok: false, status: 400, code: 'passkey_invalid', message: 'signature verification failed' };
	}

	const newCounter = parsedAuthData.signCount;
	if (passkey.sign_count > 0 || newCounter > 0) {
		if (newCounter <= passkey.sign_count) {
			return { ok: false, status: 400, code: 'passkey_invalid', message: 'signCount did not increase' };
		}
	}

	return { ok: true, passkey, newCounter };
}

/* ------------------------------- challenge ---------------------------------- */

async function challengeKey(env: Env): Promise<CryptoKey> {
	return crypto.subtle.importKey('raw', new TextEncoder().encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, [
		'sign',
		'verify',
	]);
}

async function createChallenge(request: Request, env: Env): Promise<{ challenge: PasskeyChallenge; cookie: string }> {
	const challenge: PasskeyChallenge = {
		challenge: randomChallenge(),
		origin: expectedOrigin(request, env),
		rpId: rpIdOf(request, env),
		exp: Math.floor(Date.now() / 1000) + CHALLENGE_TTL_SECONDS,
	};
	const payload = b64urlEncode(new TextEncoder().encode(JSON.stringify(challenge)));
	const signature = await crypto.subtle.sign('HMAC', await challengeKey(env), new TextEncoder().encode(payload));
	return { challenge, cookie: passkeyChallengeCookie(`${payload}.${b64urlEncode(new Uint8Array(signature))}`) };
}

async function loadChallenge(request: Request, env: Env): Promise<PasskeyChallenge | null> {
	const token = readCookie(request, PASSKEY_CHALLENGE_COOKIE);
	if (!token) return null;
	const dot = token.lastIndexOf('.');
	if (dot <= 0) return null;
	const payload = token.slice(0, dot);
	try {
		const valid = await crypto.subtle.verify(
			'HMAC',
			await challengeKey(env),
			b64urlDecode(token.slice(dot + 1)),
			new TextEncoder().encode(payload),
		);
		if (!valid) return null;
		const data = JSON.parse(new TextDecoder().decode(b64urlDecode(payload))) as Partial<PasskeyChallenge>;
		if (typeof data.challenge !== 'string' || typeof data.rpId !== 'string' || typeof data.exp !== 'number') return null;
		if (typeof data.origin !== 'string' || data.origin !== expectedOrigin(request, env)) return null;
		if (data.rpId !== rpIdOf(request, env)) return null;
		if (data.exp < Math.floor(Date.now() / 1000)) return null;
		return { challenge: data.challenge, origin: data.origin, rpId: data.rpId, exp: data.exp };
	} catch {
		return null;
	}
}

function noStoreJson(data: unknown, status = 200, cookies: string[] = []): Response {
	const headers = new Headers({ 'cache-control': 'no-store' });
	for (const cookie of cookies) headers.append('set-cookie', cookie);
	return json(data, status, headers);
}

async function readJson(request: Request): Promise<unknown> {
	return request.json().catch(() => null);
}

/* ----------------------------- login with passkey ---------------------------- */

export async function passkeyLoginOptionsHandler({ request, env }: Ctx): Promise<Response> {
	const { challenge, cookie } = await createChallenge(request, env);
	return noStoreJson(assertionOptions(request, env, challenge.challenge), 200, [cookie]);
}

export async function passkeyLoginVerifyHandler({ request, env }: Ctx): Promise<Response> {
	try {
		await env.DB.prepare('SELECT 1 FROM passkeys LIMIT 1').first();
	} catch (caught) {
		if (isMissingTableError(caught)) {
			return noStoreJson(
				{ error: '通行密钥功能尚未启用，请先使用 GitHub 登录', code: 'passkeys_not_migrated' },
				503,
				[clearCookie(PASSKEY_CHALLENGE_COOKIE)],
			);
		}
		throw caught;
	}
	const challenge = await loadChallenge(request, env);
	const clear = clearCookie(PASSKEY_CHALLENGE_COOKIE);
	if (!challenge) {
		return noStoreJson({ error: '登录请求已过期，请重试', code: 'challenge_expired' }, 400, [clear]);
	}
	const body = await readJson(request);
	const result = await verifyAssertion(request, env, challenge, body);
	if (!result.ok) {
		return noStoreJson({ error: result.message, code: result.code }, result.status, [clear]);
	}
	const user = await getUserById(env.DB, result.passkey.user_id);
	if (!user) {
		return noStoreJson({ error: '用户不存在，请重新登录', code: 'user_not_found' }, 401, [clear]);
	}
	await updatePasskeyUsage(env.DB, result.passkey.id, result.newCounter);
	const session = await createSessionToken(env, user.id);
	const next = isRecord(body) ? safeNext(body.next) : '/';
	console.log('passkey: login ok', user.login);
	return noStoreJson({ ok: true, next }, 200, [sessionCookie(session), clear]);
}

/* ------------------------------- manage passkeys ------------------------------ */

export async function passkeyRegisterOptionsHandler({ request, env }: Ctx): Promise<Response> {
	const user = await requireUser(request, env);
	let existing: PasskeyRow[];
	try {
		existing = await listPasskeysByUser(env.DB, user.id);
	} catch (caught) {
		if (isMissingTableError(caught)) return passkeysUnavailableResponse();
		throw caught;
	}
	const { challenge, cookie } = await createChallenge(request, env);
	return noStoreJson(registrationOptions(request, env, user, existing, challenge.challenge), 200, [cookie]);
}

export async function passkeyRegisterVerifyHandler({ request, env }: Ctx): Promise<Response> {
	const user = await requireUser(request, env);
	const challenge = await loadChallenge(request, env);
	const clear = clearCookie(PASSKEY_CHALLENGE_COOKIE);
	if (!challenge) return noStoreJson({ error: '注册请求已过期，请重试' }, 400, [clear]);
	const body = await readJson(request);
	try {
		const verified = await verifyRegistration(request, env, challenge, body);
		const existing = await getPasskeyByCredentialId(env.DB, verified.credentialId);
		if (existing) return noStoreJson({ error: '该通行密钥已被注册' }, 409, [clear]);
		await insertPasskey(env.DB, {
			userId: user.id,
			credentialId: verified.credentialId,
			publicKey: verified.publicKey,
			signCount: verified.signCount,
			transports: verified.transports,
			aaguid: verified.aaguid,
			name: sanitizePasskeyName(isRecord(body) ? body.name : undefined),
		});
		const row = await getPasskeyByCredentialId(env.DB, verified.credentialId);
		return noStoreJson({ passkey: row ? formatPasskey(row) : null }, 200, [clear]);
	} catch (caught) {
		if (isMissingTableError(caught)) return passkeysUnavailableResponse();
		return noStoreJson({ error: toMessage(caught) }, 400, [clear]);
	}
}

export async function passkeyListHandler({ request, env }: Ctx): Promise<Response> {
	const user = await requireUser(request, env);
	try {
		const passkeys = await listPasskeysByUser(env.DB, user.id);
		return json({ passkeys: passkeys.map(formatPasskey) });
	} catch (caught) {
		if (isMissingTableError(caught)) return json({ passkeys: [], migrated: false });
		throw caught;
	}
}

export async function passkeyDeleteHandler({ request, env, params }: Ctx): Promise<Response> {
	const user = await requireUser(request, env);
	const id = Number(params.id);
	if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, '无效的通行密钥 ID');
	try {
		const passkey = await getPasskeyById(env.DB, user.id, id);
		if (!passkey) throw new HttpError(404, '通行密钥不存在');
		await deletePasskey(env.DB, user.id, id);
	} catch (caught) {
		if (isMissingTableError(caught)) {
			return json({ error: '通行密钥功能尚未启用，请先使用 GitHub 登录', code: 'passkeys_not_migrated' }, 503);
		}
		throw caught;
	}
	return json({ ok: true });
}
