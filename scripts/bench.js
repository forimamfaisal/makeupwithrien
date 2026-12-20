import assert from "node:assert/strict";
import { createECDH } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { Agent, createServer, request } from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { createApp } from "../backend/api.js";
import { sqliteAdapter } from "../backend/sqlite-adapter.js";
import { hash, seed } from "./bench-fixture.js";

const { values } = parseArgs({ options: {
  samples: { type: "string", default: "150" },
  warmup: { type: "string", default: "10" },
  json: { type: "boolean" },
} });
const samples = Number(values.samples);
const warmup = Number(values.warmup);
const pushKey = createECDH("prime256v1").generateKeys().toString("base64url");
assert(Number.isSafeInteger(samples) && samples > 0, "--samples must be a positive integer");
assert(Number.isSafeInteger(warmup) && warmup >= 0, "--warmup must be a nonnegative integer");

function percentiles(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  return Object.fromEntries([50, 95, 99].map((n) => [
    "p" + n, sorted[Math.ceil(n * sorted.length / 100) - 1],
  ]));
}

function scenarios(db, f) {
  const service = f.services.find(({ duration }) => duration === 120);
  const publicBooking = `/booking/${f.token(2000)}`;
  const authCookie = "atelier_session=" + f.session;
  const expense = { description: "Synthetic expense", category: "Products", amount: 90000, date: f.today };
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const calendar = () => run("UPDATE settings SET value=? WHERE key='auth_calendar_token'", f.calendar);
  const removeBooking = (body) => run("DELETE FROM bookings WHERE id=?", body.id);
  const resetChange = (body) => run("DELETE FROM booking_change_requests WHERE id=?", body.id);
  const removeInvoice = (body) => {
    run("DELETE FROM payments WHERE invoice_id=?", body.id);
    run("DELETE FROM invoices WHERE id=?", body.id);
  };
  const auth = { cookie: authCookie };
  const dates = { date: f.today, due: f.day(7) };
  const invoiceData = { client: "Synthetic client", description: "Synthetic booking", amount: 200000, paid: 100000, ...dates };
  const availability = `/availability?service=${service.id}&date=${f.day(1)}`;
  const rows = [];
  function row(method, route, path, weight, options = {}) {
    rows.push({ method, route, path, weight, ...options, name: `${method} ${route}${options.variant ? ` [${options.variant}]` : ""}` });
  }
  row("GET", "/public", "/public", 77);
  row("GET", "/auth", "/auth", 56, auth);
  row("GET", "/auth", "/auth", 0, {
    ...auth,
    variant: "expire one pending booking",
    before: () => f.makeBooking(9999, f.day(6), service, "pending", f.day(-2) + " 00:00:00"),
    after() {
      const expired = db.prepare("SELECT status FROM bookings WHERE id='BK-9999'").get();
      assert.equal(expired?.status, "cancelled");
      run("DELETE FROM bookings WHERE id='BK-9999'");
    },
  });
  row("POST", "/setup", "/setup", 0, {
    body: { setupKey: f.setupKey, password: f.password },
    before: () => run("DELETE FROM settings WHERE key='auth_password'"),
  });
  row("POST", "/login", "/login", 2, { body: { password: f.password } });
  row("POST", "/tester-login", "/tester-login", 0, { body: { password: f.password } });
  row("POST", "/logout", "/logout", 1, { ...auth, after: f.renewSession });
  row("GET", "/availability", availability + "&days=7", 37, { variant: "7 days" });
  row("GET", "/availability", availability, 6, { variant: "1 day" });
  row("POST", "/bookings", "/bookings", 12, {
    status: 201,
    body: {
      service_id: service.id, quoted_price: service.price, date: f.day(6), time: "09:00",
      name: "Synthetic client", phone: "+10000000000", address: "100 Fictional Avenue",
    },
    after: removeBooking,
  });
  row("POST", "/studio/bookings", "/studio/bookings", 0, {
    ...auth, status: 201, body: { ...rows.at(-1).body, transport_fee: 35000 },
    after(body) {
      removeInvoice({ id: body.invoice_id });
      removeBooking(body);
    },
  });
  row("GET", "/booking/:token", publicBooking, 22);
  row("GET", "/booking/:token/change-availability", publicBooking + "/change-availability?date=" + f.day(6), 4);
  row("POST", "/booking/:token/change-requests", publicBooking + "/change-requests", 2, {
    status: 201, body: { kind: "reschedule", date: f.day(6), time: "09:00", note: "Synthetic change" },
    after: resetChange,
  });
  row("GET", "/calendar/:token.ics", `/calendar/${f.calendar}.ics`, 0.5);
  row("POST", "/studio/calendar", "/studio/calendar", 0.1, { ...auth, body: {}, after: calendar });
  const pushPath = "/studio/push";
  const endpoint = "https://fcm.googleapis.com/fcm/send/benchmark";
  const subscription = { endpoint, keys: { p256dh: pushKey, auth: "AAAAAAAAAAAAAAAAAAAAAA" } };
  row("GET", pushPath, pushPath, 0, auth);
  row("POST", pushPath + "/status", pushPath + "/status", 0, { ...auth, body: { endpoint } });
  row("POST", pushPath + "/test", pushPath + "/test", 0, { ...auth, body: { endpoint } });
  row("PUT", pushPath, pushPath, 0, { ...auth, body: subscription });
  row("DELETE", pushPath, pushPath, 0, { ...auth, body: { endpoint } });
  for (const [method, path] of [
    ["GET", "/google/connect"], ["GET", "/google/callback"],
    ["POST", "/google/disconnect"], ["POST", "/google/sync"], ["POST", "/google/sheets/copy"],
  ]) row(method, path, path, 0, { ...auth, status: 503 });
  row("GET", "/studio", "/studio", 54, auth);
  const samplePhoto = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
  row("POST", "/studio/photos/:purpose", "/studio/photos/portfolio", 0, {
    ...auth, status: 201, body: samplePhoto,
    after: ({ id }) => run("UPDATE studio_photos SET id='sample' WHERE id=?", id),
  });
  row("GET", "/studio/photos/:id", "/studio/photos/sample", 0, auth);
  row("PUT", "/studio/tools/:name", "/studio/tools/gallery", 0, {
    ...auth, body: { revision: 0, value: [{ id:"sample", alt:"Synthetic portrait", consent:true, service:service.id }] },
  });
  row("POST", "/studio/publish", "/studio/publish", 0, { ...auth, body:{ revision:1 } });
  row("GET", "/portfolio/:id", "/portfolio/sample", 0, {
    after: () => run("DELETE FROM studio_documents WHERE name IN ('gallery','published')"),
  });
  row("DELETE", "/studio/photos/:id", "/studio/photos/sample", 0, auth);
  row("POST", "/studio/bookings/:id/move", "/studio/bookings/BK-2000/move", 0, {
    ...auth, body: { fromDate:f.day(1), fromTime:"09:00", date:f.day(6), time:"09:00", confirmed:true },
    after: () => run("UPDATE bookings SET date=? WHERE id='BK-2000'", f.day(1)),
  });
  row("PATCH", "/bookings/:id/change-requests/:requestId", "/bookings/BK-2001/change-requests/change-future", 2, {
    ...auth, body: { status: "declined" },
    after: () => run("UPDATE booking_change_requests SET status='pending' WHERE id='change-future'"),
  });
  row("PATCH", "/bookings/:id/address", "/bookings/BK-2000/address", 1, {
    ...auth, body: { address: "200 Fictional Avenue" },
    after: () => run("UPDATE bookings SET address='100 Fictional Avenue', calendar_sequence=0, calendar_modified_at=NULL WHERE id='BK-2000'"),
  });
  row("PATCH", "/studio/bookings/:id", "/studio/bookings/BK-2000", 0, {
    ...auth, body: { transport_fee: 35000 },
    after: () => run("UPDATE bookings SET transport_fee=NULL WHERE id='BK-2000'"),
  });
  row("PATCH", "/bookings/:id", "/bookings/BK-2000", 6, {
    ...auth, body: { status: "confirmed", exception:"Synthetic deferred payment" },
    after() {
      run("UPDATE bookings SET status='pending' WHERE id='BK-2000'");
      run("UPDATE bookings SET calendar_sequence=0, calendar_modified_at=NULL WHERE id='BK-2000'");
    },
  });
  row("DELETE", "/bookings/:id", "/bookings/BK-9998", 0, {
    ...auth, body: { expectedPaid: 0, expectedPaymentCount: 0 },
    before: () => f.makeBooking(9998, f.day(6), service, "pending"),
  });
  row("POST", "/invoices", "/invoices", 5, {
    ...auth, status: 201, body: { ...invoiceData, booking_id: "BK-2000" }, after: removeInvoice,
  });
  row("POST", "/payments/:id/void", "/payments/PAY-A-1/void", 0.2, {
    ...auth, body: { reason: "Synthetic duplicate" },
    after() {
      run("UPDATE invoices SET paid=amount WHERE id='INV-1'");
      run("UPDATE payments SET voided_at=NULL, void_reason=NULL WHERE id='PAY-A-1'");
    },
  });
  row("POST", "/invoices/:id/share", "/invoices/INV-1/share", 5, {
    ...auth, body: {}, after: () => run("UPDATE invoices SET shared_at=NULL WHERE id='INV-1'"),
  });
  row("GET", "/invoice/:token", "/invoice/" + f.token(1), 14);
  row("GET","/studio/invoices/:id","/studio/invoices/INV-1",0,auth);
  row("POST","/studio/invoices/:id/files","/studio/invoices/INV-1/files",0,{
    ...auth,status:201,headers:{ "Content-Type":"application/pdf","Document-Kind":"PO" },
    body:Buffer.from("%PDF-1.7\nSynthetic\n%%EOF"),
    after:() => run("UPDATE invoice_files SET id='sample' WHERE invoice_id='INV-1'"),
  });
  row("GET","/studio/invoices/:id/files/:file","/studio/invoices/INV-1/files/sample",0,{
    ...auth,after:() => run("DELETE FROM invoice_files WHERE id='sample'"),
  });
  row("POST","/studio/invoices/:id/refunds","/studio/invoices/INV-1/refunds",0,{
    ...auth,status:201,body:{ date:f.today,reason:"Synthetic refund",expectedRefunded:0,amount:100 },
    after:() => run("DELETE FROM invoice_refunds WHERE invoice_id='INV-1'"),
  });
  const proofPath = "/invoices/INV-PROOF/proof/sample";
  row("PATCH", "/invoices/:id/terms", "/invoices/INV-PROOF/terms", 0, {
    ...auth, body: { payment_mode: "deposit" },
    before: () => run(`INSERT INTO invoices (id,client,email,description,amount,date,due,token)
      VALUES ('INV-PROOF','Synthetic client','','Test',200000,?,?,?)`, dates.date, dates.due, f.token(60001)),
  });
  row("POST", "/invoice/:token/proof", `/invoice/${f.token(60001)}/proof`, 0, {
    status:201, body:samplePhoto,
    headers: { "Payment-Date":f.today, "Payment-Amount":"100000", "Invoice-Paid":"0", "Invoice-Total":"200000" },
    after: () => run("UPDATE invoice_proofs SET id='sample' WHERE invoice_id='INV-PROOF'"),
  });
  row("GET", "/invoices/:id/proof/:proof", proofPath, 0, auth);
  row("DELETE", "/invoices/:id/proof/:proof", proofPath, 0, {
    ...auth, body:{}, after: () => removeInvoice({ id:"INV-PROOF" }),
  });
  const collaboration = {
    ...auth,
    before: () => run(`INSERT INTO invoices (id,client,email,description,amount,date,due,token,collaboration)
      VALUES ('INV-SHOOT','Synthetic agency','','Video',200000,?,?,?,?)`,
      dates.date, dates.due, f.token(60000), JSON.stringify({ brand: "Synthetic", items: [{ description: "Video", amount: 200000 }] })),
    after: () => removeInvoice({ id: "INV-SHOOT" }),
  };
  row("PATCH", "/invoices/:id/shoot", "/invoices/INV-SHOOT/shoot", 0, {
    ...collaboration, body: { shoot: { date: f.day(6), start: "09:00", end: "11:00" } },
  });
  row("PATCH","/invoices/:id/tax-references","/invoices/INV-SHOOT/tax-references",0,{
    ...collaboration,before:() => { collaboration.before(); run("UPDATE invoices SET paid=amount WHERE id='INV-SHOOT'"); },
    body:{ previous:{},references:{ faktur:"TEST-BENCH",fakturDate:f.today } },
  });
  row("PATCH", "/invoices/:id", "/invoices/INV-SHOOT", 0, {
    ...collaboration, body: { ...invoiceData, collaboration: { brand: "Synthetic", items: [{ description: "Video", amount: 200000 }] } },
  });
  row("DELETE", "/invoices/:id", "/invoices/INV-SHOOT", 0, {
    ...collaboration, body: { expectedPaid: 0, expectedPaymentCount: 0 },
  });
  row("POST", "/invoices/:id/cancel", "/invoices/INV-SHOOT/cancel", 0, {
    ...collaboration, body: { releaseSchedule: false },
  });
  row("PATCH", "/invoices/:id/payment", "/invoices/INV-1/payment", 6, {
    ...auth, body: { amount: 10000, date: f.today },
    before: () => run("UPDATE invoices SET paid=amount-10000 WHERE id='INV-1'"),
    after: () => run("DELETE FROM payments WHERE invoice_id='INV-1' AND date=?", f.today),
  });
  row("POST", "/expenses", "/expenses", 3, {
    ...auth, status: 201, body: expense, after: (body) => run("DELETE FROM expenses WHERE id=?", body.id),
  });
  row("DELETE", "/expenses/:id", "/expenses/EXP-BENCH", 0.3, {
    ...auth, body: {},
    before: () => run("INSERT INTO expenses(id,description,category,amount,date) VALUES ('EXP-BENCH', ?, ?, ?, ?)", expense.description, expense.category, expense.amount, expense.date),
  });
  row("PATCH", "/expenses/:id", "/expenses/EXP-0", 0.5, { ...auth, body: expense });
  row("PUT", "/services/:id", "/services/" + service.id, 0.3, { ...auth, body: service });
  row("PUT", "/settings", "/settings", 0.3, { ...auth, body: f.settings });
  row("PATCH", "/settings", "/settings", 0.3, { ...auth, body: { tagline: f.settings.tagline } });
  row("POST", "/blocked-dates", "/blocked-dates", 0.5, {
    ...auth, body: { date: f.day(8) }, after: () => run("DELETE FROM blocked_dates WHERE date=?", f.day(8)),
  });
  row("DELETE", "/blocked-dates/:date", "/blocked-dates/" + f.day(8), 0.5, {
    ...auth, body: {}, before: () => run("INSERT INTO blocked_dates VALUES (?)", f.day(8)),
  });
  return rows;
}

