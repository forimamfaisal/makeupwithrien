import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { addDays, todayAtStudio } from "../shared/studio-time.js";

test("Jakarta changes date at 17:00 UTC, not at 16:00 UTC like Makassar", () => {
  const beforeMidnight = new Date("2026-12-31T16:59:59Z");
  const afterMidnight = new Date("2026-12-31T17:00:00Z");
  assert.equal(todayAtStudio("Asia/Makassar", beforeMidnight), "2027-01-01");
  assert.equal(todayAtStudio(undefined, beforeMidnight), "2026-12-31");
  assert.equal(todayAtStudio(undefined, afterMidnight), "2027-01-01");
  assert.equal(addDays(todayAtStudio(undefined, afterMidnight), 90), "2027-04-01");
});

test("the timezone migration changes only the old Makassar setting", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const migration = (name) => readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), "utf8");
  db.exec(migration("0001_studio"));
  db.exec(`
    INSERT INTO bookings (id,service_id,service_name,price,duration,date,time,name,phone,email,notes,token,status,ready_by)
    VALUES ('BK-TEST',1,'Makeup',100,120,'2026-12-31','10:00','Test Client','','','','test-booking','confirmed','13:00');
    INSERT INTO invoices (id,booking_id,client,email,description,amount,date,due,token)
    VALUES ('INV-TEST','BK-TEST','Test Client','','Makeup',100,'2026-12-20','2026-12-24','test-invoice');
  `);
  const settings = () => Object.fromEntries(
    db.prepare("SELECT key,value FROM settings").all().map(({ key, value }) => [key, JSON.parse(value)]),
  );
  const booking = db.prepare("SELECT * FROM bookings");
  const invoice = db.prepare("SELECT * FROM invoices");
  const before = { settings: settings(), booking: booking.get(), invoice: invoice.get() };
  assert.equal(before.settings.timezone, "Asia/Makassar");

  const sql = migration("0003_jakarta_timezone");
  db.exec(sql);
  assert.deepEqual(settings(), { ...before.settings, timezone: "Asia/Jakarta" });
  assert.deepEqual(booking.get(), before.booking);
  assert.deepEqual(invoice.get(), before.invoice);

  db.prepare("UPDATE settings SET value=? WHERE key='timezone'").run(JSON.stringify("Asia/Singapore"));
  db.exec(sql);
  assert.equal(settings().timezone, "Asia/Singapore");
});
