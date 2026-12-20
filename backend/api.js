import express from "express";
import helmet from "helmet";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { currentBookingNote } from "../shared/catalog.js";
import { addDays, todayAtStudio } from "../shared/studio-time.js";
import { allowedPushEndpoint, isPushKey } from "./studio-web-push.js";
import { reminderSendTime } from "../shared/studio-reminder-schedule.js";
import { bookingCalendar, studioInstant, studioInterval, studioOffsetFormatter } from "../shared/booking-calendar.js";
import { googleCalendar } from "./google/calendar.js";
import { googleOAuth } from "./google/oauth.js";
import { googleSheets } from "./google/sheets.js";
import { paymentToConfirm } from "../shared/money-alerts.js";
import { collaborationAmounts, feeSubtotal, maskedNpwp, pph21Label, pph21Line } from "../shared/invoice-withholding.js";
import { studioTools } from "./studio-tools.js";
import { invoiceProofs } from "./invoice-proofs.js";
import { invoiceTotal } from "../shared/invoice-lines.js";
import { expenseCategories } from "../shared/expenses.js";

const bookingHasNoProof = `NOT EXISTS (
  SELECT 1 FROM invoices i JOIN invoice_proofs p ON p.invoice_id=i.id WHERE i.booking_id=bookings.id
)`;
const reviewTransfer = "Review the pending transfer in Invoices before cancelling or deleting.";

// https://www.google.com/supported_domains
const googleDomains = new Set(`
  ad ae al am as at az ba be bf bg bi bj bs bt by ca cat cd cf cg ch ci cl cm cn co.ao
  co.bw co.ck co.cr co.id co.il co.in co.jp co.ke co.kr co.ls co.ma co.mz co.nz co.th
  co.tz co.ug co.uk co.uz co.ve co.vi co.za co.zm co.zw com com.af com.ag com.ar com.au
  com.bd com.bh com.bn com.bo com.br com.bz com.co com.cu com.cy com.do com.ec com.eg
  com.et com.fj com.gh com.gi com.gt com.hk com.jm com.kh com.kw com.lb com.ly com.mm
  com.mt com.mx com.my com.na com.ng com.ni com.np com.om com.pa com.pe com.pg com.ph
  com.pk com.pr com.py com.qa com.sa com.sb com.sg com.sl com.sv com.tj com.tr com.tw
  com.ua com.uy com.vc com.vn cv cz de dj dk dm dz ee es fi fm fr ga ge gg gl gm gr gy
  hn hr ht hu ie im iq is it je jo kg ki kz la li lk lt lu lv md me mg mk ml mn mu mv
  mw ne nl no nr nu pl pn ps pt ro rs ru rw sc se sh si sk sm sn so sr st td tg tl tm
  tn to tt vu ws
`.trim().split(/\s+/).map((suffix) => "google." + suffix));

