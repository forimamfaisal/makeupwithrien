import { DEFAULT_STUDIO_TIMEZONE } from "./studio-time.js";

const encoder = new TextEncoder();
const text = (value) => value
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

export function bookingCalendar(bookings, settings) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: settings.timezone || DEFAULT_STUDIO_TIMEZONE,
    timeZoneName: "longOffset",
  });
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Makeup with Rien//Studio Bookings//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:" + text(settings.businessName + " · Bookings"),
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const booking of bookings) {
    const wallStart = Date.parse(`${booking.date}T${booking.time}:00Z`);
    const duration = booking.duration * 60000;
    const start = wallTimeToInstant(wallStart, formatter);
    const end = wallTimeToInstant(wallStart + duration, formatter);
    // A start inside a spring-forward gap can resolve after the scheduled end.
    const validEnd = end > start ? end : start + duration;
    const modified = timestamp(new Date((booking.calendar_modified_at || booking.created_at).replace(" ", "T") + "Z"));
    const description = [booking.notes, booking.patokan, booking.maps_url].filter(Boolean).join("\n");
    const location = booking.address || booking.maps_url;
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + text(booking.id) + "@makeupwithrien",
      "DTSTAMP:" + modified,
      "LAST-MODIFIED:" + modified,
      "SEQUENCE:" + booking.calendar_sequence,
      "DTSTART:" + timestamp(new Date(start)),
      "DTEND:" + timestamp(new Date(validEnd)),
      "SUMMARY:" + text(booking.service_name + " — " + booking.name),
      "STATUS:" + (booking.status === "cancelled" ? "CANCELLED" : booking.status === "pending" ? "TENTATIVE" : "CONFIRMED"),
    );
    if (booking.status === "pending") lines.push("TRANSP:TRANSPARENT");
    if (description) lines.push("DESCRIPTION:" + text(description));
    if (location) lines.push("LOCATION:" + text(location));
    lines.push("END:VEVENT");
  }
  return lines.concat("END:VCALENDAR", "").map(fold).join("\r\n");
}
