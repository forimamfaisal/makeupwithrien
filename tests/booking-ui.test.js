import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createECDH, createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { PDFDocument, PageSizes } from "pdf-lib";
import { offsetBookingTime } from "../src/studio-booking-time.js";
import { bookingPolicy, currentBookingNote, engagementCategory } from "../shared/catalog.js";

const chrome = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  chromium.executablePath(),
].find((path) => path && existsSync(path));
const evidenceDir = process.env.UI_SCREENSHOTS_DIR;
const studioNav = (page) => page.getByRole("navigation", { name: "Studio sections" });
async function tapSection(page, title) {
  const name = title === "Bookings" ? /^Bookings/ : title;
  if (["Today", "Bookings", "Calendar", "Invoices"].includes(title)) {
    await studioNav(page).getByRole("button", { name }).click();
  } else {
    await studioNav(page).getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("dialog", { name: "More Studio sections" }).getByRole("button", { name, exact: true }).click();
  }
}

async function startStudio(t, env = {}) {
  const dir = await mkdtemp(join(tmpdir(), "rien-test-ui-"));
  const password = randomUUID();
  const setupKey = randomUUID();
  const hash = createHash("sha256").update(setupKey).digest("hex");
  await writeFile(join(dir, "owner-setup.hash"), hash, { mode: 0o600 });
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  const child = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, ...env, DATA_DIR: dir, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }
    await rm(dir, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    const done = (error) => {
      clearTimeout(timeout);
      child.off("exit", onExit);
      child.stdout.off("data", onData);
      if (error) reject(error);
      else resolve();
    };
    const onData = (chunk) => {
      if (chunk.toString().includes("is serving")) done();
    };
    const onExit = (code) => done(new Error(`Test Studio exited: ${code}`));
    const timeout = setTimeout(() => done(new Error("Test Studio startup timed out")), 8000);
    child.once("exit", onExit);
    child.stdout.on("data", onData);
  });
  const ready = await fetch(`http://127.0.0.1:${port}/api/public`, { signal: AbortSignal.timeout(8000) });
  const publicData = await ready.json();
  return { base: `http://127.0.0.1:${port}`, dir, setupKey, password, publicData };
}

const addDays = (date, days) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const draftDate = (date) => new Intl.DateTimeFormat("id-ID", {
  year: "numeric", month: "short", day: "numeric", timeZone: "UTC",
}).format(new Date(date));
const saveShot = async (page, name, options = {}) => {
  if (evidenceDir) await page.screenshot({ path: join(evidenceDir, `${name}.png`), ...options });
};

const legacyBookingNote = "DP 50% untuk mengamankan tanggal setelah konfirmasi studio. Pelunasan maksimal H-7; pemesanan kurang dari H-7 wajib lunas. Transport belum termasuk. Baca ketentuan pembatalan dan persiapan dalam pricelist.";

test("only legacy default booking notes are normalized", () => {
  assert.equal(currentBookingNote(legacyBookingNote), bookingPolicy);
  assert.equal(currentBookingNote("Rien mengonfirmasi jadwal setelah menerima DP 50%. Pemesanan kurang dari tujuh hari sebelum acara wajib lunas. Pelunasan maksimal H-7. Transport belum termasuk. Baca ketentuan pembatalan dan persiapan dalam pricelist."), bookingPolicy);
  assert.equal(currentBookingNote("Rien’s custom note"), "Rien’s custom note");
});

test("Studio section links persist through sign-in, Back, Forward and reload", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, dir, password } = await startStudio(t);
  const salt = randomBytes(16).toString("hex");
  await writeFile(join(dir, "tester-access.json"), JSON.stringify({
    salt, hash: scryptSync(password, salt, 64).toString("hex"), expires: Date.now() + 60000,
  }), { mode: 0o600 });
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  await page.route("**/*", (route) =>
    route.request().url().startsWith(base + "/") ? route.continue() : route.abort(),
  );
  const root = base + "/studio?tester=1&app=studio";
  const heading = (name) => page.getByRole("heading", { name, exact: true, level: 1 });
  await page.goto(base + "/");
  await page.goto(root);
  await heading("Temporary tester access.").waitFor();
  await page.getByLabel("Studio password").fill(password);
  await page.getByRole("button", { name: "Open my studio" }).click();
  await heading("Today").waitFor();
  const dock = await studioNav(page).evaluate((nav) => ({
    bottom: nav.getBoundingClientRect().bottom,
    viewport: window.innerHeight,
    scrollHeight: document.documentElement.scrollHeight,
  }));
  assert.equal(dock.scrollHeight, dock.viewport, "Today should fit in the viewport");
  assert.ok(Math.abs(dock.bottom - dock.viewport) <= 1, `Studio tab bar is not docked: ${JSON.stringify(dock)}`);
  await tapSection(page, "Bookings");
  await page.waitForURL(root + "&section=bookings");
  await tapSection(page, "Invoices");
  await page.waitForURL(root + "&section=invoices");
  await page.goBack();
  await heading("Bookings").waitFor();
  await page.goBack();
  await page.waitForURL(root + "&section=today");
  await heading("Today").waitFor();
  await page.goForward();
  await heading("Bookings").waitFor();
  await page.reload();
  await heading("Bookings").waitFor();
  await page.goto(root + "&section=income");
  await heading("Income").waitFor();
});

test("Studio groups remember folds, reveal deep links and stay accessible in More", {
  skip: !chrome && !process.env.CI, timeout: 35000,
}, async t => {
  const { base,setupKey,password } = await startStudio(t);
  const browser = await chromium.launch({executablePath:chrome});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:1280,height:850},reducedMotion:"reduce"});
  page.setDefaultTimeout(7000);
  assert.ok((await page.request.post(base+"/api/setup",{data:{setupKey,password}})).ok());
  await page.goto(base+"/studio");
  const button = name => page.getByRole("button",{name,exact:true});
  await button("Business").press("Space");
  await page.reload();
  await button("Business").waitFor();
  assert.equal(await button("Business").getAttribute("aria-expanded"),"false");
  await button("Collapse sidebar").click();
  await button("Income").click();
  await button("Expand sidebar").click();
  await studioNav(page).getByRole("button",{name:"Income",exact:true}).waitFor();
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  for (const width of [768,320]) {
    await page.setViewportSize({width,height:740});
    const sidebar = page.locator(".sidebar");
    assert.ok(await sidebar.evaluate(el => el.scrollWidth <= el.clientWidth));
    assert.ok((await sidebar.locator(".logo").boundingBox()).width >= 44);
    assert.ok((await button("Search Studio").boundingBox()).width >= 44);
  }
  await button("More").click();
  const dialog = page.getByRole("dialog",{name:"More Studio sections"});
  await dialog.getByRole("button",{name:"Brands",exact:true}).click();
  await page.getByRole("heading",{level:1,name:"Brands"}).waitFor();
  assert.equal(await button("More").getAttribute("aria-current"),"page");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await button("More").click();
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"hidden"});
});

test("invoice builder, transfer review and receipts stay on one private client link", {
  skip: !chrome && !process.env.CI, timeout: 45000,
}, async t => {
  const { base, password, setupKey, publicData } = await startStudio(t);
  const browser = await chromium.launch({ executablePath:chrome });
  t.after(() => browser.close());
  const studio = await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"});
  const client = await browser.newPage({viewport:{width:320,height:720},reducedMotion:"reduce"});
  for (const page of [studio,client]) page.setDefaultTimeout(6500);
  assert.ok((await studio.request.post(`${base}/api/setup`, {data:{setupKey,password}})).ok());
  const service = publicData.services[0];
  assert.ok((await studio.request.put(`${base}/api/studio/tools/guides`,{data:{revision:0,
    value:[{ id:String(service.id),idText:"TEST Panduan",enText:"TEST Preparation" }]}})).ok());
  const { days } = await (await client.request.get(
    `${base}/api/availability?service=${service.id}&date=${addDays(publicData.today,14)}&days=7`,
  )).json();
  const [date, { slots }] = Object.entries(days).find(([, day]) => day.slots.length);
  const booking = await client.request.post(`${base}/api/bookings`,{data:{
    name:"TEST Deposit", phone:"081200000000", address:"TEST Studio", date, time:slots[0],
    service_id:service.id, quoted_price:service.price,
  }});
  assert.equal(booking.status(),201);
  await studio.goto(base + "/studio?section=invoices");
  await studio.getByRole("button",{name:"New invoice"}).click();
  const form = studio.getByRole("dialog");
  await form.getByLabel("Start from").selectOption({index:1});
  await form.getByLabel(/Transport fee/).fill("100000");
  await form.getByLabel("Discount").fill("50000");
  await form.locator("summary").click();
  await form.getByText("Deposit due now",{exact:true}).last().waitFor();
  await form.getByRole("button",{name:"Create invoice"}).click();
  await studio.locator(".owner-invoice").waitFor();
  const get = async () => (await (await studio.request.get(`${base}/api/studio`)).json()).invoices[0];
  const invoice = await get();
  assert.equal(invoice.amount,service.price + 50000);
  assert.equal(invoice.booking_status,"pending");
  await client.goto(`${base}/invoice/${invoice.token}?lang=id`);
  const downloadInvoice = client.waitForEvent("download");
  await client.getByRole("button", { name:"Unduh PDF tagihan" }).click();
  const bytes = await readFile(await (await downloadInvoice).path());
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getTitle(), `Tagihan ${invoice.id}`);
  assert.equal(pdf.getPageCount(), 1);
  const { width, height } = pdf.getPage(0).getSize();
  assert.deepEqual([width,height], PageSizes.A4);
  assert.equal(bytes.includes(invoice.token), false);
  await client.locator(".bill-upload summary").click();
  const amount = Math.ceil(invoice.amount / 2);
  assert.equal(await client.locator('[name="amount"]').inputValue(), String(amount));
  assert.equal(await client.evaluate(() => document.documentElement.scrollWidth),320);
  const proof = await client.locator(".bill-focus").screenshot();
  // Match browsers that decode WebP but silently export canvas images as PNG.
  await client.evaluate(() => {
    const canvas = HTMLCanvasElement.prototype;
    const { toBlob, toDataURL } = canvas;
    canvas.toBlob = function(callback) { toBlob.call(this, callback, "image/png"); };
    canvas.toDataURL = function() { return toDataURL.call(this, "image/png"); };
  });
  await client.locator('input[type="file"]').setInputFiles({name:"test.png",mimeType:"image/png",buffer:proof});
  await client.locator(".bill-upload button").click();
  await client.getByText(/Bukti transfer sedang diperiksa/).waitFor();
  assert.equal((await get()).paid,0);
  await studio.reload();
  await studio.getByRole("button",{name:"View invoice for TEST Deposit"}).click();
  const verify = studio.getByRole("button",{name:"Verify and record payment"});
  await studio.locator(".bill-review img").evaluate(image => image.decode());
  assert.ok(await verify.isDisabled());
  await studio.locator(".bill-review input").check();
  await verify.click();
  await studio.locator(".bill-documents").getByText("Booking confirmation").waitFor();
  await client.reload();
  await client.locator(".bill-documents").getByText("Kuitansi DP").waitFor();
  await client.getByText("Panduan persiapan").click();
  await client.getByText("TEST Panduan").waitFor();
  const calendar = client.waitForEvent("download");
  await client.getByRole("button",{name:"Simpan ke kalender"}).click();
  const ics = await readFile(await (await calendar).path(),"utf8");
  assert.match(ics,/STATUS:CONFIRMED/);
  assert.ok(!ics.includes(invoice.token));
  assert.equal((await get()).paid,amount);
  await studio.getByLabel("Record payment").fill(String(invoice.amount - amount));
  await studio.getByRole("button",{name:"Record payment",exact:true}).click();
  await studio.getByText("Final receipt").waitFor();
  await client.reload();
  await client.locator(".bill-focus").getByText("Lunas").waitFor();
  assert.equal(await client.locator(".bank-details,.bill-upload").count(),0);
  const download = client.waitForEvent("download");
  await client.getByRole("button",{name:/Kuitansi pelunasan/}).click();
  const file = await download;
  assert.match(file.suggestedFilename(),/RCP-.*\.pdf$/);
  assert.equal(await file.failure(),null);
});

test("Studio follows the system until an explicit appearance is chosen and honours reduced transparency", {
  skip: !chrome && !process.env.CI, timeout: 30000,
}, async t => {
  const { base, setupKey, password } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 720 }, colorScheme: "dark" });
  page.setDefaultTimeout(5000);
  const theme = mode => page.locator(`html[data-theme="${mode}"]`).waitFor();
  const quick = page.getByRole("button", { name: "Quick actions", exact: true });
  const appearance = page.getByRole("combobox", { name: "Appearance", exact: true });
  await page.goto(base + "/studio");
  await page.locator(".login-sheet").waitFor();
  await theme("dark");
  assert.ok((await page.request.post(base + "/api/setup", { data: { setupKey, password } })).ok());
  await page.goto(base + "/studio?section=calendar");
  await quick.click();
  assert.equal(await appearance.inputValue(), "system");
  await page.emulateMedia({ colorScheme: "light" });
  await theme("light");
  await appearance.selectOption("dark");
  await theme("dark");
  await page.reload();
  await quick.click();
  await theme("dark");
  assert.equal(await appearance.inputValue(), "dark");
  await appearance.selectOption("system");
  await theme("light");
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
  });
  for (const surface of [page.locator(".studio-tab-bar"), page.getByRole("dialog")]) {
    assert.ok(await surface.evaluate(el => {
      const style = getComputedStyle(el);
      return style.backdropFilter === "none" && !style.backgroundColor.includes("rgba") && !style.backgroundColor.includes("/");
    }));
  }
  await page.keyboard.press("Escape");
  const day = await page.getByRole("button", { name: "Day", exact: true }).boundingBox();
  assert.ok(day.width >= 44 && day.height >= 44);
});

test("Studio keeps client references private, persists edits and publishes only consented portraits", {
  skip: !chrome && !process.env.CI, timeout: 45000,
}, async t => {
  const { base, setupKey, password } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(5000);
  const visitor = await browser.newPage();
  const studio = async () => (await page.request.get(base + "/api/studio")).json();
  const button = name => page.getByRole("button", { name, exact: true });
  assert.ok((await page.request.post(base + "/api/setup", { data: { setupKey, password } })).ok());
  await page.goto(base + "/studio?section=clients");
  await button("New profile").click();
  await page.getByLabel("Client name").fill("TEST Profile");
  await page.getByLabel(/Client agrees/).check();
  await page.getByLabel("Sensitivities or allergies").fill("TEST private note");
  await page.getByLabel("Upload private reference").setInputFiles("public/looks/pearl-detail-480.webp");
  await button("Select reference 1").waitFor();
  await button("Save changes").click();
  await page.getByText("TEST private note").waitFor();
  const profile = (await studio()).tools.clients.value[0];
  const reference = profile.references[0];
  assert.ok(reference);
  assert.equal((await visitor.request.get(base + "/api/studio/photos/" + reference)).status(), 401);
  assert.equal((await visitor.request.get(base + "/api/portfolio/" + reference)).status(), 404);
  const save = (name, revision, value) => page.request.put(base + "/api/studio/tools/" + name, { data: { revision, value } });
  assert.equal((await save("clients", 0, [])).status(), 409);
  assert.equal((await save("clients", 1, [{ ...profile, consent: false }])).status(), 400);
  assert.equal((await save("gallery", 0, [{ id: reference, alt:"TEST", service:0, consent:true }])).status(), 409);
  await tapSection(page, "Portfolio");
  await page.getByLabel("Upload portfolio photo").setInputFiles("public/looks/the-bride-480.webp");
  await page.getByLabel("Photo description").fill("TEST cover photo");
  await page.getByRole("combobox", { name:"Package", exact:true }).selectOption({ index:1 });
  await page.getByLabel("Use as homepage cover").check();
  await page.getByLabel(/Client approved/).check();
  await button("Save draft").click();
  await page.getByText(/Saved draft, not yet published/).waitFor();
  const id = (await studio()).tools.gallery.value[0].id;
  const photo = base + "/api/portfolio/" + id;
  assert.equal((await visitor.request.get(photo)).status(), 404);
  page.once("dialog", d => d.accept());
  await button("Publish collection").click();
  await page.getByText("Collection published", { exact:true }).waitFor();
  assert.equal((await visitor.request.get(photo)).status(), 200);
  assert.doesNotMatch(await (await visitor.request.get(base + "/api/public")).text(), /private note|TEST Profile|references/);
  await visitor.goto(base + "/?lang=en");
  await visitor.locator(".hero-image[alt='TEST cover photo']").waitFor();
  await visitor.locator(".studio-looks button").click();
  await visitor.getByRole("dialog").waitFor();
  assert.ok((await save("gallery", 1, [])).ok());
  assert.equal((await page.request.delete(base + "/api/studio/photos/" + id)).status(), 409);
  assert.ok((await page.request.post(base + "/api/studio/publish", { data:{ revision:2 } })).ok());
  assert.equal((await visitor.request.get(photo)).status(), 404);
  assert.ok((await page.request.delete(base + "/api/studio/photos/" + id)).ok());
});

test("Studio deletes unpaid bookings and requires extra confirmation for recorded payments", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, setupKey, password, publicData } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.route("**/*", (route) =>
    route.request().url().startsWith(base + "/") ? route.continue() : route.abort(),
  );
  assert.ok((await page.request.post(base + "/api/setup", { data: { password, setupKey } })).ok());
  const { today } = await (await page.request.get(base + "/api/studio")).json();
  const service = publicData.services[0];
  const { days } = await (await page.request.get(
    base + `/api/availability?service=${service.id}&date=${addDays(today, 14)}&days=7`,
  )).json();
  const [date, { slots }] = Object.entries(days).find(([, day]) => day.slots.length);
  for (const [name, paid] of [["TEST Unpaid", 0], ["TEST Paid", 100000]]) {
    const booking = await page.request.post(base + "/api/bookings", { data: {
      name, service_id: service.id, quoted_price: service.price, date, time: slots[0], phone: "+628123456789",
    } });
    assert.equal(booking.status(), 201);
    const { id } = await booking.json();
    assert.ok((await page.request.post(base + "/api/invoices", { data: {
      booking_id: id, client: name, description: service.name, amount: 100000, paid, date: today, due: date,
    } })).ok());
  }
  await page.goto(base + "/studio?section=bookings");
  const actionFor = (name) => page.locator(".booking-row").filter({ has: page.getByRole("heading", { name, exact: true }) })
    .getByRole("button", { name: "Delete", exact: true });
  const dialog = page.getByRole("dialog", { name: "Delete booking" });
  const unpaid = actionFor("TEST Unpaid");
  await unpaid.click();
  await dialog.getByText(/permanently deletes the booking and its invoice/).waitFor();
  await saveShot(page, "studio-390-delete-unpaid", { animations: "disabled" });
  await dialog.getByRole("button", { name: "Keep booking" }).click();
  assert.ok(await unpaid.evaluate((button) => document.activeElement === button));
  await unpaid.click();
  await dialog.getByRole("button", { name: "Delete booking", exact: true }).click();
  await page.getByRole("heading", { name: "TEST Unpaid", exact: true }).waitFor({ state: "hidden" });
  await actionFor("TEST Paid").click();
  await dialog.getByText(/removes Rp\s*100[.,]000 from income totals/).waitFor();
  const removePaid = dialog.getByRole("button", { name: "Delete booking and payments" });
  assert.equal(await removePaid.isDisabled(), true);
  await saveShot(page, "studio-390-delete-paid", { animations: "disabled" });
  await dialog.getByRole("checkbox", { name: "I confirm no payment was actually received." }).check();
  await removePaid.click();
  await page.getByRole("heading", { name: "TEST Paid", exact: true }).waitFor({ state: "hidden" });
  await page.getByText("No bookings yet", { exact: true }).waitFor();
  await tapSection(page, "Invoices");
  assert.equal(await page.getByRole("button", { name: "TEST Paid", exact: true }).count(), 0);
  assert.equal(await page.getByRole("button", { name: "TEST Unpaid", exact: true }).count(), 0);
});

test("Studio offers installation help and per-device notification controls", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const vapid = createECDH("prime256v1");
  const publicKey = vapid.generateKeys().toString("base64url");
  const { base, setupKey, password } = await startStudio(t, {
    STUDIO_PUSH_PUBLIC_KEY: publicKey,
    STUDIO_PUSH_PRIVATE_KEY: Buffer.from(vapid.getPrivateKey().toString("hex").padStart(64, "0"), "hex").toString("base64url"),
    STUDIO_PUSH_SUBJECT: "mailto:preview@example.test",
  });
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.route("**/*", (route) =>
    route.request().url().startsWith(base + "/") ? route.continue() : route.abort(),
  );
  const login = await page.request.post(base + "/api/setup", { data: { password, setupKey } });
  assert.equal(login.status(), 200);
  const endpoint = "https://fcm.googleapis.com/fcm/send/browser-test";
  const keys = {
    p256dh: createECDH("prime256v1").generateKeys().toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };
  await page.addInitScript(({ endpoint, keys }) => {
    let subscription = null;
    PushManager.prototype.getSubscription = async () => subscription;
    PushManager.prototype.subscribe = async ({ applicationServerKey, userVisibleOnly }) => {
      if (applicationServerKey.length !== 65 || !userVisibleOnly) throw new Error("Invalid subscription options");
      subscription = {
        endpoint,
        toJSON: () => ({ endpoint, keys }),
        unsubscribe: async () => { subscription = null; return true; },
      };
      return subscription;
    };
  }, { endpoint, keys });

  await page.goto(base + "/");
  await page.evaluate(() => { document.body.dataset.studioNavigation = "spa"; });
  await page.locator('footer a[href="/studio"]').click();
  assert.equal(await page.locator("body").getAttribute("data-studio-navigation"), "spa");
  await tapSection(page, "App & reminders");
  await page.getByText(/Add to Home Screen.*16\.4\+/).waitFor();
  await page.getByText(/Once a day at 19:00 WIB/).waitFor();
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  assert.equal(href, "/studio.webmanifest");
  const manifest = await (await page.request.get(base + href)).json();
  assert.deepEqual([manifest.id, manifest.scope, manifest.start_url, manifest.display], ["/studio", "/studio", "/studio?app=studio", "standalone"]);
  await page.getByRole("button", { name: "Enable notifications" }).click({ timeout: 5000 });
  await page.getByRole("button", { name: "Send test notification" }).waitFor();
  assert.deepEqual(await (await page.request.post(base + "/api/studio/push/status", { data: { endpoint } })).json(), { saved: true });
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration("/studio")).scope), base + "/studio");
  await page.route(base + "/api/studio/push/test", async (route) => {
    assert.deepEqual(route.request().postDataJSON(), { endpoint });
    await route.fulfill({ json: { sent: true } });
  });
  const testRequest = page.waitForRequest(base + "/api/studio/push/test");
  await page.getByRole("button", { name: "Send test notification" }).click();
  assert.equal((await testRequest).method(), "POST");
  await page.getByText("Check your device for the test notification.").waitFor();
  await page.getByRole("button", { name: "Turn off" }).click();
  await page.getByText("Notifications are off for this device.").waitFor();
  assert.deepEqual(await (await page.request.post(base + "/api/studio/push/status", { data: { endpoint } })).json(), { saved: false });
  await page.goto(base + "/studio");
  await page.getByRole("button", { name: "Enable notifications" }).waitFor();
  await page.goto(base + "/studio?reminder=payments");
  await page.locator("#money-alerts-title:focus").waitFor();
  await page.goto(base + "/studio?reminder=jobs");
  await page.locator("#today-reminders:focus").waitFor();
  await tapSection(page, "Overview");
  await page.getByRole("button", { name: "New invoice" }).click();
  const draft = page.getByRole("dialog");
  const client = draft.getByLabel("Client name");
  await client.fill("Unsaved TEST draft");
  const deliver = () => page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", {
    data: { type: "studio-reminder", section: "jobs" },
  })));
  await deliver();
  assert.equal(await client.inputValue(), "Unsaved TEST draft");
  await draft.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Open reminder" }).click();
  await page.locator("#today-reminders:focus").waitFor();
  const { today } = await (await page.request.get(base + "/api/studio")).json();
  const invoice = await page.request.post(base + "/api/invoices", {
    data: { client: "TEST Reminder invoice", description: "TEST invoice", amount: 100000, date: today, due: today },
  });
  assert.ok(invoice.ok());
  await page.goto(base + "/studio?section=invoices");
  await page.getByRole("button", { name: "View invoice for TEST Reminder invoice" }).click();
  const payment = page.getByRole("textbox", { name: /Record payment/ });
  const paymentDate = page.getByLabel("Payment date");
  const draftDate = addDays(today, -1);
  await payment.fill("50000");
  await paymentDate.fill(draftDate);
  await page.getByRole("button", { name: "Preview client invoice" }).click();
  await page.getByRole("button", { name: "Back to invoice details" }).click();
  assert.equal(await payment.inputValue(), "50.000");
  assert.equal(await paymentDate.inputValue(), draftDate);
  await deliver();
  assert.equal(await payment.inputValue(), "50.000");
  assert.equal(await paymentDate.inputValue(), draftDate);
  await page.getByRole("button", { name: "Back to Invoices" }).click();
  await page.getByRole("button", { name: "Open reminder" }).click();
  await page.locator("#today-reminders:focus").waitFor();
  await page.goto(base + "/studio?reminder=jobs&date=" + today);
  const jobsHeading = page.locator("#today-jobs:focus");
  await jobsHeading.waitFor();
  assert.equal(await jobsHeading.textContent(), "Today’s jobs");
  await page.goto(base + "/studio?reminder=jobs&date=" + addDays(today, -1));
  await jobsHeading.waitFor();
  assert.match(await jobsHeading.textContent(), /^Jobs for /);
  await page.getByRole("button", { name: "Back to today’s jobs" }).click();
  await page.getByRole("heading", { name: "Today’s jobs" }).waitFor();
  await tapSection(page, "Settings");
  const tagline = page.getByLabel("Tagline", { exact: true });
  const savedTagline = (await (await page.request.get(base + "/api/studio")).json()).settings.tagline;
  await tagline.fill("Synthetic unsaved tagline");
  await page.getByText("Unsaved changes", { exact: true }).waitFor();
  await tapSection(page, "Overview");
  await tapSection(page, "Settings");
  assert.equal(await tagline.inputValue(), "Synthetic unsaved tagline");
  await page.getByText("Unsaved changes", { exact: true }).waitFor();
  assert.equal((await (await page.request.get(base + "/api/studio")).json()).settings.tagline, savedTagline);
  await deliver();
  const openReminder = page.getByRole("button", { name: "Open reminder" });
  await openReminder.waitFor();
  assert.equal(await openReminder.isDisabled(), true);
  assert.equal(await tagline.inputValue(), "Synthetic unsaved tagline");
  const settingsBeforeSave = (await (await page.request.get(base + "/api/studio")).json()).settings;
  const otherDevice = await browser.newContext();
  assert.ok((await otherDevice.request.post(base + "/api/login", { data: { password } })).ok());
  assert.ok((await otherDevice.request.put(base + "/api/settings", {
    data: { ...settingsBeforeSave, bankDetails: "Synthetic bank details from another device" },
  })).ok());
  await otherDevice.close();
  await page.getByRole("button", { name: "Save studio settings" }).click();
  await page.getByText("Unsaved changes", { exact: true }).waitFor({ state: "hidden" });
  const savedSettings = (await (await page.request.get(base + "/api/studio")).json()).settings;
  assert.equal(savedSettings.tagline, "Synthetic unsaved tagline");
  assert.equal(savedSettings.bankDetails, "Synthetic bank details from another device");
  await openReminder.click();
  await page.locator("#today-reminders:focus").waitFor();
  await tapSection(page, "Overview");
  if (!await page.getByRole("button", { name: "Sign out" }).isVisible())
    await studioNav(page).getByRole("button", { name:"More", exact:true }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  const passwordField = page.getByLabel("Studio password", { exact: true });
  await passwordField.waitFor();
  await deliver();
  await page.waitForURL((url) => url.searchParams.get("reminder") === "jobs");
  await passwordField.fill(password);
  await page.getByRole("button", { name: "Open my studio" }).click();
  await page.locator("#today-reminders:focus").waitFor();
  await page.goto(base + "/");
  assert.equal(await page.locator('link[rel="manifest"]').getAttribute("href"), "/manifest.webmanifest");
  assert.equal(await page.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration("/"))), false);
});

test("Studio saves other draft fields when a first financial record locks currency", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, setupKey, password, publicData } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route("**/*", (route) =>
    route.request().url().startsWith(base + "/") ? route.continue() : route.abort(),
  );
  assert.ok((await page.request.post(base + "/api/setup", { data: { setupKey, password } })).ok());
  await page.goto(base + "/studio?section=settings");
  const currency = page.locator(".field").filter({ hasText: "Currency" }).locator("select");
  await currency.selectOption("USD");
  await page.getByLabel("Tagline", { exact: true }).fill("Synthetic tagline after currency lock");
  await page.getByRole("button", { name: "Bookings", exact: true }).click();
  const invoice = await page.request.post(base + "/api/invoices", {
    data: {
      client: "TEST First financial record", description: "TEST invoice", amount: 100000,
      date: publicData.today, due: publicData.today,
    },
  });
  assert.ok(invoice.ok());
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  // The UI has not refreshed, so the server must enforce the newly locked currency.
  assert.equal(await currency.inputValue(), "USD");
  await page.getByRole("button", { name: "Save studio settings" }).click();
  await page.getByText(/Currency was not changed/).waitFor();
  assert.ok(await currency.isDisabled());
  assert.equal(await currency.inputValue(), publicData.settings.currency);
  const { settings } = await (await page.request.get(base + "/api/studio")).json();
  assert.equal(settings.currency, publicData.settings.currency);
  assert.equal(settings.tagline, "Synthetic tagline after currency lock");
});

test("only a standalone Studio launch hides Studio installation help", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, setupKey, password } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route("**/*", (route) =>
    route.request().url().startsWith(base + "/") ? route.continue() : route.abort(),
  );
  const login = await page.request.post(base + "/api/setup", { data: { password, setupKey } });
  assert.equal(login.status(), 200);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true });
  });
  const settings = page.getByRole("navigation", { name: "Studio sections" }).getByRole("button", { name: "App & reminders" });
  const installed = page.getByText("Installed on this device", { exact: true });
  const help = page.getByText(/Add to Home Screen.*16\.4\+/);

  await page.goto(base + "/");
  await page.locator('footer a[href="/studio"]').click();
  await settings.click();
  await help.waitFor({ timeout: 5000 });
  assert.equal(await installed.count(), 0);

  await page.goto(base + "/studio?app=studio");
  await installed.waitFor();
  assert.equal(await help.count(), 0);
  await page.goto(base + "/studio");
  await installed.waitFor();
});

test("Smart Paste reviews booking changes, brand billing, expenses and matched transfers on a phone", {
  skip: !chrome && !process.env.CI, timeout: 50000,
}, async t => {
  const {base,setupKey,password,publicData} = await startStudio(t);
  const browser = await chromium.launch({executablePath:chrome});
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:320,height:740},reducedMotion:"reduce",isMobile:true,hasTouch:true});
  page.setDefaultTimeout(6000);
  const {request} = page;
  const studio = async ()=>(await request.get(base+"/api/studio")).json();
  const button = name=>page.getByRole("button",{name,exact:true});
  const {today,services} = publicData;
  const date = addDays(today,15);
  assert.ok((await request.post(base+"/api/setup",{data:{setupKey,password}})).ok());
  const book = await request.post(base+"/api/studio/bookings",{data:{
    name:"TEST Paste",phone:"081200000000",address:"Old address",date,time:"09:00",
    service_id:services[0].id,quoted_price:services[0].price,transport_fee:0,
  }});
  assert.equal(book.status(),201);
  const writes = [];
  page.on("request",r=>{if(r.method()!=="GET") writes.push(r.postData());});
  async function paste(text) {
    await page.goto(base+"/studio");
    await button("Quick actions").click();
    await button("Smart Paste").click();
    await page.getByLabel("WhatsApp messages").fill(text+"\nPRIVATE ORIGINAL MESSAGE");
    await button("Review draft").click();
    await page.locator(".wa-review").waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  }
  await paste("Nama: TEST Paste\nWA: 081200000000\nLokasinya di Hotel Demo");
  await page.getByText("Prepare WhatsApp reply").click();
  assert.ok(!(await page.locator(".paste-reply p").first().innerText()).includes("Nama:"));
  await page.getByLabel("Notes",{exact:true}).fill("Keep this manual edit");
  await page.getByLabel(/Paste the client/).fill("Selesai makeup jam: 11 pagi");
  await button("Update draft").click();
  assert.equal(await page.getByLabel("Ready by").inputValue(),"11:00");
  assert.equal(await page.getByLabel("Notes",{exact:true}).inputValue(),"Keep this manual edit");
  await button("Review as update").click();
  await page.getByRole("checkbox",{name:"Makeup address"}).check();
  assert.equal(writes.length,0);
  await button("Save selected changes").click();
  await page.getByRole("region",{name:"Booking details"}).waitFor();
  assert.equal((await studio()).bookings[0].address,"Hotel Demo");
  await paste("Profil klien\nNama: TEST Paste\nEmail: paste@example.com\nWA: 081200000000\nShade: 3N");
  await button("Save client profile").click();
  await page.getByRole("navigation",{name:"Client profiles"}).waitFor();
  const profile = (await studio()).tools.clients.value[0];
  assert.equal(profile.shade,"3N");
  assert.deepEqual(profile.bookings,[]);
  await paste("Client profile\nEmail: paste@example.com\nMakeup preferences: Natural");
  assert.ok(await button("Save client profile").isDisabled());
  await page.getByRole("combobox",{name:"Client Book"}).selectOption(profile.id);
  await button("Update profile").click();
  await page.getByRole("navigation",{name:"Client profiles"}).waitFor();
  assert.equal((await studio()).tools.clients.value[0].preferences,"Natural");
  await paste("WA: 081200000000\nKak mau batal booking");
  await button("View original booking").click();
  await page.getByRole("region",{name:"Booking details"}).waitFor();
  assert.equal((await studio()).bookings[0].status,"pending");
  await paste("Brand: TEST Beauty\nAgency: PT TEST\nNPWP: 0000000000000000\nCampaign: TEST Launch\nPO: TEST-PO\n2x Story @Rp500.000");
  await button("Save to Brand Book").click();
  await button("Profile saved").waitFor();
  await button("Review collaboration invoice").click();
  const modal = page.getByRole("dialog");
  assert.equal(await modal.getByLabel("Billed To (company or agency)").inputValue(),"PT TEST");
  await modal.getByLabel("Due date").fill(date);
  await modal.getByRole("button",{name:"Create invoice"}).click();
  await page.locator(".owner-invoice").waitFor();
  const data = await studio();
  const bill = data.invoices.find(i=>i.collaboration);
  assert.equal(bill.amount,1000000);
  assert.equal(bill.collaboration.brandId,data.tools.brands.value[0].id);
  assert.equal(bill.collaboration.po,"TEST-PO");
  await paste(`Sudah transfer 250rb tanggal ${today}\n${bill.id}`);
  const verify = button("Verify and record payment");
  assert.ok(await verify.isDisabled());
  assert.equal(await page.getByLabel("Outstanding invoice").inputValue(),bill.id);
  await page.getByRole("checkbox",{name:/bank credit/}).check();
  await verify.click();
  await page.locator(".owner-invoice").waitFor();
  assert.equal((await studio()).invoices.find(i=>i.id===bill.id).paid,250000);
  await paste("Grab 50rb\nAssistant 100rb\nTotal 150rb");
  await page.getByLabel("Link to job").selectOption(bill.id);
  await button("Save expenses").click();
  await page.getByText(/Job expenses:/).click();
  await page.getByText(/Billed margin.*850\.000/).waitFor();
  assert.equal((await studio()).expenses.length,2);
  assert.ok(writes.every(text=>!text?.includes("PRIVATE ORIGINAL MESSAGE")));
});

