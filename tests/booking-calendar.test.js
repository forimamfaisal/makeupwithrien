import assert from "node:assert/strict";
import { test } from "node:test";
import { bookingCalendar } from "../shared/booking-calendar.js";

const booking = {
  id: "BK-1",
  date: "2026-08-03",
  time: "04:00",
  duration: 120,
  service_name: "Session; makeup with Retouch · 2 people",
  party_size: 2,
  ready_by: "08:00",
  name: "Éva, TEST",
  notes: "Bring brushes \\ makeup\r\nThen lashes " + "💄".repeat(40),
  patokan: "Blue gate",
  maps_url: "https://maps.example/test",
  address: "Studio, Suite 2",
  created_at: "2026-07-01 08:36:00",
  calendar_sequence: 0,
  status: "pending",
};
const settings = { businessName: "Example, Studio", timezone: "Asia/Jakarta" };

test("booking calendar serializes UTC timestamps, escaped text and UTF-8 folds", () => {
  const calendar = bookingCalendar([booking], settings);
  const lines = calendar.split("\r\n");
  assert.ok(lines.every((line) => Buffer.byteLength(line) <= 75));
  assert.ok(!calendar.replaceAll("\r\n", "").match(/[\r\n]/));
  assert.equal(lines[0], "BEGIN:VCALENDAR");
  assert.deepEqual(lines.slice(-2), ["END:VCALENDAR", ""]);
  assert.ok(lines.some((line) => line.startsWith(" ")));
  const unfolded = calendar.replaceAll("\r\n ", "").split("\r\n");
  for (const property of [
    "X-WR-CALNAME:Example\\, Studio · Jadwal",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    "UID:BK-1@makeupwithrien",
    "DTSTART:20260802T210000Z",
    "DTEND:20260802T230000Z",
    "DTSTAMP:20260701T083600Z",
    "LAST-MODIFIED:20260701T083600Z",
    "SEQUENCE:0",
    "SUMMARY:2 pax Éva\\, TEST (retouch)",
    "DESCRIPTION:Paket: Session\\; makeup with Retouch · 2 orang\\nSelesai paling lambat: 08:00 WIB\\nPatokan: Blue gate\\nMaps: https://maps.example/test\\nCatatan: Bring brushes \\\\ makeup\\nThen lashes " + "💄".repeat(40),
    "LOCATION:Studio\\, Suite 2",
    "STATUS:TENTATIVE",
    "TRANSP:TRANSPARENT",
  ]) assert.ok(unfolded.includes(property), property);
});

test("UTC conversion handles clock transitions in configured studio timezones", () => {
  const calendar = bookingCalendar([
    { ...booking, date: "2026-03-08", time: "02:30" },
    { ...booking, date: "2026-11-01", time: "01:30" },
  ], { ...settings, timezone: "America/New_York" });
  assert.deepEqual(calendar.match(/^DTSTART:.*$/gm), [
    "DTSTART:20260308T073000Z",
    "DTSTART:20261101T053000Z",
  ]);
});

test("booking end uses studio clock duration across daylight saving changes", () => {
  const calendar = bookingCalendar([
    { ...booking, date: "2026-03-08", time: "01:30" },
    { ...booking, date: "2026-11-01", time: "00:30" },
    { ...booking, date: "2026-03-08", time: "02:30", duration: 30 },
  ], { ...settings, timezone: "America/New_York" });
  assert.deepEqual(calendar.match(/^DT(?:START|END):.*$/gm), [
    "DTSTART:20260308T063000Z",
    "DTEND:20260308T073000Z",
    "DTSTART:20261101T043000Z",
    "DTEND:20261101T073000Z",
    "DTSTART:20260308T073000Z",
    "DTEND:20260308T080000Z",
  ]);
});
