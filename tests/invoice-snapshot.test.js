import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../backend/api.js";
import { sqliteAdapter } from "../backend/sqlite-adapter.js";

test("a correction during public invoice loading keeps the balance and history consistent", async (t) => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/0001_studio.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0013_booking_transport.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0014_invoice_transport.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0016_collaboration_invoices.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0017_invoice_cancellation.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0018_invoice_deletion.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0021_invoice_payments.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0022_studio_ledger.sql", import.meta.url), "utf8"));
  db.exec(`
    INSERT INTO invoices (id,client,email,description,amount,paid,date,due,token)
    VALUES ('INV-TEST','Synthetic Client','','Test service',200,100,'2026-01-01','2026-01-02','test-invoice');
    INSERT INTO payments (id,invoice_id,amount,date)
    VALUES ('PAY-TEST','INV-TEST',100,'2026-01-01');
  `);
  const sqlite = sqliteAdapter(db);
  let corrected = false;
  const server = createApp({
    database: {
      ...sqlite,
      prepare(sql) {
        const statement = sqlite.prepare(sql);
        if (!sql.startsWith("SELECT * FROM settings")) return statement;
        return {
          ...statement,
          all() {
            if (!corrected) {
              sqlite.batch([
                sqlite.prepare("UPDATE invoices SET paid=0 WHERE id='INV-TEST'"),
                sqlite.prepare("UPDATE payments SET voided_at=CURRENT_TIMESTAMP WHERE id='PAY-TEST'"),
              ]);
              corrected = true;
            }
            return statement.all();
          },
        };
      },
    },
  }).listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
    db.close();
  });
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/api/invoice/test-invoice`;
  const first = await fetch(url);
  assert.equal(first.status, 200);
  assert.equal(corrected, true);
  const original = await first.json();
  assert.equal(original.invoice.paid, 100);
  assert.deepEqual(original.payments, [{ amount: 100, date: "2026-01-01" }]);

  const second = await fetch(url);
  assert.equal(second.status, 200);
  const updated = await second.json();
  assert.equal(updated.invoice.paid, 0);
  assert.deepEqual(updated.payments, []);
});
