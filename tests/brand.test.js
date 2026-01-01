import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { migrateStudioName } from "../shared/studio-name.js";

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

test("Node applies the name migration once and respects an owner restoring a legacy name", () => {
  for (const name of ["Makeup with Rien", "Atelier Beauty", "byriendiaa", "My custom studio"]) {
    const db = new DatabaseSync(":memory:");
    try {
      db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)");
      const save = db.prepare("INSERT OR REPLACE INTO settings VALUES ('businessName', ?)");
      const read = () => JSON.parse(db.prepare("SELECT value FROM settings WHERE key='businessName'").get().value);
      save.run(JSON.stringify(name));
      migrateStudioName(db);
      assert.equal(read(), name === "My custom studio" ? name : "byriendiaa");
      for (const restored of ["Makeup with Rien", "Atelier Beauty"]) {
        save.run(JSON.stringify(restored));
        migrateStudioName(db);
        assert.equal(read(), restored);
      }
    } finally { db.close(); }
  }
});