test("Studio reviews WhatsApp details before saving a pending booking", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 45000,
}, async (t) => {
  assert.ok(chrome, "Chrome is required in CI");
  const { base, setupKey, password, publicData } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const date = addDays(publicData.today, 10);
  const service = publicData.services.find(({ name }) => name.startsWith("The Graduate") && name.endsWith("Makeup Only"));
  const name = "Nara Demo";
  const chat = `[${publicData.today} 14.03] Nara Demo: Baik kak, ini detailnya:
Nama : Nara Demo
Tanggal: ${date}
Selesai Makeup Jam: 11:00
Alamat lokasi: Jalan Uji Coba 12, patokan: Gedung Contoh
Makeup untuk: wisuda
Pax: 2
+ Hairdo/ Hijabdo: tidak
+ Retouch: tidak
Transport Rp 75.000
[${publicData.today} 14.05] Nara Demo: No. WA: +62 800-0000-0001`;

  for (const width of [390, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 1000 },
      isMobile: width === 390,
      hasTouch: width === 390,
      reducedMotion: "reduce",
    });
    try {
      await context.route("**/*", (route) =>
        route.request().url().startsWith(base + "/") ? route.continue() : route.abort(),
      );
      const page = await context.newPage();
      const signIn = width === 390
        ? await page.request.post(base + "/api/setup", { data: { setupKey, password } })
        : await page.request.post(base + "/api/login", { data: { password } });
      assert.ok(signIn.ok());
      const posts = [];
      page.on("request", (request) => {
        if (request.method() === "POST" && request.url() === base + "/api/studio/bookings") posts.push(request.postDataJSON());
      });
      await page.goto(base + "/studio");
      if (width === 390) await tapSection(page, "Bookings");
      else await page.getByRole("button", { name: /^Bookings/ }).click();
      await page.getByRole("button", { name: "Paste from WhatsApp" }).click();
      const textarea = page.getByLabel("WhatsApp messages");
      await textarea.fill(chat);
      await saveShot(page, `whatsapp-paste-${width}`, { fullPage: true });
      await page.getByRole("button", { name: "Review draft" }).click();
      const heading = page.getByRole("heading", { name: "Review booking draft" });
      assert.ok(await heading.evaluate((node) => node === document.activeElement));
      assert.equal(await page.getByLabel("Client name").inputValue(), name);
      assert.ok(await page.getByLabel("Client name").evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom < innerHeight;
      }));
      assert.equal(await page.getByLabel("WhatsApp number").inputValue(), "+6280000000001");
      assert.equal(await page.getByLabel("Service package").inputValue(), "");
      assert.equal(await page.getByLabel("Date", { exact: false }).inputValue(), date);
      assert.equal(await page.getByLabel("People").inputValue(), "2");
      assert.equal(await page.getByLabel("Ready by").inputValue(), "");
      assert.equal(await page.getByLabel("Makeup address").inputValue(), "Jalan Uji Coba 12");
      assert.equal(await page.getByLabel("Patokan / landmark").inputValue(), "Gedung Contoh");
      assert.equal(await page.getByLabel("Notes", { exact: true }).inputValue(), "Makeup untuk: wisuda");
      assert.ok(await page.getByText("Not found · Fill in", { exact: true }).isVisible());
      assert.ok(await page.getByText(/Check: morning or evening\?/).isVisible());
      const time = page.getByLabel("Start time");
      assert.equal(await page.getByRole("button", { name: "Save pending booking" }).isDisabled(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.equal(posts.length, 0);
      assert.match(await page.locator(".wa-missing").innerText(), /package, ready-by time/);
      if (width === 1440) {
        const source = page.locator(".wa-source");
        assert.equal(await source.locator("p").textContent(), chat);
        const form = await page.locator(".wa-review form").boundingBox();
        assert.ok(form.x + form.width < (await source.boundingBox()).x);
      }
      await saveShot(page, `whatsapp-review-${width}`, { fullPage: true });
      const fee = page.getByLabel(/Transport fee/);
      assert.equal(await fee.inputValue(), "");
      await page.getByRole("button", { name: /Use Rp\s?75\.000 from message 1/ }).click();
      assert.equal(await fee.inputValue(), "75.000");
      if (width === 390) {
        await page.getByRole("button", { name: "Edit pasted chat" }).click();
        assert.equal(await textarea.inputValue(), chat);
        await textarea.fill(chat + "\nTransport: Rp 90.000 ya kak");
        await page.getByRole("button", { name: "Review draft" }).click();
        assert.equal(await fee.inputValue(), "");
        assert.ok(await page.getByText(/Multiple transport fees found/).isVisible());
        await page.getByLabel("Service package").selectOption(String(service.id));
        await page.getByLabel("Ready by").fill("11:00");
        const save = page.getByRole("button", { name: "Save pending booking" });
        assert.ok(await save.isDisabled());
        await fee.fill("0");
        assert.ok(await save.isEnabled());
        await page.getByRole("button", { name: "Edit pasted chat" }).click();
        await page.getByRole("button", { name: "Back to bookings" }).click();
        assert.ok(await page.getByRole("button", { name: "Paste from WhatsApp" }).evaluate((node) => node === document.activeElement));
        assert.equal(posts.length, 0);
      } else {
        await page.getByLabel("Service package").selectOption(String(service.id));
        await page.getByLabel("Ready by").fill("11:00");
        assert.equal(await time.inputValue(), "07:00");
        const phone = page.getByLabel("WhatsApp number");
        await phone.clear();
        await page.getByLabel("Notes", { exact: true }).fill("Synthetic booking note");
        await time.fill("08:15");
        await page.getByLabel("Ready by").fill("11:20");
        assert.equal(await time.inputValue(), "08:15");
        assert.equal(await page.getByRole("button", { name: "Save pending booking" }).isDisabled(), true);
        await phone.fill("+6280000000001");
        await fee.focus();
        await fee.fill("65.000");
        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByRole("button", { name: "Save pending booking" }).click();
        await page.getByText("Pending booking saved", { exact: true }).waitFor();
        const detail = page.getByRole("region", { name: "Booking details" });
        await detail.getByRole("heading", { name }).waitFor();
        const dp = detail.getByRole("button", { name: "Record DP" });
        assert.ok(await dp.evaluate((node) => node.getBoundingClientRect().bottom < innerHeight));
        await saveShot(page, "saved-booking-390");
        await detail.getByRole("button", { name: "View invoice" }).click();
        await page.getByRole("button", { name: "Back to Bookings" }).click();
        await dp.click();
        assert.ok(await page.getByPlaceholder("Amount received").evaluate((node) => node === document.activeElement));
        await page.getByRole("button", { name: "Back to Bookings" }).click();
        await detail.getByRole("button", { name: "All bookings" }).click();
        await page.getByRole("button", { name: "Paste from WhatsApp" }).waitFor();
        const { bookings, invoices } = await (await page.request.get(base + "/api/studio")).json();
        const booking = bookings.find((item) => item.name === name);
        assert.equal(booking.status, "pending");
        assert.equal(booking.notes, "Synthetic booking note");
        assert.equal(booking.ready_by, "11:20");
        assert.equal(booking.time, "08:15");
        assert.equal(booking.duration, 185);
        assert.equal(booking.transport_fee, 65000);
        const invoice = invoices.find((item) => item.booking_id === booking.id);
        assert.equal(invoice.amount, service.price * 2 + 65000);
        assert.equal(invoice.paid, 0);
        assert.equal(posts.length, 1);
        assert.ok(!JSON.stringify(posts[0]).includes("Transport Rp"));
      }
    } finally {
      await context.close();
    }
  }
});

test("Studio package-only edits keep a legacy Ready by as a deadline", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 20000,
}, async (t) => {
  assert.ok(chrome, "Chrome is required in CI");
  const { base, setupKey, password, publicData } = await startStudio(t);
  const [initial, replacement] = publicData.services.filter((service) => service.duration === 120);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.route("**/*", (route) =>
    route.request().url().startsWith(base + "/") ? route.continue() : route.abort(),
  );
  assert.ok((await page.request.post(base + "/api/setup", { data: { setupKey, password } })).ok());
  const name = "TEST Legacy group booking";
  const time = "06:00";
  const ready_by = "14:00";
  const created = await page.request.post(base + "/api/bookings", { data: {
    service_id: initial.id, quoted_price: initial.price * 2, party_size: 2,
    date: addDays(publicData.today, 10), time, ready_by,
    name, phone: "+620000000000", address: "TEST Studio",
  } });
  assert.equal(created.status(), 201);
  const { id } = await created.json();
  await page.goto(base + "/studio?section=bookings");
  await page.locator(".booking-row").filter({ hasText: name }).getByRole("button", { name: "Edit booking" }).click();
  const edit = page.getByRole("dialog", { name: "Edit booking" });
  await edit.getByLabel("Service package").selectOption(String(replacement.id));
  await edit.getByRole("button", { name: "Save booking" }).click();
  await edit.waitFor({ state: "hidden" });
  const { bookings } = await (await page.request.get(base + "/api/studio")).json();
  const saved = bookings.find((booking) => booking.id === id);
  assert.deepEqual([saved.service_id, saved.time, saved.ready_by, saved.duration], [replacement.id, time, ready_by, 240]);
});

test("Studio can invoice a completed booking from Today", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 45000,
}, async (t) => {
  assert.ok(chrome, "Chrome is required in CI");
  const { base, dir, setupKey, password, publicData } = await startStudio(t);
  const service = publicData.services[0];
  const db = new DatabaseSync(join(dir, "studio.sqlite"));
  db.prepare(`
    INSERT INTO bookings (id, service_id, service_name, price, duration, date, time, name, phone, email, notes, status, token)
    VALUES ('BK-COMPLETED', ?, ?, ?, ?, ?, '08:00', 'TEST Completed booking', '+620000000000', '', '', 'completed', 'completed-token')
  `).run(service.id, service.name, service.price, service.duration, publicData.today);
  db.close();
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  assert.ok((await page.request.post(base + "/api/setup", { data: { setupKey, password } })).ok());
  await page.goto(base + "/studio?section=today");
  const week = page.getByRole("group", { name: "Jobs in the next seven days" });
  const tomorrow = week.getByRole("button").nth(1);
  await tomorrow.press("Enter");
  assert.equal(await tomorrow.getAttribute("aria-pressed"), "true");
  assert.ok(await page.getByText("No jobs scheduled for this date.").isVisible());
  const payments = page.getByRole("region", { name: "Payments to follow up" });
  assert.ok(await payments.getByText("TEST Completed booking").isVisible());
  await page.getByRole("button", { name: "Add booking" }).click();
  const bookingDate = page.getByRole("dialog").getByLabel("Date", { exact: true });
  assert.equal(await bookingDate.inputValue(), addDays(publicData.today, 1));
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Back to today’s jobs" }).click();
  await page.getByRole("button", { name: "Payments for TEST Completed booking" }).click();
  await page.getByRole("dialog", { name: "Payments for TEST Completed booking" })
    .getByRole("button", { name: "Edit booking" }).click();
  const editor = page.getByRole("dialog", { name: "Edit booking" });
  assert.ok(await editor.getByLabel("Service package").isEnabled());
  const transport = editor.getByLabel(/Transport fee/);
  assert.ok(await transport.isEnabled());
  await transport.fill("25.000");
  await saveShot(page, "studio-completed-booking-editor");
  await editor.getByText(/Check busy times/).click();
  await editor.getByText("No other busy times shown.").waitFor();
  await saveShot(page, "studio-busy-calendar");
  await editor.getByText(/Check busy times/).click();
  await editor.getByRole("button", { name: "Save booking" }).click();
  await editor.waitFor({ state: "hidden" });
  const followUp = page.getByRole("region", { name: "Payments to follow up" }).getByRole("listitem")
    .filter({ hasText: "TEST Completed booking" });
  const fullAmount = new Intl.NumberFormat("id-ID").format(service.price + 25000);
  assert.match(await followUp.innerText(), /Balance due/);
  const draft = new URL(await followUp.getByRole("link", { name: "WhatsApp draft for TEST Completed booking" }).getAttribute("href"));
  assert.ok(draft.searchParams.get("text").replace(/\s/g, "").includes(`*Sisatagihan:*Rp${fullAmount}`));
  await page.getByRole("button", { name: "View invoice for TEST Completed booking" }).click();
  const summary = page.getByRole("region", { name: "Invoice summary" });
  await summary.getByRole("button", { name: "Record payment" }).waitFor();
  await page.getByRole("button", { name: "Edit booking", exact: true }).click();
  assert.ok(await editor.getByLabel("Service package").isEnabled());
  await transport.focus();
  await transport.fill("50.000");
  await editor.getByRole("button", { name: "Save booking" }).click();
  await editor.waitFor({ state: "hidden" });
  const { invoices } = await (await page.request.get(base + "/api/studio")).json();
  assert.deepEqual(invoices.map((invoice) => [invoice.booking_id, invoice.amount, invoice.transport_fee]),
    [["BK-COMPLETED", service.price + 50000, 50000]]);
});

test("bridal price and booking action reflow at 200% text size on a narrow phone", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 844 }, reducedMotion: "reduce" });
  await page.goto(base + "/?lang=en");
  await page.locator(".hero-package p").waitFor();
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await page.evaluate(() => document.fonts.ready);
  for (const selector of [".hero-book", ".hero-package"]) {
    const bounds = await page.locator(".client-app " + selector).evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const hero = node.closest(".bridal-hero").getBoundingClientRect();
      const style = getComputedStyle(node);
      return { left: rect.left, right: rect.right, heroLeft: hero.left, heroRight: hero.right,
        maxWidth: style.maxWidth, boxSizing: style.boxSizing, whiteSpace: style.whiteSpace,
        wrap: getComputedStyle(node.parentElement).flexWrap };
    });
    assert.ok(bounds.left >= bounds.heroLeft && bounds.right <= bounds.heroRight,
      `${selector} is clipped: ${JSON.stringify(bounds)}`);
  }
});

test("desktop navigation keeps every control visible at 200% text size", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 45000,
}, async (t) => {
  const { base } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce" });
  for (const width of [1101, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const language of ["en", "id"]) {
      await page.goto(base + "/?lang=" + language);
      await page.locator(".client-app .hero-package p").waitFor();
      await page.evaluate(async () => {
        document.documentElement.style.fontSize = "200%";
        await document.fonts.ready;
      });
      // ResizeObserver reserves the resized header before clearance is measured.
      await page.waitForFunction(() => {
        const root = document.querySelector(".client-app");
        const reserved = parseFloat(root.style.getPropertyValue("--campaign-header-height"));
        return Math.abs(reserved - root.querySelector(".client-header").getBoundingClientRect().height) < 1;
      });
      const controls = page.locator(".client-header .logo, .client-header nav > a, .client-header .header-language select, .client-header .header-book");
      for (const control of await controls.all()) {
        assert.ok(await control.isVisible());
        const rect = await control.boundingBox();
        assert.ok(rect.x >= 0 && rect.x + rect.width <= width + 1,
          `${width}px ${language}: ${await control.textContent()} is clipped: ${JSON.stringify(rect)}`);
      }
      const header = await page.locator(".client-header").boundingBox();
      const heading = await page.locator(".client-app .bridal-hero h1").boundingBox();
      assert.ok(header.y + header.height <= heading.y,
        `${width}px ${language}: header overlaps hero heading`);
    }
  }
});

test("phone navigation and header keep every control reachable at 200% text size", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 45000,
}, async (t) => {
  const { base, publicData } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce" });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 568 });
    for (const language of ["en", "id"]) {
      await page.goto(base + "/?lang=" + language);
      await page.locator(".client-app .hero-package p").waitFor();
      await page.evaluate(async () => {
        document.documentElement.style.fontSize = "200%";
        await document.fonts.ready;
      });
      const nav = page.getByRole("navigation", { name: language === "en" ? "Page sections" : "Bagian halaman" });
      await nav.waitFor();
      const languageSelect = page.locator(".client-header .header-language select");
      const logoImage = page.locator(".client-header .logo-art");
      await logoImage.evaluate((image) => image.decode());
      const wordmark = await logoImage.boundingBox();
      assert.ok(Math.abs(wordmark.width / wordmark.height - 500 / 124) < 0.01,
        `${width}px ${language}: wordmark is distorted`);
      const toggle = await languageSelect.boundingBox();
      assert.ok(wordmark.x >= 0 && wordmark.x + wordmark.width <= toggle.x,
        `${width}px ${language}: wordmark collides with language picker`);
      assert.ok(await nav.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
        `${width}px ${language}: menu requires horizontal scrolling`);
      assert.ok(await nav.locator("a > span:not([aria-hidden])").evaluateAll(labels => labels.every(label => {
        const range = document.createRange();
        return [...label.textContent.matchAll(/\S+/g)].every(word => {
          range.setStart(label.firstChild, word.index);
          range.setEnd(label.firstChild, word.index + word[0].length);
          return range.getClientRects().length === 1;
        });
      })), `${width}px ${language}: a navigation word broke across two lines`);
      for (const control of [...await nav.getByRole("link").all(), languageSelect]) {
        await control.scrollIntoViewIfNeeded();
        const rect = await control.boundingBox();
        assert.ok(rect.x >= 0 && rect.x + rect.width <= width + 1,
          `${width}px ${language}: offscreen menu control ${await control.textContent()}`);
      }
      await page.route(base + "/api/public", (route) => route.fulfill({
        json: { ...publicData, settings: { ...publicData.settings, businessName: "byriendiaa Bridal Makeup and Moments Studio Jakarta" } },
      }));
      await page.reload();
      await page.locator(".client-header .logo-name").waitFor();
      await nav.waitFor();
      await page.evaluate(async () => {
        document.documentElement.style.fontSize = "200%";
        await document.fonts.ready;
      });
      const longNameToggle = await languageSelect.boundingBox();
      assert.ok(longNameToggle.x >= 0 && longNameToggle.x + longNameToggle.width <= width + 1 && longNameToggle.width >= 44,
        `${width}px ${language}: long business name hides or shrinks language picker`);
      const longName = await page.locator(".client-header .logo").boundingBox();
      assert.ok(longName.x + longName.width <= longNameToggle.x,
        `${width}px ${language}: long business name overlaps language picker`);
      await page.unroute(base + "/api/public");
    }
  }
});

test("saved brand handles keep supplied artwork after settings load without changing custom names", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 45000,
}, async (t) => {
  const { base, dir } = await startStudio(t);
  const db = new DatabaseSync(join(dir, "studio.sqlite"));
  t.after(() => db.close());
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const names = [
    { name: "byriendiaa", artwork: true },
    { name: "@byriendiaa", artwork: true },
    { name: "  @BYRIENDIAA  ", artwork: true },
    { name: "Custom Bridal Studio", artwork: false },
    { name: "@byriendiaa Studio", artwork: false },
    { name: "@@byriendiaa", artwork: false },
  ];
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const { name, artwork } of names) {
      db.prepare("UPDATE settings SET value = ? WHERE key = 'businessName'").run(JSON.stringify(name));
      await page.goto(base);
      await page.locator(".client-app .hero-package p").waitFor();
      for (const [selector, asset] of [
        [".client-header .logo", "/brand/wordmark-dark.svg"],
        [".client-footer .logo", "/brand/wordmark-dark.svg"],
      ]) {
        const logo = page.locator(selector);
        assert.equal(await logo.locator(".logo-art").count(), artwork ? 1 : 0,
          `${width}px ${name}: unexpected logo after settings loaded`);
        if (artwork) {
          const image = logo.locator(".logo-art");
          assert.equal(await image.getAttribute("src"), asset);
          assert.equal(await image.getAttribute("alt"), name);
          await image.evaluate((node) => node.decode());
        } else {
          assert.equal(await logo.locator(".logo-name").textContent(), name);
        }
      }
      assert.equal(JSON.parse(db.prepare("SELECT value FROM settings WHERE key = 'businessName'").get().value), name);
    }
  }
});

test("public and Studio pages only request local fonts and stylesheets", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  for (const path of ["/", "/studio", "/booking/example", "/invoice/example"]) {
    const page = await browser.newPage();
    const external = [];
    const fonts = [];
    page.on("response", (response) => {
      if (response.request().resourceType() === "font" && response.ok()) fonts.push(response.url());
    });
    await page.route("**/*", (route) => {
      const request = route.request();
      if (new URL(request.url()).origin === new URL(base).origin) return route.continue();
      if (["font", "stylesheet"].includes(request.resourceType())) external.push(request.url());
      return route.abort();
    });
    await page.goto(base + path);
    await page.locator("#root").locator(":scope > *").first().waitFor({ state: "attached" });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    assert.deepEqual(external, [], path);
    assert.ok(fonts.some((url) => url.endsWith(".woff2")), `${path}: no local WOFF2 loaded`);
    await page.close();
  }
});

test("public metadata follows the language and never persists in Studio", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const canonical = page.locator('head link[rel="canonical"]');
  const robots = page.locator('head meta[name="robots"]');
  const schema = page.locator('head script[type="application/ld+json"]');
  await page.goto(base + "/?lang=id&utm_source=test");
  await page.locator(".client-footer").waitFor();
  assert.match(await page.title(), /^MUA Jakarta Selatan/);
  assert.equal(await page.locator("h1").count(), 1);
  assert.equal(await canonical.getAttribute("href"), "https://byriendiaa.pages.dev/");
  await page.locator('.client-footer a[href="/studio"]').click();
  await page.locator('input[type="password"]').first().waitFor();
  assert.equal(await robots.getAttribute("content"), "noindex");
  assert.equal(await canonical.count(), 0);
  assert.equal(await schema.count(), 0);
  await page.goBack();
  await page.locator(".client-footer").waitFor();
  assert.equal(await robots.count(), 0);
  assert.equal(await schema.count(), 1);
  await page.goto(base + "/pricelists/graduation?lang=en");
  await page.locator(".guide-summary").waitFor();
  assert.match(await page.title(), /^Graduation makeup in Jakarta/);
  assert.equal(await canonical.getAttribute("href"), "https://byriendiaa.pages.dev/pricelists/graduation");
  assert.equal(JSON.parse(await schema.textContent()).description, await page.locator(".guide-summary").textContent());
});

test("startup hero keeps the Rose Gold portrait and dark text without JavaScript", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  for (const javaScriptEnabled of [true, false]) {
    const context = await browser.newContext({ javaScriptEnabled, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.route(base + "/api/public", (route) => route.abort());
    if (javaScriptEnabled) await page.route("**/assets/*.js", (route) => route.abort());
    await page.goto(base + "/", { waitUntil: "domcontentloaded" });
    const heading = page.locator("#catalog-startup h1");
    assert.equal(await heading.evaluate((node) => getComputedStyle(node).color), "rgb(53, 32, 46)");
    assert.match(await page.locator("#catalog-startup .orbit-hero").evaluate(node => getComputedStyle(node).backgroundImage), /rose-gold\.webp/);
    assert.match(await page.locator("#catalog-startup picture img").evaluate(node => getComputedStyle(node).maskImage), /orbit-bride-mask/);
    const wordmark = page.locator("#catalog-startup .logo-art");
    await wordmark.evaluate((image) => image.decode());
    const bounds = await wordmark.boundingBox();
    assert.ok(Math.abs(bounds.width / bounds.height - 500 / 124) < 0.01,
      "Startup wordmark must keep its intrinsic proportions, not the portrait crop");
    await context.close();
  }
});

test("startup pricelist action reaches an original PDF while the app cannot load", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  for (const javaScriptEnabled of [true, false]) {
    const context = await browser.newContext({ javaScriptEnabled });
    const page = await context.newPage();
    if (javaScriptEnabled) await page.route("**/assets/*.js", (route) => route.abort());
    await page.goto(base + "/", { waitUntil: "domcontentloaded" });
    const action = page.locator("#catalog-startup .hero-book");
    const destination = new URL(await action.getAttribute("href"), base);
    const response = await page.request.get(destination.href);
    assert.equal(response.status(), 200);
    assert.match(response.headers()["content-type"], /application\/pdf/);
    assert.equal((await response.body()).subarray(0, 5).toString(), "%PDF-");
    await context.close();
  }
});

test("mobile navigation overlays Orbit then gains a solid background, including reduced motion", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion });
    const page = await context.newPage();
    await page.goto(base + "/?lang=en");
    await page.locator(".hero-package p").waitFor();
    const header = page.locator(".client-app > header");
    assert.equal(await header.getAttribute("data-past-hero"), "false");
    assert.deepEqual(await header.evaluate((node) => {
      const style = getComputedStyle(node);
      return [style.position, style.backgroundColor, style.color];
    }), ["fixed", "rgba(0, 0, 0, 0)", "rgb(53, 32, 46)"]);
    assert.equal(await page.locator(".client-app .bridal-hero").evaluate((node) => node.getBoundingClientRect().top), 0);
    const nav = page.getByRole("navigation", { name: "Page sections" });
    await nav.waitFor();
    assert.equal(await nav.evaluate((node) => getComputedStyle(node).position), "fixed");
    const languageControl = await page.locator(".header-language").evaluate((node) => {
      const control = node.getBoundingClientRect();
      const select = node.querySelector("select").getBoundingClientRect();
      const arrow = node.querySelector(".language-chevron").getBoundingClientRect();
      return {
        fillsMenu: Math.abs(control.width - select.width) < 1,
        containsArrow: arrow.left > select.left && arrow.right < select.right,
        centerDifference: Math.abs(select.y + select.height / 2 - arrow.y - arrow.height / 2),
      };
    });
    assert.ok(languageControl.fillsMenu, "Mobile language select fills its control");
    assert.ok(languageControl.containsArrow, "Mobile language chevron stays inside its select");
    assert.ok(languageControl.centerDifference < 1, "Mobile language chevron is vertically centered");
    await page.evaluate(() => window.scrollTo(0, document.querySelector(".client-app .bridal-hero").offsetHeight + 10));
    await page.waitForFunction(() => document.querySelector(".client-app > header").dataset.pastHero === "true");
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".client-app > header")).backgroundColor !== "rgba(0, 0, 0, 0)");
    assert.equal(await header.evaluate((node) => node.getBoundingClientRect().top), 0);
    assert.equal(await page.locator(".silk-backdrop canvas").count(), 0);
    if (reducedMotion === "reduce") assert.equal(await header.evaluate((node) => getComputedStyle(node).transitionDuration), "0s");
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(() => document.querySelector(".client-app > header").dataset.pastHero === "false");
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".client-app > header")).backgroundColor === "rgba(0, 0, 0, 0)");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await context.close();
  }
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(base + "/?lang=en");
  await page.locator(".client-app .hero-package p").waitFor();
  const controls = await page.locator(".client-header nav > a, .header-language select, .header-book").evaluateAll((nodes) => nodes.map((node) => {
    const { y, height } = node.getBoundingClientRect();
    return { center: y + height / 2, height };
  }));
  assert.ok(Math.max(...controls.map(({ center }) => center)) - Math.min(...controls.map(({ center }) => center)) < 1, "Header controls share a centerline");
  assert.ok(Math.max(...controls.map(({ height }) => height)) - Math.min(...controls.map(({ height }) => height)) < 1, "Header controls share a target height");
  assert.equal(await page.locator(".header-language > span:first-child").getAttribute("class"), "sr-only");
  const studio = await page.locator(".client-header nav > a[href='/studio']").evaluate((node) => {
    const link = node.getBoundingClientRect(), arrow = node.querySelector("svg").getBoundingClientRect();
    return { link: link.y + link.height / 2, arrow: arrow.y + arrow.height / 2 };
  });
  assert.ok(Math.abs(studio.link - studio.arrow) < 1, "Studio arrow shares the navigation centerline");
  const language = await page.locator(".header-language").evaluate((node) => {
    const select = node.querySelector("select"), arrow = node.querySelector(".language-chevron");
    const selectBox = select.getBoundingClientRect(), arrowBox = arrow.getBoundingClientRect();
    return { select: selectBox.y + selectBox.height / 2, arrow: arrowBox.y + arrowBox.height / 2,
      appearance: getComputedStyle(select).appearance, pointerEvents: getComputedStyle(arrow).pointerEvents };
  });
  assert.ok(Math.abs(language.select - language.arrow) < 1, "Language chevron shares the select centerline");
  assert.deepEqual([language.appearance, language.pointerEvents], ["none", "none"]);
  const tablet = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  const tabletPage = await tablet.newPage();
  await tabletPage.goto(base + "/?lang=en");
  await tabletPage.getByRole("button", { name: "Toggle navigation" }).click();
  const tabletSelect = tabletPage.getByRole("combobox", { name: "Bahasa / Language" });
  assert.ok(await tabletSelect.evaluate((node) => parseFloat(getComputedStyle(node).fontSize) >= 16),
    "Touch-tablet language controls avoid automatic input zoom");
  await tablet.close();
});

test("portfolio only loads the Arc near the rail and restores the strip if WebGL is lost", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 864 } });
  await page.goto(base + "/?lang=en");
  const rail = page.locator("#portrait-rail");
  await rail.waitFor();
  const requestedArc = () => page.evaluate(() => performance.getEntriesByType("resource").some(({ name }) => /arc-gallery-/.test(name)));
  assert.equal(await requestedArc(), false);
  const supported = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true }));
  await rail.scrollIntoViewIfNeeded();
  if (supported) {
    const canvas = page.locator(".arc-gallery-canvas");
    await rail.locator("[data-arc-texture]").first().waitFor({ state: "attached" });
    assert.equal(await requestedArc(), true);
    await canvas.dispatchEvent("webglcontextlost");
    await canvas.waitFor({ state: "detached" });
    assert.equal(await rail.locator("[data-arc-texture]").count(), 0);
  }
  assert.equal(await rail.locator("li").count(), 8);
  await rail.press("End");
  assert.ok(await rail.evaluate((node) => node.scrollLeft > 0));
});

test("desktop portrait dragging tracks the mouse and snaps after release without clicking", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await page.goto(base + "/?lang=en");
  const rail = page.locator("#portrait-rail");
  const image = rail.locator("img").first();
  await image.scrollIntoViewIfNeeded();
  if (await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true }))) {
    await rail.locator("[data-arc-texture]").first().waitFor({ state: "attached" });
  }
  await rail.evaluate((node) => {
    node.addEventListener("click", () => { node.dataset.clicked = "true"; });
    node.addEventListener("dragstart", () => { node.dataset.nativeDrag = "true"; });
  });
  const box = await image.boundingBox();
  const x = Math.round(box.x + box.width * 0.72);
  const y = Math.round(box.y + box.height * 0.6);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 80, y, { steps: 4 });
  const tracking = await rail.evaluate((node) => node.scrollLeft);
  assert.ok(Math.abs(tracking - 80) <= 1, `Expected 80 px of scroll while dragging; got ${tracking}`);
  await page.mouse.move(x - 150, y, { steps: 2 });
  await page.mouse.up();
  await page.waitForFunction(() => {
    const node = document.querySelector("#portrait-rail");
    const next = node.children[1].offsetLeft - node.children[0].offsetLeft;
    return node.scrollLeft >= next - 1 && getComputedStyle(node).scrollSnapType === "x mandatory";
  });
  assert.equal(await rail.getAttribute("data-native-drag"), null);
  assert.equal(await rail.getAttribute("data-clicked"), null);
  await page.mouse.click(x, y);
  assert.equal(await rail.getAttribute("data-clicked"), "true");
  const viewer = page.getByRole("dialog", { name: "Full screen" });
  await viewer.waitFor();
  await page.keyboard.press("Escape");
  await viewer.waitFor({ state: "detached" });
  await saveShot(page, "desktop-portrait-after-mouse-drag");

  await rail.evaluate((node) => { node.scrollLeft = 0; });
  const railBox = await rail.boundingBox();
  const top = Math.ceil(railBox.y);
  await page.mouse.move(x, top + 2);
  await page.mouse.down();
  await page.mouse.move(x - 2, top - 2);
  await page.mouse.move(x - 80, top - 2, { steps: 4 });
  const trackingOutside = await rail.evaluate((node) => node.scrollLeft);
  assert.ok(Math.abs(trackingOutside - 80) <= 1, `Expected 80 px after leaving the rail before activation; got ${trackingOutside}`);
  await page.mouse.up();
});

