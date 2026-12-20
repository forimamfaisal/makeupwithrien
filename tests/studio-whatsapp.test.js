import assert from "node:assert/strict";
import { test } from "node:test";
import { bookingText } from "../src/booking-messages.js";
import { appointmentReminderText, bookingFollowUpText, invoiceDraftText, paymentReminderText } from "../src/studio-whatsapp.js";

const common = {
  client: "Putri", studio: "byriendiaa", ref: "INV-123", total: "Rp 600.000", paid: "Rp 0",
  balance: "Rp 600.000", due: "20 Mei 2027", url: "https://example.test/invoice/token",
};
const neat = (draft) => assert.doesNotMatch(draft, /undefined|\n\n\n|[^\S\n]+$/m);

test("a transfer under review or a settled invoice never asks for another payment", () => {
  for (const brand of ["", "TEST Brand"]) {
    const draft = state => invoiceDraftText({ ...common, brand, bank:"TEST BANK", ...state }, "en");
    const reviewing = draft({reviewing:true});
    const settled = draft({settled:true,status:"pending"});
    assert.match(reviewing, /under review/);
    assert.match(settled, /paid in full/);
    assert.match(settled, /awaiting confirmation/);
    assert.doesNotMatch(reviewing + settled, /TEST BANK|Balance due|is confirmed/);
  }
});

test("invoice drafts separate details, payment, link and closing and omit empty sections", () => {
  const active = invoiceDraftText({ ...common, bank: " TEST BANK \r\n\r\n  1234  ", status: "pending" }, "id");
  assert.equal(active, [
    "Halo kak Putri🤍 berikut invoice dari byriendiaa ya🥰",
    "*Ref:* INV-123",
    "*Total:* Rp 600.000\n*Sudah dibayar:* Rp 0\n*Sisa tagihan:* Rp 600.000\n*Jatuh tempo:* 20 Mei 2027",
    "*Transfer ke:*\nTEST BANK\n1234",
    "Jadwal dikonfirmasi setelah DP 50% diterima. Mulai H-7, pembayaran wajib lunas.",
    "Lihat invoice & simpan PDF di sini ya kak:\nhttps://example.test/invoice/token",
    "Terima kasih dear🤍",
  ].join("\n\n"));
  const confirmed = invoiceDraftText({ ...common, bank: "  ", items: "", status: "confirmed" }, "id");
  assert.doesNotMatch(confirmed, /Transfer ke|DP 50%|\*Jadwal:/);
  const cancelled = invoiceDraftText({ ...common, bank: "TEST BANK", status: "cancelled" }, "id");
  assert.match(cancelled, /Booking ini sudah dibatalkan\/kedaluwarsa, jadi tidak perlu melakukan pembayaran/);
  assert.match(cancelled, /Lihat rincian PDF:\nhttps:\/\/example\.test\/invoice\/token\n\nTerima kasih🤍$/);
  assert.doesNotMatch(cancelled, /TEST BANK|Transfer ke|Sisa tagihan|Jatuh tempo/);
  [active, confirmed, cancelled, paymentReminderText("Rp 600.000")].forEach(neat);
  assert.doesNotMatch(paymentReminderText("Rp 600.000"), /Transfer ke/);
});

test("appointment reminder uses a standalone Maps URL or asks to confirm the address", () => {
  const details = { name: "Putri", service: "The Bride", schedule: "20 Mei pukul 07:00 WIB", ref: "BK-123" };
  const draft = appointmentReminderText({ ...details, mapsUrl: "https://example.test/maps", tomorrow: true });
  assert.match(draft, /jadwal makeup besok/);
  assert.match(draft, /\*Maps:\*\nhttps:\/\/example\.test\/maps\n\n\*Persiapan di hari H:/);
  const noAddress = appointmentReminderText(details);
  assert.doesNotMatch(noAddress, /besok|\*Maps:/);
  assert.match(noAddress, /\*Lokasi:\* Mohon konfirmasi alamatnya ya kak\./);
  [draft, noAddress].forEach(neat);
});

test("the booking follow-up and quote request identify the appointment and deposit policy", () => {
  const details = { client: "Putri", service: "The Bride", schedule: "20 Mei pukul 07:00 WIB", ref: "BK-123" };
  const pending = bookingFollowUpText({ ...details, status: "pending" }, "id");
  const confirmed = bookingFollowUpText({ ...details, status: "confirmed" }, "id");
  const quote = bookingText("id", "quoteRequest", {
    name: details.client, service: details.service, date: "20 Mei", time: "07:00", zone: "WIB", ref: details.ref,
  });
  [pending, confirmed, quote].forEach((draft) => {
    assert.match(draft, /\*Jadwal:\* 20 Mei pukul 07:00 WIB\n\*Ref:\* BK-123/);
    neat(draft);
  });
  assert.match(pending, /DP 50%/);
  assert.doesNotMatch(confirmed, /DP 50%/);
  assert.match(quote, /total biaya termasuk transport/);
});

test("collaboration drafts and reminders use business language, not booking terms", () => {
  for (const locale of ["id", "en"]) {
    for (const reminder of [true, false]) {
      const draft = invoiceDraftText({ ...common, brand: "TEST Brand", reminder }, locale);
      neat(draft);
      for (const value of [common.client, common.ref, "TEST Brand", common.balance, common.due, common.url])
        assert.ok(draft.includes(value));
      assert.doesNotMatch(draft, /kak|dear🤍|DP|H-7|appointment|makeup/i);
    }
  }
});
