import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../backend/api.js";
import { addDays } from "../shared/studio-time.js";
import { sqliteAdapter } from "../backend/sqlite-adapter.js";

test("concurrent settings patches cannot leave incompatible working hours", async (t) => {
  const db = new DatabaseSync(":memory:");
  for (const name of ["0001_studio", "0013_booking_transport", "0016_collaboration_invoices",
    "0020_studio_tools", "0021_invoice_payments", "0022_studio_ledger"]) {
    db.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), "utf8"));
  }
  const session = "synthetic-studio-session";
  db.prepare("INSERT INTO sessions (hash, expires) VALUES (?,?)")
    .run(createHash("sha256").update(session).digest("hex"), Date.now() + 60000);
  const sqlite = sqliteAdapter(db);
  const { promise: bothRead, resolve } = Promise.withResolvers();
  let reads = 0;
  const server = createApp({
    database: {
      ...sqlite,
      prepare(sql) {
        const statement = sqlite.prepare(sql);
        if (!sql.startsWith("SELECT * FROM settings")) return statement;
        return {
          ...statement,
          async all() {
            const snapshot = statement.all();
            if (++reads === 2) resolve();
            await bothRead;
            return snapshot;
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
  const url = `http://127.0.0.1:${server.address().port}/api`;
  const save = (patch) => fetch(url + "/settings", {
    method: "PATCH",
    headers: { Cookie: "atelier_session=" + session, "Content-Type": "application/json" },
    body: JSON.stringify(patch),
    signal: AbortSignal.timeout(5000),
  });
  const [start, end] = await Promise.all([
    save({ hoursStart: "15:00", tagline: "Synthetic opening-hours edit" }),
    save({ hoursEnd: "12:00", tagline: "Synthetic closing-hours edit" }),
  ]);
  assert.deepEqual([start.status, end.status].sort(), [200, 400]);
  assert.match((await (start.ok ? end : start).json()).error, /Closing time must be after opening time/);
  const { settings, today } = await (await fetch(url + "/public")).json();
  assert.deepEqual(
    [settings.hoursStart, settings.hoursEnd, settings.tagline],
    start.ok
      ? ["15:00", "20:00", "Synthetic opening-hours edit"]
      : ["04:00", "12:00", "Synthetic closing-hours edit"],
  );
  const { slots } = await (await fetch(url + "/availability?service=1&date=" + addDays(today, 1))).json();
  assert.ok(slots.length > 0);
});
