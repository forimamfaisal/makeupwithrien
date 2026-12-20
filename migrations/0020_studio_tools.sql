CREATE TABLE IF NOT EXISTS studio_documents (
  name TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 0,
  content TEXT NOT NULL CHECK(json_valid(content))
);

CREATE TABLE IF NOT EXISTS studio_photos (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK(purpose IN ('reference','portfolio')),
  image BLOB,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
