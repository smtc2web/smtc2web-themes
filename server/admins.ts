// ADMIN_GITHUB_LOGINS is a comma-separated list of GitHub logins, e.g. "AkarinLiu,SomeOtherAdmin".
// Matching is case-insensitive; surrounding whitespace and empty entries are ignored.
// An unset or empty variable means nobody is an admin.
//
// This module is intentionally dependency-free so it can be unit-tested directly
// under `node --test` (server modules that import each other without file
// extensions cannot be loaded from test files).

export function parseAdminLogins(raw: string | undefined | null): string[] {
	if (!raw) return [];
	return raw
		.split(',')
		.map((login) => login.trim().toLowerCase())
		.filter(Boolean);
}

export function isAdminLogin(raw: string | undefined | null, login: string): boolean {
	if (!raw) return false;
	const normalized = login.trim().toLowerCase();
	if (!normalized) return false;
	return parseAdminLogins(raw).includes(normalized);
}
