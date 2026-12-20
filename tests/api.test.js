import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { randomBytes, scryptSync, createHash, createECDH } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { rienCatalog, bookingPolicy } from "../shared/catalog.js";
import { addDays, todayAtStudio } from "../shared/studio-time.js";
import { reminderSendTime } from "../shared/studio-reminder-schedule.js";

let proc, dir, cookie, deviceCookie, publicData, booking, invoice, worker, base;
const testWorker = process.env.TEST_WORKER === "1";
const port = 3189;
const deferredBooking = { status:"confirmed", exception:"TEST deferred payment agreement" };
const accountVars = { BETTER_AUTH_SECRET: randomBytes(48).toString("hex"), BETTER_AUTH_URL: `http://localhost:${port}` };
const setupKey = (testWorker && process.env.RIEN_OWNER_SETUP_KEY) || randomBytes(32).toString("hex");
const passwordPepper = randomBytes(32).toString("hex");
const pushKeys = createECDH("prime256v1");
const pushPublicKey = pushKeys.generateKeys().toString("base64url");
const pushVars = {
  STUDIO_PUSH_PUBLIC_KEY: pushPublicKey,
  STUDIO_PUSH_PRIVATE_KEY: Buffer.from(pushKeys.getPrivateKey().toString("hex").padStart(64, "0"), "hex").toString("base64url"),
  STUDIO_PUSH_SUBJECT: "mailto:preview@example.test",
};
async function request(path, body, method = "POST", owner = true, clientIp) {
  const headers = { "Content-Type": "application/json" };
  if (owner && cookie) headers.Cookie = cookie;
  if (testWorker && clientIp) headers["CF-Connecting-IP"] = clientIp;
  const res = await fetch(
    base + "/api" + path,
    body === undefined
      ? { headers }
      : { method, headers, body: JSON.stringify(body) },
  );
  return { res, data: await res.json() };
}
const tomorrow = (n = 1) => addDays(todayAtStudio(), n);
async function startServer() {
  if (testWorker) {
    const { unstable_dev } = await import("wrangler");
    worker = await unstable_dev("worker.js", {
      port: 0,
      local: true,
      persistTo: dir,
      vars: { RIEN_OWNER_SETUP_KEY: setupKey, STUDIO_PASSWORD_PEPPER: passwordPepper, ...pushVars, ...accountVars },
      logLevel: "error",
      experimental: { watch: false, disableExperimentalWarning: true, disableDevRegistry: true },
    });
    base = `http://${worker.address}:${worker.port}`;
    return;
  }
  base = `http://127.0.0.1:${port}`;
  proc = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dir, ...pushVars, ...accountVars },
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
}
async function stopServer() {
  if (worker) {
    await worker.stop();
    worker = undefined;
  }
  if (proc && proc.exitCode === null) {
    proc.kill("SIGTERM");
    await once(proc, "exit");
  }
}
before(async () => {
  dir = await mkdtemp(join(tmpdir(), "atelier-test-"));
  if (testWorker) runLocalD1("migrations", "apply", "makeup-with-rien");
  else await writeFile(
    join(dir, "owner-setup.hash"),
    createHash("sha256").update(setupKey).digest("hex"),
  );
  await startServer();
});
after(async () => {
  await stopServer();
  if (dir) await rm(dir, { recursive: true, force: true });
});
function runLocalD1(...args) {
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js",
    "d1", ...args, "--local", "--persist-to", dir,
  ], { stdio: "pipe" });
}

function testerFixture() {
  const password = randomBytes(24).toString("hex"),
    salt = randomBytes(16).toString("hex");
  const access = {
    salt,
    hash: scryptSync(password, salt, 64).toString("hex"),
    expires: Date.now() + 3600000,
  };
  const path = join(dir, "tester-access.json");
  return { password, access, path };
}

test("Better Auth email sessions work without granting Studio owner access", async () => {
  const credentials = { email: "client@example.test", password: randomBytes(24).toString("hex") };
  const account = (path, body, cookie) => fetch(`${base}/api/auth/${path}`, {
    method: body ? "POST" : "GET",
    headers: { Origin: accountVars.BETTER_AUTH_URL, "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  assert.equal((await account("sign-up/email", { ...credentials, name: "Test Client" })).status, 200);
  const login = await account("sign-in/email", credentials);
  assert.equal(login.status, 200);
  const session = login.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  assert.equal((await (await account("get-session", null, session)).json()).user.email, credentials.email);
  assert.equal((await fetch(base + "/api/studio", { headers: { Cookie: session } })).status, 401);
  assert.equal((await account("sign-out", {}, session)).status, 200);
  assert.equal(await (await account("get-session", null, session)).json(), null);
});

test("temporary tester access preserves owner setup and is immediately revocable", { skip: testWorker }, async () => {
  const { password, access, path } = testerFixture();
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
  const studio = await get("/studio");
  assert.equal(studio.status, 200);
  const testerData = await studio.json();
  for (const key of ["calendarPath","tools","library"]) assert.equal(Object.hasOwn(testerData, key), false);
  assert.equal((await get("/studio/photos/example")).status, 403);
  assert.equal((await fetch(base + "/api/studio/publish", { method:"POST", headers:{ Cookie:testerCookie } })).status, 403);
  const denied = await fetch(base + "/api/studio/calendar", { method: "POST", headers: { Cookie: testerCookie } });
  assert.equal(denied.status, 403);
  assert.equal((await (await get("/auth")).json()).configured, false);
  await writeFile(path, JSON.stringify({ ...access, expires: Date.now() - 1 }));
  assert.equal((await get("/studio")).status, 401);
  assert.equal((await request("/tester-login", { password })).res.status, 404);
  await writeFile(path, JSON.stringify(access));
  await rm(path);
  assert.equal((await get("/studio")).status, 401);
});

test("Worker serves public SPA routes and requires the owner setup key", { skip: !testWorker }, async () => {
  const frameAncestors = (res) =>
    res.headers.get("content-security-policy")?.split(";").map((part) => part.trim()).find((part) => part.startsWith("frame-ancestors "));
  for (const path of ["/", "/studio", "/booking/example", "/invoice/example"]) {
    const res = await fetch(base + path);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /text\/html/);
    assert.match(await res.text(), /id="root"/);
    assert.equal(frameAncestors(res), "frame-ancestors 'self'", path);
  }
  const api = await request("/public");
  assert.equal(api.res.status, 200);
  assert.equal(frameAncestors(api.res), "frame-ancestors 'self'");
  assert.equal((await request("/tester-login", { password: "does-not-exist" })).res.status, 404);
  assert.equal((await request("/setup", { password: "a-long-enough-password" })).res.status, 403);
  assert.equal((await request("/setup", { password: "a-long-enough-password", setupKey: "incorrect" })).res.status, 403);
  assert.equal((await request("/auth")).data.configured, false);
});

test("the catalog and private routes serve their expected HTML shell", async () => {
  const home = await fetch(base + "/?lang=en", { redirect: "manual" });
  assert.equal(home.status, 200);
  const catalog = await home.text();
  assert.match(catalog, /id="catalog-startup"/);
  assert.match(
    catalog,
    /<img\s+src="\/looks\/the-bride-portrait-1920\.webp"[^>]+srcset="[^"]+480w[^"]+853w[^"]+1365w[^"]+1920w[^"]+2560w"[^>]+width="1920"[^>]+height="2880"[^>]+fetchpriority="high"/,
  );
  for (const path of ["/studio", "/booking/example", "/invoice/example"]) {
    const response = await fetch(base + path, { redirect: "manual" });
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get("content-type"), /text\/html/, path);
    const html = await response.text();
    assert.match(html, /id="root"/, path);
    assert.equal(response.headers.get("x-robots-tag"), "noindex", path);
    assert.match(html, /name="robots" content="noindex"/, path);
    assert.doesNotMatch(html, /rel="canonical"|application\/ld\+json/, path);
    assert.doesNotMatch(html, /id="catalog-startup"|\/looks\/the-bride(?:-portrait)?-\d+\.webp/, path);
  }
  const missing = await fetch(base + "/api/route-parity-example");
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: "Not found." });
  assert.equal((await fetch(base + "/api/calendar/example.ics")).headers.get("x-robots-tag"), "noindex");
});

test("search discovery lists only public pages with readable HTML and matching canonicals", async () => {
  const origin = "https://byriendiaa.pages.dev";
  const robots = await fetch(base + "/robots.txt");
  assert.match(robots.headers.get("content-type"), /^text\/plain/);
  assert.ok((await robots.text()).includes(`Sitemap: ${origin}/sitemap.xml`));
  const sitemap = await fetch(base + "/sitemap.xml");
  assert.match(sitemap.headers.get("content-type"), /xml/);
  const paths = ["/", "/pricelists/bride", "/pricelists/graduation", "/pricelists/guest", "/pricelists/moment"];
  const urls = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.deepEqual(urls.sort(), paths.map(path => origin + path).sort());
  const titles = new Set(), descriptions = new Set();
  for (const path of paths) {
    const res = await fetch(base + path + "?utm_source=test", { redirect: "manual" });
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get("x-robots-tag"), null);
    const html = await res.text();
    assert.doesNotMatch(html, /noindex/);
    assert.ok(html.includes(`rel="canonical" href="${origin}${path}"`));
    assert.ok(html.includes(`property="og:url" content="${origin}${path}"`));
    const schema = JSON.parse(html.match(/type="application\/ld\+json">([^<]+)<\/script>/)[1]);
    assert.equal(schema.url, origin + path);
    assert.equal(new URL(schema.image).origin, origin);
    assert.equal((await fetch(base + new URL(schema.image).pathname, { method: "HEAD" })).status, 200);
    titles.add(html.match(/<title[^>]*>([^<]+)<\/title>/)[1]);
    descriptions.add(html.match(/name="description" content="([^"]+)"/)[1]);
    if (path === "/") {
      for (const guide of paths.slice(1)) assert.ok(html.includes(`href="${guide}"`));
    } else {
      assert.match(html, /<h1>Makeup [^<]*Jakarta/);
      assert.ok(html.includes(`href="${path}.pdf"`));
    }
  }
  assert.equal(titles.size, paths.length);
  assert.equal(descriptions.size, paths.length);
});

test("HTML and API use consistent font and stylesheet CSP directives", async () => {
  const directives = (csp) => Object.fromEntries(csp.split(";").map((part) => {
    const [name, ...values] = part.trim().split(/\s+/);
    return [name, values];
  }));
  const api = await fetch(base + "/api/public");
  assert.ok(api.headers.has("content-security-policy"), "/api/public CSP");
  const expected = directives(api.headers.get("content-security-policy"));
  for (const path of ["/", "/studio", "/booking/example", "/invoice/example"]) {
    const html = await fetch(base + path);
    assert.ok(html.headers.has("content-security-policy"), `${path} CSP`);
    const actual = directives(html.headers.get("content-security-policy"));
    for (const name of ["font-src", "style-src"]) {
      assert.ok(expected[name]?.includes("'self'"), name);
      assert.deepEqual(actual[name]?.toSorted(), expected[name].toSorted(), `${path}: ${name}`);
    }
  }
});

