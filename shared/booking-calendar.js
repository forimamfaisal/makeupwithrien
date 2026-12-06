import { DEFAULT_STUDIO_TIMEZONE } from "./studio-time.js";
import { indonesianPackageLabel } from "./message-values.js";

const encoder = new TextEncoder();
const text = (value) => value
  // eslint-disable-next-line no-control-regex -- Strip controls before escaping line breaks in iCalendar TEXT.
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
  .replaceAll("\\", "\\\\")
  .replace(/\r\n?|\n/g, "\\n")
  .replaceAll(";", "\\;")
  .replaceAll(",", "\\,");
const timestamp = (date) => date.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";

function fold(line) {
  let result = "", bytes = 0;
  for (const character of line) {
    const length = encoder.encode(character).length;
    if (bytes + length > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += character;
    bytes += length;
  }
  return result;
}

function wallTimeToInstant(wallTime, formatter) {
  const day = 86400000;
  const offset = (instant) => {
    const zone = formatter.formatToParts(instant).find((part) => part.type === "timeZoneName").value;
    const [, sign, hours, minutes, seconds] = zone.match(/^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/) || [];
    return sign ? (sign === "-" ? -1 : 1) * (+hours * 3600 + +minutes * 60 + Number(seconds || 0)) * 1000 : 0;
  };
  const before = offset(wallTime - day);
  const after = offset(wallTime + day);
  // Use the first occurrence at a clock overlap and the prior offset in a gap.
  const candidates = [...new Set([before, after])]
    .map((value) => wallTime - value)
    .filter((instant) => instant + offset(instant) === wallTime);
  return candidates.length ? Math.min(...candidates) : wallTime - before;
}

export function studioOffsetFormatter(timezone) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone || DEFAULT_STUDIO_TIMEZONE,
    timeZoneName: "longOffset",
  });
}

export function studioInstant(date, minutes, formatter) {
  return wallTimeToInstant(Date.parse(date + "T00:00:00Z") + minutes * 60000, formatter);
}

export function studioInterval(date, startMinute, duration, formatter) {
  const start = studioInstant(date, startMinute, formatter);
  const end = studioInstant(date, startMinute + duration, formatter);
  return [start, end > start ? end : start + duration * 60000];
}

export function calendarDetails(booking, timezone) {
  const description = [
    ["Paket", indonesianPackageLabel(booking.service_name)],
    ["Selesai paling lambat", booking.ready_by && `${booking.ready_by} ${timezone === DEFAULT_STUDIO_TIMEZONE ? "WIB" : timezone}`],
    ["Patokan", booking.patokan],
    ["Maps", booking.maps_url],
    ["Catatan", booking.notes],
  ].filter(([, value]) => value?.trim()).map(([label, value]) => `${label}: ${value.trim()}`).join("\n");
  return {
    summary: `${booking.party_size || 1} pax ${booking.name}${/\bretouch\b/i.test(booking.service_name) ? " (retouch)" : ""}`,
    description,
    location: booking.address || booking.maps_url,
  };
}

export function calendarEvent(booking, formatter) {
  const startMinute = Number(booking.time.slice(0, 2)) * 60 + Number(booking.time.slice(3));
  const [start, end] = studioInterval(booking.date, startMinute, booking.duration, formatter);
  return { start, end, ...calendarDetails(booking, formatter.resolvedOptions().timeZone) };
}

export function bookingCalendar(bookings, settings) {
  const formatter = studioOffsetFormatter(settings.timezone);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//byriendiaa//Studio Bookings//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:" + text(settings.businessName + " · Jadwal"),
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const booking of bookings) {
    const { start, end, summary, description, location } = calendarEvent(booking, formatter);
    const modified = timestamp(new Date((booking.calendar_modified_at || booking.created_at).replace(" ", "T") + "Z"));
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + text(booking.id) + "@makeupwithrien",
      "DTSTAMP:" + modified,
      "LAST-MODIFIED:" + modified,
      "SEQUENCE:" + booking.calendar_sequence,
      "DTSTART:" + timestamp(new Date(start)),
      "DTEND:" + timestamp(new Date(end)),
      "SUMMARY:" + text(summary),
      "STATUS:" + (booking.status === "cancelled" ? "CANCELLED" : booking.status === "pending" ? "TENTATIVE" : "CONFIRMED"),
    );
    if (booking.status === "pending") lines.push("TRANSP:TRANSPARENT");
    if (description) lines.push("DESCRIPTION:" + text(description));
    if (location) lines.push("LOCATION:" + text(location));
    lines.push("END:VEVENT");
  }
  return lines.concat("END:VCALENDAR", "").map(fold).join("\r\n");
}
