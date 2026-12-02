import { addDays, todayAtStudio } from "./studio-time.js";

export const reminderSendTime = "19:00 WIB";

export function reminderDates(scheduledTime) {
  const today = todayAtStudio(undefined, new Date(scheduledTime));
  return { today, tomorrow: addDays(today, 1) };
}

export const tomorrowJobs = (bookings, tomorrow) =>
  bookings.filter(({ date, status }) => date === tomorrow && status === "confirmed");
