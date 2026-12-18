import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Clock, LockKeyhole } from "./icons.jsx";
import { addDays } from "../shared/studio-time.js";
import { Badge, Button, timezoneLabel } from "./ui-shared.jsx";
import { collaborationShoots } from "./studio-booking-time.js";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const statuses = { pending: Clock, confirmed: Check, completed: CircleCheck };
const statusLabels = { pending: "Pending", confirmed: "Confirmed", completed: "Completed" };
const dayDate = (day) => new Date(day + "T00:00:00Z");
const weekdayIndex = (day) => (dayDate(day).getUTCDay() + 6) % 7;
const monthStart = (day) => day.slice(0, 7) + "-01";
const formatDate = (day, options) => dayDate(day).toLocaleDateString("en-US", { timeZone: "UTC", ...options });

function shiftMonth(day, step) {
  const start = dayDate(monthStart(day));
  start.setUTCMonth(start.getUTCMonth() + step);
  return start.toISOString().slice(0, 10);
}

function endTime(time, duration) {
  const [hours, minutes] = time.split(":").map(Number);
  const end = hours * 60 + minutes + duration;
  return [Math.floor(end / 60) % 24, end % 60].map((part) => String(part).padStart(2, "0")).join(":") + (end >= 1440 ? " next day" : "");
}

function groupByDate(items) {
  const dates = new Map();
  for (const item of items) {
    if (!dates.has(item.date)) dates.set(item.date, []);
    dates.get(item.date).push(item);
  }
  return dates;
}

function CalendarStatusIcon({ status }) {
  const Icon = statuses[status];
  return <Icon size={13} aria-hidden="true" />;
}

function AgendaEntries({ bookings, busy, renderBooking, action }) {
  const [expanded, setExpanded] = useState(null);
  const [releasing, setReleasing] = useState(null);
  async function releaseShoot(id) {
    if (!confirm("Release this shoot time? The posting deadline stays unchanged.")) return;
    setReleasing(id);
    try {
      await action("/invoices/" + id + "/shoot", { shoot: null }, "PATCH", "Shoot released");
    } finally {
      setReleasing(null);
    }
  }
  const entries = [...bookings.map((booking) => ({ booking, time: booking.time })),
    ...busy.map(({ start, ...slot }) => ({ ...slot, time: start }))]
    .sort((a, b) => a.time.localeCompare(b.time));
  return entries.length ? (
    <ul className="calendar-agenda-list">
      {entries.map(({ booking, time, end, brand, retainedInvoiceId }, index) => booking ? (
        <li key={booking.id}>
          <details className="calendar-agenda-booking" open={expanded === booking.id} onToggle={(event) => {
            if (event.currentTarget.open) setExpanded(booking.id);
            else setExpanded((previous) => previous === booking.id ? null : previous);
          }}>
            <summary>
              <span>
                <small>{time}–{endTime(time, booking.duration)}</small>
                <strong>{booking.name}</strong>
                <small>{booking.service_name}</small>
              </span>
              <span className="calendar-agenda-status">
                <Badge status={booking.status} />
                <ChevronDown size={16} aria-hidden="true" />
              </span>
            </summary>
            {expanded === booking.id && renderBooking(booking)}
          </details>
        </li>
      ) : (
        <li className="calendar-agenda-busy" key={`busy-${time}-${end}-${index}`}>
          <LockKeyhole size={16} aria-hidden="true" />
          <span><small>{time === "00:00" && end === "24:00" ? "All day" : `${time}–${end}`}</small><strong>{brand ? "Shoot · " + brand : "Busy · Google"}</strong></span>
          {retainedInvoiceId && <button type="button" className="text-button" disabled={releasing !== null}
            onClick={() => releaseShoot(retainedInvoiceId)}>Release shoot time</button>}
        </li>
      ))}
    </ul>
  ) : <p className="calendar-agenda-empty">Nothing scheduled for this day.</p>;
}

function DayAgenda({ day, bookings, busy, closed, blocked, timezone, renderBooking, action }) {
  return (
    <section className="calendar-agenda" aria-label="Day agenda">
      <div className="calendar-agenda-head">
        <h3 aria-live="polite">{formatDate(day, { weekday: "long", month: "short", day: "numeric" })}</h3>
        <p>{bookings.length} {bookings.length === 1 ? "booking" : "bookings"} · {timezoneLabel(timezone)}</p>
      </div>
      {blocked && <p className="calendar-day-note">Blocked date</p>}
      {closed && <p className="calendar-day-note">Studio closed</p>}
      <AgendaEntries key={day} bookings={bookings} busy={busy} renderBooking={renderBooking} action={action} />
    </section>
  );
}