test("desktop package hero progressively rotates real photographs and shares pause", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 60000,
}, async (t) => {
  const { base, publicData } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "no-preference" });
  const page = await context.newPage();
  const photographs = [];
  page.on("request", (request) => {
    if (/\/looks\/(the-graduation|the-guest|the-moment)-portrait-(1920|2560)\.webp$/.test(request.url())) photographs.push(request.url());
  });
  await page.clock.install({ time: new Date("2026-12-03T13:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-03T13:00:00Z"));
  await page.goto(base + "/?lang=en");
  await page.locator('.hero-slide img[src$="the-graduation-portrait-1920.webp"]').waitFor({ state: "attached" });
  const name = page.locator(".client-app .hero-package > span");
  assert.equal(await name.textContent(), "The Bride");
  assert.equal(photographs.length, 1, "Only the next hero photo is fetched while the bride shows");
  await page.clock.runFor(4990);
  assert.equal(await name.textContent(), "The Bride");
  await page.clock.runFor(20);
  assert.equal(await name.textContent(), "The Graduate");
  const pause = page.getByRole("button", { name: "Pause animation", exact: true });
  assert.equal(await pause.count(), 1, "One shared motion control");
  await pause.evaluate((node) => node.click());
  await page.clock.runFor(15000);
  assert.equal(await name.textContent(), "The Graduate", "Pause stops the slideshow as well as the silk");
  await page.getByRole("button", { name: "Resume animation", exact: true }).evaluate((node) => node.click());
  for (const [category, photo] of [
    ["The Guest", "the-guest-portrait"],
    ["The Moments", "softly-sculpted"],
    ["The Bride", "the-bride-portrait"],
  ]) {
    await page.locator(`.hero-slide[data-photo="${photo}"] img`).waitFor({ state: "attached" });
    await page.waitForFunction(() => [...document.querySelectorAll(".hero-slide img")].every((image) => image.complete));
    await page.clock.runFor(5010);
    assert.equal(await name.textContent(), category);
    const startingPrice = Math.min(...publicData.services.filter((service) => service.category === category).map((service) => service.price));
    assert.ok((await page.locator(".hero-package p").textContent()).includes(new Intl.NumberFormat("id-ID").format(startingPrice)));
  }
  assert.equal(await page.locator(".hero-slide").count(), 4, "No substitute Engagement or Companion photographs");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator(".silk-motion-toggle").waitFor({ state: "detached" });
  assert.equal(await name.textContent(), "The Bride");
  assert.equal(await page.locator(".hero-slide").count(), 1);
  await context.close();

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "no-preference" });
  const extraHeroPhotos = [];
  phone.on("request", (request) => { if (/\/looks\/(the-graduation|the-guest|the-moment)-portrait-(1920|2560)\.webp$/.test(request.url())) extraHeroPhotos.push(request.url()); });
  await phone.goto(base + "/?lang=en");
  await phone.locator(".hero-package p").waitFor();
  await phone.clock.install();
  await phone.clock.runFor(20000);
  assert.equal(await phone.locator(".client-app .hero-package > span").textContent(), "The Bride");
  assert.equal(await phone.locator(".hero-slide").count(), 1);
  assert.equal(await phone.locator(".silk-motion-toggle").count(), 0);
  assert.deepEqual(extraHeroPhotos, [], "Phone never requests additional hero images");
});

test("Vitra carries the selected price and service into booking and returns focus on close", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, publicData } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await page.goto(base + "/");
  await page.locator(".client-app .hero-package p").waitFor();
  assert.ok(await page.locator(".client-app.rose-gold .orbit-hero .orbit-slice").first().isVisible());
  assert.equal(await page.locator("#services").getAttribute("data-pricing"), "vitra");
  await page.locator(".vt-category").selectOption("The Bride");
  const card = page.getByRole("article", { name: "The Bride" });
  const retouch = publicData.services.find(item => item.category === "The Bride" && item.name.includes("Retouch"));
  await card.getByRole("radio", { name: /Makeup saja/ }).press("ArrowDown");
  const price = retouch.price.toLocaleString("id-ID");
  assert.ok((await card.locator(".vt-amount").innerText()).includes(price));
  const book = card.getByRole("button", { name: /Cek jadwal: The Bride, Dengan retouch/ });
  await book.press("Enter");
  const dialog = page.getByRole("dialog");
  assert.equal(await dialog.locator("select").first().inputValue(), String(retouch.id));
  assert.ok((await dialog.locator(".booking-service").innerText()).includes(price));
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.ok(await book.evaluate(button => document.activeElement === button));
});

test("footer links preserve language and focus and link to Rien's profiles", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const footer = page.getByRole("contentinfo");
  for (const [width, lang] of [[320, "id"], [1440, "en"]]) {
    await page.setViewportSize({ width, height: 840 });
    await page.goto(`${base}/?lang=${lang}`);
    await footer.waitFor();
    for (const [name, url] of [["Instagram", "https://www.instagram.com/byriendiaa/"], ["TikTok", "https://www.tiktok.com/@byriendiaa"]]) {
      assert.equal(await footer.getByRole("link", { name }).getAttribute("href"), url);
    }
    const guides = await footer.locator('a[href^="/pricelists/"]').evaluateAll(links => links.map(link => link.getAttribute("href")));
    assert.deepEqual(guides, ["bride", "graduation", "guest", "moment"].map(key => `/pricelists/${key}?lang=${lang}`));
    for (const id of ["services", "the-looks", "how-it-works", "main-content"]) {
      await footer.locator(`a[href="#${id}"]`).press("Enter");
      assert.equal(await page.evaluate(() => document.activeElement.closest("[id]:is(main,section)")?.id), id);
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    assert.ok(await footer.evaluate(el => el.scrollWidth <= el.clientWidth));
  }
});

test("short phone hero and footer clear the bottom navigation without covering the booking dialog", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, publicData } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, reducedMotion: "reduce",
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 34 } });
  await page.goto(base + "/?lang=id");
  const nav = page.getByRole("navigation", { name: "Bagian halaman" });
  const book = page.locator(".client-app button.hero-book");
  await book.waitFor();
  await nav.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const menu = await nav.boundingBox();
  assert.ok(Math.abs(568 - menu.y - menu.height - 42) < 1, "Includes the 34 px safe area and 8 px gutter");
  await saveShot(page, "short-phone-safe-area-hero");
  for (const [label, locator] of [["Booking button", book], ["Package price", page.locator(".client-app .hero-package p")]]) {
    const rect = await locator.boundingBox();
    assert.ok(rect.y >= 0 && rect.y + rect.height <= menu.y, `${label} ends at ${rect.y + rect.height}, menu starts at ${menu.y}`);
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const headerBottom = await page.locator(".client-app > header").evaluate(el => el.getBoundingClientRect().bottom);
  for (const control of await page.locator(".client-footer > *").all()) {
    const rect = await control.boundingBox();
    assert.ok(rect.y >= headerBottom && rect.y + rect.height <= menu.y, "Footer content clears both fixed menus");
  }
  await saveShot(page, "short-phone-safe-area-footer");
  await page.evaluate(() => window.scrollTo(0, 0));
  await book.click();
  const dialog = page.locator("dialog:modal");
  await dialog.locator('input[type="date"]').fill(addDays(publicData.today, 8));
  await dialog.locator(".time-button").first().press("Space");
  const next = dialog.locator(".booking-continue button");
  const nextRect = await next.boundingBox();
  assert.ok(nextRect.y >= 0 && nextRect.y + nextRect.height <= 568 - 34, "Booking action clears the safe area");
  await saveShot(page, "short-phone-safe-area-booking");
  await next.click();
  assert.equal(await dialog.locator("#booking-request").getAttribute("data-step"), "1");
});

test("the rotated desktop hero restores the Bride when rotation becomes unavailable", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  for (const stopRotation of [
    (page) => page.emulateMedia({ reducedMotion: "reduce" }),
    (page) => page.setViewportSize({ width: 760, height: 844 }),
  ]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: "no-preference" });
    try {
      await page.goto(base + "/?lang=en");
      const bride = page.locator('.hero-slide[data-photo="the-bride-portrait"]');
      await bride.locator("img").waitFor();
      await page.waitForFunction(() => {
        const slide = document.querySelector('.hero-slide[data-photo="the-bride-portrait"]');
        return slide.dataset.active === "false" && slide.getAnimations().length > 0;
      });
      await bride.evaluate((slide) => Promise.allSettled(slide.getAnimations().map(({ finished }) => finished)));
      assert.equal(await bride.evaluate((slide) => getComputedStyle(slide).opacity), "0");
      await stopRotation(page);
      await page.getByRole("button", { name: "Pause animation", exact: true }).waitFor({ state: "detached" });
      assert.equal(await page.locator(".hero-slide").count(), 1);
      assert.equal(await bride.evaluate((slide) => getComputedStyle(slide).opacity), "1", "The only remaining photo is visible");
    } finally {
      await page.close();
    }
  }
});

test("landing choreography loads on scroll and stays out of reduced motion, save-data and Studio", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const viewport = { width: 390, height: 844 };
  const loaded = () => performance.getEntriesByType("resource").some(({ name }) => /campaign-depth-/.test(name));
  const page = await browser.newPage({ viewport, isMobile: true, hasTouch: true, reducedMotion: "no-preference" });
  const isChoreography = (request) => /campaign-depth-/.test(request.url());
  const choreographyRequests = [];
  page.on("request", (request) => {
    if (isChoreography(request)) choreographyRequests.push(request);
  });
  // Keep the one-shot reveal active until the reduced-motion change can interrupt it.
  const clockStart = Date.now();
  await page.clock.install({ time: clockStart });
  await page.clock.pauseAt(clockStart + 60_000);
  await page.goto(base + "/?lang=en");
  const portfolioTitle = page.locator("#portfolio-title");
  await portfolioTitle.waitFor();
  assert.equal(choreographyRequests.length, 0);
  const choreographyLoaded = page.waitForEvent("requestfinished", isChoreography);
  await page.evaluate(() => window.scrollTo(0, 160));
  await choreographyLoaded;
  assert.equal(await page.locator(".client-app .bridal-hero-photo").evaluate((node) => node.style.transform), "");
  await portfolioTitle.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForFunction(() => document.querySelector("#portfolio-title").style.transform !== "");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => {
    const title = document.querySelector("#portfolio-title");
    return title.style.transform === "" && title.style.opacity === "";
  });
  assert.equal(await page.locator("#portrait-rail li").count(), 8);
  await page.close();

  for (const mode of ["reduce", "save-data", "studio"]) {
    const page = await browser.newPage({ viewport, reducedMotion: mode === "reduce" ? "reduce" : "no-preference" });
    if (mode === "save-data") {
      await page.addInitScript(() => Object.defineProperty(navigator.connection, "saveData", { value: true }));
    }
    await page.goto(base + (mode === "studio" ? "/studio?lang=en" : "/?lang=en"));
    if (mode === "studio") {
      await page.getByLabel("Studio password").waitFor();
    } else {
      await page.locator("#portfolio-title").evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    }
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.evaluate(loaded), false, mode);
    await page.close();
  }
});

