import { reminderDates, tomorrowJobs } from "./shared/studio-reminder-schedule.js";
import { balanceDeadline, bookingPayment, openBooking, paymentToConfirm } from "./src/money-alerts.js";

export function selectReminders({ bookings, invoices, today, tomorrow }) {
  const invoiceFor = new Map(invoices.map((invoice) => [invoice.booking_id, invoice]));
  const deposits = [], balances = [], shortNotice = [];
  for (const booking of bookings) {
    if (!openBooking(booking.status) || booking.date < today) continue;
    const payment = bookingPayment(booking, invoiceFor.get(booking.id));
    const deadline = balanceDeadline(booking.date);
    if (payment.paid < paymentToConfirm(payment.total, booking.date, today)) {
      if (deadline < today) shortNotice.push({ outstanding: payment.balance });
      else deposits.push(booking);
    }
    if (payment.balance > 0 && deadline === today) balances.push(booking);
  }
  return { jobs: tomorrowJobs(bookings, tomorrow), deposits, balances, shortNotice };
}

const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const short = (value, max) => Array.from((value || "").replace(/\s+/g, " ").trim()).slice(0, max).join("");

export function reminderMessage({ jobs, deposits, balances, shortNotice }, tomorrow, currency = "IDR") {
  if (!(jobs.length || deposits.length || balances.length || shortNotice.length)) return null;
  const title = [
    jobs.length && "Tomorrow: " + plural(jobs.length, "job"),
    deposits.length && deposits.length + " DP unpaid",
    shortNotice.length && shortNotice.length + " short-notice unpaid",
    balances.length && balances.length + " due H-7",
  ].filter(Boolean).join(" · ");
  const lines = jobs.slice(0, 8).map(({ time, name, patokan }) =>
    [time, short(name, 30).split(" ")[0], short(patokan, 36)].filter(Boolean).join(" · "));
  if (jobs.length > lines.length) lines.push("+" + plural(jobs.length - lines.length, "more job") + " in Studio");
  if (shortNotice.length) lines.push(new Intl.NumberFormat("id-ID", {
    style: "currency", currency, maximumFractionDigits: 0,
  }).format(shortNotice.reduce((total, { outstanding }) => total + outstanding, 0)) + " outstanding on short-notice bookings.");
  if (deposits.length || balances.length || shortNotice.length) lines.push("Open Studio to review payments.");
  return {
    title,
    body: lines.join("\n"),
    tag: "studio-reminder-" + tomorrow,
    section: jobs.length ? "jobs" : "payments",
    targetDate: tomorrow,
  };
}

export async function sendDailyReminders(db, send, scheduledTime) {
  const { today, tomorrow } = reminderDates(scheduledTime);
  const { results: devices } = await db.prepare("SELECT * FROM studio_push_subscriptions").all();
  if (!devices.length) return;
  const [{ results: bookings }, { results: invoices }, { results: currency }] = await db.batch([
    db.prepare(`SELECT id, date, time, name, patokan, price, transport_fee, status FROM bookings
      WHERE date >= ? AND (status='confirmed' OR (status='pending' AND created_at >= ?))
      ORDER BY date,time`).bind(today, new Date(scheduledTime - 86_400_000).toISOString().slice(0, 19).replace("T", " ")),
    db.prepare("SELECT booking_id, amount, paid FROM invoices WHERE booking_id IS NOT NULL"),
    db.prepare("SELECT value FROM settings WHERE key='currency'"),
  ]);
  const message = reminderMessage(selectReminders({ bookings, invoices, today, tomorrow }), tomorrow,
    currency.length ? JSON.parse(currency[0].value) : undefined);
  if (!message) return;
  let failures = 0;
  for (const device of devices) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(device.endpoint));
    const deviceHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const { meta } = await db.prepare(`INSERT OR IGNORE INTO studio_reminder_days (device_hash, day)
      SELECT ?, ? FROM studio_push_subscriptions WHERE endpoint=? AND p256dh=? AND auth=?`)
      .bind(deviceHash, tomorrow, device.endpoint, device.p256dh, device.auth).run();
    if (!meta.changes) continue;
    try {
      if (await send(device, message) === "failed") failures++;
    } catch {
      failures++;
    }
  }
  if (failures) throw new Error("Studio push delivery failed for " + failures + " devices.");
}
