import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { randomBytes, scryptSync } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";

let proc, dir, cookie, publicData, booking, invoice;
const port = 3189,
  base = `http://127.0.0.1:${port}`;
async function request(path, body, method = "POST", owner = true) {
  const headers = { "Content-Type": "application/json" };
  if (owner && cookie) headers.Cookie = cookie;
  const res = await fetch(
    base + "/api" + path,
    body === undefined
      ? { headers }
      : { method, headers, body: JSON.stringify(body) },
  );
  return { res, data: await res.json() };
}
const tomorrow = (n = 1) => {
  const date = new Date(Date.now() + n * 86400000);
  return date.toISOString().slice(0, 10);
};
before(async () => {
  dir = await mkdtemp(join(tmpdir(), "atelier-test-"));
  proc = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dir },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error("Server startup timed out")),
      10000,
    );
    proc.stdout.on("data", (b) => {
      if (b.toString().includes("serving")) {
        clearTimeout(t);
        resolve();
      }
    });
    proc.on("exit", (code) => {
      clearTimeout(t);
      reject(new Error("Server exited: " + code));
    });
  });
});
after(async () => {
  if (proc && proc.exitCode === null) {
    proc.kill("SIGTERM");
    await once(proc, "exit");
  }
  if (dir) await rm(dir, { recursive: true, force: true });
});

test("temporary tester access preserves owner setup and is immediately revocable", async () => {
  const password = randomBytes(24).toString("hex"),
    salt = randomBytes(16).toString("hex");
  const access = {
    salt,
    hash: scryptSync(password, salt, 64).toString("hex"),
    expires: Date.now() + 3600000,
  };
  const path = join(dir, "tester-access.json");
  assert.equal((await request("/tester-login", { password })).res.status, 404);
  await writeFile(path, JSON.stringify(access));
  assert.equal(
    (await request("/tester-login", { password: "incorrect" })).res.status,
    401,
  );
  const login = await request("/tester-login", { password });
  assert.equal(login.res.status, 200);
  const testerCookie = login.res.headers.get("set-cookie").split(";")[0];
  const get = (endpoint) =>
    fetch(base + "/api" + endpoint, { headers: { Cookie: testerCookie } });
  assert.equal((await get("/studio")).status, 200);
  assert.equal((await (await get("/auth")).json()).configured, false);
  await writeFile(path, JSON.stringify({ ...access, expires: Date.now() - 1 }));
  assert.equal((await get("/studio")).status, 401);
  assert.equal((await request("/tester-login", { password })).res.status, 404);
  await writeFile(path, JSON.stringify(access));
  await rm(path);
  assert.equal((await get("/studio")).status, 401);
});

test("private workspace requires authentication and setup cannot be overwritten", async () => {
  assert.equal((await request("/studio")).res.status, 401);
  assert.equal(
    (await request("/setup", { password: "short" })).res.status,
    400,
  );
  const setup = await request("/setup", { password: "test-password-only-123" });
  assert.equal(setup.res.status, 200);
  cookie = setup.res.headers.get("set-cookie").split(";")[0];
  assert.ok(setup.res.headers.get("set-cookie").includes("HttpOnly"));
  assert.equal(
    (await request("/setup", { password: "another-password" })).res.status,
    409,
  );
  assert.equal((await request("/studio")).res.status, 200);
  publicData = (await request("/public", undefined, undefined, false)).data;
  assert.ok(!JSON.stringify(publicData).includes("auth_password"));
});

