export interface UserRow {
	id: number;
	github_id: number;
	login: string;
	name: string | null;
	avatar_url: string | null;
	timezone: string | null;
	created_at: string;
	ban_type: string | null;
	ban_reason: string | null;
	ban_expires_at: string | null;
	banned_at: string | null;
	banned_by: number | null;
}

export interface AdminUserRow extends UserRow {
	theme_count: number;
}

export interface ThemeRow {
	id: number;
	slug: string;
	name: string;
	description: string;
	tags: string;
	repo_url: string | null;
	source_repo: string | null;
	source_repo_id: number | null;
	author_id: number;
	latest_version: string;
	downloads: number;
	status: string;
	publish_source: string;
	created_at: string;
	updated_at: string;
}

export interface ThemeListRow extends ThemeRow {
	author_login: string;
	author_avatar_url: string | null;
	version_count: number;
}

export interface PasskeyRow {
	id: number;
	user_id: number;
	credential_id: string;
	public_key: string;
	sign_count: number;
	transports: string;
	aaguid: string | null;
	name: string | null;
	created_at: string;
	last_used_at: string | null;
}

export interface VersionRow {
	id: number;
	theme_id: number;
	version: string;
	r2_key: string;
	screenshot_key: string | null;
	size: number;
	downloads: number;
	created_at: string;
}

export interface CommentRow {
	id: number;
	theme_id: number;
	user_id: number;
	content: string;
	created_at: string;
	updated_at: string;
	author_login: string;
	author_avatar_url: string | null;
}

export interface CommentOwnerRow {
	id: number;
	user_id: number;
	theme_author_id: number;
}

export interface ReportRow {
	id: number;
	theme_id: number;
	reporter_id: number;
	reason: string;
	details: string;
	status: string;
	created_at: string;
	resolved_at: string | null;
	resolved_by: number | null;
	reporter_login: string;
	reporter_avatar_url: string | null;
	theme_slug: string;
	theme_name: string;
	theme_status: string;
	resolver_login: string | null;
}

const THEME_SELECT = `
	SELECT t.*, u.login AS author_login, u.avatar_url AS author_avatar_url,
		(SELECT COUNT(*) FROM theme_versions v WHERE v.theme_id = t.id) AS version_count
	FROM themes t JOIN users u ON u.id = t.author_id
`;

export async function upsertUser(
	db: D1Database,
	user: { githubId: number; login: string; name?: string | null; avatarUrl?: string | null },
): Promise<UserRow> {
	await db
		.prepare(
			`INSERT INTO users (github_id, login, name, avatar_url) VALUES (?, ?, ?, ?)
			 ON CONFLICT(github_id) DO UPDATE SET login = excluded.login, name = excluded.name, avatar_url = excluded.avatar_url`,
		)
		.bind(user.githubId, user.login, user.name ?? null, user.avatarUrl ?? null)
		.run();
	const row = await db.prepare('SELECT * FROM users WHERE github_id = ?').bind(user.githubId).first<UserRow>();
	if (!row) throw new Error('failed to upsert user');
	return row;
}

export function getUserById(db: D1Database, id: number): Promise<UserRow | null> {
	return db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();
}

export async function getPublicUsersByLogins(
	db: D1Database,
	logins: string[],
): Promise<Array<{ login: string; name: string | null; avatar_url: string | null }>> {
	if (logins.length === 0) return [];
	const placeholders = logins.map(() => '?').join(', ');
	const rows = await db
		.prepare(`SELECT login, name, avatar_url FROM users WHERE LOWER(login) IN (${placeholders})`)
		.bind(...logins.map((login) => login.toLowerCase()))
		.all<{ login: string; name: string | null; avatar_url: string | null }>();
	return rows.results ?? [];
}

export async function setUserTimezone(db: D1Database, userId: number, timezone: string | null): Promise<void> {
	await db.prepare('UPDATE users SET timezone = ? WHERE id = ?').bind(timezone, userId).run();
}

