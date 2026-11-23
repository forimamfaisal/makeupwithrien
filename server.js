import express from "express";
import { rienCatalog, bookingPolicy } from "./shared/catalog.js";
import helmet from "helmet";
import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const dataDir =
  process.env.DATA_DIR || resolve(root, "..", "..", "atelier-data");
mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(join(dataDir, "studio.sqlite"));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS services (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, price INTEGER NOT NULL, duration INTEGER NOT NULL, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS bookings (id TEXT PRIMARY KEY, service_id INTEGER REFERENCES services(id), service_name TEXT NOT NULL, price INTEGER NOT NULL, duration INTEGER NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL, notes TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS invoices (id TEXT PRIMARY KEY, booking_id TEXT UNIQUE REFERENCES bookings(id), client TEXT NOT NULL, email TEXT NOT NULL, description TEXT NOT NULL, amount INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, date TEXT NOT NULL, due TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS blocked_dates (date TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL REFERENCES invoices(id), amount INTEGER NOT NULL, date TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS expenses (id TEXT PRIMARY KEY, description TEXT NOT NULL, category TEXT NOT NULL, amount INTEGER NOT NULL, date TEXT NOT NULL);
`);
if (
  !db
    .prepare("PRAGMA table_info(sessions)")
    .all()
    .some((column) => column.name === "is_tester")
)
  db.exec(
    "ALTER TABLE sessions ADD COLUMN is_tester INTEGER NOT NULL DEFAULT 0",
  );
if (
  !db
    .prepare("PRAGMA table_info(payments)")
    .all()
    .some((column) => column.name === "voided_at")
)
  db.exec(
    "ALTER TABLE payments ADD COLUMN voided_at TEXT; ALTER TABLE payments ADD COLUMN void_reason TEXT",
  );
if (
  !db
    .prepare("PRAGMA table_info(bookings)")
    .all()
    .some((column) => column.name === "address")
)
  db.exec("ALTER TABLE bookings ADD COLUMN address TEXT NOT NULL DEFAULT ''");
for (const [name, type] of [
  ["party_size", "INTEGER NOT NULL DEFAULT 1"],
  ["ready_by", "TEXT NOT NULL DEFAULT ''"],
])
  if (
    !db
      .prepare("PRAGMA table_info(bookings)")
      .all()
      .some((column) => column.name === name)
  )
    db.exec("ALTER TABLE bookings ADD COLUMN " + name + " " + type);
function testerAccess() {
  try {
    const access = JSON.parse(
      readFileSync(join(dataDir, "tester-access.json"), "utf8"),
    );
    return access.expires > Date.now() ? access : null;
  } catch {
    return null;
  }
}
if (
  !db
    .prepare("PRAGMA table_info(bookings)")
    .all()
    .some((column) => column.name === "token")
)
  db.exec("ALTER TABLE bookings ADD COLUMN token TEXT");
for (const row of db
  .prepare("SELECT id FROM bookings WHERE token IS NULL")
  .all())
  db.prepare("UPDATE bookings SET token=? WHERE id=?").run(
    randomBytes(24).toString("hex"),
    row.id,
  );
const columns = db
  .prepare("PRAGMA table_info(invoices)")
  .all()
  .map((x) => x.name);
for (const [column, type] of [
  ["phone", "TEXT NOT NULL DEFAULT ''"],
  ["token", "TEXT"],
  ["shared_at", "TEXT"],
  ["bank_details", "TEXT NOT NULL DEFAULT ''"],
]) {
  if (!columns.includes(column))
    db.exec(`ALTER TABLE invoices ADD COLUMN ${column} ${type}`);
}
for (const invoice of db
  .prepare(
    "SELECT * FROM invoices WHERE paid>0 AND id NOT IN (SELECT invoice_id FROM payments)",
  )
  .all()) {
  db.prepare(
    "INSERT INTO payments (id,invoice_id,amount,date) VALUES (?,?,?,?)",
  ).run(
    "PAY-" + randomBytes(4).toString("hex"),
    invoice.id,
    invoice.paid,
    invoice.date,
  );
}
const initial = {
  businessName: "Makeup with Rien",
  tagline: "Your moment, beautifully made.",
  location: "By appointment · Studio & on-location",
  currency: "IDR",
  timezone: "Asia/Makassar",
  phone: "081779902804",
  email: "",
  bankDetails: "BCA\nNama pemilik: RIENDIA\nNomor rekening: 081289041956",
  hoursStart: "04:00",
  hoursEnd: "20:00",
  openDays: [0, 1, 2, 3, 4, 5, 6],
  bufferMinutes: 15,
  bookingNote: bookingPolicy,
};
for (const [key, value] of Object.entries(initial))
  db.prepare("INSERT OR IGNORE INTO settings VALUES (?, ?)").run(
    key,
    JSON.stringify(value),
  );
db.prepare(
  "UPDATE settings SET value=? WHERE key='businessName' AND value=?",
).run(JSON.stringify("Makeup with Rien"), JSON.stringify("Atelier Beauty"));
// Preserve all booking/invoice snapshots and never overwrite a customized menu.
const currentServices = db.prepare("SELECT * FROM services").all();
const placeholders = [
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
const untouchedSampleMenu =
  currentServices.length === 4 &&
  currentServices.every((service) =>
    placeholders.some(
      ([name, category, price, duration, description]) =>
        service.name === name &&
        service.category === category &&
        service.price === price &&
        service.duration === duration &&
        service.description === description &&
        service.active === 1,
    ),
  );
if (!currentServices.length || untouchedSampleMenu) {
  db.exec("BEGIN IMMEDIATE");
  try {
    if (untouchedSampleMenu) db.exec("UPDATE services SET active=0");
    const insert = db.prepare(
      "INSERT INTO services(name,category,description,price,duration) VALUES(?,?,?,?,?)",
    );
    for (const service of rienCatalog)
      insert.run(
        service.name,
        service.category,
        service.description,
        service.price,
        service.duration,
      );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
db.prepare(
  "UPDATE settings SET value=? WHERE key='bookingNote' AND value=?",
).run(
  JSON.stringify(bookingPolicy),
  JSON.stringify(
    "Sample services and prices. Customize these in Studio settings before sharing with clients.",
  ),
);
const settings = () =>
  Object.fromEntries(
    db
      .prepare("SELECT * FROM settings WHERE key NOT LIKE 'auth_%'")
      .all()
      .map((row) => [row.key, JSON.parse(row.value)]),
  );
const configured = () =>
  !!db.prepare("SELECT value FROM settings WHERE key='auth_password'").get();
const getPassword = () =>
  db.prepare("SELECT value FROM settings WHERE key='auth_password'").get()
    ?.value;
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
const amount = (value, max = 1000000000) => {
  if (!Number.isSafeInteger(value) || value <= 0 || value > max)
    throw error(400, "Enter a valid positive amount.");
  return value;
};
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
const todayAtStudio = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: settings().timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const nowAtStudio = () =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: settings().timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
function slots(date, duration) {
  const s = settings();
  if (
    !validDate(date) ||
    date < todayAtStudio() ||
    date > new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
  )
    return [];
  if (
    !s.openDays.includes(new Date(`${date}T12:00:00Z`).getUTCDay()) ||
    db.prepare("SELECT date FROM blocked_dates WHERE date=?").get(date)
  )
    return [];
  const bookings = db
    .prepare(
      "SELECT time, duration FROM bookings WHERE date=? AND status IN ('confirmed','completed')",
    )
    .all(date);
  const result = [];
  for (
    let start = minutes(s.hoursStart);
    start + duration <= minutes(s.hoursEnd);
    start += 30
  ) {
    if (date === todayAtStudio() && start <= minutes(nowAtStudio())) continue;
    if (
      !bookings.some(
        (b) =>
          start < minutes(b.time) + b.duration + s.bufferMinutes &&
          start + duration + s.bufferMinutes > minutes(b.time),
      )
    )
      result.push(timeString(start));
  }
  return result;
}
function newSession(res, req, tester = false) {
  const token = randomBytes(32).toString("hex");
  db.prepare("DELETE FROM sessions WHERE expires < ?").run(Date.now());
  db.prepare(
    "INSERT INTO sessions (hash, expires, is_tester) VALUES (?, ?, ?)",
  ).run(
    createHash("sha256").update(token).digest("hex"),
    Date.now() + (tester ? 2 * 3600000 : 7 * 86400000),
    tester ? 1 : 0,
  );
  res.cookie("atelier_session", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure || req.headers["x-forwarded-proto"] === "https",
    maxAge: 7 * 86400000,
    path: "/",
  });
}
function isAdmin(req) {
  const token = req.headers.cookie
    ?.split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith("atelier_session="))
    ?.split("=")[1];
  if (!token) return false;
  const session = db
    .prepare("SELECT * FROM sessions WHERE hash=? AND expires>?")
    .get(createHash("sha256").update(token).digest("hex"), Date.now());
  return !!session && (!session.is_tester || !!testerAccess());
}
const auth = (req, res, next) =>
  isAdmin(req) ? next() : next(error(401, "Please sign in to your studio."));
const app = express();
app.set("trust proxy", 1);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'", "https://*.devin.ai"],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
  }),
);
app.use(express.json({ limit: "32kb" }));
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  db.prepare(
    "UPDATE bookings SET status='cancelled', notes=notes || '\nAutomatically cancelled: no studio confirmation within 24 hours.' WHERE status='pending' AND created_at < datetime('now', '-24 hours')",
  ).run();
  if (
    !["GET", "HEAD"].includes(req.method) &&
    req.headers.origin &&
    req.headers.origin !== `${req.protocol}://${req.get("host")}` &&
    req.headers.origin !==
      `${req.headers["x-forwarded-proto"] || req.protocol}://${req.headers["x-forwarded-host"] || req.get("host")}`
  )
    return next(error(403, "Request origin not allowed."));
  next();
});
const attempts = new Map();
function limit(req, res, next) {
  // Auth throttles must not depend on caller-supplied forwarded IP headers.
  const key =
    (req.path === "/bookings" ? req.ip : req.socket.remoteAddress) +
    ":" +
    req.path;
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
app.get("/api/public", (req, res) =>
  res.json({
    settings: Object.fromEntries(
      Object.entries(settings()).filter(([key]) => key !== "bankDetails"),
    ),
    services: db.prepare("SELECT * FROM services WHERE active=1").all(),
    today: todayAtStudio(),
  }),
);
app.get("/api/auth", (req, res) =>
  res.json({ configured: configured(), authenticated: isAdmin(req) }),
);
app.post("/api/setup", limit, (req, res) => {
  if (configured())
    throw error(409, "Studio access is already set up. Please sign in.");
  let expected;
  try {
    expected = readFileSync(join(dataDir, "owner-setup.hash"), "utf8").trim();
  } catch {}
  const supplied = createHash("sha256")
    .update(typeof req.body.setupKey === "string" ? req.body.setupKey : "")
    .digest();
  if (
    !expected ||
    !/^[a-f\d]{64}$/i.test(expected) ||
    !timingSafeEqual(Buffer.from(expected, "hex"), supplied)
  )
    throw error(
      403,
      "A valid one-time owner setup key is required. Ask the app manager for your setup key.",
    );
  const password = string(req.body.password, "password", 200);
  if (password.length < 8)
    throw error(400, "Choose a password with at least 8 characters.");
  const salt = randomBytes(16).toString("hex");
  db.prepare("INSERT INTO settings VALUES ('auth_password', ?)").run(
    salt + ":" + scryptSync(password, salt, 64).toString("hex"),
  );
  newSession(res, req);
  res.json({ ok: true });
});
app.post("/api/login", limit, (req, res) => {
  const password = string(req.body.password, "password", 200);
  const stored = getPassword();
  if (!stored) throw error(400, "Set up your studio first.");
  const [salt, hash] = stored.split(":");
  if (
    !timingSafeEqual(Buffer.from(hash, "hex"), scryptSync(password, salt, 64))
  )
    throw error(401, "That password is not correct. Please try again.");
  newSession(res, req);
  res.json({ ok: true });
});
app.post("/api/tester-login", limit, (req, res) => {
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
  newSession(res, req, true);
  res.json({ ok: true });
});
app.post("/api/logout", (req, res) => {
  const token = req.headers.cookie
    ?.split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith("atelier_session="))
    ?.split("=")[1];
  if (token)
    db.prepare("DELETE FROM sessions WHERE hash=?").run(
      createHash("sha256").update(token).digest("hex"),
    );
  res.clearCookie("atelier_session", { path: "/" });
  res.json({ ok: true });
});
function partyQuote(service, raw) {
  const size = Number(raw ?? 1);
  if (!Number.isInteger(size) || size < 1 || size > 8)
    throw error(
      400,
      "Choose an exact group size from one to eight people. Larger groups need a studio quote.",
    );
  if (size > 1 && service.duration !== 120)
    throw error(
      400,
      "Groups with retouch or custom durations require a studio quote.",
    );
  return {
    size,
    duration: service.duration * size,
    price: service.price * size,
  };
}
const validClock = (value) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
app.get("/api/availability", (req, res) => {
  const service = db
    .prepare("SELECT * FROM services WHERE id=? AND active=1")
    .get(Number(req.query.service));
  if (!service) throw error(404, "Service not found.");
  if (!validDate(req.query.date)) throw error(400, "Choose a valid date.");
  const date = req.query.date,
    s = settings();
  const quote = partyQuote(service, req.query.party_size),
    ready = req.query.ready_by || "";
  if (ready && !validClock(ready))
    throw error(400, "Choose a valid ready-by time.");
  const available = slots(date, quote.duration).filter(
    (time) => !ready || minutes(time) + quote.duration <= minutes(ready),
  );
  const reason = available.length
    ? ""
    : date < todayAtStudio()
      ? "This date has passed."
      : date > new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
        ? "Bookings open up to 90 days ahead."
        : !s.openDays.includes(new Date(date + "T12:00:00Z").getUTCDay())
          ? "The studio is closed on this weekday."
          : db.prepare("SELECT date FROM blocked_dates WHERE date=?").get(date)
            ? "The studio is unavailable on this date."
            : date === todayAtStudio()
              ? "No appointment fits the remaining studio hours today."
              : "No times remain for this service. Try a nearby date.";
  res.json({ slots: available, reason });
});
app.post("/api/bookings", limit, (req, res) => {
  const b = req.body;
  const service = db
    .prepare("SELECT * FROM services WHERE id=? AND active=1")
    .get(Number(b.service_id));
  if (!service) throw error(404, "Service not found.");
  const name = string(b.name, "name", 100),
    phone = string(b.phone, "phone number", 40),
    email = string(b.email || "", "email address", 200, false),
    notes = string(b.notes || "", "notes", 2000, false);
  const quote = partyQuote(service, b.party_size),
    ready = string(b.ready_by || "", "ready-by time", 5, false);
  if (
    (quote.size > 1 && !ready) ||
    (ready &&
      (!validClock(ready) || minutes(b.time) + quote.duration > minutes(ready)))
  )
    throw error(
      400,
      "Choose a ready-by time that allows two hours per person after the selected start.",
    );
  if (Number(b.quoted_price) !== quote.price)
    throw error(
      409,
      "The service price changed. Please review the current price and request again.",
    );
  if (!/^[+\d()\s-]{7,40}$/.test(phone))
    throw error(400, "Please enter a valid phone number.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw error(400, "Please enter a valid email address.");
  db.exec("BEGIN IMMEDIATE");
  try {
    if (!slots(b.date, quote.duration).includes(b.time))
      throw error(
        409,
        "That time is no longer available. Please choose another time.",
      );
    const id = "BK-" + randomBytes(4).toString("hex").toUpperCase();
    db.prepare(
      "INSERT INTO bookings (id,service_id,service_name,price,duration,date,time,name,phone,email,notes,token,address,party_size,ready_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      id,
      service.id,
      service.name + (quote.size > 1 ? " · " + quote.size + " people" : ""),
      quote.price,
      quote.duration,
      b.date,
      b.time,
      name,
      phone,
      email,
      notes,
      randomBytes(24).toString("hex"),
      string(b.address || "", "makeup address", 500, false),
      quote.size,
      ready,
    );
    db.exec("COMMIT");
    res.status(201).json({
      id,
      date: b.date,
      time: b.time,
      service: service.name,
      token: db.prepare("SELECT token FROM bookings WHERE id=?").get(id).token,
    });
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
});
app.get("/api/booking/:token", (req, res) => {
  const booking = db
    .prepare(
      "SELECT id, service_name, date, time, duration, price, status, party_size FROM bookings WHERE token=?",
    )
    .get(req.params.token);
  if (!booking) throw error(404, "Booking link not found.");
  const s = settings();
  res.json({
    booking,
    settings: {
      businessName: s.businessName,
      phone: s.phone,
      timezone: s.timezone,
      currency: s.currency,
    },
  });
});
app.get("/api/studio", auth, (req, res) =>
  res.json({
    bookings: db.prepare("SELECT * FROM bookings ORDER BY date,time").all(),
    invoices: db
      .prepare(
        "SELECT i.*, b.date AS appointment_date, b.time AS appointment_time FROM invoices i LEFT JOIN bookings b ON b.id=i.booking_id ORDER BY i.date DESC,i.created_at DESC",
      )
      .all(),
    payments: db
      .prepare(
        "SELECT * FROM payments WHERE voided_at IS NULL ORDER BY date DESC",
      )
      .all(),
    paymentHistory: db
      .prepare("SELECT * FROM payments ORDER BY date DESC")
      .all(),
    expenses: db.prepare("SELECT * FROM expenses ORDER BY date DESC").all(),
    services: db.prepare("SELECT * FROM services").all(),
    blockedDates: db
      .prepare("SELECT date FROM blocked_dates ORDER BY date")
      .all()
      .map((x) => x.date),
    settings: settings(),
    today: todayAtStudio(),
    now: nowAtStudio(),
  }),
);
app.patch("/api/bookings/:id/address", auth, (req, res) => {
  if (!db.prepare("SELECT id FROM bookings WHERE id=?").get(req.params.id))
    throw error(404, "Booking not found.");
  db.prepare("UPDATE bookings SET address=? WHERE id=?").run(
    string(req.body.address, "makeup address", 500),
    req.params.id,
  );
  res.json({ ok: true });
});
app.patch("/api/bookings/:id", auth, (req, res) => {
  if (!["confirmed", "completed", "cancelled"].includes(req.body.status))
    throw error(400, "Invalid booking status.");
  const b = db.prepare("SELECT * FROM bookings WHERE id=?").get(req.params.id);
  if (!b) throw error(404, "Booking not found.");
  if (b.status === "cancelled")
    throw error(
      400,
      "Cancelled bookings cannot be reopened. Create a new booking.",
    );
  if (b.status === "completed" && req.body.status !== "completed")
    throw error(400, "Completed appointments cannot be changed.");
  if (req.body.status === "confirmed" && b.status !== "confirmed") {
    if (!slots(b.date, b.duration).includes(b.time))
      throw error(
        409,
        "This time is no longer available. Contact the client to agree on another time before confirming.",
      );
    const start = minutes(b.time),
      buffer = settings().bufferMinutes;
    const updated = db
      .prepare(
        "UPDATE bookings SET status='confirmed' WHERE id=? AND NOT EXISTS(SELECT 1 FROM bookings other WHERE other.date=? AND other.id<>? AND other.status IN ('confirmed','completed') AND ? < CAST(substr(other.time,1,2) AS INTEGER)*60+CAST(substr(other.time,4,2) AS INTEGER)+other.duration+? AND ?+?+? > CAST(substr(other.time,1,2) AS INTEGER)*60+CAST(substr(other.time,4,2) AS INTEGER))",
      )
      .run(b.id, b.date, b.id, start, buffer, start, b.duration, buffer);
    if (!updated.changes)
      throw error(
        409,
        "Another appointment now occupies this time. Contact the client before confirming.",
      );
    return res.json({ ok: true });
  }
  db.prepare("UPDATE bookings SET status=? WHERE id=?").run(
    req.body.status,
    b.id,
  );
  res.json({ ok: true });
});
app.post("/api/invoices", auth, (req, res) => {
  const b = req.body;
  const client = string(b.client, "client name", 100),
    email = string(b.email || "", "email", 200, false),
    description = string(b.description, "description", 1000);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw error(400, "Please enter a valid email address.");
  const total = amount(b.amount),
    paid = b.paid ?? 0;
  if (!Number.isSafeInteger(paid) || paid < 0 || paid > total)
    throw error(400, "Payment must be between zero and the invoice total.");
  if (!validDate(b.date) || !validDate(b.due) || b.due < b.date)
    throw error(400, "Choose a due date on or after the invoice date.");
  if (
    b.booking_id &&
    !db.prepare("SELECT id FROM bookings WHERE id=?").get(b.booking_id)
  )
    throw error(400, "Booking not found.");
  if (
    b.booking_id &&
    db.prepare("SELECT id FROM invoices WHERE booking_id=?").get(b.booking_id)
  )
    throw error(409, "This booking already has an invoice.");
  const id = "INV-" + randomBytes(4).toString("hex").toUpperCase();
  const phone = string(b.phone || "", "phone number", 40, false);
  if (phone && !/^\+?[\d\s()-]{7,40}$/.test(phone))
    throw error(400, "Please enter a valid phone number.");
  db.exec("BEGIN");
  try {
    db.prepare(
      "INSERT INTO invoices (id,booking_id,client,email,description,amount,paid,date,due,phone,token,bank_details) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      id,
      b.booking_id || null,
      client,
      email,
      description,
      total,
      paid,
      b.date,
      b.due,
      phone,
      randomBytes(24).toString("hex"),
      settings().bankDetails,
    );
    if (paid > 0)
      db.prepare(
        "INSERT INTO payments (id,invoice_id,amount,date) VALUES (?,?,?,?)",
      ).run("PAY-" + randomBytes(6).toString("hex"), id, paid, b.date);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  res.status(201).json({ id });
});
app.post("/api/payments/:id/void", auth, (req, res) => {
  const payment = db
    .prepare("SELECT * FROM payments WHERE id=? AND voided_at IS NULL")
    .get(req.params.id);
  if (!payment) throw error(404, "Active payment not found.");
  const reason = string(req.body.reason, "correction reason", 200);
  if (reason.length < 4) throw error(400, "Please explain the correction.");
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("UPDATE invoices SET paid=paid-? WHERE id=?").run(
      payment.amount,
      payment.invoice_id,
    );
    db.prepare(
      "UPDATE payments SET voided_at=CURRENT_TIMESTAMP,void_reason=? WHERE id=?",
    ).run(reason, payment.id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  res.json({ ok: true });
});
app.post("/api/invoices/:id/share", auth, (req, res) => {
  const row = db
    .prepare("SELECT * FROM invoices WHERE id=?")
    .get(req.params.id);
  if (!row) throw error(404, "Invoice not found.");
  db.prepare("UPDATE invoices SET shared_at=? WHERE id=?").run(
    new Date().toISOString(),
    row.id,
  );
  res.json({ ok: true });
});
app.get("/api/invoice/:token", (req, res) => {
  const invoice = db
    .prepare(
      "SELECT i.id,i.client,i.description,i.amount,i.paid,i.date,i.due,i.bank_details,b.date AS appointment_date,b.time AS appointment_time FROM invoices i LEFT JOIN bookings b ON b.id=i.booking_id WHERE i.token=?",
    )
    .get(req.params.token);
  if (!invoice) throw error(404, "This invoice link is not valid.");
  const s = settings();
  res.json({
    invoice,
    payments: db
      .prepare(
        "SELECT amount,date FROM payments WHERE invoice_id=? AND voided_at IS NULL ORDER BY date",
      )
      .all(invoice.id),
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
app.patch("/api/invoices/:id/payment", auth, (req, res) => {
  const invoice = db
    .prepare("SELECT * FROM invoices WHERE id=?")
    .get(req.params.id);
  if (!invoice) throw error(404, "Invoice not found.");
  const payment = amount(req.body.amount);
  if (invoice.paid + payment > invoice.amount)
    throw error(400, "Payment exceeds the remaining balance.");
  const date = req.body.date || todayAtStudio();
  if (!validDate(date)) throw error(400, "Choose a valid payment date.");
  db.exec("BEGIN");
  try {
    db.prepare("UPDATE invoices SET paid=paid+? WHERE id=?").run(
      payment,
      invoice.id,
    );
    db.prepare(
      "INSERT INTO payments (id,invoice_id,amount,date) VALUES (?,?,?,?)",
    ).run("PAY-" + randomBytes(6).toString("hex"), invoice.id, payment, date);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  res.json({ ok: true });
});
app.post("/api/expenses", auth, (req, res) => {
  const b = req.body,
    description = string(b.description, "expense description", 500),
    category = string(b.category, "expense category", 50),
    total = amount(b.amount);
  if (
    !["Products", "Transport", "Tools & equipment", "Other"].includes(category)
  )
    throw error(400, "Choose an expense category.");
  if (!validDate(b.date)) throw error(400, "Choose a valid expense date.");
  const id = "EXP-" + randomBytes(6).toString("hex").toUpperCase();
  db.prepare("INSERT INTO expenses VALUES (?,?,?,?,?)").run(
    id,
    description,
    category,
    total,
    b.date,
  );
  res.status(201).json({ id });
});
app.delete("/api/expenses/:id", auth, (req, res) => {
  const row = db
    .prepare("SELECT id FROM expenses WHERE id=?")
    .get(req.params.id);
  if (!row) throw error(404, "Expense not found.");
  db.prepare("DELETE FROM expenses WHERE id=?").run(req.params.id);
  res.json({ ok: true });
});
app.patch("/api/expenses/:id", auth, (req, res) => {
  if (!db.prepare("SELECT id FROM expenses WHERE id=?").get(req.params.id))
    throw error(404, "Expense not found.");
  const b = req.body,
    description = string(b.description, "description", 500),
    category = string(b.category, "category", 40);
  if (
    !["Products", "Transport", "Tools & equipment", "Other"].includes(category)
  )
    throw error(400, "Choose a valid expense category.");
  if (!validDate(b.date)) throw error(400, "Choose a valid expense date.");
  db.prepare(
    "UPDATE expenses SET description=?,category=?,amount=?,date=? WHERE id=?",
  ).run(description, category, amount(b.amount), b.date, req.params.id);
  res.json({ ok: true });
});
app.put("/api/services/:id", auth, (req, res) => {
  const b = req.body;
  const name = string(b.name, "service name", 100),
    category = string(b.category, "category", 50),
    description = string(b.description, "description", 1000);
  const price = amount(b.price),
    duration = amount(b.duration, 480);
  if (duration % 30)
    throw error(400, "Duration must be a multiple of 30 minutes.");
  if (req.params.id === "new")
    db.prepare(
      "INSERT INTO services (name,category,description,price,duration) VALUES (?,?,?,?,?)",
    ).run(name, category, description, price, duration);
  else {
    if (
      !db
        .prepare("SELECT id FROM services WHERE id=?")
        .get(Number(req.params.id))
    )
      throw error(404, "Service not found.");
    db.prepare(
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
app.put("/api/settings", auth, (req, res) => {
  const b = req.body;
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
    bufferMinutes:
      b.bufferMinutes === undefined
        ? settings().bufferMinutes
        : Number(b.bufferMinutes),
  };
  if (
    !Number.isInteger(next.bufferMinutes) ||
    next.bufferMinutes < 0 ||
    next.bufferMinutes > 180
  )
    throw error(400, "Choose a booking gap from 0 to 180 minutes.");
  if (
    !["IDR", "USD", "SGD", "MYR", "AUD", "GBP", "EUR"].includes(next.currency)
  )
    throw error(400, "Choose a supported currency.");
  if (
    next.currency !== settings().currency &&
    (db.prepare("SELECT id FROM invoices LIMIT 1").get() ||
      db.prepare("SELECT id FROM bookings LIMIT 1").get() ||
      db.prepare("SELECT id FROM expenses LIMIT 1").get())
  )
    throw error(
      400,
      "Currency cannot change once bookings or financial records exist. This keeps your income records consistent.",
    );
  try {
    new Intl.DateTimeFormat("en", { timeZone: next.timezone }).format();
  } catch {
    throw error(400, "Choose a valid timezone.");
  }
  if (minutes(next.hoursEnd) <= minutes(next.hoursStart))
    throw error(400, "Closing time must be after opening time.");
  if (
    !Array.isArray(next.openDays) ||
    !next.openDays.length ||
    !next.openDays.every((n) => Number.isInteger(n) && n >= 0 && n <= 6)
  )
    throw error(400, "Choose at least one working day.");
  db.exec("BEGIN");
  try {
    for (const [key, value] of Object.entries(next))
      db.prepare("UPDATE settings SET value=? WHERE key=?").run(
        JSON.stringify(value),
        key,
      );
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  res.json({ ok: true });
});
app.post("/api/blocked-dates", auth, (req, res) => {
  if (!validDate(req.body.date) || req.body.date < todayAtStudio())
    throw error(400, "Choose today or a future date.");
  db.prepare("INSERT OR IGNORE INTO blocked_dates VALUES (?)").run(
    req.body.date,
  );
  res.json({ ok: true });
});
app.delete("/api/blocked-dates/:date", auth, (req, res) => {
  db.prepare("DELETE FROM blocked_dates WHERE date=?").run(req.params.date);
  res.json({ ok: true });
});
app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));
app.use(express.static(join(root, "dist")));
app.get("/{*path}", (req, res) =>
  res.sendFile(join(root, "dist", "index.html")),
);
app.use((err, req, res, next) => {
  if (!err.status) console.error(err.message);
  res.status(err.status || 500).json({
    error: err.status ? err.message : "Something went wrong. Please try again.",
  });
});
const port = Number(process.env.PORT || 3000);
app.listen(port, "0.0.0.0", () =>
  console.log(`Makeup with Rien is serving on port ${port}`),
);
