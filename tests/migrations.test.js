import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";

test("migration numbers are unique except for the two already released 0004 files", () => {
  const historicalDuplicates = ["0004_booking_calendar.sql", "0004_pricelist_copy.sql"];
  const migrations = readdirSync(new URL("../migrations/", import.meta.url))
    .filter((name) => name.endsWith(".sql") && !historicalDuplicates.includes(name));
  const seen = new Set(["0004"]);
  for (const name of migrations.sort()) {
    const [, number] = /^(\d{4})_.+\.sql$/.exec(name) ?? [];
    assert.ok(number, `Invalid migration filename: ${name}`);
    assert.ok(!seen.has(number), `Duplicate migration number ${number}: renumber ${name} after the latest migration.`);
    seen.add(number);
  }
});
