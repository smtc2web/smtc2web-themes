export const MAX_TIMEZONE_LENGTH = 64;

export function isValidTimeZone(value: string): boolean {
	if (!value || value.length > MAX_TIMEZONE_LENGTH) return false;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: value }).format(0);
		return true;
	} catch {
		return false;
	}
}

export function sanitizeTimeZone(value: string | null | undefined): string | null {
	if (!value) return null;
	const timezone = value.trim();
	return isValidTimeZone(timezone) ? timezone : null;
}