export async function getSiteSetting(db: D1Database, key: string): Promise<string | null> {
	const row = await db.prepare('SELECT value FROM site_settings WHERE key = ?').bind(key).first<{ value: string }>();
	return row?.value ?? null;
}

export async function setSiteSetting(db: D1Database, key: string, value: string | null): Promise<void> {
	if (value === null) {
		await db.prepare('DELETE FROM site_settings WHERE key = ?').bind(key).run();
		return;
	}
	await db
		.prepare(
			`INSERT INTO site_settings (key, value) VALUES (?, ?)
			 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
		)
		.bind(key, value)
		.run();
}

const ADMIN_USER_SELECT = `
	SELECT u.*, (SELECT COUNT(*) FROM themes t WHERE t.author_id = u.id) AS theme_count
	FROM users u
`;

export async function listAdminUsers(db: D1Database, q: string, limit = 100): Promise<AdminUserRow[]> {
	const order = 'ORDER BY (u.ban_type IS NOT NULL) DESC, u.created_at DESC, u.id DESC LIMIT ?';
	if (q) {
		const like = `%${q}%`;
		const rows = await db
			.prepare(
				`${ADMIN_USER_SELECT}
				 WHERE u.login LIKE ? OR COALESCE(u.name, '') LIKE ?
				 ${order}`,
			)
			.bind(like, like, limit)
			.all<AdminUserRow>();
		return rows.results ?? [];
	}
	const rows = await db.prepare(`${ADMIN_USER_SELECT} ${order}`).bind(limit).all<AdminUserRow>();
	return rows.results ?? [];
}

export function getAdminUserById(db: D1Database, id: number): Promise<AdminUserRow | null> {
	return db.prepare(`${ADMIN_USER_SELECT} WHERE u.id = ?`).bind(id).first<AdminUserRow>();
}

export async function setUserBan(
	db: D1Database,
	userId: number,
	ban: { type: 'temporary' | 'permanent'; reason: string; hours: number | null; bannedBy: number },
): Promise<void> {
	if (ban.type === 'temporary') {
		const modifier = `+${ban.hours ?? 0} hours`;
		await db
			.prepare(
				`UPDATE users SET ban_type = 'temporary', ban_reason = ?, ban_expires_at = datetime('now', ?),
				 banned_at = datetime('now'), banned_by = ? WHERE id = ?`,
			)
			.bind(ban.reason, modifier, ban.bannedBy, userId)
			.run();
		return;
	}
	await db
		.prepare(
			`UPDATE users SET ban_type = 'permanent', ban_reason = ?, ban_expires_at = NULL,
			 banned_at = datetime('now'), banned_by = ? WHERE id = ?`,
		)
		.bind(ban.reason, ban.bannedBy, userId)
		.run();
}

export async function clearUserBan(db: D1Database, userId: number): Promise<void> {
	await db
		.prepare(
			`UPDATE users SET ban_type = NULL, ban_reason = NULL, ban_expires_at = NULL,
			 banned_at = NULL, banned_by = NULL WHERE id = ?`,
		)
		.bind(userId)
		.run();
}

export function listPasskeysByUser(db: D1Database, userId: number): Promise<PasskeyRow[]> {
	return db
		.prepare('SELECT * FROM passkeys WHERE user_id = ? ORDER BY created_at DESC, id DESC')
		.bind(userId)
		.all<PasskeyRow>()
		.then((rows) => rows.results ?? []);
}

export function getPasskeyByCredentialId(db: D1Database, credentialId: string): Promise<PasskeyRow | null> {
	return db.prepare('SELECT * FROM passkeys WHERE credential_id = ?').bind(credentialId).first<PasskeyRow>();
}

export function getPasskeyById(db: D1Database, userId: number, id: number): Promise<PasskeyRow | null> {
	return db.prepare('SELECT * FROM passkeys WHERE id = ? AND user_id = ?').bind(id, userId).first<PasskeyRow>();
}

export async function insertPasskey(
	db: D1Database,
	passkey: { userId: number; credentialId: string; publicKey: string; signCount: number; transports: string[]; aaguid: string | null; name: string | null },
): Promise<void> {
	await db
		.prepare(
			`INSERT INTO passkeys (user_id, credential_id, public_key, sign_count, transports, aaguid, name)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			passkey.userId,
			passkey.credentialId,
			passkey.publicKey,
			passkey.signCount,
			JSON.stringify(passkey.transports),
			passkey.aaguid,
			passkey.name,
		)
		.run();
}

