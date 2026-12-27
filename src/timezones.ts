const FALLBACK_TIME_ZONES = [
	'Pacific/Midway',
	'Pacific/Honolulu',
	'America/Anchorage',
	'America/Los_Angeles',
	'America/Denver',
	'America/Phoenix',
	'America/Chicago',
	'America/Mexico_City',
	'America/New_York',
	'America/Toronto',
	'America/Halifax',
	'America/St_Johns',
	'America/Winnipeg',
	'America/Edmonton',
	'America/Vancouver',
	'America/Panama',
	'America/Bogota',
	'America/Lima',
	'America/Caracas',
	'America/Santiago',
	'America/La_Paz',
	'America/Asuncion',
	'America/Montevideo',
	'America/Argentina/Buenos_Aires',
	'America/Sao_Paulo',
	'America/Manaus',
	'America/Recife',
	'America/Fortaleza',
	'Atlantic/Azores',
	'Atlantic/Canary',
	'Europe/London',
	'Europe/Dublin',
	'Europe/Lisbon',
	'Europe/Paris',
	'Europe/Berlin',
	'Europe/Madrid',
	'Europe/Rome',
	'Europe/Amsterdam',
	'Europe/Brussels',
	'Europe/Vienna',
	'Europe/Prague',
	'Europe/Warsaw',
	'Europe/Stockholm',
	'Europe/Oslo',
	'Europe/Copenhagen',
	'Europe/Helsinki',
	'Europe/Athens',
	'Europe/Bucharest',
	'Europe/Kyiv',
	'Europe/Istanbul',
	'Europe/Moscow',
	'Europe/Kaliningrad',
	'Europe/Samara',
	'Asia/Yekaterinburg',
	'Asia/Omsk',
	'Asia/Novosibirsk',
	'Asia/Krasnoyarsk',
	'Asia/Irkutsk',
	'Asia/Yakutsk',
	'Asia/Vladivostok',
	'Asia/Magadan',
	'Asia/Kamchatka',
	'Asia/Almaty',
	'Asia/Tashkent',
	'Asia/Tehran',
	'Asia/Dubai',
	'Asia/Riyadh',
	'Asia/Jerusalem',
	'Africa/Casablanca',
	'Africa/Lagos',
	'Africa/Cairo',
	'Africa/Johannesburg',
	'Africa/Nairobi',
	'Asia/Karachi',
	'Asia/Kolkata',
	'Asia/Kathmandu',
	'Asia/Dhaka',
	'Asia/Bangkok',
	'Asia/Jakarta',
	'Asia/Singapore',
	'Asia/Kuala_Lumpur',
	'Asia/Manila',
	'Asia/Hong_Kong',
	'Asia/Taipei',
	'Asia/Shanghai',
	'Asia/Ulaanbaatar',
	'Asia/Pyongyang',
	'Asia/Seoul',
	'Asia/Tokyo',
	'Australia/Perth',
	'Australia/Adelaide',
	'Australia/Brisbane',
	'Australia/Sydney',
	'Pacific/Port_Moresby',
	'Pacific/Guam',
	'Pacific/Auckland',
	'Pacific/Fiji',
	'Pacific/Tongatapu',
];

let cached: string[] | null = null;

export function getTimeZones(): string[] {
	if (cached) return cached;
	let zones: string[] = [];
	try {
		const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
		if (typeof supported === 'function') zones = supported('timeZone');
	} catch {
		zones = [];
	}
	if (!zones.length) zones = FALLBACK_TIME_ZONES;
	const rest = [...new Set(zones)].filter((zone) => zone !== 'UTC').sort((a, b) => a.localeCompare(b));
	cached = ['UTC', ...rest];
	return cached;
}

export function browserTimeZone(): string | undefined {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
	} catch {
		return undefined;
	}
}

export function timeZoneOffsetLabel(timeZone: string, date = new Date()): string {
	try {
		const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(date);
		const name = parts.find((part) => part.type === 'timeZoneName')?.value;
		if (name) return name.replace('GMT', 'UTC');
	} catch {
		// fall through to empty label
	}
	return '';
}

export function timeZoneOptions(): Array<{ value: string; label: string }> {
	const now = new Date();
	return getTimeZones().map((zone) => {
		const offset = timeZoneOffsetLabel(zone, now);
		return { value: zone, label: offset ? `${zone} (${offset})` : zone };
	});
}
