import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createApp } from "../backend/api.js";
import { addDays, todayAtStudio } from "../shared/studio-time.js";
import { sqliteAdapter } from "../backend/sqlite-adapter.js";

test("a reschedule approval does not move a booking after a concurrent duration or ready-by edit", async (t) => {
  const db = new DatabaseSync(":memory:");
  for (const name of ["0001_studio", "0005_booking_change_requests", "0013_booking_transport", "0016_collaboration_invoices", "0021_invoice_payments", "0022_studio_ledger"]) {
    db.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), "utf8"));
  }
  const session = "synthetic-studio-session";
  db.prepare("INSERT INTO sessions (hash, expires) VALUES (?,?)")
    .run(createHash("sha256").update(session).digest("hex"), Date.now() + 60000);
  const today = todayAtStudio("Asia/Makassar");
  const insert = db.prepare(`
    INSERT INTO bookings (id, service_name, date, time, duration, ready_by, price, name, phone, email, notes, token, status)
    VALUES (?, 'Makeup', ?, ?, 120, '14:00', 200000, 'Client', '+620000000000', '', '', ?, 'confirmed')
  `);
  insert.run("other-booking", addDays(today, 5), "12:30", "other-token");
  const sqlite = sqliteAdapter(db);
  let editAtApproval;
  const server = createApp({
    database: {
      ...sqlite,
      prepare(sql) {
        const query = sqlite.prepare(sql);
        if (!sql.includes("SET status='approved'")) return query;
        return {
          ...query,
          bind(...params) {
            const bound = query.bind(...params);
            return { ...bound, run() { editAtApproval(); return bound.run(); } };
          },
        };
      },
    },
  }).listen(0, "127.0.0.1");
  t.after(() => { server.close(); db.close(); });
  await once(server, "listening");
  for (const [field, value] of [["duration", 180], ["ready_by", "11:30"]]) {
    await t.test(field, async () => {
      const id = `booking-${field}`;
      const change = `change-${field}`;
      const date = addDays(today, field === "duration" ? 5 : 6);
      insert.run(id, date, "08:00", `token-${field}`);
      db.prepare(`INSERT INTO booking_change_requests (id, booking_id, kind, proposed_date, proposed_time, note)
        VALUES (?, ?, 'reschedule', ?, '10:00', '')`).run(change, id, date);
      editAtApproval = () => db.prepare(`UPDATE bookings SET ${field}=? WHERE id=?`).run(value, id);
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/bookings/${id}/change-requests/${change}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: `atelier_session=${session}` },
        body: JSON.stringify({ status: "approved" }),
      });
      assert.equal(response.status, 409);
      assert.match((await response.json()).error, /time is no longer available/);
      const booking = db.prepare("SELECT * FROM bookings WHERE id=?").get(id);
      assert.equal(booking[field], value);
      assert.equal(booking.time, "08:00");
      assert.equal(db.prepare("SELECT status FROM booking_change_requests WHERE id=?").get(change).status, "pending");
    });
  }
});
