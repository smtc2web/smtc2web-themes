export interface ThemeAuthor {
	login: string;
	avatar_url: string | null;
}

export interface PublicAdmin {
	login: string;
	name: string | null;
	avatar_url: string | null;
}

export interface ThemeSummary {
	slug: string;
	name: string;
	description: string;
	tags: string[];
	author: ThemeAuthor;
	version: string;
	version_count: number;
	downloads: number;
	repo_url: string | null;
	source_repo: string | null;
	published_via: 'web' | 'actions';
	status?: 'published' | 'hidden' | 'deleted';
	screenshot_url: string;
	download_url: string;
	page_url: string;
	created_at: string;
	updated_at: string;
}

export interface ThemeVersion {
	version: string;
	size: number;
	downloads: number;
	has_screenshot: boolean;
	created_at: string;
	download_url: string;
}

export interface ThemeList {
	themes: ThemeSummary[];
	total: number;
	page: number;
	page_size: number;
	total_pages: number;
}

export interface ThemeDetail {
	theme: ThemeSummary;
	versions: ThemeVersion[];
}

export interface ThemeComment {
	id: number;
	content: string;
	author: ThemeAuthor;
	created_at: string;
	can_delete: boolean;
}

export type ReportReason = 'spam' | 'malware' | 'inappropriate' | 'copyright' | 'other';
export type ReportStatus = 'open' | 'resolved' | 'dismissed';

export interface ReportInfo {
	id: number;
	theme: {
		slug: string;
		name: string;
		status: 'published' | 'hidden' | 'deleted';
	};
	reporter: ThemeAuthor;
	reason: ReportReason;
	details: string;
	status: ReportStatus;
	created_at: string;
	resolved_at: string | null;
	resolved_by: string | null;
}

export type BanType = 'temporary' | 'permanent';

export interface BanInfo {
	type: BanType;
	expires_at: string | null;
	reason: string;
}

export interface Me {
	login: string;
	name: string | null;
	avatar_url: string | null;
	timezone: string | null;
	is_admin: boolean;
	passkey_enabled: boolean;
	is_banned: boolean;
	ban: BanInfo | null;
}

export interface AdminUser {
	id: number;
	login: string;
	name: string | null;
	avatar_url: string | null;
	timezone: string | null;
	created_at: string;
	theme_count: number;
	is_admin: boolean;
	is_banned: boolean;
	ban: BanInfo | null;
}

export interface UserSettings {
	timezone: string | null;
}

export interface SystemSettings {
	default_timezone: string | null;
}

export interface PasskeyInfo {
	id: number;
	name: string | null;
	created_at: string;
	last_used_at: string | null;
	transports: string[];
}

export interface PublicKeyCredentialDescriptorJSON {
	type: 'public-key';
	id: string;
	transports?: string[];
}

export interface PasskeyRegistrationOptionsJSON {
	challenge: string;
	rp: { name: string; id: string };
	user: { id: string; name: string; displayName: string };
	pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
	timeout?: number;
	attestation?: AttestationConveyancePreference;
	excludeCredentials?: PublicKeyCredentialDescriptorJSON[];
	authenticatorSelection?: AuthenticatorSelectionCriteria;
}

export interface PasskeyAssertionOptionsJSON {
	challenge: string;
	rpId: string;
	timeout?: number;
	userVerification?: UserVerificationRequirement;
	allowCredentials?: PublicKeyCredentialDescriptorJSON[];
}

export interface PasskeyCredentialJSON {
	id: string;
	rawId: string;
	type: string;
	response: Record<string, unknown>;
	transports?: string[];
	clientExtensionResults?: AuthenticationExtensionsClientOutputs;
}

export interface PublishResult {
	ok: true;
	slug: string;
	name: string;
	version: string;
	page_url: string;
	download_url: string;
}

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string,
	) {
		super(message);
	}
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(path, init);
	const data = (await response.json().catch(() => null)) as { error?: string } | null;
	if (!response.ok) throw new ApiError(response.status, data?.error ?? `Request failed (${response.status})`);
	return data as T;
}

