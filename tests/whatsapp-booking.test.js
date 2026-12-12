import assert from "node:assert/strict";
import test from "node:test";
import { rienCatalog } from "../shared/catalog.js";
import { parseWhatsAppBooking } from "../src/whatsapp-booking.js";

const services = rienCatalog.map((item, index) => ({ ...item, id: index + 1, active: 1 }));
const now = new Date("2026-12-01T18:00:00Z");
const parse = (chat, catalog = services) => parseWhatsAppBooking(chat, catalog, { now });

test("imports a multiline Indonesian export with per-field provenance", () => {
  const result = parse(`[02/12/26 14.03] Demo Client: Kak, mau The Graduate, makeup saja untuk dua orang Sabtu, 12 Des 2026.
[02/12/26 14.05] Demo Client: Nama: Nara Demo
No. WA: +62 800-0000-0001
Alamat: Jalan Uji Coba 12
Patokan: Gedung Contoh
[02/12/26 14.08] Demo Client: Harus siap paling lambat jam 10.30 pagi.
Catatan: Tolong gunakan produk tanpa pewangi.
Transport Rp 75.000`);
  assert.deepEqual(result.fields, {
    name: { value: "Nara Demo", message: 2 },
    serviceId: { value: "7", message: 1 },
    partySize: { value: "2", message: 1 },
    date: { value: "2026-12-12", message: 1 },
    phone: { value: "+6280000000001", message: 2 },
    address: { value: "Jalan Uji Coba 12", message: 2 },
    patokan: { value: "Gedung Contoh", message: 2 },
    notes: { value: "Tolong gunakan produk tanpa pewangi.", message: 3 },
    transport: { value: "75000", message: 3 },
    readyBy: { value: "10:30", message: 3 },
  });
  assert.equal(result.messages.length, 3);
});

test("anchors relative dates to export timestamps and unheaded copies to WIB today", () => {
  assert.deepEqual(parse("30/11/26, 14:03 - Demo: Ready by 2 pm besok").fields, {
    date: { value: "2026-12-01", message: 1 },
    readyBy: { value: "14:00", message: 1 },
  });
  assert.equal(parse("For lusa").fields.date.value, "2026-12-04");
  assert.deepEqual(parse("Hari Sabtu").fields.date, { check: "Check: confirm the exact date and year", message: 1 });
  assert.deepEqual(parse("On 23 Jan").fields.date, { check: "Check: confirm the exact date and year", message: 1 });
  assert.equal(parse("On 23 Jan 2027").fields.date.value, "2027-01-23");
});

test("leaves overlapping suggestions and invalid or absent data blank", () => {
  const { fields } = parse(`02/12/26, 14:03 - Rien: 12 Des atau 13 Des?
02/12/26, 14:05 - Demo: The Graduate. Siap jam 25:10. Acara jam 14.00.
Nomor WA: 082
Transport: Rp 150.000`);
  assert.deepEqual(fields, { date: { conflict: true }, transport: { value: "150000", message: 2 } });
  assert.deepEqual(parse("Tanggal 31 Feb").fields, {});
  assert.deepEqual(parse("Catatan: Jangan booking besok.").fields, {
    notes: { value: "Jangan booking besok.", message: 1 },
  });
});

test("suggests only explicit whole transport amounts, never choosing among conflicting fees", () => {
  assert.deepEqual(parse("Biaya transportasi: 75000\nTransport fee IDR 75.000").fields.transport,
    { value: "75000", message: 1 });
  assert.deepEqual(parse("Transport: Rp 75.000\nTransport: Rp 90.000").fields.transport, { conflict: true });
  assert.deepEqual(parse("Transport Rp 75.000\nTransport Rp 90.000 ya kak,").fields.transport, { conflict: true });
  for (const correction of ["Ralat transport 90rb", "Transportnya jadi 90 ribu", "Transport jadi 90.000", "Transportnya gratis"]) {
    assert.deepEqual(parse("Transport Rp 75.000\n" + correction).fields.transport, { conflict: true });
  }
  assert.equal(parse("Transport Rp 90.000 ya kak").fields.transport.value, "90000");
  for (const text of ["DP Rp 75.000", "Transport 75.00", "Transport Rp 75.000 atau 90.000", "Transport -700", "Transport 2000000000"]) {
    assert.equal(parse(text).fields.transport?.value, undefined);
  }
});

