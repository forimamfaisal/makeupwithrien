import assert from "node:assert/strict";
import test from "node:test";
import { smartPaste, matchBookings } from "../src/smart-paste.js";

const parse = text => smartPaste(text, [], "2027-01-02");

test("client contact and schedule requests stay distinct from new bookings", () => {
  const client = parse("Profil klien\nNama: Nadira\nEmail: nadi@example.com\nPreferensi makeup: soft glam\nShade: 3N");
  assert.equal(client.kind,"client");
  assert.equal(client.fields.email.value,"nadi@example.com");
  assert.equal(client.fields.preferences.value,"soft glam");
  assert.equal(client.fields.shade.value,"3N");
  assert.equal(parse("Email: a@example.com\nEmail: b@example.com").fields.email.conflict,true);
  assert.equal(parse("Kak aku mau batal booking ya").kind,"cancel");
  assert.equal(parse("Reschedule ke 15 Maret 2027").kind,"move");
  assert.deepEqual(matchBookings([{status:"pending",email:"Nadi@example.com"}],client),[{status:"pending",email:"Nadi@example.com"}]);
});

test("a follow-up matches by phone and keeps conflicting instructions unresolved", () => {
  const draft = parse("WA: 0812-0000-1111\nPindah hotel ke The Langham ya kak\nReady jam 8 pagi\nhttps://maps.app.goo.gl/demo");
  assert.equal(draft.kind, "update");
  assert.equal(draft.fields.address.value, "The Langham");
  assert.equal(draft.fields.maps_url.value, "https://maps.app.goo.gl/demo");
  assert.equal(draft.fields.readyBy.value, "08:00");
  const bookings = [{id:"BK-12345678",phone:"+6281200001111",status:"pending"}];
  assert.deepEqual(matchBookings(bookings,draft), bookings);
  assert.equal(parse("Alamat: Hotel A\nAlamat: Hotel B").fields.address.conflict,true);
  assert.equal(parse("Jam 9 pagi udah harus selesai karena jam 10 wisuda").fields.readyBy.value,"09:00");
  assert.equal(parse("Lokasinya di Hotel Mulia Senayan kamar 1205.").fields.address.value,"Hotel Mulia Senayan kamar 1205");
  const followup = parse("[12:30, 20/02/2027] Demo: Besok ya\n[12:32, 20/02/2027] Demo: Transport 85rb");
  assert.equal(followup.fields.date.value,"2027-02-21");
  assert.deepEqual(followup.fields.transport,{value:"85000",message:2});
});

test("campaign separates deliverables, billing references and schedule from money", () => {
  const draft = parse(`Agency: PT Demo
Brand: Demo Beauty
Campaign: Ramadan
PO: PO/2027/00123
SPK: SPK/2027/0045
NPWP: 00.000.000.0-000.000
1x Instagram Reels Rp3.000.000
2x Instagram Story @Rp500.000
1x TikTok Video 2,5jt
Shooting 15 Januari 2027 jam 10-14
Posting 22 Januari 2027
Payment 30 hari setelah invoice diterima
Fee dipotong PPh 21`);
  assert.equal(draft.kind,"brand");
  assert.equal(draft.billing.contract,"SPK/2027/0045");
  assert.equal(draft.billing.npwp,"00.000.000.0-000.000");
  assert.deepEqual(draft.shoot,{date:"2027-01-15",start:"10:00",end:"14:00"});
  assert.equal(draft.posting,"2027-01-22");
  assert.equal(draft.items.reduce((n,r)=>n+r.quantity*r.amount,0),6500000);
  assert.equal(draft.items.length,3);
  assert.equal(parse("Agency: PT A\nAgency: PT B").billing.name,undefined);
});

test("expenses exclude totals and ambiguous amounts", () => {
  const draft = parse("Grab berangkat 85rb\nGrab pulang 92rb\nParkir 25rb\nTol 17.500\nAssistant 300rb\nHair stylist 450rb\nTotal 969.500");
  assert.equal(draft.kind,"expenses");
  assert.equal(draft.items.reduce((n,r)=>n+r.amount,0),969500);
  assert.deepEqual(draft.items.map(r=>r.category),["Transport","Transport","Transport","Transport","Crew","Vendor"]);
  for (const line of ["Grab 15.00","Parkir -5000","Grab 85rb atau 75rb","Tol 85rb x 2","NPWP: 0000000000000000","WA: 081211110000"])
    assert.equal(parse(line).items.length,0,line);
});

test("a reported deposit is not a promise, a date or the bank number", () => {
  const draft = parse("Kak aku sudah DP ya sebesar 950.000 dari rekening BCA atas nama Putri tanggal 20 Desember jam 14.35. Untuk wedding tanggal 28 Desember.");
  assert.equal(draft.kind,"payment");
  assert.equal(draft.amount,950000);
  assert.equal(draft.fields.name.value,"Putri");
  assert.equal(draft.bank,"BCA");
  assert.equal(draft.transferTime,"14:35");
  assert.equal(draft.paymentDate,"");
  assert.equal(parse("Sudah transfer Rp 500.000 tanggal 1 Januari 2027").paymentDate,"2027-01-01");
  assert.equal(parse("Sudah transfer 100rb\nRalat 200rb").amount,undefined);
  assert.notEqual(parse("Belum transfer DP 100rb").kind,"payment");
  assert.equal(parse("Sudah transfer dari rekening 1234567890").amount,undefined);
  assert.equal(parse("Sudah transfer 150rb\nKamar 1205").amount,150000);
  assert.equal(parse("Sudah transfer Rp 500.000\nRekening: 1234567890").amount,500000);
  assert.equal(parse("Sudah transfer 500rb\nNPWP: 00.000.000.0-000.000").amount,500000);
  assert.deepEqual(parse("Alamat: Jalan A\nLokasinya di Hotel Mulia kamar 1205").items,[]);
});
