import { activeBan, isAdmin, requireAdmin } from './auth';
import { clearUserBan, getAdminUserById, getUserById, listAdminUsers, setUserBan, type AdminUserRow } from './db';
import { HttpError, json, str } from './http';
import type { Ctx } from './themes';
import { sanitizeTimeZone } from './timezone';

const MAX_BAN_REASON_LENGTH = 300;
const MAX_BAN_HOURS = 87600;

function parseId(value: string | undefined): number {
	const id = Number(value);
	if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, '用户不存在');
	return id;
}

function serializeAdminUser(row: AdminUserRow, env: Env) {
	const ban = activeBan(row);
	return {
		id: row.id,
		login: row.login,
		name: row.name,
		avatar_url: row.avatar_url,
		timezone: sanitizeTimeZone(row.timezone),
		created_at: row.created_at,
		theme_count: row.theme_count,
		is_admin: isAdmin(env, row),
		is_banned: ban !== null,
		ban: ban
			? {
					type: ban.type,
					expires_at: ban.expires_at,
					reason: ban.reason,
				}
			: null,
	};
}

export async function adminListUsersHandler({ request, env, url }: Ctx): Promise<Response> {
	await requireAdmin(request, env);
	const q = str(url.searchParams.get('q')).slice(0, 60);
	const users = await listAdminUsers(env.DB, q);
	return json({ users: users.map((user) => serializeAdminUser(user, env)) });
}

export async function adminBanUserHandler({ request, env, params }: Ctx): Promise<Response> {
	const admin = await requireAdmin(request, env);
	const userId = parseId(params.id);
	const target = await getUserById(env.DB, userId);
	if (!target) throw new HttpError(404, '用户不存在');
	if (isAdmin(env, target)) throw new HttpError(400, '不能封禁管理员');
	const body = (await request.json().catch(() => null)) as { type?: unknown; hours?: unknown; reason?: unknown } | null;
	const type = str(body?.type);
	if (type !== 'temporary' && type !== 'permanent') throw new HttpError(400, '封禁类型只能是 temporary 或 permanent');
	const reason = str(body?.reason);
	if (reason.length > MAX_BAN_REASON_LENGTH) throw new HttpError(400, `封禁原因不能超过 ${MAX_BAN_REASON_LENGTH} 字符`);
	let hours: number | null = null;
	if (type === 'temporary') {
		const value = Number(body?.hours);
		if (!Number.isInteger(value) || value < 1 || value > MAX_BAN_HOURS) {
			throw new HttpError(400, `临时封禁时长必须是 1 到 ${MAX_BAN_HOURS} 小时之间的整数`);
		}
		hours = value;
	}
	await setUserBan(env.DB, userId, { type, reason, hours, bannedBy: admin.id });
	const updated = await getAdminUserById(env.DB, userId);
	return json({ user: serializeAdminUser(updated!, env) });
}

export async function adminUnbanUserHandler({ request, env, params }: Ctx): Promise<Response> {
	await requireAdmin(request, env);
	const userId = parseId(params.id);
	const target = await getUserById(env.DB, userId);
	if (!target) throw new HttpError(404, '用户不存在');
	await clearUserBan(env.DB, userId);
	const updated = await getAdminUserById(env.DB, userId);
	return json({ user: serializeAdminUser(updated!, env) });
}
