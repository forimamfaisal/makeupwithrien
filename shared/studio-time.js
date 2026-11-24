export const DEFAULT_STUDIO_TIMEZONE = "Asia/Jakarta";

export const todayAtStudio = (timezone = DEFAULT_STUDIO_TIMEZONE, date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

export const addDays = (date, days) => {
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
};

export const appointmentInvoiceDue = (appointmentDate, today) => {
  const due = addDays(appointmentDate, -7);
  return due > today ? due : today;
};
