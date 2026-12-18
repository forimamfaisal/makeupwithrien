export function offsetBookingTime(time, offset) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return "";
  const [hours, minutes] = time.split(":").map(Number);
  const result = hours * 60 + minutes + offset;
  if (result < 0 || result >= 1440) return "";
  return [Math.floor(result / 60), result % 60].map((value) => String(value).padStart(2, "0")).join(":");
}

function minutes(clock) {
  const [hour, minute] = clock.split(":").map(Number);
  return hour * 60 + minute;
}

export function collaborationShoots({ invoices, retainedCollaborationSchedule = [] }) {
  return [
    ...invoices.filter((i) => i.shoot).map((i) => ({ ...i.shoot, brand: i.collaboration.brand })),
    ...retainedCollaborationSchedule.filter((i) => i.shoot)
      .map((i) => ({ ...i.shoot, brand: i.brand, retainedInvoiceId: i.id })),
  ];
}

export function daySchedule(data, bookingId, date, start, end) {
  const { settings, bookings, blockedDates, googleBusy = [] } = data;
  const buffer = settings.bufferMinutes;
  const busy = [
    ...bookings.filter((b) => b.date === date && b.id !== bookingId &&
      ["confirmed", "completed"].includes(b.status)).map((b) => ({
      start: b.time, end: offsetBookingTime(b.time, b.duration) || "24:00", name: b.name,
    })),
    ...collaborationShoots(data).filter((slot) => slot.date === date).map(({ date, start, end, brand }) => ({
      date, start, end, name: brand + " · Shoot",
    })),
    ...googleBusy.filter((slot) => slot.date === date).map((slot) => ({ ...slot, name: "Google Calendar" })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  const conflicts = [];
  if (blockedDates.includes(date)) conflicts.push("Blocked date");
  else if (!settings.openDays.includes(new Date(date + "T12:00:00Z").getUTCDay())) conflicts.push("Studio closed");
  if (start && end && start < end) {
    if (start < settings.hoursStart || end > settings.hoursEnd)
      conflicts.push(`Outside studio hours (${settings.hoursStart}–${settings.hoursEnd})`);
    for (const slot of busy) {
      if (minutes(start) < minutes(slot.end) + buffer && minutes(end) + buffer > minutes(slot.start))
        conflicts.push(`${slot.name} · ${slot.start}–${slot.end}`);
    }
  }
  return { busy, conflicts };
}