test("browser booking and Studio regressions", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 180000,
}, async (t) => {
  assert.ok(chrome, "Chrome is required in CI");
  const { base, dir, setupKey, password, publicData } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const day = addDays(publicData.today, 8);
  const service = publicData.services[0];
  const indonesianServiceName = service.name.replace("Makeup Only", "Makeup saja");

  async function newPage(width, options = {}) {
    const context = await browser.newContext({
      viewport: { width, height: width > 680 ? 1000 : 844 },
      isMobile: width <= 680,
      hasTouch: width <= 680,
      reducedMotion: "reduce",
      timezoneId: "Asia/Makassar",
      ...options,
    });
    await context.route("**/*", (route) =>
      route.request().url().startsWith(base + "/") ? route.continue() : route.abort(),
    );
    return context.newPage();
  }

  await t.test("the landing portrait loads before public catalog data", async () => {
    const page = await newPage(390, { reducedMotion: "no-preference" });
    const bookingChunks = [];
    const privateLinkChunks = [];
    page.on("request", (request) => {
      if (/\/assets\/booking-[^/]+\.js$/.test(request.url())) bookingChunks.push(request.url());
      if (/\/assets\/public-(booking|invoice)-[^/]+\.js$/.test(request.url())) privateLinkChunks.push(request.url());
    });
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    try {
      await page.route(base + "/api/public", async (route) => {
        await pending;
        await route.continue();
      });
      await page.goto(base + "/?lang=en", { waitUntil: "domcontentloaded" });
      const startup = page.locator("#catalog-startup");
      await startup.waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll("[data-catalog-style]")].every((sheet) => sheet.media === "all"));
      const wordmark = startup.locator(".logo-art");
      await wordmark.evaluate((image) => image.decode());
      const wordmarkBounds = await wordmark.boundingBox();
      assert.ok(Math.abs(wordmarkBounds.width / wordmarkBounds.height - 500 / 124) < 0.01,
        "The wordmark must keep its proportions while catalog data loads");
      const portrait = startup.locator(".bridal-hero-photo img");
      await page.waitForFunction(() => document.querySelector("#catalog-startup .bridal-hero-photo img")?.naturalWidth > 0);
      assert.match(await portrait.getAttribute("srcset"), /the-bride-portrait-480\.webp 480w/);
      const startupSource = await portrait.evaluate((image) => image.currentSrc);
      assert.match(startupSource, /the-bride-portrait-1365\.avif$/);
      const portraitSize = await portrait.evaluate(async (image) => {
        const source = new Image();
        source.src = image.currentSrc;
        await source.decode();
        const { width, height } = image.getBoundingClientRect();
        return { width, height, pixelsWide: source.naturalWidth, pixelsTall: source.naturalHeight };
      });
      assert.ok(portraitSize.pixelsWide >= portraitSize.width && portraitSize.pixelsTall >= portraitSize.height,
        `The mobile cover portrait must not be upscaled: ${JSON.stringify(portraitSize)}`);
      assert.deepEqual(await page.evaluate((url) => performance.getEntriesByName(url).map(({ initiatorType }) => initiatorType), startupSource), ["link"]);
      assert.equal(await page.locator(".vt-card").count(), 0);
      release();
      await page.locator(".hero-image").waitFor();
      await page.waitForFunction((url) => document.querySelector(".hero-image").currentSrc === url, startupSource,
        { timeout: 5000 }).catch(async () => {
          const current = await page.locator(".hero-image").evaluate((image) => ({
            currentSrc: image.currentSrc, sizes: image.sizes,
            sources: image.parentElement.innerHTML, viewport: innerWidth,
          }));
          assert.fail(`Startup and hydrated portraits must reuse ${startupSource}: ${JSON.stringify(current)}`);
        });
      assert.equal(await startup.isVisible(), false);
      assert.deepEqual(await page.locator(".gallery-caption").first().evaluate((node) => {
        const { opacity, transform, transitionDuration } = getComputedStyle(node);
        return [opacity, transform, transitionDuration];
      }), ["1", "none", "0s"]);
      assert.equal(bookingChunks.length, 0);
      assert.deepEqual(privateLinkChunks, []);
      await page.locator(".gallery-book").first().press("Enter");
      assert.deepEqual(await page.locator(".client-app .gallery-intro").evaluate((node) => {
        const { opacity, transform, transitionDuration } = getComputedStyle(node);
        return [opacity, transform, transitionDuration];
      }), ["1", "none", "0s"]);
      const close = page.getByRole("button", { name: "Close dialog" });
      await page.locator("dialog .date-grid").waitFor();
      assert.equal(bookingChunks.length, 1);
      await close.press("Escape");
      assert.ok(await page.locator(".gallery-book").first().evaluate((node) => node === document.activeElement));
    } finally {
      release();
      await page.context().close();
    }
  });

  await t.test("homepage display type is preloaded without changing booking controls", async () => {
    const page = await newPage(390);
    try {
      const fontResponse = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/fonts/EditorialNew-Italic.woff2",
      );
      await page.goto(base + "/?lang=en");
      assert.ok((await fontResponse).ok());
      const hero = page.locator(".client-app .gallery-intro h1");
      await hero.waitFor();
      assert.match(await hero.evaluate((node) => getComputedStyle(node).fontFamily), /^"?Neue Montreal"?,/);
      assert.match(await hero.locator("em").evaluate((node) => getComputedStyle(node).fontFamily), /^"?Editorial New"?,/);
      assert.equal(await hero.locator("em").evaluate((node) => getComputedStyle(node).fontStyle), "italic");
      await page.locator(".vt-cta").first().press("Enter");
      const dialog = page.locator("dialog .date-grid");
      await dialog.waitFor();
      assert.doesNotMatch(await dialog.evaluate((node) => getComputedStyle(node.closest("dialog").querySelector("h2")).fontFamily), /Editorial New/);
      assert.match(await page.locator("dialog.editorial-title .modal-head h2 em").evaluate((node) => getComputedStyle(node).fontFamily), /Editorial New/);
    } finally {
      await page.context().close();
    }
  });

  await t.test("silk and parallax run only on motion-capable desktop, never on Save-Data or in Studio", async () => {
    const silkBytes = () => performance.getEntriesByType("resource")
      .find(({ name }) => /silk-flow-.*\.js$/.test(name))?.decodedBodySize;
    for (const { width = 1440, saveData, desktopMotion, ...options } of [
      { width: 390 },
      { reducedMotion: "reduce" },
      { hasTouch: true },
      { saveData: true },
      { desktopMotion: true },
    ]) {
      const page = await newPage(width, { reducedMotion: "no-preference", ...options });
      try {
        if (saveData) await page.addInitScript(() => Object.defineProperty(navigator.connection, "saveData", { value: true }));
        await page.goto(base + "/?lang=en");
        await page.locator(".hero-package p").waitFor();
        await page.evaluate(() => window.scrollTo(0, 350));
        if (desktopMotion) {
          const overlay = await page.locator(".silk-intro").evaluate(node => getComputedStyle(node, "::after").backgroundColor);
          assert.equal(overlay, "color(srgb 1 0.956863 0.909804 / 0.57)", "Desktop silk uses the Rose Gold overlay");
          await page.waitForFunction(() => document.querySelector(".client-app .bridal-hero-photo").style.transform.includes("translate3d"));
          await page.locator(".silk-backdrop canvas").waitFor();
          const bytes = await page.evaluate(silkBytes);
          assert.ok(bytes > 0 && bytes < 16 * 1024, "Only the lightweight FLOW renderer should ship");
          const pause = page.getByRole("button", { name: "Pause animation", exact: true });
          await pause.click();
          const resume = page.getByRole("button", { name: "Resume animation", exact: true });
          await resume.waitFor();
          await page.waitForFunction(() => document.querySelector(".silk-backdrop canvas")?.width === 640);
          const frameHash = async () => {
            const data = await page.locator(".silk-backdrop canvas").evaluate(async (canvas) => {
              await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
              return canvas.toDataURL();
            });
            return createHash("sha256").update(data).digest("hex");
          };
          const still = await frameHash();
          assert.equal(await frameHash(), still, "Pause freezes the rendered silk");
          await resume.press("Enter");
          await pause.waitFor();
          await page.waitForFunction(() => document.querySelector(".silk-backdrop canvas")?.width === 240);
          assert.notEqual(await frameHash(), await frameHash(), "Keyboard resume advances the rendered silk");
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          await page.locator(".silk-backdrop canvas").waitFor({ state: "detached" });
          await page.evaluate(() => window.scrollTo(0, 350));
          await page.locator(".silk-backdrop canvas").waitFor();
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.locator(".silk-backdrop canvas").waitFor({ state: "detached" });
        } else {
          assert.equal(await page.locator(".silk-backdrop canvas").count(), 0);
          assert.equal(await page.evaluate(silkBytes), undefined);
        }
        assert.equal(await page.locator(".client-app .bridal-hero-photo").evaluate((node) => getComputedStyle(node).transform), "none");
        assert.equal(await page.locator(".silk-motion-toggle").count(), 0);
        assert.match(await page.locator(".silk-backdrop").evaluate((node) => getComputedStyle(node).backgroundImage), /rose-gold\.webp/);
        await page.goto(base + "/studio?lang=en");
        await page.getByLabel("Studio password").waitFor();
        assert.equal(await page.evaluate(silkBytes), undefined);
      } finally { await page.context().close(); }
    }
  });

  await t.test("the mobile homepage shows the configured service area", async () => {
    const page = await newPage(390);
    try {
      const location = "Jakarta Selatan and Jakarta Pusat by appointment";
      await page.route(base + "/api/public", async (route) => {
        const data = await (await route.fetch()).json();
        await route.fulfill({ json: { ...data, settings: { ...data.settings, location } } });
      });
      await page.goto(base + "/?lang=en");
      const serviceArea = page.locator("#services").getByText(location, { exact: true });
      await serviceArea.waitFor({ state: "visible" });
      assert.equal(await page.locator(".orbit-location").innerText(), "In studio or at your location");
    } finally {
      await page.context().close();
    }
  });

  await t.test("public catalog outage keeps the portfolio and pricelists available and can retry", async () => {
    const page = await newPage(390);
    try {
      await page.route(base + "/api/public", (route) => route.abort());
      await page.goto(base + "/?lang=en");
      await page.getByText(/^Current prices and dates are unavailable/).waitFor();
      assert.ok(await page.locator(".hero-image").isVisible());
      assert.ok(await page.locator(".portrait-rail").isVisible());
      assert.equal(await page.locator(".pricelist-card a[download]").count(), 4);
      assert.equal(await page.locator(".vt-card").count(), 0);
      assert.equal(await page.locator(".package-gallery button.gallery-book, .gallery-price").count(), 0);
      assert.equal(await page.locator(".package-gallery .portrait-open").count(), 4);
      assert.equal(await page.locator(".package-gallery a").count(), 4);
      await page.unroute(base + "/api/public");
      await page.getByRole("button", { name: "Try again" }).click();
      await page.locator(".vt-card").first().waitFor();
    } finally {
      await page.context().close();
    }
  });

  await t.test("full-screen swipes track touch, cancel cleanly and respect reduced motion", async () => {
    const page = await newPage(390, { reducedMotion: "no-preference" });
    try {
      await page.goto(base + "/?lang=en");
      const photos = page.locator(".package-gallery .portrait-open");
      await photos.first().tap();
      const viewer = page.getByRole("dialog", { name: "Full screen" });
      const session = await page.context().newCDPSession(page);
      const touch = (type, x) => session.send("Input.dispatchTouchEvent", {
        type, touchPoints: x ? [{ x, y: 380 }] : [],
      });
      const drag = async () => {
        await touch("touchStart", 310);
        for (const x of [280, 240, 200, 160]) await touch("touchMove", x);
      };
      const position = async () => (await viewer.locator("figure").boundingBox()).x;
      await viewer.getByText("The Bride").waitFor();
      await drag();
      assert.ok(await position() < -50);
      await touch("touchCancel");
      await viewer.getByText("The Bride").waitFor();
      assert.equal(await position(), 0);
      await drag();
      await touch("touchEnd");
      await viewer.getByText("The Graduate").waitFor();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.waitForFunction(() => document.querySelector(".photo-viewer figure").getBoundingClientRect().x === 0);
      await drag();
      assert.equal(await position(), 0);
      await touch("touchEnd");
      await viewer.getByText("The Guest").waitFor();
      await page.keyboard.press("Escape");
      // Native close briefly focuses the opener before onClose restores the selected portrait.
      await page.locator("dialog.photo-viewer").waitFor({ state: "detached" });
      assert.ok(await photos.nth(2).evaluate(el => el === document.activeElement));
    } finally { await page.context().close(); }
  });

  await t.test("phone look counter follows the rail and full-screen photos return to the selected look", async () => {
    const page = await newPage(390);
    try {
      await page.goto(base);
      const hero = page.locator(".client-app .bridal-hero-photo");
      assert.ok(await hero.evaluate((el) => {
        const portrait = getComputedStyle(el.querySelector("img"));
        return portrait.maskImage.includes("orbit-bride-mask") && portrait.filter === "none";
      }));
      const counter = page.locator(".look-position output");
      const gallery = page.locator(".package-gallery");
      assert.equal(await counter.innerText(), "1 / 4");
      await gallery.evaluate((el) => el.scrollTo({ left: el.scrollWidth, behavior: "instant" }));
      await counter.filter({ hasText: "4 / 4" }).waitFor();
      await page.getByRole("button", { name: "Tampilkan foto: The Graduate" }).tap();
      await counter.filter({ hasText: "2 / 4" }).waitFor();
      await gallery.locator(".portrait-open").nth(1).tap();
      const viewer = page.getByRole("dialog", { name: "Layar penuh" });
      await viewer.getByText("The Graduate").waitFor();
      assert.equal(await viewer.locator("img").evaluate((el) => getComputedStyle(el).filter), "none");
      await page.keyboard.press("ArrowRight");
      await viewer.getByText("The Guest").waitFor();
      const next = viewer.getByRole("button", { name: "Potret berikutnya" });
      await next.click();
      await viewer.getByText("The Moments").waitFor();
      assert.match(await viewer.locator("img").getAttribute("src"), /softly-sculpted-853\.webp$/);
      assert.ok(await next.isDisabled());
      assert.ok(await next.evaluate((el) => el === document.activeElement));
      await page.keyboard.press("ArrowLeft");
      await viewer.getByText("The Guest").waitFor();
      assert.equal(await counter.textContent(), "2 / 4");
      await page.keyboard.press("Escape");
      await counter.filter({ hasText: "3 / 4" }).waitFor();
      await gallery.locator(".portrait-open:focus").waitFor();
      assert.ok(await gallery.locator(".portrait-open").nth(2).evaluate((el) => el === document.activeElement));
    } finally {
      await page.context().close();
    }
  });

  await t.test("tablet photo viewer returns to the selected row of the package grid", async () => {
    const page = await newPage(820, { viewport: { width: 820, height: 600 } });
    try {
      await page.goto(base + "/?lang=en");
      const photos = page.locator(".package-gallery .portrait-open");
      await photos.first().evaluate((button) => button.scrollIntoView({ block: "center", behavior: "instant" }));
      assert.ok((await photos.nth(2).boundingBox()).y >= 600);
      await photos.first().click();
      const viewer = page.getByRole("dialog", { name: "Full screen" });
      await viewer.waitFor();
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await viewer.getByText("The Guest").waitFor();
      await page.keyboard.press("Escape");
      await photos.nth(2).and(page.locator(":focus")).waitFor();
      const box = await photos.nth(2).boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= 600);
    } finally {
      await page.context().close();
    }
  });

  await t.test("phone package comparisons leave prices, durations and booking actions visible", async () => {
    const page = await newPage(390);
    try {
      await page.goto(base + "/?pricing=classic");
      const card = page.locator(".service-card").first();
      const rows = card.locator(".service-variants li");
      await rows.first().waitFor();
      assert.equal(await rows.count(), 2);
      for (const row of await rows.all()) {
        assert.ok(await row.locator(".service-variant-description").isHidden());
        await row.getByText("Rincian paket").tap();
      }
      for (const row of await rows.all()) {
        assert.ok(await row.locator(".service-variant-description").isVisible());
        assert.match(await row.locator(".service-variant-summary").innerText(), /Rp.*[\s\S]+jam/);
        assert.ok(await row.locator(".service-variant-book").isVisible());
      }
      await rows.first().getByText("Rincian paket").tap();
      assert.ok(await rows.last().locator(".service-variant-description").isVisible());
      await rows.last().locator(".service-variant-book").tap();
      await page.getByRole("dialog").waitFor();
    } finally {
      await page.context().close();
    }
  });

  await t.test("HD portfolio keeps native scrolling, accessible bounds and reduced-motion controls", async () => {
    const page = await newPage(390);
    try {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(base + "/?lang=en");
      const guide = page.locator(".pricelist-card img").first();
      await guide.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => {
        const cover = document.querySelector(".pricelist-card img");
        return cover?.naturalWidth > 0 && cover.currentSrc.endsWith("-360.jpg");
      });
      const rail = page.getByRole("list", { name: "Rien’s makeup portfolio" });
      await rail.scrollIntoViewIfNeeded();
      assert.equal(await rail.locator("li").count(), 8);
      await page.waitForFunction(() => [...document.querySelectorAll("#portrait-rail img")].every((image) => image.complete && image.naturalWidth > 0));
      assert.equal(await rail.evaluate((list) => getComputedStyle(list).scrollSnapType), "x mandatory");
      assert.equal(await page.locator(".arc-gallery-canvas").count(), 0);
      assert.ok(await rail.evaluate(() => !performance.getEntriesByType("resource").some(({ name }) => /arc-gallery-/.test(name))));
      const previous = page.getByRole("button", { name: "Previous portrait" });
      const next = page.getByRole("button", { name: "Next portrait" });
      for (const control of [previous, next]) {
        const { width, height } = await control.boundingBox();
        assert.ok(width >= 44 && height >= 44);
      }
      assert.ok(await previous.isDisabled());
      assert.ok(await next.isEnabled());
      await next.click();
      await page.waitForFunction(() => document.getElementById("portrait-rail").scrollLeft > 0);
      await previous.waitFor({ state: "visible" });
      await page.waitForFunction(() => !document.querySelector('[aria-label="Previous portrait"]').disabled);
      const second = rail.locator(".portrait-open").nth(1);
      await second.scrollIntoViewIfNeeded();
      const railPosition = () => rail.evaluate((list) => [list.scrollLeft, window.scrollY]);
      const initial = await railPosition();
      await second.tap();
      const viewer = page.getByRole("dialog", { name: "Full screen" });
      await viewer.getByText("Soft definition").waitFor();
      await viewer.getByRole("button", { name: "Close dialog" }).tap();
      await rail.locator(".portrait-open:focus").waitFor();
      assert.deepEqual(await railPosition(), initial);
      assert.ok(await second.evaluate((el) => el === document.activeElement));
      assert.equal(await rail.locator("img").first().evaluate((image) => getComputedStyle(image).transitionDuration), "0s");
      await rail.evaluate((list) => list.scrollTo({ left: list.scrollWidth, behavior: "instant" }));
      await page.waitForFunction(() => document.querySelector('[aria-label="Next portrait"]').disabled);
      await previous.focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => !document.querySelector('[aria-label="Next portrait"]').disabled);
      const position = await rail.evaluate((list) => list.scrollLeft);
      await rail.press("ArrowLeft");
      assert.ok(await rail.evaluate((list) => list.scrollLeft) < position);
      await rail.press("Home");
      await page.waitForFunction(() => document.querySelector('[aria-label="Previous portrait"]').disabled);
      await rail.press("End");
      await page.waitForFunction(() => document.querySelector('[aria-label="Next portrait"]').disabled);
      for (const width of [320, 680, 768, 1025, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }
      await page.goto(base + "/?lang=id");
      await page.getByRole("list", { name: "Portofolio riasan Rien" }).waitFor();
      assert.equal(await page.locator("#portfolio-hint").innerText(), "Pilih foto untuk melihat detail riasan.");
      assert.match(await page.locator("#pricelists").innerText(), /Untuk The Graduate dan The Companion/);
      assert.match(await page.locator("#how-it-works").innerText(), /Sebelum membayar, tunggu Rien[^]*DP 50%[^]*H-7[^]*bayar penuh/);
      assert.ok(await page.getByRole("button", { name: "Potret berikutnya" }).isVisible());
      assert.match(await page.locator(".hero-image").getAttribute("alt"), /Riasan/);
      assert.equal(await page.locator(".recent-bookings > p").innerText(),
        "Simpan tautan pribadi untuk mengecek jadwal atau mengajukan perubahan.");
      assert.equal(await page.locator(".contact-band p").innerText(),
        "Tanyakan langsung ke Rien soal paket, pemesanan grup, atau area di luar Jakarta Selatan & Pusat.");
    } finally {
      await page.context().close();
    }
  });

  await t.test("homepage sections share edges, keep heading hierarchy and expose keyboard focus", async () => {
    for (const width of [390, 768, 1440]) {
      const page = await newPage(width);
      try {
        await page.goto(base + "/?lang=en&pricing=classic");
        await page.locator(".service-card").first().waitFor();
        const layout = await page.evaluate(() => {
          const edge = (node) => node.getBoundingClientRect().left + parseFloat(getComputedStyle(node).paddingLeft);
          const containers = [".client-header", ".gallery-opening > .container", "#services", "#pricelists", "#the-looks .container", "#how-it-works .container", ".recent-bookings", ".contact-band", ".client-footer"];
          const size = (node) => parseFloat(getComputedStyle(node).fontSize);
          const h2 = [...document.querySelectorAll("#main-content h2")].map(size);
          return {
            edges: containers.map((selector) => edge(document.querySelector(selector))),
            skip: document.querySelector(".skip-link").getBoundingClientRect().left,
            h1: size(document.querySelector("#gallery-heading")),
            largestH2: Math.max(...h2),
            smallestH2: Math.min(...[...document.querySelectorAll("#services h2, #how-it-works h2")].map(size)),
            largestH3: Math.max(...[...document.querySelectorAll("#main-content h3")].map(size)),
            rows: [...document.querySelectorAll(".service-card")].map((node) => [edge(node), node.querySelector("h3").getBoundingClientRect().left]),
            steps: [...document.querySelectorAll(".step h3")].map((node) => node.getBoundingClientRect().left),
          };
        });
        assert.ok(Math.max(...layout.edges) - Math.min(...layout.edges) <= 1, `${width}px section edges`);
        assert.ok(Math.abs(layout.skip - layout.edges[0]) <= 1, `${width}px skip-link edge`);
        assert.ok(layout.largestH2 < layout.h1, `${width}px h1 hierarchy`);
        assert.ok(layout.largestH3 < layout.smallestH2, `${width}px h2 hierarchy`);
        assert.ok(layout.rows.every(([a, b]) => Math.abs(a - b) <= 1), `${width}px service title edges`);
        assert.ok(Math.max(...layout.steps) - Math.min(...layout.steps) <= 1, `${width}px booking steps`);
        await page.keyboard.press("Tab");
        await page.getByRole("link", { name: "Skip to main content" }).press("Enter");
        assert.equal(await page.locator("#main-content").evaluate((node) => document.activeElement === node && getComputedStyle(node).outlineStyle !== "none" && parseFloat(getComputedStyle(node).outlineWidth) >= 2), true);
      } finally { await page.context().close(); }
    }
  });

  await t.test("a package's price row opens availability for that exact package", async () => {
    const page = await newPage(390);
    try {
      await page.goto(base + "/?lang=en&pricing=classic");
      const bride = publicData.services.filter((item) => item.category === "The Bride");
      const opener = page.locator(".service-card").first().locator(".service-variant-book").nth(1);
      const availability = page.waitForRequest((request) => {
        const url = new URL(request.url());
        return url.pathname === "/api/availability" && url.searchParams.get("service") === String(bride[1].id);
      });
      await opener.press("Enter");
      const dialog = page.getByRole("dialog", { name: "Choose a date and time." });
      await dialog.waitFor();
      assert.equal(await dialog.getByLabel("Choose your package").inputValue(), String(bride[1].id));
      await availability;
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.ok(await opener.evaluate((node) => node === document.activeElement));
    } finally {
      await page.context().close();
    }
  });

  await t.test("catalog always shows the localized deposit policy and only adds custom notes", async () => {
    const page = await newPage(390);
    try {
      const customNote = "Contact Rien about parking at the studio.";
      let bookingNote;
      await page.route(base + "/api/public", (route) => route.fulfill({ json: {
        ...publicData,
        settings: { ...publicData.settings, bookingNote },
      } }));
      const enPolicy = "Rien confirms the slot once she receives the 50% deposit. Appointments seven days away or sooner require full payment. Pay the balance no later than seven days before the appointment. Transport is not included. See Rien’s pricelist for cancellation and preparation terms.";
      for (bookingNote of [customNote, bookingPolicy, legacyBookingNote, ""]) {
        for (const [locale, policy] of [["en", enPolicy], ["id", bookingPolicy]]) {
          await page.goto(`${base}/?lang=${locale}`);
          const note = page.locator("#services .booking-note");
          const expected = bookingNote === customNote ? `${policy}\n${customNote}` : policy;
          assert.equal(await note.innerText(), expected);
        }
      }
    } finally {
      await page.context().close();
    }
  });

  await t.test("320 px header fits and keeps navigation and language reachable", async () => {
    const page = await newPage(320);
    try {
      await page.goto(base + "/?lang=en");
      await page.locator(".hero-image").waitFor();
      assert.equal(await page.locator(".hero-image").getAttribute("fetchpriority"), "high");
      const nav = page.getByRole("navigation", { name: "Page sections" });
      await nav.waitFor();
      const box = await nav.boundingBox();
      assert.ok(box.x + box.width <= 320);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
      for (const control of await page.locator(
        ".client-header > a:first-child, .vt-cta, .vt-options label, .contact-band > .button, .tubelight-nav a",
      ).all()) {
        const { width, height } = await control.boundingBox();
        assert.ok(width >= 44 && height >= 44, `Catalog target: ${width} × ${height}`);
      }
      assert.ok(await page.getByRole("combobox", { name: "Bahasa / Language" }).isVisible());
      await saveShot(page, "booking-320-tubelight");
      await nav.getByRole("link", { name: "Top" }).focus();
      await page.keyboard.press("Tab");
      assert.equal(await page.locator(":focus").getAttribute("href"), "#services");
      await page.keyboard.press("Enter");
      assert.equal(await page.locator(":focus").evaluate((node) => node.closest("section").id), "services");
      await page.waitForFunction(() => document.querySelector('.tubelight-nav a[aria-current]')?.hash === "#services");
      await page.locator("#the-looks").evaluate((node) => node.scrollIntoView({ block: "start", behavior: "instant" }));
      await page.waitForFunction(() => document.querySelector('.tubelight-nav a[aria-current]')?.hash === "#the-looks");
      await page.locator(".vt-cta").first().click();
      const dates = page.locator(".date-button");
      await dates.first().waitFor();
      assert.equal(await dates.count(), 7);
      for (const button of await dates.all()) {
        const { width, height } = await button.boundingBox();
        assert.ok(width >= 44 && height >= 44, `Date target: ${width} × ${height}`);
      }
      assert.ok(await page.getByRole("dialog").evaluate(
        (dialog) => dialog.scrollWidth === dialog.clientWidth,
      ));
    } finally {
      await page.context().close();
    }
  });

  await t.test("the catalog header reflows at tablet widths and has a keyboard bypass", async () => {
    const page = await newPage(681);
    try {
      for (const locale of ["en", "id"]) {
        await page.goto(`${base}/?lang=${locale}`);
        await page.locator("#services h2").waitFor();
        const menu = page.getByRole("button", { name: locale === "en" ? "Toggle navigation" : "Buka menu" });
        const nav = page.locator("#booking-navigation");
        for (const width of [681, 760, 761, 768, 961, 1025, 1100, 1101, 1280]) {
          await page.setViewportSize({ width, height: 844 });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          if (width < 768) await page.locator(".tubelight-nav").waitFor();
          assert.equal(await menu.isVisible(), width >= 768 && width <= 1100);
          assert.equal(await nav.isVisible(), width > 1100);
          if (width > 1100) {
            assert.ok(await page.locator(".client-header nav > a, .client-header nav > button, .client-header .logo-name").evaluateAll((labels) =>
              labels.every((label) => [...label.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim()).every((node) => {
                const range = document.createRange();
                range.selectNode(node);
                return range.getClientRects().length === 1;
              })),
            ));
          }
        }
        await page.setViewportSize({ width: 1025, height: 844 });
        await menu.press("Enter");
        assert.equal(await menu.getAttribute("aria-expanded"), "true");
        await page.keyboard.press("Tab");
        assert.equal(await page.locator(":focus").getAttribute("href"), "#services");
        await page.keyboard.press("Escape");
        assert.equal(await menu.getAttribute("aria-expanded"), "false");
        assert.equal(await nav.isVisible(), false);
        assert.ok(await menu.evaluate((node) => node === document.activeElement));
        await page.reload();
        await page.locator("#services h2").waitFor();
        await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
        for (const width of [390, 761, 1025]) {
          await page.setViewportSize({ width, height: 844 });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        }
        await page.keyboard.press("Tab");
        assert.ok(await page.locator(".skip-link").evaluate((node) => node === document.activeElement));
        await page.keyboard.press("Enter");
        assert.ok(await page.getByRole("main").evaluate((node) => node === document.activeElement));
      }
    } finally {
      await page.context().close();
    }
  });

  for (const reducedMotion of ["no-preference", "reduce"]) {
    await t.test(`motion can be interrupted and keyboard actions stay immediate (${reducedMotion})`, async () => {
      const page = await newPage(768, { reducedMotion });
      try {
        await page.goto(base + "/?lang=en");
        const menu = page.getByRole("button", { name: "Toggle navigation" });
        const nav = page.locator("#booking-navigation");
        await menu.click();
        await menu.click();
        await menu.click();
        assert.equal(await menu.getAttribute("aria-expanded"), "true");
        await nav.getByRole("link", { name: "Packages & prices" }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 768);
        if (reducedMotion === "reduce") {
          assert.equal(await nav.evaluate((node) => node.getAnimations().length), 0);
        } else {
          assert.equal(await nav.evaluate((node) => getComputedStyle(node).transitionProperty), "clip-path");
          assert.equal(await nav.evaluate((node) => getComputedStyle(node).opacity), "1", "the menu never fades its labels over page content");
        }
        await nav.evaluate((node) => Promise.all(node.getAnimations().map(({ finished }) => finished)));
        await saveShot(page, `motion-768-menu-${reducedMotion}`);
        const closedDisplay = await nav.evaluate((node) => new Promise((resolve) => {
          const observer = new MutationObserver(() => {
            observer.disconnect();
            resolve(getComputedStyle(node).display);
          });
          observer.observe(node, { attributeFilter: ["class"] });
          document.querySelector(".mobile-menu").click();
        }));
        assert.equal(closedDisplay, "none");
        await menu.click();

        await menu.focus();
        await page.keyboard.press("Enter");
        assert.equal(await nav.isVisible(), false);
        const book = page.locator(".vt-cta").first();
        await book.click();
        const dialog = page.getByRole("dialog");
        await dialog.waitFor();
        await page.keyboard.press("Escape");
        assert.equal(await dialog.count(), 0);

        await book.focus();
        await page.keyboard.press("Enter");
        await dialog.waitFor();
        assert.equal(await dialog.evaluate((node) => node.getAnimations().length), 0);
        assert.equal(await dialog.locator("h2").evaluate((node) => node === document.activeElement), true);
        await page.keyboard.press("Escape");
        assert.equal(await dialog.count(), 0);
      } finally {
        await page.context().close();
      }
    });
  }

  await t.test("pricelist links fit their cards at 200 percent text size on mobile", async () => {
    const page = await newPage(390);
    try {
      await page.goto(base + "/?lang=en");
      const links = page.locator(".pricelist-card a");
      await links.first().waitFor();
      const boxes = await links.evaluateAll((anchors) => {
        document.documentElement.style.fontSize = "200%";
        return anchors.map((link) => {
          const card = link.closest(".pricelist-card").getBoundingClientRect();
          const text = document.createRange();
          text.selectNodeContents(link);
          const lines = [...text.getClientRects()];
          return {
            label: link.textContent.trim(),
            fits: lines.every((line) => line.left >= card.left && line.right <= card.right),
            lines: lines.length,
          };
        });
      });
      assert.equal(boxes.length, 8);
      assert.ok(boxes.some(({ lines }) => lines > 1));
      for (const { label, fits } of boxes) assert.ok(fits, `${label} is clipped`);
    } finally {
      await page.context().close();
    }
  });

  await t.test("known service groups retain their photos and the gallery shows a real starting price above the fold", async () => {
    const coverByGroup = new Map([
      ["The Bride", "/pricelists/bride-cover.jpg"],
      [engagementCategory, "/pricelists/bride-cover.jpg"],
      ["The Graduate", "/pricelists/graduation-cover.jpg"],
      ["The Companion", "/pricelists/graduation-cover.jpg"],
      ["The Guest", "/pricelists/guest-cover.jpg"],
      ["The Moments", "/pricelists/moment-cover.jpg"],
    ]);
    for (const width of [390, 1440]) {
      const page = await newPage(width);
      try {
        await page.goto(base + "/?lang=en&pricing=classic");
        const cards = page.locator(".service-card");
        await cards.first().waitFor();
        assert.equal(await cards.count(), coverByGroup.size);
        assert.equal(await page.locator(".gallery-look").count(), 4);
        const price = await page.locator(".hero-package p").boundingBox();
        assert.ok(price && price.y + price.height <= page.viewportSize().height);
        for (const card of await cards.all()) {
          const cover = card.locator(".service-art img");
          const heading = await card.locator("h3").innerText();
          assert.equal(await cover.count(), 1, heading);
          assert.equal(await cover.getAttribute("src"), coverByGroup.get(heading));
          await cover.scrollIntoViewIfNeeded();
          assert.ok(await cover.evaluate(async (img) => {
            await img.decode();
            const { width, height } = img.getBoundingClientRect();
            return img.naturalWidth > 0 && width > 0 && height > 0;
          }), heading);
        }
      } finally {
        await page.context().close();
      }
    }
  });

  await t.test("pricelist covers stay still and common controls release faster than they press", async () => {
    const page = await newPage(1440, { reducedMotion: "no-preference" });
    try {
      await page.goto(base + "/?lang=en");
      await page.locator(".vt-grid").waitFor();
      const card = page.locator(".pricelist-card").first();
      await card.locator("img").hover();
      await page.waitForFunction(() => document.querySelector(".pricelist-card").getAnimations().every((animation) => animation.playState !== "running"));
      assert.deepEqual(await card.evaluate((node) => {
        const { transform, transitionDuration } = getComputedStyle(node);
        return [node.matches(":hover"), transform, transitionDuration];
      }), [true, "none", "0s"]);

      const button = page.locator(".gallery-book").first();
      await button.hover();
      await page.mouse.down();
      const duration = () => button.evaluate((node) => getComputedStyle(node).transitionDuration);
      assert.equal(await duration(), "0.14s");
      await page.mouse.move(0, 0);
      await page.mouse.up();
      assert.equal(await duration(), "0.1s");
      await page.emulateMedia({ reducedMotion: "reduce" });
      assert.equal(await duration(), "0s");
    } finally {
      await page.context().close();
    }
  });

  await t.test("booking receipt feedback follows the submission, not later input", async () => {
    for (const [input, pendingKey, reducedMotion = "no-preference"] of [
      ["pointer"], ["keyboard"], ["synthetic click"],
      ["pointer", "Shift"], ["pointer", "Tab"],
      ["pointer", undefined, "reduce"],
    ]) {
      const page = await newPage(390, { reducedMotion });
      let release;
      const pending = new Promise((resolve) => { release = resolve; });
      try {
        await page.route(base + "/api/bookings", async (route) => {
          await pending;
          await route.fulfill({ json: { id: "TEST-RECEIPT", token: "test-receipt" } });
        });
        await page.goto(base + "/?lang=en");
        await page.locator(".vt-cta").first().click();
        const dialog = page.getByRole("dialog");
        await dialog.locator('input[type="date"]').fill(day);
        await dialog.locator(".time-button").first().click();
        await dialog.getByRole("button", { name: "Continue to your details" }).click();
        const duration = reducedMotion === "reduce" ? "0s" : "0.16s";
        assert.equal(await dialog.locator("#booking-request").evaluate((node) => getComputedStyle(node).transitionDuration), duration);
        await dialog.getByLabel("Your name").fill("TEST Receipt");
        await dialog.getByLabel("WhatsApp / phone").fill("+620000000000");
        await dialog.getByLabel("Makeup location / address").fill("Test address");
        await dialog.getByRole("checkbox").check();
        const submit = dialog.getByRole("button", { name: "Send booking request" });
        const submitted = page.waitForRequest(base + "/api/bookings");
        if (pendingKey) await submit.tap();
        else if (input === "pointer") await submit.click();
        else if (input === "keyboard") await submit.press("Enter");
        else await submit.evaluate((node) => node.click());
        await submitted;
        if (pendingKey) {
          await page.keyboard.press(pendingKey);
          assert.equal(await page.locator("html").getAttribute("data-input"), "keyboard", pendingKey);
        } else {
          await dialog.getByRole("heading").click();
          assert.equal(await page.locator("html").getAttribute("data-input"), "pointer", input);
        }
        release();
        const receipt = dialog.locator(".booking-success");
        await receipt.waitFor();
        assert.deepEqual(await receipt.evaluate((node) => {
          const { transitionDuration, transform } = getComputedStyle(node);
          return [transitionDuration, transform];
        }), [input === "pointer" ? duration : "0s", "none"], pendingKey || input);
      } finally {
        release();
        await page.context().close();
      }
    }
  });

  await t.test("only deliberate pointer anchor navigation smooth-scrolls", async () => {
    const page = await newPage(1440, { reducedMotion: "no-preference" });
    try {
      await page.goto(base + "/?lang=en");
      const link = page.locator(".client-header .header-book");
      await link.waitFor();
      assert.equal(await page.locator("html").evaluate((node) => getComputedStyle(node).scrollBehavior), "auto");
      await page.evaluate(() => {
        const section = document.getElementById("services");
        const scroll = section.scrollIntoView;
        section.scrollIntoView = function (options) {
          this.dataset.scrollBehavior = options.behavior;
          scroll.call(this, options);
        };
      });
      const services = page.locator("#services");
      await link.press("Enter");
      assert.equal(await services.getAttribute("data-scroll-behavior"), "instant");
      await link.click();
      assert.equal(await services.getAttribute("data-scroll-behavior"), "smooth");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await link.click();
      assert.equal(await services.getAttribute("data-scroll-behavior"), "instant");
    } finally {
      await page.context().close();
    }
  });

  await t.test("the booking dialog enters without fading the lazy placeholder's backdrop a second time", async () => {
    const page = await newPage(1440, { reducedMotion: "no-preference" });
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    try {
      await page.route(/\/assets\/booking-[^/]+\.js$/, async (route) => {
        await pending;
        await route.continue();
      });
      await page.goto(base + "/?lang=en");
      await page.locator(".vt-cta").first().click();
      const loading = page.getByRole("dialog", { name: "Checking availability…" });
      await loading.waitFor();
      assert.deepEqual(await loading.evaluate((node) => [
        getComputedStyle(node).transitionDuration,
        getComputedStyle(node, "::backdrop").transitionDuration,
      ]), ["0s", "0s"]);
      release();
      const dialog = page.getByRole("dialog", { name: "Choose a date and time." });
      await dialog.locator(".date-grid").waitFor();
      assert.deepEqual(await dialog.evaluate((node) => {
        const panel = getComputedStyle(node);
        const backdrop = getComputedStyle(node, "::backdrop");
        return [
          [panel.transitionProperty, panel.transitionDuration, panel.transitionDelay],
          [backdrop.opacity, backdrop.transitionDuration],
        ];
      }), [["opacity, transform", "0.2s, 0.2s", "0s, 0s"], ["1", "0s"]]);
      await dialog.evaluate((node) => Promise.all(node.getAnimations().map(({ finished }) => finished)));
      await saveShot(page, "motion-1440-booking");
    } finally {
      release();
      await page.context().close();
    }
  });

  await t.test("all four pricelists have readable rates, terms and original PDF downloads", async () => {
    const page = await newPage(390);
    try {
      for (const [slug, title, rate] of [
        ["bride", "the Bride", "Rp 2.200.000"],
        ["graduation", "The Graduation", "Rp 1.500.000"],
        ["guest", "The Guest", "Rp 1.300.000"],
        ["moment", "The Moments", "Rp 1.500.000"],
      ]) {
        await page.goto(base + "/?lang=en#pricelists");
        const card = page.locator(".pricelist-card").filter({ has: page.locator(`a[href="/pricelists/${slug}.pdf"]`) });
        assert.notEqual(await card.getByRole("link", { name: /^Download PDF/ }).getAttribute("download"), null);
        await card.getByRole("link", { name: /^Read pricelist/ }).click();
        const guide = page.getByRole("main");
        await guide.getByRole("heading", { name: title, exact: true, level: 1 }).waitFor();
        await guide.locator(".guide-rates").getByText(rate, { exact: true }).first().waitFor();
        assert.ok((await guide.locator(".guide-rates").allTextContents()).some((text) => text.includes(rate)));
        assert.ok(await guide.getByRole("heading", { name: "Terms & Condition" }).isVisible());
        assert.equal(await guide.locator("#guide-terms p[lang=en]").filter({ hasText: /Deposits are non-refundable.*Rescheduling depends on availability/ }).count(), 1);
        assert.ok(await guide.getByRole("heading", { name: "the Before & the Day" }).isVisible());
        assert.ok(await guide.getByRole("heading", { name: "Product Used" }).isVisible());
        const prep = guide.locator("#guide-appointment");
        assert.equal(await prep.locator("li").count(), 13);
        assert.equal(await prep.locator("ul[lang=id]").count(), 0);
        assert.ok(await prep.getByText("We recommend using a hydrating sheet mask before your appointment.", { exact: true }).isVisible());
        assert.ok(await prep.getByText("Make sure your hijab and inner cap are ironed.", { exact: true }).isVisible());
        assert.ok(await prep.getByText("Retouch is available for the time included in your package.", { exact: true }).isVisible());
        if (slug === "bride") {
          assert.equal(await guide.locator("section[aria-labelledby=guide-bride]").getByText("Overtime or standby costs Rp 150.000 per hour.").count(), 2);
          assert.equal(await guide.getByText("From Rp 350.000", { exact: true }).count(), 2);
          assert.ok(await guide.getByRole("heading", { name: "Engagement / Mom of Bride / Sister of Bride" }).isVisible());
        }
        assert.ok(await guide.getByText("Overtime or standby costs Rp 100.000 per hour.", { exact: true }).isVisible());
        assert.equal(await guide.locator("#guide-terms p[lang=en]").filter({ hasText: /^Overtime, standby/ }).innerText(),
          "Overtime, standby, special requests, or services outside the listed package are quoted separately by Rien.");
        assert.equal(await guide.locator("#guide-terms p[lang=id]").filter({ hasText: /^Overtime, standby/ }).innerText(),
          "Overtime, standby, special request, atau layanan di luar");
        const downloadPromise = page.waitForEvent("download");
        await guide.getByRole("link", { name: /^Download PDF/ }).click();
        assert.equal((await downloadPromise).suggestedFilename(), `${slug}.pdf`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      }
      await page.goto(base + "/pricelists/moment?lang=en#guide-appointment");
      await page.waitForFunction(() => document.activeElement?.id === "guide-appointment");
      await page.goto(base + "/pricelists/moment?lang=id");
      await page.locator("#guide-terms p[lang=id]").filter({ hasText: /DP tidak dapat dikembalikan.*Perubahan jadwal mengikuti ketersediaan/ }).waitFor();
      assert.equal(await page.locator("#guide-terms p[lang=id]").filter({ hasText: /^Overtime, standby/ }).innerText(),
        "Overtime, standby, permintaan khusus, atau layanan di luar paket ditentukan terpisah oleh Rien.");
      assert.equal(await page.locator("html").getAttribute("lang"), "id");
      assert.equal(await page.locator("#guide-appointment li").count(), 13);
      assert.ok(await page.getByText("Pastikan hijab dan ciput sudah disetrika.", { exact: true }).isVisible());
      await page.getByRole("link", { name: "Cek jadwal: The Moments" }).click();
      assert.equal(new URL(page.url()).searchParams.get("lang"), "id");
      await page.locator(".vt-card").first().waitFor();
      assert.equal(await page.locator(".vt-card").count(), 1);
      assert.equal(await page.locator(".vt-card h3").innerText(), "The Moments");
    } finally {
      await page.context().close();
    }
  });

  await t.test("service filters follow guide links, Home and browser history", async () => {
    const page = await newPage(390);
    const cards = page.locator(".vt-card h3");
    async function expectCategory(category, hash) {
      await page.waitForFunction(({ category, hash }) =>
        new URLSearchParams(location.search).get("service") === category &&
        new URLSearchParams(location.search).get("lang") === "en" &&
        location.hash === hash &&
        document.querySelector(".vt-category")?.value === (category || "All services") && document.querySelector(".vt-card h3"),
      { category, hash });
      if (category) assert.deepEqual(await cards.allTextContents(), [category]);
      else assert.ok((await cards.count()) > 1);
    }
    try {
      await page.goto(base + "/pricelists/moment?lang=en");
      await page.getByRole("link", { name: "Check dates: The Moments" }).click();
      await expectCategory("The Moments", "#services");
      await page.getByRole("link", { name: "Home", exact: true }).click();
      await expectCategory(null, "");
      await page.goBack();
      await expectCategory("The Moments", "#services");
      await page.locator(".vt-category").selectOption("All services");
      await expectCategory(null, "#services");
      await page.goBack();
      await expectCategory("The Moments", "#services");
      await page.goForward();
      await expectCategory(null, "#services");
      await page.locator(".vt-category").selectOption("The Guest");
      await expectCategory("The Guest", "#services");
      await page.reload();
      await expectCategory("The Guest", "#services");
    } finally {
      await page.context().close();
    }
  });

  await t.test("a changed public bridal price appears in the HTML guide", async () => {
    const page = await newPage(390);
    try {
      await page.route(base + "/api/public", async (route) => {
        const data = await (await route.fetch()).json();
        const bride = data.services.find((item) =>
          item.category === "The Bride" && item.name.endsWith("Makeup Only"),
        );
        bride.price = 1777000;
        await route.fulfill({ json: data });
      });
      await page.goto(base + "/pricelists/bride?lang=id");
      const rate = page.locator("#guide-bride + .guide-rates > div").filter({
        has: page.getByText("Makeup saja", { exact: true }),
      });
      await rate.getByText("Rp 1.777.000", { exact: true }).waitFor();
    } finally {
      await page.context().close();
    }
  });

  await t.test("the bridal guide shows live inclusions and exclusions for each package", async () => {
    const page = await newPage(390);
    const customCopy = "Hairdo and bridal accessories are included in this package.";
    const customFee = "Overtime or standby costs Rp 200.000 per hour.";
    const stockHairdo = "Hairdo and hijabdo are available separately with a professional stylist.";
    const stockExclusions = "Accessories, bridal attire, melati and soft lenses are not included.";
    const edited = publicData.services.find((item) =>
      item.category === "The Bride" && item.name.endsWith("Makeup Only"),
    );
    try {
      await page.route(base + "/api/public", (route) => route.fulfill({
        json: { ...publicData, services: publicData.services.map((item) => item.id === edited.id
          ? { ...item, name: "The Bride \u2014 Makeup + Hairdo", description: `${customCopy} ${customFee}` }
          : item) },
      }));
      await page.goto(base + "/pricelists/bride?lang=en");
      const packages = page.locator("section[aria-labelledby=guide-bride]");
      const custom = packages.locator(".guide-rates > div").filter({ hasText: "Makeup + Hairdo" });
      await custom.getByText(customCopy).waitFor();
      assert.match(await custom.innerText(), /Rp 200\.000 per hour/);
      assert.doesNotMatch(await page.locator("section[aria-labelledby=guide-add-ons]").innerText(), /Rp 150\.000/);
      assert.doesNotMatch(await custom.innerText(), /available separately|not included/);
      const retouch = packages.locator(".guide-rates > div").filter({ hasText: "With Retouch (max 3 hours)" });
      assert.ok((await retouch.innerText()).includes(stockHairdo));
      assert.ok((await retouch.innerText()).includes(stockExclusions));
      assert.equal(await page.getByText(stockExclusions, { exact: false }).count(), 1);
      assert.equal(await page.getByText("Book them separately", { exact: false }).count(), 0);
    } finally {
      await page.context().close();
    }
  });

  await t.test("the Indonesian bridal guide translates unchanged terms after a Studio edit", async () => {
    const page = await newPage(390);
    const stockHairdo = "Hairdo and hijabdo are available separately with a professional stylist.";
    const customHairdo = "Hairdo and an extra consultation are included.";
    try {
      await page.route(base + "/api/public", async (route) => {
        const data = await (await route.fetch()).json();
        const bride = data.services.find((item) =>
          item.category === "The Bride" && item.name.endsWith("Makeup Only"),
        );
        bride.description = bride.description.replace(stockHairdo, customHairdo);
        await route.fulfill({ json: data });
      });
      await page.goto(base + "/pricelists/bride?lang=id");
      const edited = page.locator("#guide-bride + .guide-rates > div").filter({
        has: page.getByText("Makeup saja", { exact: true }),
      });
      await edited.getByText(customHairdo).waitFor();
      const description = await edited.innerText();
      assert.match(description, /Makeup memerlukan waktu sekitar dua jam per orang\./);
      assert.match(description, /Aksesori, busana pengantin, melati, dan lensa kontak tidak termasuk\./);
      assert.match(description, /Biaya overtime atau standby adalah Rp 150\.000 per jam\./);
      assert.doesNotMatch(description, /Makeup takes about|tersedia terpisah/);
    } finally {
      await page.context().close();
    }
  });

  await t.test("the bridal guide preserves full and partial translations for original catalog copy", async () => {
    const page = await newPage(390);
    const original = "Bridal makeup. Accessories, attire, melati and soft lenses are not included. Approx. two hours per person. Transport is quoted separately.";
    const originalId = "Makeup pengantin. Aksesori, busana, melati dan lensa kontak tidak termasuk. Estimasi dua jam per orang. Transport dihitung terpisah oleh Rien.";
    const newDetails = "Hairdo and bridal attire are included.";
    const edited = original.replace("Accessories, attire, melati and soft lenses are not included.", newDetails);
    const editedId = originalId.replace("Aksesori, busana, melati dan lensa kontak tidak termasuk.", newDetails);
    const liveFee = "Biaya standby: Rp. 225.000/jam.";
    try {
      await page.route(base + "/api/public", (route) => route.fulfill({
        json: { ...publicData, services: [
          { ...publicData.services[0], category: "The Bride", name: "Unedited", price: 1600000, description: original },
          { ...publicData.services[0], id: -1, category: "The Bride", name: "Price only", price: 1777000, description: original },
          { ...publicData.services[0], id: -2, category: "The Bride", name: "Studio edit", price: 1850000, description: `${edited} ${liveFee}` },
          { ...publicData.services[0], id: -3, category: "The Bride", name: "No live fee", price: 1950000, description: `${newDetails} Transport costs Rp 80.000 per hour.` },
        ] },
      }));
      for (const [locale, stockText, editedText] of [["en", original, edited], ["id", originalId, editedId]]) {
        await page.goto(base + "/pricelists/bride?lang=" + locale);
        const rows = page.locator("#guide-bride + .guide-rates > div");
        const fallbackFee = locale === "id"
          ? "Biaya overtime atau standby adalah Rp 150.000 per jam."
          : "Overtime or standby costs Rp 150.000 per hour.";
        for (const [name, price, description, fee] of [
          ["Unedited", "Rp 1.600.000", stockText, fallbackFee],
          ["Price only", "Rp 1.777.000", stockText, fallbackFee],
          ["Studio edit", "Rp 1.850.000", `${editedText} ${liveFee}`, liveFee],
          ["No live fee", "Rp 1.950.000", `${newDetails} Transport costs Rp 80.000 per hour.`, fallbackFee],
        ]) {
          const row = rows.filter({ has: page.getByText(name, { exact: true }) });
          await row.getByText(description, { exact: true }).waitFor();
          assert.ok(await row.getByText(price, { exact: true }).isVisible());
          const text = await row.innerText();
          assert.equal(text.split(fee).length - 1, 1);
          if (fee === liveFee) assert.doesNotMatch(text, /Rp 150\.000/);
        }
      }
    } finally {
      await page.context().close();
    }
  });

  await t.test("the alternate date input fits the booking sheet on narrow screens", async () => {
    for (const width of [320, 390]) {
      const page = await newPage(width);
      try {
        await page.goto(base + "/?lang=en");
        await page.locator(".vt-cta").first().click();
        const dialog = page.getByRole("dialog", { name: "Choose a date and time." });
        const date = dialog.getByLabel("Or choose another date");
        const layout = await date.evaluate((input) => {
          const dialog = input.closest("dialog");
          const field = input.parentElement.getBoundingClientRect();
          const control = input.getBoundingClientRect();
          return {
            viewport: document.documentElement.scrollWidth,
            sheetFits: dialog.scrollWidth === dialog.clientWidth,
            controlFits: control.left >= field.left && control.right <= field.right,
            appearance: getComputedStyle(input).appearance,
            type: input.type,
          };
        });
        assert.deepEqual(layout, {
          viewport: width,
          sheetFits: true,
          controlFits: true,
          appearance: "none",
          type: "date",
        }, `${width}px viewport`);
        await date.fill(day);
        assert.equal(await date.inputValue(), day);
      } finally {
        await page.context().close();
      }
    }
  });

  await t.test("show matching slots, expose selection and retry after availability fails", async () => {
    const page = await newPage(390);
    try {
      await page.goto(base + "/?lang=en&pricing=classic");
      const card = page.locator(".service-card").first();
      await card.waitFor();
      assert.equal(await card.locator(".service-variants li").count(), 2);
      assert.match(await card.locator(".service-quotes").innerText(), /Ask Rien for a quote.*Hairdo with stylist/s);
      assert.doesNotMatch(await card.locator(".service-quotes").innerText(), /Rp\b/);
      const bridalExclusions = "Accessories, bridal attire, melati and soft lenses are not included.";
      assert.ok(await card.locator(".service-quotes").getByText(bridalExclusions, { exact: true }).isVisible());
      assert.equal(await card.getByText(bridalExclusions).count(), 1);
      const opener = card.locator(".service-group-book");
      const initialRequests = [];
      const trackRequest = (request) => {
        if (new URL(request.url()).pathname === "/api/availability") initialRequests.push(request.url());
      };
      page.on("request", trackRequest);
      await opener.click();
      const dialog = page.getByRole("dialog", { name: "Choose a date and time." });
      await dialog.getByText("WIB (Jakarta)", { exact: true }).waitFor();
      await page.waitForFunction(() => {
        const labels = [...document.querySelectorAll(".date-button > small:last-child")];
        return labels.length === 7 && labels.every((node) => node.textContent !== "…");
      });
      page.off("request", trackRequest);
      assert.equal(initialRequests.length, 1);
      assert.equal(new URL(initialRequests[0]).searchParams.get("days"), "7");
      assert.ok(await dialog.locator(".date-button small").first().evaluate((node) => parseFloat(getComputedStyle(node).fontSize) >= 12));
      const date = dialog.getByLabel("Or choose another date");
      await date.fill(day);
      const slots = dialog.locator(".time-button");
      await slots.first().waitFor();
      assert.ok((await slots.first().boundingBox()).height >= 44);
      const selectedDay = dialog.locator(".date-button[aria-pressed=true]");
      const status = selectedDay.locator(".day-open");
      await status.waitFor();
      assert.equal(
        await status.evaluate((node) => getComputedStyle(node).color),
        await selectedDay.evaluate((node) => getComputedStyle(node).color),
      );
      await slots.first().click();
      assert.equal(await slots.first().getAttribute("aria-pressed"), "true");
      await saveShot(page, "booking-390-availability");

      const targetDate = addDays(day, 10);
      let fail = true;
      await page.route((url) => url.pathname === "/api/availability" && url.searchParams.get("date") === targetDate, (route) =>
        fail ? route.fulfill({ status: 503, json: { error: "Synthetic availability error" } }) : route.continue(),
      );
      await date.fill(targetDate);
      const alert = dialog.getByRole("alert").filter({ hasText: "Couldn’t check availability" });
      await alert.waitFor();
      assert.match(await alert.innerText(), /Couldn’t check availability/);
      assert.equal(await slots.count(), 0);
      assert.ok(await dialog.getByRole("button", { name: "Continue to your details" }).isDisabled());
      await alert.scrollIntoViewIfNeeded();
      await saveShot(page, "booking-390-availability-error");
      fail = false;
      await dialog.getByRole("button", { name: "Retry availability", exact: true }).click();
      await slots.first().waitFor();
      assert.equal(await alert.count(), 0);
      assert.equal(await slots.first().getAttribute("aria-pressed"), "false");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.ok(await opener.evaluate((node) => node === document.activeElement));
      await opener.click();
      await dialog.getByRole("button", { name: "Close dialog" }).click();
      assert.ok(await opener.evaluate((node) => node === document.activeElement));
    } finally {
      await page.context().close();
    }
  });

  await t.test("keep legacy and updated engagement services together after a partial catalog refresh", async () => {
    const page = await newPage(390);
    try {
      const title = "Engagement / Mom of Bride / Sister of Bride";
      const services = publicData.services.map((item) => item.category === title && item.price === 700000
        ? { ...item, category: "Engagement & Family", name: "Engagement & Family — Makeup only", description: "Custom copy" }
        : item);
      await page.route(base + "/api/public", (route) => route.fulfill({ json: { ...publicData, services } }));
      await page.goto(base + "/?lang=en&pricing=classic");
      const heading = page.getByRole("heading", { name: title, exact: true });
      await heading.waitFor();
      assert.equal(await heading.count(), 1);
      const card = page.locator(".service-card").filter({ has: heading });
      assert.equal(await card.locator(".service-variants li").count(), 4);
      const custom = card.locator(".service-variants li").filter({ hasText: "Custom copy" });
      await custom.locator("summary").click();
      assert.match(await custom.innerText(), /Makeup only[\s\S]*Custom copy/);
      await card.getByRole("button", { name: `Check dates for ${title}` }).click();
      await page.getByLabel("Choose your package").waitFor();
      assert.equal(await page.getByLabel("Choose your package").locator("option").count(), 4);
    } finally {
      await page.context().close();
    }
  });

  await t.test("the card shows the cheapest package's own description under its label", async () => {
    const page = await newPage(390);
    try {
      const guest = publicData.services.filter((item) => item.category === "The Guest");
      const makeup = guest.find((item) => item.name.endsWith("Makeup Only"));
      const styling = guest.find((item) => item.name.endsWith("Makeup + Hairdo / Hijabdo"));
      const menu = { id: 1000, category: "Custom makeup", active: 1, duration: 120 };
      const services = [
        ...publicData.services.map((item) => item.id === styling.id ? { ...item, price: 400000 } : item),
        { ...menu, name: "Custom makeup — Afternoon", price: 450000, description: "Afternoon sessions include a skin consultation." },
        { ...menu, id: 1001, name: "Custom makeup — Evening", price: 550000, description: "Evening sessions start after five." },
      ];
      await page.route(base + "/api/public", (route) => route.fulfill({ json: { ...publicData, services } }));
      await page.goto(base + "/?lang=en&pricing=classic");
      const card = page.locator(".service-card").filter({ has: page.getByRole("heading", { name: "The Guest", exact: true }) });
      const inclusion = "Hairdo or hijabdo is included and provided by a professional stylist.";
      const rows = card.locator(".service-variants li");
      const stylingRow = rows.filter({ hasText: inclusion }).filter({ hasNotText: "Retouch" });
      assert.equal(await stylingRow.count(), 1);
      await stylingRow.locator("summary").click();
      await stylingRow.getByText(inclusion, { exact: false }).waitFor();
      assert.match(await stylingRow.innerText(), /^Makeup \+ Hairdo \/ Hijabdo\s/);
      await rows.first().locator("summary").click();
      assert.doesNotMatch(await rows.first().innerText(), /Hairdo or hijabdo is included/);
      const exclusions = "Accessories, attire, melati and soft lenses are not included.";
      assert.ok(await card.locator(".service-quotes").getByText(exclusions, { exact: true }).isVisible());
      assert.equal(await card.getByText(exclusions).count(), 1);
      const customRow = page.locator(".service-card").filter({ has: page.getByRole("heading", { name: "Custom makeup", exact: true }) })
        .locator(".service-variants li").filter({ hasText: "Afternoon sessions include a skin consultation." });
      await customRow.locator("summary").click();
      assert.match(await customRow.innerText(), /^Afternoon\s/);
      await card.getByRole("button", { name: "Check dates for The Guest" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByText("Package details", { exact: true }).click();
      await dialog.getByText(inclusion, { exact: false }).waitFor();
      assert.ok(await dialog.getByText(inclusion, { exact: false }).isVisible());
      await dialog.getByLabel("Choose your package").selectOption(String(makeup.id));
      assert.equal(await dialog.getByText(inclusion, { exact: false }).count(), 0);
    } finally {
      await page.context().close();
    }
  });

  await t.test("staff-edited bridal descriptions suppress the stock category exclusion", async () => {
    const page = await newPage(390);
    try {
      const customCopy = "Bridal accessories are included.";
      const bride = publicData.services.filter((item) => item.category === "The Bride");
      let edited = bride[0];
      await page.route(base + "/api/public", (route) => route.fulfill({
        json: { ...publicData, services: publicData.services.map((item) => item.id === edited.id
          ? { ...item, description: customCopy }
          : item) },
      }));
      const card = page.locator(".service-card").filter({ has: page.getByRole("heading", { name: "The Bride", exact: true }) });
      const exclusions = "Accessories, bridal attire, melati and soft lenses are not included.";
      await page.goto(base + "/?lang=en&pricing=classic");
      await card.locator("summary").first().click();
      await card.getByText(customCopy, { exact: true }).waitFor();
      assert.equal(await card.locator(".service-variants li").first().getByText(exclusions).count(), 0);
      assert.equal(await card.locator(".service-quotes").getByText(exclusions).count(), 0);
      edited = bride[1];
      await page.reload();
      await card.locator("summary").first().click();
      await card.locator(".service-variant-description").filter({ hasText: exclusions }).waitFor();
      const retouch = card.getByRole("listitem").filter({ hasText: "With Retouch (max 3 hours)" });
      await retouch.locator("summary").click();
      assert.ok(await retouch.getByText(customCopy, { exact: true }).isVisible());
      assert.equal(await retouch.getByText(exclusions).count(), 0);
      assert.equal(await card.locator(".service-quotes").getByText(exclusions).count(), 0);
      await card.getByRole("button", { name: "Check dates for The Bride" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByText("Package details", { exact: true }).click();
      await dialog.getByLabel("Choose your package").selectOption(String(edited.id));
      assert.ok(await dialog.getByText(customCopy, { exact: true }).isVisible());
    } finally {
      await page.context().close();
    }
  });

  await t.test("client can select a date and navigate the week beyond 90 days", async () => {
    const page = await newPage(390);
    try {
      await page.goto(base + "/?lang=en");
      await page.locator(".vt-cta").first().click();
      const dialog = page.getByRole("dialog");
      const date = dialog.getByLabel("Or choose another date");
      assert.equal(await date.getAttribute("max"), null);
      await date.fill(addDays(publicData.today, 91));
      const nextWeek = dialog.getByRole("button", { name: /Later dates/ });
      assert.ok(await nextWeek.isEnabled());
      await nextWeek.click();
      const firstDate = dialog.locator(".date-button").first();
      assert.ok(await firstDate.isEnabled());
      await firstDate.click();
      assert.equal(await date.inputValue(), addDays(publicData.today, 98));
      await dialog.locator(".time-button").first().waitFor();
    } finally {
      await page.context().close();
    }
  });

  for (const [locale, badge, explanation] of [
    ["en", "Change time", "Change the ready-by time or ask Rien"],
    ["id", "Ubah jam", "Ubah jam selesai atau tanyakan jadwal kepada Rien"],
  ]) {
    await t.test(`${locale} impossible group deadlines explain the remedy instead of full dates`, async () => {
      const page = await newPage(390);
      try {
        await page.goto(`${base}/?lang=${locale}`);
        await page.locator(".vt-cta").first().click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("combobox", { name: locale === "id" ? "Untuk berapa orang?" : "How many people?" }).selectOption("2");
        const ready = dialog.locator('input[type="time"]');
        await ready.fill("04:00");
        await dialog.locator('input[type="date"]').fill(day);
        await dialog.getByRole("button", { name: locale === "id" ? /Tanggal berikutnya/ : /Later dates/ }).click();
        await dialog.getByRole("status").filter({ hasText: explanation }).waitFor();
        assert.match(await dialog.getByRole("status").filter({ hasText: explanation }).innerText(), locale === "id" ? /4 jam,/ : /4 hr,/);
        assert.deepEqual(await dialog.locator(".date-button small:last-child").allTextContents(), Array(7).fill(badge));
        assert.match(await dialog.locator(".date-button").first().getAttribute("aria-label"), new RegExp(badge));
        assert.equal(await dialog.locator(".time-button").count(), 0);
        await ready.fill("15:00");
        await page.waitForFunction(() => document.querySelectorAll("dialog .time-button").length === 15);
        assert.equal(await dialog.getByText(explanation, { exact: false }).count(), 0);
        assert.equal(await dialog.locator(".time-button").first().innerText(), "04:00");
        assert.equal(await dialog.locator(".time-button").last().innerText(), "11:00");
        await dialog.locator(".time-button").first().click();
        await ready.fill("04:00");
        await dialog.getByRole("status").filter({ hasText: explanation }).waitFor();
        assert.ok(await dialog.locator('button[type="submit"]').isDisabled());
      } finally {
        await page.context().close();
      }
    });
  }

  for (const locale of ["en", "id"]) {
    for (const width of [320, 390, 844, 1440]) {
      await t.test(`${locale} ${width}px time-step Continue stays reachable without covering options`, async () => {
        const height = width === 844 ? 390 : 844;
        const page = await newPage(width, {
          viewport: { width, height }, isMobile: true, hasTouch: true,
        });
        try {
          await page.goto(`${base}/?lang=${locale}`);
          await page.locator(".vt-cta").first().click();
          const dialog = page.getByRole("dialog");
          const next = dialog.getByRole("button", {
            name: locale === "id" ? "Lanjutkan ke data diri" : "Continue to your details",
          });
          const scroll = dialog.locator(".modal-scroll");
          const close = dialog.getByRole("button", { name: locale === "id" ? "Tutup dialog" : "Close dialog" });
          const date = dialog.locator('input[type="date"]');
          await date.fill(day);
          await dialog.locator(".time-button").first().waitFor();
          const headerBox = await dialog.locator(".modal-head").boundingBox();
          assert.ok(await next.isDisabled());

          const assertBar = async () => {
            const box = await next.boundingBox();
            const sheet = await dialog.boundingBox();
            const body = await scroll.boundingBox();
            assert.ok(box.height >= 44);
            assert.ok(box.y >= body.y + body.height, "bar reserves space below the scroll area");
            assert.ok(box.y + box.height <= sheet.y + sheet.height);
            assert.ok(box.y + box.height <= height);
            assert.equal(await dialog.evaluate((node) => node.scrollWidth > node.clientWidth), false);
          };
          await assertBar();
          await dialog.locator(".time-button").first().press("Space");
          assert.ok(await next.isEnabled());
          assert.equal(await dialog.locator("#booking-request").getAttribute("data-step"), "0");
          await assertBar();

          const last = dialog.locator(".time-button").last();
          await last.focus();
          const option = await last.boundingBox();
          const body = await scroll.boundingBox();
          assert.ok(option.y >= body.y && option.y + option.height <= body.y + body.height,
            "keyboard focus scrolls the last time fully above the bar");
          const closeBox = await close.boundingBox();
          assert.ok(closeBox.y >= 0 && closeBox.y + closeBox.height <= body.y,
            "the close control remains above the scrolled content");
          assert.deepEqual(await dialog.locator(".modal-head").boundingBox(), headerBox,
            "scrolling time options does not move the dialog heading");
          await last.press("Space");
          await assertBar();

          await date.fill(addDays(day, 1));
          assert.ok(await next.isDisabled(), "changing dates clears the selected time");
          await date.fill(day);
          await dialog.locator(".time-button").first().press("Space");
          await next.press("Enter");
          assert.equal(await dialog.locator("#booking-request").getAttribute("data-step"), "1");
          assert.equal(await dialog.locator(".booking-continue").count(), 0);
          const heading = dialog.getByRole("heading", { level: 2 });
          assert.ok(await heading.evaluate((node) => node === document.activeElement));
        } finally {
          await page.context().close();
        }
      });
    }
  }

  await t.test("a very short viewport can scroll to the booking action", async () => {
    const page = await newPage(320, { viewport: { width: 320, height: 240 }, isMobile: true, hasTouch: true });
    try {
      await page.goto(`${base}/?lang=en`);
      await page.locator(".vt-cta").first().click();
      const dialog = page.getByRole("dialog");
      await dialog.locator('input[type="date"]').fill(day);
      await dialog.locator(".time-button").first().press("Space");
      const box = await dialog.boundingBox();
      await page.mouse.move(box.x + box.width - 5, box.y + 30);
      await page.mouse.wheel(0, 2000);
      await page.waitForFunction(() => {
        const dialog = document.querySelector("dialog[open]");
        const button = dialog.querySelector(".booking-continue button").getBoundingClientRect();
        const sheet = dialog.getBoundingClientRect();
        return button.top >= sheet.top && button.bottom <= sheet.bottom;
      }, null, { timeout: 2000 });
      await dialog.getByRole("button", { name: "Continue to your details" }).click();
      assert.equal(await dialog.locator("#booking-request").getAttribute("data-step"), "1");
    } finally {
      await page.context().close();
    }
  });

  for (const [locale, width, terms, consent, details, next] of [
    ["en", 1440, "Booking and preparation terms", "I have read and agree to the booking, payment and cancellation terms above.", "Add your details.", "Continue to your details"],
    ["id", 390, "Ketentuan pemesanan & persiapan", "Saya telah membaca dan menyetujui ketentuan pemesanan, pembayaran dan pembatalan di atas.", "Lengkapi data Anda.", "Lanjutkan ke data diri"],
  ]) {
    await t.test(`${locale} terms and consent follow the selected locale`, async () => {
      const page = await newPage(width);
      try {
        await page.goto(`${base}/?lang=${locale}`);
        const card = page.locator(".vt-card").first();
        await card.waitFor();
        if (locale === "en") await saveShot(page, "booking-desktop");
        if (locale === "id") assert.match(await card.locator(".vt-details").textContent(), /Tanyakan harga kepada Rien/);
        await card.locator(".vt-cta").click();
        const dialog = page.getByRole("dialog");
        const partySize = dialog.getByRole("combobox", {
          name: locale === "id" ? "Untuk berapa orang?" : "How many people?",
        });
        await partySize.waitFor();
        assert.deepEqual(await partySize.locator("option").allTextContents(), locale === "id"
          ? ["1 orang", "2 orang (4 jam)", "3 orang (6 jam)", "4 orang (8 jam)", "5+ orang (tanya grup)"]
          : ["1 person", "2 people (4 hours)", "3 people (6 hours)", "4 people (8 hours)", "5+ people (group inquiry)"]);
        await partySize.selectOption("5+");
        await dialog.locator(".booking-package-details summary").click();
        assert.ok(await dialog.locator(".booking-description").isVisible(), "group inquiry preserves the supplied package copy");
        if (locale === "id") {
          await dialog.getByLabel("Tanggal acara", { exact: true }).fill(day);
          const link = dialog.getByRole("link", { name: "Minta penawaran grup" });
          const draft = new URL(await link.getAttribute("href")).searchParams.get("text");
          assert.ok(draft.includes("grup 5+ orang"));
          assert.ok(draft.includes(`*Tanggal:* ${draftDate(day)}`));
        }
        assert.equal(await dialog.locator("#booking-request").isVisible(), false);
        assert.equal(await dialog.getByRole("button", { name: next }).isVisible(), false);
        await partySize.selectOption("1");
        await dialog.locator('input[type="date"]').fill(day);
        await dialog.locator(".time-button").first().click();
        await dialog.getByRole("button", { name: next }).click();
        assert.equal(await dialog.getByRole("heading", { name: details }).count(), 1);
        assert.equal(await dialog.getByRole("heading").first().evaluate((node) => node === document.activeElement), true);
        assert.deepEqual(await dialog.locator("#booking-request").evaluate((node) => {
          const style = getComputedStyle(node);
          return [style.transitionProperty, style.transitionDuration, style.transform];
        }), ["all", "0s", "none"]);
        assert.equal(await dialog.locator("summary").innerText(), terms);
        assert.ok((await dialog.locator("summary").boundingBox()).height >= 44);
        assert.equal(await dialog.locator(".booking-terms a").isVisible(), false);
        await dialog.locator("summary").click();
        assert.ok((await dialog.locator(".booking-terms a").boundingBox()).height >= 44);
        await dialog.locator("summary").click();
        assert.ok(await dialog.getByLabel(locale === "id" ? "Patokan (opsional)" : "Landmark / patokan (optional)").isVisible());
        assert.ok(await dialog.getByText(locale === "id"
          ? "Layanan ke lokasi terutama mencakup Jakarta Selatan dan Jakarta Pusat. Untuk area lain, tanyakan ke Rien."
          : "Home service mainly covers South and Central Jakarta. Ask Rien about other areas.").isVisible());
        assert.ok(await dialog.getByText(locale === "id"
          ? "Dengan mengirim pengajuan, Anda setuju dihubungi studio mengenai pemesanan ini. Tidak ada pembayaran di halaman ini."
          : "By sending this request, you agree to be contacted by the studio about your booking. No payment is taken here.", { exact: true }).isVisible());
        const checkbox = dialog.getByRole("checkbox", { name: consent });
        assert.ok(await checkbox.isVisible());
        assert.equal(await checkbox.getAttribute("required"), "");
        await checkbox.scrollIntoViewIfNeeded();
        await saveShot(page, `booking-${locale}-terms`);
        await page.keyboard.press("Escape");
        assert.equal(await dialog.count(), 0);
      } finally {
        await page.context().close();
      }
    });
  }

  await t.test("Studio reports a failed auth check and retries without reloading", async () => {
    const page = await newPage(390, { reducedMotion: "no-preference" });
    let release, attempts = 0;
    const pending = new Promise((resolve) => { release = resolve; });
    try {
      await page.route(base + "/api/auth", async (route) => {
        if (++attempts > 1) return route.continue();
        await pending;
        await route.fulfill({ status: 503, json: { error: "Synthetic auth outage" } });
      });
      await page.goto(base + "/studio", { waitUntil: "domcontentloaded" });
      await page.getByRole("status").filter({ hasText: "Opening your studio" }).waitFor();
      assert.equal(await page.locator("main.loading").evaluate((node) => node.getAnimations({ subtree: true }).length), 0);
      release();
      await page.getByRole("alert").getByText("Studio couldn’t load.").waitFor();
      await page.getByRole("button", { name: "Try again", exact: true }).click();
      await page.getByRole("heading", { name: "Make the studio yours.", level: 1 }).waitFor();
      assert.equal(attempts, 2);
      assert.equal(await page.getByRole("alert").textContent(), "");
    } finally {
      release();
      await page.context().close();
    }
  });

  await t.test("Studio warns on no payment but leaves the confirmation decision to Rien", async () => {
    const page = await newPage(1440);
    try {
      const setup = await page.request.post(base + "/api/setup", { data: { setupKey, password } });
      assert.ok(setup.ok());
      await page.goto(base + "/studio");
      await page.getByRole("button", { name: "Invoices", exact: true }).click();
      assert.ok(await page.getByRole("button", { name: "Create invoice" }).isVisible());
      let draft = null;
      for (const [offset, name] of [[0, "TEST Unpaid"], [1, "TEST With deposit"]]) {
        const date = addDays(day, offset);
        const availability = await page.request.get(`${base}/api/availability?service=${service.id}&date=${date}`);
        const { slots } = await availability.json();
        const response = await page.request.post(base + "/api/bookings", { data: {
          service_id: service.id, quoted_price: service.price, name,
          phone: "+620000000000", date, time: slots[0],
        } });
        assert.ok(response.ok());
        const { id } = await response.json();
        if (!offset) draft = id;
        else {
          const invoice = await page.request.post(base + "/api/invoices", { data: {
            booking_id: id, client: name, description: service.name, amount: service.price,
            paid: service.price / 2, date: publicData.today, due: date,
          } });
          assert.ok(invoice.ok());
        }
      }
      await page.goto(base + "/studio?lang=id");
      await page.getByRole("button", { name: /^Bookings/ }).click();
      assert.equal(await page.locator("html").getAttribute("lang"), "en");
      const search = page.getByRole("textbox", { name: "Search bookings" });
      for (let i = 0; i < 28; i++) {
        if (await search.evaluate((node) => node.matches(":focus-visible"))) break;
        await page.keyboard.press("Tab");
      }
      assert.ok(await search.evaluate((node) => node.matches(":focus-visible")));
      assert.equal(await search.evaluate((node) => getComputedStyle(node.parentElement).outlineStyle), "solid");
      await saveShot(page, "studio-desktop-search-focus");
      const button = (name) => page.locator(".booking-row").filter({ hasText: name })
        .getByRole("button", { name: "Confirm", exact: true });
      async function confirm(name, accept) {
        await button(name).click();
        const dialog = page.getByRole("dialog", { name: "Confirm appointment" });
        const message = await dialog.innerText();
        if (accept) {
          assert.ok(await dialog.getByRole("button",{name:"Confirm booking"}).isDisabled());
          await dialog.getByLabel("Payment exception reason").fill("TEST deferred payment");
        }
        await dialog.getByRole("button", { name: accept ? "Confirm booking" : "Close dialog" }).click();
        await dialog.waitFor({ state: "hidden" });
        return message;
      }
      const status = async () => {
        const { bookings } = await (await page.request.get(base + "/api/studio")).json();
        return bookings.find((booking) => booking.id === draft).status;
      };
      assert.match(await confirm("TEST Unpaid", false), /No deposit or payment is recorded/);
      assert.equal(await status(), "pending");
      assert.doesNotMatch(await confirm("TEST With deposit", false), /No deposit or payment is recorded/);
      assert.match(await confirm("TEST Unpaid", true), /receives the 50% deposit/);
      await page.getByText("Appointment confirmed", { exact: true }).waitFor();
      assert.equal(await status(), "confirmed");

      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        const controls = [
          page.locator(".sidebar > a"),
          page.getByRole("button", { name: "Search Studio" }),
          page.getByRole("button", { name: /^Notifications \(/ }),
          page.getByRole("button", { name: "Add booking" }),
          page.getByRole("button", { name: "All", exact: true }),
          ...await page.locator(".booking-action-groups .button").all(),
        ];
        for (const control of controls) {
          const target = await control.boundingBox();
          assert.ok(target.width >= 44 && target.height >= 44, `Studio target at ${width}: ${target.width} × ${target.height}`);
        }
        const brand = await controls[0].boundingBox();
        assert.ok(brand.x + brand.width <= (await controls[1].boundingBox()).x);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }
      await page.getByRole("button", { name: "Add booking" }).click();
      const manual = page.getByRole("dialog");
      await manual.locator('input[type="date"]').fill(day);
      await manual.getByLabel("Ready by").fill("14:00");
      await manual.getByLabel("Start time").fill("12:15");
      await manual.getByRole("button", { name: "Continue to client details" }).click();
      await manual.getByRole("heading", { name: "Add client details", exact: true }).waitFor();
      await manual.getByLabel("Client name").waitFor();
      assert.ok(await manual.getByText("Saving doesn't message the client.", { exact: true }).isVisible());
      assert.equal(await manual.getByRole("checkbox").count(), 0);
      assert.ok(await manual.getByRole("button", { name: "Save pending booking" }).isVisible());
      await manual.getByRole("button", { name: "Close dialog" }).click();
      const unpaid = page.locator(".booking-row").filter({ hasText: "TEST Unpaid" });
      const payment = unpaid.getByRole("group", { name: "Payment" });
      const record = payment.getByRole("button", { name: "View invoice" });
      assert.equal(await record.getAttribute("aria-description"), "Suggested next step");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await record.dispatchEvent("pointerdown");
      assert.equal(await record.evaluate((node) => getComputedStyle(node).transitionDuration), "0.16s");
      await page.emulateMedia({ reducedMotion: "reduce" });
      const withDeposit = page.locator(".booking-row").filter({ hasText: "TEST With deposit" });
      for (const [control, title] of [
        [record, "Invoice details."],
        [withDeposit.getByRole("group", { name: "Payment" }).getByRole("button", { name: "View invoice" }), "Invoice details."],
        [unpaid.getByRole("group", { name: "Schedule" }).getByRole("button", { name: "Edit booking" }), "Edit booking"],
      ]) {
        await control.click();
        const dialog = title === "Invoice details." ? page.getByRole("main") : page.getByRole("dialog", { name: title });
        await dialog.waitFor();
        if (title === "Invoice details.") {
          const summary = dialog.getByRole("region", { name: "Invoice summary" });
          await summary.getByText("Balance due", { exact: false }).waitFor();
          assert.ok(await summary.getByRole("button", { name: "Record payment" }).isVisible());
          await dialog.getByRole("button", { name: "Preview client invoice" }).click();
          await page.setViewportSize({ width: 320, height: 844 });
          const amounts = dialog.locator(".invoice-item strong, .invoice-calculation p > :last-child, .payment-history strong");
          assert.ok(await amounts.count() >= (control === record ? 4 : 5));
          for (const amount of await amounts.all()) {
            assert.ok(await amount.evaluate((node) => {
              const range = document.createRange();
              range.selectNodeContents(node);
              return range.getClientRects().length === 1;
            }), `Invoice amount should stay on one line: ${await amount.innerText()}`);
          }
          assert.ok(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth));
          const invoiceNumber = dialog.locator(".invoice-kind strong");
          assert.equal(await invoiceNumber.evaluate((node) => getComputedStyle(node).whiteSpace), "nowrap");
          assert.equal(await dialog.locator(".invoice-paper-top").evaluate((node) => getComputedStyle(node).flexDirection), "column");
          await page.setViewportSize({ width: 390, height: 844 });
          await dialog.getByRole("button", { name: "Back to invoice details" }).click();
          await dialog.getByRole("button", { name: "Back to Bookings" }).click();
        } else {
          await dialog.getByRole("button", { name: "Close dialog" }).click();
          await dialog.waitFor({ state: "hidden" });
        }
        await control.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.ok(await control.evaluate((node) => node === document.activeElement));
      }
      await tapSection(page, "Invoices");
      const invoice = page.locator(".invoice-mobile > li").filter({ hasText: "TEST With deposit" });
      assert.match(await invoice.innerText(), /Part paid.*Balance due.*Rp/s);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await saveShot(page, "studio-390-invoices");

      await tapSection(page, "Bookings");
      await record.click();
      await page.getByRole("region", { name: "Invoice summary" }).getByText("Unpaid", { exact: true }).waitFor();
      const { invoices } = await (await page.request.get(base + "/api/studio")).json();
      const linked = invoices.find((entry) => entry.booking_id === draft);
      assert.equal(linked.paid, 0);
      assert.equal(linked.amount, service.price);

      await page.getByRole("button", { name: "Back to Bookings" }).click();
      await tapSection(page, "Bookings");
      await page.route(base + "/api/studio", async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        const invoice = data.invoices.find((entry) => entry.client === "TEST With deposit");
        Object.assign(invoice, { amount: 12500000, paid: 2250000 });
        await route.fulfill({ response, json: data });
      });
      await page.reload();
      await withDeposit.getByText(/12\.500\.000/).waitFor();
      for (const width of [320, 359, 360, 375, 390]) {
        await page.setViewportSize({ width, height: 844 });
        assert.ok(await withDeposit.locator(".booking-payment").evaluate((node) => {
          const bounds = node.closest(".booking-actions").getBoundingClientRect();
          const amounts = [...node.querySelectorAll("strong")].map((amount) => {
            const range = document.createRange();
            range.selectNodeContents(amount);
            return range.getBoundingClientRect();
          });
          return amounts.every((amount, i) => amount.left >= bounds.left && amount.right <= bounds.right &&
            (!i || amount.top > amounts[i - 1].top || amount.left > amounts[i - 1].right));
        }), `Money values fit without overlap at ${width}px`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }
    } finally {
      await page.context().close();
    }
  });

  await t.test("Studio save feedback respects the initiating input and reduced motion", async () => {
    for (const [input, reducedMotion, duration, pendingKey, width = 1440] of [
      ["pointer", "no-preference", "0.16s"],
      ["pointer", "no-preference", "0.16s", "Shift", 390],
      ["pointer", "no-preference", "0.16s", "Tab"],
      ["keyboard", "no-preference", "0s"],
      ["pointer", "reduce", "0s"],
    ]) {
      const page = await newPage(width, { reducedMotion });
      let release;
      const pending = new Promise((resolve) => { release = resolve; });
      try {
        assert.ok((await page.request.post(base + "/api/login", { data: { password } })).ok());
        await page.goto(base + "/studio");
        if (width === 390) {
          await tapSection(page, "Services");
        } else {
          await page.getByRole("button", { name: "Services", exact: true }).click();
        }
        await page.getByRole("button", { name: "Edit service" }).first().click();
        const save = page.getByRole("dialog").getByRole("button", { name: "Save service" });
        if (input === "keyboard") {
          await page.route(/\/api\/services\/[^/]+$/, async (route) => {
            await pending;
            await route.continue();
          });
          const request = page.waitForRequest((req) => req.method() === "PUT" && req.url().includes("/api/services/"));
          await save.focus();
          await page.keyboard.press("Enter");
          await request;
          await page.locator(".workspace").dispatchEvent("pointerdown");
          release();
        } else {
          if (pendingKey) {
            await page.route(/\/api\/services\/[^/]+$/, async (route) => {
              const response = await route.fetch();
              await pending;
              await route.fulfill({ response });
            });
          }
          const submitted = pendingKey
            ? page.waitForRequest((req) => req.method() === "PUT" && req.url().includes("/api/services/"))
            : undefined;
          await save.click();
          if (submitted) {
            await submitted;
            await page.keyboard.press(pendingKey);
            assert.equal(await page.locator("html").getAttribute("data-input"), "keyboard");
            release();
          }
        }
        const toast = page.getByRole("status").filter({ hasText: "Service saved" });
        await toast.waitFor();
        assert.equal(await toast.getAttribute("data-animate"), input === "pointer" ? "" : null);
        assert.equal(await toast.evaluate((node) => getComputedStyle(node).transitionDuration), duration, pendingKey || input);
      } finally {
        release();
        await page.context().close();
      }
    }
  });

  await t.test("Studio groups mobile booking actions and updates booking statuses", async () => {
    const page = await newPage(390);
    try {
      const login = await page.request.post(base + "/api/login", { data: { password } });
      assert.ok(login.ok());
      const date = addDays(day, 21);
      const availability = await page.request.get(`${base}/api/availability?service=${service.id}&date=${date}`);
      const { slots } = await availability.json();
      const completedName = "TEST Status flow: Complete";
      const cancelledName = "TEST Status flow: Cancel";
      const email = "a#b?c@example.com";
      let completeId;
      for (const name of [completedName, cancelledName]) {
        const appointmentDate = name === completedName ? date : addDays(date, 1);
        const appointmentSlots = name === completedName ? slots : (await (await page.request.get(
          `${base}/api/availability?service=${service.id}&date=${appointmentDate}`,
        )).json()).slots;
        const response = await page.request.post(base + "/api/bookings", { data: {
          service_id: service.id, quoted_price: service.price, name,
          phone: "+620000000000", email, date: appointmentDate, time: appointmentSlots[0],
        } });
        assert.ok(response.ok());
        if (name === completedName) completeId = (await response.json()).id;
      }
      await page.goto(base + "/studio");
      await tapSection(page, "Bookings");
      const search = page.getByRole("textbox", { name: "Search bookings" });
      const row = (name) => page.locator(".booking-row").filter({ hasText: name });
      const actions = (name) => row(name).getByRole("group", { name: "Booking actions" });
      const button = (name, title) => actions(name).getByRole("button", { name: title, exact: true });
      const status = (name, label) => row(name).locator(".status").getByText(label, { exact: true });
      async function answerDialog(control, accept) {
        await control.tap();
        const dialog = page.getByRole("dialog", { name: "Cancel booking" });
        const text = await dialog.innerText();
        await dialog.getByRole("button", { name: accept ? "Cancel booking" : "Keep booking", exact: true }).click();
        await dialog.waitFor({ state: "hidden" });
        if (!accept) assert.ok(await control.evaluate((node) => node === document.activeElement));
        return text;
      }

      await search.fill(completedName);
      const emailLink = new URL(await row(completedName).getByRole("link", { name: email, exact: true }).getAttribute("href"));
      assert.equal(emailLink.protocol, "mailto:");
      assert.equal(decodeURIComponent(emailLink.pathname), email);
      assert.equal(emailLink.hash + emailLink.search, "");
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        const group = actions(completedName);
        const controls = group.getByRole("button");
        assert.equal(await controls.last().textContent(), "Cancel");
        const column = await group.boundingBox();
        for (const control of await controls.all()) {
          const target = await control.boundingBox();
          assert.ok(target && target.height >= 44 && target.width === column.width && target.x === column.x,
            `Booking actions should be full-width 44px rows at ${width}px`);
        }
        for (const link of await row(completedName).locator(".booking-card-contact a").all()) {
          assert.ok((await link.boundingBox()).height >= 44);
        }
        assert.ok(await row(completedName).getByText("No payment recorded", { exact: true }).isVisible());
        assert.equal(await row(completedName).getByText("Balance", { exact: true }).count(), 0);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }

      await search.fill("TEST Status flow");
      const patch = `**/api/bookings/${completeId}`;
      await page.route(patch, (route) => route.fulfill({ status: 409, json: { error: "Test: the time is unavailable." } }), { times: 1 });
      await button(completedName, "Confirm").tap();
      await page.getByLabel("Payment exception reason").fill("TEST deferred payment");
      await page.getByRole("button", { name: "Confirm booking", exact: true }).tap();
      const alert = row(completedName).getByRole("alert");
      await alert.waitFor();
      assert.equal(await alert.innerText(), "Test: the time is unavailable.");
      assert.equal(await page.getByRole("alert").count(), 1);
      assert.ok(await status(completedName, "Awaiting confirmation").isVisible());

      async function submitTwice(title) {
        let count = 0;
        let release;
        const gate = new Promise((resolve) => { release = resolve; });
        const handler = async (route) => {
          count++;
          await gate;
          await route.continue();
        };
        await page.route(patch, handler);
        try {
          await button(completedName, title).tap();
          const dialog = page.getByRole("dialog");
          const submit = dialog.getByRole("button", { name: title + " booking", exact: true });
          if (title === "Confirm") await dialog.getByLabel("Payment exception reason").fill("TEST deferred payment");
          const sent = page.waitForRequest((req) => req.url().endsWith("/" + completeId) && req.method() === "PATCH");
          await submit.tap();
          await sent;
          await submit.dispatchEvent("click");
          for (const control of [submit, button(completedName, title), button(completedName, "Cancel")]) {
            assert.equal(await control.getAttribute("aria-busy"), "true");
            assert.ok(await control.isDisabled());
          }
          release();
          await status(completedName, title === "Confirm" ? "Confirmed" : "Completed").waitFor();
          await dialog.waitFor({ state: "detached" });
          const nextName = row(cancelledName).getByRole("heading", { name: cancelledName });
          assert.ok(await nextName.evaluate((node) => node === document.activeElement),
            `${title} moves focus to the next booking after the dialog closes`);
          assert.equal(count, 1);
        } finally {
          release();
          await page.unroute(patch, handler);
        }
      }
      await submitTwice("Confirm");
      await status(completedName, "Confirmed").waitFor();
      assert.equal(await page.locator('.toast[role="status"]').innerText(), "Appointment confirmed");
      assert.match(await answerDialog(button(completedName, "Cancel"), false), /permanently/);
      assert.ok(await status(completedName, "Confirmed").isVisible());
      await button(completedName, "Complete").tap();
      const complete = page.getByRole("dialog", { name: "Complete appointment" });
      assert.match(await complete.innerText(), /cannot be undone/);
      await complete.getByRole("button", { name: "Close dialog" }).tap();
      assert.ok(await status(completedName, "Confirmed").isVisible());
      await submitTwice("Complete");
      await status(completedName, "Completed").waitFor();
      assert.equal(await button(completedName, "Complete").count(), 0);
      assert.equal(await button(completedName, "Cancel").count(), 0);

      await search.fill(cancelledName);
      const filters = page.getByRole("group", { name: "Booking status" });
      await filters.getByRole("button", { name: "Pending", exact: true }).tap();
      assert.match(await answerDialog(button(cancelledName, "Cancel"), true), /permanently/);
      await page.getByText("No matching bookings", { exact: true }).waitFor();
      assert.ok(await page.getByRole("heading", { name: "Bookings", level: 1 })
        .evaluate((node) => node === document.activeElement));
      await filters.getByRole("button", { name: "All", exact: true }).tap();
      await status(cancelledName, "Cancelled").waitFor();
      assert.equal(await button(cancelledName, "Confirm").count(), 0);
      assert.equal(await button(cancelledName, "Cancel").count(), 0);
    } finally {
      await page.context().close();
    }
  });

  await t.test("Studio loads separately, focuses route headings, exposes filters and fits a short desktop", async () => {
    const page = await newPage(1024);
    try {
      await page.setViewportSize({ width: 1024, height: 500 });
      const scripts = [];
      page.on("request", (request) => {
        if (request.resourceType() === "script") scripts.push(new URL(request.url()).pathname);
      });
      await page.goto(base + "/?lang=en");
      const login = page.locator("#booking-navigation").getByRole("link", { name: "Studio login" });
      await page.getByRole("button", { name: "Toggle navigation" }).press("Enter");
      await login.waitFor();
      assert.ok(!scripts.some((path) => /\/assets\/studio-/.test(path)));
      await login.press("Enter");
      await page.waitForFunction(() => document.activeElement?.textContent === "Welcome back.");
      assert.ok(scripts.some((path) => /\/assets\/studio-/.test(path)));
      assert.match(await page.title(), /^Studio \|/);
      await page.getByLabel("Studio password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Open my studio" }).click();
      const main = page.getByRole("main");
      await page.waitForFunction(() => document.activeElement?.textContent === "Today");
      const sidebar = page.locator(".sidebar");
      const signOut = page.getByRole("button", { name: "Sign out" });
      await sidebar.hover();
      await page.mouse.wheel(0, 1000);
      await page.waitForFunction(() => document.querySelector(".sidebar").scrollTop > 0);
      assert.ok(await signOut.evaluate((node) => node.getBoundingClientRect().bottom <= innerHeight));
      assert.ok(await page.getByRole("link", { name: "Client booking page" }).evaluate((node) => node.getBoundingClientRect().top >= 0));
      assert.equal(await page.evaluate(() => scrollY), 0);
      await saveShot(page, "studio-1024x500-account");

      await page.setViewportSize({ width: 390, height: 844 });
      const bookingsTab = studioNav(page).getByRole("button", { name: /^Bookings/ });
      await bookingsTab.focus();
      await bookingsTab.press("Enter");
      await main.getByRole("heading", { name: "Bookings", level: 1 }).waitFor();
      assert.ok(await bookingsTab.evaluate((node) => node === document.activeElement));
      const invoicesTab = studioNav(page).getByRole("button", { name: "Invoices" });
      await invoicesTab.focus();
      await invoicesTab.press("Enter");
      await main.getByRole("heading", { name: "Invoices", level: 1 }).waitFor();
      assert.ok(await invoicesTab.evaluate((node) => node === document.activeElement));
      await tapSection(page, "Income");
      const month = main.getByLabel("Month", { exact: true });
      assert.ok(await month.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.right <= innerWidth;
      }));
      const monthCell = main.getByRole("rowheader").first();
      const selectedMonth = await monthCell.innerText();
      await monthCell.click({ position: { x: 2, y: 2 } });
      assert.equal(await main.getByRole("button", { name: selectedMonth, exact: true }).getAttribute("aria-current"), "true");
      await tapSection(page, "Settings");
      assert.ok((await main.locator(".field").filter({ hasText: "Timezone" }).locator("select").boundingBox()).height >= 44);
      const sunday = main.getByRole("group", { name: "Working days" }).getByRole("button", { name: "Sun" });
      const { width, height } = await sunday.boundingBox();
      assert.ok(width >= 44 && height >= 44);
      const wasOpen = await sunday.getAttribute("aria-pressed");
      await sunday.click();
      assert.equal(await sunday.getAttribute("aria-pressed"), wasOpen === "true" ? "false" : "true");
      await page.setViewportSize({ width: 1024, height: 500 });

      await page.getByRole("button", { name: /^Bookings/ }).click();
      assert.ok(await main.getByRole("heading", { name: "Bookings", level: 1 }).evaluate((node) => node === document.activeElement));
      const bookingFilters = main.getByRole("group", { name: "Booking status" });
      assert.equal(await bookingFilters.getByRole("button", { name: "All" }).getAttribute("aria-pressed"), "true");
      await bookingFilters.getByRole("button", { name: "Confirmed" }).click();
      assert.equal(await bookingFilters.getByRole("button", { name: "Confirmed" }).getAttribute("aria-pressed"), "true");

      await page.getByRole("button", { name: "Invoices" }).click();
      assert.match(await page.title(), /^Invoices \|/);
      const filters = main.getByRole("group", { name: "Invoice status" });
      await filters.getByRole("button", { name: "Paid", exact: true }).click();
      assert.equal(await filters.getByRole("button", { name: "Paid", exact: true }).getAttribute("aria-pressed"), "true");
      assert.ok(await main.getByText("No matching invoices", { exact: true }).isVisible());
      assert.equal(await main.getByRole("button", { name: "Create invoice", exact: true }).count(), 0);
      const search = main.getByRole("textbox", { name: "Search invoices" });
      await search.fill("a query with no hits");
      assert.ok(await main.getByText(/Status: Paid\. Search:/).isVisible());
      await main.getByRole("button", { name: "Clear filters and search" }).click();
      const all = filters.getByRole("button", { name: "All" });
      assert.equal(await all.getAttribute("aria-pressed"), "true");
      assert.ok(await all.evaluate((node) => node === document.activeElement));
      assert.equal(await search.inputValue(), "");
      assert.ok(await main.getByRole("button", { name: "TEST With deposit", exact: true }).isVisible());

      await signOut.click();
      await page.waitForFunction(() => document.activeElement?.textContent === "Welcome back.");
      await page.getByRole("link", { name: "Back to booking page" }).click();
      await page.waitForFunction(() => document.activeElement?.matches(".gallery-intro h1"));
    } finally {
      await page.context().close();
    }
  });

  await t.test("a client can send a Maps pin and landmark for Rien to review", async () => {
    const client = await newPage(390);
    const studio = await newPage(1440);
    const pin = "https://maps.app.goo.gl/example";
    try {
      await client.goto(base + "/?lang=en");
      await client.locator(".vt-cta").first().click();
      const dialog = client.getByRole("dialog");
      await dialog.locator('input[type="date"]').fill(addDays(day, 3));
      await dialog.locator(".time-button").first().click();
      await dialog.getByRole("button", { name: "Continue to your details" }).click();
      await dialog.getByLabel("Your name").fill("TEST Location client");
      await dialog.getByLabel("WhatsApp / phone").fill("+620000000000");
      await dialog.getByLabel("Landmark / patokan (optional)").fill("TEST Blue gate");
      await dialog.getByRole("checkbox").check();
      const submit = dialog.getByRole("button", { name: "Send booking request" });
      const location = dialog.getByRole("group", { name: "Makeup location (address or Google Maps link required)" });
      const address = location.getByLabel("Makeup location / address");
      const mapsInput = location.getByLabel("Google Maps link");
      assert.equal(await mapsInput.getAttribute("inputmode"), "url");
      assert.equal(await mapsInput.getAttribute("enterkeyhint"), "next");
      assert.equal(await mapsInput.evaluate((node) => getComputedStyle(node).fontSize), "16px");
      const alertLocation = location.getByRole("alert");
      await submit.click();
      await alertLocation.waitFor();
      assert.equal(await alertLocation.innerText(), "Enter a makeup address or a Google Maps link.");
      const missingId = await alertLocation.getAttribute("id");
      for (const input of [address, mapsInput]) {
        assert.equal(await input.getAttribute("aria-invalid"), "true");
        assert.ok((await input.getAttribute("aria-describedby")).split(" ").includes(missingId));
      }
      assert.ok(await address.evaluate((node) => node === document.activeElement));
      for (const invalid of ["not a URL", "https://example.com/not-a-map"]) {
        await mapsInput.fill(invalid);
        await submit.click();
        await alertLocation.waitFor();
        assert.equal(await alertLocation.innerText(), "Please enter a valid Google Maps link.");
        assert.ok(await mapsInput.evaluate((node) => node === document.activeElement));
        assert.equal(await address.getAttribute("aria-invalid"), null);
        assert.equal(await mapsInput.getAttribute("aria-invalid"), "true");
      }
      await mapsInput.fill(pin);
      assert.equal(await alertLocation.count(), 0);
      await submit.click();
      const receipt = client.getByRole("heading", { name: "Request received, not confirmed yet." });
      await receipt.waitFor();
      await client.waitForFunction(() => document.activeElement?.textContent === "Request received, not confirmed yet.");
      assert.match(await dialog.getByRole("status").textContent(), /confirm/i);

      const login = await studio.request.post(base + "/api/login", { data: { password } });
      assert.ok(login.ok());
      await studio.goto(base + "/studio");
      await studio.getByRole("button", { name: /^Bookings/ }).click();
      const row = studio.locator(".booking-row").filter({ hasText: "TEST Location client" });
      await row.getByText("TEST Blue gate").waitFor();
      assert.equal(await row.getByRole("link", { name: "Open in Google Maps" }).getAttribute("href"), pin);
      await row.getByRole("button", { name: "Edit booking" }).click();
      const edit = studio.getByRole("dialog", { name: "Edit booking" });
      const maps = edit.getByLabel("Google Maps link");
      await maps.fill("https://example.com/not-a-map");
      const save = edit.getByRole("button", { name: "Save booking" });
      await save.click();
      const alert = edit.getByRole("alert");
      await alert.waitFor({ timeout: 2500 });
      assert.equal(await alert.innerText(), "Please enter a valid Google Maps link.");
      await maps.fill(pin);
      await save.click();
      await edit.waitFor({ state: "hidden" });
    } finally {
      await client.context().close();
      await studio.context().close();
    }
  });

  await t.test("manual Studio booking saves its unpaid transport invoice with the H-7 deadline", async () => {
    const page = await newPage(1440);
    try {
      assert.ok((await page.request.post(base + "/api/login", { data: { password } })).ok());
      let appointment, time;
      for (let offset = 55; offset < 62 && !time; offset++) {
        appointment = addDays(publicData.today, offset);
        const { slots } = await (await page.request.get(
          `${base}/api/availability?service=${service.id}&date=${appointment}`,
        )).json();
        time = slots[0];
      }
      assert.ok(time, "No available time for invoice deadline fixture");
      const name = "TEST Manual booking invoice";
      await page.goto(base + "/studio");
      await page.getByRole("button", { name: /^Bookings/ }).click();
      await page.getByRole("button", { name: "Add booking" }).click();
      const booking = page.getByRole("dialog");
      await booking.getByRole("combobox").first().selectOption(String(service.id));
      await booking.locator('input[type="date"]').fill(appointment);
      await booking.getByLabel("Ready by").fill("14:00");
      const start = booking.getByLabel("Start time");
      assert.notEqual(await start.inputValue(), "");
      await start.fill("12:15");
      await booking.getByLabel("Ready by").fill("14:20");
      assert.equal(await start.inputValue(), "12:15");
      await saveShot(page, "studio-manual-ready-by");
      await booking.getByRole("button", { name: "Continue to client details" }).click();
      await booking.getByLabel("Client name").fill(name);
      await booking.getByLabel("WhatsApp / phone").fill("+620000000000");
      await booking.getByLabel(/Transport fee/).fill("75.000");
      await booking.getByRole("button", { name: "Save pending booking" }).click();
      await page.getByRole("button", { name: "Return to bookings" }).click();
      await page.locator(".booking-row").filter({ hasText: name })
        .getByRole("button", { name: "View invoice" }).click();
      const { invoices } = await (await page.request.get(base + "/api/studio")).json();
      const invoice = invoices.find((item) => item.client === name);
      const h7 = addDays(appointment, -7);
      assert.equal(invoice.due, h7);
      assert.equal(invoice.amount, service.price + 75000);
      assert.equal(invoice.paid, 0);
      await page.getByRole("button", { name: "Edit booking" }).click();
      const edit = page.getByRole("dialog", { name: "Edit booking" });
      assert.equal(await edit.getByLabel("Ready by").inputValue(), "14:20");
      const editStart = edit.getByLabel("Start time");
      const people = edit.getByLabel("People");
      assert.equal(await editStart.inputValue(), "12:15");
      await people.fill("2");
      assert.equal(await editStart.inputValue(), "10:20");
      await editStart.fill("11:10");
      await people.fill("3");
      assert.equal(await editStart.inputValue(), "11:10");
      const transport = edit.getByLabel(/Transport fee/);
      await transport.focus();
      await transport.fill("95.000");
      await saveShot(page, "studio-edit-booking-transport");
      await edit.getByRole("button", { name: "Save booking" }).click();
      await edit.waitFor({ state: "hidden" });
      const studio = await (await page.request.get(base + "/api/studio")).json();
      const saved = studio.bookings.find((item) => item.id === invoice.booking_id);
      assert.deepEqual([saved.party_size, saved.time, saved.ready_by, saved.duration], [3, "11:10", "14:20", 190]);
      await page.getByRole("button", { name: "Preview client invoice" }).click();
      await page.getByRole("row").filter({ hasText: "Transport fee" }).getByText(/95\.000/).waitFor();
      await saveShot(page, "studio-invoice-transport");
    } finally {
      await page.context().close();
    }
  });

  await t.test("client requests a new slot from the status link and Studio approves", async () => {
    const client = await newPage(390);
    const studio = await newPage(1440);
    const original = addDays(day, 12);
    const proposed = addDays(original, 1);
    const { slots } = await (await client.request.get(
      `${base}/api/availability?service=${service.id}&date=${original}`,
    )).json();
    const response = await client.request.post(base + "/api/bookings", { data: {
      service_id: service.id, quoted_price: service.price, name: "TEST Reschedule",
      phone: "+620000000000", date: original, time: slots[0], address: "Studio",
    } });
    assert.ok(response.ok());
    const { token, id } = await response.json();
    const statusUrl = `${base}/booking/${token}?lang=en`;

    try {
      await studio.goto(base + "/studio");
      await studio.getByLabel("Studio password", { exact: true }).fill(password);
      await studio.getByRole("button", { name: "Open my studio" }).click();
      await studio.getByRole("button", { name: /^Bookings/ }).waitFor();
      assert.ok((await studio.request.patch(`${base}/api/bookings/${id}`, { data: { status: "confirmed", exception:"TEST booking" } })).ok());

      const unavailable = route => route.fulfill({ status: 503, json: { error: "Synthetic booking error" } });
      await client.route(`**/api/booking/${token}`, unavailable, { times: 1 });
      await client.goto(statusUrl);
      await client.getByRole("alert").filter({ hasText: "Synthetic booking error" }).waitFor();
      assert.equal(await client.getByRole("link", { name: "Back to services" }).getAttribute("href"), "/?lang=en#services");
      await client.getByRole("button", { name: "Try again" }).click();
      await client.getByRole("button", { name: "Request a reschedule" }).click();
      await client.route(`${base}/api/booking/${token}/change-availability?date=${proposed}`, unavailable, { times: 1 });
      await client.getByLabel("Proposed date").fill(proposed);
      await client.getByRole("alert").filter({ hasText: "Synthetic booking error" }).waitFor();
      await client.getByRole("button", { name: "Try again" }).click();
      const timePicker = client.getByLabel("Proposed time");
      const time = await timePicker.locator("option").nth(2).getAttribute("value");
      await timePicker.selectOption(time);
      await client.getByLabel("Note (optional)").fill("Could we move my appointment to the next day?");
      await saveShot(client, "booking-status-reschedule-form", { fullPage: true });
      await client.getByRole("button", { name: "Send change request" }).click();
      await client.getByRole("status").getByText(/awaiting studio review/).waitFor();
      assert.equal(await client.getByRole("button", { name: "Request a cancellation" }).count(), 0);

      await studio.reload();
      await studio.getByRole("button", { name: /^Bookings/ }).click();
      await studio.getByRole("button", { name: "Change requests" }).click();
      const row = studio.locator(".booking-row").filter({ hasText: "TEST Reschedule" });
      await row.getByText("Reschedule requested").waitFor();
      assert.ok(await row.getByText("Note: Could we move my appointment to the next day?").isVisible());
      await saveShot(studio, "studio-pending-reschedule");
      await row.getByRole("button", { name: "Approve" }).click();
      await studio.getByText("Change request approved", { exact: true }).waitFor();

      await client.reload();
      await client.getByRole("status").getByText("The studio approved your change request.").waitFor();
      const { booking } = await (await client.request.get(`${base}/api/booking/${token}`)).json();
      assert.deepEqual([booking.date, booking.time, booking.status], [proposed, time, "confirmed"]);
      assert.ok(await client.locator("section").filter({ has: client.getByRole("heading", { name: "Your booking", exact: true }) }).getByText(new RegExp(` · ${time}`)).isVisible());
      await saveShot(client, "booking-status-reschedule-approved", { fullPage: true });
    } finally {
      await Promise.all([client.context().close(), studio.context().close()]);
    }
  });

  await t.test("Studio can create, copy and regenerate the live calendar link", async () => {
    const page = await newPage(1440);
    try {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      assert.ok((await page.request.post(base + "/api/login", { data: { password } })).ok());
      await page.goto(base + "/studio");
      await page.getByRole("button", { name: /^Bookings/ }).click();
      await page.getByText("Calendar subscription", { exact: true }).click();
      await page.getByRole("button", { name: "Create subscription link" }).click();
      const field = page.getByRole("textbox", { name: "Calendar subscription URL" });
      await field.waitFor();
      const url = await field.inputValue();
      assert.ok(url.startsWith(base + "/api/calendar/"));
      const google = new URL(await page.getByRole("link", { name: "Subscribe in Google Calendar" }).getAttribute("href"));
      assert.equal(google.origin + google.pathname, "https://calendar.google.com/calendar/r");
      assert.equal(google.searchParams.get("cid"), url.replace(/^http:/, "webcal:"));
      await page.getByRole("button", { name: "Copy subscription URL" }).click();
      await page.getByText("Calendar link copied.").waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), url);
      page.once("dialog", (dialog) => dialog.accept());
      await page.getByRole("button", { name: "Regenerate link" }).click();
      await page.getByText("Calendar link regenerated", { exact: true }).waitFor();
      assert.notEqual(await field.inputValue(), url);
      assert.equal((await page.request.get(url)).status(), 404);
    } finally {
      await page.context().close();
    }
  });

  await t.test("Studio month shows local bookings, availability, and Google busy times from Studio data", async () => {
    const page = await newPage(390);
    try {
      assert.ok((await page.request.post(base + "/api/login", { data: { password } })).ok());
      const today = "2026-12-07";
      let googleBusy = [];
      const template = {
        date: today, duration: 120, service_name: service.name, price: service.price,
        phone: "+620000000000", email: "", address: "TEST Studio",
      };
      await page.route(base + "/api/studio", async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        data.today = today;
        data.settings.openDays = [1, 2, 3, 4, 5, 6];
        data.blockedDates = ["2026-12-08"];
        data.googleBusy = googleBusy;
        data.bookings = [
          { ...template, id: "TEST-MONTH-A", date: today, time: "09:00", duration: 120, name: "TEST Calendar", status: "confirmed" },
          { ...template, id: "TEST-MONTH-B", date: today, time: "13:00", name: "TEST Cancelled", status: "cancelled" },
        ];
        data.invoices = [{
          id: "TEST-CALENDAR-INVOICE", booking_id: "TEST-MONTH-A", client: "TEST Calendar",
          date: today, due: today, amount: 2200000, paid: 500000,
        }];
        await route.fulfill({ response, json: data });
      });

      await page.goto(base + "/studio");
      await tapSection(page, "Bookings");
      await page.getByRole("button", { name: "Month", exact: true }).click();
      const grid = page.getByRole("table", { name: "December 2026" });
      const agenda = page.getByRole("region", { name: "Day agenda" });
      const selected = grid.getByRole("button", { name: "Monday, December 7, 1 confirmed", exact: true });
      assert.equal(await selected.getAttribute("aria-current"), "date");
      assert.equal(await grid.getByRole("columnheader").first().innerText(), "Mon");
      await agenda.getByText("09:00–11:00").waitFor();
      assert.equal(await agenda.getByText("TEST Cancelled").count(), 0);
      await agenda.getByText("TEST Calendar", { exact: true }).click();
      await agenda.getByRole("heading", { name: "TEST Calendar" }).waitFor();
      await page.setViewportSize({ width: 1440, height: 900 });
      const card = agenda.locator(".booking-row");
      assert.equal(await card.evaluate((row) => {
        const info = row.querySelector(".booking-info").getBoundingClientRect();
        const actions = row.querySelector(".booking-actions").getBoundingClientRect();
        const balance = row.querySelector(".booking-payment > :last-child").getBoundingClientRect();
        const edge = row.getBoundingClientRect().right;
        return info.width > 150 && actions.top >= info.bottom && actions.right <= edge && balance.right <= edge;
      }), true);
      await page.setViewportSize({ width: 390, height: 844 });
      const keyWasHandled = (day, key) => day.evaluate((button, pressed) => {
        const event = new KeyboardEvent("keydown", { key: pressed, bubbles: true, cancelable: true });
        return !button.dispatchEvent(event) && button === document.activeElement && button.getAttribute("aria-pressed") === "true";
      }, key);
      await selected.focus();
      assert.equal(await keyWasHandled(selected, "Home"), true);
      await selected.press("ArrowRight");
      const blocked = grid.getByRole("button", { name: "Tuesday, December 8, Blocked date" });
      assert.equal(await blocked.getAttribute("aria-pressed"), "true");
      assert.equal(await blocked.evaluate((node) => node === document.activeElement), true);
      await agenda.getByText("Blocked date", { exact: true }).waitFor();
      await agenda.getByText("Nothing scheduled for this day.").waitFor();
      const sunday = grid.getByRole("button", { name: "Sunday, December 13, Studio closed" });
      await sunday.click();
      await sunday.focus();
      assert.equal(await keyWasHandled(sunday, "End"), true);
      await agenda.getByText("Studio closed", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Next month" }).click();
      await page.getByRole("table", { name: "January 2027" }).waitFor();
      await page.locator(".calendar-month-controls").getByRole("button", { name: "Today", exact: true }).click();
      await grid.getByRole("button", { name: "Wednesday, December 9", exact: true }).click();
      assert.equal(await agenda.getByText("Busy · Google", { exact: true }).count(), 0);

      googleBusy = [
        { date: "2026-12-09", start: "11:30", end: "13:00" },
        { date: "2026-12-10", start: "00:00", end: "24:00" },
      ];
      await page.reload();
      await page.getByRole("button", { name: "Month", exact: true }).click();
      await page.locator(".calendar-legend").getByRole("listitem").filter({ hasText: /Busy · Google$/ }).waitFor();
      await grid.getByRole("button", { name: "Wednesday, December 9, Busy · Google" }).click();
      await agenda.getByText("Busy · Google", { exact: true }).waitFor();
      await agenda.getByText("11:30–13:00").waitFor();
      await grid.getByRole("button", { name: "Thursday, December 10, Busy · Google" }).click();
      await agenda.getByText("All day", { exact: true }).waitFor();

      await tapSection(page, "Settings");
      const connect = page.getByRole("button", { name: "Connect Google Calendar" });
      assert.equal(await connect.isDisabled(), true);
      await page.getByText("Google sync isn't set up yet.").waitFor();
    } finally {
      await page.context().close();
    }
  });

  await t.test("Google sync settings handle callback, sync, disconnect, and tester access", async () => {
    const page = await newPage(390);
    try {
      assert.ok((await page.request.post(base + "/api/login", { data: { password } })).ok());
      let connected = true;
      let tester = false;
      let lastError = "Previous Google sync failed.";
      const syncedAt = "2026-12-08T03:25:00Z";
      const requests = [];
      await page.route(base + "/api/studio", async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        data.google = { configured: true, connected };
        if (tester) delete data.googleBusy;
        else Object.assign(data.google, { lastError, lastSyncedAt: connected ? syncedAt : null });
        await route.fulfill({ response, json: data });
      });
      await page.route(base + "/api/google/*", async (route) => {
        const req = route.request();
        const endpoint = new URL(req.url()).pathname;
        requests.push([req.method(), endpoint]);
        if (endpoint === "/api/google/sync" && lastError) {
          lastError = null;
          return route.fulfill({ status: 502, json: { error: "Google Calendar could not sync. Try again." } });
        }
        if (endpoint === "/api/google/disconnect") connected = false;
        await route.fulfill({ json: { ok: true } });
      });
      await page.goto(base + "/studio?section=settings&google=connected");
      const panel = page.getByRole("heading", { name: "Google Calendar sync" }).locator("xpath=ancestor::section");
      await panel.getByRole("status").getByText("Google Calendar connected.").waitFor();
      assert.equal(await studioNav(page).getByRole("button", { name: "More" }).getAttribute("aria-current"), "page");
      await page.waitForURL(base + "/studio");
      assert.equal(await panel.locator("time").getAttribute("datetime"), syncedAt);
      await panel.getByRole("alert").getByText("Previous Google sync failed.").waitFor();
      await panel.getByRole("button", { name: "Sync now" }).click();
      await panel.getByRole("alert").getByText("Google Calendar could not sync. Try again.").waitFor();
      await panel.getByRole("button", { name: "Sync now" }).click();
      await page.getByRole("status").getByText("Google Calendar synced", { exact: true }).waitFor();
      assert.equal(await panel.getByRole("alert").count(), 0);

      let disconnectPrompt;
      page.once("dialog", (dialog) => {
        disconnectPrompt = dialog.message();
        return dialog.dismiss();
      });
      await panel.getByRole("button", { name: "Disconnect" }).click();
      assert.match(disconnectPrompt, /^Disconnect Google for Studio\?/);
      assert.deepEqual(requests, [["POST", "/api/google/sync"], ["POST", "/api/google/sync"]]);
      page.once("dialog", (dialog) => dialog.accept());
      await panel.getByRole("button", { name: "Disconnect" }).click();
      assert.equal(await panel.getByRole("link", { name: "Connect Google Calendar" }).getAttribute("href"), "/api/google/connect");
      assert.deepEqual(requests.at(-1), ["POST", "/api/google/disconnect"]);

      await page.goto(base + "/studio?section=settings&google=error");
      await panel.getByRole("alert").getByText("Google Calendar setup could not finish. Try again below.").waitFor();
      await page.waitForURL(base + "/studio");
      tester = true;
      connected = true;
      await page.reload();
      await panel.getByText("Connected", { exact: true }).waitFor();
      await panel.getByText("Only the studio owner can manage this connection.").waitFor();
      assert.equal(await panel.getByRole("button").count(), 0);
      assert.equal(await panel.getByRole("link").count(), 0);
      assert.equal(await panel.getByText("Last synced").count(), 0);
    } finally {
      await page.context().close();
    }
  });

  await t.test("Studio opens on Today with mobile job, payment, and reminder actions", async () => {
    const page = await newPage(360, { timezoneId: "America/Los_Angeles" });
    try {
      const login = await page.request.post(base + "/api/login", { data: { password } });
      assert.ok(login.ok());
      await page.route(base + "/api/studio", async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        const job = {
          id: "test-today", name: "TEST Today", date: data.today, time: "09:30", ready_by: "11:00",
          duration: service.duration, service_name: service.name, price: service.price, status: "confirmed",
          address: "TEST Maple Lane", patokan: "Blue gate", phone: "0812-0000-0000", party_size: 1,
        };
        data.bookings = [
          job,
          { ...job, id: "test-deposit", name: "TEST Deposit", date: addDays(data.today, 8), time: "12:00", ready_by: "", patokan: "" },
          { ...job, id: "test-deadline", name: "TEST Deadline", date: addDays(data.today, 7) },
          { ...job, id: "test-near-term", name: "TEST Near-term", date: addDays(data.today, 6) },
          { ...job, id: "test-cancelled", name: "TEST Cancelled", status: "cancelled" },
          { ...job, id: "test-pending", name: "TEST Pending", status: "pending", date: addDays(data.today, 9) },
          { ...job, id: "test-change", name: "TEST Change", date: addDays(data.today, 10),
            changeRequest: { id: "change", kind: "cancel" } },
          { ...job, id: "test-tomorrow", name: "TEST Tomorrow", date: addDays(data.today, 1),
            party_size: 2, service_name: `${service.name} · 2 people` },
          { ...job, id: "test-overdue", name: "TEST Overdue", date: addDays(data.today, 2) },
        ];
        data.invoices = [
          { id: "test-balance", client: "TEST Balance", phone: "0813-0000-0000", amount: 750000, paid: 250000, due: data.today, bank_details: "TEST Bank A\nReference: 00000001" },
          { id: "test-invoice-deposit", client: "TEST Deposit", booking_id: "test-deposit", amount: 800000, paid: 100000, due: data.today, bank_details: "TEST Bank B\nReference: 00000002" },
          { id: "test-invoice-deadline", client: "TEST Deadline", booking_id: "test-deadline", amount: 800000, paid: 100000, due: data.today },
          { id: "test-invoice-near-term", client: "TEST Near-term", booking_id: "test-near-term", amount: 600000, paid: 0, due: data.today },
          { id: "test-invoice-overdue", client: "TEST Overdue", booking_id: "test-overdue", amount: 900000, paid: 0, due: addDays(data.today, -1) },
        ].map((invoice) => ({ description: service.name, date: data.today, ...invoice }));
        data.settings.bankDetails = "TEST current studio account, not the issued invoice snapshot";
        await route.fulfill({ response, json: data });
      });
      await page.goto(base + "/studio");
      await page.getByRole("heading", { name: "Today", level: 1 }).waitFor();
      const nav = studioNav(page);
      assert.deepEqual(await nav.locator("button > span").allTextContents(), ["Today", "Bookings", "Calendar", "Invoices", "More"]);
      for (const button of await nav.getByRole("button").all()) {
        const { width, height } = await button.boundingBox();
        assert.ok(width >= 44 && height >= 44);
      }
      await page.evaluate(() => window.scrollTo(0, 400));
      assert.ok(await nav.evaluate((node) => node.getBoundingClientRect().bottom <= innerHeight));
      const jobs = page.getByRole("region", { name: "Today’s jobs" });
      assert.ok(await jobs.getByText("09:30").isVisible());
      assert.ok(await jobs.getByText("Ready by 11:00").isVisible());
      assert.ok(await jobs.getByText("Patokan: Blue gate").isVisible());
      assert.equal(await jobs.getByText("TEST Cancelled").count(), 0);
      const maps = jobs.getByRole("link", { name: "Open Maps for TEST Today" });
      assert.equal(new URL(await maps.getAttribute("href")).searchParams.get("query"), "TEST Maple Lane");
      assert.ok((await maps.boundingBox()).height >= 44);
      const contact = jobs.getByRole("link", { name: "WhatsApp TEST Today about booking" });
      const url = new URL(await contact.getAttribute("href"));
      assert.equal(url.pathname, "/6281200000000");
      assert.match(url.searchParams.get("text"), /TEST Today/);
      assert.doesNotMatch(url.searchParams.get("text"), /transfer|payment|pelunasan/i);
      assert.ok((await contact.boundingBox()).height >= 44);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
      const mainTextSize = () => jobs.locator(".today-job-detail > p").first().evaluate((node) => getComputedStyle(node).fontSize);
      assert.equal(await mainTextSize(), "17px");
      await page.locator("html").evaluate((node) => { node.style.fontSize = "200%"; });
      assert.equal(await mainTextSize(), "34px");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
      await page.locator("html").evaluate((node) => { node.style.fontSize = ""; });
      const draft = page.getByRole("link", { name: "WhatsApp reminder for TEST Tomorrow" });
      const destination = new URL(await draft.getAttribute("href"));
      assert.equal(destination.host, "wa.me");
      assert.match(destination.searchParams.get("text"), /Halo kak TEST Tomorrow.*besok/);
      assert.ok(destination.searchParams.get("text").includes(`*Paket:* ${indonesianServiceName} · 2 orang`));
      const { today } = await (await page.request.get(base + "/api/studio")).json();
      assert.ok(destination.searchParams.get("text").includes(`*Jadwal:* ${draftDate(addDays(today, 1))} pukul 09:30 WIB (Jakarta)`));
      for (const [name, recipient, amount, label, request, transfer] of [
        ["TEST Balance", "6281300000000", 500000, "Sisa tagihan", "pelunasan", "TEST Bank A\nReference: 00000001"],
        ["TEST Deposit", "6281200000000", 300000, "DP", "pembayaran DP", "TEST Bank B\nReference: 00000002"],
        ["TEST Deadline", "6281200000000", 700000, "Sisa tagihan", "pelunasan", ""],
        ["TEST Near-term", "6281200000000", 600000, "Sisa tagihan", "pelunasan", ""],
        ["TEST Overdue", "6281200000000", 900000, "Sisa tagihan", "pelunasan", ""],
      ]) {
        const link = page.getByRole("link", { name: `WhatsApp draft for ${name}` });
        const url = new URL(await link.getAttribute("href"));
        assert.equal(url.origin + url.pathname, `https://wa.me/${recipient}`);
        assert.equal(url.searchParams.get("text"), `Halo kak🤍 aku izin reminder untuk melakukan ${request} invoice kakak ya🥰

*${label}:* ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount)}

${transfer ? "*Transfer ke:*\n" + transfer + "\n\n" : ""}Terima kasih dear🤍`);
        assert.ok((await link.boundingBox()).height >= 44);
      }
      const overdue = page.getByRole("region", { name: "Payments to follow up" }).getByRole("listitem").filter({ hasText: "TEST Overdue" });
      assert.match(await overdue.locator("p").innerText(), /Balance due · Rp\s?900\.000 outstanding/);
      assert.ok(await page.getByRole("button", { name: "View invoice for TEST Balance" }).isVisible());
      const openBooking = jobs.getByRole("button", { name: "Open booking for TEST Today" });
      assert.ok((await openBooking.boundingBox()).height >= 44);
      await page.evaluate(() => window.scrollTo(0, 0));
      await saveShot(page, "today-actions-360");
      await openBooking.click();
      const detail = page.getByRole("region", { name: "Booking details" });
      assert.ok(await detail.getByRole("heading", { name: "TEST Today" }).isVisible());
      await tapSection(page, "Overview");
      for (const [client, group, action, amount] of [
        ["TEST Deposit", "Deposit due", "Record DP", "300.000"],
        ["TEST Deadline", "Full payment due", "Record payment", "700.000"],
        ["TEST Near-term", "Full payment due", "Record payment", "600.000"],
      ]) {
        const row = page.locator(".money-alert-group").filter({ has: page.getByRole("heading", { name: group, exact: true }) })
          .getByRole("listitem").filter({ hasText: client });
        assert.ok(await row.getByRole("button", { name: action, exact: true }).isVisible(), client);
        assert.ok((await row.locator(".money-alert-amount").innerText()).includes(amount));
      }
      await page.getByRole("listitem").filter({ hasText: "TEST Pending" }).getByRole("button", { name: "Review" }).click();
      assert.deepEqual(await page.locator("[data-booking-name]").allTextContents(), ["TEST Pending"]);
      assert.ok(await detail.getByRole("button", { name: "Confirm", exact: true }).isVisible());
      await tapSection(page, "Overview");
      await page.getByRole("listitem").filter({ hasText: "TEST Change" }).getByRole("button", { name: "Review" }).click();
      assert.deepEqual(await page.locator("[data-booking-name]").allTextContents(), ["TEST Change"]);
      assert.ok(await detail.getByRole("button", { name: "Approve" }).isVisible());
      await tapSection(page, "Today");
      await page.getByRole("button", { name: "Edit booking for TEST Today" }).click();
      await page.getByRole("dialog", { name: "Edit booking" }).getByLabel("Service package").waitFor();
    } finally {
      await page.context().close();
    }
  });

  await t.test("Overview queues tomorrow’s confirmed appointments in Studio time", async () => {
    const page = await newPage(390, { timezoneId: "America/Los_Angeles" });
    try {
      const login = await page.request.post(base + "/api/login", { data: { password } });
      assert.ok(login.ok());
      const { today } = await (await page.request.get(base + "/api/studio")).json();
      const paid = 12645678;
      const balance = 90919754;
      const invoice = await page.request.post(base + "/api/invoices", { data: {
        client: "TEST Overview balance", description: service.name, amount: paid + balance, paid, date: today, due: today,
      } });
      assert.ok(invoice.ok(), await invoice.text());
      const { id: invoiceId } = await invoice.json();
      await page.route(base + "/api/studio", async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        data.invoices = data.invoices.filter(({ id }) => id === invoiceId);
        data.payments = data.payments.filter(({ invoice_id }) => invoice_id === invoiceId);
        await route.fulfill({ response, json: data });
      });
      const tomorrow = addDays(today, 1);
      await page.clock.setFixedTime(new Date(`${today}T00:00:00Z`));
      await page.goto(base + "/studio?lang=en");
      await tapSection(page, "Overview");
      assert.equal(await page.evaluate(() => new Date().getDate()), Number(addDays(today, -1).slice(-2)));
      const queue = page.getByRole("region", { name: "Tomorrow’s WhatsApp reminders" });
      await queue.getByText("No confirmed appointments tomorrow.").waitFor();

      async function addBooking(name, time, status, { date = tomorrow, phone = "+620000000000" } = {}) {
        const response = await page.request.post(base + "/api/bookings", { data: {
          service_id: service.id, quoted_price: service.price, name, phone, date, time,
          address: "TEST makeup address", notes: "TEST private booking note",
        } });
        assert.ok(response.ok(), await response.text());
        const { id, token } = await response.json();
        for (const step of status === "completed" ? ["confirmed", "completed"] : status === "pending" ? [] : [status]) {
          const updated = await page.request.patch(`${base}/api/bookings/${id}`, { data: { status:step, exception:"TEST booking" } });
          assert.ok(updated.ok(), await updated.text());
        }
        return { id, token };
      }

      await addBooking("TEST Maya", "11:00", "confirmed");
      const { id: firstId } = await addBooking("TEST Sari", "07:00", "confirmed", { phone: "0812-0000-0000" });
      await addBooking("TEST Dita", "15:00", "confirmed", { phone: "(     )" });
      for (const status of ["pending", "cancelled", "completed"]) {
        await addBooking(`TEST ${status}`, "17:30", status);
      }
      const moved = await addBooking("TEST day after tomorrow", "07:00", "confirmed", { date: addDays(today, 2) });

      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      const first = queue.getByRole("link", { name: "WhatsApp reminder for TEST Sari" });
      await first.waitFor();
      const booking = page.locator(".booking-row").filter({ hasText: "TEST Sari" });
      const reminderAction = booking.getByRole("group", { name: "Client" })
        .getByRole("link", { name: "WhatsApp reminder · Tomorrow" });
      assert.equal(await reminderAction.getAttribute("href"), await first.getAttribute("href"));
      assert.equal(await reminderAction.getAttribute("aria-description"), "Suggested next step");
      assert.equal(await booking.locator(".booking-next-step").count(), 1);
      assert.deepEqual(await queue.locator("li strong").allTextContents(), ["TEST Sari", "TEST Maya", "TEST Dita"]);
      assert.equal(await queue.getByRole("link").count(), 2);
      assert.ok(await queue.getByText("No valid WhatsApp number").isVisible());
      assert.ok(await queue.getByText("Open a draft, then send it in WhatsApp.").isVisible());
      assert.ok(await queue.getByText(`07:00 · ${service.name}`).isVisible());
      assert.ok(await queue.getByText(/WIB \(Jakarta\)/).isVisible());
      await saveShot(page, "studio-390-tomorrow-reminders");

      const values = page.locator(".stats-grid .stat-card > strong");
      assert.equal(await values.count(), 4);
      assert.ok(await values.getByText("Rp 12.645.678", { exact: true }).isVisible());
      assert.ok(await values.getByText("Rp 90.919.754", { exact: true }).isVisible());
      await page.evaluate(() => document.fonts.ready);
      for (const width of [360, 390, 414, 680, 681, 768, 960, 961, 1280, 320]) {
        await page.setViewportSize({ width, height: 844 });
        for (const value of await values.all()) {
          assert.ok(await value.evaluate((node) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            const [text, ...remaining] = range.getClientRects();
            const content = node.getBoundingClientRect();
            return remaining.length === 0 && text.left >= content.left && text.right <= content.right;
          }), `${await value.innerText()} fits on one line inside its tile at ${width}px`);
        }
        assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }
      const size = await first.boundingBox();
      assert.ok(size.height >= 44 && size.x >= 0 && size.x + size.width <= 320);

      await page.context().route("https://wa.me/**", (route) => route.fulfill({ body: "Synthetic WhatsApp destination" }));
      const opened = page.waitForEvent("popup");
      await first.click();
      const popup = await opened;
      const destination = new URL(popup.url());
      assert.equal(destination.origin + destination.pathname, "https://wa.me/6281200000000");
      const draft = destination.searchParams.get("text");
      for (const detail of ["TEST Sari", indonesianServiceName, "07:00 WIB (Jakarta)", "TEST makeup address", "Persiapan", firstId]) {
        assert.ok(draft.includes(detail), detail);
      }
      assert.ok(!draft.includes("TEST private booking note"));
      await popup.close();

      const cancelled = await page.request.patch(`${base}/api/bookings/${firstId}`, { data: { status: "cancelled" } });
      assert.ok(cancelled.ok());
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await first.waitFor({ state: "detached" });
      assert.equal(await queue.getByRole("link").count(), 1);

      const clientPath = `${base}/api/booking/${moved.token}`;
      const { slots } = await (await page.request.get(`${clientPath}/change-availability?date=${tomorrow}`)).json();
      const time = slots[0];
      assert.ok(time);
      const approveChange = async (data) => {
        const submitted = await page.request.post(clientPath + "/change-requests", { data });
        assert.equal(submitted.status(), 201, await submitted.text());
        const change = await submitted.json();
        const approved = await page.request.patch(`${base}/api/bookings/${moved.id}/change-requests/${change.id}`, { data: { status: "approved" } });
        assert.equal(approved.status(), 200, await approved.text());
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      };
      await approveChange({ kind: "reschedule", date: tomorrow, time });
      const reminder = queue.getByRole("link", { name: "WhatsApp reminder for TEST day after tomorrow" });
      await reminder.waitFor();
      const draftText = new URL(await reminder.getAttribute("href")).searchParams.get("text");
      assert.ok(draftText.includes(`${time} WIB (Jakarta)`));
      await approveChange({ kind: "cancel" });
      await reminder.waitFor({ state: "detached" });
      assert.equal(await queue.getByRole("link").count(), 1);
    } finally {
      await page.context().close();
    }
  });

  await t.test("invoice and WhatsApp draft mention confirmation only while the booking is pending", async () => {
    const studio = await newPage(1440);
    const client = await newPage(390);
    try {
      const login = await studio.request.post(base + "/api/login", { data: { password } });
      assert.ok(login.ok());
      const name = "TEST Invoice status";
      const bankDetails = "TEST BANK — NOT FOR PAYMENT";
      const { settings } = await (await studio.request.get(base + "/api/studio")).json();
      assert.ok((await studio.request.put(base + "/api/settings", { data: { ...settings, bankDetails } })).ok());
      const date = addDays(day, 2);
      const phone = "+620000000000";
      const availability = await studio.request.get(`${base}/api/availability?service=${service.id}&date=${date}`);
      const { slots } = await availability.json();
      const booking = await studio.request.post(base + "/api/bookings", { data: {
        service_id: service.id, quoted_price: service.price, name, phone, date, time: slots[0],
      } });
      assert.ok(booking.ok());
      const { id: bookingId, token: bookingToken } = await booking.json();
      const appointmentTime = `${slots[0]} WIB (Jakarta)`;
      await client.goto(`${base}/booking/${bookingToken}?lang=en`);
      await client.getByText(appointmentTime, { exact: false }).waitFor();
      const contact = new URL(await client.getByRole("link", { name: "Contact studio" }).getAttribute("href"));
      assert.ok(contact.searchParams.get("text").includes(appointmentTime));
      await client.goto(`${base}/booking/${bookingToken}?lang=id`);
      const help = new URL(await client.getByRole("link", { name: "Hubungi studio" }).getAttribute("href")).searchParams.get("text");
      assert.ok(help.includes(`*Paket:* ${indonesianServiceName}`));
      assert.ok(help.includes(`*Jadwal:* ${draftDate(date)} pukul ${appointmentTime}`));
      const invoice = await studio.request.post(base + "/api/invoices", { data: {
        booking_id: bookingId, client: name, phone, description: service.name,
        amount: service.price, paid: 100000, date: publicData.today, due: date,
      } });
      assert.ok(invoice.ok());
      const { id: invoiceId } = await invoice.json();
      const { invoices } = await (await studio.request.get(base + "/api/studio")).json();
      const { token } = invoices.find((item) => item.id === invoiceId);
      await studio.addInitScript(() => {
        window.open = (url) => {
          window.invoiceDraftUrl = url;
          return { opener: null };
        };
      });
      const policy = "Rien confirms the slot once she receives the 50% deposit.";

      for (const status of ["pending", "confirmed", "cancelled"]) {
        if (status !== "pending") {
          const updated = await studio.request.patch(`${base}/api/bookings/${bookingId}`, { data: { status, exception:"TEST booking" } });
          assert.ok(updated.ok());
        }
        const showPolicy = status === "pending";
        await client.goto(`${base}/invoice/${token}?lang=en`);
        await client.getByRole("heading", { level: 1, name: new RegExp(invoiceId) }).waitFor();
        const publicInvoice = await client.locator(".invoice-paper").innerText();
        assert.ok(publicInvoice.includes(appointmentTime));
        const items = client.getByRole("table");
        assert.deepEqual(await items.getByRole("columnheader").allTextContents(), ["Description", "Amount"]);
        assert.equal(await items.getByRole("cell", { name: service.name, exact: true }).count(), 1);
        assert.equal(publicInvoice.includes(policy), showPolicy, status);
        const cancelled = status === "cancelled";
        assert.equal(publicInvoice.includes("Please do not make a payment for this invoice."), cancelled, status);
        assert.equal(publicInvoice.includes(bankDetails), !cancelled, status);
        assert.equal(publicInvoice.includes("Balance due"), !cancelled, status);
        assert.equal(/^Due /m.test(publicInvoice), !cancelled, status);
        assert.equal(await client.getByRole("button", { name: "Copy payment details" }).count(), cancelled ? 0 : 1, status);
        assert.match(publicInvoice, /Payment received\s+Rp\s*100[.,]000/);
        assert.match(publicInvoice, /Payment history[\s\S]+Rp\s*100[.,]000/);
        if (status === "pending") {
          await client.emulateMedia({ media: "print" });
          assert.equal(await client.locator("main").evaluate((node) => getComputedStyle(node).page), "invoice-sheet");
          assert.equal(await client.locator(".print-toolbar").isVisible(), false);
          assert.equal(await client.locator(".no-print").first().isVisible(), false);
          assert.deepEqual(await client.locator(".invoice-paper").evaluate((node) => {
            const { padding, borderTopWidth, opacity, transform } = getComputedStyle(node);
            return [padding, borderTopWidth, opacity, transform];
          }), ["20px", "0px", "1", "none"]);
          await client.emulateMedia({ media: "screen" });
        }

        await studio.goto(base + "/studio?lang=en");
        if (status === "confirmed") {
          await studio.getByRole("button", { name: "Availability", exact: true }).click();
          await studio.getByText("Appointments fit entirely within these hours, in WIB (Jakarta).").waitFor();
          await studio.getByRole("button", { name: /^Bookings/ }).click();
          const row = studio.locator(".booking-row").filter({ hasText: name });
          await row.getByText(appointmentTime, { exact: false }).waitFor();
          const calendar = new URL(await row.getByRole("link", { name: "Add to Google Calendar" }).getAttribute("href"));
          const calendarDay = date.replaceAll("-", "");
          assert.equal(calendar.searchParams.get("ctz"), "Asia/Jakarta");
          assert.equal(calendar.searchParams.get("dates"), `${calendarDay}T040000/${calendarDay}T060000`);
          assert.equal(calendar.searchParams.get("text"), `1 pax ${name}`);
          const reminder = new URL(await row.getByRole("link", { name: "WhatsApp reminder" }).getAttribute("href"));
          assert.ok(reminder.searchParams.get("text").includes(appointmentTime));
        }
        await studio.getByRole("button", { name: "Invoices", exact: true }).click();
        await studio.getByRole("button", { name, exact: true }).click();
        const dialog = studio.getByRole("main");
        await dialog.getByRole("region", { name: "Invoice summary" }).waitFor();
        assert.equal(await dialog.getByRole("button", { name: "Record payment" }).count(), cancelled ? 0 : 1, status);
        if (cancelled) await saveShot(studio, "studio-cancelled-booking-invoice", { fullPage: true });
        await dialog.getByRole("button", { name: "Preview client invoice" }).click();
        assert.equal((await dialog.locator(".invoice-paper").innerText()).includes(policy), showPolicy, status);
        const studioInvoice = await dialog.locator(".invoice-paper").innerText();
        assert.equal(studioInvoice.includes("Please do not make a payment for this invoice."), cancelled, status);
        assert.equal(studioInvoice.includes(bankDetails), !cancelled, status);
        assert.equal(studioInvoice.includes("Balance due"), !cancelled, status);
        assert.equal(/^Due /m.test(studioInvoice), !cancelled, status);
        assert.match(studioInvoice, /Payment received\s+Rp\s*100[.,]000/);
        assert.match(studioInvoice, /Payment history[\s\S]+Rp\s*100[.,]000/);
        await dialog.getByRole("button", { name: "Back to invoice details" }).click();
        await dialog.getByRole("button", { name: "Open in WhatsApp" }).click();
        const draftUrl = new URL(await studio.evaluate(() => window.invoiceDraftUrl));
        const draft = draftUrl.searchParams.get("text");
        assert.ok(draft.includes(invoiceId));
        assert.ok(draft.includes(appointmentTime));
        assert.equal(draft.includes(policy), showPolicy, status);
        assert.equal(draft.includes("Please do not make a payment for this invoice."), cancelled, status);
        assert.equal(draft.includes(bankDetails), !cancelled, status);
        assert.equal(/^\*Balance due:\* /m.test(draft), !cancelled, status);
        assert.equal(/^\*Due:\* /m.test(draft), !cancelled, status);
        if (status === "confirmed") {
          await studio.goto(base + "/studio");
          await studio.getByRole("button", { name: /^Bookings/ }).click();
          const row = studio.locator(".booking-row").filter({ hasText: name });
          const followUp = new URL(await row.locator(".booking-card-contact a[href^='https://wa.me/']").getAttribute("href")).searchParams.get("text");
          assert.ok(followUp.includes(`*Jadwal:* ${draftDate(date)} pukul ${appointmentTime}`));
          await studio.getByRole("button", { name: "Invoices", exact: true }).click();
          await studio.getByRole("button", { name, exact: true }).click();
          await dialog.getByRole("button", { name: "Open in WhatsApp" }).click();
          const indonesian = new URL(await studio.evaluate(() => window.invoiceDraftUrl)).searchParams.get("text");
          const due = invoices.find((item) => item.id === invoiceId).due;
          assert.ok(indonesian.includes(`*Jatuh tempo:* ${draftDate(due)}`));
          assert.ok(indonesian.includes(`*Jadwal:* ${draftDate(date)} pukul ${appointmentTime}`));
          assert.match(indonesian, /\*Sudah dibayar:\* Rp\s100\.000/);
        }
      }
    } finally {
      await Promise.all([studio.context().close(), client.context().close()]);
    }
  });

  await t.test("Studio protects a paid request from expiry and stops billing after explicit cancellation", async () => {
    const page = await newPage(1440);
    try {
      assert.ok((await page.request.post(base + "/api/login", { data: { password } })).ok());
      const phone = "+620000000000";
      const bankDetails = "TEST BANK — NOT FOR PAYMENT";
      const { settings } = await (await page.request.get(base + "/api/studio")).json();
      assert.ok((await page.request.put(base + "/api/settings", { data: { ...settings, phone, bankDetails } })).ok());
      const name = "TEST Paid cancellation";
      let date, time;
      for (let offset = 62; offset < 69 && !time; offset++) {
        date = addDays(publicData.today, offset);
        const { slots } = await (await page.request.get(
          `${base}/api/availability?service=${service.id}&date=${date}`,
        )).json();
        time = slots[0];
      }
      assert.ok(time, "No available time for cancellation fixture");
      const booking = await page.request.post(base + "/api/bookings", { data: {
        service_id: service.id, quoted_price: service.price, name, phone, date, time,
      } });
      assert.ok(booking.ok());
      const { id } = await booking.json();
      const invoice = await page.request.post(base + "/api/invoices", { data: {
        booking_id: id, client: name, phone, description: service.name,
        amount: service.price, paid: 100000, date: publicData.today, due: date,
      } });
      assert.ok(invoice.ok());
      const db = new DatabaseSync(join(dir, "studio.sqlite"));
      try {
        assert.equal(db.prepare("UPDATE bookings SET created_at=datetime('now','-25 hours') WHERE id=? AND status='pending'").run(id).changes, 1);
      } finally {
        db.close();
      }
      const pending = await (await page.request.get(base + "/api/studio")).json();
      assert.equal(pending.bookings.find(b => b.id === id).status, "pending");
      assert.ok((await page.request.patch(`${base}/api/bookings/${id}`, {data:{status:"cancelled"}})).ok());
      await page.goto(base + "/studio?lang=en");
      await page.getByRole("button", { name: /^Bookings/ }).click();
      const row = page.locator(".booking-row").filter({ hasText: name });
      await row.getByText("Cancelled", { exact: true }).waitFor();
      await row.getByRole("button", { name: "View invoice", exact: true }).click();
      const main = page.getByRole("main");
      assert.ok(await main.getByRole("button", { name: "Correct entry" }).isVisible());
      assert.equal(await main.locator(".payment-form").count(), 0);
      await main.getByRole("button", { name: "Preview client invoice" }).click();
      const paper = main.locator(".invoice-paper");
      await paper.getByText("Cancelled", { exact: true }).waitFor();
      const text = await paper.innerText();
      assert.match(text, /Please do not make a payment for this invoice\./);
      assert.ok(!text.includes(bankDetails));
      assert.doesNotMatch(text, /^Due |Balance due|Payment details/im);
      assert.match(text, /Payment history[\s\S]+Rp\s*100[.,]000/);
      await saveShot(page, "studio-cancelled-invoice", { fullPage: true });
      await main.getByRole("button", { name: "Back to invoice details" }).click();
      const correct = main.getByRole("button", { name: "Correct entry" });
      await correct.click();
      const dialog = page.getByRole("dialog", { name: "Correct payment" });
      assert.match(await dialog.innerText(), /not a refund/);
      assert.match(await dialog.innerText(), /can’t record a replacement payment after cancellation/);
      await dialog.getByRole("button", { name: "Keep payment" }).click();
      assert.ok(await correct.evaluate((node) => node === document.activeElement));
      await correct.click();
      const reason = dialog.getByLabel("Correction reason");
      await reason.fill("x");
      const submit = dialog.getByRole("button", { name: "Void payment entry" });
      await submit.click();
      await dialog.getByRole("alert").getByText("Please explain the correction.").waitFor();
      await reason.fill("Synthetic duplicate");
      await submit.click();
      await dialog.waitFor({ state: "hidden" });
      await main.getByText("Corrected / voided", { exact: false }).waitFor();
      await page.getByText("Payment entry voided.", { exact: true }).waitFor();
      assert.equal(await main.locator(".payment-form").count(), 0);
    } finally {
      await page.context().close();
    }
  });
});

