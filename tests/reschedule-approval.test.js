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

for (const { name, kind, duration, readyBy, expected } of [
  { name: "rejects a reschedule when duration changes after the availability check", kind: "reschedule", duration: 180, readyBy: "15:00", expected: 409 },
  { name: "rejects a reschedule when ready-by changes after the availability check", kind: "reschedule", duration: 120, readyBy: "14:00", expected: 409 },
  { name: "approves a reschedule when the checked booking is unchanged", kind: "reschedule", duration: 120, readyBy: "15:00", expected: 200 },
  { name: "approves a cancellation even when duration and ready-by change", kind: "cancel", duration: 180, readyBy: "14:00", expected: 200 },
]) {
  test(name, async (t) => {
    const db = new DatabaseSync(":memory:");
    for (const name of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort())
      db.exec(readFileSync(new URL(name, migrations), "utf8"));
    const originalDate = addDays(todayAtStudio(), 7);
    const proposedDate = addDays(originalDate, 1);
    db.prepare(`
      INSERT INTO bookings (id, service_name, price, duration, date, time, name, phone, email, notes, status, token, ready_by)
      VALUES ('BK-TEST', 'Test Makeup', 100, 120, ?, '08:00', 'Synthetic Client', '', '', '', 'confirmed', 'test-booking', '15:00')
    `).run(originalDate);
    db.prepare("INSERT INTO booking_change_requests (id, booking_id, kind, proposed_date, proposed_time, note) VALUES (?, ?, ?, ?, ?, '')")
      .run("test-change", "BK-TEST", kind, kind === "reschedule" ? proposedDate : null, kind === "reschedule" ? "09:00" : null);
    const session = "synthetic-owner-session";
    db.prepare("INSERT INTO sessions (hash, expires) VALUES (?, ?)")
      .run(createHash("sha256").update(session).digest("hex"), Date.now() + 60000);
    const sqlite = sqliteAdapter(db);
    const server = createApp({
      database: {
        ...sqlite,
        prepare(sql) {
          const statement = sqlite.prepare(sql);
          if (!sql.trimStart().startsWith("UPDATE booking_change_requests SET status='approved'")) return statement;
          return {
            bind(...params) {
              const bound = statement.bind(...params);
              return {
                run() {
                  db.prepare("UPDATE bookings SET duration=?, ready_by=? WHERE id='BK-TEST'").run(duration, readyBy);
                  return bound.run();
                },
              };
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

    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/bookings/BK-TEST/change-requests/test-change`, {
      method: "PATCH",
      headers: { Cookie: "atelier_session=" + session, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "approved" }),
    });
    const body = await response.json();
    const moved = expected === 200 && kind === "reschedule";
    const cancelled = expected === 200 && kind === "cancel";
    const booking = db.prepare("SELECT date, time, status, duration, ready_by FROM bookings WHERE id='BK-TEST'").get();
    const change = db.prepare("SELECT status FROM booking_change_requests WHERE id='test-change'").get();
    assert.equal(response.status, expected, JSON.stringify(body));
    if (expected === 409) assert.match(body.error, /The booking or its availability changed/);
    assert.deepEqual({ ...booking }, {
      date: moved ? proposedDate : originalDate,
      time: moved ? "09:00" : "08:00",
      status: cancelled ? "cancelled" : "confirmed",
      duration,
      ready_by: readyBy,
    });
    assert.equal(change.status, expected === 200 ? "approved" : "pending");
  });
}
