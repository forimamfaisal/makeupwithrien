import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createApp } from "../api.js";
import { addDays, todayAtStudio } from "../shared/studio-time.js";
import { sqliteAdapter } from "../sqlite-adapter.js";

test("reschedule approval uses the booking schedule checked for availability", async (t) => {
  const db = new DatabaseSync(":memory:");
  const migrations = new URL("../migrations/", import.meta.url);
  for (const name of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort())
    db.exec(readFileSync(new URL(name, migrations), "utf8"));

  let beforeApproval;
  const database = sqliteAdapter(db);
  const prepare = database.prepare;
  database.prepare = (sql) => {
    const statement = prepare(sql);
    if (!sql.trimStart().startsWith("UPDATE booking_change_requests SET status='approved'"))
      return statement;
    return {
      bind(...params) {
        const bound = statement.bind(...params);
        return {
          run() {
            beforeApproval?.();
            return bound.run();
          },
        };
      },
    };
  };
  const setupKey = "synthetic-setup";
  const app = createApp({
    database,
    ownerSetupHash: () => createHash("sha256").update(setupKey).digest("hex"),
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const request = (path, body, method = "POST", cookie = "") => fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
  const setup = await request("/setup", { setupKey, password: "synthetic-owner" });
  assert.equal(setup.status, 200);
  const cookie = setup.headers.get("set-cookie").split(";")[0];
  const originalDate = addDays(todayAtStudio(), 2);
  const time = "18:00";
  const booking = (id) => db.prepare("SELECT * FROM bookings WHERE id=?").get(id);
  const change = (id) => db.prepare("SELECT * FROM booking_change_requests WHERE id=?").get(id);
  const insert = db.prepare(`
    INSERT INTO bookings (id, token, service_name, price, duration, date, time, ready_by, name, phone, email, notes, status)
    VALUES (?, ?, 'Synthetic service', 1000, 60, ?, '10:00', '19:00', 'Synthetic client', '', '', '', 'confirmed')
  `);
  async function submit(id, body) {
    const response = await request(`/booking/${id}/change-requests`, body);
    assert.equal(response.status, 201);
    return (await response.json()).id;
  }
  const approve = (id, pending) =>
    request(`/bookings/${id}/change-requests/${pending}`, { status: "approved" }, "PATCH", cookie);

  for (const [field, value, targetOffset] of [["duration", 90, 1], ["ready_by", "18:30", 2]]) {
    await t.test(`rejects stale ${field} and keeps the booking and pending request`, async () => {
      const id = "synthetic-" + field;
      insert.run(id, id, originalDate);
      const pending = await submit(id, { kind: "reschedule", date: addDays(originalDate, targetOffset), time });
      const original = booking(id);
      const pendingBefore = change(pending);
      let edited;
      beforeApproval = () => {
        db.prepare(`UPDATE bookings SET ${field}=? WHERE id=?`).run(value, id);
        edited = booking(id);
      };
      try {
        const response = await approve(id, pending);
        assert.equal(edited[field], value);
        assert.equal(response.status, 409);
        assert.deepEqual(await response.json(), {
          error: "That time is no longer available. Please choose another time.",
        });
        assert.deepEqual([edited.date, edited.time], [original.date, original.time]);
        assert.deepEqual(booking(id), edited);
        assert.deepEqual(change(pending), pendingBefore);
        assert.equal(pendingBefore.status, "pending");
      } finally {
        beforeApproval = undefined;
      }
    });
  }

  await t.test("approves a current reschedule and a subsequent cancellation", async () => {
    const id = "synthetic-current";
    const date = addDays(originalDate, 3);
    insert.run(id, id, originalDate);
    const pending = await submit(id, { kind: "reschedule", date, time });
    assert.equal((await approve(id, pending)).status, 200);
    assert.deepEqual([booking(id).date, booking(id).time], [date, time]);
    assert.equal(change(pending).status, "approved");

    const cancellation = await submit(id, { kind: "cancel" });
    assert.equal((await approve(id, cancellation)).status, 200);
    assert.equal(booking(id).status, "cancelled");
    assert.equal(change(cancellation).status, "approved");
  });
});