export function createApp({
  database,
  photos,
  accountHandler,
  ownerSetupHash,
  testerAccess = () => null,
  mountAssets,
  edge,
  push,
  previewTesterPush = false,
  google,
}) {
  const db = {
    prepare(sql) {
      const query = database.prepare(sql);
      const bind = (params) => params.length ? query.bind(...params) : query;
      return {
        get: (...params) => bind(params).first(),
        all: async (...params) => (await bind(params).all()).results,
        run: (...params) => bind(params).run(),
        bind: (...params) => bind(params),
      };
    },
    batch: (queries) => database.batch(queries),
  };
  const app = express();
  if (!edge) app.set("trust proxy", 1);
  const settingsQuery = () => db.prepare("SELECT * FROM settings WHERE key NOT LIKE 'auth_%'");
  const parseSettings = (rows) =>
    Object.fromEntries(
      rows.map(({ key, value }) => {
        const parsed = JSON.parse(value);
        return [key, key === "bookingNote" ? currentBookingNote(parsed) : parsed];
      }),
    );
  const settings = async () => parseSettings(await settingsQuery().all());
  const oauth = googleOAuth(db, google, { isolateRequests: Boolean(edge) });
  const googleSync = googleCalendar(db, settings, oauth);
  app.locals.syncGoogle = googleSync.sync;
  const sheets = googleSheets(database, oauth);
  app.locals.copyToGoogleSheets = sheets.copy;
  const getPassword = async () =>
    (await db.prepare("SELECT value FROM settings WHERE key='auth_password'").get())?.value;
  const calendarTokenQuery = () => db.prepare("SELECT value FROM settings WHERE key='auth_calendar_token'");
  const configured = async () => Boolean(await getPassword());
  const error = (status, message) =>
    Object.assign(new Error(message), { status });
  const string = (value, label, max = 200, required = true) => {
    if (
      typeof value !== "string" ||
      value.length > max ||
      (required && !value.trim())
    )
      throw error(400, `Please enter a valid ${label}.`);
    return value.trim();
  };
  const mapsLink = (value) => {
    const link = string(value, "Google Maps link", 2000, false);
    if (!link) return "";
    const url = URL.parse(link);
    if (url?.protocol === "https:" && !url.port && !url.username && !url.password) {
      const { hostname, pathname, searchParams } = url;
      const isGoogle = googleDomains.has(hostname.replace(/^(www|maps)\./, ""));
      if (
        (hostname === "maps.app.goo.gl" && pathname !== "/") ||
        (hostname === "goo.gl" && pathname.startsWith("/maps/")) ||
        (isGoogle && /^\/maps(?:\/|$)/.test(pathname)) ||
        (isGoogle && hostname.startsWith("maps.") && pathname === "/" && searchParams.has("q"))
      )
        return url.href;
    }
    throw error(400, "Please enter a valid Google Maps link.");
  };
  const amount = (value, max = 1000000000) => {
    if (!Number.isSafeInteger(value) || value <= 0 || value > max)
      throw error(400, "Enter a valid positive amount.");
    return value;
  };
  const transportAmount = (value) => {
    if (!Number.isSafeInteger(value) || value < 0 || value > 1000000000)
      throw error(400, "Enter a valid transport fee of zero or more.");
    return value;
  };
  const invoiceBookingFields = `
    b.date AS appointment_date, b.time AS appointment_time, b.status AS booking_status,
    CASE WHEN b.transport_fee IS NOT NULL THEN b.address END AS appointment_address
  `;
  function paymentMode(mode) {
    if (mode == null) return null;
    if (!["deposit", "full"].includes(mode)) throw error(400, "Choose deposit or full payment.");
    return mode;
  }
  function createBookingInvoice(id, bookingId, s, update = "", mode = null) {
    const today = todayAtStudio(s.timezone);
    const conflict = update === "package"
      ? "UPDATE SET description=excluded.description, amount=excluded.amount, transport_fee=excluded.transport_fee WHERE invoices.transport_fee IS NOT NULL AND invoices.deleted_at IS NULL"
      : update === "transport"
        ? "UPDATE SET amount=invoices.amount-invoices.transport_fee+excluded.transport_fee, transport_fee=excluded.transport_fee WHERE invoices.transport_fee IS NOT NULL AND invoices.deleted_at IS NULL"
        : "NOTHING";
    return db.prepare(`
      INSERT INTO invoices (id,booking_id,client,email,description,amount,date,due,phone,token,bank_details,transport_fee,payment_mode)
      SELECT ?,id,name,email,service_name,price+transport_fee,?,MAX(?,DATE(date,'-7 days')),phone,?,?,transport_fee,
        CASE WHEN DATE(date,'-7 days')<=? THEN 'full' ELSE ? END
      FROM bookings WHERE id=? AND transport_fee IS NOT NULL AND changes()>0
      ON CONFLICT(booking_id) DO ${conflict}
    `).bind(id, today, today, randomBytes(24).toString("hex"), s.bankDetails, today, paymentMode(mode), bookingId);
  }
  const newInvoiceId = () => "INV-" + randomBytes(4).toString("hex").toUpperCase();
  const validDate = (value) =>
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  const minutes = (time) => {
    if (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
      throw error(400, "Enter a valid time.");
    return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  };
  const timeString = (n) =>
    `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  const validClock = (value) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  function partyQuote(service, raw) {
    const size = Number(raw ?? 1);
    if (!Number.isInteger(size) || size < 1 || size > 8)
      throw error(400, "Choose an exact group size from one to eight people. Larger groups need a studio quote.");
    if (size > 1 && service.duration !== 120)
      throw error(400, "Groups with retouch or custom durations require a studio quote.");
    return { size, duration: service.duration * size, price: service.price * size };
  }
  const nowAtStudio = (timezone) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date());
  const intervalDuration = (time, ready) => {
    const duration = minutes(ready) - minutes(time);
    if (duration <= 0) throw error(400, "Start time must be before Ready by.");
    return duration;
  };
  const googleBusyForDates = async (first, last, s, formatter) => {
    const busy = await googleSync.busyBetween(
      studioInstant(first, 0, formatter) - s.bufferMinutes * 60000,
      studioInstant(last, 1440, formatter) + s.bufferMinutes * 60000,
      s.timezone, formatter,
    );
    if (busy === null) throw error(503, "Could not check Google Calendar availability. Try again.");
    return busy;
  };
  async function availability(date, duration, s, ready = "", excludeId = "", options = {}) {
    const { ignoreGoogle = false, allowElapsed = false, exactTime = "", allowPast = false, calendarBusy } = options;
    const today = todayAtStudio(s.timezone);
    if (!validDate(date)) return { slots: [] };
    if (!allowPast && date < today) return { slots: [], reason: "This date has passed." };
    if (!s.openDays.includes(new Date(`${date}T12:00:00Z`).getUTCDay()))
      return { slots: [], reason: "The studio is closed on this weekday." };
    if (await db.prepare("SELECT date FROM blocked_dates WHERE date=?").get(date))
      return { slots: [], reason: "The studio is unavailable on this date." };
    if (
      ready &&
      minutes(s.hoursStart) + duration <= minutes(s.hoursEnd) &&
      minutes(s.hoursStart) + duration > minutes(ready)
    ) {
      const withoutDeadline = await availability(date, duration, s, "", excludeId, options);
      if (!withoutDeadline.slots.length) return withoutDeadline;
      return {
        slots: [],
        reasonCode: "ready_by_too_early",
        reason: "This ready-by time does not allow the appointment to fit within studio hours. Choose a later ready-by time or contact the studio.",
      };
    }
    const bookings = await db
      .prepare(
        "SELECT time, duration FROM reserved_slots WHERE date=? AND id != ?",
      )
      .all(date, excludeId);
    const result = [];
    const cutoff = date === today && !allowElapsed && !allowPast ? minutes(nowAtStudio(s.timezone)) : -1;
    const buffer = s.bufferMinutes * 60000;
    const formatter = !ignoreGoogle && googleSync.configured ? studioOffsetFormatter(s.timezone) : null;
    const busy = formatter ? calendarBusy ?? await googleBusyForDates(date, date, s, formatter) : [];
    const end = Math.min(minutes(s.hoursEnd), ready ? minutes(ready) : Infinity);
    const open = minutes(s.hoursStart);
    const first = exactTime ? minutes(exactTime) : open;
    for (
      let start = first;
      start >= open && start + duration <= end && (!exactTime || start === first);
      start += 30
    ) {
      if (start <= cutoff) continue;
      if (busy.length) {
        const [from, until] = studioInterval(date, start, duration, formatter);
        if (busy.some((block) => block.start_ms < until + buffer && block.end_ms > from - buffer)) continue;
      }
      if (
        !bookings.some(
          (b) =>
          start < minutes(b.time) + b.duration + s.bufferMinutes &&
          start + duration + s.bufferMinutes > minutes(b.time),
        )
      )
        result.push(timeString(start));
    }
    return {
      slots: result,
      reason: result.length ? "" : date === today
        ? "No appointment fits the remaining studio hours today."
        : "No times remain for this service. Try a nearby date.",
    };
  }
  const slotStillAvailable = `
    NOT EXISTS (SELECT 1 FROM blocked_dates WHERE date=?)
    AND NOT EXISTS (
      SELECT 1 FROM settings JOIN json_each(?) AS snapshot USING (key)
      WHERE settings.value != snapshot.value
    )
    AND NOT EXISTS (
      SELECT 1 FROM reserved_slots WHERE date=? AND id != ?
      AND (substr(time,1,2)*60 + substr(time,4,2)) < ?
      AND (substr(time,1,2)*60 + substr(time,4,2) + duration + ?) > ?
    )
    ${googleSync.configured ? `AND NOT EXISTS (
      SELECT 1 FROM google_calendar_busy WHERE start_ms < ? AND end_ms > ?
    )` : ""}
  `;
  function slotCheckParams(date, time, duration, s, excludeId = "") {
    const schedule = Object.fromEntries(
      ["timezone", "hoursStart", "hoursEnd", "openDays", "bufferMinutes"]
        .map((key) => [key, JSON.stringify(s[key])]),
    );
    const start = minutes(time);
    const args = [date, JSON.stringify(schedule), date, excludeId, start + duration + s.bufferMinutes, s.bufferMinutes, start];
    if (googleSync.configured) {
      const [from, until] = studioInterval(date, start, duration, studioOffsetFormatter(s.timezone));
      const buffer = s.bufferMinutes * 60000;
      args.push(until + buffer, from - buffer);
    }
    return args;
  }
  const canRequestChange = (b, s) =>
    ["pending", "confirmed"].includes(b.status) &&
    (b.date > todayAtStudio(s.timezone) ||
      (b.date === todayAtStudio(s.timezone) && b.time > nowAtStudio(s.timezone)));
  const bookingForToken = async (token) => {
    const booking = await db.prepare(
      "SELECT id, service_name, date, time, duration, price, status, party_size, ready_by FROM bookings WHERE token=?",
    ).get(token);
    if (!booking) throw error(404, "Booking link not found.");
    return booking;
  };
  const latestChange = (bookingId) => db.prepare(
    "SELECT id, kind, proposed_date, proposed_time, note, status FROM booking_change_requests WHERE booking_id=? ORDER BY rowid DESC LIMIT 1",
  ).get(bookingId);
  async function changeAvailability(booking, date, s) {
    if (!validDate(date)) throw error(400, "Choose a valid date.");
    const result = await availability(date, booking.duration, s, booking.ready_by, booking.id);
    if (date === booking.date) result.slots = result.slots.filter((time) => time !== booking.time);
    return result;
  }
  const changeSlotUnavailable = "That time is no longer available. Please choose another time.";
  const changeIneligible = "This booking is no longer eligible for changes.";
  async function newSession(res, req, tester = false) {
    const token = randomBytes(32).toString("hex");
    const maxAge = tester ? 2 * 3600000 : 7 * 86400000;
    await db.batch([
      db.prepare("DELETE FROM sessions WHERE expires < ?").bind(Date.now()),
      db.prepare("INSERT INTO sessions (hash, expires, is_tester) VALUES (?, ?, ?)").bind(
        createHash("sha256").update(token).digest("hex"),
        Date.now() + maxAge,
        tester ? 1 : 0,
      ),
    ]);
    res.cookie("atelier_session", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: req.secure || req.headers["x-forwarded-proto"] === "https",
      maxAge,
      path: "/",
    });
  }
  async function studioSession(req) {
    const token = req.headers.cookie
      ?.split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith("atelier_session="))
      ?.split("=")[1];
    if (!token) return null;
    const session = await db
      .prepare("SELECT * FROM sessions WHERE hash=? AND expires>?")
      .get(createHash("sha256").update(token).digest("hex"), Date.now());
    return session && (!session.is_tester || testerAccess()) ? session : null;
  }
  const isAdmin = async (req) => Boolean(await studioSession(req));
  const auth = async (req, res, next) => {
    const session = await studioSession(req);
    if (!session) return next(error(401, "Please sign in to your studio."));
    res.locals.studioSession = session;
    next();
  };

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com"],
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: edge ? ["'self'"] : ["'self'", "https://*.devin.ai"],
          upgradeInsecureRequests: null,
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(["/api", "/studio", "/booking", "/invoice"], (_req, res, next) => {
    res.set("X-Robots-Tag", "noindex");
    next();
  });
  // Express 5's named wildcard leaves GET /api/auth to the existing Studio session check.
  if (accountHandler) app.all("/api/auth/*splat", accountHandler);
  app.use("/api/studio/tools", auth, express.json({ limit: "512kb" }));
  app.use(express.json({ limit: "32kb" }));
  app.use("/api", async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const hosts = edge
      ? [`${req.get("x-forwarded-proto")}://${req.get("host")}`]
      : [
          `${req.protocol}://${req.get("host")}`,
          `${req.get("x-forwarded-proto") || req.protocol}://${req.get("x-forwarded-host") || req.get("host")}`,
        ];
    if (!["GET", "HEAD"].includes(req.method) && req.get("origin") && !hosts.includes(req.get("origin")))
      return next(error(403, "Request origin not allowed."));
    await db.prepare(
      `UPDATE bookings SET status='cancelled', notes=notes || '\nDibatalkan otomatis: belum ada konfirmasi studio dalam 24 jam.'
       WHERE status='pending' AND created_at<datetime('now','-24 hours')
       AND (proof_returned_at IS NULL OR proof_returned_at<datetime('now','-24 hours'))
       AND NOT EXISTS (SELECT 1 FROM invoices i LEFT JOIN invoice_proofs p ON p.invoice_id=i.id
         WHERE i.booking_id=bookings.id AND (i.paid>0 OR p.id IS NOT NULL))`,
    ).run();
    next();
  });
  const attempts = new Map();
  async function limitBy(key, next) {
    if (edge) {
      if (!(await edge.rateLimiter.limit({ key })).success)
        throw error(429, "Too many attempts. Please try again in a minute.");
      return next();
    }
    const record = attempts.get(key) || {
      count: 0,
      until: Date.now() + 15 * 60000,
    };
    if (record.until < Date.now()) {
      record.count = 0;
      record.until = Date.now() + 15 * 60000;
    }
    record.count++;
    attempts.set(key, record);
    if (attempts.size > 10000)
      for (const [k, v] of attempts) if (v.until < Date.now()) attempts.delete(k);
    if (record.count > 20)
      return next(
        error(429, "Too many attempts. Please try again in 15 minutes."),
      );
    next();
  }
  const clientIp = (req) =>
    edge ? req.get("cf-connecting-ip") || "local" : req.socket.remoteAddress;
  const limit = (req, res, next) =>
    limitBy(clientIp(req) + ":" + req.route.path, next);
  const cookieValue = (req, name) =>
    req.headers.cookie
      ?.split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(name + "="))
      ?.slice(name.length + 1);
  const deviceSignature = (id, stored) =>
    createHmac("sha256", stored).update("studio-device:" + id).digest("hex");
  async function trustedDevice(req) {
    const [id, signature] = (cookieValue(req, "atelier_device") || "").split(".");
    const stored = await getPassword();
    if (!stored || !/^[a-f\d]{32}$/.test(id || "") || !/^[a-f\d]{64}$/.test(signature || ""))
      return null;
    return timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(deviceSignature(id, stored), "hex"))
      ? id
      : null;
  }
  async function rememberDevice(req, res) {
    const stored = await getPassword();
    const id = (await trustedDevice(req)) || randomBytes(16).toString("hex");
    res.cookie("atelier_device", id + "." + deviceSignature(id, stored), {
      httpOnly: true,
      sameSite: "lax",
      secure: req.secure || req.headers["x-forwarded-proto"] === "https",
      maxAge: 365 * 86400000,
      path: "/api",
    });
  }
  // A device that has signed in before gets its own login budget, so failed
  // guesses from a shared IP (carrier NAT, office Wi-Fi) cannot lock it out.
  const loginLimit = async (req, res, next) => {
    const device = await trustedDevice(req);
    return limitBy(
      (device ? "device:" + device : clientIp(req)) + ":" + req.route.path,
      next,
    );
  };
  studioTools(app, { db, auth, photos, error, validDate, string, settings });
  invoiceProofs(app, { db, auth, limit, error, validDate, settings, amount });
  app.get("/api/public", async (req, res) => {
    const { bankDetails: _bankDetails, ...publicSettings } = await settings();
    const gallery = await db.prepare("SELECT content FROM studio_documents WHERE name='published'").get();
    res.json({
      ...(gallery && { portfolio: JSON.parse(gallery.content).map(({ id, alt, service, hero, before }) =>
        ({ id, alt, service, hero, before })) }),
      settings: publicSettings,
      services: await db.prepare("SELECT * FROM services WHERE active=1").all(),
      today: todayAtStudio(publicSettings.timezone),
    });
  });
  app.get("/api/auth", async (req, res) =>
    res.json({ configured: await configured(), authenticated: await isAdmin(req) }),
  );
  const digest = (value) => createHash("sha256").update(value).digest();
  function passwordHash(password, salt) {
    if (!edge) return scryptSync(password, salt, 64);
    if (!edge.passwordPepper) throw error(503, "Studio access is not configured on this server.");
    const keyedPassword = createHmac("sha256", edge.passwordPepper).update(password).digest();
    return scryptSync(keyedPassword, salt, 64, { N: 2048 });
  }
  app.post("/api/setup", limit, async (req, res) => {
    const alreadyConfigured = "Studio access is already set up. Please sign in.";
    if (await configured())
      throw error(409, alreadyConfigured);
    const expected = edge
      ? edge.setupKey && digest(edge.setupKey).toString("hex")
      : ownerSetupHash();
    const supplied = digest(typeof req.body?.setupKey === "string" ? req.body.setupKey : "");
    if (!expected || !/^[a-f\d]{64}$/i.test(expected) || !timingSafeEqual(Buffer.from(expected, "hex"), supplied))
      throw error(403, "A valid one-time owner setup key is required. Ask the app manager for your setup key.");
    const password = string(req.body.password, "password", 200);
    if (password.length < 8)
      throw error(400, "Choose a password with at least 8 characters.");
    const salt = randomBytes(16).toString("hex");
    const setup = await db.prepare("INSERT INTO settings VALUES ('auth_password', ?) ON CONFLICT(key) DO NOTHING").run(
      salt + ":" + passwordHash(password, salt).toString("hex"),
    );
    if (!setup.meta.changes) throw error(409, alreadyConfigured);
    await newSession(res, req);
    await rememberDevice(req, res);
    res.json({ ok: true });
  });
  app.post("/api/login", loginLimit, async (req, res) => {
    const password = string(req.body.password, "password", 200);
    const stored = await getPassword();
    if (!stored) throw error(400, "Set up your studio first.");
    const [salt, hash] = stored.split(":");
    if (
      !timingSafeEqual(Buffer.from(hash, "hex"), passwordHash(password, salt))
    )
      throw error(401, "That password is not correct. Please try again.");
    await newSession(res, req);
    await rememberDevice(req, res);
    res.json({ ok: true });
  });
  app.post("/api/tester-login", limit, async (req, res) => {
    const access = testerAccess();
    if (!access) throw error(404, "Temporary tester access is not available.");
    const password = string(req.body.password, "tester password", 200);
    if (
      !timingSafeEqual(
        Buffer.from(access.hash, "hex"),
        scryptSync(password, access.salt, 64),
      )
    )
      throw error(401, "That tester password is not correct.");
    await newSession(res, req, true);
    res.json({ ok: true });
  });
  app.post("/api/logout", async (req, res) => {
    const token = req.headers.cookie
      ?.split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith("atelier_session="))
      ?.split("=")[1];
    if (token)
      await db.prepare("DELETE FROM sessions WHERE hash=?").run(
        createHash("sha256").update(token).digest("hex"),
      );
    res.clearCookie("atelier_session", { path: "/" });
    res.json({ ok: true });
  });
  app.get("/api/availability", async (req, res) => {
    const service = await db
      .prepare("SELECT * FROM services WHERE id=? AND active=1")
      .get(Number(req.query.service));
    if (!service) throw error(404, "Service not found.");
    if (!validDate(req.query.date)) throw error(400, "Choose a valid date.");
    const quote = partyQuote(service, req.query.party_size);
    const ready = req.query.ready_by || "";
    if (ready && !validClock(ready)) throw error(400, "Choose a valid ready-by time.");
    const s = await settings();
    if (req.query.days !== undefined) {
      const count = Number(req.query.days);
      if (!Number.isInteger(count) || count < 1 || count > 14) {
        throw error(400, "Choose between 1 and 14 days.");
      }
      await googleSync.refreshIfStale(s);
      const dates = Array.from({ length: count }, (_, i) => addDays(req.query.date, i));
      const calendarBusy = googleSync.configured
        ? await googleBusyForDates(dates[0], dates.at(-1), s, studioOffsetFormatter(s.timezone))
        : [];
      const entries = await Promise.all(
        dates.map(async (date) => [date, await availability(date, quote.duration, s, ready, "", { calendarBusy })]),
      );
      res.json({ days: Object.fromEntries(entries) });
      return;
    }
    await googleSync.refreshIfStale(s);
    res.json(await availability(req.query.date, quote.duration, s, ready));
  });
  async function createBooking(req, res) {
    const b = req.body;
    const studio = Boolean(res.locals.studioSession);
    const transport = studio ? transportAmount(b.transport_fee ?? 0) : null;
    const service = await db
      .prepare("SELECT * FROM services WHERE id=? AND active=1")
      .get(Number(b.service_id));
    if (!service) throw error(404, "Service not found.");
    const name = string(b.name, "name", 100),
      phone = string(b.phone, "phone number", 40),
      email = string(b.email || "", "email address", 200, false),
      notes = string(b.notes || "", "notes", 2000, false);
    const quote = partyQuote(service, b.party_size);
    if (studio) amount(quote.price + transport);
    const ready = string(b.ready_by || "", "ready-by time", 5, false);
    const exact = studio && Boolean(ready);
    if (!exact && (
      (quote.size > 1 && !ready) ||
      (ready && (!validClock(ready) || minutes(b.time) + quote.duration > minutes(ready)))
    ))
      throw error(400, "Choose a ready-by time that allows two hours per person after the selected start.");
    const duration = exact ? intervalDuration(b.time, ready) : quote.duration;
    if (Number(b.quoted_price) !== quote.price)
      throw error(409, "The service price changed. Please review the current price and request again.");
    if (!/^[+\d()\s-]{7,40}$/.test(phone))
      throw error(400, "Please enter a valid phone number.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw error(400, "Please enter a valid email address.");
    const address = string(b.address ?? "", "makeup address", 500, false);
    const patokan = string(b.patokan ?? "", "patokan", 500, false);
    const mapsUrl = mapsLink(b.maps_url ?? "");
    if (!address && !mapsUrl && !(await isAdmin(req)))
      throw error(400, "Enter a makeup address or a Google Maps link.");
    const unavailable = "That time is no longer available. Please choose another time.";
    const s = await settings();
    if (exact) await googleSync.refreshIfStale(s);
    if (!(await availability(b.date, duration, s, "", "", { exactTime: exact ? b.time : "" })).slots.includes(b.time))
      throw error(409, unavailable);
    const id = "BK-" + randomBytes(4).toString("hex").toUpperCase();
    const token = randomBytes(24).toString("hex");
    const serviceName = service.name + (quote.size > 1 ? " · " + quote.size + " people" : "");
    const insert = db.prepare(`
      INSERT INTO bookings (id,service_id,service_name,price,duration,date,time,name,phone,email,notes,token,address,party_size,ready_by,patokan,maps_url,transport_fee)
      SELECT ?,s.id,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
      FROM services s WHERE s.id=? AND s.active=1 AND s.name=? AND s.price=? AND s.duration=?
      AND ${slotStillAvailable}
    `).bind(
      id, serviceName, quote.price, duration, b.date, b.time,
      name, phone, email, notes, token, address, quote.size, ready, patokan, mapsUrl, transport,
      service.id, service.name, service.price, service.duration,
      ...slotCheckParams(b.date, b.time, duration, s),
    );
    const invoiceId = studio ? newInvoiceId() : null;
    const [inserted] = await db.batch(studio ? [insert, createBookingInvoice(invoiceId, id, s, "", b.payment_mode)] : [insert]);
    if (!inserted.meta.changes) throw error(409, unavailable);
    res.status(201).json({ id, date: b.date, time: b.time, service: service.name, token, ...(studio ? { invoice_id: invoiceId } : {}) });
  }
  app.post("/api/bookings", limit, createBooking);
  app.post("/api/studio/bookings", auth, createBooking);
  async function preparationGuide(service) {
    const row = await db.prepare("SELECT content FROM studio_documents WHERE name='guides'").get();
    return row && JSON.parse(row.content).find(g => g.id === String(service));
  }
  app.get("/api/booking/:token", async (req, res) => {
    const [{ ready_by: _readyBy, ...booking }, s] = await Promise.all([bookingForToken(req.params.token), settings()]);
    const { businessName, phone, timezone, currency } = s;
    const changeRequest = await latestChange(booking.id);
    const progress = await db.prepare(`SELECT i.paid,EXISTS(SELECT 1 FROM invoice_proofs WHERE invoice_id=i.id) AS reviewing
      FROM invoices i WHERE booking_id=? AND deleted_at IS NULL AND cancelled_at IS NULL`).get(booking.id);
    res.json({
      ...(booking.status === "pending" && progress && (progress.paid || progress.reviewing) ?
        { paymentStatus:progress.reviewing ? "review" : "received" } : {}),
      booking, changeRequest, canRequestChange: canRequestChange(booking, s) && changeRequest?.status !== "pending",
      today: todayAtStudio(timezone), settings: { businessName, phone, timezone, currency },
    });
  });
  app.get("/api/booking/:token/change-availability", async (req, res) => {
    const [booking, s] = await Promise.all([bookingForToken(req.params.token), settings()]);
    if (!canRequestChange(booking, s)) throw error(409, changeIneligible);
    res.json(await changeAvailability(booking, req.query.date, s));
  });
  app.post("/api/booking/:token/change-requests", limit, async (req, res) => {
    const [booking, s] = await Promise.all([bookingForToken(req.params.token), settings()]);
    if (!canRequestChange(booking, s)) throw error(409, changeIneligible);
    const pending = "A change request is already awaiting studio review.";
    if ((await latestChange(booking.id))?.status === "pending") throw error(409, pending);
    const { kind, note: rawNote = "", date, time } = req.body ?? {};
    if (!["cancel", "reschedule"].includes(kind)) throw error(400, "Choose a valid change request.");
    const note = string(rawNote, "note", 500, false);
    const reschedule = kind === "reschedule";
    if (reschedule) {
      minutes(time);
      if (!(await changeAvailability(booking, date, s)).slots.includes(time))
        throw error(409, changeSlotUnavailable);
    }
    const id = randomBytes(16).toString("hex");
    const inserted = await db.prepare(`
      INSERT INTO booking_change_requests (id, booking_id, kind, proposed_date, proposed_time, note)
      SELECT ?, id, ?, ?, ?, ? FROM bookings
      WHERE id=? AND status IN ('pending','confirmed') AND date=? AND time=?
      ${reschedule ? `AND ${slotStillAvailable}` : ""}
      ON CONFLICT(booking_id) WHERE status='pending' DO NOTHING
    `).run(
      id, kind, reschedule ? date : null, reschedule ? time : null, note,
      booking.id, booking.date, booking.time,
      ...(reschedule ? slotCheckParams(date, time, booking.duration, s, booking.id) : []),
    );
    if (!inserted.meta.changes) {
      if ((await latestChange(booking.id))?.status === "pending") throw error(409, pending);
      throw error(409, reschedule ? changeSlotUnavailable : changeIneligible);
    }
    res.status(201).json({ id, kind, proposed_date: reschedule ? date : null, proposed_time: reschedule ? time : null, note, status: "pending" });
  });
  app.get("/api/calendar/:token.ics", async (req, res) => {
    const { token } = req.params;
    const active = /^[a-f0-9]{48}$/.test(token) && (await calendarTokenQuery().get())?.value;
    if (!active || !timingSafeEqual(Buffer.from(token), Buffer.from(active)))
      throw error(404, "Calendar link not found.");
    const [rows, bookings] = (await db.batch([
      settingsQuery().bind(),
      db.prepare(`SELECT id, date, time, duration, service_name, name, notes, status, address, patokan, party_size, ready_by,
        maps_url, created_at, calendar_sequence, calendar_modified_at FROM bookings ORDER BY date,time,id`).bind(),
    ])).map(({ results }) => results);
    res.type("text/calendar").send(bookingCalendar(bookings, parseSettings(rows)));
  });
  app.post("/api/studio/calendar", auth, async (req, res) => {
    if (res.locals.studioSession.is_tester)
      throw error(403, "Only the studio owner can manage the calendar subscription.");
    await db.prepare(`INSERT INTO settings VALUES ('auth_calendar_token', ?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(randomBytes(24).toString("hex"));
    res.json({ ok: true });
  });
  const canManagePush = (res) => !res.locals.studioSession.is_tester || previewTesterPush;
  const pushOwner = (req, res, next) => {
    if (!canManagePush(res))
      return next(error(403, "Only the Studio owner can manage reminder notifications."));
    next();
  };
  function pushEndpoint(body) {
    const endpoint = string(body?.endpoint, "notification endpoint", 2048);
    const url = URL.parse(endpoint);
    if (!url || url.protocol !== "https:" || url.username || url.password || url.hash)
      throw error(400, "Invalid notification endpoint.");
    return endpoint;
  }
  app.get("/api/studio/push", auth, (req, res) => {
    const allowed = canManagePush(res);
    res.json({ allowed, publicKey: allowed ? push?.publicKey ?? null : null, sendTime: reminderSendTime });
  });
  app.post("/api/studio/push/status", auth, pushOwner, async (req, res) => {
    const row = await db.prepare("SELECT 1 FROM studio_push_subscriptions WHERE endpoint=?")
      .get(pushEndpoint(req.body));
    res.json({ saved: Boolean(row) });
  });
  app.put("/api/studio/push", auth, pushOwner, async (req, res) => {
    if (!push) throw error(503, "Studio notifications aren't configured.");
    const endpoint = pushEndpoint(req.body);
    if (!allowedPushEndpoint(endpoint)) throw error(400, "This browser's notification service isn't supported.");
    const keys = req.body?.keys;
    if (!isPushKey(keys?.p256dh) || typeof keys.auth !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(keys.auth))
      throw error(400, "Invalid notification subscription keys.");
    await db.prepare(`INSERT INTO studio_push_subscriptions (endpoint, p256dh, auth) VALUES (?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth`)
      .run(endpoint, keys.p256dh, keys.auth);
    res.json({ saved: true });
  });
  app.delete("/api/studio/push", auth, pushOwner, async (req, res) => {
    await db.prepare("DELETE FROM studio_push_subscriptions WHERE endpoint=?").run(pushEndpoint(req.body));
    res.json({ saved: false });
  });
  app.post("/api/studio/push/test", auth, pushOwner, async (req, res) => {
    if (!push) throw error(503, "Studio notifications aren't configured.");
    const device = await db.prepare("SELECT * FROM studio_push_subscriptions WHERE endpoint=?").get(pushEndpoint(req.body));
    if (!device) return res.json({ sent: false });
    const result = await push.send(database, device, {
      title: "Tes notifikasi Studio",
      body: "Notifikasi Studio sudah aktif di perangkat ini.",
      tag: "studio-test",
    }).catch(() => "failed");
    if (result === "expired") return res.json({ sent: false });
    if (result !== "accepted") throw error(502, "Couldn't send the test notification. Try again.");
    res.json({ sent: true });
  });
  const googleOwner = oauth.mount(app, auth, (req) =>
    `${edge ? req.get("x-forwarded-proto") : req.protocol}://${req.get("host")}/api/google/callback`);
  app.post("/api/google/sync", auth, googleOwner, async (req, res) => {
    if (!(await googleSync.status(false)).connected) throw error(409, "Connect Google Calendar first.");
    if (!(await googleSync.sync())) throw error(502, "Google Calendar could not sync. Try again.");
    res.json({ ok: true });
  });
  app.post("/api/google/sheets/copy", auth, googleOwner, async (req, res) => {
    if (!(await sheets.status()).connected) throw error(409, "Connect Google to allow the Sheets copy first.");
    if (!(await sheets.copy())) throw error(502, "Google Sheets didn’t accept the copy. Try again in a few minutes.");
    res.json({ ok: true });
  });
  app.get("/api/studio", auth, async (req, res) => {
    const isOwner = !res.locals.studioSession.is_tester;
    const [rows, bookings, invoices, paymentHistory, expenses, services, blockedDates, changeRequests, refunds, calendar, tools, library] =
      (await db.batch([
        settingsQuery().bind(),
        db.prepare(`SELECT id, service_id, service_name, price, duration, date, time, name, phone, email, notes,
          status, address, patokan, maps_url, party_size, ready_by, transport_fee
          FROM bookings ORDER BY date,time`).bind(),
        db.prepare(`SELECT i.*, ${invoiceBookingFields}, p.id AS proof_id,p.reported_amount,p.reported_date
          FROM invoices i LEFT JOIN bookings b ON b.id=i.booking_id
          LEFT JOIN invoice_proofs p ON p.invoice_id=i.id ORDER BY i.date DESC,i.created_at DESC`).bind(),
        db.prepare(`SELECT p.*, CASE WHEN i.deleted_at IS NOT NULL THEN i.client END AS deleted_invoice_client
          FROM payments p JOIN invoices i ON i.id=p.invoice_id ORDER BY p.date DESC,p.rowid DESC`).bind(),
        db.prepare("SELECT * FROM expenses ORDER BY date DESC").bind(),
        db.prepare("SELECT * FROM services").bind(),
        db.prepare("SELECT date FROM blocked_dates ORDER BY date").bind(),
        db.prepare("SELECT * FROM booking_change_requests WHERE status='pending'").bind(),
        db.prepare(`SELECT id,invoice_id,date,amount${isOwner ? ",reason" : ""} FROM invoice_refunds ORDER BY date DESC`).bind(),
        ...(isOwner ? [calendarTokenQuery().bind(),
          db.prepare("SELECT * FROM studio_documents").bind(),
          db.prepare("SELECT id,purpose,created_at FROM studio_photos ORDER BY created_at DESC").bind()] : []),
      ])).map(({ results }) => results);
    const s = parseSettings(rows);
    const changesByBooking = new Map(changeRequests.map((request) => [request.booking_id, request]));
    for (const payment of paymentHistory) payment.receipt = receiptNumber(payment.id);
    const deletedByBooking = new Map(invoices.filter((i) => i.deleted_at && i.booking_id).map((i) => [i.booking_id, i]));
    res.json({
      bookings: bookings.map((booking) => {
        const deleted = deletedByBooking.get(booking.id);
        return { ...booking, changeRequest: changesByBooking.get(booking.id) || null,
          ...(deleted && { deletedInvoice: { id: deleted.id, paid: deleted.paid,
            ...(deleted.cancelled_at && { cancelled_at: deleted.cancelled_at }) } }) };
      }),
      invoices: invoices.filter((i) => !i.deleted_at).map(row => {
        const { proof_id, reported_amount, reported_date, ...fields } = row;
        return { ...readInvoice(fields, isOwner), ...(proof_id && { proof_pending: true,
          ...(isOwner && { proof: { id: proof_id, amount: reported_amount, date: reported_date } }) }) };
      }),
      retainedCollaborationSchedule: invoices.filter((i) => i.deleted_at && (i.shoot_date || i.posting_date))
        .map((row) => {
          const { id, collaboration, shoot, posting_date } = readInvoice(row);
          return { id, brand: collaboration.brand, shoot, posting_date };
        }),
      payments: paymentHistory.filter((p) => p.voided_at === null),
      paymentHistory,
      refunds,
      expenses,
      services,
      blockedDates: blockedDates.map((x) => x.date),
      settings: s,
      currencyLocked: Boolean(bookings.length || invoices.length || expenses.length),
      google: await googleSync.status(isOwner),
      ...(isOwner ? { googleBusy: await googleSync.localBusy(s), googleSheets: await sheets.status() } : {}),
      ...(isOwner ? { calendarPath: calendar[0] ? `/api/calendar/${calendar[0].value}.ics` : null } : {}),
      ...(isOwner && { library, tools: Object.fromEntries(tools.map(({ name, revision, content }) =>
        [name, { revision, value: JSON.parse(content) }])) }),
      today: todayAtStudio(s.timezone),
      now: nowAtStudio(s.timezone),
    });
  });
  app.patch("/api/bookings/:id/change-requests/:requestId", auth, async (req, res) => {
    const { status } = req.body ?? {};
    if (!["approved", "declined"].includes(status)) throw error(400, "Choose whether to approve or decline the request.");
    const request = await db.prepare("SELECT * FROM booking_change_requests WHERE booking_id=? AND id=?")
      .get(req.params.id, req.params.requestId);
    if (!request) throw error(404, "Change request not found.");
    const alreadyReviewed = "This change request is no longer pending.";
    if (request.status !== "pending") throw error(409, alreadyReviewed);
    if (status === "declined") {
      const result = await db.prepare("UPDATE booking_change_requests SET status='declined' WHERE id=? AND status='pending'")
        .run(request.id);
      if (!result.meta.changes) throw error(409, alreadyReviewed);
      return res.json({ ok: true });
    }
    const [booking, s] = await Promise.all([
      db.prepare("SELECT * FROM bookings WHERE id=?").get(request.booking_id),
      settings(),
    ]);
    if (!canRequestChange(booking, s)) throw error(409, changeIneligible);
    const { proposed_date: date, proposed_time: time } = request;
    const reschedule = request.kind === "reschedule";
    if (reschedule && !(await changeAvailability(booking, date, s)).slots.includes(time))
      throw error(409, changeSlotUnavailable);
    const result = await db.prepare(`
      UPDATE booking_change_requests SET status='approved'
      WHERE id=? AND status='pending'
        AND EXISTS (
          SELECT 1 FROM bookings WHERE id=? AND status IN ('pending','confirmed') AND date=? AND time=?
          ${reschedule ? "AND duration=? AND ready_by=?" : `AND ${bookingHasNoProof}`}
        )
        ${reschedule ? `AND ${slotStillAvailable}` : ""}
    `).run(
      request.id, booking.id, booking.date, booking.time,
      ...(reschedule ? [booking.duration, booking.ready_by, ...slotCheckParams(date, time, booking.duration, s, booking.id)] : []),
    );
    if (!result.meta.changes) {
      const current = await db.prepare("SELECT status FROM booking_change_requests WHERE id=?").get(request.id);
      if (current?.status !== "pending") throw error(409, alreadyReviewed);
      if (!reschedule && await db.prepare(`SELECT 1 FROM bookings WHERE id=? AND NOT ${bookingHasNoProof}`).get(booking.id))
        throw error(409, reviewTransfer);
      throw error(409, reschedule ? changeSlotUnavailable : changeIneligible);
    }
    await googleSync.syncBooking(booking.id);
    res.json({ ok: true });
  });
  app.patch("/api/bookings/:id/address", auth, async (req, res) => {
    const booking = await db.prepare("SELECT address, patokan, maps_url FROM bookings WHERE id=?").get(req.params.id);
    if (!booking)
      throw error(404, "Booking not found.");
    const address = string(req.body.address ?? booking.address, "makeup address", 500, false);
    const patokan = string(req.body.patokan ?? booking.patokan, "patokan", 500, false);
    const mapsUrl = mapsLink(req.body.maps_url ?? booking.maps_url);
    await db.prepare("UPDATE bookings SET address=?, patokan=?, maps_url=? WHERE id=?")
      .run(address, patokan, mapsUrl, req.params.id);
    await googleSync.syncBooking(req.params.id);
    res.json({ ok: true });
  });
  app.post("/api/studio/bookings/:id/move", auth, async (req, res) => {
    const { date, time, fromDate, fromTime, confirmed } = req.body ?? {};
    if (confirmed !== true || !validDate(date)) throw error(400, "Confirm a valid date and time.");
    const start = minutes(time);
    const b = await db.prepare("SELECT * FROM bookings WHERE id=?").get(req.params.id);
    const s = await settings();
    if (!b || !canRequestChange(b, s) || b.date !== fromDate || b.time !== fromTime)
      throw error(409, "Choose an upcoming booking and check its current time.");
    const ready = b.ready_by ? start + minutes(b.ready_by) - minutes(b.time) : null;
    if (ready !== null && (ready >= 1440 || ready < start + b.duration))
      throw error(409, "Ready by must be on the same day and allow time for the appointment.");
    await googleSync.refreshIfStale(s);
    const slots = await availability(date, b.duration, s, "", b.id, { exactTime: time });
    if (!slots.slots.includes(time)) throw error(409, slots.reason || "Time no longer available.");
    const [moved] = await db.batch([
      db.prepare(`UPDATE bookings SET date=?, time=?, ready_by=? WHERE id=? AND status=? AND date=? AND time=?
        AND duration=? AND ready_by=? AND NOT EXISTS (
          SELECT 1 FROM booking_change_requests WHERE booking_id=bookings.id AND status='pending')
        AND ${slotStillAvailable}`).bind(date, time, ready === null ? "" : timeString(ready),
        b.id, b.status, b.date, b.time, b.duration, b.ready_by, ...slotCheckParams(date, time, b.duration, s, b.id)),
      db.prepare(`UPDATE invoices SET due=MAX(date, MIN(due, DATE(?, '-7 days')))
        WHERE changes()>0 AND booking_id=? AND paid<amount AND cancelled_at IS NULL AND deleted_at IS NULL`).bind(date, b.id),
    ]);
    if (!moved.meta.changes) throw error(409, "Check availability and pending change requests before moving this booking.");
    await googleSync.syncBooking(b.id);
    res.json({ ok: true });
  });
  app.patch("/api/studio/bookings/:id", auth, async (req, res) => {
    const b = await db.prepare("SELECT * FROM bookings WHERE id=?").get(req.params.id);
    if (!b) throw error(404, "Booking not found.");
    const body = req.body;
    if (body.expected && Object.entries(body.expected).some(([key,value]) => b[key] !== value))
      throw error(409,"This booking changed. Review the latest details before saving.");
    const serviceId = body.service_id === undefined ? b.service_id : Number(body.service_id);
    const party = Number(body.party_size ?? b.party_size);
    const ready = string(body.ready_by ?? b.ready_by, "ready-by time", 5, false);
    const timeProvided = body.time !== undefined;
    let time = timeProvided ? body.time : b.time;
    const transport = body.transport_fee === undefined ? b.transport_fee : transportAmount(body.transport_fee);
    const address = string(body.address ?? b.address, "makeup address", 500, false);
    const patokan = string(body.patokan ?? b.patokan, "patokan", 500, false);
    const mapsUrl = mapsLink(body.maps_url ?? b.maps_url);
    const packageChanged = serviceId !== b.service_id || party !== b.party_size;
    const suggestStart = packageChanged && !timeProvided && ready === b.ready_by &&
      validClock(ready) && minutes(b.time) + b.duration === minutes(ready);
    const exact = timeProvided || suggestStart;
    const transportChanged = transport !== b.transport_fee;
    const pricingChanged = packageChanged || transportChanged;
    const s = await settings();
    let { duration, price, service_name: serviceName } = b;
    const completed = b.status === "completed";
    if (timeProvided) duration = intervalDuration(time, ready);
    const scheduleChanged = packageChanged || ready !== b.ready_by || time !== b.time || duration !== b.duration;
    const today = todayAtStudio(s.timezone);
    const paidMessage = "The package, pax and transport fee are locked after a payment is recorded or an itemized invoice is issued.";
    const paymentRecorded = `EXISTS (SELECT 1 FROM invoices i WHERE i.booking_id=bookings.id AND
      (i.paid>0 OR i.breakdown IS NOT NULL OR EXISTS (SELECT 1 FROM payments p WHERE p.invoice_id=i.id)
       OR EXISTS (SELECT 1 FROM invoice_proofs p WHERE p.invoice_id=i.id)))`;
    if (pricingChanged && (await db.prepare(`SELECT id FROM bookings WHERE id=? AND ${paymentRecorded}`).get(b.id)))
      throw error(409, paidMessage);
    if ((pricingChanged || scheduleChanged) && !["pending", "confirmed", "completed"].includes(b.status))
      throw error(409, "This booking's quote cannot be changed.");
    if (packageChanged) {
      const service = await db.prepare("SELECT * FROM services WHERE id=? AND (active=1 OR id=?)").get(serviceId, b.service_id);
      if (!service) throw error(404, "Service not found.");
      const quote = partyQuote(service, party);
      price = quote.price;
      if (!timeProvided) duration = quote.duration;
      if (suggestStart) {
        const start = minutes(ready) - duration;
        if (start < 0) throw error(409, "The new package and pax do not fit before Ready by.");
        time = timeString(start);
      }
      serviceName = service.name + (party > 1 ? " · " + party + " people" : "");
    }
    if (transport !== null) amount(price + transport);
    if (!packageChanged && transportChanged) {
      const invoice = await db.prepare("SELECT amount, transport_fee FROM invoices WHERE booking_id=? AND deleted_at IS NULL").get(b.id);
      if (invoice?.transport_fee != null) amount(invoice.amount - invoice.transport_fee + transport);
    }
    if (!exact && scheduleChanged && ((party > 1 && !ready) ||
      (ready && (!validClock(ready) || minutes(b.time) + duration > minutes(ready)))))
      throw error(400, "Choose a ready-by time that allows the appointment to finish.");
    const intervalChanged = time !== b.time || duration !== b.duration;
    const checkSlot = scheduleChanged && (!completed || b.date >= today || (exact && intervalChanged));
    if (checkSlot && exact) await googleSync.refreshIfStale(s);
    if (checkSlot && !(await availability(b.date, duration, s, exact ? "" : ready, b.id, {
      allowElapsed: completed,
      exactTime: exact ? time : "",
      allowPast: exact && (completed || b.date < today),
    })).slots.includes(time))
      throw error(409, exact ? "That appointment time is no longer available." : "The new package and pax do not fit the current appointment time.");
    const statements = [db.prepare(`
      UPDATE bookings SET service_id=?, service_name=?, party_size=?, price=?, time=?, duration=?, ready_by=?,
        address=?, patokan=?, maps_url=?, transport_fee=?
      WHERE id=? AND status=? AND date=? AND time=? AND service_id IS ? AND price=?
        AND party_size=? AND duration=? AND ready_by=? AND transport_fee IS ? AND address=? AND patokan=? AND maps_url=?
        ${pricingChanged ? `AND NOT ${paymentRecorded}` : ""}
        ${!packageChanged && transportChanged ? `AND NOT EXISTS (
          SELECT 1 FROM invoices WHERE booking_id=bookings.id AND deleted_at IS NULL AND amount-transport_fee+?>1000000000
        )` : ""}
        ${checkSlot ? `AND ${slotStillAvailable}` : ""}
    `).bind(
      serviceId, serviceName, party, price, time, duration, ready, address, patokan, mapsUrl, transport,
      b.id, b.status, b.date, b.time, b.service_id, b.price, b.party_size, b.duration, b.ready_by, b.transport_fee,
      b.address, b.patokan, b.maps_url,
      ...(!packageChanged && transportChanged ? [transport] : []),
      ...(checkSlot ? slotCheckParams(b.date, time, duration, s, b.id) : []),
    )];
    if (transport !== null && (b.status === "confirmed" || completed))
      statements.push(createBookingInvoice(newInvoiceId(), b.id, s, packageChanged ? "package" : transportChanged ? "transport" : ""));
    else if (pricingChanged)
      statements.push(packageChanged
        ? db.prepare("UPDATE invoices SET description=?, amount=?, transport_fee=? WHERE booking_id=? AND changes()>0 AND transport_fee IS NOT NULL AND deleted_at IS NULL")
          .bind(serviceName, price + (transport ?? 0), transport, b.id)
        : db.prepare("UPDATE invoices SET amount=amount-transport_fee+?, transport_fee=? WHERE booking_id=? AND changes()>0 AND transport_fee IS NOT NULL AND deleted_at IS NULL")
          .bind(transport, transport, b.id));
    const [updated] = await db.batch(statements);
    if (!updated.meta.changes) {
      if (pricingChanged && (await db.prepare(`SELECT id FROM bookings WHERE id=? AND ${paymentRecorded}`).get(b.id)))
        throw error(409, paidMessage);
      throw error(409, "The booking or its availability changed. Refresh and try again.");
    }
    await googleSync.syncBooking(b.id);
    res.json({ ok: true });
  });
  async function confirmBooking(b, transport, payment, exception = null) {
    if (transport !== null) amount(b.price + transport);
    const s = await settings();
    await googleSync.refreshIfStale(s);
    const available = () => availability(b.date, b.duration, s, "", "", { exactTime: b.time });
    const googleConflict = async () => googleSync.configured &&
      (await availability(b.date, b.duration, s, "", "", { ignoreGoogle: true, exactTime: b.time })).slots.includes(b.time) &&
      !(await available()).slots.includes(b.time);
    const googleMessage = "Rien's Google Calendar shows her busy then.";
    if (!(await available()).slots.includes(b.time))
      throw error(
        409,
        await googleConflict() ? googleMessage :
          "This time is no longer available. Contact the client to agree on another time before confirming.",
      );
    const [confirmed] = await db.batch([db.prepare(`
      UPDATE bookings SET status='confirmed', transport_fee=?, confirmation_exception=?
      WHERE id=? AND status=? AND date=? AND time=? AND transport_fee IS ? AND duration=? AND price=?
        ${transport !== b.transport_fee ? "AND NOT EXISTS (SELECT 1 FROM invoices WHERE booking_id=bookings.id AND deleted_at IS NULL)" : ""}
        ${payment ? `AND EXISTS (SELECT 1 FROM invoices WHERE id=? AND booking_id=bookings.id
          AND deleted_at IS NULL AND cancelled_at IS NULL AND paid>=? AND amount=? AND payment_mode IS ? AND due=?)` : ""}
        AND ${bookingHasNoProof}
        AND ${slotStillAvailable}
    `).bind(transport, exception, b.id, b.status, b.date, b.time, b.transport_fee, b.duration, b.price,
      ...(payment ? [payment.id, payment.minimum, payment.amount, payment.payment_mode, payment.due] : []),
      ...slotCheckParams(b.date, b.time, b.duration, s)),
    createBookingInvoice(newInvoiceId(), b.id, s)]);
    if (!confirmed.meta.changes)
      throw error(
        409,
        await googleConflict() ? googleMessage : payment ?
          "The booking, payment or availability changed. Review them before confirming." :
          "Another appointment now occupies this time. Contact the client before confirming.",
      );
    await googleSync.syncBooking(b.id);
  }
  app.patch("/api/bookings/:id", auth, async (req, res) => {
    const { status, date, time, transport_fee } = req.body;
    if (!["confirmed", "completed", "cancelled"].includes(status))
      throw error(400, "Invalid booking status.");
    const b = await db.prepare("SELECT * FROM bookings WHERE id=?").get(req.params.id);
    if (!b) throw error(404, "Booking not found.");
    if (b.status === "cancelled")
      throw error(
        400,
        "Cancelled bookings cannot be reopened. Create a new booking.",
      );
    if (b.status === "completed" && status !== "completed")
      throw error(400, "Completed appointments cannot be changed.");
    if (b.status === "pending" && status === "completed")
      throw error(409, "Confirm the appointment before marking it complete.");
    if (status === "confirmed" && (date !== undefined || time !== undefined) &&
        (date !== b.date || time !== b.time))
      throw error(409, "The appointment time changed. Refresh Bookings and review the new time before confirming.");
    if (status === "confirmed" && b.status !== "confirmed") {
      const transport = b.transport_fee === null && transport_fee !== undefined ? transportAmount(transport_fee) : b.transport_fee;
      const invoice = await db.prepare("SELECT * FROM invoices WHERE booking_id=? AND deleted_at IS NULL AND cancelled_at IS NULL").get(b.id);
      const today = todayAtStudio((await settings()).timezone);
      const minimum = invoice && (invoice.due <= today ? invoice.amount : paymentToConfirm(invoice.amount,b.date,today,invoice.payment_mode));
      if (invoice && invoice.paid >= minimum) await confirmBooking(b,transport,{ ...invoice,minimum });
      else {
        if (res.locals.studioSession.is_tester) throw error(403,"Only the owner can approve a payment exception.");
        const reason = string(req.body.exception ?? "", "payment exception reason", 300, false);
        if (!reason) throw error(409,"Verify payment or enter a reason for confirming without the required payment.");
        await confirmBooking(b,transport,null,reason);
      }
      return res.json({ ok: true });
    }
    const updated = await db.prepare(`UPDATE bookings SET status=? WHERE id=? AND status=?
      ${status === "cancelled" ? `AND ${bookingHasNoProof}` : ""}`).run(
      status,
      b.id,
      b.status,
    );
    if (!updated.meta.changes) {
      if (status === "cancelled" && await db.prepare(`SELECT 1 FROM bookings WHERE id=? AND NOT ${bookingHasNoProof}`).get(b.id))
        throw error(409, reviewTransfer);
      throw error(409, "Booking status changed. Please try again.");
    }
    await googleSync.syncBooking(b.id);
    res.json({ ok: true });
  });
  app.delete("/api/bookings/:id", auth, async (req, res) => {
    if (res.locals.studioSession.is_tester)
      throw error(403, "Only the studio owner can delete bookings.");
    const { expectedPaid, expectedPaymentCount } = req.body ?? {};
    if (![expectedPaid, expectedPaymentCount].every((n) => Number.isSafeInteger(n) && n >= 0))
      throw error(400, "Confirm the booking and its payment records before deleting.");
    const { id } = req.params;
    const { meta } = await db.prepare(`
      DELETE FROM bookings WHERE id=?
        AND ${bookingHasNoProof}
        AND NOT EXISTS (SELECT 1 FROM invoice_refunds r JOIN invoices i ON i.id=r.invoice_id WHERE i.booking_id=bookings.id)
        AND NOT EXISTS (SELECT 1 FROM invoice_files f JOIN invoices i ON i.id=f.invoice_id WHERE i.booking_id=bookings.id)
        AND COALESCE((SELECT paid FROM invoices WHERE booking_id=bookings.id), 0)=?
        AND (SELECT COUNT(*) FROM payments JOIN invoices ON invoices.id=payments.invoice_id
          WHERE invoices.booking_id=bookings.id)=?
    `).run(id, expectedPaid, expectedPaymentCount);
    if (!meta.changes) {
      const booking = await db.prepare(`SELECT ${bookingHasNoProof} AS clear FROM bookings WHERE id=?`).get(id);
      if (!booking) throw error(404, "Booking not found.");
      if (!booking.clear) throw error(409, reviewTransfer);
      if (await db.prepare(`SELECT 1 FROM invoices i WHERE i.booking_id=? AND (
        EXISTS (SELECT 1 FROM invoice_files WHERE invoice_id=i.id) OR
        EXISTS (SELECT 1 FROM invoice_refunds WHERE invoice_id=i.id))`).get(id))
        throw error(409, "Bookings with archived PDFs or refunds cannot be deleted.");
      throw error(409, "Payment records changed. Refresh Studio and review them before deleting.");
    }
    await googleSync.syncDeletedBooking(id);
    res.json({ ok: true });
  });
  function readInvoice(row, owner = false) {
    const { collaboration, posting_date, shoot_date, shoot_time, shoot_duration, deleted_at: _deletedAt, ...invoice } = row;
    if (invoice.breakdown) invoice.breakdown = JSON.parse(invoice.breakdown);
    if (!collaboration) return invoice;
    invoice.collaboration = JSON.parse(collaboration);
    const tax = invoice.collaboration.tax;
    if (!owner) delete invoice.collaboration.brandId;
    if (tax && !owner) {
      tax.clientNpwp = maskedNpwp(tax.clientNpwp);
      tax.issuerNpwp = maskedNpwp(tax.issuerNpwp);
    }
    if (posting_date) invoice.posting_date = posting_date;
    if (shoot_date) invoice.shoot = { date: shoot_date, start: shoot_time, end: timeString(minutes(shoot_time) + shoot_duration) };
    return invoice;
  }
  function taxReferences(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw error(400, "Check the tax references.");
    const refs = {};
    for (const key of ["faktur", "buktiPotong"]) {
      const number = string(input[key] ?? "", "tax document number", 60, false);
      const date = input[key + "Date"] ?? "";
      if (!number && date === "") continue;
      if (!/^[A-Za-z0-9][A-Za-z0-9./_-]*$/.test(number) || !validDate(date))
        throw error(400, "Enter both the tax document number and its issue date.");
      refs[key] = number;
      refs[key + "Date"] = date;
    }
    return refs;
  }
  function collaborationTax(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw error(400, "Check the tax details.");
    const tax = {};
    for (const key of ["clientNpwp", "issuerNpwp"]) {
      const number = string(input[key] ?? "", "NPWP", 24, false).replace(/[ .-]/g, "");
      if (number && !/^\d{15,16}$/.test(number)) throw error(400, "NPWP must contain 15 or 16 digits.");
      if (number) tax[key] = number;
    }
    if (input.dpp != null || input.ppn != null) {
      tax.dpp = amount(input.dpp);
      tax.ppn = input.ppn === 0 ? 0 : amount(input.ppn);
    }
    return tax;
  }
  function collaborationDetails(value) {
    if (!Array.isArray(value.items) || !value.items.length || value.items.length > 10)
      throw error(400, "Enter between 1 and 10 items.");
    const pph21 = value.pph21 ?? null;
    if (pph21 !== null && !["gross", "net"].includes(pph21))
      throw error(400, "Pilih cara input PPh 21 yang valid.");
    if (pph21 && value.deduction != null)
      throw error(400, "Pilih PPh 21 atau potongan manual.");
    const quantityLabel = string(value.quantityLabel ?? "", "quantity column label", 40, false);
    let withheld = 0;
    const items = value.items.map((item) => {
      const description = string(item?.description, "item description", 4000);
      const quantity = item.quantity ?? 1;
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000)
        throw error(400, "Masukkan jumlah antara 1 dan 10.000.");
      if (pph21 === "net") {
        const netAmount = amount(item.netAmount);
        const line = pph21Line(netAmount, pph21);
        withheld += line.withheld;
        return { description, quantity, netAmount, amount: amount(line.gross) };
      }
      if (item.grossLineAmount != null) {
        const gross = amount(item.grossLineAmount);
        if (pph21) withheld += pph21Line(gross, pph21).withheld;
        return { description, quantity, grossLineAmount: gross, amount: gross };
      }
      const unitAmount = amount(item.unitAmount ?? item.amount);
      const gross = amount(unitAmount * quantity);
      if (pph21) withheld += pph21Line(gross, pph21).withheld;
      return item.quantity == null && item.unitAmount == null && !pph21 ?
        { description, amount: gross } : { description, quantity, unitAmount, amount: gross };
    });
    const subtotal = amount(feeSubtotal({ items }));
    if (value.deduction?.amount >= subtotal)
      throw error(400, "The deduction must be less than the subtotal.");
    const deduction = pph21 ? { label: pph21Label, amount: withheld } : value.deduction == null ? null : {
      label: string(value.deduction.label, "deduction label", 80),
      amount: amount(value.deduction.amount, subtotal - 1),
    };
    const tax = collaborationTax(value.tax ?? {});
    const refs = taxReferences(value.taxRefs ?? {});
    const agreement = {};
    for (const key of ["contract","handover","period","signer","role","city"]) {
      const entry = string(value[key] ?? "",key,100,false);
      if (entry) agreement[key] = entry;
    }
    if (value.contractDate) {
      if (!agreement.contract || !validDate(value.contractDate)) throw error(400,"Check the contract number and date.");
      agreement.contractDate = value.contractDate;
    }
    return {
      brand: string(value.brand, "brand", 100),
      ...(value.brandId && { brandId:string(value.brandId,"brand profile",150) }),
      ...agreement,
      ...(Object.keys(tax).length && { tax }),
      ...(Object.keys(refs).length && { taxRefs: refs }),
      campaign: string(value.campaign ?? "", "campaign", 120, false),
      address: string(value.address ?? "", "billing address", 300, false),
      contact: string(value.contact ?? "", "billing contact", 100, false),
      po: string(value.po ?? "", "purchase order", 80, false),
      issuer: string(value.issuer ?? "", "issuer details", 200, false),
      issuerAddress: string(value.issuerAddress ?? "", "issuer address", 300, false),
      paymentTerms: string(value.paymentTerms ?? "", "payment terms", 600, false),
      items, deduction, ...(quantityLabel && { quantityLabel }), ...(pph21 && { pph21 }),
    };
  }
  async function shootReservation(shoot, s, excludeId = "") {
    if (shoot == null) return { date: null, start: null, duration: null, params: [] };
    const { date, start, end } = shoot;
    const duration = minutes(end) - minutes(start);
    if (!validDate(date) || duration <= 0) throw error(400, "Choose a valid shoot date and end time after the start.");
    await googleSync.refreshIfStale(s);
    const now = nowAtStudio(s.timezone);
    const keepStart = Boolean(excludeId) && date === todayAtStudio(s.timezone) && start <= now && now < end;
    const { slots, reason } = await availability(date, duration, s, "", excludeId, {
      exactTime: start, allowElapsed: keepStart,
    });
    if (!slots.includes(start)) throw error(409, reason || "The shoot time is unavailable.");
    const params = slotCheckParams(date, start, duration, s, excludeId);
    if (keepStart) params.push(date, start, minutes(now) - minutes(start));
    return { date, start, duration, params, keepStart };
  }
  app.patch("/api/invoices/:id/shoot", auth, async (req, res) => {
    if (!Object.hasOwn(req.body, "shoot")) throw error(400, "Specify the shoot time or release it.");
    const id = req.params.id;
    const shoot = await shootReservation(req.body.shoot, await settings(), id);
    const result = await db.prepare(`
      UPDATE invoices SET shoot_date=?, shoot_time=?, shoot_duration=?
      WHERE id=? AND collaboration IS NOT NULL ${shoot.date ? `AND deleted_at IS NULL AND cancelled_at IS NULL AND ${slotStillAvailable}` : ""}
      ${shoot.keepStart ? "AND shoot_date=? AND shoot_time=? AND shoot_duration>?" : ""}
    `).run(shoot.date, shoot.start, shoot.duration, id, ...shoot.params);
    if (!result.meta.changes) throw error(409, "The invoice or shoot time is unavailable.");
    res.json({ ok: true });
  });
  app.post("/api/invoices/:id/cancel", auth, async (req, res) => {
    if (res.locals.studioSession.is_tester)
      throw error(403, "Only the studio owner can cancel invoices.");
    const { releaseSchedule = false } = req.body ?? {};
    if (typeof releaseSchedule !== "boolean") throw error(400, "Choose whether to release the schedule.");
    const result = await db.prepare(`
      UPDATE invoices SET cancelled_at=CURRENT_TIMESTAMP
        ${releaseSchedule ? ", shoot_date=NULL, shoot_time=NULL, shoot_duration=NULL, posting_date=NULL" : ""}
      WHERE id=? AND booking_id IS NULL AND deleted_at IS NULL AND cancelled_at IS NULL AND paid=0
        AND NOT EXISTS (SELECT 1 FROM invoice_proofs WHERE invoice_id=invoices.id)
        AND NOT EXISTS (SELECT 1 FROM payments WHERE invoice_id=invoices.id AND voided_at IS NULL)
    `).run(req.params.id);
    if (!result.meta.changes) {
      const invoice = await db.prepare("SELECT cancelled_at FROM invoices WHERE id=? AND booking_id IS NULL AND deleted_at IS NULL")
        .get(req.params.id);
      if (!invoice) throw error(404, "Standalone invoice not found.");
      if (invoice.cancelled_at) throw error(409, "This invoice has already been cancelled.");
      if (await db.prepare("SELECT 1 FROM invoice_proofs WHERE invoice_id=?").get(req.params.id))
        throw error(409, reviewTransfer);
      throw error(409, "A payment has been recorded. Refresh Studio to review the invoice.");
    }
    res.json({ ok: true });
  });
  function invoiceDetails(b, tester) {
    const collaboration = b.collaboration == null ? null : collaborationDetails(b.collaboration);
    if (tester && (collaboration?.tax || collaboration?.taxRefs))
      throw error(403, "Only the owner can manage tax details.");
    const client = string(b.client, "client name", 100),
      email = string(b.email || "", "email", 200, false),
      description = collaboration ? collaboration.items.map((item) => item.description).join("\n") : string(b.description, "description", 1000);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw error(400, "Please enter a valid email address.");
    const total = collaboration
      ? amount(collaborationAmounts(feeSubtotal(collaboration),
        collaboration.tax?.ppn, collaboration.deduction?.amount).payable)
      : amount(b.amount);
    const phone = string(b.phone || "", "phone number", 40, false);
    if (phone && !/^\+?[\d\s()-]{7,40}$/.test(phone))
      throw error(400, "Please enter a valid phone number.");
    let breakdown = null;
    if (b.breakdown != null) {
      const lines = b.breakdown;
      if (collaboration || !Array.isArray(lines.items) || lines.items.length > 20)
        throw error(400, "Check the invoice items.");
      breakdown = {
        base: amount(lines.base),
        items: lines.items.map(item => ({
          description: string(item?.description, "item", 150),
          price: amount(item.price), quantity: amount(item.quantity, 100),
        })),
        transport: transportAmount(lines.transport), discount: transportAmount(lines.discount),
      };
      if (invoiceTotal(breakdown.base, breakdown) !== total) throw error(400, "Check the invoice total.");
    }
    return { collaboration, client, email, description, total, phone,
      mode: collaboration ? null : paymentMode(b.payment_mode), breakdown: breakdown && JSON.stringify(breakdown) };
  }
  app.patch("/api/invoices/:id/terms", auth, async (req, res) => {
    const mode = paymentMode(req.body.payment_mode);
    if (!mode) throw error(400, "Choose the payment terms.");
    const today = todayAtStudio((await settings()).timezone);
    const result = await db.prepare(`
      UPDATE invoices SET payment_mode=? WHERE id=? AND deleted_at IS NULL AND cancelled_at IS NULL
        AND paid=0 AND collaboration IS NULL AND (?='full' OR due>?)
        AND NOT EXISTS (SELECT 1 FROM bookings WHERE id=invoices.booking_id AND
          (status='cancelled' OR (?='deposit' AND DATE(date,'-7 days')<=?)))
        AND NOT EXISTS (SELECT 1 FROM payments WHERE invoice_id=invoices.id)
        AND NOT EXISTS (SELECT 1 FROM invoice_proofs WHERE invoice_id=invoices.id)
    `).run(mode, req.params.id, mode, today, mode, today);
    if (!result.meta.changes) throw error(409, "Cannot change payment terms. Refresh the invoice.");
    res.json({ ok:true });
  });
  // Tax documents may arrive after settlement. Only their references remain editable.
  app.patch("/api/invoices/:id/tax-references", auth, async (req, res) => {
    if (res.locals.studioSession.is_tester) throw error(403, "Only the owner can manage tax references.");
    const refs = taxReferences(req.body?.references);
    const previous = taxReferences(req.body?.previous);
    const result = await db.prepare(`
      UPDATE invoices SET collaboration=json_set(collaboration,'$.taxRefs',json(?))
      WHERE id=? AND collaboration IS NOT NULL AND deleted_at IS NULL AND cancelled_at IS NULL
        AND COALESCE(json_extract(collaboration,'$.taxRefs'),'{}')=?
        AND (paid>0 OR EXISTS (SELECT 1 FROM payments WHERE invoice_id=invoices.id))
    `).run(JSON.stringify(refs), req.params.id, JSON.stringify(previous));
    if (!result.meta.changes) throw error(409, "Refresh the invoice and check its tax references.");
    res.json({ ok:true });
  });
  app.patch("/api/invoices/:id", auth, async (req, res) => {
    const id = req.params.id;
    const b = req.body ?? {};
    const tester = res.locals.studioSession.is_tester;
    const { collaboration, client, email, description, total, phone, mode, breakdown } = invoiceDetails(b, tester);
    if (!validDate(b.date) || !validDate(b.due) || b.due < b.date)
      throw error(400, "Choose a due date on or after the invoice date.");
    if (breakdown && b.booking_id) {
      const [saved] = await db.batch([
        db.prepare(`UPDATE invoices SET breakdown=?,amount=?,payment_mode=?,transport_fee=?
          WHERE id=? AND booking_id=? AND deleted_at IS NULL AND cancelled_at IS NULL AND paid=0
            AND (transport_fee IS NOT NULL OR breakdown IS NOT NULL)
            AND NOT EXISTS (SELECT 1 FROM invoice_proofs WHERE invoice_id=invoices.id)
            AND NOT EXISTS (SELECT 1 FROM payments WHERE invoice_id=invoices.id)
            AND EXISTS (SELECT 1 FROM bookings WHERE id=invoices.booking_id AND status!='cancelled'
              AND price=? AND service_name=? AND date=?)
        `).bind(breakdown,total,mode,b.breakdown.transport,id,b.booking_id,b.breakdown.base,description,b.appointment_date),
        db.prepare("UPDATE bookings SET transport_fee=? WHERE id=? AND changes()>0").bind(b.breakdown.transport,b.booking_id),
      ]);
      if (!saved.meta.changes) throw error(409, "The booking or payments changed. Refresh the invoice.");
      return res.json({ok:true});
    }
    if (collaboration && !collaboration.issuer) collaboration.issuer = (await settings()).businessName;
    const { meta } = await db.prepare(`
      UPDATE invoices SET client=?,email=?,description=?,amount=?,date=?,
        due=COALESCE((SELECT MIN(?,MAX(?,DATE(bookings.date,'-7 days'))) FROM bookings WHERE bookings.id=invoices.booking_id),?),
        phone=?,collaboration=?,payment_mode=?,breakdown=?
      WHERE id=? AND (booking_id IS NULL OR (transport_fee IS NULL AND breakdown IS NULL))
        AND deleted_at IS NULL AND cancelled_at IS NULL AND paid=0
        AND NOT EXISTS (SELECT 1 FROM bookings WHERE id=invoices.booking_id AND status='cancelled')
        AND (collaboration IS NULL) = ?
        ${tester ? "AND json_extract(collaboration,'$.tax') IS NULL AND json_extract(collaboration,'$.taxRefs') IS NULL" : ""}
        AND NOT EXISTS (SELECT 1 FROM payments WHERE invoice_id=invoices.id)
        AND NOT EXISTS (SELECT 1 FROM invoice_proofs WHERE invoice_id=invoices.id)
    `).run(client, email, description, total, b.date, b.due, b.date, b.due, phone,
      collaboration ? JSON.stringify(collaboration) : null, mode, breakdown, id, Number(!collaboration));
    if (!meta.changes) {
      const invoice = await db.prepare("SELECT booking_id, cancelled_at FROM invoices WHERE id=? AND deleted_at IS NULL").get(id);
      if (!invoice) throw error(404, "Invoice not found.");
      if (invoice.cancelled_at) throw error(409, "This invoice has been cancelled.");
      if (invoice.booking_id) throw error(409, "This invoice cannot be edited directly. Review the linked booking and payment history.");
      throw error(409, "This invoice cannot be edited after a payment is recorded or its type changes.");
    }
    res.json({ ok: true });
  });
  app.delete("/api/invoices/:id", auth, async (req, res) => {
    if (res.locals.studioSession.is_tester)
      throw error(403, "Only the Studio owner can delete an invoice.");
    const { confirmation = "", expectedPaid, expectedPaymentCount, releaseSchedule = false } = req.body ?? {};
    if (![expectedPaid, expectedPaymentCount].every((n) => Number.isSafeInteger(n) && n >= 0) ||
        typeof releaseSchedule !== "boolean" || typeof confirmation !== "string")
      throw error(400, "Review the invoice and its payment history before deleting it.");
    if ((expectedPaid > 0 || expectedPaymentCount > 0) && confirmation !== "DELETE")
      throw error(400, "Type DELETE to confirm deletion of an invoice with a payment history.");
    const id = req.params.id;
    const { meta } = await db.prepare(`
      UPDATE invoices SET deleted_at=CURRENT_TIMESTAMP, token=NULL
        ${releaseSchedule ? ", shoot_date=NULL, shoot_time=NULL, shoot_duration=NULL, posting_date=NULL" : ""}
      WHERE id=? AND deleted_at IS NULL AND paid=?
        AND NOT EXISTS (SELECT 1 FROM invoice_proofs WHERE invoice_id=invoices.id)
        AND NOT EXISTS (SELECT 1 FROM invoice_refunds WHERE invoice_id=invoices.id)
        AND NOT EXISTS (SELECT 1 FROM invoice_files WHERE invoice_id=invoices.id)
        AND (SELECT COUNT(*) FROM payments WHERE invoice_id=invoices.id)=?
    `).run(id, expectedPaid, expectedPaymentCount);
    if (!meta.changes) {
      if (!await db.prepare("SELECT id FROM invoices WHERE id=? AND deleted_at IS NULL").get(id))
        throw error(404, "Invoice not found.");
      if (await db.prepare("SELECT 1 FROM invoice_proofs WHERE invoice_id=?").get(id))
        throw error(409, reviewTransfer);
      if (await db.prepare("SELECT 1 FROM invoice_files WHERE invoice_id=? UNION ALL SELECT 1 FROM invoice_refunds WHERE invoice_id=?").get(id,id))
        throw error(409, "Invoices with archived PDFs or refunds cannot be deleted.");
      throw error(409, "The payment history changed. Reload Studio and review the invoice before deleting it.");
    }
    res.json({ ok: true });
  });
  app.post("/api/invoices", auth, async (req, res) => {
    const b = req.body;
    const { collaboration, client, email, description, total, phone, mode, breakdown } = invoiceDetails(b, res.locals.studioSession.is_tester);
    if (collaboration && b.booking_id) throw error(400, "A collaboration does not need a booking.");
    if (!collaboration && (b.shoot || b.posting_date)) throw error(400, "Choose a collaboration invoice first.");
    if (b.posting_date && !validDate(b.posting_date)) throw error(400, "Choose a valid posting date.");
    const paid = b.paid ?? 0;
    if (!Number.isSafeInteger(paid) || paid < 0 || paid > total)
      throw error(400, "Payment must be between zero and the invoice total.");
    const bookingId = b.booking_id || null;
    const initialBookingPayment = bookingId && paid > 0;
    const defaultDue = bookingId && b.due === undefined;
    if (!validDate(b.date) || (!defaultDue && (!validDate(b.due) || b.due < b.date)))
      throw error(400, "Choose a due date on or after the invoice date.");
    if (bookingId) {
      const booking = await db.prepare("SELECT * FROM bookings WHERE id=?").get(bookingId);
      if (!booking) throw error(400, "Booking not found.");
      if ((initialBookingPayment || mode) && booking.status === "cancelled") throw error(409, "This booking has been cancelled.");
      if (mode && (booking.price !== b.breakdown?.base || booking.date !== b.appointment_date ||
          booking.service_name !== description || booking.name !== client))
        throw error(409, "Review this booking again before creating its invoice.");
    }
    if (
      bookingId &&
      await db.prepare("SELECT id FROM invoices WHERE booking_id=?").get(bookingId)
    )
      throw error(409, "This booking already has an invoice.");
    const id = newInvoiceId();
    const s = await settings();
    if (collaboration && !collaboration.issuer) collaboration.issuer = s.businessName;
    const shoot = await shootReservation(b.shoot, s);
    const statements = [
      db.prepare(`
        INSERT INTO invoices (id,booking_id,client,email,description,amount,paid,date,due,phone,token,bank_details,
          collaboration,posting_date,shoot_date,shoot_time,shoot_duration,payment_mode,breakdown,transport_fee)
        SELECT ?,?,?,?,?,?,?,?,COALESCE(MIN(?,cap),cap,?),?,?,?,?,?,?,?,?,CASE WHEN cap<=? THEN 'full' ELSE ? END,?,?
        FROM (SELECT (SELECT MAX(?, DATE(date, '-7 days')) FROM bookings WHERE id=?) AS cap)
        WHERE ${shoot.date ? slotStillAvailable : "1"}
          ${initialBookingPayment ? "AND EXISTS (SELECT 1 FROM bookings WHERE id=? AND status!='cancelled')" : ""}
          ${bookingId && mode ? "AND EXISTS (SELECT 1 FROM bookings WHERE id=? AND status!='cancelled' AND date=? AND price=?)" : ""}
        ON CONFLICT(booking_id) DO NOTHING
      `).bind(
        id,
        bookingId,
        client,
        email,
        description,
        total,
        paid,
        b.date,
        b.due ?? null,
        b.due ?? null,
        phone,
        randomBytes(24).toString("hex"),
        s.bankDetails,
        collaboration ? JSON.stringify(collaboration) : null,
        b.posting_date || null, shoot.date, shoot.start, shoot.duration,
        todayAtStudio(s.timezone), mode, breakdown,
        bookingId && breakdown ? b.breakdown.transport : null,
        b.date,
        bookingId,
        ...shoot.params,
        ...(initialBookingPayment ? [bookingId] : []),
        ...(bookingId && mode ? [bookingId, b.appointment_date, b.breakdown.base] : []),
      ),
    ];
    if (bookingId && mode) statements.push(db.prepare(`UPDATE bookings SET transport_fee=? WHERE id=?
      AND EXISTS (SELECT 1 FROM invoices WHERE id=? AND booking_id=bookings.id)`).bind(b.breakdown.transport, bookingId, id));
    if (paid > 0)
      statements.push(
        db.prepare("INSERT INTO payments (id,invoice_id,amount,date) SELECT ?,id,?,? FROM invoices WHERE id=?").bind(
          "PAY-" + randomBytes(6).toString("hex"), paid, b.date, id,
        ),
      );
    const [inserted] = await db.batch(statements);
    if (!inserted.meta.changes && initialBookingPayment)
      throw error(409, "The booking or invoice changed. Refresh Studio before recording a payment.");
    if (!inserted.meta.changes) throw error(409, shoot.date ? "The shoot time is unavailable." : "This booking already has an invoice.");
    const confirmation = initialBookingPayment && mode ? await confirmAfterPayment(id, bookingId) : {};
    res.status(201).json({ id, ...confirmation });
  });
  app.post("/api/payments/:id/void", auth, async (req, res) => {
    const payment = await db
      .prepare(`SELECT p.*, i.deleted_at, i.cancelled_at, b.status AS booking_status FROM payments p
        JOIN invoices i ON i.id=p.invoice_id LEFT JOIN bookings b ON b.id=i.booking_id
        WHERE p.id=? AND p.voided_at IS NULL`)
      .get(req.params.id);
    if (!payment) throw error(404, "Active payment not found.");
    const reason = string(req.body.reason, "correction reason", 200);
    if (reason.length < 4) throw error(400, "Please explain the correction.");
    const replacement = req.body.replacement;
    if (replacement != null) {
      if (!payment.deleted_at || !payment.booking_status)
        throw error(409, "Only payments on a deleted booking invoice can be replaced here.");
      if (payment.cancelled_at || payment.booking_status === "cancelled")
        throw error(409, "A payment on a cancelled booking or invoice can only be voided.");
    }
    const replacementAmount = replacement == null ? 0 : amount(replacement.amount);
    if (replacement != null && !validDate(replacement.date)) throw error(400, "Choose a valid payment date.");
    const replacementId = replacement == null ? null : "PAY-" + randomBytes(6).toString("hex");
    const replacementRequired = "AND (? IS NULL OR EXISTS (SELECT 1 FROM payments WHERE id=?))";
    const noRefund = "AND NOT EXISTS (SELECT 1 FROM invoice_refunds WHERE invoice_id=?)";
    const results = await db.batch([
      ...(replacementId ? [db.prepare(`
        INSERT INTO payments (id,invoice_id,amount,date)
        SELECT ?,i.id,?,? FROM invoices i JOIN payments p ON p.invoice_id=i.id
        JOIN bookings b ON b.id=i.booking_id
        WHERE p.id=? AND p.voided_at IS NULL AND i.deleted_at IS NOT NULL AND i.cancelled_at IS NULL
          AND b.status<>'cancelled' AND i.paid-p.amount+?<=i.amount ${noRefund}
      `).bind(replacementId, replacementAmount, replacement.date, payment.id, replacementAmount,payment.invoice_id)] : []),
      db.prepare(
        `UPDATE invoices SET paid=paid+? WHERE id=? AND EXISTS
          (SELECT 1 FROM payments WHERE id=? AND voided_at IS NULL) ${replacementRequired} ${noRefund}`,
      ).bind(replacementAmount - payment.amount, payment.invoice_id, payment.id, replacementId, replacementId,payment.invoice_id),
      db.prepare(
        `UPDATE payments SET voided_at=CURRENT_TIMESTAMP,void_reason=? WHERE id=? AND voided_at IS NULL ${replacementRequired} ${noRefund}`,
      ).bind(reason, payment.id, replacementId, replacementId,payment.invoice_id),
    ]);
    if (!results.at(-1).meta.changes) {
      if (await db.prepare("SELECT 1 FROM invoice_refunds WHERE invoice_id=?").get(payment.invoice_id))
        throw error(409,"Payments cannot be voided after a refund.");
      if (replacementId) throw error(409, "Payment or booking changed, or the correction exceeds the invoice total.");
      throw error(404, "Active payment not found.");
    }
    res.json({ ok: true });
  });
  app.post("/api/invoices/:id/share", auth, async (req, res) => {
    const result = await db.prepare("UPDATE invoices SET shared_at=? WHERE id=? AND cancelled_at IS NULL AND deleted_at IS NULL")
      .run(new Date().toISOString(), req.params.id);
    if (!result.meta.changes) throw error(404, "Active invoice not found.");
    res.json({ ok: true });
  });
  function receiptNumber(id) {
    return "RCP-" + createHash("sha256").update(id).digest("hex").slice(0, 14).toUpperCase();
  }
  app.get("/api/invoice/:token", async (req, res) => {
    const row = await db.prepare(`
      SELECT i.id,i.client,i.description,i.amount,i.paid,i.date,i.due,i.transport_fee,i.collaboration,i.cancelled_at,
        i.payment_mode,i.breakdown,EXISTS(SELECT 1 FROM invoice_proofs WHERE invoice_id=i.id) AS proof_pending,
        CASE WHEN b.status='cancelled' OR i.cancelled_at IS NOT NULL THEN NULL ELSE i.bank_details END AS bank_details,
        ${invoiceBookingFields}, b.service_id AS guide_service, b.duration AS calendar_duration,
        (SELECT sum(amount) FROM invoice_refunds WHERE invoice_id=i.id) AS refunded,
        (
          SELECT json_group_array(json_object('amount',p.amount,'date',p.date,'id',p.id) ORDER BY p.date,p.rowid)
          FROM payments p WHERE p.invoice_id=i.id AND p.voided_at IS NULL
        ) AS payment_history
      FROM invoices i LEFT JOIN bookings b ON b.id=i.booking_id WHERE i.token=? AND i.deleted_at IS NULL
    `).get(req.params.token);
    if (!row) throw error(404, "This invoice link is not valid.");
    const { payment_history,guide_service,calendar_duration,refunded,...fields } = row;
    const invoice = readInvoice(fields);
    if (invoice.cancelled_at && invoice.collaboration) delete invoice.collaboration.paymentTerms;
    const s = await settings();
    const history = JSON.parse(payment_history);
    res.json({
      invoice,
      ...(refunded && { refunded }),
      ...(invoice.booking_status === "confirmed" && !invoice.cancelled_at && {
        appointment:{ duration:calendar_duration,guide:await preparationGuide(guide_service) },
      }),
      payments: history.map(({ amount, date }) => ({ amount, date })),
      receipts: history.map(({ id, amount, date }) => ({ receipt: receiptNumber(id), amount, date })),
      today: todayAtStudio(s.timezone),
      settings: {
        businessName: s.businessName,
        location: s.location,
        email: s.email,
        phone: s.phone,
        currency: s.currency,
        timezone: s.timezone,
      },
    });
  });
  app.patch("/api/invoices/:id/payment", auth, async (req, res) => {
    const invoice = await db
      .prepare(`SELECT i.*, b.status AS booking_status FROM invoices i
        LEFT JOIN bookings b ON b.id=i.booking_id WHERE i.id=? AND i.deleted_at IS NULL`)
      .get(req.params.id);
    if (!invoice) throw error(404, "Invoice not found.");
    if (invoice.cancelled_at) throw error(409, "This invoice has been cancelled.");
    if (invoice.booking_status === "cancelled") throw error(409, "This booking has been cancelled.");
    const proof = req.body.proof_id ?? null;
    const expected = req.body.expectedPaid;
    if (expected !== undefined && (res.locals.studioSession.is_tester || req.body.verified !== true ||
      expected !== invoice.paid || req.body.expectedTotal !== invoice.amount))
      throw error(409,"Check the invoice balance and verify the bank transaction again.");
    if (proof !== null && res.locals.studioSession.is_tester) throw error(403, "Only the owner can verify a transfer.");
    const payment = amount(req.body.amount);
    if (invoice.paid + payment > invoice.amount)
      throw error(400, "Payment exceeds the remaining balance.");
    const date = req.body.date || todayAtStudio((await settings()).timezone);
    if (!validDate(date)) throw error(400, "Choose a valid payment date.");
    const paymentId = "PAY-" + randomBytes(6).toString("hex");
    const [inserted] = await db.batch([
      db.prepare(`
        INSERT INTO payments (id,invoice_id,amount,date)
        SELECT ?,id,?,? FROM invoices WHERE id=? AND cancelled_at IS NULL AND deleted_at IS NULL AND paid+?<=amount
          AND NOT EXISTS (SELECT 1 FROM bookings WHERE id=invoices.booking_id AND status='cancelled')
          AND (SELECT id FROM invoice_proofs WHERE invoice_id=invoices.id AND previous_paid=invoices.paid
            AND previous_total=invoices.amount AND reported_amount=? AND reported_date=?) IS ?
          AND (SELECT id FROM invoice_proofs WHERE invoice_id=invoices.id) IS ?
          AND (? IS NULL OR (paid=? AND amount=?))
      `)
        .bind(paymentId, payment, date, invoice.id, payment, payment, date, proof, proof,
          expected ?? null, invoice.paid, invoice.amount),
      db.prepare("UPDATE invoices SET paid=paid+? WHERE id=? AND EXISTS (SELECT 1 FROM payments WHERE id=?)")
        .bind(payment, invoice.id, paymentId),
    ]);
    if (!inserted.meta.changes) throw error(409, "The invoice changed. Refresh Studio before recording a payment.");
    res.json({ ok: true, ...await confirmAfterPayment(invoice.id, invoice.booking_id) });
  });
  async function confirmAfterPayment(id, bookingId) {
    try {
      const b = bookingId && (await db.prepare("SELECT * FROM bookings WHERE id=? AND status='pending'").get(bookingId));
      if (!b) return { confirmed: false };
      const invoice = await db.prepare("SELECT paid, amount, payment_mode, due FROM invoices WHERE id=? AND deleted_at IS NULL").get(id);
      if (!invoice) return { confirmed: false };
      const today = todayAtStudio((await settings()).timezone);
      const minimum = invoice.due <= today ? invoice.amount : paymentToConfirm(invoice.amount, b.date, today, invoice.payment_mode);
      if (invoice.paid < minimum) return { confirmed: false };
      // Calendar refresh can yield to a payment correction. Recheck at the slot write.
      await confirmBooking(b, b.transport_fee, { ...invoice, id, minimum });
    } catch (e) {
      if (e.status !== 409 && e.status !== 400) console.error(e);
      return {
        confirmed: false,
        confirmError: e.status === 409 || e.status === 400 ? e.message :
          "Payment recorded, but the booking could not be confirmed. Confirm it from Bookings.",
      };
    }
    return { confirmed: true };
  }
  function expenseValues(b) {
    const description = string(b?.description, "expense description", 500),
      category = string(b.category, "expense category", 50),
      total = amount(b.amount);
    if (!expenseCategories.includes(category))
      throw error(400, "Choose an expense category.");
    if (!validDate(b.date)) throw error(400, "Choose a valid expense date.");
    return {description,category,amount:total,date:b.date};
  }
  app.post("/api/expenses", auth, async (req, res) => {
    const b = req.body;
    if (b?.items !== undefined) {
      if (res.locals.studioSession.is_tester) throw error(403,"Only the owner can import expenses.");
      if (!Array.isArray(b.items) || !b.items.length || b.items.length > 50 || !/^[a-f0-9-]{36}$/i.test(b.batchId))
        throw error(400,"Choose between 1 and 50 expenses.");
      const rows = b.items.map(expenseValues);
      const invoice = b.invoice_id ? string(b.invoice_id,"invoice",80) : null;
      // One insert commits the entire selection, including on D1. A retry cannot add a second copy.
      const result = await db.prepare(`INSERT INTO expenses(id,description,category,amount,date,invoice_id)
        SELECT ? || key, json_extract(value,'$.description'), json_extract(value,'$.category'),
          json_extract(value,'$.amount'), json_extract(value,'$.date'), ?
        FROM json_each(?) WHERE (? IS NULL OR EXISTS (SELECT 1 FROM invoices WHERE id=? AND deleted_at IS NULL))
          AND NOT EXISTS (SELECT 1 FROM expenses WHERE id GLOB ?)`)
        .run(`EXP-${b.batchId}-`,invoice,JSON.stringify(rows),invoice,invoice,`EXP-${b.batchId}-*`);
      if (!result.meta.changes) throw error(409,"Check the invoice or look for a previous import in Income.");
      return res.status(201).json({count:rows.length});
    }
    const {description,category,amount:total} = expenseValues(b);
    const id = "EXP-" + randomBytes(6).toString("hex").toUpperCase();
    await db.prepare("INSERT INTO expenses(id,description,category,amount,date) VALUES (?,?,?,?,?)").run(
      id,
      description,
      category,
      total,
      b.date,
    );
    res.status(201).json({ id });
  });
  app.delete("/api/expenses/:id", auth, async (req, res) => {
    const row = await db
      .prepare("SELECT id FROM expenses WHERE id=?")
      .get(req.params.id);
    if (!row) throw error(404, "Expense not found.");
    await db.prepare("DELETE FROM expenses WHERE id=?").run(req.params.id);
    res.json({ ok: true });
  });
  app.patch("/api/expenses/:id", auth, async (req, res) => {
    if (!(await db.prepare("SELECT id FROM expenses WHERE id=?").get(req.params.id)))
      throw error(404, "Expense not found.");
    const b = expenseValues(req.body);
    const updated = await db.prepare(
      "UPDATE expenses SET description=?,category=?,amount=?,date=? WHERE id=?",
    ).run(b.description, b.category, b.amount, b.date, req.params.id);
    if (!updated.meta.changes) throw error(404, "Expense not found.");
    res.json({ ok: true });
  });
  app.put("/api/services/:id", auth, async (req, res) => {
    const b = req.body;
    const name = string(b.name, "service name", 100),
      category = string(b.category, "category", 50),
      description = string(b.description, "description", 1000);
    const price = amount(b.price),
      duration = amount(b.duration, 480);
    if (duration % 30)
      throw error(400, "Duration must be a multiple of 30 minutes.");
    if (req.params.id === "new")
      await db.prepare(
        "INSERT INTO services (name,category,description,price,duration) VALUES (?,?,?,?,?)",
      ).run(name, category, description, price, duration);
    else {
      if (
        !await db
          .prepare("SELECT id FROM services WHERE id=?")
          .get(Number(req.params.id))
      )
        throw error(404, "Service not found.");
      await db.prepare(
        "UPDATE services SET name=?,category=?,description=?,price=?,duration=?,active=? WHERE id=?",
      ).run(
        name,
        category,
        description,
        price,
        duration,
        b.active === false || b.active === 0 ? 0 : 1,
        Number(req.params.id),
      );
    }
    res.json({ ok: true });
  });
  async function saveSettings(req, res) {
    const patch = req.method === "PATCH";
    const b = patch ? { ...await settings(), ...req.body } : req.body;
    const next = {
      businessName: string(b.businessName, "business name", 80),
      tagline: string(b.tagline, "tagline", 150),
      location: string(b.location, "location", 150),
      phone: string(b.phone || "", "phone", 40, false),
      email: string(b.email || "", "email", 200, false),
      bankDetails: string(b.bankDetails || "", "bank details", 1000, false),
      bookingNote: string(b.bookingNote || "", "booking note", 500, false),
      currency: string(b.currency, "currency", 3),
      timezone: string(b.timezone, "timezone", 100),
      hoursStart: b.hoursStart,
      hoursEnd: b.hoursEnd,
      openDays: b.openDays,
      bufferMinutes: b.bufferMinutes === undefined
        ? (await settings()).bufferMinutes
        : Number(b.bufferMinutes),
    };
    if (!Number.isInteger(next.bufferMinutes) || next.bufferMinutes < 0 || next.bufferMinutes > 180)
      throw error(400, "Choose a booking gap from 0 to 180 minutes.");
    if (
      !["IDR", "USD", "SGD", "MYR", "AUD", "GBP", "EUR"].includes(next.currency)
    )
      throw error(400, "Choose a supported currency.");
    try {
      new Intl.DateTimeFormat("en", { timeZone: next.timezone }).format();
    } catch {
      throw error(400, "Choose a valid timezone.");
    }
    const start = !patch || Object.hasOwn(req.body, "hoursStart") ? minutes(next.hoursStart) : null;
    const end = !patch || Object.hasOwn(req.body, "hoursEnd") ? minutes(next.hoursEnd) : null;
    const invalidHours = () => error(400, "Closing time must be after opening time.");
    if (start !== null && end !== null && end <= start) throw invalidHours();
    if (
      !Array.isArray(next.openDays) ||
      !next.openDays.length ||
      !next.openDays.every((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    )
      throw error(400, "Choose at least one working day.");
    const encoded = Object.fromEntries(Object.entries(next)
      .filter(([key]) => !patch || Object.hasOwn(req.body, key))
      .map(([key, value]) => [key, JSON.stringify(value)]));
    if (!Object.keys(encoded).length) return res.json({ ok: true });
    const compareStoredHours = (start === null) !== (end === null);
    const { results: updated } = await db.prepare(`
      UPDATE settings SET value=changes.value
      FROM json_each(?) AS changes WHERE settings.key=changes.key
      AND (
        ? IS NULL OR (? AND settings.key <> 'currency')
        OR (SELECT value FROM settings WHERE key='currency') = ?
        OR (
          NOT EXISTS (SELECT 1 FROM bookings) AND NOT EXISTS (SELECT 1 FROM invoices)
          AND NOT EXISTS (SELECT 1 FROM expenses)
        )
      )
      ${compareStoredHours ? `AND COALESCE(?, (
        SELECT json_extract(value, '$') FROM settings WHERE key='hoursStart'
      )) < COALESCE(?, (
        SELECT json_extract(value, '$') FROM settings WHERE key='hoursEnd'
      ))` : ""}
      RETURNING key
    `).bind(
      JSON.stringify(encoded), encoded.currency ?? null, Number(patch), encoded.currency ?? null,
      ...(compareStoredHours ? [start === null ? null : next.hoursStart, end === null ? null : next.hoursEnd] : []),
    ).all();
    if (compareStoredHours && !updated.length) throw invalidHours();
    if (!patch && !updated.length)
      throw error(
        400,
        "Currency cannot change once bookings or financial records exist. This keeps your income records consistent.",
      );
    const currencyLocked = patch && Object.hasOwn(encoded, "currency") && !updated.some(({ key }) => key === "currency");
    res.json(currencyLocked ? { ok: true, currencyLocked } : { ok: true });
  }
  app.put("/api/settings", auth, saveSettings);
  app.patch("/api/settings", auth, saveSettings);
  app.post("/api/blocked-dates", auth, async (req, res) => {
    if (!validDate(req.body.date) || req.body.date < todayAtStudio((await settings()).timezone))
      throw error(400, "Choose today or a future date.");
    await db.prepare("INSERT OR IGNORE INTO blocked_dates VALUES (?)").run(
      req.body.date,
    );
    res.json({ ok: true });
  });
  app.delete("/api/blocked-dates/:date", auth, async (req, res) => {
    await db.prepare("DELETE FROM blocked_dates WHERE date=?").run(req.params.date);
    res.json({ ok: true });
  });
  app.use("/api", async (req, res) => res.status(404).json({ error: "Not found." }));
  mountAssets?.(app);
  app.use((err, req, res, _next) => {
    if (!err.status) console.error(err.message);
    res.status(err.status || 500).json({
      error: err.status ? err.message : "Something went wrong. Please try again.",
    });
  });
  return app;
}