export async function updatePasskeyUsage(db: D1Database, id: number, signCount: number): Promise<void> {
	await db
		.prepare("UPDATE passkeys SET sign_count = ?, last_used_at = datetime('now') WHERE id = ?")
		.bind(signCount, id)
		.run();
}

export async function deletePasskey(db: D1Database, userId: number, id: number): Promise<boolean> {
	const result = await db.prepare('DELETE FROM passkeys WHERE id = ? AND user_id = ?').bind(id, userId).run();
	return (result.meta.changes ?? 0) > 0;
}

export function getThemeBySlug(db: D1Database, slug: string): Promise<ThemeListRow | null> {
	return db.prepare(`${THEME_SELECT} WHERE t.slug = ?`).bind(slug).first<ThemeListRow>();
}

export async function listThemes(
	db: D1Database,
	opts: { q?: string; tag?: string; sort: string; offset: number; limit: number },
): Promise<{ themes: ThemeListRow[]; total: number }> {
	const where = ["t.status = 'published'"];
	const binds: unknown[] = [];
	if (opts.q) {
		where.push('(t.name LIKE ? OR t.description LIKE ? OR u.login LIKE ?)');
		const like = `%${opts.q}%`;
		binds.push(like, like, like);
	}
	if (opts.tag) {
		where.push('EXISTS (SELECT 1 FROM json_each(t.tags) WHERE json_each.value = ?)');
		binds.push(opts.tag);
	}
	const order =
		opts.sort === 'popular'
			? 't.downloads DESC, t.updated_at DESC'
			: opts.sort === 'name'
				? 't.name COLLATE NOCASE ASC'
				: 't.updated_at DESC';
	const rows = await db
		.prepare(`${THEME_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`)
		.bind(...binds, opts.limit, opts.offset)
		.all<ThemeListRow>();
	const total = await db
		.prepare(`SELECT COUNT(*) AS total FROM themes t JOIN users u ON u.id = t.author_id WHERE ${where.join(' AND ')}`)
		.bind(...binds)
		.first<{ total: number }>();
	return { themes: rows.results ?? [], total: total?.total ?? 0 };
}

export async function listOwnerThemes(db: D1Database, authorId: number): Promise<ThemeListRow[]> {
	const rows = await db.prepare(`${THEME_SELECT} WHERE t.author_id = ? ORDER BY t.updated_at DESC`).bind(authorId).all<ThemeListRow>();
	return rows.results ?? [];
}

export function listPublishedThemeUrls(db: D1Database): Promise<Array<{ slug: string; updated_at: string }>> {
	return db
		.prepare("SELECT slug, updated_at FROM themes WHERE status = 'published' ORDER BY updated_at DESC")
		.all<{ slug: string; updated_at: string }>()
		.then((rows) => rows.results ?? []);
}

export async function listTags(db: D1Database): Promise<Array<{ tag: string; count: number }>> {
	const rows = await db
		.prepare(
			`SELECT j.value AS tag, COUNT(*) AS count FROM themes t, json_each(t.tags) j
			 WHERE t.status = 'published' GROUP BY j.value ORDER BY count DESC, tag ASC LIMIT 50`,
		)
		.all<{ tag: string; count: number }>();
	return rows.results ?? [];
}

export async function listVersions(db: D1Database, themeId: number): Promise<VersionRow[]> {
	const rows = await db
		.prepare('SELECT * FROM theme_versions WHERE theme_id = ? ORDER BY created_at DESC, id DESC')
		.bind(themeId)
		.all<VersionRow>();
	return rows.results ?? [];
}

