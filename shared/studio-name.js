export function migrateStudioName(db) {
  db.exec("CREATE TABLE IF NOT EXISTS studio_migrations (id TEXT PRIMARY KEY)");
  db.exec("BEGIN IMMEDIATE");
  try {
    const migration = "byriendiaa-name";
    if (!db.prepare("SELECT 1 FROM studio_migrations WHERE id=?").get(migration)) {
      db.prepare("UPDATE settings SET value=? WHERE key='businessName' AND value IN (?, ?)")
        .run(JSON.stringify("byriendiaa"), JSON.stringify("Makeup with Rien"), JSON.stringify("Atelier Beauty"));
      db.prepare("INSERT INTO studio_migrations (id) VALUES (?)").run(migration);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
