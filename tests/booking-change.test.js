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

for (const [field, value] of [["duration", 150], ["ready_by", "13:30"]]) {
  test(`reschedule approval rejects a concurrent change to ${field}`, async (t) => {
    const db = new DatabaseSync(":memory:");
    for (const name of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort())
      db.exec(readFileSync(new URL(name, migrations), "utf8"));
    const session = "synthetic-studio-session";
    db.prepare("INSERT INTO sessions (hash, expires) VALUES (?,?)")
      .run(createHash("sha256").update(session).digest("hex"), Date.now() + 60000);
    const id = "BK-SYNTHETIC";
    const token = "a".repeat(48);
    const today = todayAtStudio();
    const originalDate = addDays(today, 1);
    const proposedDate = addDays(today, 2);
    db.prepare(`INSERT INTO bookings (id, service_name, price, duration, date, time, name, phone, email, notes, status, token, ready_by)
      VALUES (?, 'Test Makeup', 100000, 120, ?, '09:00', 'Test Client', '', '', '', 'confirmed', ?, '14:00')`)
      .run(id, originalDate, token);
    const readBooking = db.prepare("SELECT * FROM bookings WHERE id=?");
    const readChange = db.prepare("SELECT * FROM booking_change_requests WHERE id=?");
    const sqlite = sqliteAdapter(db);
    let concurrentEdit;
    const server = createApp({
      database: {
        ...sqlite,
        prepare(sql) {
          const statement = sqlite.prepare(sql);
          if (!sql.startsWith("SELECT time, duration FROM bookings")) return statement;
          return {
            ...statement,
            bind(...params) {
              const bound = statement.bind(...params);
              return {
                ...bound,
                all() {
                  const slots = bound.all();
                  concurrentEdit?.();
                  return slots;
                },
              };
            },
          };
        },
      },
    }).listen(0, "127.0.0.1");
    t.after(async () => {
      await new Promise((resolve) => server.close(resolve));
      db.close();
    });
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const submit = (body) => fetch(`${base}/booking/${token}/change-requests`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const approve = (requestId) => fetch(`${base}/bookings/${id}/change-requests/${requestId}`, {
      method: "PATCH", headers: { "Content-Type": "application/json", Cookie: "atelier_session=" + session },
      body: JSON.stringify({ status: "approved" }),
    });

    const submitted = await submit({ kind: "reschedule", date: proposedDate, time: "11:00" });
    assert.equal(submitted.status, 201);
    const { id: requestId } = await submitted.json();
    const pending = readChange.get(requestId);
    let editedBooking;
    concurrentEdit = () => {
      concurrentEdit = undefined;
      db.prepare(`UPDATE bookings SET ${field}=? WHERE id=?`).run(value, id);
      editedBooking = readBooking.get(id);
    };
    const rejected = await approve(requestId);
    assert.ok(editedBooking, "the edit ran during approval's availability check");
    assert.equal(rejected.status, 409);
    assert.deepEqual(readBooking.get(id), editedBooking);
    assert.deepEqual(readChange.get(requestId), pending);

    assert.equal((await approve(requestId)).status, 200);
    const moved = readBooking.get(id);
    assert.deepEqual([moved.date, moved.time, moved.status], [proposedDate, "11:00", "confirmed"]);
    assert.equal(readChange.get(requestId).status, "approved");

    const cancellation = await submit({ kind: "cancel" });
    assert.equal(cancellation.status, 201);
    const { id: cancelId } = await cancellation.json();
    assert.equal((await approve(cancelId)).status, 200);
    assert.equal(readBooking.get(id).status, "cancelled");
    assert.equal(readChange.get(cancelId).status, "approved");
  });
}
