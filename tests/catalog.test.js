import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { rienCatalog } from "../shared/catalog.js";

test("catalog matches the guide's base rates, retouch windows and stylist inclusions", () => {
  const expected = [
    ["The Bride", [1600000, 2200000]],
    ["Engagement / Mom of Bride / Sister of Bride", [700000, 1050000, 1000000, 1650000]],
    ["The Graduate", [600000, 900000, 900000, 1500000]],
    ["The Companion", [500000, 800000, 750000, 1300000]],
    ["The Guest", [500000, 800000, 750000, 1300000]],
    ["The Moments", [600000, 900000, 900000, 1500000]],
  ];
  assert.equal(rienCatalog.length, 22);
  for (const [category, prices] of expected) {
    const variants = rienCatalog.filter((service) => service.category === category);
    assert.deepEqual(variants.map((service) => service.price), prices);
    for (const [index, { name, description, duration }] of variants.entries()) {
      const retouch = index % 2 === 1;
      assert.equal(name.includes("Retouch (max 3 hours)"), retouch);
      assert.equal(description.includes("after the initial makeup application is complete"), retouch);
      assert.equal(description.includes("is included and provided by a professional stylist"), index >= 2);
      assert.match(description, /Makeup takes about two hours per person/);
      assert.match(description, /Rien quotes transport separately based on location/);
      assert.ok(description.includes(category === "The Bride" ? "Rp 150.000 per hour" : "Rp 100.000 per hour"));
      assert.equal(duration, retouch ? 300 : 120);
    }
  }
  assert.match(rienCatalog[0].description, /Hairdo and hijabdo are available separately/);
  assert.match(rienCatalog.at(-1).description, /mother or sister of the bride-to-be/);
});

test("D1 pricelist migration only refreshes untouched seeded copy", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const sql = (file) => readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8");
  db.exec(sql("0001_studio.sql"));
  db.exec("UPDATE services SET description = 'Custom copy' WHERE id = 1; UPDATE services SET active = 0 WHERE id = 2");
  const rows = () => db.prepare("SELECT id, active, name, category, description, price, duration FROM services ORDER BY id")
    .all().map((row) => ({ ...row }));
  const before = rows();
  const migration = sql("0004_pricelist_copy.sql");
  db.exec(migration);
  const after = rows();
  assert.deepEqual(after, before.map((row, index) => index < 2 ? row : { ...row, ...rienCatalog[index] }));
  db.exec(migration);
  assert.deepEqual(rows(), after);
});
