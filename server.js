import express from "express";
import { rienCatalog, bookingPolicy } from "./shared/catalog.js";
import { DEFAULT_STUDIO_TIMEZONE } from "./shared/studio-time.js";
import { migrateStudioName } from "./shared/studio-name.js";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createApp } from "./backend/api.js";
import { studioPush } from "./backend/studio-web-push.js";
import { sqliteAdapter } from "./backend/sqlite-adapter.js";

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
db.exec(readFileSync(join(root, "migrations/0005_booking_change_requests.sql"), "utf8"));
db.exec(readFileSync(join(root, "migrations/0006_reschedule_invoice_due.sql"), "utf8"));
const invoiceDeadlineMigration = readFileSync(join(root, "migrations/0007_reschedule_invoice_h7.sql"), "utf8");
db.exec(`BEGIN; ${invoiceDeadlineMigration} COMMIT;`);
db.exec(readFileSync(join(root, "migrations/0009_google_calendar.sql"), "utf8"));
db.exec(readFileSync(join(root, "migrations/0010_studio_push.sql"), "utf8"));
db.exec(readFileSync(join(root, "migrations/0011_studio_reminder_days.sql"), "utf8"));
db.exec(readFileSync(join(root, "migrations/0012_delete_bookings.sql"), "utf8"));
if (!db.prepare("PRAGMA table_info(bookings)").all().some(({ name }) => name === "transport_fee"))
  db.exec(readFileSync(join(root, "migrations/0013_booking_transport.sql"), "utf8"));
if (!db.prepare("PRAGMA table_info(invoices)").all().some(({ name }) => name === "transport_fee"))
  db.exec(readFileSync(join(root, "migrations/0014_invoice_transport.sql"), "utf8"));
if (!db.prepare("PRAGMA table_info(invoices)").all().some(({ name }) => name === "collaboration"))
  db.exec(readFileSync(join(root, "migrations/0016_collaboration_invoices.sql"), "utf8"));
if (!db.prepare("PRAGMA table_info(invoices)").all().some(({ name }) => name === "cancelled_at"))
  db.exec(readFileSync(join(root, "migrations/0017_invoice_cancellation.sql"), "utf8"));
if (!db.prepare("PRAGMA table_info(invoices)").all().some(({ name }) => name === "deleted_at"))
  db.exec(readFileSync(join(root, "migrations/0018_invoice_deletion.sql"), "utf8"));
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
  ["patokan", "TEXT NOT NULL DEFAULT ''"],
  ["maps_url", "TEXT NOT NULL DEFAULT ''"],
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
if (!db.prepare("PRAGMA table_info(bookings)").all().some(({ name }) => name === "calendar_sequence")) {
  const calendarMigration = readFileSync(join(root, "migrations/0004_booking_calendar.sql"), "utf8");
  db.exec(`BEGIN; ${calendarMigration} COMMIT;`);
}
if (!db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name='bookings_calendar_revision_v2'").get()) {
  const calendarDetailsMigration = readFileSync(join(root, "migrations/0015_booking_calendar_details.sql"), "utf8");
  db.exec(`BEGIN; ${calendarDetailsMigration} COMMIT;`);
}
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
  businessName: "byriendiaa",
  tagline: "Your moment, beautifully made.",
  location: "By appointment · Studio & on-location",
  currency: "IDR",
  timezone: DEFAULT_STUDIO_TIMEZONE,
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
migrateStudioName(db);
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
const port = Number(process.env.PORT || 3000);
createApp({
  database: sqliteAdapter(db),
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    tokenKey: process.env.GOOGLE_TOKEN_KEY,
    oauthBase: process.env.GOOGLE_OAUTH_BASE,
    apiBase: process.env.GOOGLE_API_BASE,
  },
  testerAccess,
  ownerSetupHash() {
    try {
      return readFileSync(join(dataDir, "owner-setup.hash"), "utf8").trim();
    } catch {
      return null;
    }
  },
  push: studioPush(process.env),
  previewTesterPush: process.env.STUDIO_PREVIEW_TESTER_PUSH === "1",
  mountAssets(app) {
    app.get("/", (req, res) => res.sendFile("home.html", { root: join(root, "dist") }));
    app.use(express.static(join(root, "dist")));
    app.get("/{*path}", (req, res) =>
      res.sendFile("index.html", { root: join(root, "dist") }),
    );
  },
}).listen(port, "0.0.0.0", () =>
  console.log(`byriendiaa is serving on port ${port}`),
);
