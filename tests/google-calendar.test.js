import assert from "node:assert/strict";
import { createHash, scryptSync } from "node:crypto";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createApp } from "../backend/api.js";
import { addDays, todayAtStudio } from "../shared/studio-time.js";
import { sqliteAdapter } from "../backend/sqlite-adapter.js";
import { createFakeGoogle, refreshToken } from "./fake-google.js";

const migrations = new URL("../migrations/", import.meta.url);
const settings = { timezone: "Asia/Jakarta" };
const date = (days) => addDays(todayAtStudio(settings.timezone), days);
const instant = (days, time) => new Date(`${date(days)}T${time}:00+07:00`).toISOString();
async function start(t, server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve())));
  return "http://127.0.0.1:" + server.address().port;
}

async function fakeGoogle(t) {
  const fake = createFakeGoogle();
  fake.config = fake.config(await start(t, fake.server));
  return fake;
}

async function studio(t, google) {
  const db = new DatabaseSync(":memory:");
  for (const name of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort())
    db.exec(readFileSync(new URL(name, migrations), "utf8"));
  const digest = (value) => createHash("sha256").update(value).digest("hex");
  const salt = "test-studio-salt";
  const app = createApp({
    database: sqliteAdapter(db),
    ownerSetupHash: () => digest("test-setup"),
    testerAccess: () => ({ salt, hash: scryptSync("synthetic-tester", salt, 64).toString("hex") }),
    google,
  });
  const base = await start(t, createServer(app));
  t.after(() => db.close());
  const request = (path, { method = "GET", body, cookie } = {}) => fetch(base + "/api" + path, {
    method, redirect: "manual", headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const setup = await request("/setup", { method: "POST", body: { setupKey: "test-setup", password: "test-studio-owner" } });
  assert.equal(setup.status, 200);
  const cookie = setup.headers.get("set-cookie").split(";")[0];
  return { app, base, db, request, owner: (path, options) => request(path, { ...options, cookie }) };
}

async function connect(fake, { owner, base }) {
  const start = await owner("/google/connect");
  assert.equal(start.status, 302);
  const redirect = new URL(start.headers.get("location"));
  const params = redirect.searchParams;
  assert.equal(params.get("redirect_uri"), base + "/api/google/callback");
  assert.equal(params.get("access_type"), "offline");
  assert.equal(params.get("prompt"), "consent");
  assert.equal(params.get("include_granted_scopes"), "true");
  assert.deepEqual(params.get("scope").split(" "), [
    "https://www.googleapis.com/auth/calendar.app.created",
    "https://www.googleapis.com/auth/calendar.freebusy",
    "https://www.googleapis.com/auth/drive.file",
  ]);
  const before = fake.calls.length;
  const bad = await owner("/google/callback?state=bad&code=studio-code");
  assert.equal(bad.headers.get("location"), "/studio?section=settings&google=error");
  assert.equal(fake.calls.length, before);
  const callback = "/google/callback?code=studio-code&state=" + params.get("state");
  assert.equal((await owner(callback)).headers.get("location"), "/studio?section=settings&google=connected");
  assert.equal((await owner(callback)).headers.get("location"), "/studio?section=settings&google=error");
  assert.equal(fake.calls.filter((call) => call.url === "/calendars").length, 1);
  assert.deepEqual(fake.calls.find((call) => call.url === "/calendars").body, {
    summary: "byriendiaa bookings", timeZone: settings.timezone,
  });
}

test("Google sync is disabled without the complete configuration and remains owner-only", async (t) => {
  const instance = await studio(t, { clientId: "test-client" });
  const data = await (await instance.owner("/studio")).json();
  assert.deepEqual(data.google, { configured: false, connected: false, lastSyncedAt: null, lastError: null });
  assert.deepEqual(data.googleBusy, []);
  assert.equal((await instance.owner("/google/connect")).status, 503);
  assert.equal((await instance.owner("/google/sync", { method: "POST" })).status, 503);
  assert.equal((await instance.request("/google/connect")).status, 401);
});

test("Google Calendar sync reconciles bookings and privately enforces personal busy times", async (t) => {
  const fake = await fakeGoogle(t);
  const instance = await studio(t, fake.config);
  const { request, owner, db } = instance;
  const service = db.prepare("SELECT * FROM services WHERE id=1").get();
  const book = (days, time) => request("/bookings", { method: "POST", body: {
    service_id: service.id, quoted_price: service.price, date: date(days), time,
    name: "TEST Calendar", phone: "+620000000000", address: "TEST Studio", patokan: "Blue gate", notes: "TEST note",
  } });
  const status = (booking, value) => owner("/bookings/" + booking.id, { method: "PATCH", body: { status: value, exception:"TEST calendar agreement" } });
  const availability = async (days) =>
    (await (await request(`/availability?service=${service.id}&date=${date(days)}`)).json()).slots;
  const login = await request("/tester-login", { method: "POST", body: { password: "synthetic-tester" } });
  assert.equal(login.status, 200);
  const tester = (path, method) => request(path, { method, cookie: login.headers.get("set-cookie").split(";")[0] });
  for (const [endpoint, method] of [["connect", "GET"], ["callback", "GET"], ["sync", "POST"], ["disconnect", "POST"]])
    assert.equal((await tester("/google/" + endpoint, method)).status, 403);
  const denied = await request("/bookings/blocked", {
    method: "DELETE", cookie: login.headers.get("set-cookie").split(";")[0],
    body: { expectedPaid: 0, expectedPaymentCount: 0 },
  });
  assert.equal(denied.status, 403);

  assert.equal((await owner("/google/sync", { method: "POST" })).status, 409);
  const pending = await book(3, "10:00");
  assert.equal(pending.status, 201);
  const collision = await pending.json();
  fake.busy = [
    { start: instant(3, "10:00"), end: instant(3, "12:00"), summary: "PRIVATE TEST TITLE" },
    { start: instant(4, "00:00"), end: instant(5, "00:00") },
  ];
  await connect(fake, instance);
  const freeBusy = fake.calls.find((call) => call.url === "/freeBusy").body;
  assert.deepEqual(freeBusy.items, [{ id: "primary" }]);
  assert.equal(freeBusy.timeMin, instant(0, "00:00"));
  assert.equal(freeBusy.timeMax, instant(91, "00:00"));
  assert.equal(fake.events.size, 0);
  assert.ok(!(await availability(3)).includes("08:00"));
  assert.ok((await availability(3)).includes("07:30"));
  assert.ok(!(await availability(3)).includes("12:00"));
  assert.ok((await availability(3)).includes("12:30"));
  assert.deepEqual(await availability(4), []);
  assert.equal((await book(3, "10:00")).status, 409);
  assert.equal((await book(4, "10:00")).status, 409);
  fake.busy.push({ start: instant(120, "10:00"), end: instant(120, "12:00") });
  const distantSlots = await availability(120);
  assert.ok(distantSlots.includes("07:30"));
  assert.ok(!distantSlots.includes("10:00"));
  assert.equal((await book(120, "10:00")).status, 409);
  assert.ok(fake.calls.some(({ url, body }) => url === "/freeBusy" && body.timeMin < instant(120, "10:00") &&
    body.timeMax > instant(120, "12:00")));
  const beforeBatch = fake.calls.length;
  const farWeek = await (await request(`/availability?service=${service.id}&date=${date(118)}&days=7`)).json();
  assert.deepEqual(farWeek.days[date(120)].slots, distantSlots);
  assert.ok(farWeek.days[date(121)].slots.includes("10:00"));
  assert.equal(fake.calls.slice(beforeBatch).filter(({ url }) => url === "/freeBusy").length, 1);
  const blocked = await status(collision, "confirmed");
  assert.equal(blocked.status, 409);
  assert.match((await blocked.json()).error, /Google Calendar shows her busy/);

  const studioBook = (ready_by) => owner("/studio/bookings", { method: "POST", body: {
    service_id: service.id, quoted_price: service.price, date: date(3), time: "08:20", ready_by,
    name: "TEST Flexible Calendar", phone: "+620000000000", address: "TEST Studio",
  } });
  assert.equal((await studioBook("09:46")).status, 409);
  const flexible = await studioBook("09:45");
  assert.equal(flexible.status, 201);
  const flexibleBooking = await flexible.json();
  assert.equal((await status(flexibleBooking, "confirmed")).status, 200);
  const [flexibleEventId] = fake.events.keys();
  assert.equal(fake.events.get(flexibleEventId).start.dateTime, instant(3, "08:20"));
  assert.equal(fake.events.get(flexibleEventId).end.dateTime, instant(3, "09:45"));
  const editFlexible = (time, ready_by) => owner("/studio/bookings/" + flexibleBooking.id, {
    method: "PATCH", body: { time, ready_by },
  });
  assert.equal((await editFlexible("08:15", "09:46")).status, 409);
  assert.equal((await editFlexible("08:15", "09:40")).status, 200);
  assert.equal(fake.events.get(flexibleEventId).start.dateTime, instant(3, "08:15"));
  assert.equal(fake.events.get(flexibleEventId).end.dateTime, instant(3, "09:40"));
  assert.equal((await status(flexibleBooking, "cancelled")).status, 200);

  const data = await (await owner("/studio")).json();
  assert.equal(data.google.connected, true);
  assert.ok(Date.parse(data.google.lastSyncedAt));
  assert.deepEqual(data.googleBusy, [
    { date: date(3), start: "10:00", end: "12:00" },
    { date: date(4), start: "00:00", end: "24:00" },
  ]);
  const sample = await (await tester("/studio")).json();
  assert.deepEqual(sample.google, { configured: true, connected: true });
  assert.equal(Object.hasOwn(sample, "googleBusy"), false);
  const stored = db.prepare("SELECT value FROM settings WHERE key='auth_google_connection'").get().value;
  assert.ok(!stored.includes(refreshToken));
  assert.ok(!JSON.stringify(db.prepare("SELECT * FROM google_calendar_busy").all()).includes("PRIVATE TEST TITLE"));
  assert.ok(!JSON.stringify(data).includes("auth_google"));
  assert.ok(!JSON.stringify(data).includes("PRIVATE TEST TITLE"));

  const created = await book(5, "10:00");
  assert.equal(created.status, 201);
  const booking = await created.json();
  assert.equal((await status(booking, "confirmed")).status, 200);
  assert.equal(fake.events.size, 1);
  const [eventId] = fake.events.keys();
  const event = fake.events.get(eventId);
  assert.equal(event.summary, "1 pax TEST Calendar");
  assert.equal(event.description, `Paket: ${service.name}\nPatokan: Blue gate\nCatatan: TEST note`);
  assert.equal(event.location, "TEST Studio");
  assert.deepEqual(event.start, { dateTime: instant(5, "10:00"), timeZone: settings.timezone });
  assert.equal(event.end.dateTime, instant(5, "12:00"));
  db.prepare("UPDATE bookings SET ready_by='17:00' WHERE id=?").run(booking.id);
  assert.equal((await owner("/google/sync", { method: "POST" })).status, 200);
  assert.match(fake.events.get(eventId).description, /\nSelesai paling lambat: 17:00 WIB\n/);
  assert.equal(fake.events.get(eventId).end.dateTime, instant(5, "12:00"));
  const changes = "/booking/" + booking.token + "/change-requests";
  const propose = (days, time) => request(changes, { method: "POST", body: { kind: "reschedule", date: date(days), time } });
  assert.equal((await propose(4, "10:00")).status, 409);
  const accepted = await propose(6, "11:00");
  assert.equal(accepted.status, 201);
  const { id: requestId } = await accepted.json();
  assert.equal((await owner(`/bookings/${booking.id}/change-requests/${requestId}`, {
    method: "PATCH", body: { status: "approved" },
  })).status, 200);
  assert.equal(fake.events.get(eventId).start.dateTime, instant(6, "11:00"));
  assert.ok(fake.calls.some((call) => call.method === "PATCH" && call.url.endsWith(eventId)));
  assert.equal((await owner("/bookings/" + booking.id + "/address", {
    method: "PATCH", body: { address: "TEST New address" },
  })).status, 200);
  assert.equal(fake.events.get(eventId).location, "TEST New address");
  assert.equal((await status(booking, "cancelled")).status, 200);
  assert.equal(fake.events.size, 0);

  const other = await (await book(7, "09:00")).json();
  fake.fail = "/events";
  assert.equal((await status(other, "confirmed")).status, 200);
  assert.match((await (await owner("/studio")).json()).google.lastError, /could not sync the booking/);
  assert.equal(fake.events.size, 0);
  assert.equal((await owner("/google/sync", { method: "POST" })).status, 502);
  fake.fail = "";
  assert.equal((await owner("/google/sync", { method: "POST" })).status, 200);
  assert.equal(fake.events.size, 1);
  assert.equal((await status(other, "completed")).status, 200);
  assert.equal(fake.events.size, 1);
  assert.equal((await (await owner("/studio")).json()).google.lastError, null);

  const remove = (booking) => owner("/bookings/" + booking.id, {
    method: "DELETE", body: { expectedPaid: 0, expectedPaymentCount: 0 },
  });
  assert.equal((await remove(other)).status, 200);
  assert.equal(fake.events.size, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM google_calendar_events").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM google_calendar_deletions").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE id=?").get(other.id).n, 0);

  const retry = await (await book(8, "09:00")).json();
  assert.equal((await status(retry, "confirmed")).status, 200);
  fake.fail = "/events";
  assert.equal((await remove(retry)).status, 200);
  assert.equal(fake.events.size, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE id=?").get(retry.id).n, 0);
  assert.ok(db.prepare("SELECT booking_id FROM google_calendar_deletions WHERE booking_id=?").get(retry.id));
  assert.match((await (await owner("/studio")).json()).google.lastError, /could not delete a booking/);
  fake.fail = "";
  assert.equal((await owner("/google/sync", { method: "POST" })).status, 200);
  assert.equal(fake.events.size, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM google_calendar_deletions").get().n, 0);

  const disconnected = await (await book(9, "09:00")).json();
  assert.equal((await status(disconnected, "confirmed")).status, 200);
  db.prepare("UPDATE settings SET value='0' WHERE key='auth_google_busy_updated'").run();
  fake.fail = "/freeBusy";
  assert.deepEqual(await availability(4), []);
  fake.fail = "";
  fake.busy = [];
  assert.ok((await availability(4)).includes("10:00"));
  assert.equal((await owner("/google/disconnect", { method: "POST" })).status, 200);
  assert.equal(fake.revoked, true);
  assert.equal(fake.events.size, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM google_calendar_busy").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM google_calendar_events").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM settings WHERE key LIKE 'auth_google%'").get().n, 0);
  assert.deepEqual((await (await owner("/studio")).json()).google, {
    configured: true, connected: false, lastSyncedAt: null, lastError: null,
  });
});

test("only a running shoot can keep an elapsed start while changing its end", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-05-05T09:00:00+07:00") });
  const { owner } = await studio(t, {});
  const shoot = { date: date(0), start: "10:00", end: "11:00" };
  const invoice = {
    client: "TEST Agency", date: date(0), due: date(7), shoot,
    collaboration: { brand: "TEST", items: [{ description: "Video", amount: 800000 }] },
  };
  const issue = (body) => owner("/invoices", { method: "POST", body });
  const saved = await issue(invoice);
  assert.equal(saved.status, 201);
  const path = "/invoices/" + (await saved.json()).id + "/shoot";
  const change = (update) => owner(path, { method: "PATCH", body: { shoot: { ...shoot, ...update } } });
  assert.equal((await issue({ ...invoice, shoot: { ...shoot, start: "13:00", end: "14:00" } })).status, 201);
  t.mock.timers.tick(90 * 60000);
  assert.equal((await change({ end: "12:00" })).status, 200);
  assert.equal((await change({ end: "13:30" })).status, 409);
  assert.equal((await change({ start: "09:30" })).status, 409);
  assert.equal((await change({ end: "10:15" })).status, 409);
  t.mock.timers.tick(100 * 60000);
  assert.equal((await change({ end: "12:30" })).status, 409);
});

test("shoot reservations refresh expired Google busy times before checking for overlap", async (t) => {
  const fake = await fakeGoogle(t);
  const instance = await studio(t, fake.config);
  await connect(fake, instance);
  const { db, owner } = instance;
  const shoot = { date: date(3), start: "10:00", end: "11:00" };
  const invoice = {
    client: "TEST Agency", date: date(0), due: date(7), shoot,
    collaboration: { brand: "TEST", items: [{ description: "Makeup and video", amount: 800000 }] },
  };
  const expire = () => db.exec("DELETE FROM settings WHERE key='auth_google_busy_updated'");
  fake.busy = [{ start: instant(3, "10:00"), end: instant(3, "12:00") }];
  expire();
  assert.equal((await owner("/invoices", { method: "POST", body: invoice })).status, 409);
  const saved = await owner("/invoices", { method: "POST", body: { ...invoice, shoot: null } });
  assert.equal(saved.status, 201);
  const path = "/invoices/" + (await saved.json()).id + "/shoot";
  fake.busy = [];
  expire();
  assert.equal((await owner(path, { method: "PATCH", body: { shoot } })).status, 200);
  assert.equal(fake.events.size, 0);
});

test("confirming a booking beyond the Google busy cache requires a successful lookup", async (t) => {
  const fake = await fakeGoogle(t);
  const instance = await studio(t, fake.config);
  await connect(fake, instance);
  const service = instance.db.prepare("SELECT * FROM services WHERE id=1").get();
  const result = await instance.request("/bookings", { method: "POST", body: {
    service_id: service.id, quoted_price: service.price, date: date(120), time: "10:00",
    name: "TEST Distant", phone: "+620000000000", address: "TEST Studio",
  } });
  assert.equal(result.status, 201);
  const { id } = await result.json();
  fake.busy = [{ start: instant(120, "10:00"), end: instant(120, "12:00") }];
  fake.fail = "/freeBusy";
  const confirm = () => instance.owner("/bookings/" + id, { method: "PATCH", body: { status: "confirmed", exception:"TEST calendar agreement" } });
  assert.equal((await confirm()).status, 503);
  assert.equal(instance.db.prepare("SELECT status FROM bookings WHERE id=?").get(id).status, "pending");
  fake.fail = "";
  const blocked = await confirm();
  assert.equal(blocked.status, 409);
  assert.match((await blocked.json()).error, /Google Calendar shows her busy/);
});

test("Recording the DP confirms a pending Studio booking and syncs it to Google Calendar", async (t) => {
  const fake = await fakeGoogle(t);
  const instance = await studio(t, fake.config);
  const { owner, db } = instance;
  const service = db.prepare("SELECT * FROM services WHERE id=1").get();
  await connect(fake, instance);
  const book = async (days, time, payment_mode) => {
    const res = await owner("/studio/bookings", { method: "POST", body: {
      service_id: service.id, quoted_price: service.price, date: date(days), time,
      name: "TEST Deposit", phone: "+620000000000", address: "TEST Studio", transport_fee: 20000, payment_mode,
    } });
    assert.equal(res.status, 201);
    return res.json();
  };
  const pay = async (invoiceId, amount) => {
    const res = await owner(`/invoices/${invoiceId}/payment`, { method: "PATCH", body: { amount } });
    assert.equal(res.status, 200);
    return res.json();
  };
  const statusOf = (id) => db.prepare("SELECT status FROM bookings WHERE id=?").get(id).status;
  const total = service.price + 20000;
  const deposit = Math.ceil(total / 2);

  const booking = await book(20, "10:00");
  assert.equal(statusOf(booking.id), "pending");
  db.prepare(`INSERT INTO invoice_proofs(invoice_id,id,image,reported_amount,reported_date,previous_paid,previous_total)
    VALUES(?, 'TEST-PROOF', x'01', ?, ?, 0, ?)`).run(booking.invoice_id,deposit,date(0),total);
  db.prepare("UPDATE bookings SET created_at=datetime('now','-25 hours') WHERE id=?").run(booking.id);
  await owner("/studio");
  assert.equal(statusOf(booking.id),"pending");
  assert.equal((await owner(`/bookings/${booking.id}`,{method:"PATCH",body:{status:"cancelled"}})).status,409);
  assert.equal((await owner(`/bookings/${booking.id}`,{method:"DELETE",body:{expectedPaid:0,expectedPaymentCount:0}})).status,409);
  assert.equal((await owner(`/invoices/${booking.invoice_id}/proof/TEST-PROOF`,{method:"DELETE"})).status,200);
  await owner("/studio");
  assert.equal(statusOf(booking.id),"pending");
  assert.deepEqual(await pay(booking.invoice_id, deposit - 1), { ok: true, confirmed: false });
  assert.equal((await owner(`/bookings/${booking.id}`, { method:"PATCH", body:{ status:"confirmed" } })).status,409);
  assert.equal(statusOf(booking.id), "pending");
  assert.equal(fake.events.size, 0);
  assert.deepEqual(await pay(booking.invoice_id, 1), { ok: true, confirmed: true });
  assert.equal(statusOf(booking.id), "confirmed");
  assert.equal(fake.events.size, 1);
  assert.deepEqual(await pay(booking.invoice_id, 1), { ok: true, confirmed: false });
  assert.equal(fake.events.size, 1);

  const soon = await book(3, "10:00");
  assert.equal((await pay(soon.invoice_id, deposit)).confirmed, false);
  assert.equal(statusOf(soon.id), "pending");
  assert.equal((await pay(soon.invoice_id, total - deposit)).confirmed, true);
  assert.equal(statusOf(soon.id), "confirmed");

  const busy = await book(21, "10:00");
  fake.busy = [{ start: instant(21, "09:00"), end: instant(21, "13:00") }];
  db.prepare("UPDATE settings SET value='0' WHERE key='auth_google_busy_updated'").run();
  assert.equal((await owner(`/availability?service=${service.id}&date=${date(21)}`)).status, 200);
  const blocked = await pay(busy.invoice_id, deposit);
  assert.equal(blocked.confirmed, false);
  assert.match(blocked.confirmError, /Google Calendar shows her busy/);
  assert.equal(statusOf(busy.id), "pending");
  assert.equal(db.prepare("SELECT paid FROM invoices WHERE id=?").get(busy.invoice_id).paid, deposit);
  assert.equal(fake.events.size, 2);

  for (const [days, mode] of [[7, "deposit"], [22, "full"]]) {
    const full = await book(days, "10:00", mode);
    assert.equal((await pay(full.invoice_id, deposit)).confirmed, false);
    assert.equal(statusOf(full.id), "pending");
    assert.equal((await pay(full.invoice_id, total - deposit)).confirmed, true);
  }

  const corrected = await book(23, "10:00", "deposit");
  db.prepare("UPDATE settings SET value='0' WHERE key='auth_google_busy_updated'").run();
  fake.server.once("request", () => {
    db.prepare("UPDATE payments SET voided_at=CURRENT_TIMESTAMP WHERE invoice_id=?").run(corrected.invoice_id);
    db.prepare("UPDATE invoices SET paid=0 WHERE id=?").run(corrected.invoice_id);
  });
  const stale = await pay(corrected.invoice_id, deposit);
  assert.equal(db.prepare("SELECT paid FROM invoices WHERE id=?").get(corrected.invoice_id).paid, 0);
  assert.equal(stale.confirmed, false);
  assert.equal(statusOf(corrected.id), "pending");
});
