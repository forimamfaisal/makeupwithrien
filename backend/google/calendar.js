import { createHash, randomUUID } from "node:crypto";
import { addDays, todayAtStudio } from "../../shared/studio-time.js";
import { calendarEvent, studioInstant, studioOffsetFormatter } from "../../shared/booking-calendar.js";
import { googleScopes, googleConnectionMatches as connectionMatches } from "./oauth.js";

const freshness = 15 * 60 * 1000;
googleScopes.push(...["calendar.app.created", "calendar.freebusy"].map(
  (name) => "https://www.googleapis.com/auth/" + name,
));
const calendarKey = "auth_google_calendar_id";
const setupKey = "auth_google_calendar_setup";
const statusKey = "auth_google_status";
const busyKey = "auth_google_busy_updated";
const message = (action) => `Google Calendar could not ${action}. Try syncing again.`;

export function googleCalendar(db, settings, oauth) {
  const { apiBase, configured, connection, get, googleAccessToken, googleRequest, serialized } = oauth;
  const call = (access, path, method, body, action, signal, accept) => googleRequest(apiBase + path, {
    method,
    headers: { Authorization: "Bearer " + access, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }, message(action), signal, accept);

  async function record(raw, lastError, synced = false) {
    await db.prepare(`INSERT INTO settings
      SELECT ?, json_object('lastError', ?, 'lastSyncedAt',
        COALESCE(?, (SELECT json_extract(value, '$.lastSyncedAt') FROM settings WHERE key=?)))
      WHERE ${connectionMatches}
      ON CONFLICT(key) DO UPDATE SET value=excluded.value`)
      .run(statusKey, lastError, synced ? new Date().toISOString() : null, statusKey, raw);
  }
  const busyCacheEnd = (timezone, formatter) =>
    studioInstant(addDays(todayAtStudio(timezone), 91), 0, formatter);
  async function readBusy(access, start, end, timezone, signal) {
    const response = await call(access, "/freeBusy", "POST", {
      timeMin: new Date(start).toISOString(),
      timeMax: new Date(end).toISOString(),
      timeZone: timezone,
      items: [{ id: "primary" }],
    }, "read busy times", signal);
    const primary = response.calendars?.primary;
    if (primary?.errors?.length || !Array.isArray(primary?.busy))
      throw new Error(message("read busy times"));
    const intervals = primary.busy.map(({ start, end }) => [Date.parse(start), Date.parse(end)]);
    if (intervals.some(([start, end]) => !Number.isFinite(start) || !Number.isFinite(end) || end <= start))
      throw new Error(message("read busy times"));
    return intervals;
  }
  async function refreshBusy(raw, access, s, signal) {
    const formatter = studioOffsetFormatter(s.timezone);
    const start = studioInstant(todayAtStudio(s.timezone), 0, formatter);
    const intervals = await readBusy(access, start, busyCacheEnd(s.timezone, formatter), s.timezone, signal);
    await db.batch([
      db.prepare(`DELETE FROM google_calendar_busy WHERE ${connectionMatches}`).bind(raw),
      db.prepare(`INSERT OR IGNORE INTO google_calendar_busy
        SELECT json_extract(value,'$[0]'), json_extract(value,'$[1]') FROM json_each(?)
        WHERE ${connectionMatches}`).bind(JSON.stringify(intervals), raw),
      db.prepare(`INSERT INTO settings SELECT ?,? WHERE ${connectionMatches}
        ON CONFLICT(key) DO UPDATE SET value=excluded.value`).bind(busyKey, String(Date.now()), raw),
    ]);
  }
  async function ensureCalendar(raw, access, timezone) {
    const existing = await get(calendarKey);
    if (existing) return existing;
    const lease = JSON.stringify({ id: randomUUID(), expires: Date.now() + 30000 });
    const acquired = await db.prepare(`INSERT INTO settings SELECT ?,? WHERE ${connectionMatches}
      AND NOT EXISTS (SELECT 1 FROM settings WHERE key=?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE json_extract(settings.value, '$.expires') <= ?`)
      .run(setupKey, lease, raw, calendarKey, Date.now());
    if (!acquired.meta.changes) return get(calendarKey);
    try {
      const created = await call(access, "/calendars", "POST", {
        summary: "byriendiaa bookings", timeZone: timezone,
      }, "create the bookings calendar");
      if (!created.id) throw new Error(message("create the bookings calendar"));
      await db.prepare(`INSERT INTO settings SELECT ?,? WHERE ${connectionMatches}
        ON CONFLICT(key) DO NOTHING`).run(calendarKey, created.id, raw);
      return get(calendarKey);
    } finally {
      await db.prepare("DELETE FROM settings WHERE key=? AND value=?").run(setupKey, lease);
    }
  }
  function eventId(id) {
    return createHash("sha256").update(id).digest("hex");
  }
  const eventPath = (calendarId) => "/calendars/" + encodeURIComponent(calendarId) + "/events";
  const deleteEvent = (access, calendarId, eventId) => call(
    access, eventPath(calendarId) + "/" + eventId, "DELETE", null, "delete a booking", undefined, [404, 410],
  );
  async function reconcileDeletion(access, { booking_id, calendar_id, google_event_id }) {
    await deleteEvent(access, calendar_id, google_event_id);
    await db.prepare("DELETE FROM google_calendar_deletions WHERE booking_id=? AND calendar_id=?")
      .run(booking_id, calendar_id);
  }
  async function reconcile(raw, calendarId, access, booking, formatter, timezone, knownMapping) {
    const id = booking.id;
    const mapping = knownMapping === undefined
      ? await db.prepare("SELECT * FROM google_calendar_events WHERE booking_id=?").get(id)
      : knownMapping;
    const path = eventPath(calendarId);
    if (!["confirmed", "completed"].includes(booking.status)) {
      if (!mapping) return;
      await deleteEvent(access, calendarId, mapping.google_event_id);
      await db.prepare(`DELETE FROM google_calendar_events WHERE booking_id=? AND ${connectionMatches}`).run(id, raw);
      return;
    }
    if (mapping?.calendar_sequence === booking.calendar_sequence) return;
    const { start, end, summary, description, location } = calendarEvent(booking, formatter);
    const event = {
      summary, description, location,
      start: { dateTime: new Date(start).toISOString(), timeZone: timezone },
      end: { dateTime: new Date(end).toISOString(), timeZone: timezone },
    };
    const googleId = mapping?.google_event_id || eventId(id);
    const eventUrl = path + "/" + googleId;
    if (!mapping) {
      const started = await db.prepare(`INSERT INTO google_calendar_events SELECT ?,?,-1 WHERE ${connectionMatches}
        AND EXISTS (SELECT 1 FROM bookings WHERE id=?)
        ON CONFLICT(booking_id) DO NOTHING`).run(id, googleId, raw, id);
      if (!started.meta.changes) return;
    }
    const updated = mapping && await call(access, eventUrl, "PATCH", event,
      "update a booking", undefined, [404, 410]);
    if (!updated || updated.status === 404 || updated.status === 410) {
      const created = await call(access, path, "POST", { ...event, id: googleId },
        "create a booking", undefined, [409]);
      if (created.status === 409)
        await call(access, eventUrl, "PATCH", event, "update a booking");
    }
    const saved = await db.prepare(`UPDATE google_calendar_events SET calendar_sequence=?
      WHERE booking_id=? AND ${connectionMatches}`).run(booking.calendar_sequence, id, raw);
    if (!saved.meta.changes) {
      await db.prepare(`INSERT OR IGNORE INTO google_calendar_deletions
        SELECT ?,?,? WHERE ${connectionMatches} AND NOT EXISTS (SELECT 1 FROM bookings WHERE id=?)`)
        .run(id, calendarId, googleId, raw, id);
      const deletion = await db.prepare("SELECT * FROM google_calendar_deletions WHERE booking_id=? AND calendar_id=?")
        .get(id, calendarId);
      if (deletion) await reconcileDeletion(access, deletion);
    }
  }
  async function fullSync(raw, initialAccess) {
    if (!raw) return false;
    let lastError = null;
    try {
      const s = await settings();
      const access = initialAccess ?? await googleAccessToken(raw);
      const calendarId = await ensureCalendar(raw, access, s.timezone);
      if (!calendarId) return false;
      try {
        await refreshBusy(raw, access, s);
      } catch {
        lastError = message("read busy times");
      }
      const bookings = await db.prepare(`SELECT bookings.*, google_event_id, google_calendar_events.calendar_sequence AS synced_sequence
        FROM bookings
        LEFT JOIN google_calendar_events ON booking_id=id
        WHERE ((date>=? OR booking_id IS NOT NULL) AND status IN ('confirmed','completed')
          AND (synced_sequence IS NULL OR synced_sequence != bookings.calendar_sequence))
          OR (booking_id IS NOT NULL AND status NOT IN ('confirmed','completed'))
        ORDER BY date,time,id`).all(todayAtStudio(s.timezone));
      const formatter = studioOffsetFormatter(s.timezone);
      for (const booking of bookings) {
        try {
          await reconcile(raw, calendarId, access, booking, formatter, s.timezone, booking.google_event_id
            ? { google_event_id: booking.google_event_id, calendar_sequence: booking.synced_sequence } : null);
        } catch {
          lastError ??= message("sync bookings");
        }
      }
      const deletions = await db.prepare("SELECT * FROM google_calendar_deletions WHERE calendar_id=?").all(calendarId);
      for (const deletion of deletions) {
        try {
          await reconcileDeletion(access, deletion);
        } catch {
          lastError ??= message("delete a booking");
        }
      }
    } catch {
      lastError ??= message("sync");
    }
    await record(raw, lastError, !lastError);
    return !lastError;
  }
  async function syncBooking(id) {
    if (!configured) return;
    await serialized(async () => {
      const raw = await connection();
      if (!raw) return;
      try {
        const calendarId = await get(calendarKey);
        if (!calendarId) return;
        const booking = await db.prepare("SELECT * FROM bookings WHERE id=?").get(id);
        if (!booking || (booking.status === "pending" && !await db.prepare(
          "SELECT booking_id FROM google_calendar_events WHERE booking_id=?",
        ).get(id))) return;
        const s = await settings();
        await reconcile(raw, calendarId, await googleAccessToken(raw), booking, studioOffsetFormatter(s.timezone), s.timezone);
      } catch {
        await record(raw, message("sync the booking"));
      }
    }).catch(() => {});
  }
  async function syncDeletedBooking(id) {
    if (!configured) return;
    await serialized(async () => {
      const raw = await connection();
      if (!raw) return;
      const deletion = await db.prepare("SELECT * FROM google_calendar_deletions WHERE booking_id=?").get(id);
      if (!deletion || deletion.calendar_id !== await get(calendarKey)) return;
      try {
        await reconcileDeletion(await googleAccessToken(raw), deletion);
      } catch {
        await record(raw, message("delete a booking"));
      }
    }).catch(() => {});
  }
  let refreshInFlight;
  async function refreshIfStale(s) {
    if (!configured) return;
    async function refresh() {
      const raw = await connection();
      if (!raw || Date.now() - Number(await get(busyKey)) < freshness) return;
      const signal = AbortSignal.timeout(2900);
      try {
        await refreshBusy(raw, await googleAccessToken(raw, signal), s, signal);
      } catch {
        await record(raw, message("read busy times"));
      }
    }
    if (oauth.isolateRequests) return refresh().catch(() => {});
    refreshInFlight ??= refresh().finally(() => { refreshInFlight = undefined; });
    await refreshInFlight.catch(() => {});
  }
  oauth.register({
    onConnect: fullSync,
    disconnectStatements: () => [
      db.prepare("DELETE FROM settings WHERE key IN (?,?,?,?)").bind(calendarKey, setupKey, statusKey, busyKey),
      db.prepare("DELETE FROM google_calendar_busy").bind(),
      db.prepare("DELETE FROM google_calendar_events").bind(),
      db.prepare("DELETE FROM google_calendar_deletions").bind(),
    ],
  });
  async function status(isOwner) {
    const connected = Boolean(await connection());
    const details = isOwner && connected ? JSON.parse(await get(statusKey) || "{}") : {};
    return {
      configured, connected,
      ...(isOwner ? { lastSyncedAt: details.lastSyncedAt ?? null, lastError: details.lastError ?? null } : {}),
    };
  }
  async function busyBetween(start, end, timezone, formatter) {
    if (!configured) return [];
    const cached = await db.prepare("SELECT start_ms, end_ms FROM google_calendar_busy WHERE start_ms < ? AND end_ms > ? ORDER BY start_ms")
      .all(end, start);
    if (!formatter) return cached;
    const cacheEnd = busyCacheEnd(timezone, formatter);
    if (end <= cacheEnd) return cached;
    const raw = await connection();
    if (!raw) return cached;
    try {
      const signal = AbortSignal.timeout(2900);
      const access = await googleAccessToken(raw, signal);
      const intervals = await readBusy(access, Math.max(start, cacheEnd), end, timezone, signal);
      return cached.concat(intervals.map(([start_ms, end_ms]) => ({ start_ms, end_ms })));
    } catch {
      await record(raw, message("read busy times"));
      return null;
    }
  }
  async function localBusy(s) {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: s.timezone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
    const parts = (instant) => {
      const p = Object.fromEntries(formatter.formatToParts(instant).map(({ type, value }) => [type, value]));
      return [p.year + "-" + p.month + "-" + p.day, p.hour + ":" + p.minute];
    };
    const intervals = await busyBetween(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
    return intervals.flatMap(({ start_ms, end_ms }) => {
      const [first, start] = parts(start_ms);
      const [last, end] = parts(end_ms);
      const days = [];
      for (let date = first; date <= last; date = addDays(date, 1)) {
        if (date === last && end === "00:00" && date !== first) break;
        days.push({ date, start: date === first ? start : "00:00", end: date === last ? end : "24:00" });
      }
      return days;
    });
  }
  return {
    configured, status, localBusy, busyBetween, refreshIfStale, syncBooking, syncDeletedBooking,
    sync: () => configured ? serialized(async () => fullSync(await connection())) : false,
  };
}