test("public and Studio stylesheets resolve their imports and supplied fonts", async () => {
  for (const path of ["/", "/studio"]) {
    const html = await (await fetch(base + path)).text();
    const stylesheets = new Set([...html.matchAll(/<link\b[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)]
      .map((match) => new URL(match[1], base).href));
    assert.ok(stylesheets.size > 0, path);
    let combined = "";
    for (const url of stylesheets) {
      const response = await fetch(url);
      assert.equal(response.status, 200, url);
      assert.match(response.headers.get("content-type"), /text\/css/, url);
      const css = await response.text();
      combined += css;
      for (const match of css.matchAll(/@import\s*(?:url\(\s*)?["']([^"']+)["']/g)) {
        stylesheets.add(new URL(match[1], url).href);
      }
    }
    assert.ok(combined.includes("NeueMontreal-Regular.woff2"), path + " declares supplied sans");
    assert.ok(combined.includes("EditorialNew-Italic.woff2"), path + " declares supplied italic");
  }
});

test("a fresh catalog matches Rien's packages and public studio defaults", async () => {
  const { settings, services, today } = (await request("/public")).data;
  assert.equal(settings.businessName, "byriendiaa");
  assert.deepEqual(
    services.map(({ name, category, description, price, duration }) =>
      ({ name, category, description, price, duration }),
    ),
    rienCatalog,
  );
  assert.equal(settings.bookingNote, bookingPolicy);
  assert.equal(settings.timezone, "Asia/Jakarta");
  assert.equal(settings.hoursStart, "04:00");
  assert.equal(settings.hoursEnd, "20:00");
  assert.deepEqual(settings.openDays, [0, 1, 2, 3, 4, 5, 6]);
  assert.ok(settings.phone);
  assert.equal(settings.bankDetails, undefined);
  const availability = async (days) =>
    (await request(`/availability?service=${services[0].id}&date=${addDays(today, days)}`)).data;
  assert.ok((await availability(90)).slots.includes("04:00"));
  assert.ok((await availability(91)).slots.includes("04:00"));
  assert.ok((await availability(366)).slots.includes("04:00"));
  const batch = await request(`/availability?service=${services[0].id}&date=${today}&days=7`);
  assert.equal(batch.res.status, 200);
  assert.equal(Object.keys(batch.data.days).length, 7);
  assert.deepEqual(batch.data.days[addDays(today, 2)], await availability(2));
  for (const invalid of ["0", "15", "abc"]) {
    assert.equal(
      (await request(`/availability?service=${services[0].id}&date=${today}&days=${invalid}`)).res.status,
      400,
    );
  }
});

test("private workspace requires authentication and setup cannot be overwritten", async () => {
  assert.equal((await request("/studio")).res.status, 401);
  assert.equal(
    (await request("/setup", { password: "valid-password-123" })).res.status,
    403,
  );
  assert.equal(
    (await request("/setup", { password: "short", setupKey })).res.status,
    400,
  );
  const setup = await request("/setup", {
    password: "test-password-only-123",
    setupKey,
  });
  assert.equal(setup.res.status, 200);
  cookie = setup.res.headers.get("set-cookie").split(";")[0];
  assert.ok(setup.res.headers.get("set-cookie").includes("HttpOnly"));
  assert.equal(
    (await request("/setup", { password: "another-password" })).res.status,
    409,
  );
  assert.equal((await request("/studio")).res.status, 200);
  const fixtureSettings = (await request("/studio")).data.settings;
  assert.equal(fixtureSettings.timezone, "Asia/Jakarta");
  assert.equal(
    (
      await request(
        "/settings",
        {
          ...fixtureSettings,
          hoursStart: "09:00",
          hoursEnd: "17:00",
          openDays: [1, 2, 3, 4, 5, 6],
        },
        "PUT",
      )
    ).res.status,
    200,
  );
  publicData = (await request("/public", undefined, undefined, false)).data;
  assert.ok(!JSON.stringify(publicData).includes("auth_password"));
});

test("private Studio documents guard concurrent edits and keep photo bytes private", async () => {
  const path = "/studio/tools/templates";
  const draft = { revision:0, value:{ "en-review":"TEST template" } };
  assert.equal((await request(path, draft, "PUT", false)).res.status, 401);
  assert.equal((await request(path, draft, "PUT")).res.status, 200);
  assert.equal((await request(path, draft, "PUT")).res.status, 409);
  assert.equal((await request("/studio")).data.tools.templates.value["en-review"], "TEST template");
  assert.doesNotMatch(JSON.stringify((await request("/public")).data), /TEST template/);
  const bytes = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
  const upload = await fetch(base + "/api/studio/photos/reference", {
    method:"POST", headers:{ Cookie:cookie, "Content-Type":"image/webp" }, body:bytes,
  });
  assert.equal(upload.status, 201);
  const { id } = await upload.json();
  const read = await fetch(base + "/api/studio/photos/" + id, { headers:{ Cookie:cookie } });
  assert.deepEqual(Buffer.from(await read.arrayBuffer()), bytes);
  assert.equal((await request("/portfolio/" + id)).res.status, 404);
  assert.equal((await request("/studio/photos/" + id, {}, "DELETE")).res.status, 200);
});

test("only the owner can register and remove a valid Studio push subscription", async () => {
  const path = "/studio/push";
  const endpoint = "https://fcm.googleapis.com/fcm/send/synthetic";
  const keys = {
    p256dh: createECDH("prime256v1").generateKeys().toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };
  assert.deepEqual((await request(path)).data, { allowed: true, publicKey: pushPublicKey, sendTime: reminderSendTime });
  assert.equal((await request(path, undefined, undefined, false)).res.status, 401);
  assert.equal((await request(path, { endpoint, keys }, "PUT", false)).res.status, 401);
  assert.equal((await request(path + "/test", { endpoint }, "POST", false)).res.status, 401);
  assert.deepEqual((await request(path + "/test", { endpoint })).data, { sent: false });
  assert.equal((await request(path, { endpoint: "http://push.example.test", keys }, "PUT")).res.status, 400);
  assert.equal((await request(path, { endpoint: "https://fcm.googleapis.com.example.test/fcm/send/example", keys }, "PUT")).res.status, 400);
  assert.equal((await request(path, { endpoint, keys: { ...keys, auth: "" } }, "PUT")).res.status, 400);
  assert.deepEqual((await request(path + "/status", { endpoint })).data, { saved: false });
  for (let i = 0; i < 2; i++) {
    const saved = await request(path, { endpoint, keys }, "PUT");
    assert.equal(saved.res.status, 200);
    assert.deepEqual(saved.data, { saved: true });
  }
  assert.deepEqual((await request(path + "/status", { endpoint })).data, { saved: true });
  assert.deepEqual((await request(path, { endpoint }, "DELETE")).data, { saved: false });
  assert.deepEqual((await request(path + "/status", { endpoint })).data, { saved: false });
});

test("tester sessions cannot manage push subscriptions", { skip: testWorker }, async () => {
  const { password, access, path } = testerFixture();
  await writeFile(path, JSON.stringify(access));
  try {
    const login = await request("/tester-login", { password }, "POST", false);
    const headers = { Cookie: login.res.headers.get("set-cookie").split(";")[0] };
    const pushPath = base + "/api/studio/push";
    assert.deepEqual(await (await fetch(pushPath, { headers })).json(), { allowed: false, publicKey: null, sendTime: reminderSendTime });
    for (const method of ["PUT", "DELETE"])
      assert.equal((await fetch(pushPath, { method, headers })).status, 403);
    assert.equal((await fetch(pushPath + "/status", { method: "POST", headers })).status, 403);
    assert.equal((await fetch(pushPath + "/test", { method: "POST", headers })).status, 403);
  } finally {
    await rm(path);
  }
});

test("private booking calendar persists, updates events and revokes rotated URLs", async () => {
  const workspace = () => request("/studio");
  const rotate = (owner) => request("/studio/calendar", {}, "POST", owner);
  assert.equal((await workspace()).data.calendarPath, null);
  assert.equal((await rotate(false)).res.status, 401);
  assert.equal((await fetch(base + "/api/calendar/" + "0".repeat(48) + ".ics")).status, 404);
  assert.equal((await rotate(true)).res.status, 200);
  const { calendarPath, settings } = (await workspace()).data;
  assert.match(calendarPath, /^\/api\/calendar\/[a-f0-9]{48}\.ics$/);
  assert.equal((await workspace()).data.calendarPath, calendarPath);
  assert.equal(Object.hasOwn(settings, "auth_calendar_token"), false);
  const publicResponse = await request("/public", undefined, undefined, false);
  assert.ok(!JSON.stringify(publicResponse.data).includes(calendarPath.split("/").at(-1).slice(0, -4)));

  const service = publicData.services[0];
  let date = tomorrow(45);
  if (new Date(date).getUTCDay() === 0) date = addDays(date, 1);
  const created = await request("/bookings", {
    service_id: service.id, quoted_price: service.price, date, time: "09:00",
    name: "TEST Calendar", phone: "+620000000000", email: "test@example.com",
    address: "TEST Location", notes: "TEST Notes",
  });
  assert.equal(created.res.status, 201);
  const { id } = created.data;
  assert.equal((await request("/bookings/" + id, deferredBooking, "PATCH")).res.status, 200);
  const event = async () => {
    const response = await fetch(base + calendarPath);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /^text\/calendar;\s*charset=utf-8$/i);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const calendar = await response.text();
    assert.ok(!calendar.includes("test@example.com") && !calendar.includes("+620000000000"));
    const found = calendar.split("BEGIN:VEVENT\r\n").find((entry) => entry.startsWith(`UID:${id}@makeupwithrien\r\n`));
    assert.ok(found);
    return found;
  };
  const day = date.replaceAll("-", "");
  const before = await event();
  assert.ok(before.includes(`DTSTART:${day}T020000Z\r\n`));
  assert.ok(before.includes("SEQUENCE:1\r\n"));
  assert.ok(before.includes("STATUS:CONFIRMED\r\n"));
  assert.ok(before.includes("LOCATION:TEST Location\r\n"));
  assert.ok(before.includes("SUMMARY:1 pax TEST Calendar\r\n"));
  assert.ok(before.replaceAll("\r\n ", "").includes(`DESCRIPTION:Paket: ${service.name}\\nCatatan: TEST Notes\r\n`));
  if (testWorker) {
    assert.match(id, /^BK-[A-F0-9]{8}$/);
    runLocalD1("execute", "makeup-with-rien", "--command", `UPDATE bookings SET time='12:00' WHERE id='${id}'`);
  } else {
    const connection = new DatabaseSync(join(dir, "studio.sqlite"));
    connection.prepare("UPDATE bookings SET time=? WHERE id=?").run("12:00", id);
    connection.close();
  }
  const moved = await event();
  assert.ok(moved.includes(`DTSTART:${day}T050000Z\r\n`));
  assert.ok(moved.includes("SEQUENCE:2\r\n"));
  assert.match(moved, /LAST-MODIFIED:\d{8}T\d{6}Z\r\n/);
  assert.equal((await request("/bookings/" + id, { status: "cancelled" }, "PATCH")).res.status, 200);
  const cancelled = await event();
  assert.ok(cancelled.includes("STATUS:CANCELLED\r\n"));
  assert.ok(cancelled.includes("SEQUENCE:3\r\n"));
  assert.equal((await rotate(true)).res.status, 200);
  const replacement = (await workspace()).data.calendarPath;
  assert.notEqual(replacement, calendarPath);
  assert.equal((await fetch(base + calendarPath)).status, 404);
  assert.equal((await fetch(base + replacement)).status, 200);
});

test("tester sessions cannot see or rotate an existing owner calendar link", { skip: testWorker }, async () => {
  const { calendarPath } = (await request("/studio")).data;
  assert.ok(calendarPath);
  const { password, access, path } = testerFixture();
  await writeFile(path, JSON.stringify(access));
  try {
    const login = await request("/tester-login", { password }, "POST", false);
    assert.equal(login.res.status, 200);
    const headers = { Cookie: login.res.headers.get("set-cookie").split(";")[0] };
    const studio = await fetch(base + "/api/studio", { headers });
    assert.equal(studio.status, 200);
    const workspace = await studio.text();
    assert.equal(Object.hasOwn(JSON.parse(workspace), "calendarPath"), false);
    assert.equal((await fetch(base + "/api/invoices/INV-TEST/cancel", { method: "POST", headers })).status, 403);
    assert.ok(!workspace.includes(calendarPath));
    assert.equal((await fetch(base + "/api/studio/calendar", { method: "POST", headers })).status, 403);
    assert.equal((await request("/studio")).data.calendarPath, calendarPath);
    assert.equal((await fetch(base + calendarPath)).status, 200);
  } finally {
    await rm(path);
  }
});

test("completed appointments retain their packing and travel buffer", async () => {
  const date = "2027-01-19";
  const service = publicData.services[0];
  const created = await request(
    "/bookings",
    {
      service_id: service.id,
      quoted_price: service.price,
      date,
      time: "09:00",
      name: "TEST completed buffer",
      phone: "+620000000000",
      address: "Studio",
    },
    "POST",
    false,
  );
  assert.equal(created.res.status, 201);
  assert.equal(
    (
      await request(
        "/bookings/" + created.data.id,
        deferredBooking,
        "PATCH",
      )
    ).res.status,
    200,
  );
  assert.equal(
    (
      await request(
        "/bookings/" + created.data.id,
        { status: "completed" },
        "PATCH",
      )
    ).res.status,
    200,
  );
  const times = (
    await request(`/availability?service=${service.id}&date=${date}`)
  ).data.slots;
  assert.ok(!times.includes("11:00"));
  assert.ok(times.includes("11:30"));
});
test("availability respects business hours, non-blocking requests, overlap and cancellation", async () => {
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
  assert.equal(slots.at(-1), "15:00");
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
    address: "Studio",
  };
  const created = await request("/bookings", payload, "POST", false);
  assert.equal(created.res.status, 201);
  booking = { ...payload, id: created.data.id };
  const tentative = (
    await request(`/availability?service=${service.id}&date=${date}`)
  ).data.slots;
  assert.ok(
    tentative.includes("09:00"),
    "anonymous requests must not hold the calendar",
  );
  assert.equal(
    (await request("/bookings/" + booking.id, deferredBooking, "PATCH"))
      .res.status,
    200,
  );
  const reduced = (
    await request(`/availability?service=${service.id}&date=${date}`)
  ).data.slots;
  assert.ok(!reduced.includes("09:00"));
  assert.ok(!reduced.includes("10:00"));
  assert.ok(!reduced.includes("10:30"));
  assert.ok(!reduced.includes("11:00"));
  assert.ok(reduced.includes("11:30"));
  assert.equal(
    (await request("/bookings", payload, "POST", false)).res.status,
    409,
  );
  const bridal = publicData.services.find((s) => s.duration === 300);
  assert.equal(
    (
      await request(
        "/bookings",
        {
          ...payload,
          service_id: bridal.id,
          quoted_price: bridal.price,
          time: "09:30",
        },
        "POST",
        false,
      )
    ).res.status,
    409,
  );
  const attempts = await Promise.all([
    request("/bookings", { ...payload, time: "11:30" }, "POST", false),
    request("/bookings", { ...payload, time: "11:30" }, "POST", false),
  ]);
  assert.deepEqual(attempts.map((r) => r.res.status).sort(), [201, 201]);
  assert.equal(
    (
      await request(
        "/bookings/" + attempts[0].data.id,
        deferredBooking,
        "PATCH",
      )
    ).res.status,
    200,
  );
  assert.equal(
    (
      await request(
        "/bookings/" + attempts[1].data.id,
        deferredBooking,
        "PATCH",
      )
    ).res.status,
    409,
  );
  assert.equal(
    (
      await request(
        "/bookings/" + booking.id,
        deferredBooking,
        "PATCH",
        false,
      )
    ).res.status,
    401,
  );
  assert.equal(
    (await request("/bookings/" + booking.id, deferredBooking, "PATCH"))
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
    (await request("/bookings/" + booking.id, deferredBooking, "PATCH"))
      .res.status,
    400,
  );
});

