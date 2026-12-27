CREATE TABLE passkeys (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	credential_id TEXT NOT NULL UNIQUE,
	public_key TEXT NOT NULL,
	sign_count INTEGER NOT NULL DEFAULT 0,
	transports TEXT NOT NULL DEFAULT '[]',
	aaguid TEXT,
	name TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	last_used_at TEXT
);

CREATE INDEX idx_passkeys_user ON passkeys(user_id);