test("mobile Studio issues an itemized collaboration invoice as a single printable page", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, setupKey, password } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.route("**/*", (route) => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  assert.ok((await page.request.post(base + "/api/setup", { data: { password, setupKey } })).ok());
  assert.ok((await page.request.patch(base + "/api/settings", {
    data: { openDays: [0, 1, 2, 3, 4, 5, 6], phone: "+6200000000", email: "studio@example.test", bankDetails: "TEST BANK\nTEST Account" },
  })).ok());
  const { today } = await (await page.request.get(base + "/api/studio")).json();
  await page.goto(base + "/studio?section=invoices");
  await page.getByRole("button", { name: "New invoice" }).click();
  const form = page.getByRole("dialog");
  await form.getByRole("button", { name: "Kolaborasi" }).click();
  await form.getByLabel("Billed to").fill("TEST Agency");
  await form.getByLabel("Brand").fill("TEST Beauty");
  await form.getByLabel("Campaign").fill("TEST Campaign");
  await form.locator("summary").click();
  await form.getByLabel("Billing address").fill("TEST address, Jakarta");
  const issuerAddress = form.getByLabel("Issuer address");
  assert.equal(await issuerAddress.inputValue(), "");
  await issuerAddress.fill("Jl. Studio Contoh No. 8\nJakarta Selatan");
  await form.getByLabel("PO number").fill("TEST-PO");
  await form.getByLabel("Package and included services").fill("Makeup Only");
  await form.getByLabel("Fee (").fill("700000");
  await form.getByRole("button", { name: "Tambah item" }).click();
  await form.getByLabel("Item 2", { exact: true }).fill("1 video + 30 days of ad rights");
  await form.getByLabel("Fee (").last().fill("500000");
  await form.getByLabel("Apply an agreed deduction").check();
  await form.getByLabel("Deduction reason").fill("TEST deduction");
  await form.getByLabel("Deduction (").fill("100000");
  await form.getByLabel("Payment terms").fill("Payment by bank transfer.");
  await form.getByLabel("Posting deadline").fill(today);
  await form.getByLabel("Reserve shoot time").check();
  await form.getByLabel("Shoot date").fill(addDays(today, 2));
  await form.getByLabel("Start time").fill("10:00");
  await form.getByLabel("End time").fill("11:30");
  await form.getByLabel("Due date").fill(addDays(today, 30));
  if (evidenceDir) await form.locator(".collaboration-item").last().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await saveShot(page, "collaboration-form");
  assert.ok(await form.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await form.getByRole("button", { name: "Create invoice" }).click();
  await page.getByRole("button", { name: "Edit shoot time" }).waitFor();
  await page.getByText(/10:00–11:30/).first().waitFor();
  const { invoices } = await (await page.request.get(base + "/api/studio")).json();
  assert.equal(invoices.length, 1);
  assert.equal(invoices[0].amount, 1100000);
  await page.goto(base + "/invoice/" + invoices[0].token);
  const paper = page.locator(".invoice-paper");
  await paper.waitFor();
  const text = await paper.innerText();
  for (const value of ["TEST Agency", "TEST Beauty", "TEST-PO", "Makeup Only", "TEST deduction", "1.100.000"])
    assert.ok(text.includes(value), text);
  assert.doesNotMatch(text, /ya kak|H-7|booking|10:00|11:30/i);
  assert.equal(await paper.locator(".invoice-item").count(), 2);
  const issuer = paper.locator(".invoice-address > div").nth(1);
  assert.match(await issuer.innerText(), /byriendiaa\s+Jl\. Studio Contoh No\. 8\s+Jakarta Selatan/);
  assert.match(text, /Ketentuan pembayaran\s+Payment by bank transfer\./);
  assert.ok(text.includes("Terima kasih atas kepercayaan dan kerja samanya."));
  assert.equal(await page.locator(".public-invoice-actions").count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await saveShot(page, "collaboration-mobile", { fullPage: true });
  await page.setViewportSize({ width: 1280, height: 920 });
  await page.emulateMedia({ media: "print" });
  await saveShot(page, "collaboration-invoice", { fullPage: true });
  const pdf = await page.pdf({ format: "A4", printBackground: true });
  assert.equal(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length, 1);
  await page.goto(base + "/invoice/" + invoices[0].token + "?lang=en");
  await paper.getByText("Thank you for your trust and collaboration.", { exact: false }).waitFor();
  assert.deepEqual(await paper.locator(".invoice-address .invoice-meta-label").allTextContents(), ["Billed To", "Billed By"]);
  assert.match(await paper.innerText(), /Payment terms\s+Payment by bank transfer\./);
});

test("Studio creates a brand receipt with tax references and a masked client copy", {
  skip: !chrome && !process.env.CI, timeout: 35000,
}, async (t) => {
  const { base, setupKey, password, publicData } = await startStudio(t);
  const browser = await chromium.launch({ executablePath:chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport:{ width:390, height:844 }, reducedMotion:"reduce" });
  page.setDefaultTimeout(7000);
  assert.ok((await page.request.post(base+"/api/setup",{ data:{ setupKey,password } })).ok());
  await page.goto(base+"/studio?section=invoices");
  await page.getByRole("button",{ name:"New invoice" }).click();
  const form = page.getByRole("dialog");
  await form.getByRole("button",{ name:"Kolaborasi" }).click();
  await form.getByLabel("Billed to").fill("TEST Company");
  assert.equal(await form.getByLabel("Billed By").inputValue(), "byriendiaa");
  await form.getByLabel("Billed By").fill("TEST Legal Provider");
  await form.getByLabel("Brand").fill("TEST Brand");
  await form.getByLabel("NPWP, PPN").check();
  await form.getByLabel("Issuer NPWP").fill("0012345678901234");
  await form.getByLabel("Add PPN").check();
  await form.getByLabel("Tax base / DPP").fill("2750000");
  await form.getByLabel("PPN (IDR)").fill("330000");
  await form.getByLabel("PPh 21 (2.5%)").check();
  await form.getByLabel("Package and included services").fill("TEST shoot");
  await form.getByLabel("Bruto per unit").fill("3000000");
  await form.getByLabel("Due date").fill(addDays(publicData.today,30));
  assert.match(await form.locator(".invoice-total").last().innerText(), /3\.255\.000/);
  await form.getByRole("button",{ name:"Create invoice" }).click();
  await page.getByLabel("Record payment").fill("3255000");
  await page.getByRole("button",{ name:"Record payment", exact:true }).click();
  await page.getByText("Faktur Pajak & Bukti Potong").click();
  await page.getByLabel("Bukti Potong number").fill("TEST-BP-123");
  await page.getByLabel("Bukti Potong date").fill(publicData.today);
  await page.getByRole("button",{ name:"Save tax references" }).click();
  await page.getByText("Tax references updated").first().waitFor();
  await page.getByLabel("PDF language").selectOption("id");
  const download = page.waitForEvent("download");
  await page.locator(".bill-documents").getByText("Final receipt").click();
  const pdf = await PDFDocument.load(await readFile(await (await download).path()));
  assert.match(pdf.getTitle(),/^Kuitansi pelunasan RCP-/);
  assert.equal(pdf.getPageCount(),1);
  const { invoices } = await (await page.request.get(base+"/api/studio")).json();
  await page.goto(`${base}/invoice/${invoices[0].token}?lang=id`);
  const text = await page.locator(".invoice-paper").innerText();
  assert.match(text, /Ditagihkan kepada\s+TEST Company[\s\S]*Ditagihkan oleh\s+TEST Legal Provider/);
  assert.match(text, /NPWP: \*+ \*+ \*+ 1234/);
  assert.match(text, /TEST-BP-123/);
  assert.match(text, /PPN[\s\S]+330\.000[\s\S]+75\.000[\s\S]+3\.255\.000/);
  assert.doesNotMatch(text, /0012345678901234/);
});

test("Studio edits an unpaid PPh 21 invoice and warns before deleting a paid invoice", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, setupKey, password } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  await page.route("**/*", (route) => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  assert.ok((await page.request.post(base + "/api/setup", { data: { password, setupKey } })).ok());
  assert.ok((await page.request.patch(base + "/api/settings", {
    data: { phone: "+6200000000", email: "studio@example.test", bankDetails: "TEST BANK\nTEST Account" },
  })).ok());
  const read = async () => (await page.request.get(base + "/api/studio")).json();
  const { today, settings, services } = await read();
  let shootDate = addDays(today, 1);
  while (!settings.openDays.includes(new Date(shootDate).getUTCDay())) shootDate = addDays(shootDate, 1);
  const service = services.find((item) => item.active && item.duration <= 120);
  const { slots } = await (await page.request.get(base + `/api/availability?service=${service.id}&date=${shootDate}`)).json();
  const shoot = { date: shootDate, start: slots[0], end: slots[2] };
  const created = await page.request.post(base + "/api/invoices", { data: {
    client: "TEST Editable Agency", date: today, due: addDays(today, 30),
    shoot,
    collaboration: { brand: "TEST Beauty", items: [{ description: "TEST video", amount: 100000 }] },
  } });
  assert.ok(created.ok());
  const { id } = await created.json();
  await page.goto(base + "/studio?section=invoices");
  await page.getByRole("button", { name: "View invoice for TEST Editable Agency" }).click();
  await page.getByRole("button", { name: "Edit invoice", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit invoice" });
  assert.equal(await editor.getByLabel("Billed to").inputValue(), "TEST Editable Agency");
  await editor.getByLabel("Judul kolom jumlah").fill("Quantity Video");
  const description = "TEST video\n\n" + "TEST terms for recording.\n".repeat(15).trimEnd();
  await editor.getByLabel("Package and included services").fill(description);
  const pph21 = editor.getByRole("checkbox", { name: "PPh 21 (2.5%)" });
  const pphMode = editor.getByLabel("Cara input PPh 21");
  const quantity = editor.getByLabel("Jumlah item 1");
  const net = editor.getByRole("textbox", { name: "Neto per item (IDR)" });
  const save = async () => {
    const [saved] = await Promise.all([
      page.waitForResponse((response) => response.url() === base + "/api/invoices/" + id && response.request().method() === "PATCH"),
      editor.getByRole("button", { name: "Save changes" }).click(),
    ]);
    assert.ok(saved.ok(), await saved.text());
    await editor.waitFor({ state: "hidden" });
  };
  await quantity.fill("2");
  await pph21.check();
  await editor.getByLabel("Cara input PPh 21").selectOption("net");
  await pph21.uncheck();
  assert.equal((await editor.getByRole("textbox", { name: "Fee (IDR)" }).inputValue()).replace(/\D/g, ""), "100000");
  await pph21.check();
  await editor.getByLabel("Cara input PPh 21").selectOption("net");
  await net.focus();
  await net.fill("1300000");
  await pph21.uncheck();
  const grossLine = editor.getByRole("textbox", { name: "Bruto per item (IDR)" });
  assert.equal((await grossLine.inputValue()).replace(/\D/g, ""), "1333333");
  await save();
  const grossInvoice = (await read()).invoices.find((i) => i.id === id);
  assert.equal(grossInvoice.amount, 1333333);
  assert.equal(grossInvoice.collaboration.items[0].quantity, 2);
  assert.equal(grossInvoice.collaboration.deduction, null);
  await page.getByRole("button", { name: "Edit invoice", exact: true }).click();
  assert.equal((await grossLine.inputValue()).replace(/\D/g, ""), "1333333");
  await quantity.fill("3");
  await pph21.check();
  await pphMode.selectOption("net");
  assert.equal((await net.inputValue()).replace(/\D/g, ""), "1300000");
  await pphMode.selectOption({ label: "Bruto" });
  assert.equal((await grossLine.inputValue()).replace(/\D/g, ""), "1333333");
  await save();
  const taxed = (await read()).invoices.find((i) => i.id === id);
  assert.equal(taxed.amount, 1300000);
  assert.equal(taxed.collaboration.deduction.amount, 33333);
  assert.deepEqual(taxed.collaboration.items[0], {
    description, quantity: 3, grossLineAmount: 1333333, amount: 1333333,
  });
  await page.getByRole("button", { name: "Edit invoice", exact: true }).click();
  assert.equal(await pphMode.inputValue(), "gross");
  assert.equal((await grossLine.inputValue()).replace(/\D/g, ""), "1333333");
  await quantity.fill("1");
  await pph21.check();
  await editor.getByLabel("Cara input PPh 21").selectOption("net");
  await net.focus();
  await net.fill("1300000");
  await save();
  const invoice = (await read()).invoices.find((i) => i.id === id);
  await page.getByRole("button", { name: "Preview client invoice" }).click();
  const paper = page.locator(".invoice-paper");
  await paper.getByRole("columnheader", { name: "Quantity Video" }).waitFor();
  assert.match(await paper.innerText(), /1\.333\.333[\s\S]*PPh 21 \(2\.5%\)[\s\S]*33\.333[\s\S]*1\.300\.000/);
  const cell = paper.locator(".invoice-item td").first();
  assert.equal(await cell.innerText(), description);
  assert.equal(await cell.evaluate((element) => getComputedStyle(element).whiteSpace), "pre-wrap");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.goto(base + "/invoice/" + invoice.token);
  await paper.getByRole("columnheader", { name: "Quantity Video" }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await saveShot(page, "invoice-pph21-mobile", { fullPage: true, animations: "disabled" });
  assert.ok((await page.request.patch(base + "/api/invoices/" + id + "/payment", { data: { amount: 100000 } })).ok());
  await page.goto(base + "/studio?section=invoices");
  await page.getByRole("button", { name: "View invoice for TEST Editable Agency" }).click();
  assert.equal(await page.getByRole("button", { name: "Edit invoice", exact: true }).count(), 0);
  const remove = page.getByRole("button", { name: "Delete invoice" });
  await remove.click();
  const warning = page.getByRole("dialog", { name: "Delete invoice?" });
  const deleteButton = warning.getByRole("button", { name: "Delete invoice" });
  assert.match(await warning.innerText(), /can’t undo this.*No refund will be issued/s);
  const confirm = warning.getByLabel("Type DELETE to confirm");
  await confirm.fill("DELETE");
  await warning.getByRole("button", { name: "Keep invoice" }).click();
  await warning.waitFor({ state: "hidden" });
  await remove.click();
  assert.equal(await confirm.inputValue(), "");
  await confirm.fill("delete");
  assert.ok(await deleteButton.isDisabled());
  await confirm.fill("DELETE");
  assert.ok(await deleteButton.isEnabled());
  await saveShot(page, "invoice-delete-warning-mobile", { animations: "disabled" });
  await deleteButton.click();
  await warning.waitFor({ state: "hidden" });
  const state = await read();
  assert.ok(!state.invoices.some((i) => i.id === id));
  assert.ok(state.payments.some((payment) => payment.invoice_id === id && payment.amount === 100000));
  assert.equal((await page.request.get(base + "/api/invoice/" + invoice.token)).status(), 404);
  await tapSection(page, "Calendar");
  if (shootDate.slice(0, 7) !== today.slice(0, 7)) await page.getByRole("button", { name: "Next month" }).click();
  const calendar = page.locator(".calendar-grid");
  await calendar.getByRole("button", { name: /, Shoot$/ }).click();
  const agenda = page.getByRole("region", { name: "Day agenda" });
  const retained = agenda.getByText("Shoot · TEST Beauty", { exact: true });
  await retained.waitFor();
  page.once("dialog", (dialog) => dialog.accept());
  await agenda.getByRole("button", { name: "Release shoot time" }).click();
  await retained.waitFor({ state: "hidden" });
  assert.equal(await calendar.getByRole("button", { name: /, Shoot$/ }).count(), 0);
});

test("Studio corrects and voids a deleted invoice payment from its booking details", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, setupKey, password, publicData: { today, services, settings } } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  await page.route("**/*", (route) => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  assert.ok((await page.request.post(base + "/api/setup", { data: { setupKey, password } })).ok());
  assert.ok((await page.request.patch(base + "/api/settings", { data: {
    phone: "+620000000000", email: "studio@example.test", bankDetails: "TEST Bank",
  } })).ok());
  const service = services.find((item) => item.active);
  let date = addDays(today, 14);
  while (!settings.openDays.includes(new Date(date).getUTCDay())) date = addDays(date, 1);
  const { slots } = await (await page.request.get(base + `/api/availability?service=${service.id}&date=${date}`)).json();
  const name = "TEST Booking Payment";
  const booked = await page.request.post(base + "/api/bookings", { data: {
    name, date, time: slots[0], service_id: service.id, quoted_price: service.price,
    phone: "+620000000000", address: "TEST Studio",
  } });
  assert.ok(booked.ok(), await booked.text());
  const { id: booking_id } = await booked.json();
  const created = await page.request.post(base + "/api/invoices", { data: {
    booking_id, client: name, description: "TEST makeup", amount: 500000, date: today, due: today,
  } });
  assert.ok(created.ok(), await created.text());
  const { id } = await created.json();
  const read = async () => (await page.request.get(base + "/api/studio")).json();
  const token = (await read()).invoices.find((i) => i.id === id).token;
  assert.ok((await page.request.patch(base + "/api/invoices/" + id + "/payment", { data: { amount: 100000 } })).ok());
  assert.ok((await page.request.delete(base + "/api/invoices/" + id, { data: {
    expectedPaid: 100000, expectedPaymentCount: 1, confirmation: "DELETE",
  } })).ok());
  await page.goto(base + "/studio?section=bookings");
  const row = page.locator(".booking-row").filter({ hasText: name });
  assert.equal(await row.getByRole("button", { name: "Correct entry" }).count(), 0);
  await row.getByRole("button", { name: "View payment history" }).click();
  const detail = page.getByRole("region", { name: "Booking details" });
  const correct = detail.getByRole("button", { name: "Correct entry" });
  await correct.click();
  const dialog = page.getByRole("dialog", { name: "Correct payment" });
  const corrected = dialog.getByLabel("Corrected amount");
  await corrected.focus();
  await corrected.fill("75000");
  const correctedDate = addDays(today, -1);
  await dialog.getByLabel("Corrected payment date").fill(correctedDate);
  await dialog.getByLabel("Correction reason").fill("TEST wrong amount and date");
  await dialog.getByRole("button", { name: "Correct payment" }).click();
  await dialog.waitFor({ state: "hidden" });
  await detail.getByText("TEST wrong amount and date").waitFor();
  const replacement = (await read()).payments.find((p) => p.invoice_id === id);
  assert.deepEqual([replacement.amount, replacement.date], [75000, correctedDate]);
  await correct.click();
  await dialog.getByLabel("Payment action").selectOption("void");
  await dialog.getByRole("button", { name: "Void payment entry" }).waitFor();
  await dialog.getByRole("button", { name: "Keep payment" }).click();
  assert.ok((await page.request.patch(base + "/api/bookings/" + booking_id, { data: { status: "cancelled" } })).ok());
  await page.reload();
  await row.getByRole("button", { name: "View payment history" }).click();
  await correct.click();
  await dialog.getByText(/can only be voided/).waitFor();
  assert.equal(await dialog.getByLabel("Payment action").count(), 0);
  assert.equal(await corrected.count(), 0);
  await dialog.getByLabel("Correction reason").fill("TEST duplicate payment");
  await dialog.getByRole("button", { name: "Void payment entry" }).click();
  await dialog.waitFor({ state: "hidden" });
  await detail.getByText("TEST duplicate payment").waitFor();
  assert.equal(await correct.count(), 0);
  assert.ok(!(await read()).payments.some((p) => p.invoice_id === id));
  assert.equal((await page.request.get(base + "/api/invoice/" + token)).status(), 404);
});

test("Studio cancels a standalone invoice without a booking or schedule action", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, setupKey, password } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.route("**/*", (route) => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  assert.ok((await page.request.post(base + "/api/setup", { data: { password, setupKey } })).ok());
  assert.ok((await page.request.patch(base + "/api/settings", { data: { bankDetails: "TEST BANK" } })).ok());
  const studio = async () => (await page.request.get(base + "/api/studio")).json();
  const { today } = await studio();
  const data = { client: "TEST Standalone", description: "Makeup", amount: 500000, date: today, due: today };
  assert.ok((await page.request.post(base + "/api/invoices", { data })).ok());
  const [invoice] = (await studio()).invoices;
  await page.goto(base + "/studio?section=invoices");
  await page.getByRole("button", { name: "View invoice for TEST Standalone" }).click();
  const detail = page.locator(".owner-invoice");
  await detail.getByRole("heading", { name: "Invoice details." }).waitFor();
  const cancel = detail.getByRole("group", { name: "Invoice actions" }).getByRole("button", { name: "Cancel invoice" });
  assert.ok(await cancel.isVisible());
  await saveShot(page, "standalone-actions-mobile");
  await cancel.click();
  const dialog = page.getByRole("dialog", { name: "Cancel invoice?" });
  await dialog.getByText(/You can’t undo this/).waitFor();
  assert.equal(await dialog.getByRole("checkbox").count(), 0);
  assert.ok((await dialog.innerText()).includes(invoice.id));
  await dialog.getByRole("button", { name: "Keep invoice" }).click();
  assert.ok(await cancel.evaluate((el) => el === document.activeElement));
  await cancel.click();
  await saveShot(page, "standalone-confirm-mobile", { animations: "disabled" });
  await dialog.getByRole("button", { name: "Cancel invoice" }).click();
  await detail.getByText("Cancelled", { exact: true }).waitFor();
  assert.doesNotMatch(await detail.innerText(), /Record payment|Balance due|WhatsApp|Cancel invoice|Edit booking/);
  await saveShot(page, "standalone-cancelled-mobile");
  await page.setViewportSize({ width: 1280, height: 920 });
  await detail.getByRole("button", { name: "Preview client invoice" }).click();
  const paper = page.locator(".invoice-paper");
  await paper.getByText(/This invoice has been cancelled/).waitFor();
  await page.goto(base + "/invoice/" + invoice.token + "?lang=en");
  await paper.getByText(/This invoice has been cancelled/).waitFor();
  assert.doesNotMatch(await paper.innerText(), /TEST BANK|Balance due|Due |booking/i);
  await saveShot(page, "standalone-client-desktop");
  assert.ok((await page.request.post(base + "/api/invoices", {
    data: { ...data, client: "TEST Paid", paid: data.amount },
  })).ok());
  await page.goto(base + "/studio?section=invoices");
  await page.getByRole("button", { name: "View invoice for TEST Paid" }).click();
  assert.ok(await cancel.isDisabled());
  assert.match(await detail.innerText(), /can’t cancel an invoice with a recorded payment/);
});

test("Studio cancels a collaboration invoice without asking the client to pay", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, setupKey, password } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.route("**/*", (route) => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  assert.ok((await page.request.post(base + "/api/setup", { data: { password, setupKey } })).ok());
  assert.ok((await page.request.patch(base + "/api/settings", {
    data: { openDays: [0, 1, 2, 3, 4, 5, 6], bankDetails: "TEST BANK" },
  })).ok());
  const studio = async () => (await page.request.get(base + "/api/studio")).json();
  const { today } = await studio();
  const shoot = { date: addDays(today, 2), start: "10:00", end: "11:30" };
  const data = {
    client: "TEST Agency", date: today, due: today, posting_date: today, shoot,
    collaboration: { brand: "TEST Beauty", paymentTerms: "Pay by transfer", items: [{ description: "Video", amount: 700000 }] },
  };
  assert.ok((await page.request.post(base + "/api/invoices", { data })).ok());
  const [invoice] = (await studio()).invoices;
  await page.goto(base + "/studio?section=invoices");
  await page.getByRole("button", { name: "View invoice for TEST Agency" }).click();
  const cancel = page.getByRole("group", { name: "Invoice actions" }).getByRole("button", { name: "Cancel invoice" });
  await cancel.waitFor();
  await saveShot(page, "invoice-actions-mobile");
  await cancel.click();
  const dialog = page.getByRole("dialog", { name: "Cancel invoice?" });
  const release = dialog.getByRole("checkbox", { name: /Release the shoot.*remove the posting deadline/ });
  assert.equal(await release.isChecked(), false);
  await release.check();
  await dialog.getByRole("button", { name: "Keep invoice" }).click();
  assert.ok(await cancel.evaluate((el) => el === document.activeElement));
  await cancel.click();
  assert.equal(await release.isChecked(), false);
  assert.match(await dialog.innerText(), /TEST Beauty · Keep schedule/);
  assert.match(await dialog.innerText(), /10:00–11:30/);
  await saveShot(page, "cancel-invoice-mobile", { animations: "disabled" });
  await release.check();
  assert.match(await dialog.innerText(), /TEST Beauty · Release schedule/);
  await dialog.getByRole("button", { name: "Cancel invoice" }).click();
  const detail = page.locator(".owner-invoice");
  await detail.getByText("Cancelled", { exact: true }).waitFor();
  assert.doesNotMatch(await detail.innerText(), /Record payment|Balance due|WhatsApp|Cancel invoice|Post by|10:00|Reserve shoot/);
  await saveShot(page, "cancelled-invoice-mobile");
  await detail.getByRole("button", { name: "Back to Invoices" }).click();
  const filters = page.getByRole("group", { name: "Invoice status" });
  await filters.getByRole("button", { name: "Unpaid" }).click();
  await page.getByText("No matching invoices", { exact: true }).waitFor();
  await filters.getByRole("button", { name: "Cancelled" }).click();
  await page.getByRole("button", { name: "View invoice for TEST Agency" }).waitFor();
  assert.doesNotMatch(await page.locator(".invoice-mobile").innerText(), /Balance due|Due /);
  assert.match(await page.locator(".invoice-summary").innerText(), /\b0 outstanding/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.setViewportSize({ width: 1280, height: 920 });
  await page.locator(".invoice-desktop").getByText("Cancelled", { exact: true }).waitFor();
  await saveShot(page, "cancelled-invoice-desktop");
  await page.goto(base + "/invoice/" + invoice.token);
  const paper = page.locator(".invoice-paper");
  await paper.getByText(/Invoice ini sudah dibatalkan/).waitFor();
  await page.goto(base + "/invoice/" + invoice.token + "?lang=en");
  await paper.getByText(/This invoice has been cancelled/).waitFor();
  await page.emulateMedia({ media: "print" });
  assert.ok(await paper.getByText(/This invoice has been cancelled/).isVisible());
  assert.doesNotMatch(await paper.innerText(), /TEST BANK|Pay by transfer|Total payable|Balance due|Due |booking/i);
  const pdf = await page.pdf({ format: "A4", printBackground: true });
  assert.equal(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length, 1);
  await page.emulateMedia({ media: "screen" });
  assert.ok((await page.request.post(base + "/api/invoices", {
    data: { ...data, client: "TEST Deposit", paid: 50000 },
  })).ok());
  await page.goto(base + "/studio?section=invoices");
  await page.getByRole("button", { name: "View invoice for TEST Deposit" }).click();
  await cancel.waitFor();
  assert.ok(await cancel.isDisabled());
  assert.match(await detail.innerText(), /can’t cancel an invoice with a recorded payment/);
});

test("Today records a deposit, prepares the updated invoice draft and keeps the appointment in place", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, dir, setupKey, password, publicData } = await startStudio(t);
  const db = new DatabaseSync(join(dir, "studio.sqlite"));
  const insert = db.prepare(`
    INSERT INTO bookings (id, service_id, service_name, price, duration, date, time, ready_by,
      name, phone, email, notes, address, status, token)
    VALUES (?, ?, ?, 600000, 60, ?, ?, ?, ?, '+6280000000001', '', '', 'Jalan Contoh 15', 'confirmed', ?)
  `);
  const { today, services } = publicData;
  for (let i = 0; i < 6; i++) {
    const start = offsetBookingTime("09:00", i * 75);
    insert.run("BK-" + i, services[0].id, services[0].name, today,
      start, offsetBookingTime(start, 60),
      "Sample " + i, "sample-token-" + i);
  }
  db.exec("UPDATE bookings SET status='pending' WHERE id='BK-0'");
  db.close();
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: publicData.settings.timezone,
  });
  await page.context().route("**/*", (route) =>
    route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  await page.addInitScript(() => {
    window.open = (url) => { window.draft = url; return {}; };
  });
  assert.ok((await page.request.post(base + "/api/setup", { data: { setupKey, password } })).ok());
  assert.ok((await page.request.patch(base + "/api/settings", { data: {
    phone: "+6280000000002", bankDetails: "Sample bank",
  } })).ok());
  assert.ok((await page.request.post(base + "/api/invoices", { data: {
    booking_id: "BK-4", client: "Sample 4", phone: "+6280000000001",
    description: services[0].name, amount: 600000, date: today,
  } })).ok());
  await page.goto(base + "/studio?section=today");
  await page.getByRole("button", { name: "Payments for Sample 0" }).tap();
  const pending = page.getByRole("dialog", { name: "Payments for Sample 0" });
  await pending.getByRole("button", { name: "Review booking" }).tap();
  await page.getByRole("region", { name: "Booking details" }).getByRole("button", { name: "Confirm", exact: true }).waitFor();
  await tapSection(page, "Today");
  const trigger = page.getByRole("button", { name: "Payments for Sample 4" });
  await trigger.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const top = await page.evaluate(() => scrollY);
  assert.ok(top > 0);
  await saveShot(page, "today-schedule");
  await trigger.tap();
  const sheet = page.getByRole("dialog", { name: "Payments for Sample 4" });
  await sheet.getByLabel("Record payment").fill("100,50");
  const invalid = sheet.locator('[aria-invalid="true"]');
  assert.equal(await invalid.getAttribute("aria-describedby"), await sheet.getByRole("alert").getAttribute("id"));
  assert.ok(await invalid.evaluate((node) => {
    const css = getComputedStyle(node);
    return css.fontSize === "16px" && css.borderColor === getComputedStyle(document.getElementById(node.getAttribute("aria-describedby"))).color;
  }));
  await saveShot(page, "studio-invalid-payment", { animations: "disabled" });
  await sheet.getByLabel("Record payment").fill("300000");
  await sheet.getByLabel("Payment date").fill(addDays(today, -1));
  await saveShot(page, "today-deposit", { animations: "disabled" });
  await sheet.getByRole("button", { name: "Record payment" }).click();
  await sheet.getByText("Payment recorded.", { exact: true }).waitFor();
  assert.deepEqual((await sheet.locator("dd").allTextContents()).map((x) => x.replace(/\s/g, "")), ["Rp300.000", "Rp300.000"]);
  await saveShot(page, "today-invoice", { animations: "disabled" });
  const shared = page.waitForResponse((r) => r.url().endsWith("/share"));
  await sheet.getByRole("button", { name: "Open invoice in WhatsApp" }).click();
  assert.ok((await shared).ok());
  const draft = new URL(await page.evaluate(() => window.draft));
  assert.equal(draft.origin + draft.pathname, "https://wa.me/6280000000001");
  const message = draft.searchParams.get("text");
  assert.match(message, /Sudah dibayar:.*300\.000/);
  assert.match(message, /Sisa tagihan:.*300\.000/);
  const { invoices, payments } = await (await page.request.get(base + "/api/studio")).json();
  assert.ok(message.includes(base + "/invoice/" + invoices[0].token));
  assert.deepEqual(payments.map((p) => p.amount), [300000]);
  assert.equal(payments[0].date, addDays(today, -1));
  await sheet.getByRole("button", { name: "Record another payment" }).tap();
  assert.equal(await sheet.getByLabel("Payment date").inputValue(), today);
  await sheet.getByRole("button", { name: "Done" }).tap();
  await sheet.waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => scrollY), top);
  assert.ok(await trigger.evaluate((node) => document.activeElement === node));
  await tapSection(page, "Calendar");
  const agenda = page.getByRole("region", { name: "Day agenda" });
  await agenda.getByText("Sample 4", { exact: true }).click();
  await agenda.locator(".booking-row").filter({ hasText: "Sample 4" })
    .getByRole("button", { name: "Edit booking" }).click();
  const editor = page.getByRole("dialog", { name: "Edit booking" });
  const schedule = editor.getByRole("region", { name: "Schedule check" });
  assert.doesNotMatch(await schedule.innerText(), /Conflict:/);
  await editor.getByLabel("Ready by").fill("15:30");
  assert.match(await schedule.innerText(), /Original[\s\S]*14:00–15:00[\s\S]*Proposed[\s\S]*14:00–15:30/);
  assert.match(await schedule.innerText(), /Conflict: Sample 5 · 15:15–16:15/);
  await schedule.scrollIntoViewIfNeeded();
  await saveShot(page, "studio-conflict");
  const proposal = await schedule.locator("dl").innerText();
  await schedule.locator("summary").tap();
  const selected = schedule.locator("button[data-selected]");
  await selected.waitFor();
  assert.equal(await selected.getAttribute("aria-current"), "date");
  const style = await selected.evaluate((node) => {
    const css = getComputedStyle(node);
    return [css.fontFamily, css.getPropertyValue("--font-family-heading"), css.fontSize,
      css.textDecorationLine, css.borderStyle];
  });
  assert.match(style[0], /Neue Montreal/);
  assert.match(style[1], /Neue Montreal/);
  assert.deepEqual(style.slice(2), ["16px", "underline", "solid"]);
  await schedule.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const step = Number(today.slice(-2)) > 25 ? -1 : 1;
  const arrow = step > 0 ? "ArrowRight" : "ArrowLeft";
  await selected.press(arrow);
  await page.keyboard.press("Enter");
  await page.keyboard.press(arrow);
  assert.equal(await selected.getAttribute("data-date"), addDays(today, step));
  const focused = schedule.locator("button:focus-visible");
  assert.equal(await focused.getAttribute("data-date"), addDays(today, step * 2));
  assert.ok(await focused.evaluate((node) => {
    const css = getComputedStyle(node);
    return css.outlineStyle === "solid" && css.outlineColor !== css.backgroundColor;
  }));
  assert.equal(await schedule.locator("dl").innerText(), proposal);
  assert.match(await schedule.innerText(), /Conflict: Sample 5/);
  await saveShot(page, "studio-schedule-browser", { animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 700 });
  assert.ok(await schedule.locator("details").evaluate((node) => node.scrollWidth <= node.clientWidth));
  const current = schedule.locator('button[aria-current="date"]');
  assert.ok(await current.evaluate((node) => node.offsetWidth >= 32 && node.offsetHeight >= 32));
  await current.tap();
  assert.equal(await selected.getAttribute("data-date"), today);
  assert.equal(await schedule.locator("dl").innerText(), proposal);
  assert.ok(await editor.getByRole("button", { name: "Close dialog" }).evaluate((node) =>
    node.offsetWidth >= 44 && node.offsetHeight >= 44));
});