export const api = {
	listThemes(params: { q?: string; tag?: string; sort?: string; page?: number }): Promise<ThemeList> {
		const query = new URLSearchParams();
		if (params.q) query.set('q', params.q);
		if (params.tag) query.set('tag', params.tag);
		if (params.sort && params.sort !== 'newest') query.set('sort', params.sort);
		if (params.page && params.page > 1) query.set('page', String(params.page));
		const suffix = query.size ? `?${query}` : '';
		return request<ThemeList>(`/api/themes${suffix}`);
	},
	getTheme(slug: string): Promise<ThemeDetail> {
		return request<ThemeDetail>(`/api/themes/${encodeURIComponent(slug)}`);
	},
	listTags(): Promise<{ tags: Array<{ tag: string; count: number }> }> {
		return request('/api/tags');
	},
	listAdmins(): Promise<{ admins: PublicAdmin[] }> {
		return request('/api/admins');
	},
	async me(): Promise<Me | null> {
		try {
			const data = await request<{ user: Me }>('/api/me');
			return data.user;
		} catch (error) {
			if (error instanceof ApiError && error.status === 401) return null;
			throw error;
		}
	},
	myThemes(): Promise<{ themes: ThemeSummary[] }> {
		return request('/api/me/themes');
	},
	getSettings(): Promise<{ settings: SystemSettings }> {
		return request('/api/settings');
	},
	updateMySettings(payload: UserSettings): Promise<{ settings: UserSettings }> {
		return request('/api/me/settings', {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(payload),
		});
	},
	getAdminSettings(): Promise<{ settings: SystemSettings }> {
		return request('/api/admin/settings');
	},
	updateAdminSettings(payload: SystemSettings): Promise<{ settings: SystemSettings }> {
		return request('/api/admin/settings', {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(payload),
		});
	},
	publishTheme(file: File, slug?: string): Promise<PublishResult> {
		const form = new FormData();
		form.append('file', file);
		if (slug) form.append('slug', slug);
		return request<PublishResult>('/api/themes', { method: 'POST', body: form });
	},
	setStatus(slug: string, status: 'published' | 'hidden' | 'deleted'): Promise<{ theme: ThemeSummary }> {
		return request(`/api/themes/${encodeURIComponent(slug)}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ status }),
		});
	},
	deleteTheme(slug: string): Promise<{ ok: true }> {
		return request(`/api/themes/${encodeURIComponent(slug)}`, { method: 'DELETE' });
	},
	listComments(slug: string): Promise<{ comments: ThemeComment[] }> {
		return request(`/api/themes/${encodeURIComponent(slug)}/comments`);
	},
	addComment(slug: string, content: string): Promise<{ comment: ThemeComment }> {
		return request(`/api/themes/${encodeURIComponent(slug)}/comments`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ content }),
		});
	},
	deleteComment(slug: string, id: number): Promise<{ ok: true }> {
		return request(`/api/themes/${encodeURIComponent(slug)}/comments/${id}`, { method: 'DELETE' });
	},
	reportTheme(slug: string, reason: ReportReason, details: string): Promise<{ ok: true; id: number }> {
		return request(`/api/themes/${encodeURIComponent(slug)}/reports`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ reason, details }),
		});
	},
	listReports(status: ReportStatus | 'all' = 'open'): Promise<{ reports: ReportInfo[] }> {
		return request(`/api/admin/reports?status=${status}`);
	},
	setReportStatus(id: number, status: ReportStatus): Promise<{ report: ReportInfo }> {
		return request(`/api/admin/reports/${id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ status }),
		});
	},
	listAdminUsers(q = ''): Promise<{ users: AdminUser[] }> {
		const suffix = q ? `?q=${encodeURIComponent(q)}` : '';
		return request(`/api/admin/users${suffix}`);
	},
	banUser(id: number, payload: { type: BanType; hours?: number; reason?: string }): Promise<{ user: AdminUser }> {
		return request(`/api/admin/users/${id}/ban`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(payload),
		});
	},
	unbanUser(id: number): Promise<{ user: AdminUser }> {
		return request(`/api/admin/users/${id}/ban`, { method: 'DELETE' });
	},
	logout(): Promise<{ ok: true }> {
		return request('/api/auth/logout', { method: 'POST' });
	},
	passkeyLoginOptions(): Promise<PasskeyAssertionOptionsJSON> {
		return request('/api/auth/passkey/options', { method: 'POST' });
	},
	passkeyLoginVerify(credential: PasskeyCredentialJSON, next: string): Promise<{ ok: true; next: string }> {
		return request('/api/auth/passkey/verify', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ credential, next }),
		});
	},
	listPasskeys(): Promise<{ passkeys: PasskeyInfo[] }> {
		return request('/api/me/passkeys');
	},
	passkeyRegisterOptions(): Promise<PasskeyRegistrationOptionsJSON> {
		return request('/api/me/passkeys/options', { method: 'POST' });
	},
	passkeyRegisterVerify(payload: { credential: PasskeyCredentialJSON; name?: string }): Promise<{ passkey: PasskeyInfo | null }> {
		return request('/api/me/passkeys', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(payload),
		});
	},
	deletePasskey(id: number): Promise<{ ok: true }> {
		return request(`/api/me/passkeys/${id}`, { method: 'DELETE' });
	},
};
