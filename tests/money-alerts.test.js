import { test } from "node:test";
import assert from "node:assert/strict";
import { invoicePayment, paymentToConfirm, moneyAlerts, monthHistory, monthTotals, shiftMonth } from "../shared/money-alerts.js";
import { paymentReminderText, paymentThanksText } from "../src/studio-whatsapp.js";

const today = "2026-12-02";
test("only the missing deposit is payable before H-7 unless full payment was selected", () => {
  const i = { amount:800001, paid:100000, appointment_date:"2026-12-10", due:"2026-12-03", payment_mode:"deposit" };
  assert.equal(invoicePayment(i,today).now,300001);
  assert.equal(invoicePayment({...i,paid:400001},today).deferred,true);
  assert.equal(invoicePayment({...i,payment_mode:"full"},today).now,700001);
  assert.equal(paymentToConfirm(i.amount,i.appointment_date,i.due,"deposit"),800001);
  for (const date of ["2026-12-03","2026-12-04"]) {
    assert.equal(invoicePayment(i,date).now,700001);
    assert.equal(invoicePayment({...i,booking_status:"cancelled"},date).now,0);
  }
});
const booking = (id, date, status = "confirmed", price = 1000000) => ({
  id, date, status, price, time: "08:00", name: "TEST " + id, phone: "+620000000000", service_name: "The Bride",
});
const invoice = (id, booking_id, amount, paid, due, extra = {}) => ({
  id, booking_id, amount, paid, due, client: "TEST " + id, phone: "", description: "TEST", date: "2026-11-01", ...extra,
});

test("money alerts place each unpaid job in one group", () => {
  const { overdue, due, deposit } = moneyAlerts({
    today,
    bookings: [
      booking("late", "2026-12-05"),
      booking("soon", "2026-12-12"),
      booking("nodp", "2026-12-28", "pending"),
      booking("later", "2027-01-20"),
      booking("paid", "2026-12-10"),
      booking("gone", "2026-12-06", "cancelled"),
      booking("past", "2026-11-20", "completed"),
    ],
    invoices: [
      invoice("I1", "late", 1000000, 500000, "2026-11-28"),
      invoice("I2", "soon", 1000000, 500000, "2026-12-05"),
      invoice("I3", "later", 1000000, 500000, "2027-01-13"),
      invoice("I4", "paid", 1000000, 1000000, "2026-12-03"),
      invoice("I5", "past", 900000, 450000, "2026-11-13"),
      invoice("I6", null, 300000, 0, "2026-11-30"),
      invoice("I7", null, 500000, 0, "2026-11-30", { cancelled_at: "2026-11-29 10:00:00" }),
    ],
  });
  assert.deepEqual(overdue.map((x) => [x.id, x.days]), [["past", 19], ["late", 4], ["I6", 2]]);
  assert.deepEqual(due.map((x) => [x.id, x.days, x.balance]), [["soon", 3, 500000]]);
  assert.deepEqual(deposit.map((x) => [x.id, x.deposit]), [["nodp", 500000]]);
});

test("a confirmed booking without an invoice is due at H-7 or today", () => {
  const { due, deposit } = moneyAlerts({ today, bookings: [booking("close", "2026-12-04"), booking("far", "2026-12-20")], invoices: [] });
  assert.deepEqual(deposit.map((x) => [x.id, x.due, x.deposit]), [["close", today, 1000000], ["far", "2026-12-13", 500000]]);
  assert.equal(due.length, 0);
  const atH7 = moneyAlerts({
    today,
    bookings: [booking("h7", "2026-12-09")],
    invoices: [invoice("I7", "h7", 1000000, 500000, today)],
  });
  assert.deepEqual([atH7.deposit.length, atH7.due.map((x) => [x.id, x.balance])], [0, [["h7", 500000]]]);
});

test("monthly totals compare income with expenses by category", () => {
  const data = {
    payments: [{ amount: 500000, date: "2026-12-01" }, { amount: 200000, date: "2026-11-30" }],
    expenses: [
      { amount: 50000, category: "Transport", date: "2026-12-01" },
      { amount: 150000, category: "Products", date: "2026-12-02" },
      { amount: 25000, category: "Transport", date: "2026-12-02" },
    ],
  };
  assert.deepEqual(monthTotals(data, "2026-12"), {
    month: "2026-12", income: 500000, expenses: 225000, net: 275000,
    categories: [{ category: "Products", amount: 150000 }, { category: "Transport", amount: 75000 }],
  });
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.deepEqual(monthHistory(data, "2026-12", 3).map((m) => [m.month, m.income]), [["2026-10", 0], ["2026-11", 200000], ["2026-12", 500000]]);
});

test("payment reminder reuses Rien's pelunasan wording", () => {
  assert.equal(
    paymentReminderText("Rp 1.100.000", "TEST BANK 000 a.n TEST.\n"),
    "Halo kak🤍 aku izin reminder untuk melakukan pelunasan invoice kakak ya🥰\n\n*Sisa tagihan:* Rp 1.100.000\n\n*Transfer ke:*\nTEST BANK 000 a.n TEST.\n\nTerima kasih dear🤍",
  );
  assert.match(paymentReminderText("Rp 400.000", "", true), /pembayaran DP[^\n]+\n\n\*DP:\* Rp 400\.000/);
  assert.match(paymentThanksText, /^Halo kak, terima kasih ya kak sudah aku terima/);
});
