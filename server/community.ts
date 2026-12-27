import { isAdmin, optionalUser, requireUser } from './auth';
import {
	deleteComment,
	getCommentOwner,
	getOpenReport,
	getReportById,
	getThemeBySlug,
	insertComment,
	insertReport,
	listCommentsByTheme,
	listReports,
	updateReportStatus,
	type CommentRow,
	type ReportRow,
} from './db';
import { HttpError, json, publicJson, str } from './http';
import type { Ctx } from './themes';

const MAX_COMMENT_LENGTH = 2000;
const MAX_REPORT_DETAILS_LENGTH = 500;
const REPORT_REASONS = ['spam', 'malware', 'inappropriate', 'copyright', 'other'] as const;
const REPORT_STATUSES = ['open', 'resolved', 'dismissed'] as const;

type ReportReason = (typeof REPORT_REASONS)[number];
type ReportStatus = (typeof REPORT_STATUSES)[number];

function serializeComment(row: CommentRow, canDelete: boolean) {
	return {
		id: row.id,
		content: row.content,
		author: {
			login: row.author_login,
			avatar_url: row.author_avatar_url,
		},
		created_at: row.created_at,
		can_delete: canDelete,
	};
}

function serializeReport(row: ReportRow) {
	return {
		id: row.id,
		theme: {
			slug: row.theme_slug,
			name: row.theme_name,
			status: row.theme_status,
		},
		reporter: {
			login: row.reporter_login,
			avatar_url: row.reporter_avatar_url,
		},
		reason: row.reason,
		details: row.details,
		status: row.status,
		created_at: row.created_at,
		resolved_at: row.resolved_at,
		resolved_by: row.resolver_login,
	};
}

function parseId(value: string | undefined): number {
	const id = Number(value);
	if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, '记录不存在');
	return id;
}

async function requirePublishedTheme(db: D1Database, slug: string | undefined) {
	const theme = await getThemeBySlug(db, slug ?? '');
	if (!theme || theme.status !== 'published') throw new HttpError(404, '主题不存在');
	return theme;
}

export async function listCommentsHandler({ request, env, params }: Ctx): Promise<Response> {
	const theme = await getThemeBySlug(env.DB, params.slug!);
	if (!theme) throw new HttpError(404, '主题不存在');
	const user = await optionalUser(request, env);
	const admin = Boolean(user && isAdmin(env, user));
	const canView = theme.status === 'published' || (user !== null && (theme.author_id === user.id || admin));
	if (!canView) throw new HttpError(404, '主题不存在');

	const comments = await listCommentsByTheme(env.DB, theme.id);
	return publicJson({
		comments: comments.map((comment) =>
			serializeComment(
				comment,
				Boolean(user && (admin || user.id === comment.user_id || user.id === theme.author_id)),
			),
		),
	});
}

export async function createCommentHandler({ request, env, params }: Ctx): Promise<Response> {
	const user = await requireUser(request, env);
	const theme = await requirePublishedTheme(env.DB, params.slug);
	const body = (await request.json().catch(() => null)) as { content?: unknown } | null;
	const content = str(body?.content);
	if (!content) throw new HttpError(400, '评论内容不能为空');
	if (content.length > MAX_COMMENT_LENGTH) throw new HttpError(400, `评论内容不能超过 ${MAX_COMMENT_LENGTH} 字符`);
	const comment = await insertComment(env.DB, theme.id, user.id, content);
	return json({ comment: serializeComment(comment, true) }, 201);
}

export async function deleteCommentHandler({ request, env, params }: Ctx): Promise<Response> {
	const user = await requireUser(request, env);
	const theme = await getThemeBySlug(env.DB, params.slug!);
	if (!theme) throw new HttpError(404, '主题不存在');
	const commentId = parseId(params.id);
	const owner = await getCommentOwner(env.DB, theme.id, commentId);
	if (!owner) throw new HttpError(404, '评论不存在');
	if (owner.user_id !== user.id && owner.theme_author_id !== user.id && !isAdmin(env, user)) {
		throw new HttpError(403, '无权删除该评论');
	}
	await deleteComment(env.DB, commentId);
	return json({ ok: true });
}

export async function createReportHandler({ request, env, params }: Ctx): Promise<Response> {
	const user = await requireUser(request, env);
	const theme = await requirePublishedTheme(env.DB, params.slug);
	const body = (await request.json().catch(() => null)) as { reason?: unknown; details?: unknown } | null;
	const reason = str(body?.reason);
	if (!REPORT_REASONS.includes(reason as ReportReason)) throw new HttpError(400, '无效的举报原因');
	const details = str(body?.details);
	if (details.length > MAX_REPORT_DETAILS_LENGTH) {
		throw new HttpError(400, `补充说明不能超过 ${MAX_REPORT_DETAILS_LENGTH} 字符`);
	}
	const existing = await getOpenReport(env.DB, theme.id, user.id);
	if (existing) throw new HttpError(409, '你已举报过该主题，请等待管理员处理');
	const id = await insertReport(env.DB, { themeId: theme.id, reporterId: user.id, reason, details });
	return json({ ok: true, id }, 201);
}

async function requireAdmin(request: Request, env: Env) {
	const user = await requireUser(request, env);
	if (!isAdmin(env, user)) throw new HttpError(403, '需要管理员权限');
	return user;
}

export async function adminListReportsHandler({ request, env, url }: Ctx): Promise<Response> {
	await requireAdmin(request, env);
	const raw = str(url.searchParams.get('status')) || 'open';
	if (raw !== 'all' && !REPORT_STATUSES.includes(raw as ReportStatus)) {
		throw new HttpError(400, 'status 只能是 open、resolved、dismissed 或 all');
	}
	const reports = await listReports(env.DB, raw === 'all' ? null : raw);
	return json({ reports: reports.map(serializeReport) });
}

export async function adminUpdateReportHandler({ request, env, params }: Ctx): Promise<Response> {
	const user = await requireAdmin(request, env);
	const reportId = parseId(params.id);
	const existing = await getReportById(env.DB, reportId);
	if (!existing) throw new HttpError(404, '举报记录不存在');
	const body = (await request.json().catch(() => null)) as { status?: unknown } | null;
	const status = str(body?.status);
	if (!REPORT_STATUSES.includes(status as ReportStatus)) {
		throw new HttpError(400, 'status 只能是 open、resolved 或 dismissed');
	}
	await updateReportStatus(env.DB, reportId, status as ReportStatus, user.id);
	const updated = await getReportById(env.DB, reportId);
	return json({ report: serializeReport(updated!) });
}