test("settings patches preserve untouched values and skip a locked currency", async () => {
  const { settings } = (await request("/studio")).data;
  const tagline = "Test settings patch";
  const currency = settings.currency === "USD" ? "IDR" : "USD";
  const rejected = await request("/settings", { ...settings, currency }, "PUT");
  assert.equal(rejected.res.status, 400);
  const patched = await request("/settings", { currency, tagline }, "PATCH");
  assert.equal(patched.res.status, 200);
  assert.deepEqual(patched.data, { ok: true, currencyLocked: true });
  assert.deepEqual((await request("/studio")).data.settings, { ...settings, tagline });
  assert.equal((await request("/settings", { tagline: settings.tagline }, "PATCH")).res.status, 200);
  assert.equal((await request("/settings", { hoursStart: settings.hoursEnd }, "PATCH")).res.status, 400);
  assert.equal((await request("/settings", { hoursEnd: settings.hoursStart }, "PATCH")).res.status, 400);
  assert.equal((await request("/settings", { hoursStart: settings.hoursStart }, "PATCH")).res.status, 200);
  assert.deepEqual((await request("/studio")).data.settings, settings);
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

test("concurrent confirmations cannot both reserve a requested time", async () => {
  const service = publicData.services[0];
  let date, time;
  for (let n = 14; n < 21 && !time; n++) {
    date = tomorrow(n);
    time = (await request(`/availability?service=${service.id}&date=${date}`))
      .data.slots[0];
  }
  assert.ok(time);
  const payload = {
    service_id: service.id,
    quoted_price: service.price,
    date,
    time,
    name: "Synthetic Client",
    phone: "+6200000000",
    address: "Studio",
  };
  const pending = await Promise.all([
    request("/bookings", payload, "POST", false),
    request("/bookings", payload, "POST", false),
  ]);
  assert.deepEqual(pending.map(({ res }) => res.status), [201, 201]);
  const results = await Promise.all(
    pending.map(({ data }) =>
      request(`/bookings/${data.id}`, deferredBooking, "PATCH"),
    ),
  );
  assert.deepEqual(results.map(({ res }) => res.status).sort(), [200, 409]);
});

test("studio cannot confirm a pending booking using the slot shown before a reschedule", async () => {
  const service = publicData.services[0];
  const date = Array.from({ length: 7 }, (_, index) => tomorrow(23 + index))
    .find((day) => new Date(day).getUTCDay() !== 0);
  const { data: { slots } } = await request(`/availability?service=${service.id}&date=${date}`);
  const [original, proposed] = slots;
  assert.ok(proposed);
  const booked = await request("/bookings", {
    service_id: service.id, quoted_price: service.price, date, time: original,
    name: "TEST Stale confirmation", phone: "+6200000000", address: "Studio",
  }, "POST", false, "192.0.2.10");
  assert.equal(booked.res.status, 201);
  const { id, token } = booked.data;
  const studioPath = `/bookings/${id}`;
  const clientPath = `/booking/${token}`;
  const change = await request(clientPath + "/change-requests", {
    kind: "reschedule", date, time: proposed,
  }, "POST", false);
  assert.equal(change.res.status, 201);
  assert.equal((await request(`${studioPath}/change-requests/${change.data.id}`, {
    status: "approved",
  }, "PATCH")).res.status, 200);
  const confirmSlot = (time) => request(studioPath, { ...deferredBooking, date, time }, "PATCH");
  assert.equal((await confirmSlot(original)).res.status, 409);
  const { data: { booking } } = await request(clientPath);
  assert.deepEqual([booking.time, booking.status], [proposed, "pending"]);
  assert.equal((await confirmSlot(proposed)).res.status, 200);
});

test("client change requests require the private link and studio review", async () => {
  const service = publicData.services[0];
  async function openSlot(start) {
    for (let offset = start; offset < start + 7; offset++) {
      const date = tomorrow(offset);
      const { data } = await request(`/availability?service=${service.id}&date=${date}`);
      if (data.slots.length) return { date, time: data.slots[0] };
    }
    assert.fail("No available time for change request fixture");
  }
  async function book(slot) {
    const result = await request("/bookings", {
      service_id: service.id, quoted_price: service.price, ...slot,
      name: "TEST Change", phone: "+6200000000", address: "Studio",
    }, "POST", false, "192.0.2.12");
    assert.equal(result.res.status, 201, JSON.stringify(result.data));
    assert.equal((await request(`/bookings/${result.data.id}`, deferredBooking, "PATCH")).res.status, 200);
    return result.data;
  }
  const original = await openSlot(30);
  const target = await openSlot(120);
  const booked = await book(original);
  const link = `/booking/${booked.token}`;
  const submit = (payload) => request(link + "/change-requests", payload, "POST", false);
  const check = async () => (await request(link, undefined, "GET", false)).data;
  const { data: { calendarPath } } = await request("/studio");
  const calendarEvent = async () => {
    const response = await fetch(base + calendarPath);
    assert.equal(response.status, 200);
    const events = (await response.text()).split("BEGIN:VEVENT\r\n")
      .filter((entry) => entry.startsWith(`UID:${booked.id}@makeupwithrien\r\n`));
    assert.equal(events.length, 1);
    return events[0];
  };
  const startLine = ({ date, time }) => "DTSTART:" +
    new Date(`${date}T${time}:00+07:00`).toISOString().replace(/[-:]/g, "").replace(".000", "") + "\r\n";
  const review = (id, status, owner = true) =>
    request(`/bookings/${booked.id}/change-requests/${id}`, { status }, "PATCH", owner);
  assert.equal((await check()).canRequestChange, true);
  assert.equal((await request(`/booking/${booked.id}/change-requests`, { kind: "cancel" }, "POST", false)).res.status, 404);
  assert.equal((await request(`${link}/change-availability?date=${original.date}`)).data.slots.includes(original.time), false);
  assert.equal((await submit({ kind: "reschedule", ...original })).res.status, 409);
  assert.equal((await submit({ kind: "reschedule", ...target, time: "23:59" })).res.status, 409);
  const duplicate = await Promise.all([
    submit({ kind: "reschedule", ...target, note: "A later date works better." }),
    submit({ kind: "reschedule", ...target, note: "A later date works better." }),
  ]);
  assert.deepEqual(duplicate.map(({ res }) => res.status).sort(), [201, 409]);
  const proposal = duplicate.find(({ res }) => res.status === 201).data;
  const first = await check();
  assert.equal(first.canRequestChange, false);
  assert.deepEqual(first.changeRequest, proposal);
  assert.equal(first.booking.date, original.date);
  const originalEvent = await calendarEvent();
  assert.ok(originalEvent.includes(startLine(original)));
  assert.ok(originalEvent.includes("SEQUENCE:1\r\n"));
  assert.equal((await review(proposal.id, "approved", false)).res.status, 401);
  const studio = (await request("/studio")).data;
  assert.equal(studio.bookings.find((item) => item.id === booked.id).changeRequest.note, proposal.note);

  const blocker = await book(target);
  assert.equal((await review(proposal.id, "approved")).res.status, 409);
  assert.equal((await check()).changeRequest.status, "pending");
  assert.equal((await check()).booking.date, original.date);
  assert.equal((await request(`/bookings/${blocker.id}`, { status: "cancelled" }, "PATCH")).res.status, 200);
  assert.equal((await review(proposal.id, "approved")).res.status, 200);
  const moved = await check();
  assert.equal(moved.changeRequest.status, "approved");
  assert.deepEqual([moved.booking.date, moved.booking.time, moved.booking.status], [target.date, target.time, "confirmed"]);
  const movedEvent = await calendarEvent();
  assert.ok(movedEvent.includes(startLine(target)));
  assert.ok(movedEvent.includes("SEQUENCE:2\r\n"));
  assert.ok(movedEvent.includes("STATUS:CONFIRMED\r\n"));
  assert.equal((await request(`/availability?service=${service.id}&date=${original.date}`)).data.slots.includes(original.time), true);
  assert.equal((await request(`/availability?service=${service.id}&date=${target.date}`)).data.slots.includes(target.time), false);

  const cancellation = await submit({ kind: "cancel", note: "Plans changed." });
  assert.equal(cancellation.res.status, 201);
  assert.equal(await calendarEvent(), movedEvent);
  assert.equal((await review(proposal.id, "approved")).res.status, 409);
  assert.equal((await review(cancellation.data.id, "declined")).res.status, 200);
  assert.equal((await check()).changeRequest.status, "declined");
  assert.equal((await check()).booking.status, "confirmed");
  const retry = await submit({ kind: "cancel" });
  assert.equal(retry.res.status, 201);
  assert.equal((await review(retry.data.id, "approved")).res.status, 200);
  const cancelled = await check();
  assert.equal(cancelled.changeRequest.status, "approved");
  assert.equal(cancelled.booking.status, "cancelled");
  assert.equal(cancelled.canRequestChange, false);
  const cancelledEvent = await calendarEvent();
  assert.ok(cancelledEvent.includes("STATUS:CANCELLED\r\n"));
  assert.ok(cancelledEvent.includes("SEQUENCE:3\r\n"));
  assert.equal((await submit({ kind: "cancel" })).res.status, 409);
  assert.equal((await request(`/availability?service=${service.id}&date=${target.date}`)).data.slots.includes(target.time), true);
});

test("invoice deposits, payments, sharing and bearer-link privacy", async () => {
  const { id: cancelledId, ...details } = booking;
  const active = await request("/bookings", details, "POST", false, "192.0.2.42");
  assert.equal(active.res.status, 201);
  const settings = {
    ...publicData.settings,
    bankDetails: "Sample Bank\n123456\nTest Studio",
  };
  assert.equal((await request("/settings", settings, "PUT")).res.status, 200);
  assert.equal("bankDetails" in (await request("/public", undefined, undefined, false)).data.settings, false);
  const body = {
    client: "Invoice Client",
    phone: "+628123456789",
    email: "private@example.com",
    description: "Signature glam\nTravel included",
    amount: 650000,
    paid: 100000,
    date: tomorrow(),
    due: tomorrow(7),
    booking_id: active.data.id,
  };
  assert.equal((await request("/invoices", { ...body, booking_id: cancelledId })).res.status, 409);
  assert.equal(
    (await request("/invoices", { ...body, paid: 700000 })).res.status,
    400,
  );
  const created = await request("/invoices", body);
  assert.equal(created.res.status, 201);
  assert.equal((await request("/invoices", body)).res.status, 409);
  const studio = (await request("/studio")).data;
  assert.ok(!studio.invoices.some((i) => i.booking_id === cancelledId));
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
  assert.equal((await request(`/bookings/${body.booking_id}`, { status: "cancelled" }, "PATCH")).res.status, 200);
  const shared = (
    await request("/invoice/" + invoice.token, undefined, undefined, false)
  ).data;
  assert.equal(shared.invoice.paid, 650000);
  assert.equal(shared.payments.length, 2);
  assert.equal(shared.payments.reduce((total, payment) => total + payment.amount, 0), shared.invoice.paid);
  assert.equal(shared.invoice.booking_status, "cancelled");
  assert.equal(shared.invoice.bank_details, null);
  assert.equal(invoice.bank_details, settings.bankDetails);
  assert.equal(shared.settings.timezone, "Asia/Jakarta");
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
  await stopServer();
  await startServer();
  const login = await request("/login", { password: "test-password-only-123" });
  assert.equal(login.res.status, 200);
  cookie = login.res.headers.get("set-cookie").split(";")[0];
  deviceCookie = login.res.headers.getSetCookie().find((c) => c.startsWith("atelier_device=")).split(";")[0];
  const data = (await request("/studio")).data;
  assert.equal(data.invoices.length, 1);
  assert.equal(data.invoices[0].paid, 650000);
  assert.ok(data.invoices[0].shared_at);
  assert.equal(data.payments.length, 2);
  assert.equal(data.expenses.length, 1);
  assert.ok(data.bookings.length >= 2);
});

test("booking links are private, group slots require a quote, stale quotes are rejected and old holds expire", async () => {
  const d = (await request("/public")).data,
    service = d.services[0];
  assert.equal(d.settings.bankDetails, undefined);
  let date, time;
  for (let day = 2; day < 12; day++) {
    const candidate = new Date(d.today + "T12:00:00Z");
    candidate.setUTCDate(candidate.getUTCDate() + day);
    const next = candidate.toISOString().slice(0, 10);
    const slots = (
      await request(`/availability?service=${service.id}&date=${next}`)
    ).data.slots;
    if (slots.length) {
      date = next;
      time = slots[0];
      break;
    }
  }
  const payload = {
    service_id: service.id,
    quoted_price: service.price,
    date,
    time,
    name: "Private status client",
    phone: "08123456789",
    email: "private@example.com",
    notes: "Private notes",
  };
  assert.equal(
    (await request("/bookings", { ...payload, party_size: 9 })).res.status,
    400,
  );
  assert.equal(
    (
      await request("/bookings", {
        ...payload,
        quoted_price: service.price + 1,
      })
    ).res.status,
    409,
  );
  const booked = (await request("/bookings", payload)).data;
  assert.equal(booked.token.length, 48);
  const patokan = "TEST Blue gate";
  const location = await request("/bookings/" + booked.id + "/address", { patokan }, "PATCH");
  assert.equal(location.res.status, 200);
  const studio = (await request("/studio")).data;
  const row = studio.bookings.find((item) => item.id === booked.id);
  assert.deepEqual([row.address, row.maps_url, row.patokan], ["", "", patokan]);
  assert.equal(row.service_id, service.id);
  for (const field of ["token", "created_at", "calendar_sequence", "calendar_modified_at"])
    assert.equal(Object.hasOwn(row, field), false, field);
  let status = (await request("/booking/" + booked.token)).data.booking;
  assert.equal(status.status, "pending");
  assert.equal(status.phone, undefined);
  assert.equal(status.email, undefined);
  assert.equal(status.notes, undefined);
  assert.equal((await request("/booking/" + booked.id)).res.status, 404);
  const changePath = "/booking/" + booked.token + "/change-requests";
  assert.equal((await request(changePath, { kind: "cancel" }, "POST", false)).res.status, 201);
  const paid = 100000;
  const issued = await request("/invoices", {
    booking_id: booked.id, client: payload.name, description: service.name,
    amount: service.price, paid, date: d.today, due: date,
  });
  assert.equal(issued.res.status, 201);
  assert.equal((await request("/invoices/" + issued.data.id + "/share", {})).res.status, 200);
  const { data: { invoices } } = await request("/studio");
  const issuedInvoice = invoices.find((item) => item.id === issued.data.id);
  const invoicePath = "/invoice/" + issuedInvoice.token;
  const readInvoice = async () => {
    const { res, data } = await request(invoicePath, undefined, "GET", false);
    assert.equal(res.status, 200);
    return data;
  };
  const pendingInvoice = await readInvoice();
  assert.equal(pendingInvoice.invoice.booking_status, "pending");
  assert.ok(issuedInvoice.bank_details);
  assert.equal(pendingInvoice.invoice.bank_details, issuedInvoice.bank_details);
  assert.deepEqual(pendingInvoice.payments, [{ amount: paid, date: d.today }]);
  if (testWorker) {
    assert.match(booked.id, /^BK-[A-F0-9]{8}$/);
    runLocalD1(
      "execute", "makeup-with-rien", "--command",
      `UPDATE bookings SET created_at=datetime('now','-25 hours') WHERE id='${booked.id}'`,
    );
  } else {
    const connection = new DatabaseSync(join(dir, "studio.sqlite"));
    connection
      .prepare(
        "UPDATE bookings SET created_at=datetime('now','-25 hours') WHERE id=?",
      )
      .run(booked.id);
    connection.close();
  }
  assert.equal((await readInvoice()).invoice.booking_status,"pending");
  const transaction = (await request("/studio")).data.payments.find(p => p.invoice_id === issued.data.id);
  assert.equal((await request(`/payments/${transaction.id}/void`, { reason:"TEST credit correction" })).res.status,200);
  const expiredInvoice = await readInvoice();
  assert.equal(expiredInvoice.invoice.booking_status,"cancelled");
  assert.equal(expiredInvoice.invoice.bank_details,null);
  status = (await request("/booking/" + booked.token)).data.booking;
  assert.equal(status.status, "cancelled");
  assert.equal((await request("/booking/" + booked.token)).data.changeRequest.status, "closed");
  assert.ok(
    (
      await request(`/availability?service=${service.id}&date=${date}`)
    ).data.slots.includes(time),
  );
});

test("impossible ready-by times explain the constraint without hiding date restrictions", async () => {
  const { settings } = (await request("/studio")).data;
  const service = publicData.services[0];
  const date = tomorrow(70);
  const get = async (ready, day = date, extra = "") =>
    (await request(`/availability?service=${service.id}&date=${day}&party_size=2&ready_by=${ready}${extra}`)).data;
  try {
    assert.equal((await request("/settings", {
      ...settings, hoursStart: "04:00", hoursEnd: "22:00", openDays: [0, 1, 2, 3, 4, 5, 6],
    }, "PUT")).res.status, 200);
    const impossible = await get("04:00");
    assert.deepEqual(impossible.slots, []);
    assert.equal(impossible.reasonCode, "ready_by_too_early");
    assert.match(impossible.reason, /ready-by time.*studio hours/i);
    assert.doesNotMatch(impossible.reason, /nearby date/i);
    assert.equal((await get("07:59")).reasonCode, "ready_by_too_early");
    assert.deepEqual((await get("08:00")).slots, ["04:00"]);
    const feasible = await get("15:00");
    assert.equal(feasible.reasonCode, undefined);
    assert.deepEqual(feasible.slots, Array.from({ length: 15 }, (_, i) =>
      `${String(4 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`));
    const week = await get("04:00", date, "&days=7");
    assert.ok(Object.values(week.days).every((day) => day.reasonCode === "ready_by_too_early"));
    assert.equal((await get("04:00", tomorrow(-1))).reason, "This date has passed.");
    assert.equal((await get("04:00", tomorrow(91))).reasonCode, "ready_by_too_early");
    await request("/blocked-dates", { date });
    assert.deepEqual(await get("04:00"), { slots: [], reason: "The studio is unavailable on this date." });
    await request("/blocked-dates/" + date, {}, "DELETE");
    const weekday = new Date(date + "T12:00:00Z").getUTCDay();
    await request("/settings", { ...settings, openDays: [0, 1, 2, 3, 4, 5, 6].filter((day) => day !== weekday) }, "PUT");
    assert.deepEqual(await get("04:00"), { slots: [], reason: "The studio is closed on this weekday." });
    // The only unconstrained start is midnight, which has already passed today.
    await request("/settings", { ...settings, hoursStart: "00:00", hoursEnd: "04:00", openDays: [0, 1, 2, 3, 4, 5, 6] }, "PUT");
    assert.deepEqual(await get("00:00", todayAtStudio(settings.timezone)), {
      slots: [], reason: "No appointment fits the remaining studio hours today.",
    });
    // A group longer than the whole working day is not caused by its deadline.
    await request("/settings", { ...settings, hoursStart: "09:00", hoursEnd: "12:00", openDays: [0, 1, 2, 3, 4, 5, 6] }, "PUT");
    assert.deepEqual(await get("15:00"), { slots: [], reason: "No times remain for this service. Try a nearby date." });
  } finally {
    await request("/blocked-dates/" + date, {}, "DELETE");
    await request("/settings", settings, "PUT");
  }
});

test("groups reserve two consecutive hours per person and keep addresses private", async () => {
  const service = publicData.services[0],
    date = "2027-01-20";
  const availability = (
    await request(
      `/availability?service=${service.id}&date=${date}&party_size=4&ready_by=17:00`,
    )
  ).data;
  assert.deepEqual(availability.slots, ["09:00"]);
  const created = await request(
    "/bookings",
    {
      service_id: service.id,
      quoted_price: service.price * 4,
      party_size: 4,
      ready_by: "17:00",
      date,
      time: "09:00",
      name: "TEST four guests",
      phone: "+620000000000",
      address: "TEST private venue",
      patokan: "  TEST behind the market  ",
    },
    "POST",
    false,
  );
  assert.equal(created.res.status, 201);
  const status = (await request("/booking/" + created.data.token)).data.booking;
  assert.equal(status.duration, 480);
  assert.equal(status.price, service.price * 4);
  assert.equal(status.party_size, 4);
  assert.equal(status.address, undefined);
  assert.equal(status.patokan, undefined);
  assert.equal(
    (
      await request(
        "/bookings/" + created.data.id,
        deferredBooking,
        "PATCH",
      )
    ).res.status,
    200,
  );
  assert.deepEqual(
    (await request(`/availability?service=${service.id}&date=${date}`)).data
      .slots,
    [],
  );
  for (const ready of ["04:00", "17:00"])
    assert.deepEqual(
      (await request(`/availability?service=${service.id}&date=${date}&party_size=4&ready_by=${ready}`)).data,
      { slots: [], reason: "No times remain for this service. Try a nearby date." },
    );
  assert.equal(
    (
      await request(
        "/bookings/" + created.data.id + "/address",
        { address: "TEST changed venue" },
        "PATCH",
        false,
      )
    ).res.status,
    401,
  );
  assert.equal(
    (
      await request(
        "/bookings/" + created.data.id + "/address",
        { address: "TEST changed venue" },
        "PATCH",
      )
    ).res.status,
    200,
  );
  const studio = (await request("/studio")).data;
  const row = studio.bookings.find((item) => item.id === created.data.id);
  assert.equal(row.address, "TEST changed venue");
  assert.equal(row.patokan, "TEST behind the market");
});
test("public bookings need an address or a Google Maps link", async () => {
  const service = publicData.services[0];
  const date = "2027-01-21";
  const { slots } = (await request(`/availability?service=${service.id}&date=${date}`)).data;
  const payload = {
    service_id: service.id,
    quoted_price: service.price,
    date,
    time: slots[0],
    name: "TEST Map pin",
    phone: "+620000000000",
  };
  const missing = await request("/bookings", { ...payload, address: "   ", patokan: "TEST Landmark" }, "POST", false);
  assert.equal(missing.res.status, 400);
  assert.equal(missing.data.error, "Enter a makeup address or a Google Maps link.");
  for (const maps_url of [
    "javascript:alert(1)",
    "https://maps.app.goo.gl.example.com/pin",
    "https://www.google.co.id.example.com/maps",
    "https://www.google.co.id:8443/maps",
  ]) {
    const invalid = await request("/bookings", { ...payload, maps_url }, "POST", false);
    assert.equal(invalid.res.status, 400);
    assert.equal(invalid.data.error, "Please enter a valid Google Maps link.");
  }
  const maps_url = "https://maps.app.goo.gl/example";
  const created = await request("/bookings", { ...payload, maps_url }, "POST", false);
  assert.equal(created.res.status, 201);
  assert.equal((await request("/booking/" + created.data.token)).data.booking.maps_url, undefined);
  const studio = (await request("/studio")).data;
  const row = studio.bookings.find((item) => item.id === created.data.id);
  assert.equal(row.maps_url, maps_url);
  assert.equal(row.address, "");
  assert.equal(row.price, payload.quoted_price);
  for (const maps_url of [
    "https://www.google.co.id/maps/place/Jakarta",
    "https://google.co.id/maps?q=Jakarta",
    "https://maps.google.co.uk/?q=London",
  ]) {
    const updated = await request("/bookings/" + row.id + "/address", { maps_url }, "PATCH");
    assert.equal(updated.res.status, 200, maps_url);
  }
});
test("payment corrections retain an audit trail and restore the invoice balance", async () => {
  const before = (await request("/studio", undefined, true)).data;
  const payment = before.payments.find((p) => p.invoice_id === invoice.id);
  assert.equal(
    (
      await request(
        "/payments/" + payment.id + "/void",
        {
          reason: "Wrong amount",
        },
        "POST",
        false,
      )
    ).res.status,
    401,
  );
  assert.equal(
    (
      await request(
        "/payments/" + payment.id + "/void",
        { reason: "Wrong amount" },
        "POST",
      )
    ).res.status,
    200,
  );
  assert.equal(
    (
      await request(
        "/payments/" + payment.id + "/void",
        { reason: "Wrong amount" },
        "POST",
      )
    ).res.status,
    404,
  );
  const after = (await request("/studio", undefined, true)).data;
  assert.equal(
    after.invoices.find((i) => i.id === invoice.id).paid,
    before.invoices.find((i) => i.id === invoice.id).paid - payment.amount,
  );
  assert.ok(!after.payments.some((p) => p.id === payment.id));
  assert.equal(
    after.paymentHistory.find((p) => p.id === payment.id).void_reason,
    "Wrong amount",
  );
  assert.ok(after.payments.length > 0);
  assert.deepEqual(after.payments, after.paymentHistory.filter((p) => p.voided_at === null));
  const rejected = await request(`/invoices/${invoice.id}/payment`, { amount: 10000 }, "PATCH");
  assert.equal(rejected.res.status, 409);
  assert.match(rejected.data.error, /cancelled/i);
  const unchanged = (await request("/studio")).data;
  assert.deepEqual(unchanged.paymentHistory, after.paymentHistory);
  assert.equal(unchanged.invoices.find((i) => i.id === invoice.id).paid, after.invoices.find((i) => i.id === invoice.id).paid);
});

test("expense entries can be corrected without losing the selected record", async () => {
  const expense = (await request("/studio", undefined, true)).data.expenses[0];
  const update = {
    ...expense,
    amount: 125000,
    description: "Corrected transport cost",
    date: "2026-10-12",
  };
  assert.equal(
    (await request("/expenses/" + expense.id, update, "PATCH", false)).res
      .status,
    401,
  );
  assert.equal(
    (await request("/expenses/" + expense.id, update, "PATCH", true)).res
      .status,
    200,
  );
  const saved = (await request("/studio", undefined, true)).data.expenses.find(
    (e) => e.id === expense.id,
  );
  assert.equal(saved.amount, 125000);
  assert.equal(saved.date, "2026-10-12");
});

test("catalog upgrades preserve saved bank/schedule settings and customized descriptions or visibility", { skip: testWorker }, async () => {
  const legacy = [
    [
      "Signature soft glam",
      "Occasion",
      650000,
      90,
      "A luminous complexion, softly defined eyes, and a look that feels like you. For celebrations, dinners, and everything in between.",
    ],
    [
      "The bridal experience",
      "Bridal",
      2500000,
      180,
      "Thoughtful, long-wearing bridal artistry for your most meaningful day. Includes a consultation and premium lashes.",
    ],
    [
      "Graduation glow",
      "Occasion",
      550000,
      90,
      "Camera-ready, fresh-faced makeup to celebrate your next chapter. Includes lashes and a finishing touch-up kit.",
    ],
    [
      "Everyday elegance",
      "Everyday",
      400000,
      60,
      "A polished, natural finish that enhances your features. Lightweight skin, a little definition, and effortless confidence.",
    ],
  ];
  for (const customization of ["none", "description", "visibility"]) {
    const fixture = await mkdtemp(join(tmpdir(), "rien-upgrade-"));
    const conn = new DatabaseSync(join(fixture, "studio.sqlite"));
    conn.exec(
      "CREATE TABLE services(id INTEGER PRIMARY KEY,name TEXT,category TEXT,price INTEGER,duration INTEGER,description TEXT,active INTEGER DEFAULT 1); CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT);",
    );
    for (const row of legacy)
      conn
        .prepare(
          "INSERT INTO services(name,category,price,duration,description) VALUES(?,?,?,?,?)",
        )
        .run(...row);
    if (customization === "description")
      conn.exec(
        "UPDATE services SET description='TEST owner inclusion' WHERE id=1",
      );
    if (customization === "visibility")
      conn.exec("UPDATE services SET active=0 WHERE id=1");
    for (const [key, value] of Object.entries({
      phone: "+620000000099",
      bankDetails: "TEST saved bank",
      hoursStart: "10:00",
      hoursEnd: "15:00",
      openDays: [2, 4],
    }))
      conn
        .prepare("INSERT INTO settings VALUES(?,?)")
        .run(key, JSON.stringify(value));
    conn.close();
    let child;
    try {
      child = spawn(process.execPath, ["server.js"], {
        env: { ...process.env, DATA_DIR: fixture, PORT: String(port + 1) },
        stdio: ["ignore", "pipe", "pipe"],
      });
      await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(Error("Upgrade startup timed out")),
          5000,
        );
        child.stdout.on("data", (b) => {
          if (b.toString().includes("serving")) {
            clearTimeout(timer);
            resolve();
          }
        });
        child.once("exit", () => {
          clearTimeout(timer);
          reject(Error("Upgrade exited"));
        });
      });
      const saved = new DatabaseSync(join(fixture, "studio.sqlite"));
      assert.equal(
        JSON.parse(
          saved
            .prepare("SELECT value FROM settings WHERE key='bankDetails'")
            .get().value,
        ),
        "TEST saved bank",
      );
      const visible = await (
        await fetch(`http://127.0.0.1:${port + 1}/api/public`)
      ).json();
      assert.equal(visible.settings.phone, "+620000000099");
      assert.equal(visible.settings.hoursStart, "10:00");
      assert.equal(visible.settings.hoursEnd, "15:00");
      assert.deepEqual(visible.settings.openDays, [2, 4]);
      assert.equal(
        saved.prepare("SELECT count(*) AS n FROM services").get().n,
        customization === "none" ? 26 : 4,
      );
      if (customization === "description")
        assert.equal(
          saved.prepare("SELECT description FROM services WHERE id=1").get()
            .description,
          "TEST owner inclusion",
        );
      if (customization === "visibility")
        assert.equal(
          saved.prepare("SELECT active FROM services WHERE id=1").get().active,
          0,
        );
      saved.close();
    } finally {
      if (child?.exitCode === null) {
        child.kill("SIGTERM");
        await once(child, "exit");
      }
      await rm(fixture, { recursive: true, force: true });
    }
  }
});

