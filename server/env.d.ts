interface Env {
	GITHUB_CLIENT_SECRET: string;
	SESSION_SECRET: string;
	// Optional overrides for WebAuthn. Defaults: RP ID = request hostname, origin = request origin.
	PASSKEY_RP_ID?: string;
	PASSKEY_ORIGIN?: string;
}
