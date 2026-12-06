import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createApp } from "../api.js";
import { addDays, todayAtStudio } from "../shared/studio-time.js";
import { sqliteAdapter } from "../sqlite-adapter.js";

const migrations = new URL("../migrations/", import.meta.url);

for (const { kind, timingEdit, status } of [
  { kind: "reschedule", timingEdit: "duration=240", status: 409 },
  { kind: "reschedule", timingEdit: "ready_by='11:00'", status: 409 },
  { kind: "reschedule", status: 200 },
  { kind: "cancel", timingEdit: "duration=240, ready_by='11:00'", status: 200 },
]) {
  test(`approve ${kind}${timingEdit ? ` after a concurrent edit to ${timingEdit}` : ""}`, async (t) => {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    for (const name of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort())
      db.exec(readFileSync(new URL(name, migrations), "utf8"));
    const today = todayAtStudio();
    const originalDate = addDays(today, 10);
    const proposedDate = kind === "reschedule" ? addDays(today, 11) : null;
    const proposedTime = kind === "reschedule" ? "10:00" : null;
    db.prepare(`
      INSERT INTO bookings (id, service_name, price, duration, date, time, name, phone, email, notes, status, token, ready_by)
      VALUES ('booking', 'Makeup', 100000, 120, ?, '07:00', 'TEST Client', '', '', '', 'confirmed', 'test-link', '13:00')
    `).run(originalDate);
    db.prepare(`
      INSERT INTO booking_change_requests (id, booking_id, kind, proposed_date, proposed_time, note)
      VALUES ('change', 'booking', ?, ?, ?, '')
    `).run(kind, proposedDate, proposedTime);
    const session = "synthetic-owner-session";
    db.prepare("INSERT INTO sessions (hash, expires) VALUES (?, ?)")
      .run(createHash("sha256").update(session).digest("hex"), Date.now() + 60000);

    const database = sqliteAdapter(db);
    const readBooking = () => db.prepare("SELECT * FROM bookings WHERE id='booking'").get();
    const readChange = () => ({ ...db.prepare("SELECT * FROM booking_change_requests WHERE id='change'").get() });
    let bookingAtWrite;
    const originalChange = readChange();
    const server = createApp({
      database: {
        ...database,
        prepare(sql) {
          if (sql.includes("UPDATE booking_change_requests SET status='approved'")) {
            // Commit the edit after the availability check, just before the approval write.
            if (timingEdit) db.exec(`UPDATE bookings SET ${timingEdit} WHERE id='booking'`);
            bookingAtWrite = readBooking();
          }
          return database.prepare(sql);
        },
      },
    }).listen(0, "127.0.0.1");
    t.after(() => new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve())));
    await once(server, "listening");
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/bookings/booking/change-requests/change`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: `atelier_session=${session}` },
      body: JSON.stringify({ status: "approved" }),
    });
    const body = await response.json();
    assert.ok(bookingAtWrite, "Approval reached the write after checking eligibility and availability");
    assert.equal(response.status, status, JSON.stringify(body));
    if (status === 409) {
      assert.match(body.error, /no longer available/);
      assert.deepEqual(readBooking(), bookingAtWrite);
      assert.deepEqual(readChange(), originalChange);
    } else {
      assert.deepEqual(body, { ok: true });
      assert.deepEqual(readChange(), { ...originalChange, status: "approved" });
      const { date, time, status: bookingStatus } = readBooking();
      assert.deepEqual([date, time, bookingStatus], kind === "reschedule"
        ? [proposedDate, proposedTime, "confirmed"]
        : [originalDate, "07:00", "cancelled"]);
    }
  });
}
