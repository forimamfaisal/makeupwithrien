import { reminderDates, tomorrowJobs } from "../shared/studio-reminder-schedule.js";
import { balanceDeadline, bookingPayment, openBooking, paymentToConfirm } from "../shared/money-alerts.js";

export function selectReminders({ bookings, invoices, today, tomorrow }) {
  const invoiceFor = new Map(invoices.map((invoice) => [invoice.booking_id, invoice]));
  const deposits = [], balances = [], shortNotice = [];
  for (const booking of bookings) {
    const invoice = invoiceFor.get(booking.id);
    if (invoice?.deleted_at || invoice?.proof_pending || !openBooking(booking.status) || booking.date < today) continue;
    const payment = bookingPayment(booking, invoice);
    const deadline = balanceDeadline(booking.date);
    if (deadline !== today && payment.paid < paymentToConfirm(payment.total, booking.date, today, invoice?.payment_mode)) {
      if (deadline < today) shortNotice.push({ outstanding: payment.balance });
      else if (invoice?.payment_mode !== "full") deposits.push(booking);
    }
    if (payment.balance > 0 && deadline === today) balances.push(booking);
  }
  return { jobs: tomorrowJobs(bookings, tomorrow), deposits, balances, shortNotice };
}

const short = (value, max) => Array.from((value || "").replace(/\s+/g, " ").trim()).slice(0, max).join("");

export function reminderMessage({ jobs, deposits, balances, shortNotice }, tomorrow, currency = "IDR") {
  if (!(jobs.length || deposits.length || balances.length || shortNotice.length)) return null;
  const title = [
    jobs.length && "Besok: " + jobs.length + " jadwal",
    deposits.length && deposits.length + " belum DP",
    shortNotice.length && shortNotice.length + " mendadak belum lunas",
    balances.length && balances.length + " pelunasan H-7",
  ].filter(Boolean).join(" · ");
  const lines = jobs.slice(0, 8).map(({ time, name, patokan }) =>
    [time, short(name, 30).split(" ")[0], short(patokan, 36)].filter(Boolean).join(" · "));
  if (jobs.length > lines.length) lines.push("+" + (jobs.length - lines.length) + " jadwal lagi di Studio");
  if (shortNotice.length) lines.push(new Intl.NumberFormat("id-ID", {
    style: "currency", currency, maximumFractionDigits: 0,
  }).format(shortNotice.reduce((total, { outstanding }) => total + outstanding, 0)) + " belum lunas (jadwal < H-7).");
  if (deposits.length || balances.length || shortNotice.length) lines.push("Buka Studio untuk cek pembayaran.");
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
    db.prepare(`SELECT booking_id, amount, paid, deleted_at, payment_mode,
      EXISTS (SELECT 1 FROM invoice_proofs WHERE invoice_id=invoices.id) AS proof_pending
      FROM invoices WHERE booking_id IS NOT NULL`),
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