test("reapplying D1 migrations preserves saved Studio settings", { skip: !testWorker }, async () => {
  const { settings } = (await request("/studio")).data;
  const saved = {
    timezone: "Asia/Makassar",
    phone: "+620000000099",
    email: "studio@example.test",
    bankDetails: "TEST saved bank",
    hoursStart: "10:00",
    hoursEnd: "15:00",
    openDays: [2, 4],
  };
  assert.equal((await request("/settings", { ...settings, ...saved }, "PUT")).res.status, 200);
  await stopServer();
  runLocalD1("migrations", "apply", "makeup-with-rien");
  await startServer();

  const result = await request("/studio");
  assert.equal(result.res.status, 200);
  for (const [key, value] of Object.entries(saved))
    assert.deepEqual(result.data.settings[key], value, key);
});

test("legacy paid invoices without ledger rows survive the expanded payment schema on restart", { skip: testWorker }, async () => {
  await stopServer();
  const connection = new DatabaseSync(join(dir, "studio.sqlite"));
  connection
    .prepare(
      "INSERT INTO invoices(id,client,email,description,amount,paid,date,due) VALUES(?,?,?,?,?,?,?,?)",
    )
    .run(
      "INV-LEGACY",
      "Legacy client",
      "",
      "Legacy deposit",
      100000,
      50000,
      "2026-10-01",
      "2026-10-10",
    );
  connection.close();
  await startServer();
  const data = (await request("/studio")).data;
  assert.equal(data.invoices.find((i) => i.id === "INV-LEGACY").paid, 50000);
  assert.equal(
    data.payments
      .filter((p) => p.invoice_id === "INV-LEGACY")
      .reduce((sum, p) => sum + p.amount, 0),
    50000,
  );
});

test("login rate limit cannot be bypassed with path case or trailing slash", async () => {
  if (testWorker) {
    // Miniflare resets the 60-second rate limit on wall-clock minute boundaries.
    const untilReset = 60000 - (Date.now() % 60000);
    if (untilReset < 5000) await delay(untilReset + 100);
  }
  const statuses = [];
  for (const path of ["/login", "/Login", "/LOGIN", "/login/", "/lOgIn/"])
    for (let i = 0; i < 5; i++)
      statuses.push((await request(path, { password: "wrong-password" }, "POST", false)).res.status);
  const limited = statuses.indexOf(429);
  assert.ok(limited > 0 && limited <= 20);
  assert.ok(statuses.slice(0, limited).every((status) => status === 401));
  assert.ok(statuses.slice(limited).every((status) => status === 429));
});

test("a device that signed in before is not locked out by failed logins from its shared IP", async () => {
  const login = (password, deviceCookie) =>
    fetch(base + "/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(deviceCookie && { Cookie: deviceCookie }) },
      body: JSON.stringify({ password }),
    });
  const device = deviceCookie;
  let status;
  for (let i = 0; i < 25 && status !== 429; i++)
    status = (await login("wrong-password")).status;
  assert.equal(status, 429);
  const forged = "atelier_device=" + "a".repeat(32) + "." + "b".repeat(64);
  assert.equal((await login("test-password-only-123", forged)).status, 429);
  assert.equal((await login("wrong-password", device)).status, 401);
  const owner = await login("test-password-only-123", device);
  assert.equal(owner.status, 200);
  assert.ok(owner.headers.getSetCookie().some((c) => c.startsWith("atelier_session=") && c.includes("HttpOnly")));
});

test("invoice creation caps booking-linked deadlines and leaves standalone invoices unchanged", async () => {
  const { data: { today, services } } = await request("/studio");
  const service = services.find((item) => item.active && item.duration <= 120);
  let appointment, time;
  for (let offset = 40; offset < 47 && !time; offset++) {
    appointment = addDays(today, offset);
    const { data: { slots } } = await request(`/availability?service=${service.id}&date=${appointment}`);
    time = slots[0];
  }
  assert.ok(time, "No available time for invoice deadline fixture");
  const future = addDays(appointment, 5);
  const h7 = addDays(appointment, -7);
  const nearIssue = addDays(appointment, -2);
  const earlyIssue = addDays(appointment, -30);
  const earlyDue = addDays(appointment, -9);
  const cases = [
    ["inside seven days", true, nearIssue, future, nearIssue],
    ["default inside seven days", true, nearIssue, undefined, nearIssue],
    ["thirty days ahead", true, earlyIssue, future, h7],
    ["default thirty days ahead", true, earlyIssue, undefined, h7],
    ["earlier valid due date", true, earlyIssue, earlyDue, earlyDue],
    ["standalone invoice", false, nearIssue, future, future],
  ];
  for (const [name, linked, date, due, expected] of cases) {
    let bookingId;
    if (linked) {
      const booked = await request("/bookings", {
        service_id: service.id, quoted_price: service.price, date: appointment, time,
        name: "TEST Invoice deadline", phone: "+6200000000", address: "Studio",
      }, "POST", false, "192.0.2.12");
      assert.equal(booked.res.status, 201, name);
      bookingId = booked.data.id;
    }
    const issued = await request("/invoices", {
      booking_id: bookingId, client: "TEST Invoice deadline", description: service.name,
      amount: service.price, date, due,
    });
    assert.equal(issued.res.status, 201, name);
    const { data: { invoices } } = await request("/studio");
    const { token } = invoices.find((item) => item.id === issued.data.id);
    const { data: { invoice } } = await request("/invoice/" + token, undefined, "GET", false);
    assert.equal(invoice.due, expected, name);
    assert.equal(invoice.date, date, name);
    assert.equal(invoice.appointment_date, linked ? appointment : null, name);
  }
});

