import { reminderCron } from "../shared/studio-reminder-schedule.js";

export function dispatchScheduled(event, ctx, jobs) {
  switch (event.cron) {
    case "*/15 * * * *":
      ctx.waitUntil(Promise.resolve(jobs.syncGoogle()));
      break;
    case "0 19 * * *":
      ctx.waitUntil(jobs.copyToGoogleSheets());
      break;
    case reminderCron:
      ctx.waitUntil(jobs.sendReminders(event.scheduledTime));
      break;
  }
}
