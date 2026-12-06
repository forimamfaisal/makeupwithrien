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

for (const scenario of [
  { name: "rejects a stale duration", kind: "reschedule", edit: { duration: 150 }, expected: 409 },
  { name: "rejects a stale ready-by time", kind: "reschedule", edit: { ready_by: "12:30" }, expected: 409 },
  { name: "moves the booking when still available", kind: "reschedule", expected: 200 },
  { name: "cancels the booking even after a ready-by edit", kind: "cancel", edit: { ready_by: "12:30" }, expected: 200 },
]) {
  test(`change request approval ${scenario.name}`, async (t) => {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    for (const name of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort())
      db.exec(readFileSync(new URL(name, migrations), "utf8"));

    const originalDate = addDays(todayAtStudio(), 7);
    const targetDate = addDays(originalDate, 1);
    db.prepare(`INSERT INTO bookings
      (id, service_name, price, duration, date, time, name, phone, email, notes, status, token, ready_by)
      VALUES ('booking', 'Test makeup', 100000, 120, ?, '09:00', 'Test client', '', '', '', 'confirmed', 'link', '13:00')
    `).run(originalDate);
    db.prepare(`INSERT INTO booking_change_requests (id, booking_id, kind, proposed_date, proposed_time, note)
      VALUES ('change', 'booking', ?, ?, ?, '')
    `).run(scenario.kind, ...(scenario.kind === "reschedule" ? [targetDate, "11:00"] : [null, null]));
    db.prepare("INSERT INTO sessions (hash, expires) VALUES (?, ?)")
      .run(createHash("sha256").update("synthetic-owner").digest("hex"), Date.now() + 60000);

    const booking = () => db.prepare("SELECT * FROM bookings WHERE id='booking'").get();
    const pending = db.prepare("SELECT * FROM booking_change_requests WHERE id='change'");
    const originalChange = pending.get();
    let beforeApproval = booking();
    const adapter = sqliteAdapter(db);
    const database = {
      ...adapter,
      prepare(sql) {
        const statement = adapter.prepare(sql);
        if (!scenario.edit || !sql.includes("UPDATE booking_change_requests SET status='approved'")) return statement;
        return {
          ...statement,
          bind(...params) {
            const bound = statement.bind(...params);
            return {
              ...bound,
              run() {
                // Interleave the edit after availability was checked but before the approval write.
                const [[column, value]] = Object.entries(scenario.edit);
                db.prepare(`UPDATE bookings SET ${column}=? WHERE id='booking'`).run(value);
                beforeApproval = booking();
                return bound.run();
              },
            };
          },
        };
      },
    };
    const server = createApp({ database }).listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve())));
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/bookings/booking/change-requests/change`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: "atelier_session=synthetic-owner" },
      body: JSON.stringify({ status: "approved" }),
    });
    const body = await response.json();
    for (const [column, value] of Object.entries(scenario.edit ?? {}))
      assert.equal(beforeApproval[column], value);
    assert.equal(response.status, scenario.expected, JSON.stringify(body));
    if (scenario.expected === 409) {
      assert.deepEqual(booking(), beforeApproval);
      assert.deepEqual(pending.get(), originalChange);
    } else {
      assert.equal(pending.get().status, "approved");
      const { date, time, status } = booking();
      assert.deepEqual([date, time, status], scenario.kind === "reschedule"
        ? [targetDate, "11:00", "confirmed"]
        : [originalDate, "09:00", "cancelled"]);
    }
  });
}
