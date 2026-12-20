import { env } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import { createServer } from "node:http";
import { createApp } from "./backend/api.js";
import { studioPush } from "./backend/studio-web-push.js";
import { sendDailyReminders } from "./backend/studio-reminders.js";
import { dispatchScheduled } from "./backend/worker-scheduled.js";
import { createAuth } from "./lib/auth.ts";

const app = createApp({
  database: env.DB,
  photos: env.STUDIO_PHOTOS,
  push: studioPush(env),
  google: {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    tokenKey: env.GOOGLE_TOKEN_KEY,
  },
  edge: {
    setupKey: env.RIEN_OWNER_SETUP_KEY,
    passwordPepper: env.STUDIO_PASSWORD_PEPPER,
    rateLimiter: env.RATE_LIMITER,
  },
});
const api = httpServerHandler(createServer(app));

export default {
  scheduled(event, env, ctx) {
    dispatchScheduled(event, ctx, {
      syncGoogle: app.locals.syncGoogle,
      copyToGoogleSheets: app.locals.copyToGoogleSheets,
      async sendReminders(scheduledTime) {
        const push = studioPush(env);
        if (push) {
          await sendDailyReminders(env.DB, (device, message) => push.send(env.DB, device, message), scheduledTime);
        }
      },
    });
  },
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/auth/") && url.pathname !== "/api/auth/") {
      if (!env.BETTER_AUTH_SECRET || !env.BETTER_AUTH_URL)
        return Response.json({ error: "Account sign-in is not configured." }, { status: 503 });
      return createAuth(env.DB, env).handler(request);
    }
    const headers = new Headers(request.headers);
    headers.set("Host", url.host);
    headers.set("X-Forwarded-Proto", url.protocol.slice(0, -1));
    return api.fetch(new Request(request, { headers }), env, ctx);
  },
};
