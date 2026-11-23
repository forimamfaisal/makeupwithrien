import express from "express";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createApp } from "./api.js";
import { sqliteAdapter } from "./sqlite-adapter.js";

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
  phone: "",
  email: "",
  bankDetails: "",
  hoursStart: "09:00",
  hoursEnd: "17:00",
  openDays: [1, 2, 3, 4, 5, 6],
  bufferMinutes: 15,
  bookingNote:
    "Sample services and prices. Customize these in Studio settings before sharing with clients.",
};
for (const [key, value] of Object.entries(initial))
  db.prepare("INSERT OR IGNORE INTO settings VALUES (?, ?)").run(
    key,
    JSON.stringify(value),
  );
db.prepare(
  "UPDATE settings SET value=? WHERE key='businessName' AND value=?",
).run(JSON.stringify("Makeup with Rien"), JSON.stringify("Atelier Beauty"));
if (!db.prepare("SELECT id FROM services LIMIT 1").get()) {
  const stmt = db.prepare(
    "INSERT INTO services (name, category, description, price, duration) VALUES (?, ?, ?, ?, ?)",
  );
  stmt.run(
    "Signature soft glam",
    "Occasion",
    "A luminous complexion, softly defined eyes, and a look that feels like you. For celebrations, dinners, and everything in between.",
    650000,
    90,
  );
  stmt.run(
    "The bridal experience",
    "Bridal",
    "Thoughtful, long-wearing bridal artistry for your most meaningful day. Includes a consultation and premium lashes.",
    2500000,
    180,
  );
  stmt.run(
    "Graduation glow",
    "Occasion",
    "Camera-ready, fresh-faced makeup to celebrate your next chapter. Includes lashes and a finishing touch-up kit.",
    550000,
    90,
  );
  stmt.run(
    "Everyday elegance",
    "Everyday",
    "A polished, natural finish that enhances your features. Lightweight skin, a little definition, and effortless confidence.",
    400000,
    60,
  );
}
const port = Number(process.env.PORT || 3000);
createApp({
  database: sqliteAdapter(db),
  testerAccess,
  ownerSetupHash() {
    try {
      return readFileSync(join(dataDir, "owner-setup.hash"), "utf8").trim();
    } catch {
      return null;
    }
  },
  mountAssets(app) {
    app.use(express.static(join(root, "dist")));
    app.get("/{*path}", (req, res) =>
      res.sendFile(join(root, "dist", "index.html")),
    );
  },
}).listen(port, "0.0.0.0", () =>
  console.log(`Makeup with Rien is serving on port ${port}`),
);