export function StudioMonthCalendar({ data, renderBooking, action }) {
  const [selected, setSelected] = useState(data.today);
  const focusDay = useRef(false);
  const grid = useRef(null);
  const title = useId();
  const month = monthStart(selected);
  const first = addDays(month, -weekdayIndex(month));
  const last = addDays(shiftMonth(month, 1), -1);
  const weeks = Math.ceil((weekdayIndex(month) + dayDate(last).getUTCDate()) / 7);
  const bookings = groupByDate(data.bookings.filter((booking) => Object.hasOwn(statuses, booking.status)));
  const shoots = collaborationShoots(data);
  const busy = groupByDate([...(data.googleBusy ?? []), ...shoots]);
  const blocked = new Set(data.blockedDates);
  const isClosed = (day) => !data.settings.openDays.includes(dayDate(day).getUTCDay());

  useLayoutEffect(() => {
    if (!focusDay.current) return;
    focusDay.current = false;
    grid.current.querySelector("[aria-pressed=true]")?.focus();
  }, [selected]);

  function handleDayKeys(event, day) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const shifts = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekdayIndex(day), End: 6 - weekdayIndex(day) };
    if (!Object.hasOwn(shifts, event.key)) return;
    event.preventDefault();
    const shift = shifts[event.key];
    if (!shift) return;
    focusDay.current = true;
    setSelected(addDays(day, shift));
  }

  return (
    <div className="studio-month">
      <div className="studio-month-main">
        <div className="calendar-month-head">
          <h2 id={title}>{formatDate(month, { month: "long", year: "numeric" })}</h2>
          <div className="calendar-month-controls">
            <Button type="button" secondary onClick={() => setSelected(data.today)}>Today</Button>
            <button type="button" className="icon-button" aria-label="Previous month" onClick={() => setSelected(shiftMonth(month, -1))}><ChevronLeft size={18} aria-hidden="true" /></button>
            <button type="button" className="icon-button" aria-label="Next month" onClick={() => setSelected(shiftMonth(month, 1))}><ChevronRight size={18} aria-hidden="true" /></button>
          </div>
        </div>
        <table className="calendar-grid" aria-labelledby={title} ref={grid}>
          <thead>
            <tr>{weekdays.map((day) => <th key={day} scope="col" abbr={day}>{day.slice(0, 3)}</th>)}</tr>
          </thead>
          <tbody>
            {Array.from({ length: weeks }, (_, week) => (
              <tr key={week}>{weekdays.map((weekday, index) => {
                const day = addDays(first, week * 7 + index);
                if (monthStart(day) !== month) return <td key={weekday} className="calendar-outside" />;
                const appointments = [...(bookings.get(day) || [])].sort((a, b) => a.time.localeCompare(b.time));
                const hasBusy = busy.get(day)?.some((slot) => !slot.brand);
                const hasShoot = busy.get(day)?.some((slot) => slot.brand);
                const closed = isClosed(day);
                const isBlocked = blocked.has(day);
                const label = [
                  formatDate(day, { weekday: "long", month: "long", day: "numeric" }),
                  ...Object.keys(statuses).map((status) => {
                    const count = appointments.filter((booking) => booking.status === status).length;
                    return count ? count + " " + status : "";
                  }),
                  isBlocked && "Blocked date", closed && "Studio closed", hasBusy && "Busy · Google", hasShoot && "Shoot",
                ].filter(Boolean).join(", ");
                return (
                  <td key={weekday} className={closed ? "calendar-closed" : undefined}>
                    <button type="button" className="calendar-day" tabIndex={selected === day ? 0 : -1}
                      aria-label={label} aria-pressed={selected === day} aria-current={day === data.today ? "date" : undefined}
                      onClick={() => setSelected(day)} onKeyDown={(event) => handleDayKeys(event, day)}>
                      <span className="calendar-day-top">
                        <span className="calendar-day-number">{dayDate(day).getUTCDate()}</span>
                        {isBlocked && <span className="calendar-block-marker" aria-hidden="true"><LockKeyhole size={13} /> <span>Blocked</span></span>}
                        {hasShoot && <span className="calendar-google-marker" aria-hidden="true">S</span>}
                        {hasBusy && <span className="calendar-google-marker" aria-hidden="true">G</span>}
                      </span>
                      <span className="calendar-day-chips" aria-hidden="true">
                        {appointments.slice(0, 2).map((booking) => (
                          <span key={booking.id} className="calendar-chip" data-status={booking.status}>
                            <CalendarStatusIcon status={booking.status} />
                            <span>{booking.time} {booking.name.trim().split(/\s+/)[0]}</span>
                          </span>
                        ))}
                        {appointments.length > 2 && <span className="calendar-more">+{appointments.length - 2} more</span>}
                        {closed && !appointments.length && !isBlocked && !hasBusy && !hasShoot && <span className="calendar-more">Closed</span>}
                      </span>
                      {appointments.length > 0 && (
                        <span className="calendar-day-count" aria-hidden="true">
                          {[...new Set(appointments.map((booking) => booking.status))].map((status) => (
                            <CalendarStatusIcon key={status} status={status} />
                          ))}
                          {appointments.length}
                        </span>
                      )}
                    </button>
                  </td>
                );
              })}</tr>
            ))}
          </tbody>
        </table>
        <ul className="calendar-legend" aria-label="Calendar key">
          {Object.keys(statuses).map((status) => <li key={status}><CalendarStatusIcon status={status} />{statusLabels[status]}</li>)}
          <li><LockKeyhole size={13} aria-hidden="true" />Blocked</li>
          <li><span className="calendar-closed-swatch" aria-hidden="true" />Closed</li>
          {shoots.length > 0 && <li><span className="calendar-google-marker" aria-hidden="true">S</span>Shoot</li>}
          {!!data.googleBusy?.length && <li><span className="calendar-google-marker" aria-hidden="true">G</span>Busy · Google</li>}
        </ul>
      </div>
      <DayAgenda day={selected} bookings={bookings.get(selected) || []} busy={busy.get(selected) || []}
        blocked={blocked.has(selected)} closed={isClosed(selected)} timezone={data.settings.timezone} renderBooking={renderBooking} action={action} />
    </div>
  );
}