test("travel directions neither require a fee nor override a quote", () => {
  for (const directions of ["Transport parkir di lantai 2", "Transport: free parking", "Transport to Jalan Merdeka 12345"]) {
    assert.equal(parse(directions).fields.transport, undefined);
    assert.deepEqual(parse(directions + "\nTransport Rp 75.000").fields.transport, { value: "75000", message: 1 });
  }
});

test("matches active exact packages including retouch, not a shorter package prefix", () => {
  const service = services[7];
  assert.equal(parse(service.name).fields.serviceId.value, String(service.id));
  assert.equal(parse("The Graduate, makeup saja", services.map((item) => ({ ...item, active: 0 }))).fields.serviceId, undefined);
  const custom = { name: "Demo Custom Package", id: "custom", category: "Custom", active: true };
  assert.equal(parse("I'd like Demo Custom Package", [custom]).fields.serviceId.value, "custom");
});

test("free-text modifiers need review even beside a named package", () => {
  const check = { check: "Check add-ons", message: 1 };
  assert.deepEqual(parse("The Graduate Makeup Only + retouch").fields.serviceId, check);
  assert.deepEqual(parse("The Graduate Makeup + Hairdo / Hijabdo plus retouch").fields.serviceId, check);
  assert.deepEqual(parse("The Graduate Makeup Only without retouch").fields.serviceId, check);
  assert.deepEqual(parse("The Graduate Makeup Only + retouch", services.filter((item) => item.id !== services[7].id)).fields.serviceId, check);
});

test("free-text retouch negation does not select a package", () => {
  const check = { check: "Check add-ons", message: 1 };
  const replies = ["retouch tidak perlu", "retouch nggak usah", "retouch gak perlu", "retouch: no", "retouch: -", "no retouch"];
  assert.deepEqual(replies.map((reply) => parse(services[6].name + ", " + reply).fields.serviceId),
    replies.map(() => check));
  assert.deepEqual(parse("The Graduate, makeup saja, retouch tidak perlu").fields.serviceId, check);
});

test("free-text add-ons on the same or following line need review", () => {
  for (const text of [
    services[6].name + " + retouch\nNo hairdo",
    services[6].name + " + retouch no hairdo",
    "The Graduate, makeup saja, tambah retouch\nTidak perlu hairdo",
  ]) {
    assert.deepEqual(parse(text).fields.serviceId, { check: "Check add-ons", message: 1 });
  }
});

test("free-text retouch refusals do not select an add-on", () => {
  assert.deepEqual(parse(services[6].name + ", retouch tidak perlu ya kak").fields.serviceId, {
    check: "Check add-ons", message: 1,
  });
});

test("a free-text hairdo request and hijabdo refusal need separate review", () => {
  assert.deepEqual(parse("The Graduate, makeup saja, mau hairdo tapi tidak hijabdo").fields.serviceId, {
    check: "Check add-ons", message: 1,
  });
  assert.deepEqual(parse(`[02/12/26 14.03] Demo: Makeup untuk: ${services[6].name}
+ Hairdo / Hijabdo: hairdo
+ Retouch: tidak
[02/12/26 14.05] Demo: Tidak hijabdo.`).fields.serviceId, {
    check: "Check add-ons", messages: [1, 2],
  });
});

test("ready-by times retain punctuation and Indonesian time-of-day qualifiers", () => {
  const phrases = [
    "Siap jam 8 malam.", "Siap jam 14:00.", "Siap pukul 8.30 pagi.",
    "Selesai jam 1 siang.", "Siap jam 4 sore.", "Siap jam 12 malam.",
    "Siap jam 12 siang.", "Ready by 11:00 am.", "Siap jam 11:000.",
  ];
  assert.deepEqual(phrases.map((phrase) => parse(phrase).fields.readyBy?.value), [
    "20:00", "14:00", "08:30", "13:00", "16:00", "00:00", "12:00", "11:00", undefined,
  ]);
  assert.deepEqual(parse("Siap jam 11:00.").fields.readyBy, { check: "Check: morning or evening?", message: 1 });
  assert.deepEqual(parse("Siap jam 8 pagi atau 8 malam.").fields.readyBy, { conflict: true });
});

