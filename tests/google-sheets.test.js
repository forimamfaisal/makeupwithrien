import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { sqliteAdapter } from "../backend/sqlite-adapter.js";
import { googleOAuth, googleScopes } from "../backend/google/oauth.js";
import { googleSheets, sheetsSnapshot, sheetsStatus } from "../backend/google/sheets.js";

function studioDatabase() {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(new URL("../migrations/", import.meta.url)).sort())
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  db.exec(`
    INSERT INTO bookings (id, service_name, price, duration, date, time, name, phone, email, notes, status, created_at, token, address, party_size)
      VALUES ('BK-1', 'The Guest — Makeup only', 500000, 120, '2027-01-10', '06:00', '=HYPERLINK("x")', '0811111111', 'demo@example.com', '', 'confirmed', '2026-12-01 23:30:00', 'tok-secret', 'Jl. Contoh 1', 1);
    INSERT INTO invoices (id, booking_id, client, email, description, amount, paid, date, due, created_at, phone, token, bank_details)
      VALUES ('INV-1', 'BK-1', 'Demo Client', 'demo@example.com', 'Makeup', 500000, 250000, '2026-12-02', '2027-01-03', '2026-12-02 01:00:00', '0811111111', 'inv-secret', 'BCA 123');
    INSERT INTO payments (id, invoice_id, amount, date) VALUES ('PAY-1', 'INV-1', 250000, '2026-12-02');
    INSERT INTO payments (id, invoice_id, amount, date, voided_at, void_reason) VALUES ('PAY-2', 'INV-1', 1000, '2026-12-02', '2026-12-02 02:00:00', 'Typo');
    INSERT INTO expenses (id, description, category, amount, date) VALUES ('EXP-1', 'Brushes', 'Kit', 120000, '2026-12-01');
  `);
  return sqliteAdapter(db);
}

const tokenKey = Buffer.alloc(32, 7).toString("base64");
const drive = "https://www.googleapis.com/auth/drive.file";

async function connect(database, scopes = [drive]) {
  const key = await crypto.subtle.importKey("raw", Buffer.from(tokenKey, "base64"), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, Buffer.from("refresh-1"));
  const refreshToken = Buffer.concat([iv, Buffer.from(cipher)]).toString("base64");
  await database.prepare("INSERT INTO settings VALUES ('auth_google_connection', ?)")
    .bind(JSON.stringify({ refreshToken, scopes })).run();
}

function sheetsFor(database, fetch, extra = {}) {
  const db = {
    prepare: (sql) => {
      const query = database.prepare(sql);
      return { get: (...p) => query.bind(...p).first(), run: (...p) => query.bind(...p).run(), bind: (...p) => query.bind(...p) };
    },
    batch: (queries) => database.batch(queries),
  };
  return googleSheets(database, googleOAuth(db, { clientId: "id", clientSecret: "secret", tokenKey, fetch, ...extra }));
}

function fakeGoogle({ missingSheet = false, failWith } = {}) {
  const calls = [];
  let nextSheet = 10;
  const fetch = async (url, init = {}) => {
    const json = (status, data) => new Response(JSON.stringify(data), { status });
    if (url === "https://oauth2.googleapis.com/token") {
      assert.equal(new URLSearchParams(init.body).get("refresh_token"), "refresh-1");
      return json(200, { access_token: "at-1" });
    }
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url, method: init.method || "GET", auth: init.headers.Authorization, body });
    if (failWith) return json(failWith, { error: { message: "Quota exceeded" } });
    if ((init.method || "GET") === "GET") {
      if (missingSheet) return json(404, { error: { message: "Requested entity was not found." } });
      return json(200, { spreadsheetUrl: "https://docs.google.com/spreadsheets/d/S1/edit", sheets: [{ properties: { sheetId: 0, title: "Bookings" } }] });
    }
    if (url === "https://sheets.googleapis.com/v4/spreadsheets")
      return json(200, {
        spreadsheetId: "S2",
        spreadsheetUrl: "https://docs.google.com/spreadsheets/d/S2/edit",
        sheets: body.sheets.map((s) => ({ properties: { ...s.properties, sheetId: nextSheet++ } })),
      });
    if (url.endsWith(":batchUpdate") && body.requests?.[0]?.addSheet)
      return json(200, { replies: body.requests.map((r) => ({ addSheet: { properties: { ...r.addSheet.properties, sheetId: nextSheet++ } } })) });
    return json(200, {});
  };
  return { fetch, calls };
}

test("snapshot covers bookings, invoices, payments and expenses without private links", async () => {
  const tabs = await sheetsSnapshot(studioDatabase(), new Date("2026-12-02T19:00:00Z"));
  assert.deepEqual(tabs.map((t) => t.title), ["About", "Bookings", "Invoices", "Payments", "Expenses"]);
  const [about, bookings, invoices, payments, expenses] = tabs;
  assert.deepEqual(about.values[1], ["Copied from Studio", "2026-12-03 02:00 Asia/Jakarta"]);
  assert.equal(bookings.values[1][0], "BK-1");
  assert.equal(bookings.values[1].at(-1), "2026-12-02 06:30");
  assert.deepEqual(invoices.values[1].slice(8, 11), [500000, 250000, 250000]);
  assert.equal(payments.values.length, 3);
  assert.deepEqual(payments.values[2].slice(5), ["2026-12-02 09:00", "Typo"]);
  assert.deepEqual(expenses.values[1], ["EXP-1", "2026-12-01", "Kit", "Brushes", 120000]);
  const flat = JSON.stringify(tabs);
  for (const secret of ["tok-secret", "inv-secret", "BCA 123"]) assert.ok(!flat.includes(secret));
});