test("approved reschedules cap unpaid invoice deadlines without overwriting valid due dates", async () => {
  const { data: { today, services } } = await request("/studio");
  const service = services.find((item) => item.active && item.duration <= 120);
  async function findSlot(start) {
    for (let index = start; index < start + 6; index++) {
      const date = addDays(today, index);
      const { data } = await request(`/availability?service=${service.id}&date=${date}`);
      if (data.slots.length > 1) return { date, times: data.slots };
    }
    assert.fail("No available time for invoice reschedule fixture");
  }
  const original = await findSlot(55);
  const issueDate = addDays(today, 25);
  const due = addDays(today, 47);
  const booked = await request("/bookings", {
    service_id: service.id, quoted_price: service.price, date: original.date, time: original.times[0],
    name: "TEST Rescheduled invoice", phone: "+6200000000", address: "Studio",
  }, "POST", false, "192.0.2.11");
  assert.equal(booked.res.status, 201);
  const { id, token } = booked.data;
  const paid = Math.floor(service.price / 2);
  const issued = await request("/invoices", {
    booking_id: id, client: "TEST Rescheduled invoice", description: service.name,
    amount: service.price, paid, date: issueDate, due,
  });
  assert.equal(issued.res.status, 201);
  const { data: { invoices } } = await request("/studio");
  const invoiceLink = "/invoice/" + invoices.find((item) => item.id === issued.data.id).token;
  const readInvoice = async () => (await request(invoiceLink, undefined, "GET", false)).data.invoice;
  assert.equal((await readInvoice()).due, due);
  const later = await findSlot(66);
  const earlier = await findSlot(35);
  const beforeIssue = await findSlot(13);
  const cases = [
    ["time-only move", original.date, original.times[1], due],
    ["later move", later.date, later.times[0], due],
    ["earlier move after issue", earlier.date, earlier.times[0], addDays(earlier.date, -7)],
    ["earlier move before issue", beforeIssue.date, beforeIssue.times[0], issueDate],
  ];
  const deadlines = {};
  for (const [name, date, time] of cases) {
    const before = await readInvoice();
    const change = await request(`/booking/${token}/change-requests`, {
      kind: "reschedule", date, time,
    }, "POST", false);
    assert.equal(change.res.status, 201);
    assert.equal((await readInvoice()).due, before.due);
    assert.equal((await request(`/bookings/${id}/change-requests/${change.data.id}`, {
      status: "approved",
    }, "PATCH")).res.status, 200);
    const updated = await readInvoice();
    assert.deepEqual([updated.appointment_date, updated.appointment_time], [date, time]);
    assert.equal(updated.date, issueDate);
    assert.equal(updated.paid, paid);
    deadlines[name] = updated.due;
  }
  assert.deepEqual(deadlines, Object.fromEntries(cases.map(([name, , , expected]) => [name, expected])));
});

test("Studio transport quotes create and sync one invoice without changing recorded payments", async () => {
  const { data: { services, settings, today } } = await request("/studio");
  const packages = services.filter((s) => s.active && s.duration === 120);
  const [initial, replacement] = packages;
  let date, time;
  for (let offset = 70; offset < 77 && !time; offset++) {
    date = addDays(today, offset);
    time = (await request(`/availability?service=${replacement.id}&date=${date}&party_size=2`)).data.slots[0];
  }
  assert.ok(time);
  const details = {
    service_id: initial.id, quoted_price: initial.price, date, time,
    name: "TEST Studio transport", phone: "+620000000000", address: "Studio",
  };
  assert.equal((await request("/studio/bookings", details, "POST", false, "192.0.2.40")).res.status, 401);
  assert.equal((await request("/studio/bookings", { ...details, transport_fee: -1 })).res.status, 400);
  const created = await request("/studio/bookings", { ...details, transport_fee: 35000 });
  assert.equal(created.res.status, 201);
  const readStudio = async () => (await request("/studio")).data;
  let snapshot = await readStudio();
  const linked = snapshot.invoices.find((i) => i.booking_id === created.data.id);
  assert.equal(linked.id, created.data.invoice_id);
  assert.equal(linked.amount, initial.price + 35000);
  assert.equal(linked.paid, 0);
  assert.equal(linked.date, today);
  assert.equal(linked.due, addDays(date, -7));
  assert.equal(linked.bank_details, settings.bankDetails);
  const edit = `/studio/bookings/${created.data.id}`;
  assert.equal((await request(edit, { service_id: replacement.id, party_size: 2 }, "PATCH")).res.status, 400);
  const edited = await request(edit, {
    service_id: replacement.id, party_size: 2, ready_by: "23:00",
    transport_fee: 50000, address: "New makeup address",
  }, "PATCH");
  assert.equal(edited.res.status, 200);
  const clientInvoice = async () => (await request("/invoice/" + linked.token, undefined, "GET", false)).data.invoice;
  let current = await clientInvoice();
  assert.equal(current.description, replacement.name + " · 2 people");
  assert.equal(current.amount, replacement.price * 2 + 50000);
  assert.equal(current.transport_fee, 50000);
  assert.equal(current.appointment_address, "New makeup address");
  assert.equal((await request(`/invoices/${linked.id}/payment`, { amount: 10000 }, "PATCH")).res.status, 200);
  const locked = await request(edit, { transport_fee: 0 }, "PATCH");
  assert.equal(locked.res.status, 409);
  assert.match(locked.data.error, /after a payment is recorded/);
  snapshot = await readStudio();
  const payment = snapshot.payments.find((p) => p.invoice_id === linked.id);
  assert.equal((await request(`/payments/${payment.id}/void`, { reason: "Test correction" })).res.status, 200);
  assert.equal((await request(edit, { party_size: 1 }, "PATCH")).res.status, 409);
  assert.equal(snapshot.invoices.filter((i) => i.booking_id === created.data.id).length, 1);
  assert.equal((await request(`/bookings/${created.data.id}`, { status: "cancelled" }, "PATCH")).res.status, 200);
  current = await clientInvoice();
  assert.equal(current.amount, replacement.price * 2 + 50000);
  assert.equal(current.booking_status, "cancelled");
  assert.equal(current.bank_details, null);

  const publicRequest = await request("/bookings", { ...details, transport_fee: 1 }, "POST", false, "192.0.2.41");
  assert.equal(publicRequest.res.status, 201);
  const publicId = publicRequest.data.id;
  snapshot = await readStudio();
  assert.equal(snapshot.bookings.find((b) => b.id === publicId).transport_fee, null);
  assert.equal(snapshot.invoices.some((i) => i.booking_id === publicId), false);
  assert.equal((await request(`/studio/bookings/${publicId}`, { transport_fee: 23000 }, "PATCH")).res.status, 200);
  assert.equal((await readStudio()).invoices.some((i) => i.booking_id === publicId), false);
  assert.equal((await request(`/bookings/${publicId}`, { ...deferredBooking, date, time }, "PATCH")).res.status, 200);
  const publicInvoice = (await readStudio()).invoices.find((i) => i.booking_id === publicId);
  assert.equal(publicInvoice.amount, initial.price + 23000);
  assert.equal(publicInvoice.booking_status, "confirmed");
});

test("transport edits leave invoices without tracked transport unchanged", async () => {
  const { data: { services, today } } = await request("/studio");
  const service = services.find((item) => item.active);
  let date, time;
  for (let offset = 77; offset < 84 && !time; offset++) {
    date = addDays(today, offset);
    time = (await request(`/availability?service=${service.id}&date=${date}`)).data.slots[0];
  }
  assert.ok(time);
  const name = "TEST Negotiated rate";
  const booked = await request("/bookings", {
    service_id: service.id, quoted_price: service.price, date, time, name,
    phone: "+620000000000", address: "Studio",
  }, "POST", false, "192.0.2.42");
  assert.equal(booked.res.status, 201);
  const bookingId = booked.data.id;
  const basePrice = service.price - 50000;
  const description = "Makeup and a negotiated styling package";
  const billed = await request("/invoices", {
    booking_id: bookingId, client: name, description, amount: basePrice, date: today, due: date,
  });
  assert.equal(billed.res.status, 201);
  const { data: { invoices } } = await request("/studio");
  const { token } = invoices.find((i) => i.id === billed.data.id);
  const edit = (transport_fee) => request(`/studio/bookings/${bookingId}`, { transport_fee }, "PATCH");
  const read = async () => (await request(`/invoice/${token}`, undefined, "GET", false)).data.invoice;
  assert.equal((await edit(35000)).res.status, 200);
  const pending = await read();
  assert.deepEqual([pending.amount, pending.description, pending.transport_fee], [basePrice, description, null]);
  assert.equal((await request(`/bookings/${bookingId}`, { ...deferredBooking, date, time }, "PATCH")).res.status, 200);
  for (const fee of [65000, 0]) {
    assert.equal((await edit(fee)).res.status, 200);
    const invoice = await read();
    assert.deepEqual([invoice.id, invoice.amount, invoice.description, invoice.transport_fee],
      [billed.data.id, basePrice, description, null]);
    const { data: { bookings } } = await request("/studio");
    assert.equal(bookings.find((b) => b.id === bookingId).transport_fee, fee);
  }
});

test("Studio confirms and edits off-grid bookings using the actual makeup interval and buffer", async () => {
  const { data: { services, today, settings, bookings: existingBookings, blockedDates } } = await request("/studio");
  const service = services.find((item) => item.active && item.duration === 120);
  const occupiedDates = new Set([...blockedDates, ...existingBookings.map((booking) => booking.date)]);
  let date = addDays(today, 81);
  while (occupiedDates.has(date)) date = addDays(date, 1);
  const { hoursStart, hoursEnd, openDays, bufferMinutes } = settings;
  const details = {
    service_id: service.id, quoted_price: service.price, date,
    name: "TEST Ready by", phone: "+620000000000", address: "Studio",
  };
  const book = (time, ready_by) => request("/studio/bookings", { ...details, time, ready_by });
  const slots = async () => (await request(`/availability?service=${service.id}&date=${date}`, undefined, "GET", false)).data.slots;
  assert.equal((await request("/settings", {
    hoursStart: "04:00", hoursEnd: "20:00", openDays: [0, 1, 2, 3, 4, 5, 6], bufferMinutes: 15,
  }, "PATCH")).res.status, 200);
  try {
    assert.equal((await book("06:15", "06:15")).res.status, 400);
    assert.equal((await book("03:59", "07:15")).res.status, 409);
    assert.equal((await book("19:30", "20:01")).res.status, 409);
    assert.equal((await request("/bookings", {
      ...details, time: "06:00", ready_by: "07:15",
    }, "POST", false, "192.0.2.95")).res.status, 400);
    const created = await book("06:15", "07:15");
    assert.equal(created.res.status, 201, JSON.stringify(created.data));
    const { id } = created.data;
    assert.ok((await slots()).includes("07:00"), "pending doesn't block");
    assert.equal((await request(`/bookings/${id}`, deferredBooking, "PATCH")).res.status, 200);
    assert.ok(!(await slots()).includes("07:00"));
    assert.ok((await slots()).includes("07:30"), "exact buffer boundary is available");
    const edit = (time, ready_by) => request(`/studio/bookings/${id}`, { time, ready_by }, "PATCH");
    assert.equal((await edit("05:15", "08:28")).res.status, 200);
    assert.ok(!(await slots()).includes("08:30"));
    assert.ok((await slots()).includes("09:00"));
    assert.equal((await book("08:42", "09:00")).res.status, 409);
    const neighbor = await book("08:43", "09:00");
    assert.equal(neighbor.res.status, 201);
    assert.equal((await request(`/bookings/${neighbor.data.id}`, deferredBooking, "PATCH")).res.status, 200);
    assert.equal((await edit("05:15", "08:29")).res.status, 409);
    const { data: { bookings, invoices } } = await request("/studio");
    const saved = bookings.find((item) => item.id === id);
    assert.deepEqual([saved.time, saved.ready_by, saved.duration], ["05:15", "08:28", 193]);
    const invoice = invoices.find((item) => item.booking_id === id);
    assert.deepEqual([invoice.amount, invoice.due], [service.price, addDays(date, -7)]);
    assert.equal((await request(`/studio/bookings/${id}`, { service_id: service.id, party_size: 1 }, "PATCH")).res.status, 200);
    const unchanged = (await request("/studio")).data.bookings.find((item) => item.id === id);
    assert.deepEqual([unchanged.time, unchanged.ready_by, unchanged.duration], ["05:15", "08:28", 193]);

    const replacement = services.find((item) => item.active && item.duration === 120 && item.price !== service.price);
    const packageOnly = await request(`/studio/bookings/${id}`, { service_id: replacement.id }, "PATCH");
    assert.equal(packageOnly.res.status, 200, JSON.stringify(packageOnly.data));
    const updated = (await request("/studio")).data;
    const repriced = updated.bookings.find((item) => item.id === id);
    assert.deepEqual(
      [repriced.service_id, repriced.time, repriced.ready_by, repriced.duration],
      [replacement.id, "06:28", "08:28", 120],
    );
    assert.equal(updated.invoices.find((item) => item.id === invoice.id).amount, replacement.price);
    assert.ok(!(await slots()).includes("08:00"), "the revised interval still blocks the public schedule");
    assert.ok((await slots()).includes("04:00"));

    const early = await book("04:00", "04:14");
    assert.equal(early.res.status, 201);
    const earlyPath = `/bookings/${early.data.id}`;
    assert.equal((await request(earlyPath, deferredBooking, "PATCH")).res.status, 200);
    const groupEdit = () => request(`/studio/bookings/${id}`, { party_size: 2 }, "PATCH");
    assert.equal((await groupEdit()).res.status, 409, "the new start must leave the usual buffer");
    assert.equal((await request(earlyPath, { status: "cancelled" }, "PATCH")).res.status, 200);
    assert.equal((await groupEdit()).res.status, 200);
    const group = (await request("/studio")).data.bookings.find((item) => item.id === id);
    assert.deepEqual([group.party_size, group.time, group.ready_by, group.duration], [2, "04:28", "08:28", 240]);
    assert.ok(!(await slots()).includes("04:00"), "the extra person blocks the earlier interval");
  } finally {
    await request("/settings", { hoursStart, hoursEnd, openDays, bufferMinutes }, "PATCH");
  }
});

