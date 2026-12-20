import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { reminderCron, reminderSendTime, reminderDates } from "../shared/studio-reminder-schedule.js";
import { sqliteAdapter } from "../backend/sqlite-adapter.js";
import { reminderMessage, selectReminders, sendDailyReminders } from "../backend/studio-reminders.js";
import { encryptPush, studioPush, vapidToken } from "../backend/studio-web-push.js";
import { dispatchScheduled } from "../backend/worker-scheduled.js";

const serverKey = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const privateKey = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
const device = {
  endpoint: "https://web.push.apple.com/synthetic",
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
};
const fromB64 = (value) => Buffer.from(value, "base64url");
const pushVars = {
  STUDIO_PUSH_PUBLIC_KEY: serverKey,
  STUDIO_PUSH_PRIVATE_KEY: privateKey,
  STUDIO_PUSH_SUBJECT: "mailto:studio@example.test",
};
const scheduledTime = Date.parse("2026-10-31T12:00:00Z");
const next = 86_400_000;

test("the Worker dispatcher routes each cron only to its own job and drops the old 07:00 cron", async () => {
  const calls = [];
  const wait = [];
  const ctx = { waitUntil: (job) => wait.push(job) };
  const jobs = {
    syncGoogle: () => calls.push("calendar"),
    copyToGoogleSheets: async () => calls.push("sheets"),
    sendReminders: async (time) => calls.push(["reminders", time]),
  };
  for (const [cron, expected] of [
    ["*/15 * * * *", "calendar"],
    ["0 19 * * *", "sheets"],
    ["0 12 * * *", ["reminders", scheduledTime]],
  ]) {
    dispatchScheduled({ cron, scheduledTime }, ctx, jobs);
    assert.deepEqual(calls.splice(0), [expected]);
    assert.equal(wait.length, 1);
    await wait.pop();
  }
  dispatchScheduled({ cron: "0 0 * * *", scheduledTime }, ctx, jobs);
  assert.equal(wait.length, 0);
  assert.equal(calls.length, 0);
});

test("RFC 8291 Appendix A reproduces the exact encrypted record", async () => {
  const algorithm = { name: "ECDH", namedCurve: "P-256" };
  const raw = fromB64(serverKey);
  const sender = {
    publicKey: await crypto.subtle.importKey("raw", raw, algorithm, true, []),
    privateKey: await crypto.subtle.importKey("jwk", {
      kty: "EC", crv: "P-256", d: privateKey,
      x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33).toString("base64url"),
    }, algorithm, false, ["deriveBits"]),
  };
  const encrypted = await encryptPush(device, Buffer.from("When I grow up, I want to be a watermelon"), {
    sender, salt: fromB64("DGv6ra1nlYgDCS1FRnbzlw"),
  });
  assert.deepEqual(Buffer.from(encrypted), Buffer.concat([
    fromB64("DGv6ra1nlYgDCS1FRnbzlwAAEABB"), raw,
    fromB64("8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ"),
  ]));
});

test("VAPID token has the provider audience, valid expiry, and a verifiable ES256 signature", async () => {
  const origin = new URL(device.endpoint).origin;
  const token = await vapidToken({ publicKey: serverKey, privateKey, subject: pushVars.STUDIO_PUSH_SUBJECT }, origin, scheduledTime);
  const [header, payload, signature] = token.split(".");
  assert.deepEqual(JSON.parse(fromB64(header)), { typ: "JWT", alg: "ES256" });
  assert.deepEqual(JSON.parse(fromB64(payload)), {
    aud: origin, sub: pushVars.STUDIO_PUSH_SUBJECT, exp: scheduledTime / 1000 + 12 * 3600,
  });
  const algorithm = { name: "ECDSA", namedCurve: "P-256" };
  const key = await crypto.subtle.importKey("raw", fromB64(serverKey), algorithm, false, ["verify"]);
  assert.equal(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, fromB64(signature), Buffer.from(header + "." + payload)), true);
});

const booking = (id, date, status = "confirmed") => ({
  id, date, status, name: "Dita Demo", time: "10:00", patokan: "TEST Park", price: 1000,
});