test("mixed relative and absolute date alternatives are not silently resolved", () => {
  const alternatives = ["Besok atau tanggal 12 Des?", "12 Dec or tomorrow?", "Besok atau Sabtu, 12 Des?"];
  assert.deepEqual(alternatives.map((text) => parse(text).fields.date), alternatives.map(() => ({ conflict: true })));
  assert.deepEqual(parse("Besok atau 3 Des 2026?").fields.date, { value: "2026-12-03", message: 1 });
  assert.deepEqual(parse("Sabtu, 12 Des 2026").fields.date, { value: "2026-12-12", message: 1 });
  assert.deepEqual(parse("Senin, 12 Des 2026").fields.date, { check: "Check: confirm the exact date and year", message: 1 });
  assert.deepEqual(parse("Tanggal: 09/12/2026").fields.date, { check: "Check: confirm the exact date and year", message: 1 });
});

test("distinct WhatsApp numbers in one message require manual review", () => {
  const messages = [
    "WA saya +62 800-0000-0001 atau 0800-0000-0002.",
    "Phone: +62 800-0000-0001 / 0800-0000-0002",
    "WhatsApp: 0800 0000 0001 0800 0000 0002",
    "[02/12/26 14.03] Demo: Phone: +62 800-0000-0001\nBisa juga hubungi 0800-0000-0002",
  ];
  assert.deepEqual(messages.map((text) => parse(text).fields.phone), messages.map(() => ({ conflict: true })));
  assert.deepEqual(parse("WA saya +62 800-0000-0001 atau 0800-0000-0001.").fields.phone, {
    value: "+6280000000001", message: 1,
  });
});

test("a grouped phone number is not split at an internal 08 prefix", () => {
  for (const number of ["0812-34567-0890", "0812 34567 0890", "0812.34567.0890"]) {
    assert.deepEqual(parse("Phone: " + number).fields.phone, { value: "+62812345670890", message: 1 });
  }
});

test("dash- and dot-separated complete WhatsApp numbers are conflicts", () => {
  for (const text of [
    "Phone: 080000000001-080000000002",
    "Phone: 080000000001.080000000002",
    "Phone: 0800-0000-0001-0800-0000-0890",
    "Phone: +62 800.0000.0001.0800.0000.0002",
  ]) {
    assert.deepEqual(parse(text).fields.phone, { conflict: true });
  }
});

const bookingPrompt = `Baik kak, untuk booking boleh dibantu infokan:

Nama :
Tanggal:
Selesai Makeup Jam:
Alamat lokasi:
Makeup untuk:
Pax:
+ Hairdo/ Hijabdo:
+ Retouch:`;

test("the filled booking template wins over the studio's blank prompt", () => {
  const { fields } = parse(`[02/12/26 14.03] Rien: ${bookingPrompt}
[02/12/26 14.05] Demo Sender: Nama : Nara Demo
Tanggal : Sabtu, 12 Des 2026
Selesai   Makeup   Jam： 10.30 pagi
Alamat lokasi: Gedung Uji Coba, patokan: Pintu Contoh
Makeup untuk: The Graduate
Pax: 2 orang
+ Hairdo/ Hijabdo: 2
+ Retouch: tidak`);
  assert.deepEqual(fields, {
    name: { value: "Nara Demo", message: 2 },
    date: { value: "2026-12-12", message: 2 },
    readyBy: { value: "10:30", message: 2 },
    address: { value: "Gedung Uji Coba", message: 2 },
    patokan: { value: "Pintu Contoh", message: 2 },
    partySize: { value: "2", message: 2 },
    serviceId: { value: String(services[8].id), message: 2 },
  });
  assert.deepEqual(parse("[02/12/26 14.03] Demo Sender: " + bookingPrompt).fields, {});
});