export function GoogleCalendarSync({ data, action, callback, clearCallback }) {
  const { configured, connected, lastSyncedAt, lastError } = data.google ?? {};
  const isOwner = Object.hasOwn(data, "googleBusy");
  const [pending, setPending] = useState("");
  const [requestError, setRequestError] = useState("");
  const synced = lastSyncedAt && new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: data.settings.timezone,
  }).format(new Date(lastSyncedAt));

  async function update(kind) {
    if (kind === "disconnect" && !confirm("Disconnect Google for Studio? Google busy times will no longer block slots. Your bookings calendar will stay in Google.")) return;
    clearCallback();
    setRequestError("");
    setPending(kind);
    try {
      await action("/google/" + kind, {}, "POST", kind === "sync" ? "Google Calendar synced" : "Google Calendar disconnected", setRequestError);
    } finally {
      setPending("");
    }
  }

  return (
    <section className="panel padded calendar-sync">
      <div className="calendar-sync-head">
        <div>
          <h2>Google Calendar sync</h2>
          <p>See confirmed bookings in Google Calendar and keep personal plans out of your available booking slots.</p>
        </div>
        <span className="calendar-sync-label" data-connected={connected || undefined}>
          {connected && <Check size={14} aria-hidden="true" />}
          {connected ? "Connected" : "Not connected"}
        </span>
      </div>
      {callback === "connected" && <p role="status" className="calendar-sync-message">Google Calendar connected.</p>}
      {callback === "error" && <p role="alert" className="error calendar-sync-message">Google Calendar setup could not finish. Try again below.</p>}
      <div className="calendar-sync-body">
        <dl className="calendar-sync-directions">
          <div>
            <dt><ArrowUpRight size={18} aria-hidden="true" />Studio to Google</dt>
            <dd>Studio adds confirmed bookings to a separate <strong>byriendiaa bookings</strong> calendar in your Google account.</dd>
          </div>
          <div>
            <dt><ArrowDownLeft size={18} aria-hidden="true" />Google to Studio</dt>
            <dd>Busy times from your personal calendar block booking slots. Studio stores only busy times, never event titles or details.</dd>
          </div>
        </dl>
        {connected && isOwner && (
          <dl>
            <div><dt>Last synced</dt><dd>{synced ? (
              <time dateTime={lastSyncedAt}>{synced} · {timezoneLabel(data.settings.timezone)}</time>
            ) : "Not yet synced"}</dd></div>
          </dl>
        )}
      </div>
      {(requestError || lastError) && <p className="error calendar-sync-message" role="alert">{requestError || lastError}</p>}
      <div className="calendar-sync-actions">
        {!configured ? (
          <>
            <Button secondary disabled>Connect Google Calendar</Button>
            <p>Google sync isn't set up yet.</p>
          </>
        ) : !isOwner ? <p>Only the studio owner can manage this connection.</p> : connected ? (
          <>
            <Button disabled={!!pending} onClick={() => update("sync")}>{pending === "sync" ? "Syncing…" : "Sync now"}</Button>
            <Button secondary disabled={!!pending} onClick={() => update("disconnect")}>{pending === "disconnect" ? "Disconnecting…" : "Disconnect"}</Button>
          </>
        ) : <a className="button" href="/api/google/connect">Connect Google Calendar</a>}
      </div>
    </section>
  );
}