export function getVersion(db: D1Database, themeId: number, version: string): Promise<VersionRow | null> {
	return db.prepare('SELECT * FROM theme_versions WHERE theme_id = ? AND version = ?').bind(themeId, version).first<VersionRow>();
}

export function getLatestVersion(db: D1Database, theme: ThemeRow): Promise<VersionRow | null> {
	return getVersion(db, theme.id, theme.latest_version);
}

export async function insertTheme(
	db: D1Database,
	theme: {
		slug: string;
		name: string;
		description: string;
		tags: string[];
		repoUrl: string | null;
		sourceRepo: string | null;
		sourceRepoId: number | null;
		authorId: number;
		latestVersion: string;
		publishSource: string;
	},
): Promise<number> {
	const result = await db
		.prepare(
			`INSERT INTO themes (slug, name, description, tags, repo_url, source_repo, source_repo_id, author_id, latest_version, publish_source)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			theme.slug,
			theme.name,
			theme.description,
			JSON.stringify(theme.tags),
			theme.repoUrl,
			theme.sourceRepo,
			theme.sourceRepoId,
			theme.authorId,
			theme.latestVersion,
			theme.publishSource,
		)
		.run();
	return Number(result.meta.last_row_id);
}

export async function updateThemeOnPublish(
	db: D1Database,
	themeId: number,
	theme: { name: string; description: string; tags: string[]; repoUrl: string | null; sourceRepo: string | null; sourceRepoId: number | null; latestVersion: string },
): Promise<void> {
	await db
		.prepare(
			`UPDATE themes SET name = ?, description = ?, tags = ?, repo_url = ?,
			 source_repo = COALESCE(?, source_repo), source_repo_id = COALESCE(?, source_repo_id),
			 latest_version = ?, updated_at = datetime('now') WHERE id = ?`,
		)
		.bind(theme.name, theme.description, JSON.stringify(theme.tags), theme.repoUrl, theme.sourceRepo, theme.sourceRepoId, theme.latestVersion, themeId)
		.run();
}

export async function insertVersion(
	db: D1Database,
	version: { themeId: number; version: string; r2Key: string; screenshotKey: string | null; size: number },
): Promise<void> {
	await db
		.prepare('INSERT INTO theme_versions (theme_id, version, r2_key, screenshot_key, size) VALUES (?, ?, ?, ?, ?)')
		.bind(version.themeId, version.version, version.r2Key, version.screenshotKey, version.size)
		.run();
}

export async function recordDownload(db: D1Database, themeId: number, versionId: number): Promise<void> {
	await db.batch([
		db.prepare('UPDATE themes SET downloads = downloads + 1 WHERE id = ?').bind(themeId),
		db.prepare('UPDATE theme_versions SET downloads = downloads + 1 WHERE id = ?').bind(versionId),
	]);
}

export async function setThemeStatus(db: D1Database, themeId: number, status: string): Promise<void> {
	await db.prepare("UPDATE themes SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, themeId).run();
}

export async function deleteTheme(db: D1Database, themeId: number): Promise<void> {
	await db.batch([
		db.prepare('DELETE FROM theme_comments WHERE theme_id = ?').bind(themeId),
		db.prepare('DELETE FROM theme_reports WHERE theme_id = ?').bind(themeId),
		db.prepare('DELETE FROM theme_versions WHERE theme_id = ?').bind(themeId),
		db.prepare('DELETE FROM themes WHERE id = ?').bind(themeId),
	]);
}

const COMMENT_SELECT = `
	SELECT c.*, u.login AS author_login, u.avatar_url AS author_avatar_url
	FROM theme_comments c JOIN users u ON u.id = c.user_id
`;

export async function listCommentsByTheme(db: D1Database, themeId: number, limit = 200): Promise<CommentRow[]> {
	const rows = await db
		.prepare(`${COMMENT_SELECT} WHERE c.theme_id = ? ORDER BY c.created_at DESC, c.id DESC LIMIT ?`)
		.bind(themeId, limit)
		.all<CommentRow>();
	return rows.results ?? [];
}

export function getCommentById(db: D1Database, id: number): Promise<CommentRow | null> {
	return db.prepare(`${COMMENT_SELECT} WHERE c.id = ?`).bind(id).first<CommentRow>();
}

export function getCommentOwner(db: D1Database, themeId: number, commentId: number): Promise<CommentOwnerRow | null> {
	return db
		.prepare(
			`SELECT c.id, c.user_id, t.author_id AS theme_author_id
			 FROM theme_comments c JOIN themes t ON t.id = c.theme_id
			 WHERE c.id = ? AND c.theme_id = ?`,
		)
		.bind(commentId, themeId)
		.first<CommentOwnerRow>();
}

export async function insertComment(db: D1Database, themeId: number, userId: number, content: string): Promise<CommentRow> {
	const result = await db
		.prepare('INSERT INTO theme_comments (theme_id, user_id, content) VALUES (?, ?, ?)')
		.bind(themeId, userId, content)
		.run();
	const row = await getCommentById(db, Number(result.meta.last_row_id));
	if (!row) throw new Error('failed to insert comment');
	return row;
}

export async function deleteComment(db: D1Database, id: number): Promise<boolean> {
	const result = await db.prepare('DELETE FROM theme_comments WHERE id = ?').bind(id).run();
	return (result.meta.changes ?? 0) > 0;
}

export function getOpenReport(db: D1Database, themeId: number, reporterId: number): Promise<{ id: number } | null> {
	return db
		.prepare("SELECT id FROM theme_reports WHERE theme_id = ? AND reporter_id = ? AND status = 'open' LIMIT 1")
		.bind(themeId, reporterId)
		.first<{ id: number }>();
}

export async function insertReport(
	db: D1Database,
	report: { themeId: number; reporterId: number; reason: string; details: string },
): Promise<number> {
	const result = await db
		.prepare('INSERT INTO theme_reports (theme_id, reporter_id, reason, details) VALUES (?, ?, ?, ?)')
		.bind(report.themeId, report.reporterId, report.reason, report.details)
		.run();
	return Number(result.meta.last_row_id);
}

const REPORT_SELECT = `
	SELECT r.*, u.login AS reporter_login, u.avatar_url AS reporter_avatar_url,
		t.slug AS theme_slug, t.name AS theme_name, t.status AS theme_status,
		ru.login AS resolver_login
	FROM theme_reports r
	JOIN users u ON u.id = r.reporter_id
	JOIN themes t ON t.id = r.theme_id
	LEFT JOIN users ru ON ru.id = r.resolved_by
`;

export async function listReports(db: D1Database, status: string | null, limit = 200): Promise<ReportRow[]> {
	const where = status ? 'WHERE r.status = ?' : '';
	const statement = db.prepare(`${REPORT_SELECT} ${where} ORDER BY r.created_at DESC, r.id DESC LIMIT ?`);
	const bound = status ? statement.bind(status, limit) : statement.bind(limit);
	const rows = await bound.all<ReportRow>();
	return rows.results ?? [];
}

export function getReportById(db: D1Database, id: number): Promise<ReportRow | null> {
	return db.prepare(`${REPORT_SELECT} WHERE r.id = ?`).bind(id).first<ReportRow>();
}

export async function updateReportStatus(
	db: D1Database,
	id: number,
	status: 'open' | 'resolved' | 'dismissed',
	resolverId: number,
): Promise<void> {
	if (status === 'open') {
		await db.prepare("UPDATE theme_reports SET status = 'open', resolved_at = NULL, resolved_by = NULL WHERE id = ?").bind(id).run();
		return;
	}
	await db
		.prepare("UPDATE theme_reports SET status = ?, resolved_at = datetime('now'), resolved_by = ? WHERE id = ?")
		.bind(status, resolverId, id)
		.run();
}
