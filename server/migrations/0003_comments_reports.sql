CREATE TABLE theme_comments (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	theme_id INTEGER NOT NULL REFERENCES themes(id) ON DELETE CASCADE,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	content TEXT NOT NULL,
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE theme_reports (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	theme_id INTEGER NOT NULL REFERENCES themes(id) ON DELETE CASCADE,
	reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	reason TEXT NOT NULL,
	details TEXT NOT NULL DEFAULT '',
	status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	resolved_at TEXT,
	resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX idx_comments_theme ON theme_comments(theme_id, created_at);
CREATE INDEX idx_comments_user ON theme_comments(user_id);
CREATE INDEX idx_reports_status ON theme_reports(status, created_at);
CREATE INDEX idx_reports_theme ON theme_reports(theme_id);
CREATE INDEX idx_reports_reporter ON theme_reports(reporter_id);
