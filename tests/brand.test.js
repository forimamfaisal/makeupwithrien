import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

test("the name migration updates legacy defaults, preserves custom names and is idempotent", () => {
  const migration = readFileSync(new URL("../migrations/0008_byriendiaa_name.sql", import.meta.url), "utf8");
  for (const name of ["Makeup with Rien", "Atelier Beauty", "My custom studio"]) {
    const db = new DatabaseSync(":memory:");
    try {
      db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)");
      const insert = db.prepare("INSERT INTO settings VALUES (?, ?)");
      insert.run("businessName", JSON.stringify(name));
      insert.run("bookingNote", JSON.stringify("Makeup with Rien"));
      db.exec(migration);
      db.exec(migration);
      assert.equal(JSON.parse(db.prepare("SELECT value FROM settings WHERE key='businessName'").get().value),
        name === "My custom studio" ? name : "byriendiaa");
      assert.equal(JSON.parse(db.prepare("SELECT value FROM settings WHERE key='bookingNote'").get().value), "Makeup with Rien");
    } finally { db.close(); }
  }
});
