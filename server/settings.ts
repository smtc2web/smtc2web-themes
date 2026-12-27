import { requireAdmin, requireUser } from './auth';
import { getSiteSetting, setSiteSetting, setUserTimezone } from './db';
import { HttpError, json, publicJson } from './http';
import { sanitizeTimeZone } from './timezone';
import type { Ctx } from './themes';

const DEFAULT_TIMEZONE_KEY = 'default_timezone';

function parseTimeZoneField(value: unknown): string | null {
	if (value === null) return null;
	if (typeof value !== 'string') throw new HttpError(400, '时区格式无效');
	if (!value.trim()) return null;
	const timezone = sanitizeTimeZone(value);
	if (!timezone) throw new HttpError(400, '时区格式无效');
	return timezone;
}

async function readDefaultTimezone(env: Env): Promise<string | null> {
	try {
		return sanitizeTimeZone(await getSiteSetting(env.DB, DEFAULT_TIMEZONE_KEY));
	} catch (caught) {
		// The site_settings table is created by migration 0005; keep the site usable before it is applied.
		console.warn('settings: site_settings lookup failed (has 0005_timezone.sql been applied?)', caught);
		return null;
	}
}

export async function publicSettingsHandler({ env }: Ctx): Promise<Response> {
	return publicJson({ settings: { default_timezone: await readDefaultTimezone(env) } });
}

export async function updateMySettingsHandler({ request, env }: Ctx): Promise<Response> {
	const user = await requireUser(request, env);
	const body = (await request.json().catch(() => null)) as { timezone?: unknown } | null;
	if (!body || typeof body !== 'object' || !('timezone' in body)) throw new HttpError(400, '缺少字段 timezone');
	const timezone = parseTimeZoneField(body.timezone);
	try {
		await setUserTimezone(env.DB, user.id, timezone);
	} catch (caught) {
		console.warn('settings: failed to update user timezone', caught);
		throw new HttpError(500, '保存时区设置失败，请稍后重试');
	}
	return json({ settings: { timezone } });
}

export async function adminGetSettingsHandler({ request, env }: Ctx): Promise<Response> {
	await requireAdmin(request, env);
	return json({ settings: { default_timezone: await readDefaultTimezone(env) } });
}

export async function adminUpdateSettingsHandler({ request, env }: Ctx): Promise<Response> {
	await requireAdmin(request, env);
	const body = (await request.json().catch(() => null)) as { default_timezone?: unknown } | null;
	if (!body || typeof body !== 'object' || !('default_timezone' in body)) {
		throw new HttpError(400, '缺少字段 default_timezone');
	}
	const timezone = parseTimeZoneField(body.default_timezone);
	try {
		await setSiteSetting(env.DB, DEFAULT_TIMEZONE_KEY, timezone);
	} catch (caught) {
		console.warn('settings: failed to update default timezone', caught);
		throw new HttpError(500, '保存系统设置失败，请稍后重试');
	}
	return json({ settings: { default_timezone: timezone } });
}