test("availability respects business hours, pending holds, overlap and cancellation", async () => {
  let date;
  for (let n = 1; n < 8; n++) {
    const candidate = tomorrow(n);
    if (new Date(candidate).getUTCDay() !== 0) {
      date = candidate;
      break;
    }
  }
  const service = publicData.services[0];
  const slots = (
    await request(
      `/availability?service=${service.id}&date=${date}`,
      undefined,
      undefined,
      false,
    )
  ).data.slots;
  assert.equal(slots[0], "09:00");
  assert.equal(slots.at(-1), "15:30");
  assert.deepEqual(
    (await request(`/availability?service=${service.id}&date=2020-01-01`)).data
      .slots,
    [],
  );
  assert.equal(
    (await request(`/availability?service=${service.id}&date=2026-02-31`)).res
      .status,
    400,
  );
  const payload = {
    service_id: service.id,
    quoted_price: service.price,
    date,
    time: "09:00",
    name: "Test Client",
    phone: "+628123456789",
    email: "test@example.com",
    notes: "Natural look",
  };
  const created = await request("/bookings", payload, "POST", false);
  assert.equal(created.res.status, 201);
  booking = { ...payload, id: created.data.id };
  const reduced = (
    await request(`/availability?service=${service.id}&date=${date}`)
  ).data.slots;
  assert.ok(!reduced.includes("09:00"));
  assert.ok(!reduced.includes("10:00"));
  assert.ok(reduced.includes("10:30"));
  assert.equal(
    (await request("/bookings", payload, "POST", false)).res.status,
    409,
  );
  const bridal = publicData.services.find((s) => s.duration === 180);
  assert.equal(
    (
      await request(
        "/bookings",
        { ...payload, service_id: bridal.id, quoted_price: bridal.price, time: "09:30" },
        "POST",
        false,
      )
    ).res.status,
    409,
  );
  const attempts = await Promise.all([
    request("/bookings", { ...payload, time: "11:00" }, "POST", false),
    request("/bookings", { ...payload, time: "11:00" }, "POST", false),
  ]);
  assert.deepEqual(attempts.map((r) => r.res.status).sort(), [201, 409]);
  assert.equal(
    (
      await request(
        "/bookings/" + booking.id,
        { status: "confirmed" },
        "PATCH",
        false,
      )
    ).res.status,
    401,
  );
  assert.equal(
    (await request("/bookings/" + booking.id, { status: "confirmed" }, "PATCH"))
      .res.status,
    200,
  );
  assert.equal(
    (await request("/bookings/" + booking.id, { status: "cancelled" }, "PATCH"))
      .res.status,
    200,
  );
  assert.ok(
    (
      await request(`/availability?service=${service.id}&date=${date}`)
    ).data.slots.includes("09:00"),
  );
  assert.equal(
    (await request("/bookings/" + booking.id, { status: "confirmed" }, "PATCH"))
      .res.status,
    400,
  );
});

test("blocked dates, closed weekdays, duration and price validation", async () => {
  const day = tomorrow(10),
    service = publicData.services[0];
  await request("/blocked-dates", { date: day });
  assert.deepEqual(
    (await request(`/availability?service=${service.id}&date=${day}`)).data
      .slots,
    [],
  );
  await request("/blocked-dates/" + day, {}, "DELETE");
  let sunday;
  for (let n = 1; n < 8; n++)
    if (new Date(tomorrow(n)).getUTCDay() === 0) sunday = tomorrow(n);
  assert.deepEqual(
    (await request(`/availability?service=${service.id}&date=${sunday}`)).data
      .slots,
    [],
  );
  assert.equal(
    (
      await request(
        "/services/" + service.id,
        { ...service, duration: 35 },
        "PUT",
      )
    ).res.status,
    400,
  );
  assert.equal(
    (await request("/services/" + service.id, { ...service, price: -1 }, "PUT"))
      .res.status,
    400,
  );
});

