import { addDays } from "../shared/studio-time.js";

const dayNumber = (date) => Date.parse(date + "T00:00:00Z") / 86400000;
export const daysBetween = (from, to) => Math.round(dayNumber(to) - dayNumber(from));

export const openBooking = (status) => status === "pending" || status === "confirmed";
export const balanceDeadline = (date) => addDays(date, -7);
export const depositMinimum = (total) => Math.ceil(total / 2);
export const paymentToConfirm = (total, date, today) =>
  balanceDeadline(date) < today ? total : depositMinimum(total);

export function bookingPayment(booking, invoice) {
  const total = invoice ? invoice.amount : booking.price + (booking.transport_fee ?? 0);
  const paid = invoice ? invoice.paid : 0;
  return { total, paid, balance: total - paid };
}

// Each unpaid booking or invoice lands in one group: overdue first, then a
// balance due within `window` days of H-7, then a missing 50% deposit.
export function moneyAlerts({ bookings, invoices, today }, window = 7) {
  const invoiceFor = new Map(invoices.filter((i) => i.booking_id).map((i) => [i.booking_id, i]));
  const groups = { overdue: [], due: [], deposit: [] };
  const counted = new Set();
  for (const b of bookings) {
    const invoice = invoiceFor.get(b.id);
    if (invoice) counted.add(invoice.id);
    if (b.status === "cancelled" || (!invoice && (!openBooking(b.status) || b.date < today))) continue;
    const { total, paid, balance } = bookingPayment(b, invoice);
    if (paid >= total) continue;
    // Inside H-7 the full amount is due before the date can be secured.
    const half = depositMinimum(total);
    const deadline = balanceDeadline(b.date);
    const deposit = deadline < today ? paymentToConfirm(total, b.date, today) :
      paid < half && deadline === today ? total : half;
    const due = invoice ? invoice.due : deadline > today ? deadline : today;
    const item = {
      id: b.id,
      name: b.name,
      phone: b.phone,
      service: b.service_name,
      date: b.date,
      time: b.time,
      status: b.status,
      booking: b,
      invoice: invoice || null,
      total,
      paid,
      deposit,
      balance,
      due,
    };
    if (due < today) groups.overdue.push({ ...item, kind: "overdue", days: daysBetween(due, today) });
    else if (openBooking(b.status) && paid < deposit && b.date >= today)
      groups.deposit.push({ ...item, kind: "deposit", days: daysBetween(today, b.date) });
    else if (daysBetween(today, due) <= window)
      groups.due.push({ ...item, kind: "due", days: daysBetween(today, due) });
  }
  for (const i of invoices) {
    if (counted.has(i.id) || i.paid >= i.amount || i.booking_status === "cancelled") continue;
    const item = {
      id: i.id,
      name: i.client,
      phone: i.phone,
      service: i.description.split("\n")[0],
      date: i.appointment_date || null,
      time: i.appointment_time || null,
      invoice: i,
      booking: null,
      total: i.amount,
      paid: i.paid,
      deposit: depositMinimum(i.amount),
      balance: i.amount - i.paid,
      due: i.due,
    };
    if (i.due < today) groups.overdue.push({ ...item, kind: "overdue", days: daysBetween(i.due, today) });
    else if (daysBetween(today, i.due) <= window)
      groups.due.push({ ...item, kind: "due", days: daysBetween(today, i.due) });
  }
  groups.overdue.sort((a, b) => b.days - a.days || b.balance - a.balance);
  groups.due.sort((a, b) => a.due.localeCompare(b.due));
  groups.deposit.sort((a, b) => a.date.localeCompare(b.date));
  return groups;
}

export const monthKey = (date) => date.slice(0, 7);
export const shiftMonth = (month, by) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
};

export function monthTotals({ payments, expenses }, month) {
  const income = payments.filter((p) => p.date.startsWith(month)).reduce((n, p) => n + p.amount, 0);
  const spent = expenses.filter((e) => e.date.startsWith(month));
  const categories = [...spent.reduce((map, e) => map.set(e.category, (map.get(e.category) || 0) + e.amount), new Map())]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
  const out = spent.reduce((n, e) => n + e.amount, 0);
  return { month, income, expenses: out, net: income - out, categories };
}

export function monthHistory(data, month, count = 6) {
  return Array.from({ length: count }, (_, index) => monthTotals(data, shiftMonth(month, index - count + 1)));
}

// Rien's own WhatsApp wording; amounts and bank details are filled in per invoice.
export const paymentReminderText = (amount, bank) =>
  `Halo kak🤍 aku izin reminder untuk melakukan pelunasan invoice kakak ya🥰\n\nAmount Due: ${amount}\n\nPelunasan transfer ke ${bank.trim().replace(/\.$/, "")}. Terima kasih dear🤍`;

export const paymentThanksText =
  "Halo kak, terima kasih ya kak sudah aku terima🤍\n\nUntuk persiapan di hari H bisa cek di T&C dan Before & The Day pada katalog profile wa aku ya kak, agar makeup berjalan lancar. Terima kasih😊";