test("a plain template matches real variants and preserves unresolved requests in notes", () => {
  const snippet = (occasion, pax, hair, retouch) => `Makeup untuk: ${occasion}
Pax : ${pax}
+ Hairdo / Hijabdo : ${hair}
+ Retouch
: ${retouch}`;
  assert.equal(parse(snippet("The Graduate", "satu", "-", "iya")).fields.serviceId?.value, String(services[7].id));
  assert.equal(parse(snippet(services[0].name, 1, "", "ya")).fields.serviceId?.value, String(services[1].id));
  assert.match(parse(snippet(services[0].name, 1, "ya", "-")).fields.notes.value,
    /Hairdo \/ Hijabdo: ya \(add-on stylist bridal terpisah; konfirmasi & hitung biaya tersendiri\)/);
  const partial = parse(snippet("The Graduate", 2, 1, "tidak")).fields;
  assert.deepEqual(partial.serviceId, { check: "Check: confirm the package and add-ons", message: 1 });
  assert.match(partial.notes.value, /Hairdo \/ Hijabdo: 1/);
  for (const occasion of ["wisuda", "akad", "lamaran", "acara demo pribadi"]) {
    const unknown = parse(snippet(occasion, 1, "ya", "-")).fields;
    assert.equal(unknown.serviceId, undefined);
    assert.match(unknown.notes.value, new RegExp("Makeup untuk: " + occasion));
    assert.match(unknown.notes.value, /Hairdo \/ Hijabdo: ya/);
  }
  assert.equal(parse(snippet("The Graduate", 1, "", "tidak")).fields.serviceId?.value, undefined);
  assert.deepEqual(parse(snippet(services[7].name, 1, "", "tidak")).fields.serviceId, {
    check: "Check: confirm the package and add-ons", message: 1,
  });
  assert.deepEqual(parse("30/11/26, 14:03 - Demo Sender: Tanggal: besok").fields, {
    date: { value: "2026-12-01", message: 1 },
  });
});

test("a template cannot override conflicting chat details or replace separately pasted notes", () => {
  const { fields } = parse(`[02/12/26 14.03] Demo: Tanggal: 12 Des 2026
Makeup untuk: wisuda
[02/12/26 14.05] Demo: Bisa booking 13 Des 2026.
Catatan: Tolong bawa cermin.`);
  assert.deepEqual(fields.date, { conflict: true });
  assert.deepEqual(fields.notes, { value: "Makeup untuk: wisuda\nTolong bawa cermin.", messages: [1, 2] });
});

test("an explicit add-on follow-up updates the requested package or exposes a conflict", () => {
  const base = "[02/12/26 14.03] Demo: Makeup untuk: " + services[6].name;
  const followUp = "\n[02/12/26 14.05] Demo: + Retouch: ya";
  assert.deepEqual(parse(base + followUp).fields.serviceId, {
    value: String(services[7].id), messages: [1, 2],
  });
  assert.deepEqual(parse(base + "\n+ Retouch: tidak" + followUp).fields.serviceId, {
    check: "Check: confirm the package and add-ons", messages: [1, 2],
  });
  assert.deepEqual(parse("[02/12/26 14.03] Demo: " + services[6].name + followUp).fields.serviceId, {
    value: String(services[7].id), messages: [1, 2],
  });
});

test("copied chat lines retain distinct names and dates for review", () => {
  const { fields } = parse(`Nama saya Nara Demo
Nama saya Lani Demo
Besok
12 Des 2026`);
  assert.deepEqual(fields.name, { conflict: true });
  assert.deepEqual(fields.date, { conflict: true });
  assert.deepEqual(parse("Tanggal:\n12 Des 2026").fields.date, { value: "2026-12-12", message: 1 });
});

test("landmark words within street names are not parsed as label boundaries", () => {
  for (const text of ["Alamat lokasi: Jalan Landmark Raya 12", "Jalan Landmark Raya 12"]) {
    assert.deepEqual(parse(text).fields, { address: { value: "Jalan Landmark Raya 12", message: 1 } });
  }
  assert.deepEqual(parse("Alamat lokasi: Jalan Landmark Raya 12, patokan: Pintu Contoh").fields, {
    address: { value: "Jalan Landmark Raya 12", message: 1 },
    patokan: { value: "Pintu Contoh", message: 1 },
  });
});

test("an explicit inline patokan or landmark label does not need a comma", () => {
  for (const text of [
    "Alamat lokasi: Jalan Uji 12 patokan: Masjid Contoh",
    "Jalan Uji 12 landmark : Masjid Contoh",
  ]) {
    assert.deepEqual(parse(text).fields, {
      address: { value: "Jalan Uji 12", message: 1 },
      patokan: { value: "Masjid Contoh", message: 1 },
    });
  }
});
