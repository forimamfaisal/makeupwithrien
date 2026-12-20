import { addDays } from "../shared/studio-time.js";
import { bookingPayment, daysBetween, moneyAlerts, openBooking, paymentToConfirm } from "../shared/money-alerts.js";
import { feeSubtotal } from "../shared/invoice-withholding.js";
import { collaborationShoots } from "./studio-booking-time.js";

export const defaults = { preparation: 30, travel: 30, hidden: [], greeting: "Rien" };
export const valueOf = (data, key, fallback = []) => data.tools?.[key]?.value ?? fallback;
export const planner = data => valueOf(data, "planner", defaults);
export const contactNumber = phone => (phone || "").replace(/\D/g, "").replace(/^0/, "62");
export const matchingContact = (profile, booking) =>
  (contactNumber(profile.phone).length >= 7 && contactNumber(profile.phone) === contactNumber(booking.phone)) ||
  (profile.email && profile.email.toLowerCase() === booking.email?.toLowerCase());
export const linkedProfile = (data, booking) => valueOf(data, "clients").find(c => c.bookings.includes(booking.id));
export const activeInvoice = i => !i.cancelled_at && !i.deleted_at && i.booking_status !== "cancelled";
export const earned = b => b.status === "confirmed" || b.status === "completed";
export const sum = (rows, get = row => row.amount) => rows.reduce((total, row) => total + get(row), 0);
export const upcoming = (data, b) => b.date > data.today || (b.date === data.today && b.time >= data.now);
export const mins = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
export const stockNeeded = item => item.shopping || item.quantity <= item.minimum;
export const expiresSoon = (item, today) => item.expires && item.expires <= addDays(today, 30);

export function notifications(data) {
  const alerts = data.invoices.filter(i => i.proof && activeInvoice(i))
    .map(i => ({ text: `Verify transfer: ${i.client} · ${i.id}`, invoice: i.id }));
  const linked = new Map(data.invoices.filter(activeInvoice).map(i => [i.booking_id,i]));
  for (const b of data.bookings) {
    const invoice = linked.get(b.id);
    if (b.status === "pending" && !b.changeRequest && invoice) {
      if (invoice.proof_pending) continue;
      const minimum = invoice.due <= data.today ? invoice.amount : paymentToConfirm(invoice.amount,b.date,data.today,invoice.payment_mode);
      if (invoice.paid >= minimum) {
        alerts.push({ text:`Payment received, check availability: ${b.name} · ${b.date}`, booking:b.id, priority:true });
        continue;
      }
    }
    if (b.changeRequest || b.status === "pending")
      alerts.push({ text: `${b.changeRequest ? "Change request" : "Pending request"}: ${b.name} · ${b.date}`, booking: b.id });
  }
  for (const i of data.invoices) {
    if (i.collaboration?.pph21 && i.paid && !i.collaboration.taxRefs?.buktiPotong && activeInvoice(i))
      alerts.push({ text:`Bukti Potong missing: ${i.client} · ${i.id}`, invoice:i.id });
  }
  for (const group of Object.values(moneyAlerts({ ...data, invoices:data.invoices.filter(activeInvoice) }))) {
    for (const item of group) if (!item.invoice?.proof_pending) alerts.push({
      text: `${item.kind === "deposit" && item.deposit < item.total ? "Deposit outstanding" :
        item.kind === "overdue" ? "Overdue" : "Balance due"}: ${item.name} · ${item.due}`,
      invoice: item.invoice?.id, booking: item.booking?.id,
    });
  }
  for (const item of valueOf(data, "kit")) {
    if (stockNeeded(item)) alerts.push({ text: `Restock ${item.name} · ${item.quantity} left`, page: "Kit" });
    if (expiresSoon(item, data.today)) alerts.push({ text: `${item.name} · ${item.expires < data.today ? "Expired" : "Expires"} ${item.expires}`, page: "Kit" });
  }
  return alerts;
}