function instrument(db) {
  const plans = new Map();
  let trace;
  const database = sqliteAdapter({
    exec: (sql) => db.exec(sql),
    prepare(sql) {
      const start = performance.now();
      const stmt = db.prepare(sql);
      const prepareMs = performance.now() - start;
      const label = sql.replace(/\s+/g, " ").trim();
      function capture(method, args) {
        const started = performance.now();
        const result = stmt[method](...args);
        if (trace) {
          trace.push({ label, ms: performance.now() - started + prepareMs });
          if (!plans.has(label)) plans.set(label, { sql, args });
        }
        return result;
      }
      return {
        all: (...args) => capture("all", args),
        get: (...args) => capture("get", args),
        run: (...args) => capture("run", args),
        columns: () => stmt.columns(),
      };
    },
  });
  return {
    database,
    start(record) { trace = record ? [] : undefined; },
    finish() {
      const captures = trace;
      trace = undefined;
      return captures;
    },
    plan(label) {
      const { sql, args } = plans.get(label);
      return db.prepare("EXPLAIN QUERY PLAN " + sql).all(...args).map(({ detail }) => detail);
    },
  };
}

function makeRequest(agent, port, { method, path, body, cookie, headers }) {
  return new Promise((resolve, reject) => {
    const payload = Buffer.isBuffer(body) ? body : JSON.stringify(body);
    const start = performance.now();
    const req = request({
      agent, hostname: "127.0.0.1", port, method, path: "/api" + path,
      headers: { ...(body === undefined ? {} : { "Content-Type": Buffer.isBuffer(body) ? "image/webp" : "application/json", "Content-Length": Buffer.byteLength(payload) }),
        ...headers, ...(cookie ? { Cookie: cookie } : {}) },
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("error", reject);
      res.on("end", () => resolve({
        ms: performance.now() - start, status: res.statusCode, bytes: Buffer.concat(chunks),
      }));
    });
    req.on("error", reject);
    req.setTimeout(10000, () => req.destroy(new Error("Benchmark request timed out")));
    req.end(payload);
  });
}

