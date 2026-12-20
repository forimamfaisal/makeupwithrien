import { addDays } from "./studio-time.js";

const dayNumber = (date) => Date.parse(date + "T00:00:00Z") / 86400000;
export const daysBetween = (from, to) => Math.round(dayNumber(to) - dayNumber(from));

export const openBooking = (status) => status === "pending" || status === "confirmed";
export const balanceDeadline = (date) => addDays(date, -7);
export const depositMinimum = (total) => Math.ceil(total / 2);
export const paymentToConfirm = (total, date, today, mode) =>
  mode === "full" || balanceDeadline(date) <= today ? total : depositMinimum(total);

export function invoicePayment(i, today) {
  const balance = i.amount - i.paid;
  const cancelled = i.cancelled_at || i.booking_status === "cancelled";
  const threshold = i.appointment_date
    ? paymentToConfirm(i.amount, i.appointment_date, today, i.payment_mode)
    : i.payment_mode === "deposit" ? depositMinimum(i.amount) : i.amount;
  const legacyDueToday = i.appointment_date && !i.payment_mode && i.due === today;
  const deposit = !cancelled && !i.collaboration && i.booking_status !== "completed" &&
    (i.due > today || legacyDueToday) && threshold < i.amount && i.paid < threshold;
  const deferred = !deposit && balance > 0 && i.due > today && i.paid >= threshold && threshold < i.amount;
  return { balance, deposit, deferred, now: cancelled ? 0 : deposit ? threshold - i.paid : balance };
}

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
    if (b.deletedInvoice || b.status === "cancelled" || (!invoice && (!openBooking(b.status) || b.date < today))) continue;
    const { total, paid, balance } = bookingPayment(b, invoice);
    if (paid >= total) continue;
    // Inside H-7 the full amount is due before the date can be secured.
    const half = depositMinimum(total);
    const deadline = balanceDeadline(b.date);
    const deposit = invoice?.payment_mode === "full" || deadline < today ||
      (paid < half && (deadline === today || (invoice?.payment_mode && invoice.due === today))) ? total : half;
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
    if (counted.has(i.id) || i.paid >= i.amount || i.cancelled_at || i.booking_status === "cancelled") continue;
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
      deposit: i.payment_mode === "deposit" ? depositMinimum(i.amount) : i.amount,
      balance: i.amount - i.paid,
      due: i.due,
    };
    if (i.due < today) groups.overdue.push({ ...item, kind: "overdue", days: daysBetween(i.due, today) });
    else if (invoicePayment(i, today).deposit)
      groups.deposit.push({ ...item, kind: "deposit", days: daysBetween(today, i.due) });
    else if (daysBetween(today, i.due) <= window)
      groups.due.push({ ...item, kind: "due", days: daysBetween(today, i.due) });
  }
  groups.overdue.sort((a, b) => b.days - a.days || b.balance - a.balance);
  groups.due.sort((a, b) => a.due.localeCompare(b.due));
  groups.deposit.sort((a, b) => a.date.localeCompare(b.date));
  return groups;
}

export const shiftMonth = (month, by) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
};

export function monthTotals({ payments, expenses, refunds = [] }, month) {
  const income = payments.filter((p) => p.date.startsWith(month)).reduce((n, p) => n + p.amount, 0);
  const spent = expenses.filter((e) => e.date.startsWith(month));
  for (const r of refunds) if (r.date.startsWith(month)) spent.push({ category:"Refunds",amount:r.amount });
  const categories = [...spent.reduce((map, e) => map.set(e.category, (map.get(e.category) || 0) + e.amount), new Map())]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
  const out = spent.reduce((n, e) => n + e.amount, 0);
  return { month, income, expenses: out, net: income - out, categories };
}

export function monthHistory(data, month, count = 6) {
  return Array.from({ length: count }, (_, index) => monthTotals(data, shiftMonth(month, index - count + 1)));
}
