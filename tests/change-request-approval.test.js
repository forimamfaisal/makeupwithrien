import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../api.js";
import { addDays, todayAtStudio } from "../shared/studio-time.js";
import { sqliteAdapter } from "../sqlite-adapter.js";

for (const [field, value] of [["duration", 180], ["ready_by", "12:30"]]) {
  test(`reschedule approval rejects a concurrent change to ${field}`, async (t) => {
    const db = new DatabaseSync(":memory:");
    for (const migration of ["0001_studio", "0005_booking_change_requests"])
      db.exec(readFileSync(new URL(`../migrations/${migration}.sql`, import.meta.url), "utf8"));
    const session = "synthetic-studio-session";
    db.prepare("INSERT INTO sessions (hash, expires) VALUES (?,?)")
      .run(createHash("sha256").update(session).digest("hex"), Date.now() + 60000);
    const today = todayAtStudio("Asia/Makassar");
    db.prepare(`
      INSERT INTO bookings (id, service_name, price, duration, date, time, name, phone, email, notes, status, token, ready_by)
      VALUES ('booking', 'Test service', 100000, 120, ?, '09:00', 'Synthetic Client', '', '', '', 'confirmed', 'token', '13:00')
    `).run(addDays(today, 1));
    db.prepare(`
      INSERT INTO booking_change_requests (id, booking_id, kind, proposed_date, proposed_time, note)
      VALUES ('request', 'booking', 'reschedule', ?, '11:00', 'Synthetic reschedule')
    `).run(addDays(today, 2));
    const readBooking = db.prepare("SELECT * FROM bookings WHERE id='booking'");
    const readChange = db.prepare("SELECT * FROM booking_change_requests WHERE id='request'");
    const original = readBooking.get();
    const pending = readChange.get();
    const sqlite = sqliteAdapter(db);
    let edited = false;
    const server = createApp({
      database: {
        ...sqlite,
        prepare(sql) {
          if (sql.trimStart().startsWith("UPDATE booking_change_requests SET status='approved'")) {
            db.prepare(`UPDATE bookings SET ${field}=? WHERE id='booking'`).run(value);
            edited = true;
          }
          return sqlite.prepare(sql);
        },
      },
    }).listen(0, "127.0.0.1");
    t.after(() => {
      server.close();
      db.close();
    });
    await once(server, "listening");
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/bookings/booking/change-requests/request`, {
      method: "PATCH",
      headers: { Cookie: "atelier_session=" + session, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "approved" }),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(edited, true, "the booking changed after the availability check");
    assert.equal(response.status, 409, await response.text());
    assert.deepEqual(readBooking.get(), Object.assign(original, { [field]: value }));
    assert.deepEqual(readChange.get(), pending);
  });
}