test("invoice deposits, payments, sharing and bearer-link privacy", async () => {
  const settings = {
    ...publicData.settings,
    bankDetails: "Sample Bank\n123456\nTest Studio",
  };
  assert.equal((await request("/settings", settings, "PUT")).res.status, 200);
  const body = {
    client: "Invoice Client",
    phone: "+628123456789",
    email: "private@example.com",
    description: "Signature glam\nTravel included",
    amount: 650000,
    paid: 100000,
    date: tomorrow(),
    due: tomorrow(7),
    booking_id: booking.id,
  };
  assert.equal(
    (await request("/invoices", { ...body, paid: 700000 })).res.status,
    400,
  );
  const created = await request("/invoices", body);
  assert.equal(created.res.status, 201);
  assert.equal((await request("/invoices", body)).res.status, 409);
  const studio = (await request("/studio")).data;
  invoice = studio.invoices.find((i) => i.id === created.data.id);
  assert.ok(invoice.token.length >= 40);
  assert.equal(invoice.paid, 100000);
  assert.equal(
    (
      await request(
        "/invoices/" + invoice.id + "/payment",
        { amount: 550001 },
        "PATCH",
      )
    ).res.status,
    400,
  );
  assert.equal(
    (
      await request(
        "/invoices/" + invoice.id + "/payment",
        { amount: 550000 },
        "PATCH",
      )
    ).res.status,
    200,
  );
  assert.equal(
    (
      await request(
        "/invoices/" + invoice.id + "/payment",
        { amount: -1 },
        "PATCH",
      )
    ).res.status,
    400,
  );
  assert.equal(
    (await request("/invoices/" + invoice.id + "/share", {})).res.status,
    200,
  );
  const shared = (
    await request("/invoice/" + invoice.token, undefined, undefined, false)
  ).data;
  assert.equal(shared.invoice.paid, 650000);
  assert.equal(shared.invoice.bank_details, settings.bankDetails);
  assert.ok(!("email" in shared.invoice));
  assert.ok(!("phone" in shared.invoice));
  assert.ok(!("token" in shared.invoice));
  const ledger = (await request("/studio")).data.payments;
  assert.equal(ledger.length, 2);
  assert.equal(
    ledger.reduce((n, p) => n + p.amount, 0),
    650000,
  );
  assert.equal(ledger.find((p) => p.amount === 100000).date, body.date);
  assert.equal(
    (await request("/invoice/invalid", undefined, undefined, false)).res.status,
    404,
  );
  assert.equal(
    (await request("/settings", { ...settings, currency: "USD" }, "PUT")).res
      .status,
    400,
  );
});

test("expenses require owner access, validate money and persist for profit totals", async () => {
  const expense = {
    description: "Foundation restock",
    category: "Products",
    amount: 150000,
    date: tomorrow(),
  };
  assert.equal(
    (await request("/expenses", expense, "POST", false)).res.status,
    401,
  );
  assert.equal(
    (await request("/expenses", { ...expense, amount: -1 })).res.status,
    400,
  );
  assert.equal(
    (await request("/expenses", { ...expense, amount: 1.5 })).res.status,
    400,
  );
  assert.equal(
    (await request("/expenses", { ...expense, category: "Unknown" })).res
      .status,
    400,
  );
  assert.equal(
    (await request("/expenses", { ...expense, date: "2026-02-31" })).res.status,
    400,
  );
  const a = await request("/expenses", expense);
  assert.equal(a.res.status, 201);
  const b = await request("/expenses", {
    ...expense,
    description: "Taxi to client",
    category: "Transport",
    amount: 50000,
  });
  let data = (await request("/studio")).data;
  assert.equal(
    data.expenses.reduce((n, e) => n + e.amount, 0),
    200000,
  );
  assert.equal(
    data.payments.reduce((n, p) => n + p.amount, 0) -
      data.expenses.reduce((n, e) => n + e.amount, 0),
    450000,
  );
  assert.ok(
    !JSON.stringify(
      (await request("/public", undefined, undefined, false)).data,
    ).includes("Foundation restock"),
  );
  assert.equal(
    (await request("/expenses/" + b.data.id, {}, "DELETE", false)).res.status,
    401,
  );
  assert.equal(
    (await request("/expenses/" + b.data.id, {}, "DELETE")).res.status,
    200,
  );
  assert.equal((await request("/studio")).data.expenses.length, 1);
});

test("origin checks, logout, and persistence across process restart", async () => {
  const res = await fetch(base + "/api/logout", {
    method: "POST",
    headers: {
      Origin: "https://evil.example",
      Cookie: cookie,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  assert.equal(res.status, 403);
  await request("/logout", {});
  assert.equal((await request("/studio")).res.status, 401);
  proc.kill("SIGTERM");
  await once(proc, "exit");
  proc = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dir },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve) =>
    proc.stdout.on("data", (b) => {
      if (b.toString().includes("serving")) resolve();
    }),
  );
  const login = await request("/login", { password: "test-password-only-123" });
  assert.equal(login.res.status, 200);
  cookie = login.res.headers.get("set-cookie").split(";")[0];
  const data = (await request("/studio")).data;
  assert.equal(data.invoices.length, 1);
  assert.equal(data.invoices[0].paid, 650000);
  assert.ok(data.invoices[0].shared_at);
  assert.equal(data.payments.length, 2);
  assert.equal(data.expenses.length, 1);
  assert.ok(data.bookings.length >= 2);
});
