ALTER TABLE users ADD COLUMN ban_type TEXT CHECK (ban_type IN ('temporary', 'permanent'));
ALTER TABLE users ADD COLUMN ban_reason TEXT;
ALTER TABLE users ADD COLUMN ban_expires_at TEXT;
ALTER TABLE users ADD COLUMN banned_at TEXT;
ALTER TABLE users ADD COLUMN banned_by INTEGER REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX idx_users_ban_type ON users(ban_type);