test("Studio can invoice a completed booking that has no invoice without changing its schedule", async () => {
  const { data: { services, today } } = await request("/studio");
  const service = services.find((item) => item.active);
  let date, time;
  for (let offset = 100; offset <= 106 && !time; offset++) {
    date = addDays(today, offset);
    time = (await request(`/availability?service=${service.id}&date=${date}`)).data.slots[0];
  }
  assert.ok(time);
  const booked = await request("/bookings", {
    service_id: service.id, quoted_price: service.price, date, time,
    name: "TEST Completed without invoice", phone: "+620000000000", address: "Studio",
  }, "POST", false, "192.0.2.43");
  assert.equal(booked.res.status, 201);
  const id = booked.data.id;
  assert.equal((await request(`/bookings/${id}`, { status: "completed" }, "PATCH")).res.status, 409);
  assert.equal((await request(`/bookings/${id}`, deferredBooking, "PATCH")).res.status, 200);
  assert.equal((await request(`/bookings/${id}`, { status: "completed" }, "PATCH")).res.status, 200);
  const read = async () => (await request("/studio")).data.invoices.filter((i) => i.booking_id === id);
  assert.equal((await read()).length, 0);
  const edit = (body) => request(`/studio/bookings/${id}`, body, "PATCH");
  assert.equal((await edit({ party_size: 2, ready_by: time, transport_fee: 25000 })).res.status, 400);
  assert.equal((await edit({ transport_fee: 25000 })).res.status, 200);
  const [invoice] = await read();
  assert.deepEqual([invoice.amount, invoice.transport_fee, invoice.booking_status, invoice.appointment_date, invoice.appointment_time],
    [service.price + 25000, 25000, "completed", date, time]);
  assert.equal((await edit({ transport_fee: 50000 })).res.status, 200);
  assert.deepEqual((await read()).map((i) => [i.id, i.amount, i.transport_fee]),
    [[invoice.id, service.price + 50000, 50000]]);
  const replacement = services.find((item) => item.active && item.id !== service.id && item.duration === service.duration);
  assert.ok(replacement);
  assert.equal((await edit({ service_id: replacement.id })).res.status, 200);
  const newTotal = replacement.price + 50000;
  assert.deepEqual((await read()).map((i) => [i.id, i.description, i.amount, i.appointment_date, i.appointment_time]),
    [[invoice.id, replacement.name, newTotal, date, time]]);
  assert.equal((await request(`/invoices/${invoice.id}/payment`, { amount: newTotal }, "PATCH")).res.status, 200);
  const paidEdit = await edit({ transport_fee: 75000 });
  assert.equal(paidEdit.res.status, 409);
  assert.match(paidEdit.data.error, /after a payment is recorded/);
  assert.deepEqual((await read()).map((i) => [i.id, i.paid]), [[invoice.id, newTotal]]);
});

test("duration changes to completed bookings today and later cannot overlap another appointment", async () => {
  const { data: { services, today, settings } } = await request("/studio");
  const service = services.find((item) => item.active && item.duration === 120);
  const execute = (sql) => {
    if (testWorker) {
      runLocalD1("execute", "makeup-with-rien", "--command", sql);
    } else {
      const db = new DatabaseSync(join(dir, "studio.sqlite"));
      try { db.exec(sql); } finally { db.close(); }
    }
  };
  const studioHours = { hoursStart: "00:00", hoursEnd: "22:00", openDays: [0, 1, 2, 3, 4, 5, 6] };
  assert.equal((await request("/settings", studioHours, "PATCH")).res.status, 200);
  try {
    for (const [index, date] of [today, addDays(today, 3)].entries()) {
      const id = `BK-DURATION-${index}`;
      const other = `BK-OTHER-${index}`;
      execute(`
        INSERT INTO bookings (id, service_id, service_name, price, duration, date, time, name, phone, email, notes, status, token)
        VALUES ('${id}', ${service.id}, 'Makeup', ${service.price}, 120, '${date}', '00:00', 'TEST Duration', '', '', '', 'completed', '${id}'),
               ('${other}', ${service.id}, 'Makeup', ${service.price}, 120, '${date}', '03:00', 'TEST Other', '', '', '', 'confirmed', '${other}');
      `);
      const edit = () => request(`/studio/bookings/${id}`, { party_size: 2, ready_by: "06:00" }, "PATCH");
      const refused = await edit();
      assert.equal(refused.res.status, 409);
      assert.match(refused.data.error, /do not fit the current appointment time/);
      execute(`UPDATE bookings SET time='05:00' WHERE id='${other}';`);
      assert.equal((await edit()).res.status, 200);
      execute(`DELETE FROM bookings WHERE id IN ('${id}', '${other}');`);
    }
  } finally {
    const { hoursStart, hoursEnd, openDays } = settings;
    await request("/settings", { hoursStart, hoursEnd, openDays }, "PATCH");
  }
});

test("Studio timing corrections allow elapsed appointments but still enforce hours, conflicts and buffer", async () => {
  const { data: { services, today, settings } } = await request("/studio");
  const service = services.find((item) => item.active && item.duration === 120);
  const execute = (sql) => {
    if (testWorker) {
      runLocalD1("execute", "makeup-with-rien", "--command", sql);
    } else {
      const db = new DatabaseSync(join(dir, "studio.sqlite"));
      try { db.exec(sql); } finally { db.close(); }
    }
  };
  const { hoursStart, hoursEnd, openDays, bufferMinutes } = settings;
  assert.equal((await request("/settings", {
    hoursStart: "00:00", hoursEnd: "22:00", openDays: [0, 1, 2, 3, 4, 5, 6], bufferMinutes: 15,
  }, "PATCH")).res.status, 200);
  try {
    for (const [offset, status] of [[-4, "confirmed"], [-3, "completed"], [0, "completed"], [91, "completed"]]) {
      const date = addDays(today, offset);
      const id = `BK-CORRECTION-${offset}`;
      const other = `BK-CORRECTION-OTHER-${offset}`;
      execute(`
        INSERT INTO bookings (id, service_id, service_name, price, duration, date, time, name, phone, email, notes, status, token)
        VALUES ('${id}', ${service.id}, 'Makeup', ${service.price}, 120, '${date}', '00:00', 'TEST Correction', '', '', '', '${status}', '${id}'),
               ('${other}', ${service.id}, 'Makeup', ${service.price}, 120, '${date}', '03:00', 'TEST Other', '', '', '', 'confirmed', '${other}');
      `);
      try {
        const edit = (time, ready_by) => request(`/studio/bookings/${id}`, { time, ready_by }, "PATCH");
        assert.equal((await edit("20:00", "22:01")).res.status, 409, String(offset));
        assert.equal((await edit("00:00", "02:46")).res.status, 409, String(offset));
        assert.equal((await edit("00:00", "02:45")).res.status, 200, String(offset));
        const { data: { bookings } } = await request("/studio");
        assert.equal(bookings.find((booking) => booking.id === id).duration, 165);
        if (offset < 0) {
          const { data } = await request(`/availability?service=${service.id}&date=${date}`, undefined, "GET", false);
          assert.deepEqual(data.slots, []);
        } else if (offset > 0) {
          const { data } = await request(`/availability?service=${service.id}&date=${date}`, undefined, "GET", false);
          assert.equal(data.slots[0], "05:30");
        }
      } finally {
        execute(`DELETE FROM bookings WHERE id IN ('${id}', '${other}');`);
      }
    }
  } finally {
    await request("/settings", { hoursStart, hoursEnd, openDays, bufferMinutes }, "PATCH");
  }
});