const dir = mkdtempSync(join(tmpdir(), "rien-benchmark-test-"));
const db = new DatabaseSync(join(dir, "studio.sqlite"));
const agent = new Agent({ keepAlive: true, maxSockets: 1 });
let app;
const server = createServer((req, res) => app(req, res));
try {
  const f = seed(db);
  const rows = scenarios(db, f);
  const probe = instrument(db);
  function freshApp() {
    return createApp({
      database: probe.database,
      ownerSetupHash: () => hash(f.setupKey),
      testerAccess: () => f.testerAccess,
      push: { publicKey: pushKey, send: async () => "accepted" },
    });
  }
  app = freshApp();
  const registered = app.router.stack.filter(({ route }) => route?.path.startsWith("/api/")).flatMap(({ route }) =>
    Object.keys(route.methods).map((method) => [method.toUpperCase(), route.path.slice(4)].join(" ")));
  assert.deepEqual(new Set(rows.map(({ method, route }) => `${method} ${route}`)), new Set(registered));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  const routeData = new Map(rows.map((row) => [row, { http: [], db: [], counts: [], bytes: [], queries: new Map() }]));
  for (let i = 0; i < warmup + samples; i++) {
    if (i % 10 === 0) {
      app = freshApp();
      db.exec("DELETE FROM sessions");
      f.renewSession();
    }
    for (const row of rows) {
      row.before?.();
      probe.start(i >= warmup);
      const result = await makeRequest(agent, port, row);
      const trace = probe.finish();
      assert.equal(result.status, row.status ?? 200, row.name);
      if (trace) {
        const data = routeData.get(row);
        data.http.push(result.ms);
        data.db.push(trace.reduce((sum, query) => sum + query.ms, 0));
        data.counts.push(trace.length);
        data.bytes.push(result.bytes.length);
        for (const query of trace) {
          if (!data.queries.has(query.label)) data.queries.set(query.label, []);
          data.queries.get(query.label).push(query.ms);
        }
      }
      row.after?.(result.bytes[0] === 123 ? JSON.parse(result.bytes) : undefined);
    }
  }
  const queries = new Map();
  const endpoints = rows.map((row) => {
    const data = routeData.get(row);
    const { p50, p95, p99 } = percentiles(data.http);
    for (const [sql, times] of data.queries) {
      const entry = queries.get(sql) ?? { sql, times: [], diagnosticTimes: [], weight: 0, routes: [] };
      (row.weight > 0 ? entry.times : entry.diagnosticTimes).push(...times);
      entry.weight += row.weight * times.length / samples;
      entry.routes.push({ name: row.name, count: times.length / samples, ...percentiles(times) });
      queries.set(sql, entry);
    }
    return {
      name: row.name, weight: row.weight, p50, p95, p99, score: p95 * row.weight,
      sqlP95: percentiles(data.db).p95, calls: percentiles(data.counts).p95,
      bytes: percentiles(data.bytes).p95,
    };
  }).sort((a, b) => b.score - a.score);
  const sql = [...queries.values()].map(({ times, diagnosticTimes, ...entry }) => {
    const timing = percentiles(times.length ? times : diagnosticTimes);
    return { ...entry, ...timing, recurringSamples: times.length, score: entry.weight * timing.p95, plan: probe.plan(entry.sql) };
  }).sort((a, b) => b.score - a.score);
  const expire = sql.find(({ sql }) => sql.startsWith("UPDATE bookings SET status='cancelled', notes=notes ||"));
  const expiration = expire.routes.find(({ name }) => name.includes("expire one pending booking"));
  const counts = Object.fromEntries(
    ["services", "bookings", "invoices", "payments", "expenses", "booking_change_requests"]
      .map((table) => [table, db.prepare(`SELECT count(*) AS count FROM ${table}`).get().count]),
  );
  if (values.json) {
    console.log(JSON.stringify({ samples, warmup, counts, endpoints, expiration, sql }, null, 2));
  } else {
    const rounded = (row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [
      key, typeof value === "number" ? Number(value.toFixed(3)) : value,
    ]));
    console.log({ samples, warmup, ...counts });
    console.table(endpoints.map(rounded));
    console.log("On-request expiration (one elapsed booking per request):", rounded(expiration));
    console.log("Top SQL statements (full plans and route breakdowns with --json):");
    console.table(sql.slice(0, 12).map(({ routes: _routes, plan: _plan, sql, ...timing }) =>
      rounded({ ...timing, sql: sql.length > 95 ? sql.slice(0, 95) + "…" : sql })));
  }
} finally {
  agent.destroy();
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
