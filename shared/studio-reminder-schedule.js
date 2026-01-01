import { addDays, todayAtStudio } from "./studio-time.js";

export const reminderCron = "0 12 * * *";
const hourWib = (Number(reminderCron.split(" ")[1]) + 7) % 24;
export const reminderSendTime = String(hourWib).padStart(2, "0") + ":00 WIB";

export function reminderDates(scheduledTime) {
  const today = todayAtStudio(undefined, new Date(scheduledTime));
  return { today, tomorrow: addDays(today, 1) };
}

export const tomorrowJobs = (bookings, tomorrow) =>
  bookings.filter(({ date, status }) => date === tomorrow && status === "confirmed");
