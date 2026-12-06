import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../api.js";
import { addDays, todayAtStudio } from "../shared/studio-time.js";
import { sqliteAdapter } from "../sqlite-adapter.js";

const migrations = new URL("../migrations/", import.meta.url);

for (const { name, kind, edit, stale } of [
  { name: "rejects a reschedule when duration changes", kind: "reschedule", edit: { duration: 240 }, stale: true },
  { name: "rejects a reschedule when ready-by changes", kind: "reschedule", edit: { ready_by: "14:00" }, stale: true },
  { name: "approves a reschedule when both inputs match", kind: "reschedule" },
  { name: "approves a cancellation despite an availability input change", kind: "cancel", edit: { duration: 240 } },
]) {
  test(name, async (t) => {
    const db = new DatabaseSync(":memory:");
    for (const file of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort())
      db.exec(readFileSync(new URL(file, migrations), "utf8"));
    const session = "synthetic-studio-session";
    db.prepare("INSERT INTO sessions (hash, expires) VALUES (?, ?)")
      .run(createHash("sha256").update(session).digest("hex"), Date.now() + 60000);
    const originalDate = addDays(todayAtStudio(), 1);
    const proposed = { date: addDays(originalDate, 1), time: "13:00" };
    db.prepare(`
      INSERT INTO bookings (id, service_id, service_name, price, duration, date, time, name, phone, email, notes, token, status, ready_by)
      VALUES ('booking', 1, 'Synthetic makeup', 100, 120, ?, '09:00', 'Synthetic Client', '', '', '', 'client-token', 'confirmed', '16:00')
    `).run(originalDate);

    const sqlite = sqliteAdapter(db);
    const readBooking = () => db.prepare("SELECT * FROM bookings WHERE id='booking'").get();
    let bookingAtWrite;
    const server = createApp({
      database: {
        ...sqlite,
        prepare(sql) {
          const statement = sqlite.prepare(sql);
          if (!sql.includes("UPDATE booking_change_requests SET status='approved'")) return statement;
          if (edit) db.prepare("UPDATE bookings SET duration=?, ready_by=? WHERE id='booking'")
            .run(edit.duration ?? 120, edit.ready_by ?? "16:00");
          bookingAtWrite = readBooking();
          return statement;
        },
      },
    }).listen(0, "127.0.0.1");
    t.after(() => {
      server.close();
      db.close();
    });
    await once(server, "listening");

    const base = `http://127.0.0.1:${server.address().port}/api`;
    const submit = await fetch(base + "/booking/client-token/change-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, ...proposed }),
    });
    assert.equal(submit.status, 201);
    const { id } = await submit.json();
    const readChange = () => db.prepare("SELECT * FROM booking_change_requests WHERE id=?").get(id);
    const pending = readChange();
    const approve = await fetch(base + "/bookings/booking/change-requests/" + id, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: "atelier_session=" + session },
      body: JSON.stringify({ status: "approved" }),
    });

    assert.ok(bookingAtWrite);
    if (stale) {
      assert.equal(approve.status, 409);
      assert.match((await approve.json()).error, /no longer available/);
      assert.deepEqual(readBooking(), bookingAtWrite);
      assert.deepEqual(readChange(), pending);
    } else {
      assert.equal(approve.status, 200);
      assert.equal(readChange().status, "approved");
      const { date, time, status } = readBooking();
      assert.deepEqual({ date, time, status }, kind === "cancel"
        ? { date: originalDate, time: "09:00", status: "cancelled" }
        : { ...proposed, status: "confirmed" });
    }
  });
}