test("Studio can reveal a sign-in password, switch booking views and save an expense across widths", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, setupKey, password, publicData: { today } } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const phone = { width: 390, height: 844 };
  const page = await browser.newPage({ viewport: phone, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  await page.route("**/*", (route) =>
    route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  assert.ok((await page.request.post(base + "/api/setup", { data: { setupKey, password } })).ok());
  assert.ok((await page.request.post(base + "/api/logout", { data: {} })).ok());
  await page.goto(base + "/studio?section=bookings");
  const input = page.getByLabel("Studio password");
  await input.fill("Sample only");
  assert.equal(await input.getAttribute("type"), "password");
  await saveShot(page, "studio-password");
  await page.getByRole("button", { name: "Show password" }).tap();
  assert.equal(await input.getAttribute("type"), "text");
  assert.equal(await input.inputValue(), "Sample only");
  await page.getByRole("button", { name: "Hide password" }).press("Enter");
  assert.equal(await input.getAttribute("type"), "password");
  await input.fill(password);
  await page.getByRole("button", { name: "Open my studio" }).tap();

  const views = page.getByRole("group", { name: "Bookings view" });
  const indicator = () => views.evaluate((node) => getComputedStyle(node, "::after").transform);
  const listPosition = await indicator();
  const month = views.getByRole("button", { name: "Month" });
  await month.tap();
  assert.equal(await month.getAttribute("aria-pressed"), "true");
  assert.notEqual(await indicator(), listPosition);
  await saveShot(page, "studio-bookings-month");
  await views.getByRole("button", { name: "List" }).tap();
  assert.equal(await indicator(), listPosition);

  await tapSection(page, "Income");
  await page.getByRole("button", { name: "Add expense" }).tap();
  const dialog = page.getByRole("dialog", { name: "Add expense" });
  await dialog.getByLabel("What was this for?").fill("Foundation restock");
  await dialog.getByLabel("Category").selectOption("Products");
  await dialog.getByLabel("Amount (IDR)").fill("185000");
  assert.equal(await dialog.getByLabel("Expense date").inputValue(), today);
  await dialog.getByLabel("Amount (IDR)").blur();
  const sheet = await dialog.boundingBox();
  assert.equal(sheet.width, phone.width);
  assert.ok(Math.abs(sheet.y + sheet.height - phone.height) <= 1);
  await saveShot(page, "studio-expense-sheet");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 34 } });
  await page.touchscreen.tap(phone.width / 2, phone.height - 16);
  assert.ok(await dialog.isVisible(), "Tapping the bottom safe area must not discard the expense draft");
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
  await page.setViewportSize({ width: 1280, height: 900 });
  const desktop = await dialog.boundingBox();
  assert.ok(desktop.width < 1280 && Math.abs(desktop.y * 2 + desktop.height - 900) <= 1);
  await saveShot(page, "studio-expense-desktop");
  await page.setViewportSize(phone);
  await dialog.getByRole("button", { name: "Record expense" }).tap();
  await dialog.waitFor({ state: "hidden" });
  await page.getByText("Foundation restock", { exact: true }).waitFor();
});