test("cancelled invoices keep their original amount but no outstanding balance in Sheets", async () => {
  const database = studioDatabase();
  await database.prepare(`INSERT INTO invoices (id, client, email, description, amount, date, due, cancelled_at)
    VALUES ('INV-2', 'Demo Agency', '', 'Campaign', 750000, '2026-12-03', '2026-12-04', '2026-12-03 02:00:00')`).run();
  const invoices = (await sheetsSnapshot(database)).find((tab) => tab.title === "Invoices");
  assert.equal(invoices.values[0].at(-1), "Cancelled at");
  assert.deepEqual(invoices.values[2].slice(8, 11), [750000, 0, 0]);
  assert.equal(invoices.values[2].at(-1), "2026-12-03 09:00");
});

test("stays off until Google is configured and connected with Sheets access", async () => {
  const database = studioDatabase();
  const { fetch, calls } = fakeGoogle();
  assert.ok(googleScopes.includes(drive));
  const off = sheetsFor(database, fetch, { clientId: undefined });
  assert.equal(await off.copy(), false);
  assert.deepEqual(await off.status(), {
    available: false, connected: false, needsReconnect: false, spreadsheetUrl: null, lastCopiedAt: null, lastError: null,
  });
  const sheets = sheetsFor(database, fetch);
  assert.equal(await sheets.copy(), false);
  await connect(database, ["https://www.googleapis.com/auth/calendar.freebusy"]);
  assert.equal(await sheets.copy(), false);
  assert.equal((await sheets.status()).needsReconnect, true);
  assert.equal(calls.length, 0);
});

test("first copy creates a protected sheet and writes raw values", async () => {
  const database = studioDatabase();
  await connect(database);
  const { fetch, calls } = fakeGoogle();
  const sheets = sheetsFor(database, fetch);
  assert.equal(await sheets.copy(new Date("2026-12-02T19:00:00Z")), true);
  const status = await sheetsStatus(database);
  assert.equal(status.spreadsheetId, "S2");
  assert.equal(status.lastCopiedAt, "2026-12-02T19:00:00.000Z");
  assert.equal(status.lastError, null);
  assert.ok(calls.every((c) => c.auth === "Bearer at-1"));
  const [create, protect, clear, write] = calls;
  assert.equal(create.body.properties.title, "byriendiaa Studio copy");
  assert.ok(protect.body.requests.every((r) => r.addProtectedRange.protectedRange.warningOnly));
  assert.equal(protect.body.requests.length, 5);
  assert.deepEqual(clear.body.ranges, ["'About'", "'Bookings'", "'Invoices'", "'Payments'", "'Expenses'"]);
  assert.equal(write.body.valueInputOption, "RAW");
  assert.equal(write.body.data[1].values[1][4], '=HYPERLINK("x")');
  const shown = await sheets.status();
  assert.equal(shown.connected, true);
  assert.equal(shown.spreadsheetUrl, "https://docs.google.com/spreadsheets/d/S2/edit");
});

test("later copies reuse the sheet, add missing tabs, and replace a deleted sheet", async () => {
  const database = studioDatabase();
  await connect(database);
  await database.prepare("INSERT INTO settings VALUES ('auth_google_sheet', ?)").bind(JSON.stringify({ spreadsheetId: "S1" })).run();
  const reuse = fakeGoogle();
  assert.equal(await sheetsFor(database, reuse.fetch).copy(), true);
  assert.equal((await sheetsStatus(database)).spreadsheetId, "S1");
  assert.ok(reuse.calls[0].url.startsWith("https://sheets.googleapis.com/v4/spreadsheets/S1?"));
  assert.deepEqual(reuse.calls[1].body.requests.map((r) => r.addSheet.properties.title), ["About", "Invoices", "Payments", "Expenses"]);
  assert.equal(reuse.calls[2].body.requests.length, 4);
  const gone = fakeGoogle({ missingSheet: true });
  assert.equal(await sheetsFor(database, gone.fetch).copy(), true);
  assert.equal((await sheetsStatus(database)).spreadsheetId, "S2");
});

test("a failed copy keeps the sheet link and records the error", async () => {
  const database = studioDatabase();
  await connect(database);
  await sheetsFor(database, fakeGoogle().fetch).copy();
  assert.equal(await sheetsFor(database, fakeGoogle({ failWith: 429 }).fetch).copy(), false);
  const status = await sheetsStatus(database);
  assert.equal(status.spreadsheetId, "S2");
  assert.equal(status.lastError, "Google Sheets could not save the copy.");
  assert.equal((await sheetsFor(database, fakeGoogle().fetch).status()).spreadsheetUrl, "https://docs.google.com/spreadsheets/d/S2/edit");
});
