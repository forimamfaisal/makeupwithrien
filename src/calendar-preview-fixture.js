import { addDays } from "../shared/studio-time.js";

export function calendarPreviewBusyTimes(today) {
  if (new URLSearchParams(window.location.search).get("calendarPreview") !== "1") return [];
  return [
    { date: addDays(today, 2), time: "11:30", end: "13:00" },
    { date: addDays(today, 8), time: "09:00", end: "10:30" },
    { date: addDays(today, 15), time: "14:00", end: "16:00" },
  ];
}