export function dayPlan(data, date) {
  const { travel, preparation } = planner(data);
  const slots = [
    ...data.bookings.filter(b => b.date === date && b.status !== "cancelled")
      .map(b => ({ booking: b, name: b.name, start: b.time, end: mins(b.time) + b.duration })),
    ...[...collaborationShoots(data), ...(data.googleBusy ?? [])].filter(s => s.date === date)
      .map(s => ({ name: s.brand ? `Shoot: ${s.brand}` : "Google Calendar", start: s.start, end: mins(s.end) })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  let lastEnd = 0;
  return slots.map(slot => {
    const arrival = mins(slot.start);
    const leave = arrival - (slot.booking ? travel : 0);
    const prep = leave - (slot.booking ? preparation : 0);
    const short = lastEnd > 0 && prep < lastEnd;
    if (slot.booking?.status !== "pending") lastEnd = Math.max(lastEnd, slot.end);
    return { ...slot, prep, leave, short };
  });
}

export function insights(data, from, to) {
  const inRange = row => row.date >= from && row.date <= to;
  const requests = data.bookings.filter(inRange);
  const jobs = requests.filter(earned);
  const invoices = data.invoices.filter(activeInvoice);
  const byBooking = new Map(invoices.map(i => [i.booking_id, i]));
  const payment = b => bookingPayment(b, byBooking.get(b.id));
  const packages = new Map();
  for (const b of jobs) packages.set(b.service_name, (packages.get(b.service_name) ?? 0) + 1);
  const clients = valueOf(data, "clients").filter(c => jobs.some(b => c.bookings.includes(b.id)));
  const returning = clients.filter(c => data.bookings.filter(b =>
    c.bookings.includes(b.id) && earned(b) && b.date <= to).length > 1);
  const payments = data.payments.filter(inRange);
  const refunds = (data.refunds || []).filter(inRange);
  const costs = data.expenses.filter(inRange);
  const expenses = [...costs,...refunds];
  const issued = invoices.filter(inRange);
  const brand = issued.filter(i => i.collaboration);
  const brandFees = sum(brand,i => feeSubtotal(i.collaboration));
  const personal = sum(issued.filter(i => !i.collaboration));
  const other = sum(brand.filter(i => !i.collaboration.pph21),i => i.collaboration.deduction?.amount ?? 0);
  const aging = [0,0,0,0];
  for (const row of invoices) {
    const days = daysBetween(row.due,data.today);
    aging[days <= 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : 3] += Math.max(0,row.amount-row.paid);
  }
  const income = sum(payments);
  const months = new Map();
  for (const [key, rows] of [["received", payments], ["spent", expenses]]) {
    for (const row of rows) {
      const month = row.date.slice(0, 7);
      if (!months.has(month)) months.set(month, { received: 0, spent: 0 });
      months.get(month)[key] += row.amount;
    }
  }
  return {
    income, net: income - sum(expenses), jobs: jobs.length, requests: requests.length,
    aging, refunded:sum(refunds), brand:brandFees, personal, other,
    billedMargin:personal + brandFees - other - sum(costs),
    ppn:sum(brand,i => i.collaboration.tax?.ppn ?? 0),
    pph:sum(brand.filter(i => i.collaboration.pph21),i => i.collaboration.deduction.amount),
    average: jobs.length ? Math.round(sum(jobs, b => payment(b).total) / jobs.length) : 0,
    outstanding: sum(invoices.filter(inRange), i => Math.max(0, i.amount - i.paid)),
    forecast: sum(jobs.filter(b => b.status === "confirmed" && upcoming(data, b) && !b.deletedInvoice),
      b => Math.max(0, payment(b).balance)),
    clients: clients.length, returning: returning.length,
    packages: [...packages].sort((a, b) => b[1] - a[1]), months: [...months].sort(([a], [b]) => a.localeCompare(b)),
  };
}

export const templates = {
  confirmation: ["Booking confirmation", "Halo {name}, jadwal {service} pada {date} pukul {time} sudah dikonfirmasi. Sampai ketemu!", "Hi {name}, your {service} appointment is confirmed for {date} at {time}. See you then!"],
  deposit: ["Deposit", "Halo {name}, sisa DP untuk {service} adalah {deposit}. Mohon kirim bukti transfer untuk dicek, ya.", "Hi {name}, your remaining deposit for {service} is {deposit}. Please share proof of payment for review."],
  balance: ["Final payment (H-7)", "Halo {name}, sisa pembayaran {service} adalah {balance}, jatuh tempo {due}. Terima kasih!", "Hi {name}, the remaining balance for {service} is {balance}, due {due}. Thank you!"],
  tomorrow: ["Tomorrow (H-1)", "Halo {name}, mengingatkan jadwal makeup besok {date} pukul {time}. Lokasi: {location}.", "Hi {name}, a reminder for tomorrow, {date} at {time}. Location: {location}."],
  prep: ["Preparation", "Halo {name}, sebelum makeup mohon cuci wajah, keringkan rambut dan pakai atasan berkancing atau longgar, ya.", "Hi {name}, please arrive with clean skin and dry hair. A loose or button-down top helps protect your makeup."],
  thanks: ["Thank you", "Terima kasih sudah memilih {studio}, {name}. Semoga acaranya menyenangkan!", "Thanks for choosing {studio}, {name}. I hope you enjoyed your event!"],
  review: ["Review request", "Halo {name}, boleh cerita bagaimana pengalaman makeup dengan {studio}? Masukannya berarti banget buat kami.", "Hi {name}, how was your makeup experience with {studio}? I'd love your feedback."],
};

export function messageIssue(kind, b, invoice, today) {
  if (!b || b.status === "cancelled") return "Select an active booking.";
  if (kind === "confirmation" && b.status !== "confirmed") return "Only confirmed bookings can receive a confirmation.";
  if (kind === "tomorrow" && (b.status !== "confirmed" || b.date !== addDays(today, 1))) return "Choose a confirmed appointment for tomorrow.";
  if (["thanks", "review"].includes(kind) && b.status !== "completed") return "This message is for completed appointments.";
  if (["deposit", "balance"].includes(kind)) {
    if (!invoice || !activeInvoice(invoice) || invoice.paid >= invoice.amount || !openBooking(b.status))
      return "Choose an open booking with an unpaid invoice.";
    if (invoice.proof_pending) return "Review the client's transfer first.";
    if (kind === "deposit" && (invoice.payment_mode === "full" || invoice.due <= today || b.date <= addDays(today, 7) || invoice.paid >= Math.ceil(invoice.amount / 2)))
      return "No deposit is due. Review the final balance instead.";
  }
  return "";
}
