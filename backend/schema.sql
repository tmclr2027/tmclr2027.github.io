CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS messages_status_created ON messages(status, created_at DESC);
CREATE INDEX IF NOT EXISTS messages_ip_created ON messages(ip_hash, created_at DESC);