test("19:00 WIB sends tomorrow's confirmed jobs and H-7 measured from the send date", () => {
  const utcHour = (Number(reminderSendTime.slice(0, 2)) + 17) % 24;
  const config = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  const crons = JSON.parse(config.match(/"crons":\s*(\[[^\]]*\])/)[1]);
  assert.deepEqual(crons, ["*/15 * * * *", "0 19 * * *", reminderCron]);
  assert.equal(reminderCron, `0 ${utcHour} * * *`);
  assert.equal(reminderSendTime, "19:00 WIB");
  assert.deepEqual(reminderDates(scheduledTime), { today: "2026-10-31", tomorrow: "2026-11-01" });
  assert.equal(reminderDates(Date.parse("2026-10-31T16:59:59Z")).today, "2026-10-31");
  assert.equal(reminderDates(Date.parse("2026-10-31T17:00:00Z")).today, "2026-11-01");
  const result = selectReminders({
    ...reminderDates(scheduledTime),
    bookings: [
      booking("job", "2026-11-01"), booking("not-confirmed", "2026-11-01", "pending"),
      booking("h7", "2026-11-07"), booking("h8", "2026-11-08"), booking("paid", "2026-11-07"),
      booking("cancelled", "2026-11-07", "cancelled"), booking("past", "2026-10-30"),
      booking("deleted-invoice", "2026-11-08"),
      booking("reviewing", "2026-11-07"), booking("full", "2026-11-10"),
    ],
    invoices: [
      { booking_id: "h7", amount: 1500, paid: 750 },
      { booking_id: "paid", amount: 1000, paid: 1000 },
      { booking_id: "deleted-invoice", amount: 1000, paid: 0, deleted_at: "2026-10-31" },
      { booking_id: "reviewing", amount: 1000, paid: 500, proof_pending: true },
      { booking_id: "full", amount: 1000, paid: 0, payment_mode: "full" },
    ],
  });
  assert.deepEqual(result.jobs.map(({ id }) => id), ["job"]);
  assert.deepEqual(result.deposits.map(({ id }) => id), ["h8"]);
  assert.deepEqual(result.shortNotice, [{ outstanding: 1000 }, { outstanding: 1000 }]);
  assert.deepEqual(result.balances.map(({ id }) => id), ["h7"]);
  const message = reminderMessage(result, "2026-11-01");
  assert.equal(message.title, "Besok: 1 jadwal · 1 belum DP · 2 mendadak belum lunas · 1 pelunasan H-7");
  assert.match(message.body, /^10:00 · Dita · TEST Park\nRp\s*2\.000 belum lunas \(jadwal < H-7\)\.\nBuka Studio untuk cek pembayaran\.$/);
  assert.equal(message.section, "jobs");
  assert.equal(message.targetDate, "2026-11-01");
});

test("daily delivery captures one encrypted POST per device, deduplicates overlap, and removes a 410 subscription", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    for (const name of ["0001_studio", "0002_booking_location", "0010_studio_push", "0011_studio_reminder_days", "0013_booking_transport", "0018_invoice_deletion", "0021_invoice_payments"]) {
      sqlite.exec(readFileSync(new URL("../migrations/" + name + ".sql", import.meta.url), "utf8"));
    }
    const db = sqliteAdapter(sqlite);
    const gone = { ...device, endpoint: "https://fcm.googleapis.com/fcm/send/synthetic-gone" };
    for (const { endpoint, p256dh, auth } of [device, gone]) {
      sqlite.prepare("INSERT INTO studio_push_subscriptions VALUES (?, ?, ?)").run(endpoint, p256dh, auth);
    }
    const requests = [];
    const push = studioPush(pushVars, {
      now: () => scheduledTime,
      fetcher: async (endpoint, init) => {
        requests.push({ endpoint, ...init });
        return new Response(null, { status: endpoint === gone.endpoint ? 410 : 201 });
      },
    });
    const run = (time) => sendDailyReminders(db, (subscription, payload) => push.send(db, subscription, payload), time);
    await run(scheduledTime);
    assert.equal(requests.length, 0);
    sqlite.exec(`INSERT INTO bookings
      (id, service_name, price, duration, date, time, name, phone, email, notes, status, token, patokan)
      VALUES ('job', 'Makeup', 1000, 60, '2026-11-01', '10:00', 'TEST Dita', '', '', '', 'confirmed', 'token', 'TEST Park')`);
    await Promise.all([run(scheduledTime), run(scheduledTime)]);
    await run(scheduledTime);
    assert.equal(requests.length, 2);
    assert.equal(sqlite.prepare("SELECT endpoint FROM studio_push_subscriptions").get().endpoint, device.endpoint);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM studio_reminder_days WHERE day=?").get("2026-11-01").count, 2);
    for (const request of requests) {
      assert.equal(request.method, "POST");
      assert.equal(request.redirect, "manual");
      assert.match(request.headers.Authorization, /^vapid t=.+, k=B/);
      assert.equal(request.headers["Content-Encoding"], "aes128gcm");
      assert.equal(request.body[20], 65);
    }
    await run(scheduledTime + next);
    assert.equal(requests.length, 3);
  } finally {
    sqlite.close();
  }
});
