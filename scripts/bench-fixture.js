import { createHash, randomBytes, scryptSync } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { addDays, todayAtStudio } from "../shared/studio-time.js";

export const hash = (value) => createHash("sha256").update(value).digest("hex");
const migrations = new URL("../migrations/", import.meta.url);

export function seed(db) {
  db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON");
  for (const name of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort()) {
    db.exec(readFileSync(new URL(name, migrations), "utf8"));
  }
  const today = todayAtStudio();
  const day = (offset) => addDays(today, offset);
  const password = randomBytes(24).toString("hex");
  const setupKey = randomBytes(24).toString("hex");
  const salt = randomBytes(16).toString("hex");
  const passwordRow = salt + ":" + scryptSync(password, salt, 64).toString("hex");
  const testerAccess = { salt, hash: scryptSync(password, salt, 64).toString("hex"), expires: Date.now() + 3600000 };
  const session = randomBytes(32).toString("hex");
  const renewSession = () => db.prepare("INSERT OR REPLACE INTO sessions VALUES (?, ?, 0)").run(hash(session), Date.now() + 3600000);
  const token = (n) => n.toString(16).padStart(48, "0");
  const calendar = token(50000);
  const services = db.prepare("SELECT * FROM services WHERE active=1 ORDER BY id").all();
  const setting = db.prepare("INSERT OR REPLACE INTO settings VALUES (?, ?)");
  const overrides = {
    businessName: "Synthetic Benchmark Studio",
    phone: "+10000000000",
    email: "studio@example.invalid",
    location: "Synthetic Studio",
    bankDetails: "Synthetic Bank: 0000000000",
  };
  const insertBooking = db.prepare(`
    INSERT INTO bookings (id, service_id, service_name, price, duration, date, time, name, phone, email, notes, status, token, address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertInvoice = db.prepare(`
    INSERT INTO invoices (id, booking_id, client, email, description, amount, paid, date, due, phone, token, bank_details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertPayment = db.prepare("INSERT INTO payments VALUES (?, ?, ?, ?, ?, ?)");
  const insertExpense = db.prepare("INSERT INTO expenses(id,description,category,amount,date) VALUES (?, ?, ?, ?, ?)");
  const insertChange = db.prepare("INSERT INTO booking_change_requests (id, booking_id, kind, note, status) VALUES (?, ?, 'cancel', ?, ?)");
  function makeBooking(n, date, service, status, created = day(-1) + " 12:00:00", time = "09:00") {
    const client = "Synthetic Client " + (n % 800);
    insertBooking.run(
      "BK-" + n, service.id, service.name, service.price, service.duration,
      date, time, client, overrides.phone, `client-${n % 800}@example.invalid`,
      "Synthetic consultation: neutral finish, allow time for prep. No real contact or location data.",
      status, token(n), "100 Fictional Avenue, Example City", created,
    );
  }
  db.exec("BEGIN");
  try {
    for (const [key, value] of Object.entries(overrides)) setting.run(key, JSON.stringify(value));
    setting.run("auth_password", passwordRow);
    setting.run("auth_calendar_token", calendar);
    renewSession();
    for (let n = 0; n < 1200; n++) {
      const service = services[n % services.length];
      const date = day(-1825 + Math.floor(n * 1825 / 1200));
      const status = n % 10 === 0 ? "cancelled" : "completed";
      const created = addDays(date, -14) + " 12:00:00";
      makeBooking(n, date, service, status, created);
      if (n % 10 !== 0 && n % 5 !== 4) {
        const deposit = Math.floor(service.price / 2);
        insertInvoice.run(
          "INV-" + n, "BK-" + n, "Synthetic Client " + (n % 800), `client-${n % 800}@example.invalid`,
          service.name + " plus synthetic onsite transport quote", service.price, service.price,
          addDays(date, -14), addDays(date, -7), overrides.phone, token(n), overrides.bankDetails, created,
        );
        insertPayment.run("PAY-A-" + n, "INV-" + n, deposit, addDays(date, -14), null, null);
        insertPayment.run("PAY-B-" + n, "INV-" + n, service.price - deposit, date, null, null);
        if (n % 29 === 0) insertPayment.run("PAY-V-" + n, "INV-" + n, deposit, date, created, "Synthetic duplicate entry");
      }
      if (n % 4 === 0) insertChange.run("change-" + n, "BK-" + n, "Synthetic reviewed change", "declined");
    }
    for (let n = 0; n < 45; n++) {
      makeBooking(2000 + n, day(1 + n * 2), services[n % services.length], n < 4 ? "pending" : "confirmed", new Date().toISOString().slice(0, 10) + " 23:59:59");
    }
    insertChange.run("change-future", "BK-2001", "Synthetic pending request", "pending");
    for (let n = 0; n < 480; n++) {
      insertExpense.run("EXP-" + n, "Synthetic studio supplies and transport " + n,
        n % 2 ? "Products" : "Transport", 25000 + 1000 * n, day(-1825 + Math.floor(n * 1825 / 480)));
    }
    for (const offset of [13, 21, 33, 59]) db.prepare("INSERT INTO blocked_dates VALUES (?)").run(day(offset));
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  const settings = Object.fromEntries(db.prepare("SELECT * FROM settings WHERE key NOT LIKE 'auth_%'").all()
    .map(({ key, value }) => [key, JSON.parse(value)]));
  return { today, day, password, setupKey, testerAccess, session, renewSession, token, calendar, services, settings, makeBooking };
}