test("Studio income bars retain labeled amounts and month selection on a phone", {
  skip: !chrome && !process.env.CI && "Install Chrome or set CHROME_PATH to run browser checks",
  timeout: 30000,
}, async (t) => {
  const { base, setupKey, password, publicData: { today } } = await startStudio(t);
  const browser = await chromium.launch({ executablePath: chrome });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  await page.context().route("**/*", (route) =>
    route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  assert.ok((await page.request.post(base + "/api/setup", { data: { setupKey, password } })).ok());
  assert.ok((await page.request.patch(base + "/api/settings", { data: {
    phone: "+6280000000002", bankDetails: "Sample bank",
  } })).ok());
  const invoice = await page.request.post(base + "/api/invoices", { data: {
    client: "Sample", description: "Sample service", amount: 600000, paid: 300000, date: today, due: today,
  } });
  assert.ok(invoice.ok());
  assert.ok((await page.request.post(base + "/api/expenses", {
    data: { amount: 75000, date: today, category: "Transport", description: "Sample trip" },
  })).ok());
  await page.goto(base + "/studio?section=income");
  const trend = page.getByRole("table", { name: "Money in and money out for the last six months" });
  await trend.waitFor();
  const row = trend.locator("tr.selected");
  assert.deepEqual((await row.locator(".month-value").allTextContents()).map((s) => s.replace(/\s/g, "")), ["Rp300.000", "Rp75.000"]);
  const bars = await row.locator(".month-bar i").evaluateAll((nodes) => nodes.map((n) => getComputedStyle(n).backgroundColor));
  assert.equal(bars.length, 2);
  assert.notEqual(bars[0], bars[1]);
  assert.deepEqual(bars, await trend.locator(".month-key").evaluateAll((nodes) => nodes.map((n) => getComputedStyle(n).backgroundColor)));
  await trend.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await saveShot(page, "studio-income");
  await trend.locator("tr:not(.selected) button").first().tap();
  assert.notEqual(await page.getByLabel("Month", { exact: true }).inputValue(), today.slice(0, 7));
});