test("only the owner can permanently delete a booking and its linked financial records", async () => {
  const service = publicData.services[0];
  const range = await Promise.all([75, 76, 77, 78, 79, 80, 81].map(async (days) => {
    const date = tomorrow(days);
    const { data } = await request(`/availability?service=${service.id}&date=${date}`, undefined, "GET", false);
    return { date, time: data.slots?.[0] };
  }));
  assert.ok(range.filter(({ time }) => time).length >= 2);
  const before = (await request("/studio")).data;
  for (const [slot, paid] of range.filter(({ time }) => time).slice(0, 2).map((slot, i) => [slot, i * 100000])) {
    const name = "TEST Delete " + paid;
    const booked = await request("/bookings", {
      ...slot, name, phone: "+628123456789", address: "TEST Studio", service_id: service.id, quoted_price: service.price,
    }, "POST", false, "192.0.2.42");
    assert.equal(booked.res.status, 201, JSON.stringify(booked.data));
    const { id, token } = booked.data;
    const path = "/bookings/" + id;
    const clientPath = "/booking/" + token;
    const change = await request(clientPath + "/change-requests", { kind: "cancel" }, "POST", false, "192.0.2.42");
    assert.equal(change.res.status, 201);
    const issued = await request("/invoices", {
      booking_id: id, client: name, description: service.name,
      amount: service.price, paid, date: before.today, due: slot.date,
    });
    assert.equal(issued.res.status, 201);
    const invoiceId = issued.data.id;
    assert.equal((await request("/invoices/" + invoiceId + "/cancel", { releaseSchedule: true })).res.status, 404);
    assert.equal((await request("/invoices/" + invoiceId + "/share", {})).res.status, 200);
    const linked = (await request("/studio")).data.invoices.find((i) => i.id === invoiceId);
    const body = { expectedPaid: paid, expectedPaymentCount: paid ? 1 : 0 };
    assert.equal((await request(path, body, "DELETE", false)).res.status, 401);
    assert.equal((await request(path, {}, "DELETE")).res.status, 400);
    const crossOrigin = await fetch(base + "/api" + path, {
      method: "DELETE",
      headers: { Cookie: cookie, Origin: "https://example.test", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(crossOrigin.status, 403);
    if (paid) {
      assert.equal((await request(path, { expectedPaid: 0, expectedPaymentCount: 0 }, "DELETE")).res.status, 409);
      assert.equal((await request(path, { ...body, expectedPaymentCount: 0 }, "DELETE")).res.status, 409);
      const unchanged = (await request("/studio")).data;
      assert.ok(unchanged.bookings.some((b) => b.id === id && b.changeRequest?.id === change.data.id));
      assert.ok(unchanged.payments.some((p) => p.invoice_id === invoiceId && p.amount === paid));
    }
    assert.equal((await request(path, body, "DELETE")).res.status, 200);
    assert.equal((await request(path, body, "DELETE")).res.status, 404);
    assert.equal((await request(clientPath, undefined, "GET", false)).res.status, 404);
    assert.equal((await request("/invoice/" + linked.token, undefined, "GET", false)).res.status, 404);
    assert.equal((await request(path + "/change-requests/" + change.data.id, { status: "approved" }, "PATCH")).res.status, 404);
    const after = (await request("/studio")).data;
    assert.ok(!after.bookings.some((b) => b.id === id));
    assert.ok(!after.invoices.some((i) => i.id === invoiceId));
    assert.deepEqual(after.payments, before.payments);
    assert.deepEqual(after.paymentHistory, before.paymentHistory);
  }
});

test("collaboration billing uses agreed fees and only a shoot holds availability", async () => {
  const { data: before } = await request("/studio");
  const service = before.services.find((item) => item.active && item.duration <= 120);
  let date = addDays(before.today, 180);
  while (!before.settings.openDays.includes(new Date(date).getUTCDay())) date = addDays(date, 1);
  const posting = addDays(date, 7);
  const slots = async (day) => (await request(`/availability?service=${service.id}&date=${day}`)).data.slots;
  const available = await slots(date);
  const postingSlots = await slots(posting);
  assert.ok(available.length > 3 && postingSlots.length);
  const shoot = { date, start: available[0], end: available[2] };
  const collaboration = {
    brand: "TEST brand", contact: "Billing team", po: "PO-123", privateNote: "never share",
    issuerAddress: "Studio Example\nJakarta",
    paymentTerms: "Agreed payment terms.\nSecond line.",
    items: [{ description: "Makeup", amount: 500000 }, { description: "Video", amount: 750000 }],
    deduction: { label: "Agreed withholding", amount: 50000 },
  };
  const body = {
    client: "TEST Agency", email: "private@example.test", phone: "+6200000000",
    date: before.today, due: addDays(posting, 30), amount: 123, collaboration, shoot, posting_date: posting,
  };
  for (const patch of [
    { booking_id: "fake" }, { paid: 1200001 }, { shoot: { ...shoot, end: shoot.start } },
    { collaboration: { ...collaboration, items: [] } },
    { collaboration: { ...collaboration, issuerAddress: "x".repeat(301) } },
    { collaboration: { ...collaboration, paymentTerms: "x".repeat(601) } },
    { collaboration: { ...collaboration, items: [{ description: "Video", amount: -1 }] } },
    { collaboration: { ...collaboration, deduction: { label: "Too much", amount: 1250000 } } },
  ]) assert.equal((await request("/invoices", { ...body, ...patch })).res.status, 400);

  const issued = await request("/invoices", body);
  assert.equal(issued.res.status, 201, JSON.stringify(issued.data));
  assert.equal((await request("/invoices", body)).res.status, 409);
  const { data: studio } = await request("/studio");
  assert.equal(studio.invoices.length, before.invoices.length + 1);
  assert.equal(studio.bookings.length, before.bookings.length);
  const bill = studio.invoices.find((i) => i.id === issued.data.id);
  assert.deepEqual(bill.shoot, shoot);
  assert.equal(bill.posting_date, posting);
  assert.equal(bill.amount, 1200000);
  assert.equal(bill.due, body.due);
  assert.equal(bill.booking_id, null);
  assert.ok(!(await slots(date)).includes(shoot.start));
  assert.deepEqual(await slots(posting), postingSlots);
  const pub = async () => (await request("/invoice/" + bill.token, undefined, "GET", false)).data.invoice;
  const shared = await pub();
  for (const key of ["shoot", "shoot_date", "shoot_time", "shoot_duration", "posting_date", "email", "phone"])
    assert.equal(Object.hasOwn(shared, key), false, key);
  assert.equal(shared.collaboration.privateNote, undefined);
  assert.equal(shared.collaboration.po, collaboration.po);
  assert.equal(shared.collaboration.issuerAddress, collaboration.issuerAddress);
  assert.equal(shared.collaboration.paymentTerms, collaboration.paymentTerms);
  assert.deepEqual(shared.collaboration.items, collaboration.items);
  assert.deepEqual(shared.collaboration.deduction, collaboration.deduction);
  const path = "/invoices/" + bill.id;
  assert.equal((await request(path + "/shoot", { shoot: null }, "PATCH", false)).res.status, 401);
  assert.equal((await request(path + "/shoot", { shoot: { ...shoot, start: available[1] } }, "PATCH")).res.status, 200);
  assert.equal((await request(path + "/shoot", { shoot: null }, "PATCH")).res.status, 200);
  assert.deepEqual(await slots(date), available);
  assert.deepEqual(await pub(), shared);
  assert.equal((await request(path + "/payment", { amount: bill.amount, date: before.today }, "PATCH")).res.status, 200);
  assert.equal((await pub()).paid, bill.amount);
  assert.equal((await request(path + "/cancel", {})).res.status, 409);
  const single = await request("/invoices", {
    ...body, shoot: null, collaboration: { brand: "TEST", items: [{ description: "Makeup + video", amount: 800000 }] },
  });
  assert.equal(single.res.status, 201);
  const pkg = (await request("/studio")).data.invoices.find((i) => i.id === single.data.id);
  assert.equal(pkg.amount, 800000);
  assert.equal(pkg.collaboration.deduction, null);
  assert.equal(pkg.collaboration.issuerAddress, "");
  assert.equal(pkg.collaboration.paymentTerms, "");
  assert.deepEqual(await slots(posting), postingSlots);
  const pkgPath = "/invoices/" + pkg.id;
  assert.equal((await request(pkgPath + "/payment", { amount: 100 }, "PATCH")).res.status, 200);
  assert.equal((await request(pkgPath + "/cancel", { releaseSchedule: true })).res.status, 409);
  const paid = (await request("/studio")).data;
  assert.equal(paid.invoices.find((i) => i.id === pkg.id).posting_date, posting);
  const payment = paid.payments.find((p) => p.invoice_id === pkg.id);
  assert.equal((await request("/payments/" + payment.id + "/void", { reason: "TEST correction" })).res.status, 200);
  assert.equal((await request(pkgPath + "/cancel", {})).res.status, 200);
  const cancelled = (await request("/studio")).data;
  assert.equal(cancelled.paymentHistory.find((p) => p.id === payment.id).void_reason, "TEST correction");
  assert.equal(cancelled.invoices.find((i) => i.id === bill.id).paid, bill.amount);
});

test("brand revisions, owner PDFs and duplicate refunds stay separate from the client receipt", async () => {
  const { today } = (await request("/studio")).data;
  const profile = {id:"test-brand", name:"TEST Agency", npwp:"0000000000000000", finance:"TEST finance"};
  assert.equal((await request("/studio/tools/brands",{revision:0,value:[profile]},"PUT")).res.status,200);
  const data = { client:profile.name, date:today,due:addDays(today,10),collaboration:{
    brand:"TEST",brandId:profile.id,issuer:"TEST Provider",contract:"TEST-SPK",contractDate:today,
    items:[{ description:"TEST job",amount:500000 }],
  }};
  const { id } = (await request("/invoices",data)).data;
  const path = "/invoices/"+id;
  const ledger = "/studio"+path;
  assert.equal((await request(path,{...data,client:"TEST Revised"},"PATCH")).res.status,200);
  const {invoices} = (await request("/studio")).data;
  const bill = invoices.find(i => i.id === id);
  assert.equal((await request(ledger,undefined,"GET",false)).res.status,401);
  const snapshot = (await request(ledger)).data.activity.find(a => a.event === "Previous invoice");
  assert.equal(snapshot.detail.client,profile.name);
  assert.equal(snapshot.detail.collaboration.contract,"TEST-SPK");
  assert.ok(!JSON.stringify(snapshot).includes(bill.token));
  const file = Buffer.from("%PDF-1.7\nTEST only\n%%EOF");
  const upload = await fetch(base+"/api"+ledger+"/files",{method:"POST",body:file,
    headers:{Cookie:cookie,"Content-Type":"application/pdf","Document-Kind":"PO"}});
  assert.equal(upload.status,201);
  assert.equal((await request(path,{expectedPaid:0,expectedPaymentCount:0},"DELETE")).res.status,409);
  const { files, activity } = (await request(ledger)).data;
  assert.equal(activity[0].event,"PO archived");
  const filePath = base+"/api"+ledger+"/files/"+files[0].id;
  assert.equal((await fetch(filePath)).status,401);
  assert.deepEqual(Buffer.from(await (await fetch(filePath,{headers:{Cookie:cookie}})).arrayBuffer()),file);
  assert.equal((await request(path+"/payment",{amount:500000,date:today},"PATCH")).res.status,200);
  const refund = () => request(ledger+"/refunds",{date:today,amount:100000,expectedRefunded:0,reason:"TEST private refund"});
  assert.deepEqual((await Promise.all([refund(),refund()])).map(r=>r.res.status).sort(),[201,409]);
  const after = (await request("/studio")).data;
  const payment = after.payments.find(p=>p.invoice_id===id);
  assert.equal((await request(`/payments/${payment.id}/void`,{reason:"TEST correction"})).res.status,409);
  const shared = (await request("/invoice/"+bill.token,undefined,"GET",false)).data;
  assert.deepEqual([shared.invoice.paid,shared.refunded,shared.receipts[0].amount],[500000,100000,500000]);
  assert.doesNotMatch(JSON.stringify(shared),/TEST private refund|TEST finance|test-brand/);
});

test("brand tax details protect NPWPs and late tax references cannot change the ledger", async () => {
  const { today } = (await request("/studio")).data;
  const collaboration = {
    brand:"TEST Brand", pph21:"gross", items:[{ description:"Makeup", quantity:2, unitAmount:1500000 }],
    tax:{ clientNpwp:"01.234.567.8-901.234", issuerNpwp:"0012345678901235", dpp:2750000, ppn:330000 },
    taxRefs:{ faktur:"TEST-0001", fakturDate:today },
  };
  const body = { client:"TEST Company", date:today, due:addDays(today,30), collaboration };
  for (const patch of [
    { tax:{ issuerNpwp:"INVALID" } }, { tax:{ dpp:20, ppn:-5 } }, { tax:{ dpp:10 } },
    { tax:{ dpp:10, ppn:1.5 } }, { tax:{ dpp:10, ppn:1000000000 } },
    { taxRefs:{ faktur:"TEST" } }, { taxRefs:{ buktiPotong:"TEST", buktiPotongDate:"2026-02-30" } },
  ]) assert.equal((await request("/invoices", { ...body, collaboration:{ ...collaboration, ...patch } })).res.status,400);
  const created = await request("/invoices",body);
  assert.equal(created.res.status,201,JSON.stringify(created.data));
  const id = created.data.id;
  const invoice = (await request("/studio")).data.invoices.find(row => row.id === id);
  assert.equal(invoice.amount,3255000);
  assert.equal(invoice.collaboration.tax.clientNpwp,"012345678901234");
  const shared = async () => (await request("/invoice/" + invoice.token,undefined,"GET",false)).data;
  const publicData = await shared();
  assert.doesNotMatch(JSON.stringify(publicData), /01234567890123/);
  assert.equal(publicData.invoice.collaboration.tax.issuerNpwp,"**** **** **** 1235");
  assert.equal(publicData.invoice.collaboration.deduction.amount,75000);
  const path = "/invoices/" + id;
  assert.equal((await request(path+"/payment",{ amount:invoice.amount, date:today },"PATCH")).res.status,200);
  assert.equal((await request(path,body,"PATCH")).res.status,409);
  const refs = { ...collaboration.taxRefs, buktiPotong:"TEST-BP-01", buktiPotongDate:today };
  const update = { previous:collaboration.taxRefs, references:refs, amount:1, tax:{ ppn:1 } };
  assert.equal((await request(path+"/tax-references",update,"PATCH",false)).res.status,401);
  assert.equal((await request(path+"/tax-references",update,"PATCH")).res.status,200);
  assert.equal((await request(path+"/tax-references",update,"PATCH")).res.status,409);
  const { activity } = (await request("/studio"+path)).data;
  assert.equal(activity.filter(row => row.event === "Tax references updated").length,1);
  const paid = await shared();
  assert.deepEqual(paid.invoice.collaboration.taxRefs,refs);
  assert.deepEqual(paid.invoice.collaboration.tax,publicData.invoice.collaboration.tax);
  assert.deepEqual([paid.invoice.amount,paid.invoice.paid,paid.receipts[0].amount],[3255000,3255000,3255000]);
});

test("editing an unpaid invoice recalculates PPh 21 and locks after the first payment", async () => {
  const readStudio = async () => (await request("/studio")).data;
  const { today } = await readStudio();
  const description = "TEST video\n\n" + "TEST multiline terms.\n".repeat(24).trimEnd();
  const gross = {
    client: "TEST Agency", date: today, due: addDays(today, 30),
    collaboration: { brand: "TEST", quantityLabel: "Quantity Video", pph21: "gross", items: [
      { description, quantity: 1, unitAmount: 1333333 },
    ] },
  };
  const created = await request("/invoices", gross);
  assert.equal(created.res.status, 201, JSON.stringify(created.data));
  const { id } = created.data;
  const path = "/invoices/" + id;
  const original = (await readStudio()).invoices.find((i) => i.id === id);
  const publicPath = "/invoice/" + original.token;
  const read = async () => (await request(publicPath, undefined, "GET", false)).data.invoice;
  const check = (bill, net, withholding, amounts) => {
    assert.equal(bill.amount, net);
    assert.deepEqual(bill.collaboration.deduction, { label: "PPh 21 (2.5%)", amount: withholding });
    assert.deepEqual(bill.collaboration.items.map((i) => i.amount), amounts);
    assert.equal(bill.collaboration.items[0].description, description);
    assert.equal(bill.collaboration.quantityLabel, "Quantity Video");
  };
  check(await read(), 1300000, 33333, [1333333]);
  const net = {
    ...gross, client: "TEST Revised Agency",
    collaboration: { ...gross.collaboration, pph21: "net", items: [{ description, quantity: 1, netAmount: 1300000 }] },
  };
  assert.equal((await request(path, net, "PATCH", false)).res.status, 401);
  assert.equal((await request(path, net, "PATCH")).res.status, 200);
  const revised = await read();
  assert.equal(revised.client, net.client);
  assert.equal(revised.bank_details, original.bank_details);
  check(revised, 1300000, 33333, [1333333]);
  net.collaboration.items.push({ description: "TEST extra videos", quantity: 3, netAmount: 100000 });
  assert.equal((await request(path, net, "PATCH")).res.status, 200);
  const multiple = await read();
  check(multiple, 1400000, 35897, [1333333, 102564]);
  assert.equal(multiple.collaboration.items[1].quantity, 3);
  const grossLine = {
    ...gross, collaboration: {
      ...gross.collaboration, pph21: null, items: [{ description, quantity: 2, grossLineAmount: 1333333 }],
    },
  };
  assert.equal((await request(path, grossLine, "PATCH")).res.status, 200);
  const grossLineInvoice = await read();
  assert.equal(grossLineInvoice.amount, 1333333);
  assert.equal(grossLineInvoice.collaboration.deduction, null);
  assert.deepEqual(grossLineInvoice.collaboration.items[0], {
    description, quantity: 2, grossLineAmount: 1333333, amount: 1333333,
  });
  assert.equal((await request(path + "/payment", { amount: 100, date: today }, "PATCH")).res.status, 200);
  assert.equal((await request(path, gross, "PATCH")).res.status, 409);
  const payment = (await readStudio()).payments.find((p) => p.invoice_id === id);
  assert.equal((await request("/payments/" + payment.id + "/void", { reason: "TEST correction" })).res.status, 200);
  assert.equal((await request(path, gross, "PATCH")).res.status, 409);
  assert.equal((await request(path, { expectedPaid: 0, expectedPaymentCount: 1 }, "DELETE")).res.status, 400);
  assert.equal((await request(path, { expectedPaid: 0, expectedPaymentCount: 1, confirmation: "DELETE" }, "DELETE")).res.status, 200);
  assert.equal((await request(publicPath, undefined, "GET", false)).res.status, 404);
  assert.ok((await readStudio()).paymentHistory.some((p) => p.id === payment.id && p.voided_at));
});

test("deleting an invoice revokes the link and keeps payments and bookings without regenerating invoices", async () => {
  const read = async () => (await request("/studio")).data;
  const { today, services, settings } = await read();
  const service = services.find((item) => item.active);
  let date = addDays(today, 195);
  while (!settings.openDays.includes(new Date(date).getUTCDay())) date = addDays(date, 1);
  for (const [index, paid] of [0, 100].entries()) {
    const appointment = addDays(date, index * 7);
    const { data: { slots } } = await request(`/availability?service=${service.id}&date=${appointment}`);
    assert.ok(slots.length);
    const booked = await request("/bookings", {
      service_id: service.id, quoted_price: service.price, date: appointment, time: slots[0],
      name: "TEST Invoice deletion " + paid, phone: "+620000000000", address: "TEST Studio",
    }, "POST", false, "192.0.2.88");
    assert.equal(booked.res.status, 201);
    const { id } = booked.data;
    const bookingPath = "/bookings/" + id;
    const edit = (body) => request("/studio" + bookingPath, body, "PATCH");
    assert.equal((await request(bookingPath, deferredBooking, "PATCH")).res.status, 200);
    assert.equal((await request(bookingPath, { status: "completed" }, "PATCH")).res.status, 200);
    assert.equal((await edit({ transport_fee: 15000 })).res.status, 200);
    const bill = (await read()).invoices.find((i) => i.booking_id === id);
    const path = "/invoices/" + bill.id;
    const deleteInvoice = (body, owner = true) => request(path, body, "DELETE", owner);
    const unpaid = { expectedPaid: 0, expectedPaymentCount: 0 };
    assert.equal((await deleteInvoice(unpaid, false)).res.status, 401);
    if (paid) {
      assert.equal((await request(path + "/payment", { amount: paid, date: today }, "PATCH")).res.status, 200);
      assert.equal((await deleteInvoice(unpaid)).res.status, 409);
      assert.equal((await deleteInvoice({ expectedPaid: paid, expectedPaymentCount: 1, confirmation: "delete" })).res.status, 400);
    }
    const before = await read();
    assert.equal((await deleteInvoice(paid ? { expectedPaid: paid, expectedPaymentCount: 1, confirmation: "DELETE" } : unpaid)).res.status, 200);
    assert.equal((await request("/invoice/" + bill.token, undefined, "GET", false)).res.status, 404);
    assert.equal((await request(path + "/payment", { amount: 100 }, "PATCH")).res.status, 404);
    const state = await read();
    assert.deepEqual(state.payments.map(({ deleted_invoice_client: _client, ...payment }) => payment),
      before.payments.map(({ deleted_invoice_client: _client, ...payment }) => payment));
    if (paid) assert.equal(state.payments.find((p) => p.invoice_id === bill.id).deleted_invoice_client, bill.client);
    assert.equal(state.bookings.find((b) => b.id === id).status, "completed");
    assert.deepEqual(state.bookings.find((b) => b.id === id).deletedInvoice, { id: bill.id, paid });
    assert.equal((await edit(paid ? { address: "TEST new address" } : { transport_fee: 30000 })).res.status, 200);
    assert.ok(!(await read()).invoices.some((i) => i.booking_id === id));
    if (paid) {
      const original = state.payments.find((p) => p.invoice_id === bill.id);
      const correction = { reason: "TEST wrong amount and date", replacement: { amount: 75, date: addDays(today, -1) } };
      const correctPath = "/payments/" + original.id + "/void";
      assert.equal((await request(correctPath, correction, "POST", false)).res.status, 401);
      assert.equal((await request(correctPath, { ...correction, replacement: { ...correction.replacement, amount: bill.amount + 1 } })).res.status, 409);
      assert.equal((await read()).bookings.find((b) => b.id === id).deletedInvoice.paid, paid);
      assert.equal((await request(correctPath, correction)).res.status, 200);
      assert.equal((await request(correctPath, correction)).res.status, 404);
      const corrected = await read();
      assert.equal(corrected.bookings.find((b) => b.id === id).deletedInvoice.paid, 75);
      assert.equal(corrected.paymentHistory.find((p) => p.id === original.id).void_reason, correction.reason);
      const replacement = corrected.payments.find((p) => p.invoice_id === bill.id);
      assert.deepEqual([replacement.amount, replacement.date], [75, correction.replacement.date]);
      assert.equal((await request("/payments/" + replacement.id + "/void", { reason: "TEST duplicate payment" })).res.status, 200);
      const voided = await read();
      assert.equal(voided.bookings.find((b) => b.id === id).deletedInvoice.paid, 0);
      assert.ok(!voided.payments.some((p) => p.invoice_id === bill.id));
      assert.ok(!voided.invoices.some((i) => i.id === bill.id));
      assert.equal((await request("/invoice/" + bill.token, undefined, "GET", false)).res.status, 404);
    }
  }
});

test("a payment on a deleted cancelled booking invoice can only be voided", async () => {
  const read = async () => (await request("/studio")).data;
  const { today, services, settings } = await read();
  const service = services.find((item) => item.active);
  let date = addDays(today, 220);
  while (!settings.openDays.includes(new Date(date).getUTCDay())) date = addDays(date, 1);
  const { data: { slots } } = await request(`/availability?service=${service.id}&date=${date}`);
  const booked = await request("/bookings", {
    service_id: service.id, quoted_price: service.price, date, time: slots[0],
    name: "TEST Cancelled Booking Payment", phone: "+620000000000", address: "TEST Studio",
  }, "POST", false, "192.0.2.89");
  assert.equal(booked.res.status, 201);
  const booking_id = booked.data.id;
  const issued = await request("/invoices", {
    booking_id, client: "TEST Cancelled Booking Payment", description: "TEST makeup",
    amount: 500000, date: today, due: today, paid: 100000,
  });
  assert.equal(issued.res.status, 201);
  const id = issued.data.id;
  const payment = (await read()).payments.find((p) => p.invoice_id === id);
  assert.equal((await request("/bookings/" + booking_id, { status: "cancelled" }, "PATCH")).res.status, 200);
  assert.equal((await request("/invoices/" + id, {
    expectedPaid: 100000, expectedPaymentCount: 1, confirmation: "DELETE",
  }, "DELETE")).res.status, 200);
  const path = "/payments/" + payment.id + "/void";
  const reason = "TEST incorrect entry";
  const blocked = await request(path, { reason, replacement: { amount: 150000, date: today } });
  assert.equal(blocked.res.status, 409);
  assert.match(blocked.data.error, /can only be voided/);
  const unchanged = await read();
  assert.equal(unchanged.bookings.find((b) => b.id === booking_id).deletedInvoice.paid, 100000);
  assert.deepEqual(unchanged.payments.filter((p) => p.invoice_id === id).map((p) => p.id), [payment.id]);
  assert.equal((await request(path, { reason })).res.status, 200);
  const voided = await read();
  assert.equal(voided.paymentHistory.find((p) => p.id === payment.id).void_reason, reason);
  assert.ok(!voided.payments.some((p) => p.invoice_id === id));
});

test("moving a confirmed booking rechecks occupied slots, deadlines and stale moves", async () => {
  const { data: { today, services, settings } } = await request("/studio");
  const service = services.find(s => s.active && s.duration <= 120);
  let date = addDays(today, 330);
  while (!settings.openDays.includes(new Date(date).getUTCDay())) date = addDays(date,1);
  const time = settings.hoursStart;
  const create = async (date,name) => {
    const result = await request("/studio/bookings", { service_id:service.id, quoted_price:service.price,
      name, date, time, phone:"+620000000000", address:"TEST Studio", transport_fee:0 });
    assert.equal(result.res.status,201,JSON.stringify(result.data));
    const { id } = result.data;
    assert.equal((await request("/bookings/" + id, deferredBooking, "PATCH")).res.status,200);
    return id;
  };
  const id = await create(date, "TEST move");
  const occupied = addDays(date,-7);
  await create(occupied,"TEST occupied");
  const move = (target,confirmed = true) => request(`/studio/bookings/${id}/move`,
    { fromDate:date,fromTime:time,date:target,time,confirmed });
  const target = addDays(date,-14);
  assert.equal((await move(occupied)).res.status,409);
  assert.equal((await move(target,false)).res.status,400);
  assert.equal((await move(target)).res.status,200);
  assert.equal((await move(date)).res.status,409);
  const { data } = await request("/studio");
  assert.equal(data.bookings.find(b => b.id === id).date,target);
  assert.equal(data.invoices.find(i => i.booking_id === id).due,addDays(target,-7));
});

test("deleting a collaboration invoice can keep or release its schedule", async () => {
  const { data: { today, services, settings, bookings } } = await request("/studio");
  const service = services.find((item) => item.active && item.duration <= 120);
  let date = addDays(today, 205);
  // On a two-day workweek the prior invoice test can land on this same date.
  while (!settings.openDays.includes(new Date(date).getUTCDay()) || bookings.some(b => b.date === date)) date = addDays(date, 1);
  const available = async () => (await request(`/availability?service=${service.id}&date=${date}`)).data.slots;
  const slots = await available();
  assert.ok(slots.length >= 3);
  const shoot = { date, start: slots[0], end: slots[2] };
  const posting_date = addDays(date, 1);
  for (const releaseSchedule of [true, false]) {
    const issued = await request("/invoices", {
      client: "TEST Schedule", date: today, due: posting_date, shoot, posting_date,
      collaboration: { brand: "TEST", items: [{ description: "TEST shoot", amount: 100000 }] },
    });
    assert.equal(issued.res.status, 201, JSON.stringify(issued.data));
    const { id } = issued.data;
    assert.ok(!(await available()).includes(shoot.start));
    assert.equal((await request("/invoices/" + id, { releaseSchedule, expectedPaid: 0, expectedPaymentCount: 0 }, "DELETE")).res.status, 200);
    const { data } = await request("/studio");
    assert.ok(!data.invoices.some((i) => i.id === id));
    assert.deepEqual(data.retainedCollaborationSchedule.find((item) => item.id === id),
      releaseSchedule ? undefined : { id, brand: "TEST", shoot, posting_date });
    assert.equal((await available()).includes(shoot.start), releaseSchedule);
    if (!releaseSchedule) {
      const path = "/invoices/" + id + "/shoot";
      assert.equal((await request(path, { shoot: { ...shoot, start: slots[1] } }, "PATCH")).res.status, 409);
      assert.equal((await request(path, { shoot: null }, "PATCH")).res.status, 200);
      assert.ok((await available()).includes(shoot.start));
      const { data: updated } = await request("/studio");
      assert.deepEqual(updated.retainedCollaborationSchedule.find((item) => item.id === id),
        { id, brand: "TEST", posting_date });
      assert.equal((await request(path, { shoot }, "PATCH")).res.status, 409);
    }
  }
});

test("cancelling an unpaid standalone invoice retires payment actions but keeps its client link", async () => {
  const { today } = (await request("/studio")).data;
  const issued = await request("/invoices", {
    client: "TEST Standalone", description: "Makeup", amount: 500000, date: today, due: today,
  });
  assert.equal(issued.res.status, 201);
  const path = "/invoices/" + issued.data.id;
  assert.equal((await request(path + "/share", {})).res.status, 200);
  const before = (await request("/studio")).data;
  const invoice = before.invoices.find((i) => i.id === issued.data.id);
  assert.equal((await request(path + "/cancel", {}, "POST", false)).res.status, 401);
  assert.equal((await request(path + "/cancel", {})).res.status, 200);
  assert.equal((await request(path + "/cancel", {})).res.status, 409);
  assert.equal((await request(path + "/payment", { amount: 100 }, "PATCH")).res.status, 409);
  assert.equal((await request(path + "/share", {})).res.status, 404);
  const after = (await request("/studio")).data;
  const cancelled = after.invoices.find((i) => i.id === invoice.id);
  assert.ok(cancelled.cancelled_at);
  assert.deepEqual(cancelled, { ...invoice, cancelled_at: cancelled.cancelled_at });
  assert.deepEqual(after.bookings, before.bookings);
  assert.deepEqual(after.paymentHistory, before.paymentHistory);
  const shared = (await request("/invoice/" + invoice.token, undefined, "GET", false)).data.invoice;
  assert.equal(shared.cancelled_at, cancelled.cancelled_at);
  assert.equal(shared.bank_details, null);
  assert.equal(shared.amount, invoice.amount);
});

test("standalone cancellation blocks active payments and preserves corrected entries", async () => {
  const { today } = (await request("/studio")).data;
  for (const paid of [100000, 500000]) {
    const issued = await request("/invoices", {
      client: "TEST Payment", description: "Makeup", amount: 500000, paid, date: today, due: today,
    });
    assert.equal(issued.res.status, 201);
    const id = issued.data.id;
    const cancel = () => request("/invoices/" + id + "/cancel", {});
    assert.equal((await cancel()).res.status, 409);
    const studio = (await request("/studio")).data;
    assert.equal(studio.invoices.find((i) => i.id === id).paid, paid);
    const payment = studio.payments.find((p) => p.invoice_id === id);
    assert.equal(payment.amount, paid);
    assert.equal((await request("/payments/" + payment.id + "/void", { reason: "TEST correction" })).res.status, 200);
    assert.equal((await cancel()).res.status, 200);
    const after = (await request("/studio")).data;
    assert.equal(after.paymentHistory.find((p) => p.id === payment.id).void_reason, "TEST correction");
  }
});

test("cancelling a collaboration keeps the schedule unless explicitly released and retires payment actions", async () => {
  const { data: before } = await request("/studio");
  const service = before.services.find((item) => item.active && item.duration <= 120);
  let date = addDays(before.today, 190);
  while (!before.settings.openDays.includes(new Date(date).getUTCDay())) date = addDays(date, 1);
  const slots = async () => (await request(`/availability?service=${service.id}&date=${date}`)).data.slots;
  const available = await slots();
  assert.ok(available.length > 3);
  const shoot = { date, start: available[0], end: available[2] };
  const body = {
    client: "TEST Agency", date: before.today, due: before.today, shoot, posting_date: date,
    collaboration: { brand: "TEST", paymentTerms: "Pay by transfer", items: [{ description: "Video", amount: 500000 }] },
  };
  for (const release of [true, false]) {
    const issued = await request("/invoices", body);
    assert.equal(issued.res.status, 201);
    const path = "/invoices/" + issued.data.id;
    assert.equal((await request(path + "/cancel", {}, "POST", false)).res.status, 401);
    assert.equal((await request(path + "/cancel", { releaseSchedule: "false" })).res.status, 400);
    assert.equal((await request(path + "/cancel", release ? { releaseSchedule: true } : {})).res.status, 200);
    assert.equal((await request(path + "/cancel", { releaseSchedule: true })).res.status, 409);
    assert.equal((await request(path + "/payment", { amount: 100 }, "PATCH")).res.status, 409);
    assert.equal((await request(path + "/share", {})).res.status, 404);
    assert.equal((await request(path + "/shoot", { shoot }, "PATCH")).res.status, 409);
    const { data: after } = await request("/studio");
    const bill = after.invoices.find((i) => i.id === issued.data.id);
    assert.ok(bill.cancelled_at);
    assert.equal(bill.collaboration.paymentTerms, body.collaboration.paymentTerms);
    assert.equal(bill.amount, 500000);
    assert.equal(bill.paid, 0);
    assert.equal(bill.posting_date, release ? undefined : date);
    assert.deepEqual(bill.shoot, release ? undefined : shoot);
    assert.equal((await slots()).includes(shoot.start), release);
    assert.deepEqual(after.bookings, before.bookings);
    assert.deepEqual(after.paymentHistory, before.paymentHistory);
    const shared = (await request("/invoice/" + bill.token, undefined, "GET", false)).data.invoice;
    assert.ok(shared.cancelled_at);
    assert.equal(shared.bank_details, null);
    assert.equal(shared.collaboration.paymentTerms, undefined);
    assert.deepEqual(shared.collaboration.items, body.collaboration.items);
  }
});

test("a concurrent payment and cancellation cannot both succeed", async () => {
  const { today } = (await request("/studio")).data;
  const issued = await request("/invoices", {
    client: "TEST Agency", date: today, due: today,
    collaboration: { brand: "TEST", items: [{ description: "Video", amount: 500000 }] },
  });
  assert.equal(issued.res.status, 201);
  const path = "/invoices/" + issued.data.id;
  const [payment, cancel] = await Promise.all([
    request(path + "/payment", { amount: 10000 }, "PATCH"),
    request(path + "/cancel", {}),
  ]);
  assert.notEqual(payment.res.ok, cancel.res.ok);
  const studio = (await request("/studio")).data;
  const bill = studio.invoices.find((i) => i.id === issued.data.id);
  assert.equal(Boolean(bill.cancelled_at), cancel.res.ok);
  assert.equal(bill.paid, payment.res.ok ? 10000 : 0);
  assert.equal(studio.payments.some((p) => p.invoice_id === bill.id), payment.res.ok);
});

test("Smart Paste only saves reviewed rows and cannot replay a payment or expense batch", async () => {
  const {today} = (await request("/studio")).data;
  const {id} = (await request("/invoices",{client:"TEST Paste",description:"Shoot",date:today,due:today,amount:500000})).data;
  const payment = {date:today,amount:100000,expectedPaid:0,expectedTotal:500000};
  const pay = () => request(`/invoices/${id}/payment`,payment,"PATCH");
  assert.equal((await pay()).res.status,409);
  payment.verified = true;
  assert.deepEqual((await Promise.all([pay(),pay()])).map(r=>r.res.status).sort(),[200,409]);
  const items = ["Crew","Vendor"].map(category=>({category,date:today,description:"TEST expense",amount:25000}));
  const batch = {items,invoice_id:id,batchId:crypto.randomUUID()};
  assert.equal((await request("/expenses",{...batch,items:[...items,{...items[0],amount:-1}]})).res.status,400);
  const linked = async () => (await request("/studio")).data.expenses.filter(e=>e.invoice_id===id);
  assert.deepEqual(await linked(),[]);
  assert.equal((await request("/expenses",batch)).res.status,201);
  assert.equal((await request("/expenses",batch)).res.status,409);
  assert.equal((await linked()).length,2);
});

test("private proof needs one matching owner verification, never an upload or replay", async () => {
  const { today } = (await request("/studio")).data;
  const body = {
    client:"TEST Transfer", description:"TEST Makeup", date:today, due:addDays(today,10),
    payment_mode:"deposit", amount:850000,
    breakdown:{base:600000,items:[{description:"Additional artist",quantity:2,price:100000}],transport:75000,discount:25000},
  };
  assert.equal((await request("/invoices", { ...body, amount:800000 })).res.status, 400);
  const issued = await request("/invoices",body);
  assert.equal(issued.res.status,201);
  const get = async () => (await request("/studio")).data.invoices.find(i => i.id === issued.data.id);
  const invoice = await get();
  const path = `/invoices/${invoice.id}`;
  const client = `/invoice/${invoice.token}`;
  const upload = () => fetch(`${base}/api${client}/proof`, {
    method:"POST", headers:{"Content-Type":"image/webp","Payment-Amount":"425000","Payment-Date":today,
      "Invoice-Paid":"0","Invoice-Total":"850000"},
    body:Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA","base64"),
  });
  assert.equal((await upload()).status,201);
  assert.equal((await upload()).status,409);
  const pending = await get();
  assert.equal(pending.paid,0);
  assert.equal((await request(path+"/cancel",{})).res.status,409);
  assert.equal((await request(path,{expectedPaid:0,expectedPaymentCount:0},"DELETE")).res.status,409);
  const proofPath = `${path}/proof/${pending.proof.id}`;
  assert.equal((await fetch(base + "/api" + proofPath)).status,401);
  const snapshot = (await request(client,undefined,"GET",false)).data;
  assert.ok(snapshot.invoice.proof_pending);
  assert.ok(!JSON.stringify(snapshot).includes(pending.proof.id));
  assert.deepEqual(snapshot.receipts,[]);
  const pay = data => request(`${path}/payment`,data,"PATCH");
  assert.equal((await pay({amount:425000,date:today})).res.status,409);
  assert.equal((await request(proofPath,{},"DELETE")).res.status,200);
  assert.equal((await upload()).status,201);
  assert.equal((await pay({amount:425000,date:today,proof_id:pending.proof.id})).res.status,409);
  const proof_id = (await get()).proof.id;
  assert.equal((await pay({amount:400000,date:today,proof_id})).res.status,409);
  const verify = () => pay({amount:425000,date:today,proof_id});
  assert.deepEqual((await Promise.all([verify(),verify()])).map(r => r.res.status).sort(),[200,409]);
  const updated = (await request(client,undefined,"GET",false)).data;
  assert.equal(updated.invoice.paid,425000);
  assert.equal(updated.receipts.length,1);
  assert.equal(updated.receipts[0].amount,425000);
  const { activity } = (await request("/studio"+path)).data;
  assert.equal(activity.filter(row => row.event === "Transfer verified").length,1);
  assert.equal((await get()).proof,undefined);
  assert.equal((await upload()).status,409);
  assert.equal((await request(`${path}/terms`,{payment_mode:"full"},"PATCH")).res.status,409);
});
